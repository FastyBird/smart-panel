import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_register_display.dart';
import 'package:fastybird_smart_panel/app/app/body.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/core/interceptors/token_refresh_interceptor.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/access.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/stream.dart';
import 'package:fastybird_smart_panel/core/services/periodic_refresh.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/modules/automations/models/automation.dart';
import 'package:fastybird_smart_panel/modules/automations/repositories/automations.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/devices/models/properties/generic_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channels.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/devices.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_status.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _Hardware extends Mock implements DeviceControlService {}

class _Socket extends SocketService {
  final listeners = <void Function(bool)>[];
  final operations = <String>[];
  int starts = 0;
  void Function()? beforeTicket;
  Object? Function()? status;
  String id = '';
  @override
  String? token = 'first';
  @override
  bool isConnected = true;

  @override
  void requestDisplayScope(String event, void Function(Object?) receive) {
    operations.add(event);
    if (event == 'display-scope-start') {
      beforeTicket?.call();
      id = '00002059-0000-4000-8000-${(++starts).toString().padLeft(12, '0')}';
      receive({'protocol': '1', 'stream_id': id});
    } else {
      receive(status?.call() ?? {'stream_id': id, 'sequence': 0});
    }
  }

  void ready([String? revision]) => onDisplayScope!({
    'stream_id': id,
    'kind': 'ready',
    'sequence': 0,
    'revision': revision ?? 'a' * 64,
  });

  void report(
    int sequence, {
    String? stream,
    String channel = _channel,
    dynamic value = true,
  }) => onDisplayScope!({
    'stream_id': stream ?? id,
    'kind': 'event',
    'sequence': sequence,
    'event': DevicesModuleConstants.channelPropertyValueSetEvent,
    'payload': {
      'id': _property,
      'channel': channel,
      'value': {'value': value, 'last_updated': _now},
    },
  });

  void invalidate() =>
      onDisplayScope!({'stream_id': id, 'kind': 'invalidated', 'sequence': 1});

