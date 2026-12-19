import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:flutter_test/flutter_test.dart';

/// Speaks just enough of the Socket.IO protocol to admit or refuse a client by its token.
Future<HttpServer> _startBackend(
  Set<String> validTokens,
  List<String> failures,
) async {
  final server = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);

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
      if (packet is! String || !packet.startsWith('40')) return;

      if (failures.isNotEmpty) {
        socket.add('44${jsonEncode({'message': failures.removeAt(0)})}');

        return;
      }

      final token = (jsonDecode(packet.substring(2)) as Map)['token'];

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
