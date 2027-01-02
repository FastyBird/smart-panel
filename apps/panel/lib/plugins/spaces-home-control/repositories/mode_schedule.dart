import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/spaces_home_control_plugin_data_schedule_state.dart';
import 'package:flutter/foundation.dart';

typedef ModeScheduleState = SpacesHomeControlPluginDataScheduleState;

/// Read-only planned activity. A plan is never evidence of device convergence.
class ModeScheduleRepository extends ChangeNotifier {
  ModeScheduleRepository({required Dio dio, bool Function()? isConnected})
    : _dio = dio,
      _isConnected = isConnected ?? (() => true);
  final Dio _dio;
  final bool Function() _isConnected;
  CancelToken? _request;
  String? spaceId;
  ModeScheduleState? state;
  bool fresh = false;
  bool loading = false;
  bool unavailable = false;
  bool _disposed = false;
  int _generation = 0;

  Future<void> bind(String? id) async {
    if (_disposed || spaceId == id) return;
    _generation++;
    _request?.cancel('Space binding changed');
    spaceId = id;
    state = null;
    fresh = false;
    loading = false;
    unavailable = false;
    if (id == null || id.isEmpty) {
      notifyListeners();
      return;
    }
    await refresh();
  }

  void markStale() {
    if (_disposed) return;
    _generation++;
    _request?.cancel('Schedule state is stale');
    fresh = false;
    loading = false;
    notifyListeners();
  }

  Future<void> refresh() async {
    final id = spaceId;
    if (_disposed || id == null || id.isEmpty) return;
    if (!_isConnected()) {
      markStale();
      return;
    }
    final generation = ++_generation;
    _request?.cancel('Schedule refresh superseded');
    final request = CancelToken();
    _request = request;
    loading = true;
    fresh = false;
    notifyListeners();
    try {
      final response = await _dio
          .get<Map<String, dynamic>>(
            '/modules/spaces/spaces/$id/schedules/state',
            options: Options(receiveTimeout: const Duration(seconds: 15)),
            cancelToken: request,
          )
          .timeout(
            const Duration(seconds: 55),
            onTimeout: () {
              request.cancel('Schedule-state deadline exceeded');
              throw TimeoutException('Schedule-state deadline exceeded');
            },
          );
      final data = response.data?['data'];
      if (data is! Map<String, dynamic>) {
        throw StateError('Missing schedule state');
      }
      final next = ModeScheduleState.fromJson(data);
      if (next.spaceId != id ||
          next.status.json == null ||
          (next.lastAttemptStatus != null &&
              next.lastAttemptStatus!.json == null) ||
          [
            next.current,
            next.next,
            next.lastAttempt,
          ].any((item) => item != null && item.mode.json == null)) {
        throw StateError('Unsupported schedule state');
      }
      if (!_current(id, generation)) return;
      if (!_isConnected()) {
        markStale();
        return;
      }
      state = next;
      unavailable = false;
      fresh = true;
    } catch (_) {
      if (_current(id, generation)) unavailable = true;
    } finally {
      if (identical(_request, request)) _request = null;
      if (_current(id, generation)) {
        loading = false;
        notifyListeners();
      }
    }
  }

  bool _current(String id, int generation) =>
      !_disposed && spaceId == id && generation == _generation;
  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _generation++;
    _request?.cancel('Schedule session disposed');
    super.dispose();
  }
}

/// Each retained page owns a separate space binding. The last release stops polling.
class ModeScheduleRegistry {
  ModeScheduleRegistry({required Dio dio}) : _dio = dio;
  final Dio _dio;
  final Set<ModeScheduleRepository> _sessions = {};
  final Set<ModeScheduleRepository> _visible = {};
  Timer? _timer;
  bool _disposed = false;
  bool _connected = true;

  ModeScheduleRepository create() {
    if (_disposed) throw StateError('Schedule registry is disposed');
    final session = ModeScheduleRepository(
      dio: _dio,
      isConnected: () => _connected,
    );
    _sessions.add(session);
    _startPolling(session);
    return session;
  }

  void _startPolling(ModeScheduleRepository session) {
    _visible.add(session);
    _timer ??= Timer.periodic(const Duration(minutes: 1), (_) {
      if (_connected) refresh();
    });
  }

  /// Keep the binding for live state and invalidation. Only a visible
  /// consumer needs periodic reads; resample once when it returns.
  void setVisible(ModeScheduleRepository session, bool visible) {
    if (!_sessions.contains(session) || _visible.contains(session) == visible) {
      return;
    }
    if (visible) {
      _startPolling(session);
      if (_connected) unawaited(session.refresh());
      return;
    }
    _visible.remove(session);
    if (_visible.isEmpty) {
      _timer?.cancel();
      _timer = null;
    }
  }

  void release(ModeScheduleRepository session) {
    setVisible(session, false);
    if (_sessions.remove(session)) session.dispose();
  }

  Future<void> refresh([String? spaceId]) async {
    if (_disposed || !_connected) return;
    await Future.wait([
      for (final session in _visible.toList())
        if (spaceId == null || session.spaceId == spaceId) session.refresh(),
    ]);
  }

  Future<void> connectionChanged(bool connected) async {
    _connected = connected;
    if (_disposed) return;
    if (connected) {
      await refresh();
    } else {
      for (final session in _sessions.toList()) {
        session.markStale();
      }
    }
  }

  void clearSpace(String id) {
    if (!_disposed) {
      for (final session in _sessions.toList()) {
        if (session.spaceId == id) session.bind(null);
      }
    }
  }

  void dispose() {
    if (_disposed) return;
    _disposed = true;
    _timer?.cancel();
    for (final session in _sessions.toList()) {
      session.dispose();
    }
    _visible.clear();
    _sessions.clear();
  }
}
