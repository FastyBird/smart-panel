import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/modules/config/models/model.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:flutter_test/flutter_test.dart';

class _Config implements Model {
  final String mode;
  const _Config(this.mode);
}

void main() {
  test(
    'a live house-mode change outlives an older configuration GET',
    () async {
      final dio = Dio();
      addTearDown(dio.close);
      final started = Completer<void>();
      final release = Completer<void>();
      const now = '2026-12-30T12:00:00Z';
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) async {
            if (!started.isCompleted) started.complete();
            await release.future;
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
                    'house_mode': 'home',
                  },
                },
              ),
            );
          },
        ),
      );
      final config = ModuleConfigRepository<_Config>(
        apiClient: ApiClient(dio),
        dio: dio,
        moduleName: 'system-module',
        fromJson: (json) => _Config(json['house_mode'] as String),
      )..insertConfiguration({'house_mode': 'home'});
      addTearDown(config.dispose);
      final read = config.fetchConfiguration();
      await started.future;
      config.applyChange((_) => const _Config('away'));
      release.complete();
      await read;
      expect(config.data?.mode, 'away');
      await config.fetchConfiguration();
      expect(config.data?.mode, 'home');
    },
  );
}
