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
  final void Function()? onLegacy;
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
       _budget = DisplayTelemetryBudget(elapsed: elapsed);

  void _stopReporting() {
    _revision++;
    _retry?.cancel();
    _retry = null;
    commands?.stop();
    final source = provider;
    if (source is CancellableDisplayProbe) source.cancelProbe();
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
  int _revision = 0;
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
    if (connected) unawaited(refresh());
  }

  Future<bool> refresh() => _refresh(0);

  Future<bool> _refresh(int attempt) async {
    _stopReporting();
    final session = socket.sessionId;
    final id = displayId();
    if (!_active || session == null || id == null) return false;
    final revision = _revision;
    bool current() =>
        _active &&
        revision == _revision &&
        socket.sessionId == session &&
        displayId() == id;
    // The hook can start a newer refresh or end this session synchronously.
    onNegotiating?.call();
    if (!current()) return false;
    // Registration supplied settings for the first socket. A successful
    // capability report alone says nothing about a reconnect fetch.
    _settingsSession ??= session;
    final settings = _settingsSession != session
        ? refreshSettings?.call(current)
        : null;
    Map<String, dynamic> payload;
    HardwareCapabilities result;
    try {
      result = await provider.probe().timeout(const Duration(seconds: 5));
      payload = result.report(id, session, revision);
    } catch (_) {
      // Unknown evidence blocks use while retaining the last known graph. No probe errors on the wire.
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
      if (!accepted || retrySettings) {
        if (unsupported && settingsReady) {
          onLegacy?.call();
        } else if (attempt < _retryDelays.length) {
          // Re-probe with a higher sequence even if the previous report
          // reached the server. Never replay grants from an earlier probe.
          _retry = Timer(_retryDelays[attempt], () {
            _retry = null;
            if (current()) unawaited(_refresh(attempt + 1));
          });
        }
        return false;
      }
      if (grants != null) {
        commands!.start(
          displayId: id,
          sessionId: session,
          sequence: revision,
          grants: grants,
          current: current,
          legacy: () => onLegacy?.call(),
        );
      }
      return true;
    } catch (_) {
      return false;
    }
  }
}
