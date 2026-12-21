import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/scenes_module_data_scene_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/modules/config/models/model.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/data_source.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/tile.dart';
import 'package:fastybird_smart_panel/modules/dashboard/models/cards/card.dart';
import 'package:fastybird_smart_panel/modules/dashboard/service.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/cards/view.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/data_sources/view.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/pages/view.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/tiles/view.dart';
import 'package:fastybird_smart_panel/modules/deck/services/intents_service.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/generic.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/generic.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/views/scenes/view.dart';
import 'package:fastybird_smart_panel/modules/weather/models/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/models/forecast_day.dart';
import 'package:fastybird_smart_panel/modules/weather/models/weather.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:fastybird_smart_panel/modules/weather/views/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/views/forecast_day.dart';
import 'package:fastybird_smart_panel/plugins/data-sources-device-channel/mapper.dart';
import 'package:fastybird_smart_panel/plugins/data-sources-weather/mapper.dart';
import 'package:fastybird_smart_panel/plugins/pages-cards/models/model.dart';
import 'package:fastybird_smart_panel/plugins/pages-cards/views/view.dart';
import 'package:fastybird_smart_panel/plugins/pages-tiles/models/model.dart';
import 'package:fastybird_smart_panel/plugins/pages-tiles/views/view.dart';
import 'package:fastybird_smart_panel/plugins/scenes-local/models/local_action.dart';
import 'package:fastybird_smart_panel/plugins/scenes-local/views/local_action.dart';
import 'package:fastybird_smart_panel/plugins/tiles-device-preview/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-scene/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-time/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/mapper.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../modules/devices/presentation/device_details/device_state_fixtures.dart';
import '../spaces_synthetic_master/master_fixtures.dart'
    show FakeDisplayRepository, FakeIntents, FakeSystemConfig;

/// A valid id for [name], different for every name.
String idOf(String name) {
  var hash = 0;
  for (final unit in name.codeUnits) {
    hash = (hash * 131 + unit) & 0xffffffffffff;
  }

  return '00000000-0000-4000-8000-${hash.toRadixString(16).padLeft(12, '0')}';
}

const pageId = '00000000-0000-4000-8000-0000000000aa';

/// A device that is on, off, or (with a null [on]) has no on/off at all.
class SwitchDevice extends GenericDeviceView {
  SwitchDevice(
    String name, {
    required super.category,
    this.on,
    super.isOnline = true,
    super.channels = const [],
  }) : super(id: idOf(name), type: 'test', name: name);

  final bool? on;

  @override
  bool? get isOn => on;
}

class FakeDevices extends ChangeNotifier implements DevicesService {
  final byId = <String, DeviceView>{};
  bool loaded = true;
  final toggled = <String>[];

  /// Devices that report "on" without a switch.
  final switchless = <String>{};
  Future<bool> Function() answer = () async => true;

  void put(DeviceView device) {
    byId[device.id] = device;
    notifyListeners();
  }

  void changed() => notifyListeners();

