import 'dart:async';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/displays_module/displays_module_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_req_update_display.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_res_display.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:retrofit/retrofit.dart';

import '../display_fixtures.dart';

class _ApiClient extends Mock implements ApiClient {}

class _DisplaysClient extends Mock implements DisplaysModuleClient {}

class _Answer extends Fake implements HttpResponse<DisplaysModuleResDisplay> {
  _Answer(int status)
    : response = Response<dynamic>(
        requestOptions: RequestOptions(),
        statusCode: status,
      );

  @override
  final Response<dynamic> response;
}

class _Body extends Fake implements DisplaysModuleReqUpdateDisplay {}

/// Answers the requests that are not sent through the generated client.
class _Backend implements HttpClientAdapter {
  final List<Object?> sent = [];
  int status = 200;

  // When set, a request is answered only when the test does so.
  List<Completer<void>>? held;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    expect('${options.method} ${options.path}', 'PATCH /modules/displays/displays/me');
    sent.add(options.data);
    if (held case final held?) {
      final answer = Completer<void>();
      held.add(answer);
      await answer.future;
    }
    if (status == 0) throw DioException(requestOptions: options);

    return ResponseBody.fromString('', status);
  }

  @override
  void close({bool force = false}) {}
}

/// The whole body: a save that named another setting could put it back.
Map<String, Object?> _only(bool enabled) => {
  'data': {'doorbell_overlay': enabled},
};

void main() {
  late _DisplaysClient client;
  late _Backend backend;
  late DisplayRepository repository;

  setUpAll(() => registerFallbackValue(_Body()));

  setUp(() {
    client = _DisplaysClient();
    final api = _ApiClient();
    when(() => api.displaysModule).thenReturn(client);
    when(
      () => client.updateDisplaysModuleDisplayMe(body: any(named: 'body')),
    ).thenAnswer((_) async => _Answer(200));
    backend = _Backend();
    repository = DisplayRepository(
      apiClient: api,
      dio: Dio()..httpClientAdapter = backend,
    );
  });

  test('the doorbell overlay is on until the backend says otherwise', () {
    expect(repository.hasDoorbellOverlay, isTrue);

    repository.insertDisplay(displayJson({'doorbell_overlay': false}));
    expect(repository.hasDoorbellOverlay, isFalse);

    repository.insertDisplay(displayJson());
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('saves the doorbell overlay', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    var told = 0;
    repository.addListener(() => told++);

    expect(await repository.setDisplayDoorbellOverlay(false), isTrue);
    expect(backend.sent, [_only(false)]);
    expect(repository.hasDoorbellOverlay, isFalse);
    expect(told, 1);

    expect(await repository.setDisplayDoorbellOverlay(true), isTrue);
    expect(backend.sent, [_only(false), _only(true)]);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('keeps the doorbell overlay when saving fails', () async {
    expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
    expect(backend.sent, isEmpty);

    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    for (final failure in [500, 0]) {
      backend.status = failure;
      expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
      expect(repository.hasDoorbellOverlay, isTrue, reason: '$failure');
    }
  });

  test('saves the doorbell overlay one switch after the other', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = backend.held = [];

    final off = repository.setDisplayDoorbellOverlay(false);
    final on = repository.setDisplayDoorbellOverlay(true);
    await pumpEventQueue();
    // The second could otherwise overtake the first, here or on the backend.
    expect(backend.sent, [_only(false)]);

    answers.single.complete();
    expect(await off, isTrue);
    await pumpEventQueue();
    expect(backend.sent, [_only(false), _only(true)]);

    answers.last.complete();
    expect(await on, isTrue);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('keeps what the admin chose while a save was on its way', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = backend.held = [];

    final off = repository.setDisplayDoorbellOverlay(false);
    await pumpEventQueue();
    // The save went through, then the admin switched it on again, and the
    // answer to the save is the last to arrive.
    repository
      ..insertDisplay(displayJson({'doorbell_overlay': false}))
      ..insertDisplay(displayJson({'doorbell_overlay': true}));
    answers.single.complete();

    expect(await off, isTrue);
    expect(repository.hasDoorbellOverlay, isTrue);
  });

  test('a failed save does not hold up the next one', () async {
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    final answers = backend.held = [];
    backend.status = 0;

    final first = repository.setDisplayDoorbellOverlay(false);
    final second = repository.setDisplayDoorbellOverlay(false);
    await pumpEventQueue();
    answers.single.complete();
    expect(await first, isFalse);

    backend.status = 200;
    await pumpEventQueue();
    answers.last.complete();
    expect(await second, isTrue);
    expect(backend.sent, [_only(false), _only(false)]);
    expect(repository.hasDoorbellOverlay, isFalse);
  });

  test('a save that is never answered does not hold up the next one', () {
    fakeAsync((async) {
      final backend = _Backend()..held = [];
      final repository = DisplayRepository(
        apiClient: _ApiClient(),
        dio: Dio()..httpClientAdapter = backend,
      )..setDisplay(DisplayModel.fromJson(displayJson()));

      bool? first;
      bool? second;
      repository.setDisplayDoorbellOverlay(false).then((saved) => first = saved);
      repository.setDisplayDoorbellOverlay(false).then((saved) => second = saved);
      async.elapse(const Duration(seconds: 9));
      expect(backend.sent, hasLength(1));

      async.elapse(const Duration(seconds: 1));
      expect(first, isFalse);
      expect(repository.hasDoorbellOverlay, isTrue);
      expect(backend.sent, hasLength(2));

      backend.held!.last.complete();
      async.flushMicrotasks();
      async.elapse(Duration.zero);
      expect(second, isTrue);
      expect(repository.hasDoorbellOverlay, isFalse);
      expect(async.pendingTimers, isEmpty);
    });
  });

  test('never sends a failed save again on its own', () async {
    // A later change from the admin could be undone by it.
    final dio = Dio()..httpClientAdapter = backend;
    dio.interceptors.add(RetryInterceptor(dio, config: RetryConfig.testConfig));
    repository = DisplayRepository(apiClient: _ApiClient(), dio: dio)
      ..setDisplay(DisplayModel.fromJson(displayJson()));

    backend.status = 503;
    expect(await repository.setDisplayDoorbellOverlay(false), isFalse);
    expect(backend.sent, [_only(false)]);
  });

  test('another setting leaves the doorbell overlay out', () async {
    // The admin may just have switched it, and this panel not know yet.
    repository.setDisplay(DisplayModel.fromJson(displayJson()));
    expect(await repository.setDisplayScreenSaver(false), isTrue);
    final body =
        verify(
              () => client.updateDisplaysModuleDisplayMe(
                body: captureAny(named: 'body'),
              ),
            ).captured.single
            as DisplaysModuleReqUpdateDisplay;
    expect(body.data!.screenSaver, isFalse);
    expect(body.data!.doorbellOverlay, isNull);
  });
}
