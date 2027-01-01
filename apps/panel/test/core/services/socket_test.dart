import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:flutter_test/flutter_test.dart';

/// Speaks just enough of the Socket.IO protocol to admit or refuse a client by its token.
Future<HttpServer> _startBackend(
  Set<String> validTokens,
  List<String> failures, {
  Map<String, dynamic>? commandAnswer,
  List<Map>? authentications,
  List<String>? scopePackets,
}) async {
  final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);

  server.listen((request) async {
    final socket = await WebSocketTransformer.upgrade(request);

    socket.add(
      '0${jsonEncode({'sid': 'engine', 'upgrades': <String>[], 'pingInterval': 25000, 'pingTimeout': 20000, 'maxPayload': 1000000})}',
    );
    socket.listen((packet) {
      final command = packet is String
          ? RegExp(r'^42(\d+)\["command"').firstMatch(packet)
          : null;

      final scope = packet is String
          ? RegExp(
              r'^42(\d+)(\["display-scope-(?:start|status)".*\])$',
            ).firstMatch(packet)
          : null;
      if (scope != null) {
        final args = jsonDecode(scope.group(2)!) as List;
        expect(args.last, <String, dynamic>{});
        scopePackets?.add(args.first as String);
        final start = args.first == 'display-scope-start';
        const id = '00002059-0000-4000-8000-000000000001';
        if (start) {
          for (final event in [
            'security:status',
            'DevicesModule.ChannelInput.Occurrence',
            'DisplaysModule.DisplayCommand.Execute',
            'IntentsModule.Intent.Completed',
          ]) {
            socket.add(
              '42${jsonEncode([
                'event',
                {
                  'event': event,
                  'payload': <String, dynamic>{'private': true},
                  'metadata': {'timestamp': '2026-12-30T12:00:00Z'},
                },
              ])}',
            );
          }
        }
        socket.add(
          '43${scope.group(1)}${jsonEncode([
            {'stream_id': id, if (start) 'protocol': '1' else 'sequence': 0},
          ])}',
        );
        if (start) {
          socket.add(
            '42${jsonEncode([
              'display-scope',
              {'stream_id': id, 'sequence': 0, 'kind': 'ready', 'revision': 'a' * 64},
            ])}',
          );
        }
        return;
      }

      if (command != null) {
        socket.add('43${command.group(1)}${jsonEncode([commandAnswer])}');

        return;
      }

      if (packet is! String || !packet.startsWith('40')) return;

      if (failures.isNotEmpty) {
        socket.add('44${jsonEncode({'message': failures.removeAt(0)})}');

        return;
      }

      final auth = jsonDecode(packet.substring(2)) as Map;
      authentications?.add(auth);
      final token = auth['token'];

      socket.add(
        validTokens.contains(token)
            ? '40${jsonEncode({'sid': 'client'})}'
            : '44${jsonEncode({'message': 'Unauthorized'})}',
      );
    });
  });

  return server;
}