  void connection(bool connected) {
    isConnected = connected;
    for (final notify in listeners.toList()) {
      notify(connected);
    }
  }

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

class _SilentStatusSocket extends _Socket {
  void Function(Object?)? reply;
  @override
  void requestDisplayScope(String event, void Function(Object?) receive) {
    if (event == 'display-scope-status') {
      reply = receive;
    } else {
      super.requestDisplayScope(event, receive);
    }
  }
}

const _device = '00002059-0001-4000-8000-000000000001';
const _channel = '00002059-0002-4000-8000-000000000002';
const _property = '00002059-0003-4000-8000-000000000003';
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
  String? streams = '1';
  bool live = false;
  bool autoReady = true;
  String? profileSpace;
  Map<String, dynamic>? profile;
  final refused = <String>[];
  void Function()? onInvalidate;
  void Function(SnapshotBatch batch)? stage;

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
    live: live,
    onUnauthorized: refused.add,
    onInvalidate: () => onInvalidate?.call(),
    streamId: streaming ? () => stream : null,
    stage: (_) {
      final batch = SnapshotBatch()..replace(() => commits++, () {});
      stage?.call(batch);
      return batch;
    },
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
          if (options.path == _snapshot && autoReady && live) {
            socket.ready(data['revision']);
          }
          await delayed?.call();
          final me = options.path == _me;
          final legacy = options.path == '/modules/displays/displays/panel';
          final register = options.path == '/modules/displays/register';
          final response = Response<Map<String, dynamic>>(
            requestOptions: options,
            statusCode: register ? 201 : status,
            headers: Headers.fromMap({
              if (me && protocols != null)
                'X-Display-Snapshot-Protocols': [protocols!],
              if (me && streams != null)
                'X-Display-Stream-Protocols': [streams!],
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
              'data': me || register || legacy
                  ? {
                      'id': 'panel',
                      'space_id': profileSpace,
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
          if (me) profile = response.data!['data'];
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
  liveTests();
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

Future<ChannelPropertiesRepository> _installDevice(_Peer peer) async {
  await locator.reset();
  addTearDown(locator.reset);
  final property = <String, dynamic>{
    'id': _property,
    'channel': _channel,
    'type': 'generic',
    'category': 'on',
    'permissions': ['rw'],
    'data_type': 'bool',
    'created_at': _now,
    'value': {'value': false},
  };
  final channel = <String, dynamic>{
    'id': _channel,
    'device': _device,
    'category': 'light',
    'name': 'Light',
    'type': 'generic',
    'parent': null,
    'controls': [],
    'properties': [property],
    'created_at': _now,
  };
  peer.data['devices'] = [
    {
      'id': _device,
      'category': 'lighting',
      'name': 'Lamp',
      'type': 'generic',
      'status': {'online': true, 'status': 'connected'},
      'enabled': true,
      'hidden': false,
      'controls': [],
      'zone_ids': [],
      'channels': [channel],
      'created_at': _now,
    },
  ];
  final api = peer.api.devicesModule;
  final properties = ChannelPropertiesRepository(
    apiClient: api,
    commandDispatch: CommandDispatchService(socketService: peer.socket),
  );
  final channels = ChannelsRepository(
    apiClient: api,
    channelPropertiesRepository: properties,
  );
  final devices = DevicesRepository(
    apiClient: api,
    channelsRepository: channels,
  );
  properties.setChannelsRepository(channels);
  locator.registerSingleton(properties);
  locator.registerSingleton(devices);
  peer.stage = (batch) {
    properties.stageSnapshot(batch, {
      _property: GenericChannelPropertyModel.fromJson(property),
    });
  };
  return properties;
}

void liveTests() {
  test('the authenticated profile must advertise both version lists', () async {
    for (final streams in [null, '11, 2', '2, 1']) {
      final peer = _Peer()
        ..live = true
        ..streams = streams;
      await peer.pair();
      final supported = streams == '2, 1';
      expect(peer.display.supportsLive, supported);
      expect(
        await peer.service.refresh(),
        supported
            ? DisplaySnapshotResult.ready
            : DisplaySnapshotResult.unsupported,
      );
      expect(peer.socket.starts, supported ? 1 : 0);
    }
  });

  test(
    'HTTP waits for ready and each failed attempt obtains a fresh ticket',
    () async {
      final peer = _Peer()
        ..live = true
        ..autoReady = false;
      await peer.pair();
      final pending = Completer<void>();
      peer.delayed = () async {
        if (peer.socket.starts == 1) {
          peer.status = 409;
          peer.socket.invalidate();
        } else if (peer.socket.starts == 2) {
          peer.status = 503;
          peer.socket.invalidate();
        } else {
          peer.status = 200;
          pending.complete();
        }
      };
      final read = peer.service.initialRead();
      await pending.future;
      await Future<void>.delayed(Duration.zero);
      expect(peer.commits, 0);
      peer.socket.ready();
      expect(await read, DisplaySnapshotResult.ready);
      expect(peer.waits, [const Duration(seconds: 1)]);
      final ids = peer.requests
          .skip(1)
          .map((r) => r.headers['X-Display-Stream'])
          .toSet();
      expect(ids, hasLength(3));
      expect(ids, isNot(contains(null)));
      expect(peer.dio.options.headers, isNot(contains('X-Display-Stream')));
      expect(peer.requests.first.headers, isNot(contains('X-Display-Stream')));
      expect(peer.commits, 1);
    },
  );

  test(
    'status checks use the sequence in socket order and catch a lost tail',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      final properties = await _installDevice(peer);
      await peer.service.refresh();
      peer.socket.status = () {
        peer.socket.report(1);
        return {'stream_id': peer.socket.id, 'sequence': 1};
      };
      await peer.service.refresh();
      expect(peer.requests.last.queryParameters, contains('revision'));
      peer.socket.status = () => {'stream_id': peer.socket.id, 'sequence': 1};
      await peer.service.refresh();
      expect(peer.requests.last.queryParameters, {'protocol': '1'});
      expect(
        peer.socket.operations.where((e) => e == 'display-scope-status'),
        hasLength(2),
      );
      expect(peer.socket.starts, 3);
      expect(properties.getItem(_property), isNotNull);
    },
  );

  test(
    'buffered observations publish together, deduplicate and preserve measurement time',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      final properties = await _installDevice(peer);
      final observed = <dynamic>[];
      properties.addListener(
        () => observed.add(properties.getItem(_property)!.value?.value),
      );
      peer.delayed = () async {
        peer.socket.report(1, value: false);
        peer.socket.report(2);
        peer.socket.report(2, value: false);
        expect(observed, isEmpty);
      };
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      expect(observed, [true]);
      expect(
        properties.getItem(_property)!.valueState!.lastUpdated,
        DateTime.parse(_now),
      );
      peer.socket.report(3, value: false);
      peer.socket.report(3);
      expect(observed, [true, false]);
      peer.socket.onDisplayScope!({
        'stream_id': peer.socket.id,
        'kind': 'event',
        'sequence': 4,
        'event': DevicesModuleConstants.deviceConnectionChangedEvent,
        'payload': {
          'device': {
            'id': _device,
            'status': {'online': false, 'last_changed': _now},
          },
        },
      });
      final updated = locator<DevicesRepository>().getItem(_device)!;
      expect(updated.isOnline, isFalse);
      expect(updated.name, 'Lamp');
      expect(updated.channels, [_channel]);
      expect(peer.socket.starts, 1);
    },
  );

  for (final failure in [
    'revision',
    'first',
    'gap',
    'overflow',
    'bytes',
    'channel',
    'malformed',
  ]) {
    test(
      'a bad $failure before publication discards the whole generation',
      () async {
        final peer = _Peer()
          ..live = true
          ..autoReady = false;
        await peer.pair();
        final properties = await _installDevice(peer);
        peer.delayed = () async {
          if (peer.socket.starts != 1) return peer.socket.ready();
          if (failure != 'first') {
            peer.socket.ready(failure == 'revision' ? 'b' * 64 : null);
          }
          switch (failure) {
            case 'first':
              peer.socket.report(1);
            case 'gap':
              peer.socket.report(2);
            case 'overflow':
              for (var i = 1; i <= 129; i++) {
                peer.socket.report(i);
              }
            case 'bytes':
              peer.socket.report(1, value: 'ž' * 131072);
            case 'channel':
              peer.socket.report(1);
              peer.socket.report(2, channel: 'other');
            case 'malformed':
              peer.socket.onDisplayScope!({
                'stream_id': peer.socket.id,
                'kind': 'event',
                'sequence': -1,
              });
          }
        };
        expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
        expect(peer.socket.starts, 2);
        expect(peer.commits, 1);
        expect(properties.getItem(_property)!.value?.value, false);
      },
    );
  }

  test(
    'one recovery for a burst and a rapid A to B to A during the read',
    () async {
      final peer = _Peer()
        ..live = true
        ..profileSpace = 'A';
      peer.data['space_id'] = 'A';
      await peer.pair();
      await peer.service.refresh();
      final retired = peer.socket.id;
      final entered = Completer<void>();
      final resume = Completer<void>();
      peer.delayed = () async {
        if (peer.socket.starts == 2) {
          entered.complete();
          await resume.future;
        }
      };
      for (var i = 0; i < 50; i++) {
        peer.socket.invalidate();
      }
      await entered.future;
      expect(peer.service.isCurrent, isFalse);
      final read = peer.service.refresh();
      peer.display.insertDisplay({...peer.profile!, 'space_id': 'B'});
      peer.display.insertDisplay({...peer.profile!, 'space_id': 'A'});
      expect(peer.requests.last.cancelToken!.isCancelled, isTrue);
      resume.complete();
      expect(await read, DisplaySnapshotResult.ready);
      peer.socket.report(1, stream: retired);
      expect(peer.service.isCurrent, isTrue);
      expect(peer.socket.starts, 3);
      expect(peer.commits, 2);
      expect(peer.requests.last.queryParameters, {'protocol': '1'});
    },
  );

  test(
    'disconnect pauses controls and late old socket results cannot publish',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await peer.service.refresh();
      final started = Completer<void>();
      final resume = Completer<void>();
      peer.delayed = () async {
        if (peer.socket.starts == 2) {
          started.complete();
          await resume.future;
        }
      };
      final read = peer.service.refresh();
      await started.future;
      final obsolete = peer.socket.id;
      peer.socket.connection(false);
      expect(peer.service.isCurrent, isFalse);
      peer.socket.connection(true);
      resume.complete();
      expect(await read, DisplaySnapshotResult.ready);
      peer.socket.report(8, stream: obsolete);
      expect(peer.commits, 2);
      expect(peer.socket.starts, 3);
      expect(peer.service.isCurrent, isTrue);
      peer.socket.connection(false);
      expect(await peer.service.refresh(), DisplaySnapshotResult.discarded);
      expect(peer.socket.starts, 3);
    },
  );

  test(
    'replacement credentials retire the old generation even during admission',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await peer.service.refresh();
      final settled = Completer<void>();
      peer.service.addListener(() {
        if (peer.service.isCurrent && peer.commits == 2) settled.complete();
      });
      peer.delayed = () async {
        if (peer.socket.starts == 2) {
          peer.socket.connection(false);
          peer.token = peer.socket.token = 'next';
          peer.dio.options.headers['Authorization'] = 'Bearer next';
          peer.socket.connection(true);
        }
      };
      expect(await peer.service.refresh(), DisplaySnapshotResult.discarded);
      await settled.future.timeout(const Duration(seconds: 2));
      expect(peer.requests.last.headers['Authorization'], 'Bearer next');
      expect(peer.socket.starts, 3);
    },
  );

  test(
    'finite retry exhaustion leaves stale state until safety read',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await peer.service.refresh();
      peer.status = 409;
      expect(await peer.service.refresh(), DisplaySnapshotResult.unavailable);
      expect(peer.service.isCurrent, isFalse);
      expect(peer.service.current, isNotNull);
      expect(peer.waits.map((w) => w.inSeconds), [1, 2, 4]);
      expect(peer.socket.starts, 6);
      peer.status = 200;
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
    },
  );

