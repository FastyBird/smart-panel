import 'package:fastybird_smart_panel/api/cameras_module/cameras_module_client.dart';
import 'package:fastybird_smart_panel/api/models/cameras_module_data_camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:flutter/foundation.dart';

/// What the cameras module knows about each camera. A failed load keeps what
/// is known.
class CamerasRepository extends ChangeNotifier {
  CamerasRepository({required CamerasModuleClient client}) : _client = client;

  /// The shared Dio has no time limit of its own.
  static const Duration _timeout = Duration(seconds: 30);

  final CamerasModuleClient _client;
  final Map<String, CameraModel> _cameras = {};
  Future<void>? _loading;
  bool _disposed = false;

  /// The camera of [deviceId]; null while it is not known.
  CameraModel? camera(String deviceId) => _cameras[deviceId];

  /// Loads every camera that is not hidden. Never throws.
  Future<void> fetchAll() => _loading ??= _fetchAll().whenComplete(() {
    _loading = null;
  });

  Future<void> _fetchAll() => _load(
    'cameras',
    () async => (await _client.getCamerasModuleCameras()).data.data,
  );

  /// Loads the camera of [deviceId]. Never throws.
  Future<void> fetchOne(String deviceId) => _load(
    'camera',
    () async => [
      (await _client.getCamerasModuleCamera(deviceId: deviceId)).data.data,
    ],
  );

  Future<void> _load(
    String what,
    Future<List<CamerasModuleDataCamera>> Function() request,
  ) async {
    final List<CamerasModuleDataCamera> loaded;
    try {
      loaded = await request().timeout(_timeout);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[CAMERAS MODULE] Loading $what failed: ${e.runtimeType}');
      }

      return;
    }
    if (_disposed) return;

    var changed = false;
    for (final data in loaded) {
      final known = _cameras[data.deviceId];
      // An integration that cannot be reached lists no profiles: the camera
      // still has the pictures it had.
      if (known != null &&
          known.hasPictures &&
          data.liveView &&
          data.profiles.isEmpty) {
        continue;
      }

      final camera = CameraModel.fromData(data);
      if (camera == known) continue;
      _cameras[data.deviceId] = camera;
      changed = true;
    }
    if (changed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
