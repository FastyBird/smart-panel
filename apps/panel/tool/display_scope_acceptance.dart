part of 'display_scope_test.dart';

const _acceptanceDir = String.fromEnvironment('FB_DDS_ACCEPTANCE_DIR');
const _profile = '/modules/displays/displays/me';
const _weather = '/modules/config/config/module/weather-module';
const _phases = ['cold', 'refresh', 'reconnect'];

// Dispatch the exact ready and event frames from the loopback client.
// The active status is from the preceding pass, before a new ticket exists.
class _ScopeSocket extends ReplaySocket {
  @override
  String get token => 'fixture';
  late Json trace;
  Json? status;
  final operations = <String>[];

  @override
  void requestDisplayScope(String event, void Function(Object?) receive) {
    operations.add(event);
    if (event == 'display-scope-status') {
      receive(status);
    } else {
      receive({'protocol': '1', 'stream_id': trace['ticket']});
    }
  }

  void deliver(Json frame) {
    if (frame.containsKey('stream_id')) {
      onDisplayScope!(frame);
    } else {
      receive(frame);
    }
  }
}

// Byte-for-byte Fastify responses. Keep disk reads and fixture construction
// out of both intervals, but include Dio decoding and generated model parsing.
class _Capture implements HttpClientAdapter {
  _Capture(this.trace, this.socket) {
    final Json bodies = trace['bodies'];
    for (final entry in bodies.entries) {
      responses[entry.key] = utf8.encode(entry.value);
    }
    responses[trace['path']] = utf8.encode(trace['body']);
  }