  test(
    '401 and 403 are final for the ticket and request reauthentication',
    () async {
      for (final status in [401, 403]) {
        final peer = _Peer()..live = true;
        await peer.pair();
        peer.status = status;
        expect(
          await peer.service.refresh(),
          DisplaySnapshotResult.unauthorized,
        );
        expect(peer.refused, ['first']);
        expect(peer.socket.starts, 1);
        expect(peer.paths, [_me, _snapshot]);
      }
    },
  );

  test('missing ready expires and disposal cancels the next deadline', () {
    fakeAsync((clock) {
      final socket = _Socket();
      var losses = 0;
      final stream = DisplayStream(socket, () => losses++);
      stream.start();
      clock.elapse(const Duration(seconds: 30));
      expect(losses, 1);
      expect(stream.cancel.isCancelled, isTrue);
      final next = DisplayStream(socket, () => losses++);
      next.start();
      next.close();
      clock.elapse(const Duration(minutes: 1));
      expect(losses, 1);
      expect(clock.nonPeriodicTimerCount, 0);
    });
  });

  test(
    'five-minute safety refresh stops at interrupted renewal and restarts once',
    () {
      fakeAsync((clock) {
        final socket = _Socket();
        final renewal = Completer<void>();
        final calls = <String>[];
        final periodic = PeriodicRefreshService(
          socketService: socket,
          stagger: Duration.zero,
        );
        periodic.register('token', () async {
          calls.add('token');
          await renewal.future;
        });
        periodic.register('snapshot', () async {
          calls.add('snapshot');
        }, onReconnect: false);
        periodic.register('other', () async {
          calls.add('other');
        });
        periodic.start();
        clock.elapse(const Duration(minutes: 5));
        expect(calls, ['token']);
        socket.connection(false);
        socket.connection(true);
        clock.elapse(const Duration(seconds: 3));
        renewal.complete();
        clock.elapse(Duration.zero);
        expect(calls, ['token', 'token', 'other']);
        clock.elapse(const Duration(minutes: 5));
        expect(calls, [
          'token',
          'token',
          'other',
          'token',
          'snapshot',
          'other',
        ]);
        socket.connection(true);
        periodic.dispose();
        expect(clock.periodicTimerCount, 0);
        expect(clock.nonPeriodicTimerCount, 0);
        expect(socket.listeners, isEmpty);
      });
    },
  );

