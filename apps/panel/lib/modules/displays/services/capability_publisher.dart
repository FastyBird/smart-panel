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
       _budget = DisplayTelemetryBudget(elapsed: elapsed);

  void _stopReporting() {
    _revision++;
    _telemetry?.dispose();
    _telemetry = null;
  }

  static const _refreshEvent = 'DisplaysModule.DisplayCapabilities.Refresh';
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

  Future<bool> refresh() async {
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
      var accepted = false;
      int? serverAck;
      DateTime? localAck;
      Map<String, dynamic>? timing;
      final sent = now();
      await socket
          .sendCommand(
            'DisplaysModule.DisplayCapabilities.Report',
            payload,
            'devices-display',
            onAck: (reply) {
              accepted = reply?.status == true;
              final stamp = reply?.data?['accepted_at'];
              if (accepted && stamp is int && stamp > 0) {
                serverAck = stamp;
                localAck = now();
                timing = reply?.data;
              }
            },
          )
          .timeout(const Duration(seconds: 5));
      if (!current() || !accepted) return false;
      // An older server may accept capabilities without providing a clock.
      // Keep that negotiation valid and do not start an unanchored stream.
      if (telemetry != null && localAck != null && serverAck != null) {
        _telemetry = telemetry;
        telemetry.start(localAck!, serverAck!, sent: sent, timing: timing);
      }
      return true;
    } catch (_) {
      return false;
    }
  }
}
