// Run through apps/backend/test/fixtures/display-scope/snapshot.sh. These are
// freshly serialized Fastify responses from the synthetic DDS-1 home.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/displays_module/displays_module_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/room_selection.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/automations/export.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/dashboard/export.dart';
import 'package:fastybird_smart_panel/modules/dashboard/module.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/devices/module.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:fastybird_smart_panel/modules/intents/module.dart';
import 'package:fastybird_smart_panel/modules/scenes/export.dart';
import 'package:fastybird_smart_panel/modules/security/constants.dart';
import 'package:fastybird_smart_panel/modules/security/module.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_status.dart';
import 'package:fastybird_smart_panel/modules/spaces/repositories/spaces.dart';
import 'package:fastybird_smart_panel/modules/weather/module.dart';
import 'package:fastybird_smart_panel/plugins/data-sources-device-channel/views/view.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/models/property.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/module.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

const directory = String.fromEnvironment('FB_DDS_SNAPSHOT_FIXTURE_DIR');

Future<DisplaysModuleDataSnapshot> read(String fixture) async {
  final dio = Dio();
  addTearDown(dio.close);
  final payload =
      jsonDecode(File('$directory/$fixture.json').readAsStringSync())
          as Map<String, dynamic>;
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) {
        expect(options.method, 'GET');
        expect(options.path, '/modules/displays/displays/me/snapshot');
        expect(options.queryParameters, {'protocol': '1'});
        handler.resolve(
          Response<Map<String, dynamic>>(
            requestOptions: options,
            statusCode: 200,
            data: payload,
          ),
        );
      },
    ),
  );
  final response = await DisplaysModuleClient(
    dio,
  ).getDisplaysModuleSnapshot(protocol: '1');
  final data = response.data.data;
  expect(data.protocol, '1');
  expect(data.result, 'complete');
  expect(data.revision, matches(RegExp(r'^[a-f0-9]{64}$')));
  expect(data.validation.summary.totalDevices, data.devices.length);
  return data;
}

void main() {
  scopedStartupTests();
  test('two authenticated selections decode into independent models', () async {
    final kitchen = await read('kitchen');
    final hall = await read('hall');
    expect(kitchen.displayId, isNot(hall.displayId));
    expect(kitchen.revision, isNot(hall.revision));
    expect(kitchen.devices, hasLength(4));
    expect(hall.devices, hasLength(3));
    expect(kitchen.home?.pageId, hall.pages.single.id);
    expect(kitchen.pages, hasLength(2));
    expect(kitchen.automations.single.enabled, isFalse);
    expect(hall.automations, isEmpty);
    expect(kitchen.scenes.single.name, 'Lights off');
    expect(hall.scenes, isEmpty);
    final lamp = kitchen.devices.singleWhere((d) => d.type == 'virtual');
    expect(lamp.mode, 'projection');
    expect(lamp.controls.single.device, lamp.id);
    expect(lamp.channels.first.controls.single.channel, lamp.channels.first.id);
    final property = lamp.channels.first.properties.single;
    expect(property.isLinked, isTrue);
    expect(property.valueOrigin, 'source');
    expect(property.value?.value, isTrue);
    expect(property.value?.lastUpdated, isNotNull);
  });

  test(
    'Master has room summaries and signage only has its board and alerts',
    () async {
      final overview = await read('master');
      expect(overview.master?.openRoomId, isNull);
      expect(overview.master?.onlineDevices, 6);
      expect(
        overview.master?.rooms.map((room) => room.temperature),
        contains(18.5),
      );
      final board = await read('signage');
      expect(board.board?.announcements.single.title, 'Active');
      expect(board.security?.hasCriticalAlert, isTrue);
      expect(board.security?.activeAlerts.single.acknowledged, isFalse);
      expect(board.security?.armedState, isNull);
      expect(board.devices, isEmpty);
      expect(board.pages, isEmpty);
    },
  );

  test('the complete empty selection clears collections', () async {
    final empty = await read('empty');
    expect(empty.devices, isEmpty);
    expect(empty.validation.devices, isEmpty);
    expect(empty.spaceId, isNull);
    expect(empty.setupRoomIds, isNotEmpty);
    expect(empty.pages, isEmpty);
    expect(empty.home?.pageId, isNull);
    expect(empty.doorbellDeviceIds, isNull);
  });

  test('the nested source points at its exact hydrated path', () async {
    final data = await read('nested');
    final card = data.pages.expand((page) => page.cards).single;
    final source = card.tiles.single.dataSource.single;
    final device = data.devices.singleWhere((d) => d.id == source.device);
    final channel = device.channels.singleWhere((c) => c.id == source.channel);
    expect(channel.properties.single.id, source.property);
  });

  test('HA and Third Party decode without integration credentials', () async {
    final data = await read('integrations');
    for (final type in ['devices-home-assistant', 'devices-third-party']) {
      final device = data.devices.singleWhere((d) => d.type == type);
      expect(device.enabled, isTrue);
      expect(device.controls, isEmpty);
      expect(device.channels, isEmpty);
      expect(device.roomId, data.spaceId);
    }
  });
}

