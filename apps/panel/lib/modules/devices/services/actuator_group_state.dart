import 'dart:async';
import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/api/models/devices_virtual_plugin_data_light_group_configuration.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:flutter/foundation.dart';

typedef ActuatorGroupConfiguration =
    DevicesVirtualPluginDataLightGroupConfiguration;

/// Refresh authority is scoped to the current connection and request. REST is read-only metadata/feedback.
class ActuatorGroupState extends ChangeNotifier {
  final String channelId;
  final SocketService? socket;
  final Future<ActuatorGroupConfiguration> Function()? loader;
  final Dio? dio;
  ActuatorGroupConfiguration? configuration;
  bool connected = true;
  bool pending = false;
  bool needsReload = false;
  String? error;
  int _generation = 0;
  bool _disposed = false;
  Timer? _refreshTimer;

  /// Whether [configuration] was read since the connection was made.
  bool _current = false;

  /// Whether the group changed while a read was on its way.
  bool _changedSince = false;

  /// Whether the read on its way accepts a changed configuration.
  bool _accepts = false;

  ActuatorGroupState({
    required this.channelId,
    this.socket,
    this.loader,
    this.dio,
  }) {
    connected = socket?.isConnected ?? true;
    socket?.registerEventHandler(
      'DevicesVirtual.LightGroup.ReportedStateChanged',
      _event,
    );
    socket?.addConnectionListener(_connection);
  }

  /// Whether the group takes commands. A read on its way does not stop them:
  /// the gateway tells of the group every second, and checks every command
  /// against its own configuration.
  bool get commandable =>
      connected &&
      _current &&
      !needsReload &&
      configuration != null &&
      error == null;
  void _connection(bool value) {
    connected = value;
    ++_generation;
    _current = false;
    _changedSince = false;
    _accepts = false;
    pending = false;
    error = value ? null : 'disconnected';
    configuration = configuration?.copyWith(
      reportedState: null,
      operations: null,
    );
    notifyListeners();
    if (value) unawaited(refresh());
  }

  void _event(String event, Map<String, dynamic> payload) {
    if (payload['groupChannelId'] != channelId ||
        _disposed ||
        !connected ||
        _refreshTimer != null) {
      return;
    }
    // Dropping the read on its way would starve a slow gateway's answers: it
    // tells of the group more often than they take.
    if (pending) {
      _changedSince = true;
      return;
    }
    _refreshSoon();
  }

  void _refreshSoon() {
    pending = true;
    notifyListeners();
    _refreshTimer = Timer(const Duration(milliseconds: 200), () {
      _refreshTimer = null;
      unawaited(refresh());
    });
  }

  Future<void> refresh({bool explicit = false}) async {
    if (_disposed) return;
    final generation = ++_generation;
    if (explicit) _accepts = true;
    pending = true;
    notifyListeners();
    try {
      final next = loader != null
          ? await loader!()
          : ActuatorGroupConfiguration.fromJson(
              ((await (dio ?? locator<Dio>()).get<Map<String, dynamic>>(
                        '/plugins/devices-virtual/producers/light-groups/$channelId',
                      )).data!['data']
                      as Map<String, dynamic>)
                  .cast<String, Object?>(),
            );
      if (_disposed || generation != _generation || !connected) return;
      final previous = configuration;
      if (previous != null &&
          (previous.revision != next.revision ||
              previous.commonCapabilities.toString() !=
                  next.commonCapabilities.toString())) {
        needsReload = true;
      }
      if (_accepts) needsReload = false;
      _accepts = false;
      _current = true;
      configuration = next;
      error = null;
    } catch (_) {
      if (!_disposed && generation == _generation) {
        error = 'unavailable';
        // Nothing was accepted: a later read on its own must not count as it.
        _accepts = false;
        configuration = configuration?.copyWith(
          reportedState: null,
          operations: null,
        );
      }
    } finally {
      if (!_disposed && generation == _generation) {
        pending = false;
        notifyListeners();
        if (_changedSince && !_disposed && connected && _refreshTimer == null) {
          _changedSince = false;
          _refreshSoon();
        }
      }
    }
  }

  @override
  void dispose() {
    _disposed = true;
    ++_generation;
    _refreshTimer?.cancel();
    socket?.unregisterEventHandler(
      'DevicesVirtual.LightGroup.ReportedStateChanged',
      _event,
    );
    socket?.removeConnectionListener(_connection);
    super.dispose();
  }
}