  @override
  bool get devicesLoaded => loaded;
  @override
  DeviceView? getDevice(String id) => byId[id];
  @override
  ChannelPropertyView? getChannelProperty(String id) => [
    for (final device in byId.values)
      for (final channel in device.channels)
        for (final property in channel.properties)
          if (property.id == id) property,
  ].firstOrNull;
  @override
  bool deviceSupportsPowerOn(String id) =>
      byId.containsKey(id) && !switchless.contains(id);
  @override
  Future<bool> toggleDeviceOnState(String id) {
    toggled.add(id);

    return answer();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeWeather extends ChangeNotifier implements WeatherService {
  CurrentDayView? current;
  List<ForecastDayView> days = [];
  bool configured = true;

  void changed() => notifyListeners();

  @override
  bool get isConfigured => configured;
  @override
  CurrentDayView? getCurrentDayByLocation(String? locationId) => current;
  @override
  List<ForecastDayView> getForecastByLocation(String? locationId) => days;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeScenes extends ChangeNotifier implements ScenesService {
  final byId = <String, SceneView>{};

  void put(SceneView scene) {
    byId[scene.id] = scene;
    notifyListeners();
  }

  @override
  SceneView? getScene(String id) => byId[id];
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeDashboard extends ChangeNotifier implements DashboardService {
  DashboardPageView? page;

  void changed() => notifyListeners();

  @override
  DashboardPageView? getPage(String id) => page;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Config implements ConfigModuleService {
  _Config(this.system);

  final FakeSystemConfig system;

  @override
  ModuleConfigRepository<T> getModuleRepository<T extends Model>(String name) =>
      system as ModuleConfigRepository<T>;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final _config = WeatherConfigModel();

CurrentDayView weatherNow({double temperature = 6.4, int code = 801}) =>
    CurrentDayView(
      weatherModel: CurrentDayModel.fromJson({
        'temperature': temperature,
        'temperature_min': 1.2,
        'temperature_max': 8.1,
        'feels_like': 4.0,
        'pressure': 1013,
        'humidity': 46,
        'weather': {
          'code': code,
          'main': 'Clouds',
          'description': 'few clouds',
          'icon': '02d',
        },
        'wind': {'speed': 3.5, 'deg': 120, 'gust': null},
        'clouds': 20,
        'sunrise': '2000-01-01T06:00:00Z',
        'sunset': '2100-01-01T18:00:00Z',
        'day_time': '2026-11-21T12:00:00Z',
      }),
      configModel: _config,
    );

ForecastDayView weatherDay(
  int offset, {
  double? day,
  double? night,
  double? morning,
  double? evening,
  int code = 801,
}) => ForecastDayView(
  weatherModel: ForecastDayModel.fromJson({
    'temperature': {
      'day': day,
      'night': night,
      'morn': morning,
      'eve': evening,
    },
    'feels_like': {'day': day},
    'pressure': 1013,
    'humidity': 60,
    'weather': {
      'code': code,
      'main': 'Clouds',
      'description': 'few clouds',
      'icon': '02d',
    },
    'wind': {'speed': 3.5, 'deg': 120, 'gust': null},
    'clouds': 20,
    'day_time': DateTime(2026, 11, 22 + offset, 12).toIso8601String(),
  }),
  configModel: _config,
);

/// The services behind a dashboard page, registered in the locator and
/// provided above the page as the app does.
class DashboardHome {
  DashboardHome() {
    registerTilesTimePlugin();
    registerTilesWeatherPlugin();
    registerTilesDevicePreviewPlugin();
    registerTilesScenePlugin();
    registerDataSourcesDeviceChannelPlugin();
    registerDataSourcesWeatherPlugin();
  }

  final devices = FakeDevices();
  final weather = FakeWeather();
  final scenes = FakeScenes();
  final intents = FakeIntents();
  final dashboard = FakeDashboard();
  final display = FakeDisplayRepository();
  final system = FakeSystemConfig();

  void register() {
    locator
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      )
      ..registerSingleton<EventBus>(EventBus())
      ..registerSingleton<ConfigModuleService>(_Config(system))
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<WeatherService>(weather)
      ..registerSingleton<ScenesService>(scenes)
      ..registerSingleton<IntentsService>(intents)
      ..registerSingleton<DashboardService>(dashboard)
      ..registerSingleton<DisplayRepository>(display);
  }

  /// A scene that turns one switch on. It is [active] while that switch is on.
  SceneView scene(
    String name, {
    bool active = false,
    bool enabled = true,
    bool triggerable = true,
    String? icon,
  }) {
    switchFor(name, on: active);
    final view = SceneView(
      model: SceneModel(
        id: idOf(name),
        category: ScenesModuleDataSceneCategory.generic,
        name: name,
        icon: icon,
        order: 0,
        enabled: enabled,
        triggerable: triggerable,
        editable: true,
      ),
      actions: [switchOn(name)],
    );
    scenes.put(view);

    return view;
  }

  /// The switch the scene [name] turns on.
  void switchFor(String name, {required bool on}) => devices.put(
    SwitchDevice(
      '$name switch',
      category: DevicesModuleDeviceCategory.switcher,
      channels: [reading('$name on', Ch.switcher, Prop.valueOn, on)],
    ),
  );

  LocalActionView switchOn(String name, {Object? value = true}) =>
      LocalActionView(
        model: LocalActionModel(
          id: idOf('$name action'),
          scene: idOf(name),
          order: 0,
          enabled: true,
          deviceId: idOf('$name switch'),
          channelId: idOf('$name on channel'),
          propertyId: idOf('$name on property'),
          value: value,
        ),
      );

  Widget provide(Widget child) => MultiProvider(
    providers: [
      ChangeNotifierProvider<DevicesService>.value(value: devices),
      ChangeNotifierProvider<WeatherService>.value(value: weather),
      ChangeNotifierProvider<ScenesService>.value(value: scenes),
      ChangeNotifierProvider<DashboardService>.value(value: dashboard),
    ],
    child: child,
  );

  /// The home on the design canvas.
  void fill() {
    devices
      ..put(
        SwitchDevice(
          'Floor lamp',
          category: DevicesModuleDeviceCategory.lighting,
          on: true,
          channels: [reading('lamp level', Ch.light, Prop.brightness, 60, '%')],
        ),
      )
      ..put(
        SwitchDevice(
          'Fan',
          category: DevicesModuleDeviceCategory.fan,
          on: false,
        ),
      )
      ..put(
        SwitchDevice(
          'TV',
          category: DevicesModuleDeviceCategory.television,
          on: true,
        ),
      )
      ..put(
        SwitchDevice(
          'Desk lamp',
          category: DevicesModuleDeviceCategory.lighting,
          on: true,
          isOnline: false,
        ),
      )
      ..put(
        SwitchDevice(
          'Room sensor',
          category: DevicesModuleDeviceCategory.sensor,
          channels: [
            reading(
              'temperature',
              Ch.temperature,
              Prop.temperature,
              21.4,
              '°C',
            ),
            reading('humidity', Ch.humidity, Prop.humidity, 46, '%'),
          ],
        ),
      );
    weather
      ..current = weatherNow()
      ..days = [
        weatherDay(0, day: 8.2, night: 1.1),
        weatherDay(1, day: 6.0, night: 3.4, code: 500),
        weatherDay(2, day: 5.1, night: 0.2, code: 803),
        weatherDay(3, day: 7.3, night: -1.4, code: 800),
        weatherDay(4, day: 9.3, night: 2.4),
      ];
  }
}

/// A channel with one property, both with valid ids.
ChannelView reading(
  String name,
  Ch category,
  Prop property,
  Object? value, [
  String? unit,
]) => GenericChannelView(
  id: idOf('$name channel'),
  type: 'test',
  category: category,
  device: deviceId,
  properties: [
    ChannelPropertyView(
      id: idOf('$name property'),
      type: 'test',
      channel: idOf('$name channel'),
      category: property,
      permission: const [DevicesModulePermissionType.ro],
      dataType: value is bool
          ? DevicesModuleDataType.valueBool
          : DevicesModuleDataType.float,
      unit: unit,
      valueState: value == null
          ? null
          : PropertyValueState(value: ValueType.fromJson(value)),
    ),
  ],
);

var _ids = 0;

/// A tile as the backend sends it, read by the registered mappers.
TileView tile(
  String type, {
  int row = 1,
  int col = 1,
  int rows = 1,
  int cols = 1,
  List<DataSourceView> sources = const [],
  Map<String, dynamic> more = const {},
}) => buildTileView(
  buildTileModel(type, {
    'id': idOf('tile${_ids++}'),
    'type': type,
    'parent': {'type': 'page', 'id': pageId},
    'row': row,
    'col': col,
    'row_span': rows,
    'col_span': cols,
    'data_source': <dynamic>[],
    ...more,
  }),
  dataSources: sources,
);

TileView deviceTile(
  String device, {
  int row = 1,
  int col = 1,
  int rows = 1,
  int cols = 1,
  List<DataSourceView> sources = const [],
}) => tile(
  tilesDevicePreviewType,
  row: row,
  col: col,
  rows: rows,
  cols: cols,
  sources: sources,
  more: {'device': idOf(device)},
);

DataSourceView _source(String type, Map<String, dynamic> more) =>
    buildDataSourceView(
      buildDataSourceModel(type, {
        'id': idOf('source${_ids++}'),
        'type': type,
        'parent': {'type': 'tile', 'id': pageId},
        ...more,
      }),
    );

/// The [reading] called [name] of [device].
DataSourceView deviceValue(String device, String name, {String? icon}) =>
    _source(dataSourcesDeviceChannelType, {
      'device': idOf(device),
      'channel': idOf('$name channel'),
      'property': idOf('$name property'),
      'icon': icon,
    });

DataSourceView weatherValue(String field, {String? unit, String? icon}) =>
    _source(dataSourcesWeatherCurrentType, {
      'field': field,
      'unit': unit,
      'icon': icon,
    });

DataSourceView forecastValue(String field, {int offset = 0}) => _source(
  dataSourcesWeatherForecastDayType,
  {'field': field, 'day_offset': offset},
);

TilesPageView tilesPage(
  List<TileView> tiles, {
  int? rows,
  int? cols,
  double? tileSize,
  bool topBar = true,
  String title = 'Dashboard',
  List<DataSourceView> sources = const [],
}) => TilesPageView(
  model: TilesPageModel(
    id: pageId,
    title: title,
    icon: null,
    showTopBar: topBar,
    rows: rows,
    cols: cols,
    tileSize: tileSize,
  ),
  tiles: tiles,
  dataSources: sources,
);

CardView card(
  String title,
  List<TileView> tiles, {
  int? rows,
  int? cols,
  List<DataSourceView> sources = const [],
}) => CardView(
  model: CardModel(
    id: idOf('card${_ids++}'),
    title: title,
    order: 0,
    page: pageId,
    rows: rows,
    cols: cols,
  ),
  tiles: tiles,
  dataSources: sources,
);

CardsPageView cardsPage(
  List<CardView> cards, {
  List<DataSourceView> sources = const [],
}) => CardsPageView(
  model: CardsPageModel(
    id: pageId,
    title: 'Evening board',
    icon: null,
    showTopBar: true,
  ),
  cards: cards,
  dataSources: sources,
);
