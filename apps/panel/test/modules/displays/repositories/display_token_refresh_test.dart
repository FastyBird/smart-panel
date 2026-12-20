import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/core/interceptors/token_refresh_interceptor.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter_test/flutter_test.dart';

/// Accepts one token, and replaces it when it is asked to.
class _Backend implements HttpClientAdapter {
  _Backend(this.validToken, this.nextToken);

  String validToken;
  final String nextToken;

  /// Holds back the answer to a refresh until it completes
  Completer<void>? refreshGate;
  Duration? refreshDelay;

  /// How many refreshes lose their answer, though the token is replaced
  int lostAnswers = 0;
  bool refuseRefresh = false;
  bool refuseRequests = false;

  int refreshes = 0;
  final List<String?> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    await requestStream?.drain<void>();
    final token = (options.headers['Authorization'] as String?)?.substring(7);

    if (!options.path.endsWith('/me/refresh-token')) {
      requests.add(token);

      return _answer(token == validToken && !refuseRequests ? 200 : 401, {});
    }

    refreshes++;
    await refreshGate?.future;
    if (refreshDelay case final delay?) {
      await Future<void>.delayed(delay);
    }

    if (refuseRefresh) {
      return _answer(401, {});
    }

    validToken = nextToken;

    if (lostAnswers > 0) {
      lostAnswers--;
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'connection lost',
      );
    }

    return _answer(200, {
      'status': 'success',
      'timestamp': '2026-12-19T12:00:00Z',
      'request_id': '89d8a4ee-4a3c-4a0e-b4f4-9f0b4a3a5a11',
      'path': options.path,
      'method': 'POST',
      'data': {
        'access_token': nextToken,
        'expires_at': '2027-12-19T12:00:00Z',
      },
      'metadata': {
        'request_duration_ms': 1,
        'server_time': '2026-12-19T12:00:00Z',
        'cpu_usage': 0,
      },
    });
  }

  ResponseBody _answer(int status, Map<String, dynamic> body) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  void close({bool force = false}) {}
}

String _token(Duration validFor) {
  final exp = DateTime.now().add(validFor).millisecondsSinceEpoch ~/ 1000;
  final claims = base64Url.encode(utf8.encode(jsonEncode({'exp': exp})));

  return 'header.$claims.signature';
}

