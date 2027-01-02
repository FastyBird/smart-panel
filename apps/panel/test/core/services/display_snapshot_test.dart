import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_register_display.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/interceptors/token_refresh_interceptor.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _Hardware extends Mock implements DeviceControlService {}

class _Socket extends SocketService {
  final listeners = <void Function(bool)>[];

  @override
  void addConnectionListener(void Function(bool) listener) =>
      listeners.add(listener);

  @override
  void removeConnectionListener(void Function(bool) listener) =>
      listeners.remove(listener);

  void simulateReconnect() {
    for (final notify in listeners) {
      notify(false);
      notify(true);
    }
  }
}

const _me = '/modules/displays/displays/me';
const _snapshot = SnapshotRequestOptions.path;
const _now = '2026-12-30T12:00:00.000Z';

class _Peer {
  final dio = Dio(BaseOptions(headers: {'Authorization': 'Bearer first'}));
  late final api = ApiClient(dio);
  late final display = DisplayRepository(apiClient: api, dio: dio)
    ..setTokenCallbacks(
      onTokenRefreshed: (_) async {},
      getCurrentToken: () => token,
    );
  final socket = _Socket();
  String? token = 'first';
  String? protocols = '2, 1';
  final requests = <RequestOptions>[];
  final waits = <Duration>[];
  int status = 200;
  int commits = 0;
  bool streaming = false;
  String? stream;
  Future<bool> Function(int)? gate;
  Future<void> Function()? delayed;
  Future<void> Function()? onWait;
  final data = <String, dynamic>{
    'protocol': '1',
    'result': 'complete',
    'display_id': 'panel',
    'revision': 'a' * 64,
    'space_id': null,
    'setup_room_ids': <String>[],
    'spaces': [],
    'views': [],
    'domains': null,
    'master': null,
    'board': null,
    'home': {'page_id': null, 'resolution_mode': 'fallback'},
    'pages': [],
    'devices': [],
    'scenes': [],
    'automations': [],
    'validation': {
      'summary': {
        'total_devices': 0,
        'valid_devices': 0,
        'invalid_devices': 0,
        'total_issues': 0,
        'error_count': 0,
        'warning_count': 0,
      },
      'devices': [],
    },
    'doorbell_device_ids': null,
    'security': null,
    'energy': [],
    'default_weather_location_id': null,
    'weather': [],
    'unavailable': [],
  };

  late final service = DisplaySnapshotService(
    client: api.displaysModule,
    display: display,
    socket: socket,
    streamId: streaming ? () => stream : null,
    stage: (_) => SnapshotBatch()..replace(() => commits++, () {}),
    beforeCommit: (snapshot, generation) async =>
        await gate?.call(generation) ?? true,
    wait: (duration) async {
      waits.add(duration);
      await onWait?.call();
    },
  );

