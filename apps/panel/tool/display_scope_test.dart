// Run through apps/backend/test/fixtures/display-scope/run.sh. The input is a
// fresh synthetic home plus the actual envelopes captured at the Nest gateway.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/periodic_refresh.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/modules/automations/module.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/dashboard/module.dart';
import 'package:fastybird_smart_panel/modules/dashboard/service.dart';
import 'package:fastybird_smart_panel/modules/deck/module.dart';
import 'package:fastybird_smart_panel/modules/devices/module.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/validation.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:fastybird_smart_panel/modules/intents/module.dart';
import 'package:fastybird_smart_panel/modules/scenes/module.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/scenes.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/security/module.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/weather/module.dart';
import 'package:fastybird_smart_panel/plugins/pages-device-detail/views/view.dart';
import 'package:fastybird_smart_panel/plugins/scenes-local/views/local_action.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/module.dart';
import 'package:flutter_test/flutter_test.dart';

part 'display_scope_acceptance.dart';

typedef Json = Map<String, dynamic>;
const directory = String.fromEnvironment('FB_DDS_TRACE_DIR');

List<Json> rows(dynamic items) => (items as List).cast<Json>();
List<String> ids(Iterable<Json> items) =>
    items.map((item) => item['id'] as String).toList();

const inventory = '/modules/devices/devices';
const pages = '/modules/dashboard/pages';
const scenes = '/modules/scenes/scenes';

class FixtureHttp implements HttpClientAdapter {
  FixtureHttp(this.home, this.timestamp, this.absent);

  final Json home;
  final String timestamp;
  final Set<String> absent;
  late final all = rows(home['devices']);
  late final visible = all.where((device) => !device['hidden']).toList();
  late final channels = visible
      .expand((device) => rows(device['channels']))
      .toList();
  final requests = <String>[];
  int bytes = 0;
  int deviceBytes = 0;
  int unrelated = 0;

  void reset() {
    requests.clear();
    bytes = deviceBytes = unrelated = 0;
  }