void main() {
  test(
    'scoped auth, private delivery and both ACKs share one display socket',
    () async {
      final auth = <Map>[];
      final requests = <String>[];
      final backend = await _startBackend(
        {'token'},
        [],
        authentications: auth,
        scopePackets: requests,
      );
      final socket = SocketService();
      final ready = Completer<Object?>();
      final admitted = Completer<void>();
      final seen = <String>[];
      try {
        expect(socket.authentication('token'), {'token': 'token'});
        socket.onDisplayScope = ready.complete;
        socket.addConnectionListener((value) {
          if (value) admitted.complete();
        });
        for (final name in [
          'security:status',
          'DevicesModule.ChannelInput.Occurrence',
          'DisplaysModule.DisplayCommand.Execute',
          'IntentsModule.*',
        ]) {
          socket.registerEventHandler(name, (event, payload) {
            expect(payload['private'], isTrue);
            seen.add(event);
          });
        }
        socket.initialize('token', 'http://127.0.0.1:${backend.port}/api/v1');
        await admitted.future.timeout(const Duration(seconds: 5));
        final start = Completer<Object?>();
        socket.requestDisplayScope('display-scope-start', start.complete);
        final ticket = await start.future as Map;
        expect(ticket['protocol'], '1');
        expect((await ready.future as Map)['stream_id'], ticket['stream_id']);
        final status = Completer<Object?>();
        socket.requestDisplayScope('display-scope-status', status.complete);
        expect(await status.future, {
          'stream_id': ticket['stream_id'],
          'sequence': 0,
        });
        expect(auth, [
          {'token': 'token', 'display_scope': '1'},
        ]);
        expect(requests, ['display-scope-start', 'display-scope-status']);
        expect(seen, [
          'security:status',
          'DevicesModule.ChannelInput.Occurrence',
          'DisplaysModule.DisplayCommand.Execute',
          'IntentsModule.Intent.Completed',
        ]);
      } finally {
        socket.dispose();
        await backend.close(force: true);
      }
    },
  );

  test(
    'a replacement waits for fresh protocol discovery before connecting',
    () async {
      final auth = <Map>[];
      final backend = await _startBackend(
        {'first', 'next'},
        [],
        authentications: auth,
      );
      final socket = SocketService();
      final first = Completer<void>();
      final next = Completer<void>();
      final discovering = Completer<void>();
      final admitted = Completer<bool>();
      final url = 'http://127.0.0.1:${backend.port}/api/v1';
      try {
        socket.onDisplayScope = (_) {};
        socket.beforeReconnect = () {
          discovering.complete();
          return admitted.future;
        };
        socket.addConnectionListener((connected) {
          if (connected) (first.isCompleted ? next : first).complete();
        });
        socket.initialize('first', url);
        await first.future.timeout(const Duration(seconds: 5));
        socket.initialize('next', url);
        await discovering.future.timeout(const Duration(seconds: 5));
        expect(auth, [
          {'token': 'first', 'display_scope': '1'},
        ]);
        admitted.complete(true);
        await next.future.timeout(const Duration(seconds: 5));
        expect(auth.last, {'token': 'next', 'display_scope': '1'});
        expect(auth, hasLength(2));
      } finally {
        socket.dispose();
        await backend.close(force: true);
      }
    },
  );

  test(
    'exposes only the live Socket.IO session, separate from the engine id',
    () async {
      final backend = await _startBackend({'token'}, []);
      final socket = SocketService();
      final connected = Completer<String?>();
      try {
        expect(socket.sessionId, isNull);
        socket.addConnectionListener((online) {
          if (online && !connected.isCompleted) {
            connected.complete(socket.sessionId);
          }
        });
        socket.initialize('token', 'http://127.0.0.1:${backend.port}/api/v1');
        expect(
          await connected.future.timeout(const Duration(seconds: 10)),
          'client',
        );
      } finally {
        socket.dispose();
        await backend.close(force: true);
      }
      expect(socket.sessionId, isNull);
    },
  );

  group('SocketService command answer', () {
    Future<SocketCommandResponseModel?> answerTo(
      List<Map<String, dynamic>> results,
    ) async {
      final backend = await _startBackend(
        {'token'},
        [],
        commandAnswer: {'status': 'ok', 'message': 'done', 'results': results},
      );
      final service = SocketService();
      final connected = Completer<void>();
      final answer = Completer<SocketCommandResponseModel?>();

      try {
        service.addConnectionListener((isConnected) {
          if (isConnected && !connected.isCompleted) connected.complete();
        });
        service.initialize('token', 'http://127.0.0.1:${backend.port}/api/v1');
        await connected.future.timeout(const Duration(seconds: 10));
        unawaited(
          service.sendCommand('event', {}, 'handler', onAck: answer.complete),
        );

        return await answer.future.timeout(const Duration(seconds: 10));
      } finally {
        service.dispose();
        await backend.close(force: true);
      }
    }

    test('is a failure when the handler says so', () async {
      final answer = await answerTo([
        {'handler': 'handler', 'success': false, 'reason': 'Refused'},
      ]);

      expect(answer?.status, isFalse);
      expect(answer?.message, 'Refused');
    });

    test('is unknown when it says nothing about the handler', () async {
      expect(await answerTo([]), isNull);
      expect(
        await answerTo([
          {'handler': 'other', 'success': true},
        ]),
        isNull,
      );
    });
  });

  group('SocketService token refusal', () {
    const timeout = Duration(seconds: 10);

    late Set<String> validTokens;
    late List<String> failures;
    late HttpServer backend;
    late String url;
    late SocketService service;
    late Completer<void> refused;

    void onTokenInvalid() {
      if (!refused.isCompleted) refused.complete();
    }

    Future<void> connected(void Function() connect) async {
      final done = Completer<void>();
      void listener(bool isConnected) {
        if (isConnected && !done.isCompleted) done.complete();
      }

      service.addConnectionListener(listener);
      connect();
      await done.future.timeout(timeout);
      service.removeConnectionListener(listener);
    }

    setUp(() async {
      validTokens = {'first', 'refreshed'};
      failures = [];
      backend = await _startBackend(validTokens, failures);
      url = 'http://127.0.0.1:${backend.port}/api/v1';
      service = SocketService();
      refused = Completer<void>();
    });

    tearDown(() async {
      service.dispose();
      await backend.close(force: true);
    });

    test('is reported for the first token', () async {
      service.initialize('deleted', url, onTokenInvalid: onTokenInvalid);

      await refused.future.timeout(timeout);
    });

    test('is still reported after the token was refreshed', () async {
      await connected(
        () => service.initialize('first', url, onTokenInvalid: onTokenInvalid),
      );
      validTokens.remove('refreshed');

      // The token refresh connects again without a callback
      service.initialize('refreshed', url);

      await refused.future.timeout(timeout);
    });

    test('is reported when the callback came after the connection', () async {
      // The token was refreshed while the app was still starting
      await connected(() => service.initialize('refreshed', url));
      service.initialize('refreshed', url, onTokenInvalid: onTokenInvalid);

      validTokens.clear();
      service.initialize('next', url);

      await refused.future.timeout(timeout);
    });

    test(
      'is not reported when the backend could not check the token',
      () async {
        await connected(
          () =>
              service.initialize('first', url, onTokenInvalid: onTokenInvalid),
        );
        failures.add('Service unavailable');

        // Connects by itself with the next attempt
        await connected(() => service.initialize('refreshed', url));

        expect(failures, isEmpty);
        expect(refused.isCompleted, isFalse);
      },
    );

    test('is not reported to a callback from before dispose', () async {
      await connected(
        () => service.initialize('first', url, onTokenInvalid: onTokenInvalid),
      );
      service.dispose();

      final failed = Completer<void>();

      service.addErrorTypeListener((_) => failed.complete());
      service.initialize('deleted', url);
      await failed.future.timeout(timeout);
      await Future<void>.delayed(Duration.zero);

      expect(refused.isCompleted, isFalse);
    });
  });
}
