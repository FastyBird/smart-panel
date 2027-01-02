import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/modules/config/models/model.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:flutter_test/flutter_test.dart';

class _Config implements Model {
  final String mode;
  final bool enabled;
  const _Config(this.mode, {this.enabled = false});
}

void main() {
  late ModuleConfigRepository<_Config> config;
  late Dio dio;
  late Completer<void> firstStarted;
  late Completer<void> secondStarted;
  late Completer<String> firstResponse;
  late Completer<String> secondResponse;

  setUp(() {
    dio = Dio();
    firstStarted = Completer<void>();
    secondStarted = Completer<void>();
    firstResponse = Completer<String>();
    secondResponse = Completer<String>();
    config = ModuleConfigRepository<_Config>(
      apiClient: ApiClient(dio),
      dio: dio,
      moduleName: 'system-module',
      fromJson: (json) => _Config(
        json['house_mode'] as String,
        enabled: json['enabled'] == true,
      ),
    );
    const now = '2026-12-30T12:00:00Z';
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final first = !firstStarted.isCompleted;
          (first ? firstStarted : secondStarted).complete();
          final mode = await (first ? firstResponse : secondResponse).future;
          if (mode.isEmpty) {
            handler.reject(DioException(requestOptions: options));
            return;
          }
          handler.resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              statusCode: 200,
              data: {
                'status': 'success',
                'timestamp': now,
                'request_id': 'request',
                'path': options.path,
                'method': 'GET',
                'metadata': {
                  'request_duration_ms': 1,
                  'server_time': now,
                  'cpu_usage': 0,
                },
                'data': {
                  'type': 'system-module',
                  'enabled': true,
                  'house_mode': mode,
                },
              },
            ),
          );
        },
      ),
    );
  });

  tearDown(() {
    config.dispose();
    dio.close();
  });

  test('a GET started after a buffered mode wins', () async {
    config.applyChange((_) => const _Config('sleep'));
    final read = config.fetchConfiguration();
    await firstStarted.future;
    firstResponse.complete('away');
    await read;
    expect(config.data?.mode, 'away');
  });

  test(
    'live mode survives an older PATCH without losing its other settings',
    () async {
      config.insertConfiguration({'house_mode': 'home'});
      final write = config.updateConfigurationRaw({'enabled': true});
      await firstStarted.future;
      config.applyChange(
        (current) => _Config('sleep', enabled: current.enabled),
      );
      firstResponse.complete('home');
      expect(await write, isTrue);
      expect(config.data?.mode, 'sleep');
      expect(config.data?.enabled, isTrue);
    },
  );

  for (final loaded in [false, true]) {
    test(
      'live mode survives an older GET with existing data $loaded',
      () async {
        if (loaded) config.insertConfiguration({'house_mode': 'home'});
        final read = config.fetchConfiguration();
        await firstStarted.future;
        config.applyChange((_) => const _Config('sleep'));
        config.applyChange((_) => const _Config('away'));
        firstResponse.complete('home');
        await read;
        expect(config.data?.mode, 'away');
        final refresh = config.fetchConfiguration();
        await secondStarted.future;
        secondResponse.complete('home');
        await refresh;
        expect(config.data?.mode, 'home');
      },
    );
  }

  test('a change before the initial configuration is replayed only once', () {
    config.applyChange((_) => const _Config('away'));
    config.insertConfiguration({'house_mode': 'home'});
    expect(config.data?.mode, 'away');
    config.insertConfiguration({'house_mode': 'home'});
    expect(config.data?.mode, 'home');
  });

  for (final succeeds in [false, true]) {
    test(
      'an overlapping refresh supersedes a successful GET only on success ($succeeds)',
      () async {
        final first = config.fetchConfiguration();
        final second = config.fetchConfiguration();
        await secondStarted.future;
        if (succeeds) {
          secondResponse.complete('away');
          await second;
        } else {
          secondResponse.complete('');
          await expectLater(second, throwsException);
        }
        firstResponse.complete('home');
        await first;
        expect(config.data?.mode, succeeds ? 'away' : 'home');
      },
    );
  }
}