const _me = '/modules/displays/displays/me';
const _weather = '/modules/config/config/module/weather-module';

Map<String, dynamic> _fixture(String name) {
  const directory = String.fromEnvironment('FB_DDS_SNAPSHOT_FIXTURE_DIR');
  return jsonDecode(File('$directory/$name.json').readAsStringSync());
}

class _EventSocket extends SocketService {
  final handlers = <String, void Function(String, Map<String, dynamic>)>{};

  @override
  void registerEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) callback,
  ) {
    super.registerEventHandler(event, callback);
    handlers[event] = callback;
  }

  void deliver(String event, Map<String, dynamic> body) =>
      handlers[event]!(event, body);
}

class _Panel {
  _Panel(String name) : envelope = _fixture(name);

  Map<String, dynamic> envelope;
  Map<String, dynamic> get data => envelope['data'];
  final requests = <String>[];
  final selections = <Map<String, dynamic>>[];
  int? rejectNext;
  bool explicit = false;
  final dio = Dio(BaseOptions(headers: {'Authorization': 'Bearer test'}));
  final socket = _EventSocket();
  late final DisplaySnapshotService snapshots;
  late final DeckService deck;
  Map<String, dynamic>? sceneResult;
  final actions = <Map<String, dynamic>>[];

  Future<void> start() async {
    await locator.reset();
    addTearDown(() async {
      snapshots.dispose();
      deck.dispose();
      socket.dispose();
      dio.close();
      await locator.reset();
    });
    final api = ApiClient(dio);
    dio.interceptors.add(SnapshotRequestOptions());
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final path = options.path;
          requests.add('${options.method} $path');
          expect(options.headers['Authorization'], 'Bearer test');
          expect(options.headers.containsKey('X-Display-Stream'), isFalse);
          if (path == SnapshotRequestOptions.path) {
            selections.add(options.queryParameters);
            if (rejectNext case final status?) {
              rejectNext = null;
              handler.reject(
                DioException(
                  requestOptions: options,
                  response: Response(
                    requestOptions: options,
                    statusCode: status,
                  ),
                ),
              );
              return;
            }
          }
          if (options.method == 'POST' && path.endsWith('/trigger')) {
            expect(
              jsonDecode(jsonEncode(options.data)),
              _fixture('trigger-request'),
            );
          }
          if (options.method != 'GET' && actions.isNotEmpty) {
            final action = actions.removeAt(0);
            expect(action['method'], options.method);
            expect(action['path'], path);
            if (options.method == 'PATCH') {
              expect(jsonDecode(jsonEncode(options.data)), {
                'data': path == _me
                    ? {'space_id': action['data']['space_id']}
                    : {'enabled': action['data']['enabled']},
              });
            }
            handler.resolve(
              Response<Map<String, dynamic>>(
                requestOptions: options,
                statusCode: options.method == 'POST' ? 201 : 200,
                data: action,
              ),
            );
            return;
          }
          final body = switch (path) {
            _me => <String, dynamic>{
              'id': data['display_id'],
              'space_id': data['space_id'],
              if (explicit) 'home_mode': 'explicit',
              if (explicit) 'home_page_id': data['home']['page_id'],
              'mac_address': '00:00:00:00:00:01',
              'version': '1',
              'screen_width': 1280,
              'screen_height': 800,
              'pixel_ratio': 2,
              'unit_size': 120,
              'rows': 12,
              'cols': 24,
              'dark_mode': false,
              'brightness': 100,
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
              'created_at': envelope['timestamp'],
            },
            _weather => {'type': 'weather-module', 'enabled': true},
            SnapshotRequestOptions.path => data,
            _ => sceneResult ?? {},
          };
          handler.resolve(
            Response<Map<String, dynamic>>(
              requestOptions: options,
              statusCode: 200,
              headers: Headers.fromMap({
                'X-Display-Snapshot-Protocols': ['2, 1'],
              }),
              data: jsonDecode(
                jsonEncode({...envelope, 'data': body, 'path': path}),
              ),
            ),
          );
        },
      ),
    );
    final display = DisplayRepository(apiClient: api, dio: dio)
      ..setTokenCallbacks(
        onTokenRefreshed: (_) async {},
        getCurrentToken: () => 'test',
      );
    locator.registerSingleton(dio);
    locator.registerSingleton(display);
    locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    locator.registerSingleton(
      ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
    );
    expect(await display.fetchCurrentDisplay(), FetchDisplayResult.success);
    expect(display.supportsSnapshot, isTrue);
    locator.registerSingleton(
      ConfigModuleService(apiClient: api, socketService: socket, dio: dio),
    );
    final security = SecurityModuleService(dio: dio, socketService: socket);
    locator.registerSingleton(security.statusRepository);
    await security.initialize(scoped: true);
    locator.registerSingleton(
      EnergyRepository(service: EnergyService(dio: dio)),
    );
    IntentsModuleService(socketService: socket);
    final devices = DevicesModuleService(apiClient: api, socketService: socket);
    final dashboard = DashboardModuleService(
      apiClient: api,
      socketService: socket,
    );
    final spaces = SpacesHomeControlPluginService(
      apiClient: api,
      socketService: socket,
      dio: dio,
    );
    final scenes = ScenesModuleService(apiClient: api, socketService: socket);
    final automations = AutomationsModuleService(
      apiClient: api,
      socketService: socket,
    );
    final weather = WeatherModuleService(apiClient: api, socketService: socket);
    snapshots = DisplaySnapshotService(
      client: api.displaysModule,
      display: display,
      socket: socket,
      wait: (_) async {},
      onBeginRead: security.statusRepository.beginRead,
    );
    locator.registerSingleton(snapshots);
    deck = DeckModuleService(
      eventBus: EventBus(),
      dashboardService: locator<DashboardService>(),
      devicesService: locator<DevicesService>(),
      scenesService: locator<ScenesService>(),
    ).deckService;
    await devices.initialize(scoped: true);
    await dashboard.initialize(scoped: true);
    await spaces.initialize(scoped: true);
    await scenes.initialize(scoped: true);
    await automations.initialize(scoped: true);
    await weather.initialize(scoped: true);
    expect(await snapshots.refresh(), DisplaySnapshotResult.ready);
    if (display.display!.spaceId != null) deck.initialize(display.display!);
    expect(requests, ['GET $_me', 'GET $_weather', 'GET $_me/snapshot']);
  }
}

