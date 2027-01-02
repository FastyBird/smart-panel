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
  String? event,
}) async {
  final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
  var connections = 0;

  server.listen((request) async {
    final socket = await WebSocketTransformer.upgrade(request);

    socket.add(
      '0${jsonEncode({
            'sid': 'engine',
            'upgrades': <String>[],
            'pingInterval': 25000,
            'pingTimeout': 20000,
            'maxPayload': 1000000,
          })}',
    );
    socket.listen((packet) {
      final command = packet is String
          ? RegExp(r'^42(\d+)\["command"').firstMatch(packet)
          : null;

      if (command != null) {
        socket.add('43${command.group(1)}${jsonEncode([commandAnswer])}');

        return;
      }

      if (packet is! String || !packet.startsWith('40')) return;

      if (failures.isNotEmpty) {
        socket.add('44${jsonEncode({'message': failures.removeAt(0)})}');

        return;
      }

      final token = (jsonDecode(packet.substring(2)) as Map)['token'];
      final session = ++connections == 1 ? 'client' : 'client-$connections';

      socket.add(
        validTokens.contains(token)
            ? '40${jsonEncode({'sid': session})}'
            : '44${jsonEncode({'message': 'Unauthorized'})}',
      );
      if (event != null && validTokens.contains(token)) {
        socket.add(
          '42${jsonEncode([
            'event',
            {
              'event': event,
              'payload': <String, dynamic>{},
              'metadata': {'timestamp': '2026-12-30T12:00:00Z'},
            },
          ])}',
        );
      }
    });
  });

  return server;
}

void main() {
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

  test('dispatches Execute once to each exact and wildcard listener', () async {
    const event = 'DisplaysModule.DisplayCommand.Execute';
    final backend = await _startBackend({'token'}, [], event: event);
    final service = SocketService();
    final delivered = Completer<void>();
    final calls = <String>[];
    try {
      service.registerEventHandler(event, (_, _) => calls.add('exact'));
      service.registerEventHandler('DisplaysModule.*', (_, _) {
        calls.add('wildcard');
        delivered.complete();
      });
      service.initialize('token', 'http://127.0.0.1:${backend.port}/api/v1');
      await delivered.future.timeout(const Duration(seconds: 10));
      expect(calls, ['exact', 'wildcard']);
    } finally {
      service.dispose();
      await backend.close(force: true);
    }
  });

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

    test(
      'renewal replaces only the requested live session and keeps its token',
      () async {
        await connected(
          () =>
              service.initialize('first', url, onTokenInvalid: onTokenInvalid),
        );
        final changes = <bool>[];
        service.addConnectionListener(changes.add);
        await connected(() => service.renewSession('client'));
        expect(changes, [false, true]);
        expect(service.sessionId, 'client-2');
        expect(service.token, 'first');
        service.renewSession('client');
        expect(changes, [false, true]);
        expect(service.sessionId, 'client-2');
        expect(refused.isCompleted, isFalse);
      },
    );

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

    test('is not reported when the backend could not check the token', () async {
      await connected(
        () => service.initialize('first', url, onTokenInvalid: onTokenInvalid),
      );
      failures.add('Service unavailable');

      // Connects by itself with the next attempt
      await connected(() => service.initialize('refreshed', url));

      expect(failures, isEmpty);
      expect(refused.isCompleted, isFalse);
    });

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