void main() {
  final fresh = _token(const Duration(days: 365));
  final expiring = _token(const Duration(days: 29));

  late _Backend backend;
  late Dio dio;
  late DisplayRepository repository;
  late String? stored;

  void connect(String token, {String? nextToken}) {
    stored = token;
    backend = _Backend(token, nextToken ?? fresh);
    dio = Dio(BaseOptions(baseUrl: 'http://localhost/api/v1'))
      ..httpClientAdapter = backend;
    dio.options.headers['Authorization'] = 'Bearer $token';
    repository = DisplayRepository(apiClient: ApiClient(dio), dio: dio)
      ..setTokenCallbacks(
        onTokenRefreshed: (token) async => stored = token,
        getCurrentToken: () => stored,
      );
    dio.interceptors.add(TokenRefreshInterceptor(repository));
  }

  tearDown(() {
    repository.dispose();
    dio.close();
  });

  group('refreshExpiringToken', () {
    test('replaces a token with less than 30 days left', () async {
      connect(expiring);

      await repository.refreshExpiringToken();

      expect(stored, fresh);
      expect(dio.options.headers['Authorization'], 'Bearer $fresh');
    });

    test('leaves a token alone that is valid for longer', () async {
      connect(_token(const Duration(days: 31)), nextToken: expiring);

      await repository.refreshExpiringToken();

      expect(backend.refreshes, 0);
    });

    test('leaves a token alone whose expiry is not known', () async {
      connect('not-a-jwt');

      await repository.refreshExpiringToken();

      expect(backend.refreshes, 0);
    });

    test('asks again at once when the answer was lost', () {
      fakeAsync((async) {
        connect(expiring);
        backend.lostAnswers = 2;

        unawaited(repository.refreshExpiringToken());
        async.elapse(const Duration(seconds: 60));

        expect(backend.refreshes, 3);
        expect(stored, fresh);
      });
    });

    test('keeps the token when the refresh fails, and tries again later', () {
      fakeAsync((async) {
        connect(expiring);
        backend.refuseRefresh = true;

        var finished = false;
        repository.refreshExpiringToken().then((_) => finished = true);
        async.elapse(const Duration(seconds: 60));

        expect(finished, isTrue);
        expect(stored, expiring);

        backend.refuseRefresh = false;
        unawaited(repository.refreshExpiringToken());
        async.elapse(const Duration(seconds: 60));

        expect(stored, fresh);
      });
    });

    test('does not go on refreshing when a new token looks expiring too',
        () async {
      // The clock of the display is far ahead
      connect(expiring, nextToken: _token(const Duration(days: 1)));

      await repository.refreshExpiringToken();
      await repository.refreshExpiringToken();

      expect(backend.refreshes, 1);
    });
  });

  test('refreshes once for a check and a refused request at the same time',
      () async {
    connect(expiring);
    backend
      ..validToken = 'other'
      ..refreshGate = Completer<void>();

    final check = repository.refreshExpiringToken();
    final request = dio.get<void>('/modules/devices/devices');
    await pumpEventQueue();
    backend.refreshGate!.complete();
    await check;

    expect((await request).statusCode, 200);
    expect(backend.refreshes, 1);
    expect(backend.requests, [expiring, fresh]);
  });

  test('repeats a request sent with the replaced token without a refresh',
      () async {
    connect(expiring);
    await repository.refreshToken();

    final response = await dio.get<void>(
      '/modules/devices/devices',
      options: Options(headers: {'Authorization': 'Bearer $expiring'}),
    );

    expect(response.statusCode, 200);
    expect(backend.refreshes, 1);
    expect(backend.requests, [expiring, fresh]);
  });

  test('repeats a form upload', () async {
    connect(expiring);
    backend.validToken = 'other';

    // Refused, refreshed and repeated
    final first = await dio.post<void>(
      '/modules/buddy/audio',
      data: FormData.fromMap({'text': 'hello'}),
    );
    // Sent with the replaced token and repeated
    final second = await dio.post<void>(
      '/modules/buddy/audio',
      data: FormData.fromMap({'text': 'hello'}),
      options: Options(headers: {'Authorization': 'Bearer $expiring'}),
    );

    expect([first.statusCode, second.statusCode], [200, 200]);
    expect(backend.refreshes, 1);
  });

  test('gives up when the refresh itself is refused', () async {
    connect(expiring);
    backend
      ..validToken = 'other'
      ..refuseRefresh = true;

    await expectLater(
      dio.get<void>('/modules/devices/devices').timeout(
            const Duration(seconds: 5),
          ),
      throwsA(isA<DioException>()),
    );
    expect(backend.refreshes, 1);
  });

  test('a request refused with the new token too fails, and blocks nothing',
      () async {
    connect(expiring);
    backend.refuseRequests = true;

    Future<void> request() => dio
        .get<void>('/modules/devices/devices')
        .timeout(const Duration(seconds: 5));

    await Future.wait([
      expectLater(request(), throwsA(isA<DioException>())),
      expectLater(request(), throwsA(isA<DioException>())),
    ]);

    backend.refuseRequests = false;
    await request();
  });

  test('uses an answer that arrives after the timeout', () {
    fakeAsync((async) {
      connect(expiring);
      backend.refreshGate = Completer<void>();

      TokenRefreshResult? result;
      repository.refreshToken().then((value) => result = value);
      async.elapse(const Duration(seconds: 11));
      expect(result, TokenRefreshResult.failed);
      expect(stored, expiring);

      backend.refreshGate!.complete();
      async.flushMicrotasks();
      async.elapse(const Duration(seconds: 1));
      expect(stored, fresh);
      expect(dio.options.headers['Authorization'], 'Bearer $fresh');
    });
  });

  group('replaceRefusedToken', () {
    test('keeps the pairing when there is a replacement', () async {
      connect(expiring);
      backend.refreshGate = Completer<void>();

      unawaited(repository.refreshExpiringToken());
      await pumpEventQueue();
      final replaced = repository.replaceRefusedToken(expiring);
      backend.refreshGate!.complete();

      expect(await replaced, isTrue);
      expect(stored, fresh);
      expect(backend.refreshes, 1);
    });

    test('waits for an answer that takes longer than the timeout', () {
      fakeAsync((async) {
        connect(expiring);
        backend.refreshGate = Completer<void>();

        bool? paired;
        repository.replaceRefusedToken(expiring).then((value) => paired = value);
        async.elapse(const Duration(seconds: 50));
        expect(paired, isNull);

        backend.refreshGate!.complete();
        async.elapse(const Duration(minutes: 2));
        expect(paired, isTrue);
        expect(stored, fresh);
      });
    });

    test('gives up on a late refusal, not on a missing answer', () {
      fakeAsync((async) {
        connect(expiring);
        backend.lostAnswers = 100;

        bool? paired;
        repository.replaceRefusedToken(expiring).then((value) => paired = value);
        async.elapse(const Duration(minutes: 5));
        expect(paired, isNull);

        backend.refuseRefresh = true;
        async.elapse(const Duration(minutes: 2));
        expect(paired, isFalse);
      });
    });

    test('stops when the display is reset', () {
      fakeAsync((async) {
        connect(expiring);
        backend.lostAnswers = 100;

        bool? paired;
        repository.replaceRefusedToken(expiring).then((value) => paired = value);
        async.elapse(const Duration(seconds: 1));
        stored = null;
        async.elapse(const Duration(minutes: 2));

        expect(paired, isTrue);
      });
    });

    test('gives up when the refresh is refused', () async {
      connect(expiring);
      backend.refuseRefresh = true;

      expect(await repository.replaceRefusedToken(expiring), isFalse);
    });

    test('gives up when the replacement is refused as well', () async {
      connect(expiring);

      expect(await repository.replaceRefusedToken(expiring), isTrue);
      expect(await repository.replaceRefusedToken(fresh), isFalse);
      expect(backend.refreshes, 1);
    });

    test('gives up when every refusal arrives after the timeout', () {
      fakeAsync((async) {
        connect(expiring);
        backend
          ..refuseRefresh = true
          ..refreshDelay = const Duration(seconds: 11);

        bool? paired;
        repository
            .replaceRefusedToken(expiring)
            .then((value) => paired = value);
        async.elapse(const Duration(seconds: 20));

        expect(paired, isFalse);
      });
    });

    test('leaves the new token alone when the old one was refused', () async {
      connect(expiring);
      await repository.refreshToken();

      expect(await repository.replaceRefusedToken(expiring), isTrue);
      expect(backend.refreshes, 1);
      expect(stored, fresh);
    });
  });

  test('drops the new token when the display was reset meanwhile', () async {
    connect(expiring);
    backend.refreshGate = Completer<void>();

    final refresh = repository.refreshToken();
    await pumpEventQueue();
    stored = null;
    backend.refreshGate!.complete();

    expect(await refresh, TokenRefreshResult.failed);
    expect(stored, isNull);
  });

  test('does not use the new token when the display is reset while it is stored',
      () async {
    connect(expiring);
    repository.setTokenCallbacks(
      onTokenRefreshed: (_) async {
        stored = null;
        dio.options.headers.remove('Authorization');
      },
      getCurrentToken: () => stored,
    );

    expect(await repository.refreshToken(), TokenRefreshResult.failed);
    expect(dio.options.headers['Authorization'], isNull);
  });
}
