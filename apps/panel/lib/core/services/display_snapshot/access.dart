import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/scenes/constants.dart';

/// Local control safety for this pairing only. Server authorization remains
/// authoritative. Other transports (security, settings, hardware) stay live.
class DisplayAccess extends Interceptor {
  final DisplaysModuleDataSnapshot? Function() current;
  final bool Function(String id) online;
  final _reads = <CancelToken>{};
  DisplayAccess(this.current, this.online);

  void invalidate() {
    for (final read in _reads.toList()) {
      read.cancel();
    }
    _reads.clear();
  }

  bool _properties(dynamic payload) {
    final rows = payload is Map ? payload['properties'] : null;
    final selection = current();
    if (selection == null || rows is! List || rows.isEmpty) return false;
    return rows.every(
      (row) =>
          row is Map &&
          selection.devices.any(
            (d) =>
                d.id == row['device'] &&
                online(d.id) &&
                d.channels.any(
                  (c) =>
                      c.id == row['channel'] &&
                      c.properties.any(
                        (p) =>
                            p.id == row['property'] &&
                            p.permissions.any(
                              (v) => v.json == 'rw' || v.json == 'wo',
                            ),
                      ),
                ),
          ),
    );
  }

  bool _scene(dynamic id) =>
      current()?.scenes.any((s) => s.id == id && s.triggerable && s.enabled) ??
      false;

  bool allowCommand(String event, dynamic payload) {
    if (event == DevicesModuleConstants.setPropertyEvent) {
      return _properties(payload);
    }
    if (event == ScenesModuleConstants.triggerSceneEvent) {
      return payload is Map && _scene(payload['sceneId']);
    }
    if (event.startsWith('SpacesModule.')) {
      final space = current()?.domains?.spaceId;
      return space != null && payload is Map && payload['spaceId'] == space;
    }
    return true;
  }

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final parts = Uri.parse(options.path).pathSegments;
    final selection = current();
    bool reachable(String id) => options.method == 'GET' || online(id);
    final allowed = switch (parts) {
      ['modules', 'security', 'events'] =>
        options.method == 'GET' &&
            selection?.views.contains('security') == true,
      ['modules', 'spaces', 'spaces', final id, ...] =>
        selection?.domains?.spaceId == id,
      ['modules', 'automations', 'automations', final id, 'enabled'] =>
        selection?.automations.any((a) => a.id == id) ?? false,
      ['modules', 'scenes', 'scenes', final id, 'trigger'] => _scene(id),
      ['modules', 'devices', 'property-commands'] => _properties(options.data),
      [
        'modules',
        'devices',
        'devices',
        final device,
        'channels',
        final channel,
        'properties',
        final id,
        ...,
      ] =>
        selection?.devices.any(
              (d) =>
                  d.id == device &&
                  reachable(d.id) &&
                  d.channels.any(
                    (c) =>
                        c.id == channel && c.properties.any((p) => p.id == id),
                  ),
            ) ??
            false,
      [
        'modules',
        'devices',
        'channels',
        final channel,
        'properties',
        final id,
        ...,
      ] =>
        selection?.devices.any(
              (d) =>
                  reachable(d.id) &&
                  d.channels.any(
                    (c) =>
                        c.id == channel && c.properties.any((p) => p.id == id),
                  ),
            ) ??
            false,
      [
        'plugins',
        'devices-virtual',
        'producers',
        'light-groups',
        final id,
        ...,
      ] ||
      ['modules', 'devices', 'channels', final id, ...] =>
        selection?.devices.any(
              (d) => reachable(d.id) && d.channels.any((c) => c.id == id),
            ) ??
            false,
      [
        'plugins',
        'devices-virtual',
        'producers',
        'thermostats',
        'native',
        final id,
        ...,
      ] ||
      [
        'plugins',
        'devices-virtual',
        'producers',
        'thermostats',
        final id,
        ...,
      ] ||
      ['modules', 'devices', 'devices', final id, ...] =>
        selection?.devices.any((d) => d.id == id && reachable(d.id)) ?? false,
      ['modules', 'cameras', 'cameras', final id, ...] =>
        selection?.devices.any((d) => d.id == id) ?? false,
      ['modules', 'cameras', 'cameras'] ||
      [
        'modules',
        'devices' || 'spaces' || 'scenes' || 'automations' || 'dashboard',
        _,
      ] => false,
      _ => null,
    };
    if (allowed == false) {
      handler.reject(
        DioException(requestOptions: options, type: DioExceptionType.cancel),
      );
      return;
    }
    if (allowed == true) {
      if (options.method == 'GET') {
        final cancel = options.cancelToken ??= CancelToken();
        cancel.requestOptions = options;
        if (cancel.isCancelled) {
          handler.reject(cancel.cancelError!);
          return;
        }
        _reads.add(cancel);
      } else {
        options.extra[RetryInterceptor.noRetryKey] = true;
        options.extra['noActuationReplay'] = true;
      }
    }
    handler.next(options);
  }

  @override
  void onResponse(Response response, ResponseInterceptorHandler handler) {
    final token = response.requestOptions.cancelToken;
    _reads.remove(token);
    if (token?.isCancelled == true) {
      handler.reject(token!.cancelError!);
      return;
    }
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    _reads.remove(err.requestOptions.cancelToken);
    handler.next(err);
  }
}