  // The list excludes hidden devices. DeviceValidationService validates all.
  Json validation() => {
    'summary': {
      'total_devices': all.length,
      'valid_devices': all.length,
      'invalid_devices': 0,
      'total_issues': 0,
      'error_count': 0,
      'warning_count': 0,
    },
    'devices': [
      for (final device in all)
        {
          'device_id': device['id'],
          'device_name': device['name'],
          'device_category': device['category'],
          'plugin_type': device['type'],
          'is_valid': true,
          'issues': [],
        },
    ],
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    final query = options.uri.hasQuery ? '?${options.uri.query}' : '';
    requests.add('${options.method} $path$query');
    final Object data;
    if (path == inventory) {
      data = visible;
    } else if (path == '$inventory/validation') {
      data = validation();
    } else if (path == pages) {
      data = home['pages'];
    } else if (path == scenes) {
      data = [home['scene']];
    } else if (path.endsWith('/controls')) {
      final owner = options.uri.pathSegments[3];
      final parents = path.startsWith('$inventory/') ? visible : channels;
      data = parents.singleWhere((item) => item['id'] == owner)['controls'];
    } else if (const [
      '/plugins/pages-cards/cards',
      '/modules/dashboard/tiles',
      '/modules/dashboard/data-source',
    ].contains(path)) {
      data = [];
    } else {
      throw StateError('Unexpected fixture request: $path');
    }

    // Count each returned row once. A channel control belongs to its device.
    for (final item in rows(data is Json ? data['devices'] : data)) {
      final owner = item.containsKey('channel')
          ? channels.singleWhere(
              (channel) => channel['id'] == item['channel'],
            )['device']
          : item['device_id'] ?? item['device'] ?? item['id'];
      if (absent.contains(path == pages ? item['id'] : owner)) unrelated++;
    }
    final encoded = utf8.encode(
      jsonEncode({
        'status': 'success',
        'timestamp': timestamp,
        'request_id': '00002052-0000-4000-8000-000000000000',
        'path': path,
        'method': options.method,
        'data': data,
        'metadata': {
          'request_duration_ms': 0,
          'server_time': timestamp,
          'cpu_usage': 0,
        },
      }),
    );
    bytes += encoded.length;
    if (path.startsWith('/modules/devices/')) deviceBytes += encoded.length;
    return ResponseBody.fromBytes(
      encoded,
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

typedef Handler = void Function(String, Json);

// Keep the production module subscriptions, connection listeners and decoders.
// Only the network and Socket.IO wildcard dispatch are replaced.
class ReplaySocket extends SocketService {
  final handlers = <String, List<Handler>>{};
  final listeners = <void Function(bool)>[];

  @override
  bool isConnected = false;

  @override
  void addConnectionListener(void Function(bool) listener) =>
      listeners.add(listener);
  @override
  void removeConnectionListener(void Function(bool) listener) =>
      listeners.remove(listener);
  @override
  void registerEventHandler(String event, Handler callback) =>
      (handlers[event] ??= []).add(callback);
  @override
  void unregisterEventHandler(String event, Handler callback) =>
      handlers[event]?.remove(callback);

  void connection(bool value) {
    isConnected = value;
    for (final listener in listeners) {
      listener(value);
    }
  }

  void receive(Json envelope) {
    final message = SocketEventModel.fromJson(envelope);
    for (final entry in handlers.entries) {
      if (entry.key == message.event ||
          (entry.key.endsWith('*') &&
              message.event.startsWith(
                entry.key.substring(0, entry.key.length - 1),
              ))) {
        for (final callback in entry.value) {
          callback(message.event, message.payload);
        }
      }
    }
  }
}

void checkPages(Json home, Json expected) {
  final actual = locator<DashboardService>().pages;
  final required = rows(
    home['pages'],
  ).where((page) => expected['present'].contains(page['id']));
  expect(actual.keys, unorderedEquals(ids(required)));
  for (final page in required) {
    final target = (actual[page['id']] as DeviceDetailPageView).device;
    expect(target, page['device']);
    final device = locator<DevicesService>().getDevice(target);
    if (device == null) throw StateError('Missing page dependency: $target');
    final sensor = device.channels.singleWhere(
      (channel) => channel.name == 'temperature',
    );
    expect(sensor.properties.single.value?.value, 18.5);
  }
}

void checkPass(FixtureHttp http, Json expected) {
  final devices = locator<DevicesService>();
  final deviceIds = ids(http.visible);
  final channelIds = ids(http.channels);
  final requiredPages = ids(
    rows(http.home['pages']),
  ).where((id) => expected['present'].contains(id));
  expect(
    http.requests,
    unorderedEquals([
      'GET $inventory',
      'GET $inventory/validation',
      for (final id in deviceIds) 'GET $inventory/$id/controls',
      for (final id in channelIds) 'GET /modules/devices/channels/$id/controls',
      'GET $scenes',
      'GET $pages',
      for (final id in requiredPages) ...[
        'GET /plugins/pages-cards/cards?page=$id',
        'GET /modules/dashboard/tiles?parent_type=page&parent_id=$id',
        'GET /modules/dashboard/data-source?parent_type=page&parent_id=$id',
      ],
    ]),
  );
  expect(devices.devices.keys, unorderedEquals(deviceIds));
  expect(devices.channels.keys, unorderedEquals(channelIds));
  expect(
    devices.properties.keys,
    unorderedEquals(
      ids(http.channels.expand((channel) => rows(channel['properties']))),
    ),
  );
  expect(
    locator<DeviceControlsRepository>().getItems().map(
      (control) => control.device,
    ),
    unorderedEquals(deviceIds),
  );
  expect(
    locator<ChannelControlsRepository>().getItems().map(
      (control) => control.channel,
    ),
    unorderedEquals(channelIds),
  );
  expect(
    locator<DeviceValidationRepository>().getAll().map(
      (result) => result.deviceId,
    ),
    unorderedEquals(ids(http.all)),
  );
  final Json scene = http.home['scene'];
  final scenesService = locator<ScenesService>();
  final room = locator<DisplayRepository>().display!.spaceId!;
  expect(
    scenesService.getScenesForSpace(room).map((scene) => scene.id),
    expected['present'].contains(scene['id']) ? [scene['id']] : [],
  );
  final actions = scenesService
      .getActionsForScene(scene['id'])
      .cast<LocalActionView>();
  expect(
    actions.map((action) => action.id),
    unorderedEquals(ids(rows(scene['actions']))),
  );
  for (final action in actions) {
    expect(devices.getChannel(action.channelId!)?.device, action.deviceId);
    final property = devices.getChannelProperty(action.propertyId)!;
    expect(property.channel, action.channelId);
    expect(property.isWritable, isTrue);
  }
  checkPages(http.home, expected);
  final loaded = {
    ...devices.devices.keys,
    ...locator<DashboardService>().pages.keys,
    ...locator<ScenesService>().scenes.keys,
  };
  expect(loaded, containsAll(expected['present']));
}

void runTrace(FakeAsync clock, Json input, String size, String panel) {
  final Json home = input['home'];
  final Json display = home['displays'][panel];
  final Json expected = home['expected'][panel];
  final absent = Set<String>.from(expected['absent']);
  final http = FixtureHttp(home, input['timestamp'], absent);
  final dio = Dio(BaseOptions(baseUrl: 'http://fixture.invalid'))
    ..httpClientAdapter = http
    ..transformer = SyncTransformer();
  final api = ApiClient(dio);
  final socket = ReplaySocket();
  locator.registerSingleton(
    DisplayRepository(apiClient: api, dio: dio)..setDisplay(
      DisplayModel.fromJson({
        ...display,
        'version': '1.0.0',
        'screen_width': 800,
        'screen_height': 480,
        'pixel_ratio': 1.0,
        'unit_size': 1.0,
        'rows': 4,
        'cols': 6,
        'dark_mode': false,
        'brightness': 50,
        'screen_lock_duration': 30,
        'screen_saver': false,
        'audio_output_supported': true,
        'audio_input_supported': false,
        'speaker': true,
        'speaker_volume': 50,
        'microphone': false,
        'microphone_volume': 0,
        'created_at': input['timestamp'],
      }),
    ),
  );
  final devices = DevicesModuleService(apiClient: api, socketService: socket);
  final dashboard = DashboardModuleService(
    apiClient: api,
    socketService: socket,
  );
  final scenesModule = ScenesModuleService(
    apiClient: api,
    socketService: socket,
  );
  final scheduler = PeriodicRefreshService(socketService: socket)
    ..register('devices', devices.refresh)
    ..register('scenes', scenesModule.refresh)
    ..register('dashboard', dashboard.refresh);
  final rings = <String>[];
  final subscription = locator<ChannelInputOccurrencesService>().stream.listen(
    (event) => rings.add(event.id),
  );

  try {
    var initialized = false;
    unawaited(
      Future.wait([
        devices.initialize(),
        scenesModule.initialize(),
        dashboard.initialize(),
      ]).then((_) => initialized = true),
    );
    clock.elapse(const Duration(milliseconds: 100));
    expect(initialized, isTrue);
    for (final phase in ['initialize', 'cold', 'refresh', 'reconnect']) {
      if (phase == 'cold') {
        scheduler.start();
        socket.connection(true);
      }
      if (phase == 'reconnect') {
        socket.connection(false);
        socket.connection(true);
      }
      if (phase != 'initialize') {
        clock.elapse(
          phase == 'refresh'
              ? const Duration(minutes: 5)
              : const Duration(seconds: 10),
        );
      }
      checkPass(http, expected);

      final messages = phase == 'initialize'
          ? <Json>[]
          : rows(input['trace'][phase][panel]);
      for (final message in messages) {
        socket.receive(message);
      }
      clock.elapse(const Duration(milliseconds: 100));
      final extraEvents = messages
          .where((message) => absent.contains(message['payload']['id']))
          .length;
      final eventBytes = messages.fold<int>(
        0,
        (total, message) => total + utf8.encode(jsonEncode(message)).length,
      );
      final deviceCalls = http.requests
          .where((request) => request.startsWith('GET /modules/devices/'))
          .length;
      if (phase != 'initialize') {
        expect(rings, ['ring-$phase']);
        rings.clear();
        expect(extraEvents, absent.length);
        expect(
          locator<DevicesService>().devices.keys,
          unorderedEquals(ids(http.visible)),
        );
        for (final device in http.visible) {
          expect(
            locator<DevicesService>().getDevice(device['id'])?.name,
            '${device['name']} $phase',
          );
        }
        expect(
          locator<ScenesService>().getScene(home['scene']['id'])?.name,
          'Lights off $phase',
        );
        checkPages(home, expected);
      }
      File('$directory/observed.txt').writeAsStringSync(
        'DDS-1 $size $panel $phase devices=$deviceCalls deviceBytes=${http.deviceBytes} '
        'http=${http.requests.length} bytes=${http.bytes} unrelatedRows=${http.unrelated} '
        'events=${messages.length} eventBytes=$eventBytes unrelatedEvents=$extraEvents\n',
        mode: FileMode.append,
      );
      http.reset();
    }
    for (final message in rows(input['trace']['move'][panel])) {
      socket.receive(message);
    }
    clock.elapse(const Duration(milliseconds: 100));
    checkPages(home, input['reassigned'][panel]);
  } finally {
    scheduler.dispose();
    unawaited(subscription.cancel());
    locator<ScenesService>().dispose();
    locator<DashboardService>().dispose();
    devices.dispose();
    scenesModule.dispose();
    dashboard.dispose();
    socket.dispose();
    dio.close();
  }
}

void main() {
  if (_acceptanceDir.isNotEmpty) {
    _acceptanceTests();
    return;
  }
  if (directory.isEmpty) {
    throw StateError('Use apps/backend/test/fixtures/display-scope/run.sh');
  }
  Json load(String size) =>
      jsonDecode(File('$directory/$size.json').readAsStringSync());
  tearDown(() => locator.reset());
  test(
    'detects an omitted outdoor sensor even when all other reads succeed',
    () {
      final input = load('small');
      final Json home = input['home'];
      final target = home['pages'][0]['device'];
      rows(home['devices']).removeWhere((item) => item['id'] == target);
      expect(
        () => fakeAsync((clock) => runTrace(clock, input, 'small', 'hall')),
        throwsA(
          isA<StateError>().having(
            (error) => error.message,
            'message',
            'Missing page dependency: $target',
          ),
        ),
      );
    },
  );
  for (final size in ['small', 'scaled']) {
    for (final panel in ['kitchen', 'hall']) {
      test('DDS-1 $size $panel', () {
        final input = load(size);
        fakeAsync((clock) => runTrace(clock, input, size, panel));
      });
    }
  }
}
