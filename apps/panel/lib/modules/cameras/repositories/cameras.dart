import 'dart:math' as math;

import 'package:fastybird_smart_panel/api/cameras_module/cameras_module_client.dart';
import 'package:fastybird_smart_panel/api/models/cameras_module_data_camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:flutter/foundation.dart';

/// What the cameras module knows about each camera. A failed load keeps what
/// is known.
///
/// A load never throws. It gives false when it is worth repeating: there was
/// no answer, or an integration could not list a camera's profiles.
class CamerasRepository extends ChangeNotifier {
  CamerasRepository({required CamerasModuleClient client}) : _client = client;

  /// The shared Dio has no time limit of its own.
  static const Duration _timeout = Duration(seconds: 30);

  final CamerasModuleClient _client;
  final Map<String, CameraModel> _cameras = {};

  /// Counts the requests, and for each camera the one that answered for it
  /// last: a list can arrive after a newer answer for one of its cameras.
  int _requests = 0;
  final Map<String, int> _answeredBy = {};

  /// The same, without the answers that left the profiles open.
  final Map<String, int> _settledBy = {};
  Future<bool>? _loading;
  bool _disposed = false;

  /// The camera of [deviceId]; null while it is not known.
  CameraModel? camera(String deviceId) => _cameras[deviceId];

  /// Loads every camera that is not hidden.
  Future<bool> fetchAll() => _loading ??= _fetchAll().whenComplete(() {
    _loading = null;
  });

  Future<bool> _fetchAll() => _load(
    'cameras',
    () async => (await _client.getCamerasModuleCameras()).data.data,
  );

  /// Loads the camera of [deviceId].
  Future<bool> fetchOne(String deviceId) => _load(
    'camera',
    () async => [
      (await _client.getCamerasModuleCamera(deviceId: deviceId)).data.data,
    ],
  );

  Future<bool> _load(
    String what,
    Future<List<CamerasModuleDataCamera>> Function() request,
  ) async {
    final number = ++_requests;
    final List<CamerasModuleDataCamera> loaded;
    try {
      loaded = await request().timeout(_timeout);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[CAMERAS MODULE] Loading $what failed: ${e.runtimeType}');
      }

      return false;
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
    super.dispose();
  }
}
