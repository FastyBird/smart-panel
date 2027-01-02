import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/modules/buddy/constants.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/message.dart';
import 'package:fastybird_smart_panel/modules/buddy/repositories/buddy.dart';
import 'package:fastybird_smart_panel/modules/buddy/service.dart';
import 'package:flutter_test/flutter_test.dart';

/// A POST with this status fails on the network instead of being answered.
const int _dropped = 0;

/// Records POST bodies and answers with queued status codes. GET requests
/// (the silent reconcile) answer with [storedMessages].
class _FakeAdapter implements HttpClientAdapter {
  final List<int> statuses;
  final List<Map<String, dynamic>> postBodies = [];
  int _next = 0;

  _FakeAdapter(this.statuses);

  /// When true, the last status repeats forever.
  bool repeatLast = true;

  /// How long a POST takes to be answered.
  Duration postDuration = Duration.zero;

  /// The bodies of error answers by status; others answer as a gateway does.
  Map<int, Map<String, dynamic>> errorBodies = {};

  List<Map<String, dynamic>> storedMessages = [];

  /// Whether GET requests fail on the network.
  bool failGets = false;

  /// How long a GET takes to be answered.
  Duration getDuration = Duration.zero;

  /// The paths of the GET requests.
  final List<String> getPaths = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    if (options.method == 'GET') {
      getPaths.add(options.path);

      final answer = {'data': storedMessages};

      if (getDuration > Duration.zero) {
        await Future<void>.delayed(getDuration);
      }

      if (failGets) {
        throw const SocketException('connection lost');
      }

      return _json(200, answer);
    }

    if (options.method == 'DELETE') {
      return _json(204, {});
    }

    final data = options.data;

    postBodies.add(
      data is Map<String, dynamic>
          ? Map<String, dynamic>.from(data)
          : data is FormData
              ? {
                  for (final field in data.fields) field.key: field.value,
                  for (final file in data.files) file.key: file.value.length,
                }
              : {},
    );

    final index = _next < statuses.length ? _next : statuses.length - 1;

    if (_next < statuses.length - 1 || repeatLast) {
      _next++;
    }

    final status = statuses[index];

    if (postDuration > Duration.zero) {
      await Future<void>.delayed(postDuration);
    }

    if (status == _dropped) {
      throw const SocketException('connection lost');
    }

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

    return _json(status, errorBodies[status] ?? {'message': 'x'});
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

  test('measures replySettleDeadline across the requests and the waits', () {
    fakeAsync((async) {
      final adapter = _FakeAdapter([409])
        ..postDuration = const Duration(seconds: 4);
      final repository = BuddyRepository(dio: _dio(adapter));
      var done = false;

      repository.sendMessage('c1', 'hi').then((_) => done = true);

      async.elapse(
        BuddyModuleConstants.replySettleDeadline - const Duration(seconds: 1),
      );

      expect(done, isFalse);

      async.elapse(const Duration(seconds: 2));

      expect(done, isTrue);
      expect(repository.errorType, BuddyErrorType.requestTimeout);

      final posts = adapter.postBodies.length;

      async.elapse(const Duration(minutes: 1));

      expect(adapter.postBodies, hasLength(posts));
    });
  });

  test('bounds a stalled request by replySettleDeadline', () {
    fakeAsync((async) {
      final adapter = _FakeAdapter([409])
        ..postDuration = const Duration(days: 1);
      final repository = BuddyRepository(dio: _dio(adapter, retry: true));
      var done = false;

      repository.sendMessage('c1', 'hi').then((_) => done = true);

      async.elapse(
        BuddyModuleConstants.replySettleDeadline + const Duration(seconds: 1),
      );

      expect(done, isTrue);
      expect(repository.errorType, BuddyErrorType.requestTimeout);
      expect(repository.isSendingMessage, isFalse);
      expect(adapter.postBodies, hasLength(1));
    });
  });

