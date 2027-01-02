import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_register_display.dart';
import 'package:fastybird_smart_panel/app/app.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/startup_manager.dart';
import 'package:fastybird_smart_panel/core/utils/secure_storage.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/room_selection.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/weather/module.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

const _gateway = 'https://gateway.invalid/api/v1';

class _Storage implements SecureStorageFallback {
  final values = {
    'api_secret': 'paired',
    'backend_url': _gateway,
    'app_uid': 'unit',
  };

  String? failRead;
  String? failDelete;

  @override
  Future<String?> read({required String key}) async {
    if (key == failRead) throw StateError('Storage unavailable');
    return values[key];
  }

  @override
  Future<void> write({
    required String key,
    required String value,
    bool throwOnFailure = false,
  }) async {
    values[key] = value;
  }

  @override
  Future<void> delete({
    required String key,
    bool throwOnFailure = false,
  }) async {
    if (key == failDelete) throw StateError('Storage unavailable');
    values.remove(key);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Gateway implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool networkAvailable = true;
  int healthStatus = 200;
  int displayStatus = 200;
  bool supportsSnapshot = true;
  int refreshStatus = 503;
  bool registrationOpen = false;
  int registrationStatus = 503;
  Completer<void>? healthGate;
  final healthStarted = Completer<void>();
  String? room = '00002052-0001-4000-8000-000000000001';

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    await requestStream?.drain<void>();
    requests.add(options);
    if (!networkAvailable) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'Network unreachable',
      );
    }
    final path = options.path;
    if (path.endsWith('/health')) {
      if (!healthStarted.isCompleted) healthStarted.complete();
      await healthGate?.future;
    }

    final (status, data) = switch (path.split('/').last) {
      'weather-module' => (200, {'type': 'weather-module', 'enabled': true}),
      'logs' => (201, {'accepted': 1, 'rejected': 0}),
      'status' => (200, {'open': registrationOpen, 'remaining_time': null}),
      'register' => (registrationStatus, {'message': 'private backend detail'}),
      'health' => (healthStatus, {'status': 'ok', 'version': '1'}),
      'me' => (
        options.headers['Authorization'] == 'Bearer renewed'
            ? 200
            : displayStatus,
        {
          'id': 'display',
          'mac_address': '00:00:00:00:00:01',
          'version': '1.0.0',
          'screen_width': 480,
          'screen_height': 480,
          'pixel_ratio': 2,
          'unit_size': 120,
          'rows': 12,
          'cols': 24,
          'dark_mode': false,
          'brightness': 100,
          'screen_lock_duration': 30,
          'screen_saver': true,
          'screen_power_off': false,
          'audio_output_supported': false,
          'audio_input_supported': false,
          'speaker': false,
          'speaker_volume': 50,
          'microphone': false,
          'microphone_volume': 50,
          'home_mode': 'auto_space',
          'created_at': '2026-12-01T00:00:00.000Z',
          'space_id': room,
          'doorbell_overlay': true,
        },
      ),
      'snapshot' => (
        200,
        <String, dynamic>{
          'protocol': '1',
          'result': 'complete',
          'display_id': 'display',
          'revision': 'a' * 64,
          'space_id': room,
          'setup_room_ids': room == null ? <String>[] : null,
          'spaces': [
            if (room != null)
              {
                'id': room,
                'name': room,
                'created_at': '2026-12-01T00:00:00.000Z',
                'type': 'room',
                'display_order': 0,
                'category': null,
              },
          ],
          'views': [],
          'domains': room == null
              ? null
              : {
                  'space_id': room,
                  'member_device_ids': [],
                  'energy_widget_range': null,
                  'views': [],
                  'targets': [],
                  'media_bindings': [],
                },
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
        },
      ),
      'refresh-token' => (
        refreshStatus,
        {'access_token': 'renewed', 'expires_at': '2027-01-30T00:00:00Z'},
      ),
      _ => (503, const <String, dynamic>{}),
    };

    return ResponseBody.fromString(
      jsonEncode({
        'status': 'success',
        'timestamp': '2026-12-30T12:00:00Z',
        'request_id': 'fixture',
        'path': path,
        'method': options.method,
        'data': data,
        'metadata': {
          'request_duration_ms': 1,
          'server_time': '2026-12-30T12:00:00Z',
          'cpu_usage': 0,
        },
      }),
      status,
      headers: {
        if (path.endsWith('/me') && supportsSnapshot)
          'X-Display-Snapshot-Protocols': ['1'],
        if (path.endsWith('/me') && supportsSnapshot)
          'X-Display-Stream-Protocols': ['1'],
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Socket extends SocketService {
  final starts = <(String, String)>[];
  void Function()? refuse;
  bool closed = false;

  @override
  bool get isConnected => token != null && !closed;

  @override
  void requestDisplayScope(String event, void Function(Object?) receive) {
    const id = '00002059-0000-4000-8000-000000000001';
    if (event == 'display-scope-start') {
      receive({'protocol': '1', 'stream_id': id});
      scheduleMicrotask(
        () => onDisplayScope?.call({
          'stream_id': id,
          'kind': 'ready',
          'sequence': 0,
          'revision': 'a' * 64,
        }),
      );
    } else {
      receive({'stream_id': id, 'sequence': 0});
    }
  }

  @override
  String? token;

  @override
  void initialize(
    String apiSecret,
    String backendUrl, {
    void Function()? onTokenInvalid,
  }) {
    starts.add((apiSecret, backendUrl));
    token = apiSecret;
    refuse = onTokenInvalid ?? refuse;
  }

  @override
  void dispose() {
    closed = true;
    token = null;
    refuse = null;
    super.dispose();
  }
}

/// Exercise the real health and display requests, secure store callbacks,
/// module registration, teardown and socket handoff without loading every
/// feature's HTTP fixtures or connecting to a server.
class _Startup extends StartupManagerService {
  _Startup(_Storage store, _Gateway gateway, List<_Socket> sockets)
    : super(
        screenHeight: 480,
        screenWidth: 480,
        pixelRatio: 2,
        storage: store,
        createDio: (options) => Dio(options)..httpClientAdapter = gateway,
        createSocket: () {
          final socket = _Socket();
          sockets.add(socket);
          return socket;
        },
      );

  bool modulesReady = true;
  String? configuredUrl;

  @override
  Future<String?> getEffectiveBackendUrl() async =>
      configuredUrl ?? await super.getEffectiveBackendUrl();

  @override
  Future<DisplaysModuleRegisterDisplay> buildRegistrationData() async =>
      const DisplaysModuleRegisterDisplay(
        macAddress: '00:00:00:00:00:01',
        version: '1.0.0',
        screenWidth: 480,
        screenHeight: 480,
        pixelRatio: 2,
        unitSize: 120,
        rows: 12,
        cols: 24,
        audioOutputSupported: false,
        audioInputSupported: false,
      );

  @override
  Future<void> initializeModules(String appUid) async {
    if (!modulesReady) throw StateError('Gateway restarted');
    locator<ConfigModuleService>().registerModule<SystemConfigModel>(
      'system-module',
      SystemConfigModel.fromJson,
    );
    await locator<WeatherModuleService>().initialize(scoped: true);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late _Storage store;
  late _Gateway gateway;
  late List<_Socket> sockets;
  late _Startup startup;

  setUp(() {
    store = _Storage();
    gateway = _Gateway();
    sockets = [];
    startup = _Startup(store, gateway, sockets);
  });

  tearDown(() async {
    locator<ScreenService>().dispose();
    await locator.reset();
  });

  group('InitializationResult', () {
    test('only transient snapshot interruptions enter backend retry', () {
      for (final result in DisplaySnapshotResult.values) {
        expect(
          InitializationResult.fromSnapshot(result),
          {
            DisplaySnapshotResult.ready: InitializationResult.success,
            DisplaySnapshotResult.unavailable:
                InitializationResult.connectionFailed,
            DisplaySnapshotResult.discarded:
                InitializationResult.connectionFailed,
            DisplaySnapshotResult.unauthorized: InitializationResult.error,
            DisplaySnapshotResult.unsupported: InitializationResult.error,
          }[result],
        );
      }
    });

    test('should have all expected values', () {
      expect(
        InitializationResult.values,
        containsAll([
          InitializationResult.registrationClosed,
          InitializationResult.registrationConflict,
        ]),
      );
      expect(
        InitializationResult.values,
        contains(InitializationResult.gatewayChanged),
      );
      expect(
        InitializationResult.values,
        contains(InitializationResult.success),
      );
      expect(
        InitializationResult.values,
        contains(InitializationResult.needsDiscovery),
      );
      expect(
        InitializationResult.values,
        contains(InitializationResult.connectionFailed),
      );
      expect(InitializationResult.values, contains(InitializationResult.error));
    });
  });

  group('InitializationException', () {
    test('should store message and result', () {
      final exception = InitializationException(
        'Test error message',
        InitializationResult.connectionFailed,
      );

      expect(exception.message, equals('Test error message'));
      expect(exception.result, equals(InitializationResult.connectionFailed));
    });

    test('should return message from toString', () {
      final exception = InitializationException(
        'Test error message',
        InitializationResult.error,
      );

      expect(exception.toString(), equals('Test error message'));
    });
  });

  test(
    'network, gateway and module restarts keep pairing and load the latest room once',
    () async {
      gateway.healthStatus = 503;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.connectionFailed,
      );
      expect(sockets, isEmpty);
      expect(
        gateway.requests.single.headers.containsKey('Authorization'),
        isFalse,
      );

      gateway.healthStatus = 200;
      gateway.displayStatus = 503;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.connectionFailed,
      );
      expect(sockets.single.closed, isTrue);
      expect(locator.isRegistered<DisplayRepository>(), isFalse);

      gateway.displayStatus = 200;
      startup.modulesReady = false;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.connectionFailed,
      );
      expect(sockets.last.closed, isTrue);
      expect(store.values, {
        'api_secret': 'paired',
        'backend_url': _gateway,
        'app_uid': 'unit',
      });

      // A freshly created engine has no Dart singletons, only persisted keys.
      locator<ScreenService>().dispose();
      await locator.reset();
      startup = _Startup(store, gateway, sockets);
      gateway.room = '00002052-0001-4000-8000-000000000002';
      startup.modulesReady = true;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.success,
      );
      expect(
        locator<DisplayRepository>().display?.spaceId,
        '00002052-0001-4000-8000-000000000002',
      );
      final snapshots = gateway.requests.where(
        (r) => r.path.endsWith('/me/snapshot'),
      );
      expect(snapshots.single.headers['Authorization'], 'Bearer paired');
      expect(snapshots.single.queryParameters['protocol'], '1');
      expect(sockets.expand((socket) => socket.starts), [('paired', _gateway)]);
      expect(
        gateway.requests.where((r) => r.path.contains('/register')),
        isEmpty,
      );
      startup.dispose();
    },
  );

  test(
    'unsupported gateway keeps its pairing and retries without a full catalogue',
    () async {
      gateway.supportsSnapshot = false;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.error,
      );
      expect(startup.snapshotResult, DisplaySnapshotResult.unsupported);
      expect(store.values['api_secret'], 'paired');
      expect(store.values['backend_url'], _gateway);
      expect(sockets.single.closed, isTrue);
      expect(gateway.requests.map((request) => request.path.split('/').last), [
        'health',
        'me',
      ]);

      gateway.supportsSnapshot = true;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.success,
      );
      expect(startup.snapshotResult, DisplaySnapshotResult.ready);
      expect(sockets.last.starts, [('paired', _gateway)]);
      startup.dispose();
    },
  );

  test('an offline gateway can be forgotten only on explicit reset', () async {
    gateway.networkAvailable = false;
    expect(
      await startup.initializeWithUrl(_gateway),
      InitializationResult.connectionFailed,
    );
    expect(await startup.hasStoredPairing(), isTrue);
    expect(await startup.getEffectiveBackendUrl(), _gateway);
    await startup.resetToDiscovery();
    expect(await startup.hasStoredPairing(), isFalse);
    expect(await startup.getEffectiveBackendUrl(), isNull);
    expect(store.values['app_uid'], 'unit');
    expect(sockets, isEmpty);
  });

  test('a configured host cannot inherit a token with no saved URL', () async {
    store.values.remove('backend_url');
    startup.configuredUrl = _gateway;
    expect(
      await startup.initializeWithUrl(_gateway),
      InitializationResult.gatewayChanged,
    );
    expect(gateway.requests, isEmpty);
    expect(sockets, isEmpty);
    expect(store.values['api_secret'], 'paired');
    expect(await startup.hasStoredPairing(), isTrue);
  });

  test('a different gateway receives no stored credential', () async {
    const other = 'https://other.invalid/api/v1';
    expect(
      await startup.initializeWithUrl(other),
      InitializationResult.gatewayChanged,
    );
    expect(gateway.requests, isEmpty);
    expect(store.values['api_secret'], 'paired');
    expect(sockets, isEmpty);
  });

  test(
    'deletion and factory reset drain a pending startup only once',
    () async {
      final gate = gateway.healthGate = Completer<void>();
      final attempt = startup.initializeWithUrl(_gateway);
      await gateway.healthStarted.future;
      final events = <ResetToDiscoveryEvent>[];
      final listener = locator<EventBus>().on<ResetToDiscoveryEvent>().listen(
        events.add,
      );
      addTearDown(listener.cancel);

      final deletion = startup.resetToDiscovery();
      final fallback = startup.resetToDiscovery();
      expect(fallback, same(deletion));
      expect(store.values['api_secret'], 'paired');
      gate.complete();
      expect(await attempt, InitializationResult.needsDiscovery);
      await Future.wait([deletion, fallback]);
      await pumpEventQueue();
      expect(events, hasLength(1));
      expect(await startup.hasStoredPairing(), isFalse);
      expect(gateway.requests, hasLength(1));
      expect(sockets, isEmpty);
    },
  );

  Future<List<PairingResetEvent>> startPairedSession(
    WidgetTester tester,
  ) async {
    await locator.reset();
    startup = _Startup(store, gateway, sockets)..configuredUrl = _gateway;
    gateway.room = null;
    await tester.pumpWidget(MyApp(startupManager: startup));
    await tester.pumpAndSettle();
    expect(find.byType(RoomSelectionScreen), findsOneWidget);
    final events = <PairingResetEvent>[];
    final listener = locator<EventBus>().on<PairingResetEvent>().listen(
      events.add,
    );
    addTearDown(listener.cancel);
    return events;
  }

  void expectFailedReset(List<PairingResetEvent> events) {
    expect(events.single, isA<PairingResetFailedEvent>());
    expect(sockets.single.closed, isTrue);
    expect(store.values['api_secret'], isNull);
    expect(store.values['backend_url'], _gateway);
    expect(
      find.text('Could not clear the pairing. Try setup again.'),
      findsOneWidget,
    );
  }

  testWidgets(
    'socket refusal alone stops retries if refresh is denied and reset fails',
    (tester) async {
      final events = await startPairedSession(tester);
      final requests = gateway.requests.length;
      gateway.refreshStatus = 403;
      store.failDelete = 'backend_url';

      sockets.single.refuse!();
      await tester.pumpAndSettle();

      expect(gateway.requests, hasLength(requests + 1));
      final refresh = gateway.requests.last;
      expect(refresh.path, endsWith('/refresh-token'));
      expect(refresh.headers['Authorization'], 'Bearer paired');
      expectFailedReset(events);
      await tester.pump(const Duration(seconds: 30));
      expect(gateway.requests, hasLength(requests + 1));
      expectFailedReset(events);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'a failed runtime reset stops the session and waits for local recovery',
    (tester) async {
      final events = await startPairedSession(tester);
      final requests = gateway.requests.length;
      store.failDelete = 'backend_url';
      // The socket has no token left to refresh. Its callback and the local
      // factory-reset fallback must share one failure and emit no success.
      sockets.single.token = null;
      sockets.single.refuse!();
      final fallback = startup.resetToDiscovery();
      await tester.pumpAndSettle();
      expect(await fallback, isFalse);
      expectFailedReset(events);
      await tester.pump(const Duration(seconds: 30));
      expect(gateway.requests, hasLength(requests));

      store.failDelete = null;
      gateway.healthStatus = 503;
      await tester.tap(find.text('Set up gateway'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('accent color and screen-off settings'),
        findsOneWidget,
      );
      await tester.tap(find.text('Set up gateway').last);
      await tester.pumpAndSettle();
      expect(events, [
        isA<PairingResetFailedEvent>(),
        isA<ResetToDiscoveryEvent>(),
      ]);
      expect(store.values['backend_url'], isNull);
      expect(gateway.requests, hasLength(requests + 1));
      expect(
        gateway.requests.last.headers.containsKey('Authorization'),
        isFalse,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'reset events wait for startup and coalesce before retrying once',
    (tester) async {
      final gate = gateway.healthGate = Completer<void>();
      gateway.healthStatus = 503;
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pump(const Duration(milliseconds: 100));
      expect(gateway.requests, hasLength(1));

      locator<EventBus>()
        ..fire(ResetToDiscoveryEvent())
        ..fire(ResetToDiscoveryEvent());
      await tester.pump(const Duration(milliseconds: 100));
      expect(gateway.requests, hasLength(1));

      gate.complete();
      await tester.pumpAndSettle();
      expect(gateway.requests, hasLength(2));
      expect(find.text('Try again'), findsOneWidget);
      gateway.healthStatus = 200;
      gateway.room = null;
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.byType(RoomSelectionScreen), findsOneWidget);
      expect(sockets.single.starts, [('paired', _gateway)]);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'changed configured gateway waits for confirmed setup without sending the old token',
    (tester) async {
      const other = 'https://other.invalid/api/v1';
      // Create the preferences write queue in the widget test's clock zone.
      await locator.reset();
      startup = _Startup(store, gateway, sockets)..configuredUrl = other;
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'The saved gateway address is missing or has changed. Pair this panel again.',
        ),
        findsOneWidget,
      );
      expect(find.text('Try again'), findsNothing);
      expect(gateway.requests, isEmpty);
      expect(sockets, isEmpty);
      await tester.tap(find.text('Set up gateway'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 15));
      expect(store.values['api_secret'], 'paired');
      expect(store.values['backend_url'], _gateway);
      expect(gateway.requests, isEmpty);

      gateway.healthStatus = 503;
      await tester.tap(find.text('Set up gateway'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Set up gateway').last);
      await tester.pumpAndSettle();
      expect(store.values['api_secret'], isNull);
      expect(store.values['backend_url'], isNull);
      expect(store.values['app_uid'], 'unit');
      expect(gateway.requests.single.baseUrl, other);
      expect(
        gateway.requests.single.headers.containsKey('Authorization'),
        isFalse,
      );
      expect(find.text('Try again'), findsOneWidget);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  for (final failure in ['read', 'api_secret', 'backend_url']) {
    testWidgets('failed setup ($failure) is visible and retryable', (
      tester,
    ) async {
      await locator.reset();
      startup = _Startup(store, gateway, sockets)
        ..configuredUrl = 'https://other.invalid/api/v1';
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pumpAndSettle();
      if (failure == 'read') {
        store.failRead = 'backend_url';
      } else {
        store.failDelete = failure;
      }

      Future<void> setup({required bool confirm}) async {
        await tester.tap(find.text('Set up gateway'));
        await tester.pumpAndSettle();
        if (confirm) {
          await tester.tap(find.text('Set up gateway').last);
          await tester.pumpAndSettle();
        }
      }

      await setup(confirm: failure != 'read');
      await tester.pump(const Duration(seconds: 15));
      expect(
        find.text('Could not clear the pairing. Try setup again.'),
        findsOneWidget,
      );
      expect(gateway.requests, isEmpty);
      expect(store.values['backend_url'], _gateway);
      expect(
        store.values['api_secret'],
        failure == 'backend_url' ? isNull : 'paired',
      );
      store.failRead = null;
      store.failDelete = null;
      gateway.healthStatus = 503;
      await setup(confirm: true);
      expect(store.values['api_secret'], isNull);
      expect(store.values['backend_url'], isNull);
      expect(
        gateway.requests.single.headers.containsKey('Authorization'),
        isFalse,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  for (final status in [null, 403, 409]) {
    testWidgets('registration refusal $status waits for manual retry', (
      tester,
    ) async {
      store.values.remove('api_secret');
      gateway.registrationOpen = status != null;
      gateway.registrationStatus = status ?? 503;
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pumpAndSettle();
      expect(
        find.textContaining(
          status == 409 ? 'already registered' : 'Permit join',
        ),
        findsOneWidget,
      );
      expect(find.textContaining('private backend detail'), findsNothing);
      expect(find.text('Try again'), findsOneWidget);
      final count = gateway.requests.length;
      expect(
        gateway.requests.where((r) => r.path.endsWith('/register')),
        hasLength(status == null ? 0 : 1),
      );
      await tester.pump(const Duration(seconds: 15));
      expect(gateway.requests, hasLength(count));
      gateway.registrationOpen = true;
      gateway.registrationStatus = 503;
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(gateway.requests.last.path, endsWith('/register'));
      final afterRetry = gateway.requests.length;
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(gateway.requests.length, greaterThan(afterRetry));
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  testWidgets(
    'automatic retry loads live data and warm launches do not stack screens or sockets',
    (tester) async {
      gateway.networkAvailable = false;
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pumpAndSettle();
      expect(find.text('Try again'), findsOneWidget);
      gateway.networkAvailable = true;
      gateway.room = null;
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
      expect(find.byType(RoomSelectionScreen), findsOneWidget);
      final first = tester.state(find.byType(RoomSelectionScreen));
      for (var i = 0; i < 4; i++) {
        await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
          'com.fastybird.smartpanel/home',
          const StandardMethodCodec().encodeMethodCall(
            const MethodCall('launch'),
          ),
          null,
        );
        await tester.pump();
      }
      await tester.pump(const Duration(seconds: 10));
      expect(tester.state(find.byType(RoomSelectionScreen)), same(first));
      expect(sockets.single.starts, [('paired', _gateway)]);
      expect(
        gateway.requests.where((r) => r.path.endsWith('/me')),
        hasLength(1),
      );
      expect(store.values['api_secret'], 'paired');
      await tester.pumpWidget(const SizedBox.shrink());
      expect(sockets.single.closed, isTrue);
      expect(store.values['api_secret'], 'paired');
      await tester.pump();
    },
  );

  test(
    'a refresh during startup connects only once with the renewed token',
    () async {
      gateway.displayStatus = 401;
      gateway.refreshStatus = 200;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.success,
      );
      expect(store.values['api_secret'], 'renewed');
      final snapshots = gateway.requests.where(
        (r) => r.path.endsWith('/me/snapshot'),
      );
      expect(snapshots.single.headers['Authorization'], 'Bearer renewed');
      expect(
        gateway.requests.where((r) => r.path.endsWith('/refresh-token')),
        hasLength(1),
      );
      expect(sockets.single.starts, [('renewed', _gateway)]);
      startup.dispose();
    },
  );

  test(
    'an unavailable refresh after 401 cannot discard a valid pairing',
    () async {
      gateway.displayStatus = 401;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.connectionFailed,
      );
      expect(store.values['api_secret'], 'paired');
      expect(
        gateway.requests.where((r) => r.path.endsWith('/refresh-token')),
        hasLength(1),
      );
      expect(
        gateway.requests.where((r) => r.path.contains('/register')),
        isEmpty,
      );
      expect(sockets.single.starts, isEmpty);
    },
  );

  test(
    'a refused profile refresh blocks access until an explicit reset',
    () async {
      gateway.displayStatus = 401;
      gateway.refreshStatus = 403;
      expect(
        await startup.initializeWithUrl(_gateway),
        InitializationResult.error,
      );
      expect(startup.snapshotResult, DisplaySnapshotResult.unauthorized);
      expect(store.values['api_secret'], 'paired');
      expect(
        gateway.requests.any((r) => r.path.contains('/register')),
        isFalse,
      );
      expect(sockets.single.starts, isEmpty);
    },
  );

  testWidgets(
    'a refused pairing offers local setup without automatic registration',
    (tester) async {
      gateway.displayStatus = 401;
      gateway.refreshStatus = 403;
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pumpAndSettle();
      expect(find.textContaining('Its access was removed'), findsOneWidget);
      final requests = gateway.requests.length;
      await tester.tap(find.text('Set up gateway'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 10));
      expect(gateway.requests, hasLength(requests));
      expect(store.values['api_secret'], 'paired');
      expect(store.values['backend_url'], _gateway);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  testWidgets(
    'a stalled health check times out, retry stays single across Home resumes and rotation',
    (tester) async {
      final gate = gateway.healthGate = Completer<void>();
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pump(const Duration(milliseconds: 100));
      expect(gateway.requests, hasLength(1));
      await tester.pump(const Duration(seconds: 8));
      await tester.pump();
      expect(find.text('Gateway setup'), findsOneWidget);
      expect(find.text('Try again'), findsOneWidget);

      await tester.pump(const Duration(seconds: 5));
      await tester.pump(const Duration(milliseconds: 100));
      expect(gateway.requests, hasLength(2));
      expect(find.text('Trying…'), findsOneWidget);
      final navigation = tester.state<NavigatorState>(find.byType(Navigator));
      for (final size in [
        const Size(480, 800),
        const Size(800, 480),
        const Size(480, 480),
      ]) {
        tester.view.physicalSize = size;
        await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
          'com.fastybird.smartpanel/home',
          const StandardMethodCodec().encodeMethodCall(
            const MethodCall('launch'),
          ),
          null,
        );
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.inactive,
        );
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await tester.pumpWidget(MyApp(startupManager: startup));
        expect(
          tester.state<NavigatorState>(find.byType(Navigator)),
          same(navigation),
        );
        expect(navigation.canPop(), isFalse);
      }
      addTearDown(tester.view.reset);
      await tester.pump(const Duration(seconds: 6));
      expect(gateway.requests, hasLength(2));
      gateway.healthStatus = 503;
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.text('Try again'), findsOneWidget);
      expect(sockets, isEmpty);
      expect(store.values['api_secret'], 'paired');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 10));
      expect(gateway.requests, hasLength(2));
    },
  );

  testWidgets(
    'manual retry and cancelled setup preserve the gateway and only restore opens Android',
    (tester) async {
      const channel = MethodChannel('com.fastybird.smartpanel/home');
      final calls = <String>[];
      final messenger = tester.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(channel, (call) async {
        calls.add(call.method);
        return true;
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      gateway.healthStatus = 503;
      await tester.pumpWidget(MyApp(startupManager: startup));
      await tester.pumpAndSettle();
      expect(calls, isEmpty);
      await tester.ensureVisible(find.text('Android Home'));
      await tester.tap(find.text('Android Home'));
      await tester.pumpAndSettle();
      expect(calls, ['restore']);
      await tester.tap(find.text('Gateway setup'));
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 6));
      expect(gateway.requests, hasLength(1));
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Try again'));
      await tester.pumpAndSettle();
      expect(gateway.requests, hasLength(2));
      expect(store.values['api_secret'], 'paired');
      expect(await startup.getEffectiveBackendUrl(), _gateway);
      final pending = gateway.healthGate = Completer<void>();
      for (var i = 0; i < 4; i++) {
        await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
          channel.name,
          const StandardMethodCodec().encodeMethodCall(
            const MethodCall('launch'),
          ),
          null,
        );
      }
      await tester.pump(const Duration(milliseconds: 100));
      expect(gateway.requests, hasLength(3));
      pending.complete();
      await tester.pumpAndSettle();
      expect(calls, ['restore']);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
