import 'dart:async';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_session.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_publisher.dart';

/// A probe belongs to the socket, display and refresh that started it.
/// No offline buffer and no replay after a credential change.
class DisplayCapabilityPublisher {
  final SocketService socket;
  final String? Function() displayId;
  final DisplayHardwareProvider provider;

  final DateTime Function() now;
  final DisplayCommandSession? commands;
  final Future<bool> Function(bool Function() current)? refreshSettings;
  String? _settingsSession;
  final void Function(bool settingsReady)? onLegacy;
  final void Function()? onNegotiating;
  DisplayTelemetryPublisher? _telemetry;
  Timer? _retry;
  final DisplayTelemetryBudget _budget;

  DisplayCapabilityPublisher(
    this.socket,
    this.displayId,
    this.provider, {
    DateTime Function()? now,
    Duration Function()? elapsed,
    this.commands,
    this.refreshSettings,
    this.onLegacy,
    this.onNegotiating,
  }) : now = now ?? DateTime.now,
       _budget = _budgets[socket] ??= DisplayTelemetryBudget(elapsed: elapsed);

  void _stopReporting() {
    _generation++;
    _retry?.cancel();
    _retry = null;
    commands?.stop();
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
  static const _recoveryDelay = Duration(minutes: 1);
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
    _settingsSession = null;
    _stopReporting();
    socket.unregisterEventHandler(_refreshEvent, _requested);
    socket.removeConnectionListener(_connectionChanged);
  }

  void _requested(String event, Map<String, dynamic> payload) {
    if (payload['version'] == 1) unawaited(refresh());
  }

  void _connectionChanged(bool connected) {
    _stopReporting();
    if (!connected) _settingsSession = null;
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

    // Keep a single slow recovery timer after the short retries. A live
    // socket can outlast an outage of the command handler.
    void retry() {
      if (!current() || _retry != null) return;
      final fast = attempt < _retryDelays.length;
      _retry = Timer(fast ? _retryDelays[attempt] : _recoveryDelay, () {
        _retry = null;
        if (current()) unawaited(_refresh(fast ? attempt + 1 : attempt));
      });
    }

    // The hook can start a newer refresh or end this session synchronously.
    onNegotiating?.call();
    if (!current()) return false;
    // Even the first socket can miss edits between registration and connect.
    final settings = _settingsSession != session
        ? refreshSettings?.call(current)
        : null;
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
      final grants = commands == null ? null : DisplayWriteGrants(result);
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
      // Capture the outcome before awaiting settings. A late ACK cannot
      // authorize writes or select the legacy path after a timeout.
      final accepted = ack?.status == true;
      final unsupported = ack?.message == "Event '$_report' is not supported.";
      final serverAck = ack?.data?['accepted_at'];
      // An older server may accept capabilities without providing a clock.
      // Keep that negotiation valid and do not start an unanchored stream.
      if (accepted &&
          !fallback &&
          telemetry != null &&
          localAck != null &&
          serverAck is int &&
          serverAck > 0) {
        _telemetry = telemetry;
        try {
          telemetry.start(localAck!, serverAck, sent: sent, timing: ack?.data);
        } catch (_) {
          // A failed sensor subscription must not disable writes.
          telemetry.dispose();
          _telemetry = null;
        }
      }
      final settingsReady = settings == null || await settings;
      if (!current()) return false;
      if (settingsReady) _settingsSession = session;
      // Give reconciliation a chance to see fresh preferences first. After
      // the bounded retries, a working command socket can still deliver
      // permitted writes. A later refresh will attempt the GET again.
      final retrySettings = !settingsReady && attempt < _retryDelays.length;
      if (!accepted || fallback || retrySettings) {
        if (!accepted && unsupported && !retrySettings) {
          onLegacy?.call(settingsReady);
        } else {
          retry();
        }
        return accepted;
      }
      // Re-probe a timed-out peripheral while keeping verified routes usable.
      if (result.retryDiscovery) retry();
      if (grants != null) {
        commands!.start(
          displayId: id,
          sessionId: session,
          sequence: revision,
          grants: grants,
          current: current,
          legacy: () => onLegacy?.call(settingsReady),
          retry: retry,
        );
      }
      return true;
    } catch (_) {
      retry();
      return false;
    }
  }
}