  group('audio sends', () {
    final recording = Uint8List.fromList([1, 2, 3, 4]);

    String? audioKey(_FakeAdapter adapter, int index) =>
        adapter.postBodies[index]['idempotency_key'] as String?;

    test('sends the audio with a new idempotency key for each recording', () async {
      final adapter = _FakeAdapter([201]);
      final repository = BuddyRepository(dio: _dio(adapter));

      await repository.sendAudioMessage('c1', recording, 'audio/wav');
      await repository.sendAudioMessage('c1', recording, 'audio/wav');

      expect(adapter.postBodies, hasLength(2));
      expect(adapter.postBodies[0]['audio'], recording.length);
      expect(audioKey(adapter, 0), isA<String>());
      expect(audioKey(adapter, 1), isA<String>());
      expect(audioKey(adapter, 1), isNot(audioKey(adapter, 0)));
    });

    for (final (label, body, stt) in [
      ('the STT provider', {'message': 'No STT provider is configured.'}, true),
      (
        'a replayed failure',
        {'statusCode': 503, 'code': 'message-request-failed', 'message': 'The original request failed.'},
        false,
      ),
      (
        'a failed send of the STT provider',
        {'statusCode': 503, 'code': 'message-request-failed', 'message': 'No STT provider is configured.'},
        true,
      ),
    ]) {
      test('marks STT as not configured after a 503 of $label: $stt', () async {
        final adapter = _FakeAdapter([503])..errorBodies = {503: body};
        final repository = BuddyRepository(dio: _dio(adapter));

        await repository.sendAudioMessage('c1', recording, 'audio/wav');

        expect(repository.isSttNotConfigured, stt);
        expect(repository.errorType, isNotNull);
      });
    }

    for (final status in [_dropped, 502, 503, 504]) {
      test('resends the same key and audio when the retry interceptor repeats the request after $status', () async {
        final adapter = _FakeAdapter([status, 201]);
        final repository = BuddyRepository(dio: _dio(adapter, retry: true));

        final result = await repository.sendAudioMessage('c1', recording, 'audio/wav');

        expect(result?.role, BuddyMessageRole.assistant);
        expect(adapter.postBodies, hasLength(2));
        expect(adapter.postBodies[1]['audio'], recording.length);
        expect(audioKey(adapter, 1), audioKey(adapter, 0));
      });
    }

    test('releases the upload before publishing a reply during a slow reconcile', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));
        final service = BuddyService(buddyRepository: repository);
        repository.fetchConversationMessages('c1');
        async.elapse(const Duration(milliseconds: 10));
        adapter.getDuration = const Duration(seconds: 2);
        final order = <String>[];
        repository.addListener(() {
          if (repository.messages.any((m) => m.role == BuddyMessageRole.assistant)) {
            order.add('reply');
          }
        });
        service.sendAudioMessage(recording, 'audio/wav', onAnswered: () => order.add('answered'))
            .then((_) => order.add('done'));
        async.elapse(const Duration(milliseconds: 10));
        expect(order, isEmpty);
        async.elapse(BuddyModuleConstants.replyPollInterval);
        expect(order, ['answered', 'reply']);
        async.elapse(const Duration(seconds: 3));
        expect(order.last, 'done');
        expect(order.where((entry) => entry == 'answered'), hasLength(1));
        service.dispose();
        repository.dispose();
      });
    });

    test('cancelling voice activation prevents a pending 409 audio retry', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));
        final token = CancelToken();

        repository.sendAudioMessage('c1', recording, 'audio/wav', cancelToken: token);
        async.elapse(const Duration(milliseconds: 10));
        expect(adapter.postBodies, hasLength(1));

        token.cancel();
        async.elapse(BuddyModuleConstants.replySettleDeadline);
        expect(adapter.postBodies, hasLength(1));
        expect(repository.isSendingMessage, isFalse);
        expect(repository.messages, isEmpty);
      });
    });

    test('an audio cancellation can settle after Buddy is disposed', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409]);
        final repository = BuddyRepository(dio: _dio(adapter));
        final token = CancelToken();

        repository.sendAudioMessage('c1', recording, 'audio/wav', cancelToken: token);
        async.elapse(const Duration(milliseconds: 10));
        token.cancel();
        repository.dispose();
        async.elapse(BuddyModuleConstants.replySettleDeadline);
        expect(adapter.postBodies, hasLength(1));
        expect(repository.isSendingMessage, isFalse);
      });
    });

    test('posts the same key and audio again after replyPollInterval while the backend answers 409', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));
        BuddyMessageModel? result;

        repository.sendAudioMessage('c1', recording, 'audio/wav').then((m) => result = m);
        async.flushMicrotasks();
        async.elapse(const Duration(milliseconds: 10));

        expect(adapter.postBodies, hasLength(1));
        expect(repository.isSendingMessage, isTrue);

        async.elapse(BuddyModuleConstants.replyPollInterval);

        expect(adapter.postBodies, hasLength(2));
        expect(adapter.postBodies[1]['audio'], recording.length);
        expect(audioKey(adapter, 1), audioKey(adapter, 0));
        expect(result?.role, BuddyMessageRole.assistant);
        expect(repository.isSendingMessage, isFalse);
      });
    });

    test('gives up at replySettleDeadline as requestTimeout while 409 repeats', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409]);
        final repository = BuddyRepository(dio: _dio(adapter, retry: true));
        var done = false;

        repository.sendAudioMessage('c1', recording, 'audio/wav').then((_) => done = true);

        async.elapse(BuddyModuleConstants.replySettleDeadline - const Duration(seconds: 6));

        expect(done, isFalse);

        async.elapse(const Duration(seconds: 12));

        expect(done, isTrue);
        expect(repository.errorType, BuddyErrorType.requestTimeout);
        expect(repository.isSendingMessage, isFalse);
        expect(repository.messages, isEmpty);
        expect(
          List.generate(adapter.postBodies.length, (i) => audioKey(adapter, i)).toSet(),
          hasLength(1),
        );
      });
    });

    test('does not add the reply to another conversation opened during the send', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));
        BuddyMessageModel? result;

        repository.fetchConversationMessages('c1');
        async.elapse(const Duration(milliseconds: 10));
        repository.sendAudioMessage('c1', recording, 'audio/wav').then((m) => result = m);
        async.elapse(const Duration(milliseconds: 10));

        adapter.storedMessages = [
          {
            'id': 'other',
            'conversation_id': 'c2',
            'role': 'assistant',
            'content': 'hello',
            'created_at': '2026-12-06T10:00:00.000Z',
          },
        ];
        repository.fetchConversationMessages('c2');
        async.elapse(const Duration(milliseconds: 10));

        async.elapse(BuddyModuleConstants.replyPollInterval);

        expect(result?.id, 'assistant-1');
        expect(repository.messages.map((m) => m.id), ['other']);
        expect(repository.isSendingMessage, isFalse);
      });
    });

    test('shows a reply once that a refresh loaded while it was asked for', () async {
      final adapter = _FakeAdapter([_dropped, 201])
        ..postDuration = const Duration(milliseconds: 50);
      final repository = BuddyRepository(dio: _dio(adapter, retry: true));

      await repository.fetchConversationMessages('c1');

      final sending = repository.sendAudioMessage('c1', recording, 'audio/wav');

      adapter.storedMessages = [
        {
          'id': 'assistant-1',
          'conversation_id': 'c1',
          'role': 'assistant',
          'content': 'hello',
          'created_at': '2026-12-06T10:00:00.000Z',
        },
      ];

      await Future<void>.delayed(const Duration(milliseconds: 60));
      await repository.fetchConversationMessages('c1');
      await sending;

      expect(repository.messages.where((m) => m.id == 'assistant-1'), hasLength(1));
    });
  });

  group('another conversation opened during a send', () {
    Map<String, dynamic> stored(String id, String conversationId) => {
      'id': id,
      'conversation_id': conversationId,
      'role': 'assistant',
      'content': 'hello',
      'created_at': '2026-12-06T10:00:00.000Z',
    };

    test('keeps its messages when the reply arrives', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));
        BuddyMessageModel? result;

        repository.fetchConversationMessages('c1');
        async.elapse(const Duration(milliseconds: 10));
        repository.sendMessage('c1', 'hi').then((m) => result = m);
        async.elapse(const Duration(milliseconds: 10));

        adapter.storedMessages = [stored('other', 'c2')];
        repository.fetchConversationMessages('c2');
        async.elapse(const Duration(milliseconds: 10));
        adapter.storedMessages = [stored('assistant-1', 'c1')];
        adapter.getPaths.clear();

        async.elapse(BuddyModuleConstants.replyPollInterval);

        expect(result?.id, 'assistant-1');
        expect(repository.messages.map((m) => m.id), ['other']);
        expect(adapter.getPaths, isEmpty);
        expect(repository.isSendingMessage, isFalse);
      });
    });

    test('keeps its messages when the reconcile after the reply answers', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([201]);
        final repository = BuddyRepository(dio: _dio(adapter));

        repository.fetchConversationMessages('c1');
        async.elapse(const Duration(milliseconds: 10));

        adapter
          ..storedMessages = [stored('assistant-0', 'c1')]
          ..getDuration = const Duration(seconds: 5);
        repository.sendMessage('c1', 'hi');
        async.elapse(const Duration(seconds: 1));

        adapter
          ..storedMessages = [stored('other', 'c2')]
          ..getDuration = Duration.zero;
        repository.fetchConversationMessages('c2');
        async.elapse(const Duration(seconds: 10));

        expect(repository.messages.map((m) => m.id), ['other']);
      });
    });
  });

  test('shows no alreadyAnswered notice in a conversation opened during the send', () {
    fakeAsync((async) {
      final adapter = _FakeAdapter([_dropped, 409, 201])
        ..storedMessages = [
          {
            'id': 'assistant-2',
            'conversation_id': 'c1',
            'role': 'assistant',
            'content': 'hello',
            'created_at': '2026-12-06T10:00:00.000Z',
          },
        ];
      final repository = BuddyRepository(dio: _dio(adapter));
      var done = false;

      repository.fetchConversationMessages('c1');
      async.elapse(const Duration(milliseconds: 10));
      repository.sendMessage('c1', 'hi');
      async.elapse(const Duration(milliseconds: 10));
      repository.sendMessage('c1', 'hi').then((_) => done = true);
      async.elapse(const Duration(milliseconds: 10));

      adapter.storedMessages = [];
      repository.fetchConversationMessages('c2');
      async.elapse(BuddyModuleConstants.replyPollInterval);

      expect(done, isTrue);
      expect(adapter.postBodies, hasLength(3));
      expect(repository.errorType, isNull);
      expect(repository.messages, isEmpty);
    });
  });

  test('bounds the reconcile after the reply by reconcileTimeout', () {
    fakeAsync((async) {
      final adapter = _FakeAdapter([201]);
      final repository = BuddyRepository(dio: _dio(adapter));
      BuddyMessageModel? result;

      repository.fetchConversationMessages('c1');
      async.elapse(const Duration(milliseconds: 10));

      adapter.getDuration = const Duration(days: 1);
      repository.sendMessage('c1', 'hi').then((m) => result = m);

      async.elapse(
        BuddyModuleConstants.reconcileTimeout + const Duration(seconds: 1),
      );

      expect(result?.id, 'assistant-0');
      expect(repository.messages.map((m) => m.id), ['assistant-0']);
      expect(repository.errorType, isNull);
    });
  });

  group('a reply that arrives near replySettleDeadline', () {
    final storedConversation = [
      {
        'id': 'user-0',
        'conversation_id': 'c1',
        'role': 'user',
        'content': 'hi',
        'created_at': '2026-12-06T10:00:00.000Z',
      },
      {
        'id': 'assistant-0',
        'conversation_id': 'c1',
        'role': 'assistant',
        'content': 'hello',
        'created_at': '2026-12-06T10:00:01.000Z',
      },
    ];

    for (final (label, send) in [
      ('a text send', (BuddyRepository r) => r.sendMessage('c1', 'hi')),
      (
        'an audio send',
        (BuddyRepository r) => r.sendAudioMessage('c1', Uint8List.fromList([1, 2, 3]), 'audio/wav'),
      ),
    ]) {
      test('still shows the stored user message after $label', () {
        fakeAsync((async) {
          final adapter = _FakeAdapter([201]);
          final repository = BuddyRepository(dio: _dio(adapter));
          BuddyMessageModel? result;

          repository.fetchConversationMessages('c1');
          async.elapse(const Duration(milliseconds: 10));

          adapter
            ..postDuration = BuddyModuleConstants.replySettleDeadline - const Duration(seconds: 1)
            ..getDuration = const Duration(seconds: 5)
            ..storedMessages = storedConversation;
          send(repository).then((m) => result = m);

          async.elapse(
            BuddyModuleConstants.replySettleDeadline + const Duration(seconds: 10),
          );

          expect(result?.id, 'assistant-0');
          expect(repository.messages.map((m) => m.id), ['user-0', 'assistant-0']);
          expect(repository.errorType, isNull);
        });
      });
    }
  });

  group('unsettled sends', () {
    String keyOf(_FakeAdapter adapter, int index) =>
        (adapter.postBodies[index]['data'] as Map)['idempotency_key'] as String;

    test(
      'reuses the key after the connection dropped, until the send settles',
      () async {
        final adapter = _FakeAdapter([_dropped, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));

        await repository.sendMessage('c1', 'hi');
        await repository.sendMessage('c1', 'hi');
        await repository.sendMessage('c1', 'hi');

        expect(keyOf(adapter, 1), keyOf(adapter, 0));
        expect(keyOf(adapter, 2), isNot(keyOf(adapter, 0)));
      },
    );

    test('keeps one key per text and conversation', () async {
      final adapter = _FakeAdapter([_dropped]);
      final repository = BuddyRepository(dio: _dio(adapter));

      await repository.sendMessage('c1', 'first');
      await repository.sendMessage('c1', 'second');
      await repository.sendMessage('c2', 'first');
      await repository.sendMessage('c1', 'first');
      await repository.sendMessage('c1', 'second');

      expect(
        {keyOf(adapter, 0), keyOf(adapter, 1), keyOf(adapter, 2)},
        hasLength(3),
      );
      expect(keyOf(adapter, 3), keyOf(adapter, 0));
      expect(keyOf(adapter, 4), keyOf(adapter, 1));
    });

    for (final status in [401, 403, 408, 429, 500, 502, 503, 504]) {
      test('reuses the key after $status that the send did not answer', () async {
        final adapter = _FakeAdapter([status, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));

        await repository.sendMessage('c1', 'hi');
        await repository.sendMessage('c1', 'hi');

        expect(keyOf(adapter, 1), keyOf(adapter, 0));
      });
    }

    for (final (status, body) in [
      (400, {'message': 'x'}),
      (404, {'message': 'x'}),
      (422, {'message': 'x'}),
      (500, {'statusCode': 500, 'code': 'message-request-failed', 'message': 'x'}),
      (503, {'statusCode': 503, 'code': 'message-request-failed', 'message': 'x'}),
      (504, {'statusCode': 504, 'code': 'message-request-failed', 'message': 'x'}),
    ]) {
      test('uses a new key after the backend failed with $status', () async {
        final adapter = _FakeAdapter([status, 201])
          ..errorBodies = {status: body};
        final repository = BuddyRepository(dio: _dio(adapter));

        await repository.sendMessage('c1', 'hi');
        await repository.sendMessage('c1', 'hi');

        expect(keyOf(adapter, 1), isNot(keyOf(adapter, 0)));
      });
    }

    for (final status in [500, 503]) {
      test('tells that actions may have run when the failed send with $status says so', () async {
        final adapter = _FakeAdapter([status])
          ..errorBodies = {
            status: {
              'statusCode': status,
              'code': 'message-request-failed',
              'message': 'x',
              'actions_may_have_run': true,
            },
          };
        final repository = BuddyRepository(dio: _dio(adapter));

        await repository.sendMessage('c1', 'hi');

        expect(repository.errorType, BuddyErrorType.actionsMayHaveRun);
      });
    }

    test('reuses the key after a reply that did not parse', () async {
      // The post went through, but the reply cannot be read: the backend may
      // have run the message, so the same text must carry the same key.
      final adapter = _FakeAdapter([200, 201])
        ..errorBodies = {
          200: {
            'data': {
              'id': 'a1',
              'conversation_id': 'c1',
              'role': 'assistant',
              'content': 'hello',
              'created_at': 'not a time',
            },
          },
        };
      final repository = BuddyRepository(dio: _dio(adapter));

      expect(await repository.sendMessage('c1', 'hi'), isNull);
      expect(repository.errorType, BuddyErrorType.sendMessage);

      await repository.sendMessage('c1', 'hi');

      expect(keyOf(adapter, 1), keyOf(adapter, 0));
    });

    test('reuses the key after a reply without a message', () async {
      final adapter = _FakeAdapter([200, 201])
        ..errorBodies = {
          200: {'data': null},
        };
      final repository = BuddyRepository(dio: _dio(adapter));

      expect(await repository.sendMessage('c1', 'hi'), isNull);

      await repository.sendMessage('c1', 'hi');

      expect(keyOf(adapter, 1), keyOf(adapter, 0));
    });

    test('does not retry an answer that the send has ended', () async {
      for (final audio in [false, true]) {
        final adapter = _FakeAdapter([500, _dropped])
          ..errorBodies = {
            500: {
              'statusCode': 500,
              'code': 'message-request-failed',
              'message': 'x',
              'actions_may_have_run': true,
            },
          };
        final repository = BuddyRepository(dio: _dio(adapter, retry: true));

        if (audio) {
          await repository.sendAudioMessage('c1', Uint8List(4), 'audio/wav');
        } else {
          await repository.sendMessage('c1', 'hi');
        }

        expect(adapter.postBodies, hasLength(1), reason: 'audio $audio');
        expect(repository.errorType, BuddyErrorType.actionsMayHaveRun);
      }
    });

    for (final (status, body) in [
      (502, {'statusCode': 502, 'message': 'x'}),
      (504, {'statusCode': 504, 'message': 'x'}),
      (500, {'status': 'error', 'error': <String, dynamic>{}}),
    ]) {
      test('reuses the key after a JSON $status that does not end the send', () async {
        final adapter = _FakeAdapter([status, 201])
          ..errorBodies = {status: body};
        final repository = BuddyRepository(dio: _dio(adapter));

        await repository.sendMessage('c1', 'hi');
        await repository.sendMessage('c1', 'hi');

        expect(keyOf(adapter, 1), keyOf(adapter, 0));
      });
    }

    test('shows a reply once that a refresh loaded while it was asked for', () async {
      final adapter = _FakeAdapter([_dropped, 201])
        ..postDuration = const Duration(milliseconds: 50);
      final repository = BuddyRepository(dio: _dio(adapter));

      await repository.sendMessage('c1', 'hi');

      adapter.storedMessages = [
        {
          'id': 'assistant-1',
          'conversation_id': 'c1',
          'role': 'assistant',
          'content': 'hello',
          'created_at': '2026-12-06T10:00:00.000Z',
        },
      ];

      final sending = repository.sendMessage('c1', 'hi');

      await repository.fetchConversationMessages('c1');

      // Nothing replaces the list after the reply arrives
      adapter.failGets = true;

      final result = await sending;

      expect(result?.id, 'assistant-1');
      expect(repository.errorType, isNull);
      expect(repository.messages.map((m) => m.id), ['assistant-1']);
    });

    test('reuses the key after replySettleDeadline', () {
      fakeAsync((async) {
        final adapter = _FakeAdapter([409]);
        final repository = BuddyRepository(dio: _dio(adapter));

        repository.sendMessage('c1', 'hi');
        async.elapse(
          BuddyModuleConstants.replySettleDeadline + const Duration(seconds: 6),
        );

        final posts = adapter.postBodies.length;

        repository.sendMessage('c1', 'hi');
        async.elapse(const Duration(seconds: 1));

        expect(adapter.postBodies, hasLength(posts + 1));
        expect(keyOf(adapter, posts), keyOf(adapter, 0));
      });
    });

    test('keeps a failed send for a retry until its key expires', () async {
      var now = DateTime(2026, 12, 6, 10);
      final adapter = _FakeAdapter([_dropped]);
      final repository = BuddyRepository(dio: _dio(adapter), now: () => now);

      await repository.sendMessage('c1', 'hi');
      expect(repository.hasKeptSend('c1', 'hi'), isTrue);

      // A retry near the end fails again; the key keeps its first time.
      now = now.add(
        BuddyModuleConstants.unsettledSendReuse - const Duration(seconds: 1),
      );
      await repository.sendMessage('c1', 'hi', onlyIfKept: true);
      expect(adapter.postBodies, hasLength(2));
      expect(repository.hasKeptSend('c1', 'hi'), isTrue);

      now = now.add(const Duration(seconds: 1));
      expect(repository.hasKeptSend('c1', 'hi'), isFalse);

      // A retry after that posts nothing rather than use a new key.
      expect(
        await repository.sendMessage('c1', 'hi', onlyIfKept: true),
        isNull,
      );
      expect(adapter.postBodies, hasLength(2));
    });

    test('never sends a retry under a new key when the key expires '
        'during the call', () async {
      var now = DateTime(2026, 12, 6, 10);
      var tick = false;
      final adapter = _FakeAdapter([_dropped]);
      final repository = BuddyRepository(
        dio: _dio(adapter),
        now: () {
          final at = now;

          // Each read moves the clock on a second.
          if (tick) now = now.add(const Duration(seconds: 1));

          return at;
        },
      );

      await repository.sendMessage('c1', 'hi');

      now = now.add(
        BuddyModuleConstants.unsettledSendReuse - const Duration(seconds: 1),
      );
      tick = true;

      await repository.sendMessage('c1', 'hi', onlyIfKept: true);

      // The key was kept when the retry took it: it goes out, under it.
      expect(adapter.postBodies, hasLength(2));
      expect(keyOf(adapter, 1), keyOf(adapter, 0));
    });

    test('has no kept send for a text that was never sent', () {
      final repository = BuddyRepository(dio: _dio(_FakeAdapter([201])));

      expect(repository.hasKeptSend('c1', 'hi'), isFalse);
    });

    test('uses a new key once unsettledSendReuse passed', () async {
      var now = DateTime(2026, 12, 6, 10);
      final adapter = _FakeAdapter([_dropped]);
      final repository = BuddyRepository(dio: _dio(adapter), now: () => now);

      await repository.sendMessage('c1', 'hi');

      now = now.add(
        BuddyModuleConstants.unsettledSendReuse - const Duration(seconds: 1),
      );

      await repository.sendMessage('c1', 'hi');

      now = now.add(const Duration(seconds: 1));

      await repository.sendMessage('c1', 'hi');

      expect(keyOf(adapter, 1), keyOf(adapter, 0));
      expect(keyOf(adapter, 2), isNot(keyOf(adapter, 0)));
    });

    test('forgets the keys of a deleted conversation', () async {
      final adapter = _FakeAdapter([_dropped]);
      final repository = BuddyRepository(dio: _dio(adapter));

      await repository.sendMessage('c1', 'hi');
      await repository.deleteConversation('c1');
      await repository.sendMessage('c1', 'hi');

      expect(keyOf(adapter, 1), isNot(keyOf(adapter, 0)));
    });

    test(
      'does not post again when the reused key answers with a reply already shown',
      () async {
        final adapter = _FakeAdapter([_dropped, 201]);
        final repository = BuddyRepository(dio: _dio(adapter));

        await repository.sendMessage('c1', 'turn on the lights');

        // The first send went through after all and its reply is on screen
        adapter.storedMessages = [
          {
            'id': 'assistant-1',
            'conversation_id': 'c1',
            'role': 'assistant',
            'content': 'hello',
            'created_at': '2026-12-06T10:00:00.000Z',
          },
        ];
        await repository.fetchConversationMessages('c1');

        final result = await repository.sendMessage('c1', 'turn on the lights');

        expect(result, isNull);
        expect(adapter.postBodies, hasLength(2));
        expect(keyOf(adapter, 1), keyOf(adapter, 0));
        expect(repository.messages.map((m) => m.id), ['assistant-1']);
        expect(repository.errorType, BuddyErrorType.alreadyAnswered);
        expect(repository.isSendingMessage, isFalse);

        // Sending it once more is an explicit new send
        await repository.sendMessage('c1', 'turn on the lights');

        expect(adapter.postBodies, hasLength(3));
        expect(keyOf(adapter, 2), isNot(keyOf(adapter, 0)));
        expect(repository.errorType, isNull);
      },
    );
  });
}