  final Json trace;
  final _ScopeSocket socket;
  final responses = <String, Uint8List>{};
  final requests = <String>[];
  int bytes = 0;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final uri = options.uri;
    final key = uri.path + (uri.hasQuery ? '?${uri.query}' : '');
    requests.add('${options.method} $key');
    final stream = options.headers['X-Display-Stream'];
    final body = responses[key];
    final snapshot = uri.path == SnapshotRequestOptions.path;
    if (body == null || stream != (snapshot ? trace['ticket'] : null)) {
      throw StateError('Unexpected fixture request or stream at ${uri.path}');
    }
    if (snapshot) socket.deliver(trace['ready']);
    bytes += body.length;
    return ResponseBody.fromBytes(
      body,
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
        if (key == _profile) ...{
          'x-display-snapshot-protocols': ['1'],
          'x-display-stream-protocols': ['1'],
        },
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

// Wait for the production view refresh, including its debounce, without
// sleeping for an assumed interval or reading the backing maps prematurely.
Future<void> _waitForBattery(
  DevicesService devices,
  String id,
  int value,
) async {
  final changed = Completer<void>();
  void check() {
    if (!changed.isCompleted &&
        devices.getChannelProperty(id)?.value?.value == value) {
      changed.complete();
    }
  }

  devices.addListener(check);
  try {
    check();
    await changed.future.timeout(const Duration(seconds: 5));
  } finally {
    devices.removeListener(check);
  }
}

typedef _Counters = ({
  int calls,
  int httpBytes,
  int controls,
  int deviceCalls,
  int dataBytes,
  int events,
  int eventBytes,
});

Future<void> _run(
  String panel,
  bool scoped,
  Map<String, Json> traces,
  void Function(String, _Counters, int) record,
) async {
  final Json home = traces['cold']!['home'];
  final Json expected = home['expected'][panel];
  final socket = _ScopeSocket();
  final dio = Dio(
    BaseOptions(
      baseUrl: 'http://fixture.invalid',
      headers: {'Authorization': 'Bearer fixture'},
    ),
  )..interceptors.add(SnapshotRequestOptions());
  final api = ApiClient(dio);
  final display = DisplayRepository(apiClient: api, dio: dio)
    ..setTokenCallbacks(
      onTokenRefreshed: (_) async {},
      getCurrentToken: () => socket.token,
    );
  locator.registerSingleton(dio);
  locator.registerSingleton(display);
  locator.registerSingleton(VisualDensityService(pixelRatio: 2));
  locator.registerSingleton(
    ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
  );
  locator.registerSingleton(
    ConfigModuleService(apiClient: api, socketService: socket, dio: dio),
  );
  final security = SecurityModuleService(dio: dio, socketService: socket);
  locator.registerSingleton(security.statusRepository);
  locator.registerSingleton(EnergyRepository(service: EnergyService(dio: dio)));
  final intents = IntentsModuleService(socketService: socket);
  final devices = DevicesModuleService(apiClient: api, socketService: socket);
  final dashboard = DashboardModuleService(
    apiClient: api,
    socketService: socket,
  );
  final sceneModule = ScenesModuleService(
    apiClient: api,
    socketService: socket,
  );
  final weather = WeatherModuleService(apiClient: api, socketService: socket);
  final deck = DeckModuleService(
    eventBus: EventBus(),
    dashboardService: locator<DashboardService>(),
    devicesService: locator<DevicesService>(),
    scenesService: locator<ScenesService>(),
  );
  final snapshots = scoped
      ? DisplaySnapshotService(
          client: api.displaysModule,
          display: display,
          socket: socket,
          live: true,
          onBeginRead: security.statusRepository.beginRead,
          wait: (_) async {},
        )
      : null;
  if (snapshots != null) locator.registerSingleton(snapshots);
  final spaces = scoped
      ? SpacesHomeControlPluginService(
          apiClient: api,
          socketService: socket,
          dio: dio,
        )
      : null;
  final automations = scoped
      ? AutomationsModuleService(apiClient: api, socketService: socket)
      : null;
  final service = locator<DevicesService>();
  final String battery =
      home['devices'][3]['channels'][1]['properties'][0]['id'];
  final rings = <String>[];
  final subscription = locator<ChannelInputOccurrencesService>().stream.listen(
    (ring) => rings.add(ring.id),
  );

  try {
    for (final phase in _phases) {
      final trace = traces[phase]!;
      socket.trace = trace;
      socket.operations.clear();
      final http = _Capture(trace, socket);
      dio.httpClientAdapter = http;
      final cold = phase == 'cold';
      final reconnect = phase == 'reconnect';
      if (reconnect) {
        socket.connection(false);
        if (scoped) expect(snapshots!.isCurrent, isFalse);
      }
      final timer = Stopwatch()..start();
      if (cold) {
        final profile = await display.fetchCurrentDisplay();
        if (profile != FetchDisplayResult.success) fail('Profile read failed');
        await Future.wait([
          devices.initialize(scoped: scoped),
          sceneModule.initialize(scoped: scoped),
          dashboard.initialize(scoped: scoped),
          // Identical configuration read on both paths. No location catalogue.
          weather.initialize(scoped: true),
          security.initialize(scoped: true),
          if (spaces != null) spaces.initialize(scoped: true),
          if (automations != null) automations.initialize(scoped: true),
          if (scoped) intents.initialize(scoped: true),
        ]);
        socket.connection(true);
        if (snapshots != null) await snapshots.initialRead();
        deck.deckService.initialize(display.display!);
      } else {
        if (reconnect) {
          if (snapshots != null) {
            if (!await snapshots.discover()) fail('Rediscovery failed');
          } else {
            await display.fetchCurrentDisplay();
          }
          socket.connection(true);
        }
        if (snapshots != null) {
          await snapshots.refresh();
        } else {
          await Future.wait([
            devices.refresh(),
            sceneModule.refresh(),
            dashboard.refresh(),
          ]);
        }
      }
      await _waitForBattery(service, battery, 80);
      final start = deck.deckService.startItem;
      timer.stop();
      expect(start?.id, home['pages'][0]['id']);
      checkPages(home, expected);
      final selected = rows(home['devices']).where(
        (d) => scoped
            ? expected['present'].contains(d['id']) as bool
            : d['hidden'] == false,
      );
      final channels = selected.expand((d) => rows(d['channels']));
      expect(service.devices.keys, unorderedEquals(ids(selected)));
      expect(service.channels.keys, unorderedEquals(ids(channels)));
      expect(
        locator<DeviceControlsRepository>().getItems().map((c) => c.device),
        unorderedEquals(ids(selected)),
      );
      expect(
        locator<ChannelControlsRepository>().getItems().map((c) => c.channel),
        unorderedEquals(ids(channels)),
      );
      if (snapshots != null) {
        expect(snapshots.isCurrent, isTrue);
        expect(socket.operations, [
          if (phase == 'refresh') 'display-scope-status',
          'display-scope-start',
        ]);
        expect(
          locator<DeviceValidationRepository>().getAll().map((d) => d.deviceId),
          unorderedEquals(ids(selected)),
        );
        expect(
          locator<ScenesService>().scenes.keys,
          panel == 'kitchen' ? [home['scene']['id']] : isEmpty,
        );
      }
      final paths = [
        if (cold || reconnect) _profile,
        if (cold) _weather,
        if (scoped)
          trace['path']
        else
          ...http.responses.keys.where(
            (p) => p != _weather && p != _profile && p != trace['path'],
          ),
      ];
      expect(http.requests, unorderedEquals(paths.map((path) => 'GET $path')));
      final controls = http.requests
          .where((r) => r.endsWith('/controls'))
          .length;
      expect(controls, scoped ? 0 : 200);
      final deviceCalls = http.requests
          .where((r) => r.startsWith('GET /modules/devices/'))
          .length;
      expect(deviceCalls, scoped ? 0 : 202);
      final commonBytes =
          (cold || reconnect ? http.responses[_profile]!.length : 0) +
          (cold ? http.responses[_weather]!.length : 0);
      final messages = rows(trace[scoped ? 'after' : 'before']);
      final alerts = <AlarmState?>[];
      for (final message in messages) {
        socket.deliver(message);
        if (scoped && message['event'] == 'security:status') {
          final status = security.statusRepository.status;
          alerts.add(status.alarmState);
          expect(status.hasCriticalAlert, alerts.length == 1);
          expect(status.armedState, ArmedState.armedHome);
          expect(status.activeAlerts.length, alerts.length == 1 ? 1 : 0);
        }
      }
      await _waitForBattery(service, battery, 73);
      expect(rings, ['ring-$phase']);
      rings.clear();
      if (scoped) {
        expect(alerts, [AlarmState.triggered, AlarmState.idle]);
        expect(snapshots!.isCurrent, isTrue);
        final scene = locator<ScenesRepository>().getScene(home['scene']['id']);
        if (panel == 'kitchen') {
          expect(
            scene?.lastTriggeredAt?.toUtc().toIso8601String(),
            home['scene']['created_at'],
          );
        } else {
          expect(scene, isNull);
        }
        socket.status = trace['status'];
      }
      for (final device in selected) {
        final id = device['channels'][1]['properties'][0]['id'];
        expect(service.getChannelProperty(id)?.value?.value, 73);
      }
      expect(http.requests.length, paths.length);
      record(phase, (
        calls: http.requests.length,
        httpBytes: http.bytes,
        controls: controls,
        deviceCalls: deviceCalls,
        dataBytes: http.bytes - commonBytes,
        events: messages.length,
        eventBytes: messages.fold(
          0,
          (n, frame) => n + utf8.encode(jsonEncode(frame)).length,
        ),
      ), timer.elapsedMicroseconds);
    }
  } finally {
    await subscription.cancel();
    deck.dispose();
    spaces?.dispose();
    automations?.dispose();
    weather.dispose();
    intents.dispose();
    snapshots?.dispose();
    locator<ScreenService>().dispose();
    security.dispose();
    locator<DashboardService>().dispose();
    locator<ScenesService>().dispose();
    devices.dispose();
    dashboard.dispose();
    sceneModule.dispose();
    socket.dispose();
    dio.close();
    await locator.reset();
  }
}

void _acceptanceTests() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() => locator.reset());
  for (final panel in ['kitchen', 'hall']) {
    test('DDS-9 scaled $panel data to first usable page', () async {
      final traces = <String, Json>{
        for (final phase in _phases)
          phase: jsonDecode(
            File('$_acceptanceDir/$panel-$phase.json').readAsStringSync(),
          ),
      };
      final counts = <String, _Counters>{};
      final timings = <String, List<int>>{};
      // Fresh repositories on every pass, alternating order after one warm-up.
      for (var i = 0; i <= 5; i++) {
        for (final scoped in [i.isOdd, i.isEven]) {
          await _run(panel, scoped, traces, (phase, counters, micros) {
            final key = "$panel ${scoped ? 'scoped' : 'legacy'} $phase";
            expect(counts.putIfAbsent(key, () => counters), counters);
            if (i > 0) (timings[key] ??= []).add(micros);
          });
        }
      }
      for (final key in counts.keys) {
        final c = counts[key]!;
        final times = timings[key]!..sort();
        File('$_acceptanceDir/results.txt').writeAsStringSync(
          'DDS-9 $key http=${c.calls} bytes=${c.httpBytes} controls=${c.controls} '
          'deviceGets=${c.deviceCalls} dataBytes=${c.dataBytes} '
          'events=${c.events} eventBytes=${c.eventBytes} medianUs=${times[2]} samplesUs=${times.join(",")}\n',
          mode: FileMode.append,
        );
      }
    });
  }
}