Widget _screen(Widget child) => MaterialApp(
  theme: AppTheme.lightTheme,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  locale: const Locale('en'),
  home: child,
);

void scopedStartupTests() {
  for (final name in ['kitchen', 'hall', 'integrations', 'nested', 'master']) {
    test('install DDS-1 $name into the actual repositories and deck', () async {
      final panel = _Panel(name);
      await panel.start();
      final data = panel.snapshots.current!;
      expect(
        locator<DevicesService>().devices.keys,
        orderedEquals(data.devices.map((d) => d.id)),
      );
      expect(
        locator<DashboardService>().pages.keys,
        orderedEquals(data.pages.map((p) => p.id)),
      );
      expect(panel.deck.startItem, isA<SystemViewItem>());
      expect(locator<DeviceValidationRepository>().firstLoadComplete, isTrue);
      expect(
        locator<EnergyRepository>().headerSummaryFor('home', EnergyRange.today),
        isNotNull,
      );
      if (name == 'master') {
        expect(panel.deck.items.first, isA<SystemViewItem>());
        expect(panel.deck.scopedCounts, isNull);
      } else {
        expect(panel.deck.scopedCounts?.lights, 1);
        expect(panel.deck.scopedCounts?.sensors, 0);
      }
      if (name == 'kitchen') {
        final spaces = locator<SpacesService>();
        final room = data.spaceId!;
        await spaces.fetchLightTargetsForSpace(room);
        await spaces.fetchClimateTargetsForSpace(room);
        await spaces.fetchCoversTargetsForSpace(room);
        expect(spaces.getLightTargetsForSpace(room), hasLength(1));
        expect(panel.requests, hasLength(3));
        expect(
          locator<DeviceControlsRepository>().getItems().map((c) => c.id),
          orderedEquals(
            data.devices.expand((d) => d.controls.map((c) => c.id)),
          ),
        );
        expect(
          locator<ChannelControlsRepository>().getItems().map((c) => c.id),
          orderedEquals(
            data.devices
                .expand((d) => d.channels)
                .expand((c) => c.controls.map((row) => row.id)),
          ),
        );
        final projected = locator<ChannelPropertiesRepository>()
            .getItems()
            .whereType<VirtualChannelPropertyModel>()
            .first;
        expect(projected.isLinked, isTrue);
        expect(projected.sourceProperty, isNull);
        expect(projected.copyWith().isLinked, isTrue);
        expect(
          locator<AutomationsService>()
              .automationsForSpace(data.spaceId!)
              .single
              .enabled,
          isFalse,
        );
        expect(
          locator<ScenesService>().triggerableScenes.single.name,
          'Lights off',
        );
        expect(locator<ActionsRepository>().actions, isEmpty);
      }
      if (name == 'hall') {
        expect(locator<AutomationsRepository>().automations, isEmpty);
        expect(locator<ScenesService>().scenes, isEmpty);
      }
      if (name == 'nested') {
        final page = locator<DashboardService>().pages.values.singleWhere(
          (p) => p.cards.isNotEmpty,
        );
        final card = page.cards.single;
        expect(card.tiles.single.parentId, card.id);
        expect(
          card.tiles.single.dataSources.single.parentId,
          card.tiles.single.id,
        );
      }
    });
  }

  for (final name in ['kitchen', 'hall']) {
    test(
      'a shared tile resolves the outdoor reading on $name without adding it to room counts',
      () async {
        final panel = _Panel(name);
        // The backend's nested case is serialized after adding this global
        // page. Give each independent selection exactly that page.
        final page = _fixture('nested')['data']['pages'].first;
        panel.data['pages'].insert(0, page);
        await panel.start();
        final dashboard = locator<DashboardService>();
        final tile = dashboard.pages[page['id']]!.cards.single.tiles.single;
        final source = tile.dataSources.single as DeviceChannelDataSourceView;
        final snapshot = panel.snapshots.current!;
        expect(
          snapshot.domains!.memberDeviceIds,
          isNot(contains(source.device)),
        );
        final device = locator<DevicesService>().getDevice(source.device)!;
        final channel = device.channels.singleWhere(
          (c) => c.id == source.channel,
        );
        expect(channel.properties.any((p) => p.id == source.property), isTrue);
        expect(panel.deck.scopedCounts?.lights, 1);
        expect(panel.deck.scopedCounts?.sensors, 0);
        expect(panel.deck.startItem, isA<SystemViewItem>());
        expect(panel.requests, hasLength(3));
      },
    );
  }

  test(
    'only admitted doorbells ring, while an independent alarm outranks an older read',
    () async {
      final panel = _Panel('kitchen');
      final bell = panel.data['devices'].first['id'];
      panel.data['doorbell_device_ids'] = [bell];
      await panel.start();
      final occurrences = locator<ChannelInputOccurrencesService>();
      void ring(String id) => panel.socket
          .deliver(DevicesModuleConstants.channelInputOccurrenceEvent, {
            'id': 'ring',
            'deviceId': id,
            'channelId': 'button',
            'channelCategory': 'doorbell',
            'event': 'single_press',
            'timestamp': '2026-12-19T20:47:00.500Z',
          });
      ring('another-panel');
      expect(occurrences.takeStartupRing(), isNull);
      ring(bell);
      expect(occurrences.takeStartupRing()?.deviceId, bell);
      panel.snapshots.invalidate();
      ring(bell);
      expect(occurrences.takeStartupRing(), isNull);
      final security = locator<SecurityStatusRepository>();
      final loading = panel.snapshots.refresh();
      panel.socket.deliver(SecurityModuleConstants.securityStatusEvent, {
        'has_critical_alert': true,
        'active_alerts': [
          {
            'type': 'smoke',
            'severity': 'critical',
            'timestamp': '2026-12-19T20:47:00Z',
          },
        ],
      });
      expect(security.status.hasCriticalAlert, isTrue);
      expect(await loading, DisplaySnapshotResult.ready);
      expect(security.status.hasCriticalAlert, isTrue);
      panel.socket.deliver(SecurityModuleConstants.securityStatusEvent, {
        'has_critical_alert': false,
        'active_alerts': [],
      });
      expect(security.status.hasCriticalAlert, isFalse);
    },
  );

  for (final mode in ['fallback', 'explicit']) {
    test(
      'an explicit preference opens only an explicitly resolved home page ($mode)',
      () async {
        final panel = _Panel('kitchen')..explicit = true;
        panel.data['home']['resolution_mode'] = mode;
        await panel.start();
        if (mode == 'explicit') {
          expect(panel.deck.startItem?.id, panel.data['home']['page_id']);
        } else {
          expect(panel.deck.startItem, isA<SystemViewItem>());
        }
      },
    );
  }

  for (final type in ['zone', 'entry']) {
    test('an assigned $type uses shared pages and no room views', () async {
      final panel = _Panel(type);
      await panel.start();
      expect(
        panel.deck.items.whereType<SystemViewItem>().map((v) => v.viewType),
        [if (type == 'entry') SystemViewType.entry],
      );
      expect(panel.deck.items.whereType<DomainViewItem>(), isEmpty);
      final current = panel.snapshots.current!;
      expect(
        locator<EnergyRepository>().headerSummaryFor('home', EnergyRange.today),
        isNotNull,
      );
      final devices = locator<DevicesService>().devices.values;
      if (type == 'entry') {
        expect(devices.map((d) => d.name), contains('Study lock'));
        expect(locator<ScenesService>().triggerableScenes.single.name, 'Away');
        expect(current.domains, isNull);
      } else {
        expect(current.domains!.memberDeviceIds, hasLength(3));
        expect(devices, hasLength(5));
        expect(locator<ScenesService>().scenes, isEmpty);
      }
      expect(panel.deck.startItem, panel.deck.items.first);
    });
  }

  test(
    'Master selects one room and fully replaces it with the overview on close and 422',
    () async {
      final panel = _Panel('master');
      await panel.start();
      final overview = panel.data;
      final kitchen = _fixture('master-kitchen')['data'];
      final id = kitchen['master']['open_room_id'];
      expect(
        panel.snapshots.current!.master!.rooms.any(
          (room) => room.temperature == 18.5,
        ),
        isTrue,
      );
      panel.envelope['data'] = kitchen;
      expect(
        await panel.snapshots.selectMasterRoom(id),
        DisplaySnapshotResult.ready,
      );
      expect(panel.snapshots.current!.master!.openRoomId, id);
      expect(panel.deck.scopedCounts?.lights, 1);
      expect(panel.selections.last, {'protocol': '1', 'master_room_id': id});
      await panel.snapshots.releaseMasterRoom('another-room');
      expect(panel.snapshots.current!.master!.openRoomId, id);
      panel.envelope['data'] = overview;
      await panel.snapshots.releaseMasterRoom(id);
      expect(panel.snapshots.current!.master!.openRoomId, isNull);
      expect(panel.selections.last, {'protocol': '1'});
      expect(panel.deck.scopedCounts, isNull);
      expect(
        locator<DevicesRepository>().getItems(),
        hasLength(overview['devices'].length),
      );
      panel.rejectNext = 422;
      expect(
        await panel.snapshots.selectMasterRoom(id),
        DisplaySnapshotResult.ready,
      );
      expect(panel.snapshots.current!.master!.openRoomId, isNull);
      expect(panel.selections.last, {'protocol': '1'});
      expect(panel.requests.skip(3), List.filled(4, 'GET $_me/snapshot'));
    },
  );

  test(
    'a detail request cannot install an overview as a successful detail',
    () async {
      final panel = _Panel('master');
      await panel.start();
      final overview = panel.snapshots.current!;
      expect(
        await panel.snapshots.selectMasterRoom(
          overview.master!.rooms.first.spaceId,
        ),
        DisplaySnapshotResult.unavailable,
      );
      expect(panel.snapshots.current, same(overview));
      expect(await panel.snapshots.refresh(), DisplaySnapshotResult.ready);
      expect(panel.selections.last, {'protocol': '1'});
    },
  );

  test(
    'a broken child leaves all old maps intact, then complete empty clears them together',
    () async {
      final panel = _Panel('nested');
      await panel.start();
      final devices = locator<DevicesRepository>();
      final pages = locator<DashboardService>();
      var old = devices.getItems().first;
      final oldPage = pages.pages.values.first;
      final controls = locator<DeviceControlStateService>();
      controls.setPending(old.id, null, null, true);
      await panel.snapshots.refresh();
      expect(controls.isLocked(old.id, null, null), isTrue);
      final raw = panel.data;
      final properties = locator<ChannelPropertiesRepository>();
      final property = raw['devices'][0]['channels'][0]['properties'][0]['id'];
      final desired = properties.getItem(property)?.value?.value != true;
      final write = properties.setValue(property, desired);
      expect(await panel.snapshots.refresh(), DisplaySnapshotResult.ready);
      expect(properties.getItem(property)?.value?.value, desired);
      old = devices.getItems().first;
      raw['devices'][0]['controls'][0]['device'] = 'broken';
      expect(
        await panel.snapshots.refresh(),
        DisplaySnapshotResult.unavailable,
      );
      expect(devices.getItems().first, same(old));
      expect(pages.pages.values.first.id, oldPage.id);
      final blank = _fixture('empty')['data'];
      panel.envelope['data'] = <String, dynamic>{
        ...blank,
        'space_id': raw['space_id'],
        'setup_room_ids': null,
        'spaces': raw['spaces'],
        'views': ['room', 'security', 'energy'],
        'domains': {
          ...raw['domains'],
          'member_device_ids': [],
          'targets': [],
          'views': [],
        },
      };
      var published = false;
      devices.addListener(() {
        published = true;
        expect(controls.isLocked(old.id, null, null), isFalse);
        expect(pages.pages, isEmpty);
        expect(locator<CardsRepository>().getItems(), isEmpty);
        expect(locator<TilesRepository>().getItems(), isEmpty);
        expect(locator<DataSourcesRepository>().getItems(), isEmpty);
        expect(locator<ChannelsRepository>().getItems(), isEmpty);
        expect(locator<ChannelPropertiesRepository>().getItems(), isEmpty);
        expect(locator<DeviceControlsRepository>().getItems(), isEmpty);
        expect(locator<ChannelControlsRepository>().getItems(), isEmpty);
        expect(locator<ScenesService>().scenes, isEmpty);
      });
      panel.snapshots.invalidate();
      expect(await panel.snapshots.refresh(), DisplaySnapshotResult.ready);
      expect(published, isTrue);
      expect(await write, isFalse);
      expect(panel.requests.skip(3), everyElement('GET $_me/snapshot'));
      expect(panel.deck.scopedCounts?.presentDomains, isEmpty);
      expect(panel.deck.startItem, isA<SystemViewItem>());
    },
  );

  test(
    'unassigned keeps shared inputs and explicit pages without room controls',
    () async {
      final panel = _Panel('setup');
      await panel.start();
      expect(locator<SpacesRepository>().rooms, hasLength(4));
      expect(
        locator<DevicesService>().devices.values.map((d) => d.name),
        unorderedEquals([
          'Outdoor temperature',
          'Porch temperature',
          'Doorbell',
        ]),
      );
      expect(locator<DashboardService>().pages, hasLength(2));
      expect(locator<ScenesService>().scenes, isEmpty);
      expect(
        locator<EnergyRepository>().headerSummaryFor('home', EnergyRange.today),
        isNull,
      );
      expect(panel.deck.isInitialized, isFalse);
    },
  );

  test('an unavailable hidden page leaves its valid siblings usable', () async {
    final panel = _Panel('broken');
    await panel.start();
    expect(panel.snapshots.current!.unavailable.single.kind, 'page');
    expect(locator<DashboardService>().pages, hasLength(2));
    expect(panel.deck.startItem, isA<SystemViewItem>());
    expect(
      panel.deck.items.map((item) => item.id),
      contains(panel.data['home']['page_id']),
    );
    expect(locator<DevicesService>().devices, hasLength(4));
  });

  test(
    'display toggles and a partial scene use backend answers without expanding actions',
    () async {
      final panel = _Panel('kitchen');
      await panel.start();
      panel.actions.addAll(['enabled', 'disabled', 'partial'].map(_fixture));
      final service = locator<AutomationsService>();
      final id = panel.snapshots.current!.automations.single.id;
      for (final enabled in [true, false]) {
        final result = service.setEnabled(id, enabled);
        expect(service.getAutomation(id)!.pending, isTrue);
        expect(await result, AutomationToggleResult.success);
        expect(service.getAutomation(id)!.pending, isFalse);
        expect(service.getAutomation(id)!.enabled, enabled);
      }
      final sceneId = panel.snapshots.current!.scenes.single.id;
      final outcome = await locator<ScenesRepository>().triggerScene(sceneId);
      expect(outcome.success, isFalse);
      expect(outcome.successCount, 1);
      expect(outcome.failureCount, 1);
      expect(locator<ActionsRepository>().actions, isEmpty);
      expect(panel.actions, isEmpty);
      expect(panel.requests.skip(3), [
        ...List.filled(2, 'PATCH /modules/automations/automations/$id/enabled'),
        'POST /modules/scenes/scenes/$sceneId/trigger',
      ]);
    },
  );

  test(
    'scene metadata handles partial, confirmed and unconfirmed results without action reads',
    () async {
      final panel = _Panel('kitchen');
      panel.data['scenes'].single['requires_action_results'] = true;
      await panel.start();
      final repository = locator<ScenesRepository>();
      final id = repository.scenes.single.id;
      for (final status in ['partial', 'confirmed', null]) {
        panel.sceneResult = {
          'successful_actions': 1,
          'failed_actions': status == 'partial' ? 1 : 0,
          if (status != null)
            'action_results': [
              {
                'composite': {
                  'status': status,
                  'children': [
                    {'status': 'confirmed'},
                    if (status == 'partial') {'status': 'unavailable'},
                  ],
                },
              },
            ],
        };
        final outcome = await repository.triggerScene(id);
        expect(outcome.success, status == 'confirmed');
        expect(outcome.unconfirmed, status == null);
        if (status == 'partial') {
          expect(outcome.composites.single.hasUncertainChildren, isTrue);
          expect(outcome.failureCount, 1);
        }
      }
      for (final complete in [true, false]) {
        panel.sceneResult = {
          'successful_actions': 1,
          'failed_actions': 0,
          'action_results': [
            if (complete) {'action_id': 'ordinary', 'success': true},
          ],
        };
        final outcome = await repository.triggerScene(id);
        expect(outcome.success, complete);
        expect(outcome.unconfirmed, !complete);
      }
      expect(
        panel.requests.skip(3),
        List.filled(5, 'POST /modules/scenes/scenes/$id/trigger'),
      );
    },
  );

  test(
    'a room move evicts the old light, controls, scene and routine while retaining the private page',
    () async {
      final panel = _Panel('kitchen');
      await panel.start();
      final before = panel.snapshots.current!;
      final lamp = before.devices.singleWhere((d) => d.type == 'virtual');
      panel.actions.add(_fixture('assignment'));
      panel.envelope = _fixture('reassigned');
      expect(
        await locator<DisplayRepository>().setDisplaySpace(
          panel.data['space_id'],
        ),
        isTrue,
      );
      expect(await panel.snapshots.refresh(), DisplaySnapshotResult.ready);
      expect(panel.snapshots.current!.displayId, before.displayId);
      expect(panel.deck.display?.spaceId, panel.data['space_id']);
      expect(locator<DevicesService>().getDevice(lamp.id), isNull);
      expect(
        locator<DevicesService>().devices.values.map((d) => d.name),
        contains('Hall lamp'),
      );
      expect(
        locator<DeviceControlsRepository>().getItems().any(
          (c) => c.device == lamp.id,
        ),
        isFalse,
      );
      expect(
        locator<ChannelControlsRepository>().getItems().any(
          (c) => lamp.channels.any((channel) => c.channel == channel.id),
        ),
        isFalse,
      );
      expect(locator<ScenesService>().scenes, isEmpty);
      expect(locator<AutomationsRepository>().automations, isEmpty);
      expect(
        locator<DashboardService>().pages.keys,
        orderedEquals(before.pages.map((p) => p.id)),
      );
      expect(panel.requests.skip(3), ['PATCH $_me', 'GET $_me/snapshot']);
      expect(panel.selections.last, {'protocol': '1'});
    },
  );

  test(
    'saving a setup choice switches membership through one authenticated snapshot',
    () async {
      final panel = _Panel('empty');
      await panel.start();
      final display = locator<DisplayRepository>();
      final room = _fixture('kitchen')['data'];
      panel.envelope['data'] = room;
      expect(await display.setDisplaySpace(room['space_id']), isTrue);
      expect(await panel.snapshots.refresh(), DisplaySnapshotResult.ready);
      expect(panel.snapshots.current!.spaceId, room['space_id']);
      expect(panel.snapshots.assignmentChanged, isFalse);
      expect(panel.requests.skip(3), ['PATCH $_me', 'GET $_me/snapshot']);
      expect(panel.selections.last, {'protocol': '1'});
    },
  );

  testWidgets('scoped setup lists the rooms without a catalog read', (
    tester,
  ) async {
    final panel = _Panel('empty');
    await tester.runAsync(panel.start);
    expect(locator<SpacesRepository>().rooms, hasLength(4));
    await tester.pumpWidget(
      _screen(RoomSelectionScreen(onRoomSelected: (_) {})),
    );
    await tester.pump();
    expect(find.text('kitchen'), findsOneWidget);
    expect(panel.requests, hasLength(3));
  });

  testWidgets(
    'a configured board without active notices shows an empty state',
    (tester) async {
      final panel = _Panel('signage');
      panel.data['board']['announcements'].single['active_until'] =
          '2000-01-01T00:00:00Z';
      await tester.runAsync(panel.start);
      await tester.pumpWidget(
        _screen(
          SignageInfoPanelOverviewPage(
            viewItem: panel.deck.items.single as SystemViewItem,
          ),
        ),
      );
      await tester.pump();
      expect(find.text('Active'), findsNothing);
      expect(find.text('No active announcements'), findsOneWidget);
      expect(find.text('Announcements are not set up'), findsNothing);
    },
  );

  testWidgets('scoped signage presents the active announcement alone', (
    tester,
  ) async {
    final panel = _Panel('signage');
    await tester.runAsync(panel.start);
    expect(panel.deck.items, hasLength(1));
    expect(panel.deck.isSignage, isTrue);
    expect(locator<SecurityStatusRepository>().status.hasCriticalAlert, isTrue);
    await tester.pumpWidget(
      _screen(
        SignageInfoPanelOverviewPage(
          viewItem: panel.deck.items.single as SystemViewItem,
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Active'), findsOneWidget);
    expect(find.byType(InkWell), findsNothing);
    expect(panel.requests, hasLength(3));
  });
}
