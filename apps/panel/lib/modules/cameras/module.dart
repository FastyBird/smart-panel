import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/cameras_module/cameras_module_client.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';

/// Wires the cameras feature. The startup manager registers the repository
/// and the snapshot service and disposes of the repository, as with the
/// energy module.
class CamerasModuleService {
  CamerasModuleService({required CamerasModuleClient client, required Dio dio})
    : repository = CamerasRepository(client: client),
      snapshotService = CameraSnapshotService(dio: dio);

  final CamerasRepository repository;
  final CameraSnapshotService snapshotService;

  /// Starts loading the cameras. The backend may wait 10 s for an
  /// integration that does not answer, and the panel does not start later for
  /// it: a camera that is not known yet has a state of its own.
  Future<void> initialize() async => unawaited(repository.fetchAll());

  Future<void> refresh() => repository.fetchAll();
}