  _Peer() {
    dio.interceptors.addAll([
      SnapshotRequestOptions(),
      RetryInterceptor(dio),
      TokenRefreshInterceptor(display),
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          requests.add(options);
          await delayed?.call();
          final me = options.path == _me;
          final register = options.path == '/modules/displays/register';
          final response = Response<Map<String, dynamic>>(
            requestOptions: options,
            statusCode: register ? 201 : status,
            headers: Headers.fromMap({
              if (me && protocols != null)
                'X-Display-Snapshot-Protocols': [protocols!],
            }),
            data: {
              'status': 'success',
              'method': options.method,
              'timestamp': _now,
              'request_id': 'request',
              'path': options.path,
              'metadata': {
                'request_duration_ms': 1,
                'server_time': _now,
                'cpu_usage': 0,
              },
              'data': me || register
                  ? {
                      'id': 'panel',
                      'space_id': null,
                      'mac_address': '00:00:00:00:00:01',
                      'version': '1',
                      'screen_width': 1280,
                      'screen_height': 800,
                      'pixel_ratio': 2,
                      'unit_size': 120,
                      'rows': 12,
                      'cols': 24,
                      'dark_mode': false,
                      'brightness': me ? 64 : 32,
                      'screen_lock_duration': 30,
                      'screen_saver': true,
                      'screen_power_off': false,
                      'doorbell_overlay': true,
                      'audio_output_supported': false,
                      'audio_input_supported': false,
                      'speaker': false,
                      'speaker_volume': 50,
                      'microphone': false,
                      'microphone_volume': 50,
                      'created_at': _now,
                    }
                  : data,
            },
          );
          if (register) {
            response.data!['data'] = {
              'access_token': 'registered',
              'display': response.data!['data'],
            };
          }
          if (status == 200) {
            handler.resolve(response);
          } else {
            handler.reject(
              DioException(
                requestOptions: options,
                response: response,
                type: DioExceptionType.badResponse,
              ),
              true,
            );
          }
        },
      ),
    ]);
    addTearDown(() {
      service.dispose();
      socket.dispose();
      dio.close();
    });
  }

  Iterable<String> get paths => requests.map((r) => r.path);
  Future<void> pair() async {
    expect(
      await display.fetchCurrentDisplay(registeredId: 'panel'),
      FetchDisplayResult.success,
    );
    expect(requests.single.headers['Authorization'], 'Bearer first');
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'new registration uses its bearer on me and negotiates before the first read',
    () async {
      await locator.reset();
      addTearDown(locator.reset);
      final peer = _Peer()..token = null;
      peer.dio.options.headers.remove('Authorization');
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
      locator.registerSingleton(
        ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
      );
      final hardware = _Hardware();
      when(() => hardware.setBrightness(any())).thenAnswer((_) async => true);
      locator.registerSingleton<DeviceControlService>(hardware);
      final module = DisplaysModuleService(
        apiClient: peer.api,
        socketService: peer.socket,
        dio: peer.dio,
      );
      module.setTokenCallbacks(
        onTokenRefreshed: (_) async {},
        getCurrentToken: () => peer.token,
      );
      final result = await module.registerAndInitialize(
        const DisplaysModuleRegisterDisplay(
          macAddress: '00:00:00:00:00:01',
          version: '1',
        ),
        persist: (token) async {
          peer.token = token;
        },
      );
      expect(result, FetchDisplayResult.success);
      // The authenticated profile owns the preference. Hardware negotiation
      // determines when to apply it, independently of the snapshot read.
      expect(module.displayRepository.brightness, 64);
      verifyNever(() => hardware.setBrightness(32));
      clearInteractions(hardware);
      final reader = DisplaySnapshotService(
        client: peer.api.displaysModule,
        display: module.displayRepository,
        socket: peer.socket,
        stage: (_) => SnapshotBatch(),
      );
      addTearDown(reader.dispose);
      expect(await reader.refresh(), DisplaySnapshotResult.ready);
      expect(module.displayRepository.brightness, 64);
      verifyNever(() => hardware.setBrightness(any()));
      expect(peer.paths, ['/modules/displays/register', _me, _snapshot]);
      expect(peer.requests.first.method, 'POST');
      expect(peer.requests.first.headers.containsKey('Authorization'), isFalse);
      expect(
        peer.requests.skip(1).map((r) => r.headers['Authorization']),
        everyElement('Bearer registered'),
      );
    },
  );

  test(
    'registration verifies the authenticated identity before using its capabilities',
    () async {
      final peer = _Peer();
      expect(
        await peer.display.fetchCurrentDisplay(registeredId: 'other'),
        FetchDisplayResult.error,
      );
      expect(peer.display.hasDisplay, isFalse);
      expect(peer.display.supportsSnapshot, isFalse);
      expect(peer.paths, [_me]);
    },
  );

  for (final protocols in [null, '2, 11']) {
    test(
      'unsupported peer ($protocols) stops after authenticated me',
      () async {
        final peer = _Peer()..protocols = protocols;
        await peer.pair();
        expect(await peer.service.refresh(), DisplaySnapshotResult.unsupported);
        expect(peer.paths, [_me]);
      },
    );
  }

  for (final status in [401, 403]) {
    test(
      'snapshot $status stops without replay, catalogue or refresh',
      () async {
        final peer = _Peer();
        await peer.pair();
        peer.status = status;
        expect(
          await peer.service.refresh(),
          DisplaySnapshotResult.unauthorized,
        );
        expect(peer.paths, [_me, _snapshot]);
        expect(peer.commits, 0);
        expect(peer.waits, isEmpty);
      },
    );
  }

  for (final status in [409, 503]) {
    test(
      '$status has one finite budget shared by callers and invalidations',
      () async {
        final peer = _Peer();
        await peer.pair();
        peer.status = status;
        final service = peer.service;
        final pause = Completer<void>();
        final waiting = Completer<void>();
        peer.onWait = () async {
          if (!waiting.isCompleted) waiting.complete();
          await pause.future;
        };
        final read = service.refresh();
        await waiting.future;
        for (var i = 0; i < 50; i++) {
          service.invalidate();
          expect(service.refresh(), same(read));
        }
        pause.complete();
        expect(await read, DisplaySnapshotResult.unavailable);
        expect(peer.waits, [
          const Duration(seconds: 1),
          const Duration(seconds: 2),
        ]);
        expect(peer.paths, [
          _me,
          ...List.filled(status == 409 ? 4 : 3, _snapshot),
        ]);
        expect(service.current, isNull);
        expect(peer.commits, 0);
        peer.status = 200;
        expect(await service.refresh(), DisplaySnapshotResult.ready);
        expect(peer.commits, 1);
      },
    );
  }

  test(
    'only one immediate 409 retry drops the revision and the stream is request-local',
    () async {
      final peer = _Peer()
        ..streaming = true
        ..stream = 'one';
      await peer.pair();
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      expect(peer.requests.last.headers['X-Display-Stream'], 'one');
      peer.stream = null;
      peer.delayed = () async {
        peer.status = peer.requests.length == 3 ? 409 : 200;
      };
      peer.data['revision'] = 'b' * 64;
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      expect(peer.requests[2].queryParameters, {
        'protocol': '1',
        'revision': 'a' * 64,
      });
      expect(peer.requests[3].queryParameters, {'protocol': '1'});
      expect(
        peer.requests.last.headers.containsKey('X-Display-Stream'),
        isFalse,
      );
      expect(peer.dio.options.headers.containsKey('X-Display-Stream'), isFalse);
      expect(peer.waits, isEmpty);
      expect(peer.service.current!.revision, 'b' * 64);
    },
  );

  test(
    'a disconnect and reconnect discard the old read and precondition',
    () async {
      final peer = _Peer();
      await peer.pair();
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      peer.delayed = () async {
        if (peer.requests.length == 3) peer.socket.simulateReconnect();
      };
      peer.onWait = () async {
        peer.data['revision'] = 'b' * 64;
      };
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      expect(peer.commits, 2);
      expect(peer.service.current!.revision, 'b' * 64);
      expect(peer.requests.last.queryParameters, {'protocol': '1'});
      expect(peer.paths, [_me, _snapshot, _snapshot, _snapshot]);
    },
  );

  test('a rejected or invalidated prepared read is never committed', () async {
    final peer = _Peer();
    await peer.pair();
    final generations = <int>[];
    peer.gate = (generation) async {
      generations.add(generation);
      if (generations.length == 1) return false;
      if (generations.length == 2) peer.service.invalidate();
      return true;
    };
    expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
    expect(peer.commits, 1);
    expect(generations.toSet(), hasLength(3));
    expect(peer.paths, [_me, _snapshot, _snapshot, _snapshot]);
  });

  test(
    'token rotation replaces a pending read for the same display only once',
    () async {
      final peer = _Peer();
      await peer.pair();
      peer.delayed = () async {
        peer.token = 'second';
        peer.delayed = null;
      };
      final read = peer.service.refresh();
      expect(peer.service.refresh(), same(read));
      expect(await read, DisplaySnapshotResult.ready);
      expect(peer.commits, 1);
      expect(peer.paths, [_me, _snapshot, _snapshot]);
    },
  );

  test(
    'an acknowledgement waits for a new read instead of joining an older GET',
    () async {
      final peer = _Peer();
      await peer.pair();
      final old = peer.service.refresh();
      final current = peer.service.refreshAfterWrite();
      expect(await old, DisplaySnapshotResult.ready);
      expect(await current, DisplaySnapshotResult.ready);
      expect(peer.paths, [_me, _snapshot, _snapshot]);
    },
  );

  test('reset and read disposal discard the response', () async {
    for (final action in ['reset', 'dispose']) {
      final peer = _Peer();
      await peer.pair();
      peer.delayed = () async {
        switch (action) {
          case 'reset':
            peer.display.setDisplay(null);
          case 'dispose':
            peer.service.dispose();
        }
      };
      expect(await peer.service.refresh(), DisplaySnapshotResult.discarded);
      expect(peer.commits, 0);
      expect(peer.paths, [_me, _snapshot]);
    }
  });

  test(
    'invalid envelope, missing nullable section and mixed revisions are rejected',
    () async {
      final peer = _Peer();
      await peer.pair();
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      final old = peer.service.current;
      for (final key in [
        'display_id',
        'protocol',
        'result',
        'revision',
        'board',
        'pages',
      ]) {
        final original = peer.data[key];
        if (key == 'board' || key == 'pages') {
          peer.data.remove(key);
        } else {
          peer.data[key] = 'invalid';
        }
        expect(
          await peer.service.refresh(),
          DisplaySnapshotResult.unavailable,
          reason: key,
        );
        expect(peer.service.current, same(old));
        peer.data[key] = original;
      }
      expect(peer.commits, 1);
      peer.data['revision'] = 'b' * 64;
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      expect(
        peer.requests[peer.requests.length - 2].queryParameters['revision'],
        'a' * 64,
      );
      expect(
        peer.requests.last.queryParameters.containsKey('revision'),
        isFalse,
      );
      expect(peer.commits, 2);
    },
  );
}
