import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:flutter_test/flutter_test.dart';

/// Answers every request with [answer] and records what was asked for.
class _Adapter implements HttpClientAdapter {
  final List<RequestOptions> requests = [];
  Future<ResponseBody> Function() answer = () async => _image();
  bool cancelled = false;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    requests.add(options);
    cancelFuture?.then(
      (_) => cancelled = true,
      onError: (_) => cancelled = true,
    );

    return answer();
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _image({
  int status = 200,
  List<int> bytes = const [1, 2, 3],
  String type = 'image/jpeg',
  String? age,
}) => ResponseBody.fromBytes(
  bytes,
  status,
  headers: {
    Headers.contentTypeHeader: [type],
    if (age != null) 'x-snapshot-age': [age],
  },
);

void main() {
  final now = DateTime(2026, 12, 18, 12);
  late Dio dio;
  late _Adapter adapter;
  late CameraSnapshotService service;

  setUp(() {
    adapter = _Adapter();
    dio = Dio(BaseOptions(baseUrl: 'http://panel.test/api/v1'))
      ..httpClientAdapter = adapter;
    dio.interceptors.add(RetryInterceptor(dio, config: RetryConfig.testConfig));
    service = CameraSnapshotService(dio: dio, clock: () => now);
  });

  test('an image comes with the time it was taken', () async {
    final result = await service.fetch('door') as SnapshotImage;

    expect(result.bytes, [1, 2, 3]);
    expect(result.takenAt, now);
  });

  test('a stale image was taken as long ago as the answer says', () async {
    for (final (age, seconds) in [
      ('12', 12),
      ('soon', 0),
      ('', 0),
      ('-5', 0),
    ]) {
      adapter.answer = () async => _image(age: age);
      final result = await service.fetch('door') as SnapshotImage;

      expect(
        result.takenAt,
        now.subtract(Duration(seconds: seconds)),
        reason: age,
      );
    }
  });

  test('asks for the bytes, and for no retry', () async {
    await service.fetch('door');
    final request = adapter.requests.single;

    expect(request.path, '/modules/cameras/cameras/door/snapshot');
    expect(request.responseType, ResponseType.bytes);
    expect(request.extra[RetryInterceptor.noRetryKey], isTrue);
    expect(request.queryParameters, isEmpty);
  });

  test('names the picture and the quality only when asked to', () async {
    await service.fetch('door', profileId: 'package', highQuality: true);

    expect(adapter.requests.single.queryParameters, {
      'profile': 'package',
      'hq': true,
    });
  });

  test('a refusal says the camera has no pictures here', () async {
    for (final status in [400, 403, 404]) {
      adapter.answer = () async =>
          _image(status: status, type: 'application/json');
      final result = await service.fetch('door') as SnapshotFailure;

      expect(result.supported, isFalse, reason: '$status');
    }
  });

  test('anything else may work the next time, and is asked once', () async {
    final failures = <String, Future<ResponseBody> Function()>{
      '503': () async => _image(status: 503, type: 'application/json'),
      '401': () async => _image(status: 401, type: 'application/json'),
      'no connection': () async => throw const SocketException('gone'),
      'a page': () async => _image(type: 'text/html; charset=utf-8'),
      'nothing': () async => _image(bytes: const []),
    };

    for (final MapEntry(key: name, value: answer) in failures.entries) {
      adapter
        ..requests.clear()
        ..answer = answer;
      final result = await service.fetch('door');

      expect(
        result,
        isA<SnapshotFailure>().having((f) => f.supported, 'supported', isTrue),
        reason: name,
      );
      expect(adapter.requests, hasLength(1), reason: name);
    }
  });

  test('a request that takes too long is given up', () {
    fakeAsync((async) {
      adapter.answer = () => Completer<ResponseBody>().future;
      SnapshotResult? result;
      service.fetch('door').then((r) => result = r);

      async.elapse(const Duration(seconds: 19));
      expect(result, isNull);

      async.elapse(const Duration(seconds: 2));
      expect((result! as SnapshotFailure).supported, isTrue);
      expect(adapter.cancelled, isTrue);
      expect(async.pendingTimers, isEmpty);
    });
  });

  test('the caller can cancel it', () {
    fakeAsync((async) {
      adapter.answer = () => Completer<ResponseBody>().future;
      final token = CancelToken();
      SnapshotResult? result;
      service.fetch('door', cancelToken: token).then((r) => result = r);
      async.elapse(const Duration(milliseconds: 1));

      token.cancel();
      async.elapse(const Duration(milliseconds: 1));

      expect((result! as SnapshotFailure).supported, isTrue);
      expect(adapter.cancelled, isTrue);
      expect(async.pendingTimers, isEmpty);
    });
  });
}
