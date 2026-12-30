import 'dart:async';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';

/// A probe belongs to the socket, display and refresh that started it.
/// No offline buffer and no replay after a credential change.
class DisplayCapabilityPublisher {
  final SocketService socket;
  final String? Function() displayId;
  final DisplayHardwareProvider provider;

  DisplayCapabilityPublisher(this.socket, this.displayId, this.provider);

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
    _revision++;
    socket.unregisterEventHandler(_refreshEvent, _requested);
    socket.removeConnectionListener(_connectionChanged);
  }

  void _requested(String event, Map<String, dynamic> payload) {
    if (payload['version'] == 1) unawaited(refresh());
  }

  void _connectionChanged(bool connected) {
    _revision++;
    if (connected) unawaited(refresh());
  }

  Future<bool> refresh() async {
    final session = socket.sessionId;
    final id = displayId();
    if (!_active || session == null || id == null) return false;
    final revision = ++_revision;
    bool current() =>
        _active &&
        revision == _revision &&
        socket.sessionId == session &&
        displayId() == id;
    Map<String, dynamic> payload;
    try {
      final result = await provider.probe().timeout(const Duration(seconds: 5));
      payload = result.report(id, session, revision);
    } catch (_) {
      // Unknown evidence blocks use while retaining the last known graph. No probe errors on the wire.
      payload = const HardwareCapabilities.unknown().report(
        id,
        session,
        revision,
      );
    }
    if (!current()) return false;
    try {
      var accepted = false;
      await socket
          .sendCommand(
            'DisplaysModule.DisplayCapabilities.Report',
            payload,
            'devices-display',
            onAck: (reply) => accepted = reply?.status == true,
          )
          .timeout(const Duration(seconds: 5));
      return current() && accepted;
    } catch (_) {
      return false;
    }
  }
}
