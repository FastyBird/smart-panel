import 'dart:async';
import 'dart:math' as math;

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/cameras_module_data_camera.dart';
import 'package:fastybird_smart_panel/api/models/cameras_module_res_camera.dart';
import 'package:fastybird_smart_panel/api/models/cameras_module_res_cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:flutter/foundation.dart';

/// What the cameras module knows about each camera. A failed load keeps what
/// is known.
///
/// A load never throws. It gives false when it is worth repeating: there was
/// no answer, or an integration could not list a camera's profiles.
///
/// The generated client cannot end a request, so this asks through the shared
/// [Dio]: one that was given up must not go on behind the next.
class CamerasRepository extends ChangeNotifier {
  CamerasRepository({required Dio dio}) : _dio = dio;

  /// The shared Dio has no time limit of its own.
  static const Duration _timeout = Duration(seconds: 30);

  static const String _path = '/modules/cameras/cameras';

  final Dio _dio;
  final Map<String, CameraModel> _cameras = {};

  /// Counts the requests, and for each camera the one that answered for it
  /// last: a list can arrive after a newer answer for one of its cameras.
  int _requests = 0;
  final Map<String, int> _answeredBy = {};

  /// The same, without the answers that left the profiles open.
  final Map<String, int> _settledBy = {};
  Future<bool>? _loading;

  /// The requests on their way.
  final Set<CancelToken> _running = {};
  bool _disposed = false;

  /// The camera of [deviceId]; null while it is not known.
  CameraModel? camera(String deviceId) => _cameras[deviceId];

  /// Loads every camera that is not hidden.
  Future<bool> fetchAll() => _loading ??= _fetchAll().whenComplete(() {
    _loading = null;
  });

  Future<bool> _fetchAll() => _load(
    'cameras',
    _path,
    (json) => CamerasModuleResCameras.fromJson(json).data,
  );

  /// Loads the camera of [deviceId].
  Future<bool> fetchOne(String deviceId) => _load(
    'camera',
    '$_path/${Uri.encodeComponent(deviceId)}',
    (json) => [CamerasModuleResCamera.fromJson(json).data],
  );

  Future<bool> _load(
    String what,
    String path,
    List<CamerasModuleDataCamera> Function(Map<String, dynamic>) parse,
  ) async {
    final number = ++_requests;
    final token = CancelToken();
    final limit = Timer(_timeout, token.cancel);
    _running.add(token);

    final List<CamerasModuleDataCamera> loaded;
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        path,
        cancelToken: token,
      );
      loaded = parse(response.data!);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[CAMERAS MODULE] Loading $what failed: ${e.runtimeType}');
      }

      return false;
    } finally {
      limit.cancel();
      _running.remove(token);
    }
    if (_disposed) return true;

    var changed = false;
    for (final data in loaded) {
      final id = data.deviceId;
      final hasProfiles = data.liveView && data.profiles.isNotEmpty;
      // An integration that cannot be reached lists no profiles.
      final settled = hasProfiles || !data.liveView;

      // Profiles give way only to an answer that settled them.
      final newest = (hasProfiles ? _settledBy : _answeredBy)[id] ?? 0;
      if (newest > number) continue;
      _answeredBy[id] = math.max(_answeredBy[id] ?? 0, number);
      if (settled) _settledBy[id] = number;

      // Without a list, the camera still has the pictures it had.
      final known = _cameras[id];
      if (!settled && known != null && known.hasPictures) continue;

      final camera = CameraModel.fromData(data);
      if (camera == known) continue;
      _cameras[id] = camera;
      changed = true;
    }
    if (changed) notifyListeners();

    return !loaded.any((data) => data.liveView && data.profiles.isEmpty);
  }

  @override
  void dispose() {
    _disposed = true;
    for (final token in [..._running]) {
      token.cancel();
    }
    super.dispose();
  }
}
