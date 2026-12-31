import 'dart:async';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_publisher.dart';

/// A probe belongs to the socket, display and refresh that started it.
/// No offline buffer and no replay after a credential change.
class DisplayCapabilityPublisher {
  final SocketService socket;
  final String? Function() displayId;
  final DisplayHardwareProvider provider;
  Timer? _retry;

  final DateTime Function() now;
  DisplayTelemetryPublisher? _telemetry;
  final DisplayTelemetryBudget _budget;

  DisplayCapabilityPublisher(
    this.socket,
    this.displayId,
    this.provider, {
    DateTime Function()? now,
    Duration Function()? elapsed,
  }) : now = now ?? DateTime.now,
       _budget = _budgets[socket] ??= DisplayTelemetryBudget(elapsed: elapsed);

  void _stopReporting() {
    _generation++;
    _retry?.cancel();
    _retry = null;
    _telemetry?.dispose();
    _telemetry = null;
  }

  static const _report = 'DisplaysModule.DisplayCapabilities.Report';
  static const _refreshEvent = 'DisplaysModule.DisplayCapabilities.Refresh';
  static const _retryDelays = [
    Duration(seconds: 1),
    Duration(seconds: 2),
    Duration(seconds: 4),
  ];
  // The socket can outlive a module reload. Keep only its current session's
  // counter and let the entry disappear with the socket.
  static final _sequences = Expando<({String session, int sequence})>();
  // The backend rate limit survives module reloads. The budget resets on a new socket session.
  static final _budgets = Expando<DisplayTelemetryBudget>();
  int _generation = 0;
  bool _active = false;

  void start() {
    if (_active) return;
    _active = true;
    socket.registerEventHandler(_refreshEvent, _requested);
    socket.addConnectionListener(_connectionChanged);
    if (socket.sessionId != null) unawaited(refresh());
  }

  void dispose() {
    if (!_active) return;
    _active = false;
    _stopReporting();
    socket.unregisterEventHandler(_refreshEvent, _requested);
    socket.removeConnectionListener(_connectionChanged);
  }

  void _requested(String event, Map<String, dynamic> payload) {
    if (payload['version'] == 1) unawaited(refresh());
  }

  void _connectionChanged(bool connected) {
    _stopReporting();
    if (connected) unawaited(refresh());
  }

  Future<bool> refresh() => _refresh(0);

  Future<bool> _refresh(int attempt) async {
    _stopReporting();
    final session = socket.sessionId;
    final id = displayId();
    if (!_active || session == null || id == null) return false;
    final generation = _generation;
    final previous = _sequences[socket];
    final revision = previous != null && previous.session == session
        ? previous.sequence + 1
        : 1;
    _sequences[socket] = (session: session, sequence: revision);
    bool current() =>
        _active &&
        generation == _generation &&
        _sequences[socket]?.sequence == revision &&
        socket.sessionId == session &&
        displayId() == id;
    var fallback = false;
    Map<String, dynamic> payload;
    HardwareCapabilities result;
    try {
      result = await provider.probe().timeout(const Duration(seconds: 5));
      payload = result.report(id, session, revision);
    } catch (_) {
      // Unknown evidence blocks use while retaining the last known graph. No probe errors on the wire.
      fallback = true;
      result = const HardwareCapabilities.unknown();
      payload = result.report(id, session, revision);
    }
    if (!current()) return false;
    try {
      final source = provider;
      final telemetry = source is DisplayTelemetryProvider
          ? DisplayTelemetryPublisher(
              socket: socket,
              provider: source,
              displayId: id,
              sessionId: session,
              capabilitySequence: revision,
              current: current,
              onClockRollback: () => unawaited(refresh()),
              now: now,
              budget: _budget,
              capabilities: result,
            )
          : null;
      SocketCommandResponseModel? ack;
      DateTime? localAck;
      final sent = now();
      try {
        await socket
            .sendCommand(
              _report,
              payload,
              'devices-display',
              onAck: (reply) {
                ack = reply;
                if (reply?.status == true) localAck = now();
              },
            )
            .timeout(const Duration(seconds: 5));
      } catch (_) {
        // A timeout may mean the server accepted the report but lost the ACK.
        ack = null;
      }
      if (!current()) return false;
      final accepted = ack?.status == true;
      // Partial discovery can retry without suppressing telemetry for working devices.
      if (!accepted || fallback || result.retryDiscovery) {
        final unsupported =
            !accepted && ack?.message == "Event '$_report' is not supported.";
        if (!unsupported && attempt < _retryDelays.length) {
          // A busy report already supersedes older grants. Probe again with a
          // higher sequence, without replaying the previous hardware state.
          _retry = Timer(_retryDelays[attempt], () {
            _retry = null;
            if (current()) unawaited(_refresh(attempt + 1));
          });
        }
        if (!accepted || fallback) return accepted;
      }
      final serverAck = ack?.data?['accepted_at'];
      // An older server may accept capabilities without providing a clock.
      // Keep that negotiation valid and do not start an unanchored stream.
      if (telemetry != null &&
          localAck != null &&
          serverAck is int &&
          serverAck > 0) {
        _telemetry = telemetry;
        telemetry.start(localAck!, serverAck, sent: sent, timing: ack?.data);
      }
      return true;
    } catch (_) {
      return false;
    }
  }
}