  test(
    'stale device, channel, scene and room targets are blocked without blocking private traffic',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await _installDevice(peer);
      final access = DisplayAccess(
        () => peer.service.isCurrent ? peer.service.current : null,
        (_) => true,
      );
      await peer.service.refresh();
      bool allowed(String channel) =>
          access.allowCommand(DevicesModuleConstants.setPropertyEvent, {
            'properties': [
              {'device': _device, 'channel': channel, 'property': _property},
            ],
          });
      expect(allowed(_channel), isTrue);
      expect(allowed('other'), isFalse);
      expect(
        access.allowCommand('ScenesModule.TriggerScene', {'sceneId': 'gone'}),
        isFalse,
      );
      expect(
        access.allowCommand('SpacesModule.LightingIntent', {'spaceId': 'gone'}),
        isFalse,
      );
      peer.service.invalidate();
      expect(allowed(_channel), isFalse);
      expect(
        access.allowCommand('DisplaysModule.ReportCapabilities', {}),
        isTrue,
      );
      peer.service.dispose();
      expect(peer.socket.listeners, isEmpty);
      expect(peer.socket.onDisplayScope, isNull);
    },
  );

  test(
    'replacement pauses commands before the ticket and until commit, even without a terminal frame',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await peer.service.refresh();
      final states = <bool>[];
      peer.socket.beforeTicket = () => states.add(peer.service.isCurrent);
      peer.delayed = () async => states.add(peer.service.isCurrent);
      peer.service.addListener(() => states.add(peer.service.isCurrent));
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      expect(states, [false, false, false, true]);
      expect(peer.requests.last.queryParameters['revision'], 'a' * 64);
    },
  );

  testWidgets(
    'a stale snapshot blocks the outer settings gesture until recovery',
    (tester) async {
      final peer = _Peer()..live = true;
      await tester.runAsync(() async {
        await peer.pair();
        await peer.service.refresh();
      });
      var swipes = 0;
      await tester.pumpWidget(
        SnapshotInteractionGuard(
          snapshots: peer.service,
          child: GestureDetector(
            behavior: HitTestBehavior.translucent,
            onPanStart: (_) => swipes++,
            child: const SizedBox.expand(),
          ),
        ),
      );
      Future<void> swipe() =>
          tester.drag(find.byType(GestureDetector), const Offset(0, 100));
      await swipe();
      expect(swipes, 1);
      peer.service.invalidate();
      await tester.pump();
      await swipe();
      expect(swipes, 1);
      await tester.runAsync(peer.service.refresh);
      await tester.pump();
      await swipe();
      expect(swipes, 2);
    },
  );

  test(
    'terminal frames during replacement do not pause writes twice',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await peer.service.refresh();
      var pauses = 0;
      peer.onInvalidate = () => pauses++;
      peer.delayed = () async {
        if (peer.socket.starts != 2) return;
        expect(peer.service.isCurrent, isFalse);
        peer.socket.invalidate();
        peer.socket.invalidate();
        expect(peer.service.isCurrent, isFalse);
        expect(pauses, 1);
      };
      expect(await peer.service.refresh(), DisplaySnapshotResult.ready);
      expect(peer.socket.starts, 3);
      expect(pauses, 1);
      expect(peer.commits, 2);
    },
  );

  test(
    '422 during Master admission closes the room with a new ticket',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      peer.data['master'] = {
        'open_room_id': null,
        'total_devices': 0,
        'online_devices': 0,
        'rooms': [],
      };
      await peer.service.refresh();
      peer.delayed = () async {
        if (peer.socket.starts == 2) {
          peer.socket.invalidate();
          peer.status = 422;
        } else {
          peer.status = 200;
        }
      };
      expect(
        await peer.service.selectMasterRoom('gone'),
        DisplaySnapshotResult.ready,
      );
      expect(peer.socket.starts, 3);
      expect(peer.requests[2].queryParameters['master_room_id'], 'gone');
      expect(peer.requests.last.queryParameters, {'protocol': '1'});
      expect(peer.service.current!.master!.openRoomId, isNull);
    },
  );

  test(
    'rotating credentials during the initial read awaits the replacement',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      peer.delayed = () async {
        if (peer.socket.starts == 1) {
          peer.socket.connection(false);
          peer.token = peer.socket.token = 'next';
          peer.dio.options.headers['Authorization'] = 'Bearer next';
          peer.socket.connection(true);
        }
      };
      expect(await peer.service.initialRead(), DisplaySnapshotResult.ready);
      expect(peer.requests.last.headers['Authorization'], 'Bearer next');
      expect(peer.socket.starts, 2);
      expect(peer.commits, 1);
    },
  );

  test(
    'offline devices allow detail reads but reject producer and direct writes',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await _installDevice(peer);
      await peer.service.refresh();
      var online = false;
      final dio = Dio();
      addTearDown(dio.close);
      dio.interceptors.addAll([
        DisplayAccess(
          () => peer.service.current,
          (id) => online && id == _device,
        ),
        InterceptorsWrapper(
          onRequest: (options, handler) {
            handler.resolve(Response(requestOptions: options), true);
          },
        ),
      ]);
      final rejected = throwsA(
        isA<DioException>().having(
          (e) => e.type,
          'cancelled',
          DioExceptionType.cancel,
        ),
      );
      const routes = [
        '/plugins/devices-virtual/producers/thermostats/$_device/comfort',
        '/plugins/devices-virtual/producers/thermostats/native/$_device/comfort',
        '/plugins/devices-virtual/producers/light-groups/$_channel',
        '/modules/devices/devices/$_device',
        '/modules/devices/devices/$_device/channels/$_channel/properties/$_property',
        '/modules/devices/channels/$_channel/properties/$_property',
      ];
      for (final route in routes) {
        await dio.get(route);
        await expectLater(dio.post(route), rejected);
      }
      online = true;
      for (final route in routes) {
        await dio.post(route);
      }
      await expectLater(dio.get('/modules/security/events'), rejected);
      peer.data['views'] = ['security'];
      await peer.service.refresh();
      await dio.get('/modules/security/events');
    },
  );

  test(
    'detail reads are cancelled and scoped writes cannot fall back or replay',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      await _installDevice(peer);
      await peer.service.refresh();
      final access = DisplayAccess(
        () => peer.service.isCurrent ? peer.service.current : null,
        (_) => true,
      );
      peer.onInvalidate = access.invalidate;
      final dio = Dio();
      addTearDown(dio.close);
      final calls = <RequestOptions>[];
      final started = Completer<void>();
      final resume = Completer<void>();
      dio.interceptors.addAll([
        access,
        InterceptorsWrapper(
          onRequest: (options, handler) async {
            calls.add(options);
            if (options.method == 'GET') {
              started.complete();
              await resume.future;
            }
            handler.resolve(
              Response(requestOptions: options, data: 'old'),
              true,
            );
          },
        ),
      ]);
      final rejected = throwsA(
        isA<DioException>().having(
          (e) => e.type,
          'cancelled',
          DioExceptionType.cancel,
        ),
      );
      for (final path in [
        '/modules/devices/devices',
        '/modules/spaces/spaces',
        '/modules/dashboard/pages',
        '/modules/scenes/scenes',
        '/modules/automations/automations',
        '/modules/devices/channels/$_channel/properties/gone',
        '/plugins/devices-virtual/producers/thermostats/native/gone',
      ]) {
        await expectLater(dio.get(path), rejected);
      }
      expect(calls, isEmpty);
      const target =
          '/plugins/devices-virtual/producers/thermostats/$_device/comfort';
      await dio.patch(target);
      expect(calls.single.extra[RetryInterceptor.noRetryKey], isTrue);
      expect(calls.single.extra['noActuationReplay'], isTrue);
      final detail = expectLater(dio.get(target), rejected);
      await started.future;
      peer.service.invalidate();
      expect(calls.last.cancelToken!.isCancelled, isTrue);
      await expectLater(dio.patch(target), rejected);
      await expectLater(
        dio.post('/modules/scenes/scenes/gone/trigger'),
        rejected,
      );
      await expectLater(
        dio.patch('/modules/automations/automations/gone/enabled'),
        rejected,
      );
      await peer.service.refresh();
      resume.complete();
      await detail;
      expect(calls, hasLength(2));
    },
  );

  test(
    'automation updates preserve a newer revision only within the selection',
    () async {
      await locator.reset();
      addTearDown(locator.reset);
      final peer = _Peer()..live = true;
      await peer.pair();
      final automation = <String, dynamic>{
        'id': 'automation',
        'name': 'Lights',
        'space_id': 'A',
        'status': 'ok',
        'created_at': _now,
        'enabled': false,
        'mode': 'single',
        'revision': 1,
      };
      peer.data['automations'] = [automation];
      final repository = AutomationsRepository(
        apiClient: peer.api.automationsModule,
      );
      locator.registerSingleton(repository);
      peer.stage = (batch) {
        repository.stageSnapshot(batch, {
          'automation': AutomationModel.fromJson(automation),
        });
      };
      void update(int revision, bool enabled) => peer.socket.onDisplayScope!({
        'stream_id': peer.socket.id,
        'kind': 'event',
        'sequence': revision == 3 ? 1 : 2,
        'event': 'AutomationsModule.Automation.Updated',
        'payload': {...automation, 'enabled': enabled, 'revision': revision},
      });
      peer.delayed = () async {
        if (peer.socket.starts == 1) update(3, true);
      };
      await peer.service.refresh();
      update(2, false);
      await peer.service.refresh();
      expect(repository.getAutomation('automation')!.enabled, isTrue);
      automation['space_id'] = 'B';
      await peer.service.refresh();
      expect(repository.getAutomation('automation')!.enabled, isFalse);
    },
  );

  test(
    'a settings event retries discovery without dropping negotiated versions',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      var reads = 0;
      peer.delayed = () async {
        expect(peer.display.supportsLive, isTrue);
        if (++reads == 1) {
          peer.display.insertDisplay({...peer.profile!, 'brightness': 42});
        }
      };
      expect(await peer.service.discover(), isTrue);
      expect(reads, 2);
      expect(peer.display.supportsLive, isTrue);

      // Repeated changes must not cause unbounded requests.
      reads = 0;
      peer.delayed = () async {
        peer.display.insertDisplay({...peer.profile!, 'brightness': ++reads});
      };
      expect(await peer.service.discover(), isFalse);
      expect(reads, 2);
      expect(peer.display.brightness, 2);
      expect(peer.display.supportsLive, isTrue);
      peer.delayed = null;
      peer.status = 400;
      expect(await peer.service.discover(), isFalse);
      expect(peer.display.supportsLive, isTrue);
      peer.status = 200;
      peer.streams = null;
      expect(await peer.service.discover(), isFalse);
      expect(peer.display.supportsLive, isFalse);
    },
  );

  for (final status in [200, 404]) {
    test(
      'a legacy display response ($status) cannot revive a disposed module',
      () async {
        await locator.reset();
        addTearDown(locator.reset);
        final peer = _Peer()..status = status;
        final module = DisplaysModuleService(
          apiClient: peer.api,
          socketService: peer.socket,
          dio: peer.dio,
        );
        final started = Completer<void>();
        final resume = Completer<void>();
        peer.delayed = () async {
          started.complete();
          await resume.future;
        };
        final read = module.initialize('panel');
        await started.future;
        module.dispose();
        resume.complete();
        await read;
        expect(module.displayRepository.hasDisplay, isFalse);
        expect(locator.isRegistered<DisplayRepository>(), isFalse);
        expect(peer.socket.listeners, isEmpty);
      },
    );
  }

  test(
    'a late profile cannot replace an assignment or outlive disposal',
    () async {
      final peer = _Peer()..live = true;
      await peer.pair();
      final started = Completer<void>();
      final resume = Completer<void>();
      peer.delayed = () async {
        started.complete();
        await resume.future;
      };
      final discovery = peer.service.discover();
      await started.future;
      peer.display.insertDisplay({...peer.profile!, 'space_id': 'B'});
      resume.complete();
      expect(await discovery, isFalse);
      expect(peer.display.display?.spaceId, 'B');
      expect(peer.display.supportsLive, isTrue);
      peer.delayed = () async {
        peer.service.dispose();
        peer.display.dispose();
      };
      expect(
        await peer.display.fetchCurrentDisplay(),
        FetchDisplayResult.error,
      );
      expect(peer.display.getCurrentToken(), isNull);
    },
  );

  test(
    'disposal interrupts a status probe without waiting for a late ACK',
    () async {
      final socket = _SilentStatusSocket();
      final stream = DisplayStream(socket, () {});
      await stream.start();
      final check = stream.checkStatus();
      stream.close();
      expect(await check, isFalse);
      socket.reply!({'stream_id': socket.id, 'sequence': 0});
      socket.dispose();
    },
  );

  test('a deleted display cannot reuse older capabilities', () async {
    final peer = _Peer()..live = true;
    await peer.pair();
    expect(peer.display.supportsLive, isTrue);
    peer.status = 404;
    expect(await peer.service.discover(), isFalse);
    expect(peer.display.supportsLive, isFalse);
    expect(peer.socket.starts, 0);
  });

  test('private alert and clearance survive overlapping older snapshots', () {
    final dio = Dio();
    addTearDown(dio.close);
    final security = SecurityStatusRepository(dio: dio);
    security.beginRead();
    security.updateFromJson({
      'active_alerts': [
        {
          'type': 'smoke',
          'timestamp': _now,
          'severity': 'critical',
          'acknowledged': false,
        },
      ],
      'has_critical_alert': true,
      'active_alerts_count': 1,
    });
    final alert = security.status;
    expect(alert.hasCriticalAlert, isTrue);
    expect(alert.activeAlerts.single.id, startsWith('snapshot:'));
    final batch = SnapshotBatch();
    security.stageSnapshot(batch, SecurityStatusModel.empty);
    batch.commit();
    expect(security.status.hasCriticalAlert, isTrue);
    security.beginRead();
    security.updateFromJson({'active_alerts': [], 'has_critical_alert': false});
    final next = SnapshotBatch();
    security.stageSnapshot(next, alert);
    next.commit();
    expect(security.status.hasCriticalAlert, isFalse);
  });
}
