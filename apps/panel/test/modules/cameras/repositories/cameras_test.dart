import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:flutter_test/flutter_test.dart';

class _Adapter implements HttpClientAdapter {
  final List<String> paths = [];

  /// How many requests were cancelled on their way.
  int cancelled = 0;
  Future<ResponseBody> Function(String path) answer = (_) async =>
      ResponseBody.fromString('', 503);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) {
    paths.add(options.path);
    unawaited(cancelFuture?.then((_) => cancelled++));

    return answer(options.path);
  }

  @override
  void close({bool force = false}) {}
}

Map<String, Object?> _camera(
  String id, {
  bool liveView = true,
  List<(String, String)> profiles = const [],
}) => {
  'device_id': id,
  'name': id,
  'category': 'camera',
  'type': 'test',
  'live_view': liveView,
  'profiles': [
    for (final (profile, channel) in profiles)
      {'id': profile, 'channel_id': channel, 'available': true},
  ],
};

Future<ResponseBody> _json(Object data) async => ResponseBody.fromString(
  jsonEncode({
    'status': 'success',
    'timestamp': '2026-12-18T12:00:00Z',
    'request_id': 'r',
    'path': '/',
    'method': 'GET',
    'data': data,
    'metadata': {
      'request_duration_ms': 1,
      'server_time': '2026-12-18T12:00:00Z',
      'cpu_usage': 1,
    },
  }),
  200,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  },
);

void main() {
  late _Adapter adapter;
  late CamerasRepository repository;
  late int told;

  setUp(() {
    adapter = _Adapter();
    final dio = Dio(BaseOptions(baseUrl: 'http://panel.test'))
      ..httpClientAdapter = adapter;
    told = 0;
    repository = CamerasRepository(dio: dio)..addListener(() => told++);
  });

  test('keeps the cameras it loaded, and tells only of changes', () async {
    expect(repository.camera('a'), isNull);

    adapter.answer = (_) =>
        _json([_camera('a'), _camera('b', liveView: false)]);
    await repository.fetchAll();

    expect(repository.camera('a')?.hasPictures, isTrue);
    expect(repository.camera('b')?.hasPictures, isFalse);
    expect(told, 1);

    await repository.fetchAll();
    expect(told, 1);
  });

  test('a failure keeps what is known', () async {
    adapter.answer = (_) => _json([_camera('a')]);
    await repository.fetchAll();

    adapter.answer = (_) async => ResponseBody.fromString('', 503);
    await repository.fetchAll();
    await repository.fetchOne('a');
    expect(repository.camera('a'), isNotNull);

    adapter.answer = (_) => _json('not a list');
    await repository.fetchAll();
    expect(repository.camera('a'), isNotNull);
  });

  test('says whether it got an answer', () async {
    expect(await repository.fetchAll(), isFalse);
    expect(await repository.fetchOne('a'), isFalse);

    adapter.answer = (_) => _json(_camera('a', liveView: false));
    expect(await repository.fetchOne('a'), isTrue);
    adapter.answer = (_) => _json([
      _camera('a', profiles: [('high', 'A')]),
    ]);
    expect(await repository.fetchAll(), isTrue);

    // The integration of one of them cannot list its profiles now.
    adapter.answer = (_) => _json([
      _camera('a', profiles: [('high', 'A')]),
      _camera('b'),
    ]);
    expect(await repository.fetchAll(), isFalse);
    expect(repository.camera('b')?.hasPictures, isTrue);
  });

  test('one camera loads alone, and the list does not drop it', () async {
    adapter.answer = (_) => _json(_camera('hidden'));
    await repository.fetchOne('hidden');
    expect(adapter.paths.single, endsWith('/hidden'));
    expect(repository.camera('hidden'), isNotNull);

    // A hidden device is in no list.
    adapter.answer = (_) => _json([_camera('a')]);
    await repository.fetchAll();
    expect(repository.camera('hidden'), isNotNull);
    expect(repository.camera('a'), isNotNull);
  });

  test('the pictures stay while the integration cannot list them', () async {
    adapter.answer = (_) => _json([
      _camera('a', profiles: [('high', 'A'), ('package', 'B')]),
    ]);
    await repository.fetchAll();
    expect(repository.camera('a')?.pictures, hasLength(2));

    adapter.answer = (_) => _json([_camera('a')]);
    await repository.fetchAll();
    expect(repository.camera('a')?.pictures, hasLength(2));

    // Without live view it has none.
    adapter.answer = (_) => _json([_camera('a', liveView: false)]);
    await repository.fetchAll();
    expect(repository.camera('a')?.pictures, isEmpty);
  });

  test('a late answer does not undo a newer one', () async {
    final list = Completer<ResponseBody>();
    adapter.answer = (_) => list.future;
    final loading = repository.fetchAll();
    await pumpEventQueue();
    adapter.answer = (_) => _json(_camera('a', liveView: false));
    await repository.fetchOne('a');

    list.complete(await _json([_camera('a'), _camera('b')]));
    await loading;
    expect(repository.camera('a')?.hasPictures, isFalse);
    expect(repository.camera('b')?.hasPictures, isTrue);

    // A newer request that failed says nothing: the older answer counts.
    final older = Completer<ResponseBody>();
    adapter.answer = (_) => older.future;
    final waiting = repository.fetchAll();
    await pumpEventQueue();
    adapter.answer = (_) async => ResponseBody.fromString('', 503);
    await repository.fetchOne('a');
    older.complete(await _json([_camera('a')]));
    await waiting;
    expect(repository.camera('a')?.hasPictures, isTrue);
  });

  test('a newer answer without profiles leaves them to an older one', () async {
    Future<void> answerInReverse(Object older, Object newer) async {
      final late = Completer<ResponseBody>();
      adapter.answer = (_) => late.future;
      final waiting = repository.fetchAll();
      await pumpEventQueue();
      adapter.answer = (_) => _json(newer);
      await repository.fetchOne('a');
      late.complete(await _json([older]));
      await waiting;
    }

    // For a camera that is not known yet.
    final one = _camera('a', profiles: [('high', 'A')]);
    await answerInReverse(one, _camera('a'));
    expect(repository.camera('a')?.pictures.single.channelId, 'A');

    // For one whose pictures changed.
    final two = _camera('a', profiles: [('high', 'A'), ('package', 'B')]);
    await answerInReverse(two, _camera('a'));
    expect(repository.camera('a')?.pictures, hasLength(2));

    // The newer one still says that there is a live view.
    await answerInReverse(_camera('a', liveView: false), _camera('a'));
    expect(repository.camera('a')?.pictures, hasLength(2));
  });

  test('an answer after it was disposed of changes nothing', () async {
    final answer = Completer<ResponseBody>();
    adapter.answer = (_) => answer.future;
    final loading = repository.fetchAll();
    await pumpEventQueue();
    repository.dispose();
    await loading;
    expect(adapter.cancelled, 1);

    answer.complete(await _json([_camera('a')]));
    await pumpEventQueue();
    expect(told, 0);
  });

  test('gives up a list that does not come', () {
    fakeAsync((async) {
      adapter.answer = (_) => Completer<ResponseBody>().future;
      var done = false;
      repository.fetchAll().then((_) => done = true);
      // Another call joins the one on its way.
      repository.fetchAll();
      async.elapse(const Duration(seconds: 10));
      expect(adapter.paths, hasLength(1));
      expect(done, isFalse);
      expect(adapter.cancelled, 0);

      // The request itself ends too, and does not pile up.
      async.elapse(const Duration(minutes: 1));
      expect(done, isTrue);
      expect(adapter.cancelled, 1);
    });
  });
}
