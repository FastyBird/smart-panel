import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:flutter/foundation.dart';

/// What came of asking for a snapshot.
sealed class SnapshotResult {
  const SnapshotResult();
}

/// The image, not decoded yet: it may still turn out to be none.
class SnapshotImage extends SnapshotResult {
  const SnapshotImage({required this.bytes, required this.takenAt});

  final Uint8List bytes;
  final DateTime takenAt;
}

class SnapshotFailure extends SnapshotResult {
  const SnapshotFailure({this.supported = true});

  /// False when the backend has no pictures for this camera, so that asking
  /// again soon is no use.
  final bool supported;
}

/// Downloads one snapshot of a camera.
///
/// The generated client reads the answer as text, which breaks an image, so
/// this asks through the shared [Dio]. It brings no retry of its own: the
/// caller decides when to ask again.
class CameraSnapshotService {
  CameraSnapshotService({
    required Dio dio,
    DateTime Function() clock = DateTime.now,
  }) : _dio = dio,
       _clock = clock;

  /// The shared Dio has no time limit. The backend gives up on a camera
  /// after 10 s.
  static const Duration _timeout = Duration(seconds: 20);

  static const Set<int> _refusals = {400, 403, 404};

  final Dio _dio;
  final DateTime Function() _clock;

  /// The snapshot of [deviceId]: of its default picture, or of the one
  /// [profileId] names. Never throws.
  Future<SnapshotResult> fetch(
    String deviceId, {
    String? profileId,
    bool highQuality = false,
    CancelToken? cancelToken,
  }) async {
    final token = CancelToken();
    unawaited(cancelToken?.whenCancel.then((_) => token.cancel()));
    final limit = Timer(_timeout, token.cancel);

    try {
      final response = await _dio.get<Uint8List>(
        '/modules/cameras/cameras/${Uri.encodeComponent(deviceId)}/snapshot',
        queryParameters: {
          'profile': ?profileId,
          if (highQuality) 'hq': true,
        },
        options: Options(
          responseType: ResponseType.bytes,
          extra: {RetryInterceptor.noRetryKey: true},
        ),
        cancelToken: token,
      );
      final bytes = response.data;
      final type = response.headers.value(Headers.contentTypeHeader);

      if (bytes == null ||
          bytes.isEmpty ||
          !(type ?? '').toLowerCase().startsWith('image/')) {
        return const SnapshotFailure();
      }

      return SnapshotImage(
        bytes: bytes,
        takenAt: _clock().subtract(_ageOf(response.headers)),
      );
    } on DioException catch (e) {
      return SnapshotFailure(
        supported: !_refusals.contains(e.response?.statusCode),
      );
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[CAMERAS MODULE] Snapshot failed: ${e.runtimeType}');
      }

      return const SnapshotFailure();
    } finally {
      limit.cancel();
    }
  }

  /// How old a stale image is; a fresh one has no such header.
  static Duration _ageOf(Headers headers) {
    final seconds = int.tryParse(headers.value('x-snapshot-age') ?? '') ?? 0;

    return Duration(seconds: seconds < 0 ? 0 : seconds);
  }
}
