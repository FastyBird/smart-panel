import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';

/// A 1×1 PNG; new bytes every time, as every download has.
Uint8List png() => base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMQUDD4'
  'DwACBAFgjby7cQAAAABJRU5ErkJggg==',
);

/// What was asked of [FakeSnapshots].
class SnapshotRequest {
  SnapshotRequest(this.deviceId, this.profileId, this.highQuality, this.token);

  final String deviceId;
  final String? profileId;
  final bool highQuality;
  final CancelToken? token;
  final Completer<SnapshotResult> answer = Completer();
}

/// A snapshot service that answers with [result], or leaves the answer to the
/// test while [result] is null.
class FakeSnapshots implements CameraSnapshotService {
  final List<SnapshotRequest> requests = [];
  SnapshotResult Function()? result = image;

  /// Model Dio completing on cancel, or keep the response under test
  /// control to exercise late arrivals.
  bool settleOnCancel = false;

  static SnapshotImage image([Duration age = Duration.zero]) =>
      SnapshotImage(bytes: png(), takenAt: DateTime.now().subtract(age));

  int countFor(String deviceId) =>
      requests.where((r) => r.deviceId == deviceId).length;

  @override
  Future<SnapshotResult> fetch(
    String deviceId, {
    String? profileId,
    bool highQuality = false,
    CancelToken? cancelToken,
  }) {
    final request = SnapshotRequest(
      deviceId,
      profileId,
      highQuality,
      cancelToken,
    );
    requests.add(request);
    final result = this.result;
    if (result != null) request.answer.complete(result());

    if (settleOnCancel && cancelToken != null) {
      return Future.any([
        request.answer.future,
        cancelToken.whenCancel.then((_) => const SnapshotFailure()),
      ]);
    }
    return request.answer.future;
  }
}

/// The cameras the test sets.
class FakeCameras extends ChangeNotifier implements CamerasRepository {
  final Map<String, CameraModel> cameras = {};
  int listed = 0;
  final List<String> loaded = [];

  /// Whether the requests are answered.
  bool answers = true;

  void set(CameraModel camera) {
    cameras[camera.deviceId] = camera;
    notifyListeners();
  }

  @override
  CameraModel? camera(String deviceId) => cameras[deviceId];

  @override
  Future<bool> fetchAll() async {
    listed++;

    return answers;
  }

  @override
  Future<bool> fetchOne(String deviceId) async {
    loaded.add(deviceId);

    return answers;
  }
}

/// Lets the images on their way decode, which takes real time, and draws
/// them.
Future<void> decode(WidgetTester tester) async {
  for (var i = 0; i < 3; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 5)),
    );
    await tester.pump();
  }
}

/// How many images the cache holds, in use or not.
int cachedImages() {
  final cache = PaintingBinding.instance.imageCache;

  return cache.currentSize + cache.pendingImageCount;
}
