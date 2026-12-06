import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/modules/buddy/constants.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/message.dart';
import 'package:fastybird_smart_panel/modules/buddy/repositories/buddy.dart';
import 'package:flutter_test/flutter_test.dart';

/// Records POST bodies and answers with queued status codes. GET requests
/// (the silent reconcile) answer with an empty list.
class _FakeAdapter implements HttpClientAdapter {
  final List<int> statuses;
  final List<Map<String, dynamic>> postBodies = [];
  int _next = 0;

  _FakeAdapter(this.statuses);

  /// When true, the last status repeats forever.
  bool repeatLast = true;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.method == 'GET') {
      return _json(200, {'data': []});
    }

    postBodies.add(
      Map<String, dynamic>.from(options.data as Map<String, dynamic>),
    );

    final index = _next < statuses.length ? _next : statuses.length - 1;

    if (_next < statuses.length - 1 || repeatLast) {
      _next++;
    }

    final status = statuses[index];

    if (status == 201) {
      return _json(201, {
        'data': {
          'id': 'assistant-$index',
          'conversation_id': 'c1',
          'role': 'assistant',
          'content': 'hello',
          'created_at': '2026-12-06T10:00:00.000Z',
        },
      });
    }

    return _json(status, {'message': 'x'});
  }

  ResponseBody _json(int status, Map<String, dynamic> body) {
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

Dio _dio(_FakeAdapter adapter, {bool retry = false}) {
  final dio = Dio(BaseOptions(baseUrl: 'http://panel.test'));
  dio.httpClientAdapter = adapter;

  if (retry) {
    dio.interceptors.add(RetryInterceptor(dio, config: RetryConfig.testConfig));
  }

  return dio;
}

void main() {
  test('sends content and a new idempotency key with each message', () async {
    final adapter = _FakeAdapter([201]);
    final repository = BuddyRepository(dio: _dio(adapter));

    await repository.sendMessage('c1', 'first');
    await repository.sendMessage('c1', 'second');

    expect(adapter.postBodies, hasLength(2));

    final first = adapter.postBodies[0]['data'] as Map<String, dynamic>;
    final second = adapter.postBodies[1]['data'] as Map<String, dynamic>;

    expect(first['content'], 'first');
    expect(second['content'], 'second');
    expect(first['idempotency_key'], isA<String>());
    expect(second['idempotency_key'], isA<String>());
    expect(first['idempotency_key'], isNot(second['idempotency_key']));
  });

  test(
    'posts the same key again after replyPollInterval while the backend answers 409',
    () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));
        BuddyMessageModel? result;

        repository.sendMessage('c1', 'hi').then((m) => result = m);
        async.flushMicrotasks();
        async.elapse(const Duration(milliseconds: 10));

        expect(adapter.postBodies, hasLength(1));
        expect(repository.isSendingMessage, isTrue);

        async.elapse(BuddyModuleConstants.replyPollInterval);

        expect(adapter.postBodies, hasLength(2));
        expect(
          (adapter.postBodies[1]['data'] as Map)['idempotency_key'],
          (adapter.postBodies[0]['data'] as Map)['idempotency_key'],
        );
        expect(result?.role, BuddyMessageRole.assistant);
        expect(repository.isSendingMessage, isFalse);
      });
    },
  );

  test(
    'keeps waiting while 409 repeats and gives up at replySettleDeadline as requestTimeout',
    () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409]);
        final repository = BuddyRepository(dio: _dio(adapter));
        BuddyMessageModel? result = BuddyMessageModel(
          id: 'sentinel',
          conversationId: 'c1',
          role: BuddyMessageRole.user,
          content: '',
          createdAt: DateTime(2026),
        );
        var done = false;

        repository.sendMessage('c1', 'hi').then((m) {
          result = m;
          done = true;
        });
        async.flushMicrotasks();

        async.elapse(
          BuddyModuleConstants.replySettleDeadline - const Duration(seconds: 6),
        );

        expect(done, isFalse);
        expect(repository.isSendingMessage, isTrue);
        expect(adapter.postBodies.length, greaterThan(100));

        async.elapse(const Duration(seconds: 12));

        expect(done, isTrue);
        expect(result, isNull);
        expect(repository.errorType, BuddyErrorType.requestTimeout);
        expect(repository.isSendingMessage, isFalse);
        expect(repository.messages, isEmpty);

        final keys = adapter.postBodies
            .map((b) => (b['data'] as Map)['idempotency_key'])
            .toSet();

        expect(keys, hasLength(1));
      });
    },
  );

  test(
    'resends the same key when the retry interceptor repeats the request',
    () async {
      final adapter = _FakeAdapter([503, 201]);
      final repository = BuddyRepository(dio: _dio(adapter, retry: true));

      final result = await repository.sendMessage('c1', 'hi');

      expect(result?.role, BuddyMessageRole.assistant);
      expect(adapter.postBodies, hasLength(2));
      expect(
        (adapter.postBodies[1]['data'] as Map)['idempotency_key'],
        (adapter.postBodies[0]['data'] as Map)['idempotency_key'],
      );
    },
  );

  test('keeps the existing error handling for a 503', () async {
    final adapter = _FakeAdapter([503]);
    final repository = BuddyRepository(dio: _dio(adapter));

    final result = await repository.sendMessage('c1', 'hi');

    expect(result, isNull);
    expect(adapter.postBodies, hasLength(1));
    expect(repository.errorType, BuddyErrorType.providerNotConfigured);
    expect(repository.isProviderNotConfigured, isTrue);
    expect(repository.messages, isEmpty);
  });
}
