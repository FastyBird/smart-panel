import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/scenes_module/scenes_module_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/actions.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/scenes.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _SceneApi extends Mock implements ScenesModuleClient {}

class _Devices extends Mock implements DevicesService {}

class _OfflineSocket extends SocketService {
  @override
  bool get isConnected => false;
}

const _sceneId = '10000000-0000-4000-8000-000000000001';

/// The panel triggers a scene through the API, over real connections.
void main() {
  late ServerSocket server;
  late ScenesRepository repository;
  late ActionsRepository actions;
  late Dio dio;
  int requests = 0;

  /// What the server sends back before it closes the connection.
  String answer = '';

  /// Closing with unread data resets the connection.
  bool isReset = false;

  setUp(() async {
    requests = 0;
    answer = '';
    isReset = false;
    server = await ServerSocket.bind(InternetAddress.loopbackIPv4, 0);
    server.listen((connection) {
      if (isReset) {
        requests++;
        Timer(const Duration(milliseconds: 100), connection.destroy);
        return;
      }

      var isRead = false;
      connection.listen((_) async {
        if (isRead) return;
        isRead = true;
        requests++;
        connection.write(answer);
        await connection.flush();
        connection.destroy();
      }, onError: (_) {});
    });

    dio = Dio(BaseOptions(baseUrl: 'http://127.0.0.1:${server.port}'));
    // As in the app, so a repeated request would show here.
    dio.interceptors.add(RetryInterceptor(dio, config: RetryConfig.testConfig));
    locator.registerSingleton<Dio>(dio);

    final api = _SceneApi();
    actions = ActionsRepository(apiClient: api);
    repository = ScenesRepository(
      apiClient: api,
      actionsRepository: actions,
      commandDispatch: CommandDispatchService(socketService: _OfflineSocket()),
    );
  });

  tearDown(() async {
    repository.dispose();
    actions.dispose();
    dio.close(force: true);
    await server.close();
    await locator.reset();
  });

  /// Without a scene the panel cannot tell what it contains, so it treats it
  /// as one with a group.
  void addScene({required bool isComposite}) {
    if (isComposite) return;

    locator.registerSingleton<DevicesService>(_Devices());
    repository.replaceItem(
      SceneModel.fromJson({
        'id': _sceneId,
        'name': 'Scene',
        'category': 'generic',
        'actions': <String>[],
      }),
    );
  }

  for (final isComposite in [false, true]) {
    final kind = isComposite ? 'group' : 'ordinary';

    test(
      '$kind: a lost answer is not a failure and runs nothing again',
      () async {
        addScene(isComposite: isComposite);

        final result = await repository.triggerScene(_sceneId);

        expect(result.unconfirmed, isTrue);
        expect(result.success, isFalse);
        expect(requests, 1);
      },
    );

    test('$kind: a connection reset after sending is not a failure', () async {
      addScene(isComposite: isComposite);
      isReset = true;

      final result = await repository.triggerScene(_sceneId);

      expect(result.unconfirmed, isTrue);
      expect(requests, 1);
    });

    test('$kind: an error of a proxy does not tell how it ended', () async {
      addScene(isComposite: isComposite);

      for (final (status, body) in [
        ('502 Bad Gateway', ''),
        ('503 Service Unavailable', '<html>no healthy upstream</html>'),
        ('503 Service Unavailable', '{"status":"error"}'),
        ('504 Gateway Timeout', ''),
      ]) {
        answer = _http(status, body);
        final result = await repository.triggerScene(_sceneId);

        expect(result.unconfirmed, isTrue, reason: '$status $body');
      }
      expect(requests, 4);

      answer = _http(
        '503 Service Unavailable',
        '{"status":"error","request_id":"b27b7c58-76f6-407a-bc78-4068e4cfd082"}',
      );
      final refused = await repository.triggerScene(_sceneId);

      expect(refused.unconfirmed, isFalse);
      expect(refused.errorMessage, isNotNull);
    });

    test('$kind: an unreachable server is a failure', () async {
      addScene(isComposite: isComposite);
      await server.close();

      final result = await repository.triggerScene(_sceneId);

      expect(result.unconfirmed, isFalse);
      expect(result.success, isFalse);
      expect(result.errorMessage, isNotNull);
    });

    test('$kind: an answer of the server is taken as it is', () async {
      addScene(isComposite: isComposite);

      answer = _http('404 Not Found', '{"status":"error"}');
      final refused = await repository.triggerScene(_sceneId);
      expect(refused.unconfirmed, isFalse);
      expect(refused.errorMessage, contains('Scene not found'));

      answer = _http(
        '200 OK',
        '{"data":{"successful_actions":2,"failed_actions":0,"action_results":[]}}',
      );
      final done = await repository.triggerScene(_sceneId);
      expect(done.success, isTrue);
      expect(done.successCount, 2);
      expect(requests, 2);
    });
  }
}

String _http(String status, String body) =>
    'HTTP/1.1 $status\r\ncontent-type: application/json\r\n'
    'content-length: ${body.length}\r\nconnection: close\r\n\r\n$body';
