import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/scenes_module_data_scene_category.dart';
import 'package:fastybird_smart_panel/api/models/spaces_home_control_plugin_create_home_control_space_category.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_space_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/models/model.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/deck/models/intent_result.dart';
import 'package:fastybird_smart_panel/modules/deck/services/deck_service.dart';
import 'package:fastybird_smart_panel/modules/deck/services/intents_service.dart';
import 'package:fastybird_smart_panel/modules/deck/types/intent_type.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/generic.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/views/scenes/view.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/spaces/export.dart' hide Model;
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:flutter/material.dart';

import '../../modules/devices/presentation/device_details/device_state_fixtures.dart';

typedef SpaceKind = SpacesHomeControlPluginCreateHomeControlSpaceCategory;

class FakeSpacesRepository extends ChangeNotifier implements SpacesRepository {
  bool loading = false;
  List<SpaceModel> loaded = [];
  int fetches = 0;

  @override
  bool get isLoading => loading;
  @override
  List<SpaceModel> get spaces => loaded;
  @override
  Future<bool> fetchAll() async {
    fetches++;
    loading = true;
    notifyListeners();

    return true;
  }

  void changed() => notifyListeners();
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeSpacesService extends ChangeNotifier implements SpacesService {
  /// The Master space itself is always one of the spaces.
  List<SpaceView> all = [];
  Map<String, ClimateStateModel> climate = {};

  @override
  List<SpaceView> get spacesList => all;
  @override
  List<SpaceView> get rooms => [
    for (final space in all)
      if (space.isRoom) space,
  ];
  @override
  SpaceView? getSpace(String id) =>
      all.where((space) => space.id == id).firstOrNull;
  @override
  ClimateStateModel? getClimateState(String spaceId) => climate[spaceId];
  @override
  LightingStateModel? getLightingState(String spaceId) =>
      LightingStateModel.fromJson({
        'has_lights': true,
        'total_lights': 4,
        'lights_on': 2,
        'average_brightness': 60.0,
      }, spaceId: spaceId);
  @override
  CoversStateModel? getCoversState(String spaceId) => null;
  @override
  SensorStateModel? getSensorState(String spaceId) => null;
  @override
  Future<LightingStateModel?> fetchLightingState(String spaceId) async => null;
  @override
  Future<ClimateStateModel?> fetchClimateState(String spaceId) async => null;
  @override
  Future<CoversStateModel?> fetchCoversState(String spaceId) async => null;
  @override
  Future<SensorStateModel?> fetchSensorState(String spaceId) async => null;
  @override
  List<LightTargetView> getLightTargetsForSpace(String spaceId) => [];
  @override
  Future<void> fetchLightTargetsForSpace(String spaceId) async {}

  void changed() => notifyListeners();
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeDevicesService extends ChangeNotifier implements DevicesService {
  /// Room id ([idOf]) to its devices.
  Map<String, List<DeviceView>> byRoom = {};

  @override
  List<DeviceView> get devicesList => [
    for (final devices in byRoom.values) ...devices,
  ];
  @override
  List<DeviceView> getDevicesForRoom(String roomId) => byRoom[roomId] ?? [];

  void changed() => notifyListeners();
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeScenesService extends ChangeNotifier implements ScenesService {
  List<SceneView> runnable = [];

  @override
  List<SceneView> get triggerableScenes => runnable;
  @override
  List<SceneView> getScenesForSpace(String spaceId) => runnable;

  void changed() => notifyListeners();
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeIntents extends ChangeNotifier implements IntentsService {
  final ran = <String>[];
  final contexts = <String?>[];

  /// What a scene answers.
  Future<IntentResult> Function() answer = () async =>
      IntentResult.success(IntentType.activateScene);

  @override
  Future<IntentResult> activateScene(
    String sceneId, {
    required AppLocalizations localizations,
  }) {
    ran.add(sceneId);

    return answer();
  }

  @override
  IntentResult setRoomContextIntent(String? roomId) {
    contexts.add(roomId);

    return IntentResult.success(IntentType.setRoomContext);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeEnergyRepository extends ChangeNotifier implements EnergyRepository {
  bool supported = true;
  @override
  bool get isSupported => supported;
  @override
  bool get supportChecked => true;
  @override
  EnergySummary? headerSummaryFor(String spaceId, EnergyRange range) =>
      spaceId == 'home'
      ? const EnergySummary(consumption: 12.4, production: 6.3, range: 'today')
      : const EnergySummary(consumption: 1.5, range: 'today');
  @override
  Future<void> refreshHeaderSummary(String spaceId, EnergyRange range) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeDisplayRepository extends ChangeNotifier
    implements DisplayRepository {
  TemperatureUnit? unit;

  void changed() => notifyListeners();

  @override
  DisplayModel? get display => DisplayModel(
    id: '00000000-0000-4000-8000-000000000001',
    macAddress: '00:11:22:33:44:55',
    version: '1.0.0',
    screenWidth: 800,
    screenHeight: 480,
    pixelRatio: 2,
    unitSize: 10,
    rows: 4,
    cols: 6,
    darkMode: false,
    brightness: 80,
    screenLockDuration: 60,
    screenSaver: true,
    audioOutputSupported: false,
    audioInputSupported: false,
    speaker: false,
    speakerVolume: 0,
    microphone: false,
    microphoneVolume: 0,
    createdAt: DateTime(2026),
  );
  @override
  String? get weatherLocationId => null;
  @override
  NumberFormatSetting? get numberFormat => null;
  @override
  TemperatureUnit? get temperatureUnit => unit;
  @override
  WindSpeedUnit? get windSpeedUnit => null;
  @override
  PressureUnit? get pressureUnit => null;
  @override
  PrecipitationUnit? get precipitationUnit => null;
  @override
  DistanceUnit? get distanceUnit => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Deck extends ChangeNotifier implements DeckService {
  @override
  bool get isLoadingDevices => false;
  @override
  List<DevicesModuleDeviceCategory> get deviceCategories => const [
    DevicesModuleDeviceCategory.lighting,
    DevicesModuleDeviceCategory.thermostat,
  ];
  @override
  int get energyDeviceCount => 0;
  @override
  int get sensorReadingsCount => 0;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeSystemConfig extends ChangeNotifier
    implements ModuleConfigRepository<SystemConfigModel> {
  TemperatureUnit unit = TemperatureUnit.celsius;
  TimeFormat format = TimeFormat.twentyFourHour;

  @override
  SystemConfigModel? get data => SystemConfigModel(
    language: Language.english,
    timezone: 'Europe/Prague',
    timeFormat: format,
    numberFormat: NumberFormatSetting.commaDot,
    temperatureUnit: unit,
    windSpeedUnit: WindSpeedUnit.metersPerSecond,
    pressureUnit: PressureUnit.hectopascal,
    precipitationUnit: PrecipitationUnit.millimeters,
    distanceUnit: DistanceUnit.kilometers,
    houseMode: HouseMode.home,
  );

  void changed() => notifyListeners();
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

/// A valid id for [name]: spaces and scenes accept nothing else.
String idOf(String name) {
  final hex = [
    for (final unit in name.codeUnits) unit.toRadixString(16),
  ].join().padLeft(12, '0');

  return '00000000-0000-4000-8000-${hex.substring(hex.length - 12)}';
}

SpaceModel spaceModel(
  String id,
  String name, {
  SpaceKind? kind,
  bool room = true,
}) => SpaceModel(
  id: idOf(id),
  type: room
      ? SpacesModuleDataSpaceType.room
      : SpacesModuleDataSpaceType.values.firstWhere(
          (type) => type != SpacesModuleDataSpaceType.room,
        ),
  name: name,
  category: kind,
  displayOrder: 0,
  suggestionsEnabled: false,
);

SpaceView space(String id, String name, {SpaceKind? kind, bool room = true}) =>
    SpaceView(
      model: spaceModel(id, name, kind: kind, room: room),
    );

DeviceView simpleDevice(
  String id, {
  bool online = true,
  List<ChannelView> channels = const [],
}) => GenericDeviceView(
  id: id,
  type: 'test',
  category: DevicesModuleDeviceCategory.generic,
  name: id,
  isOnline: online,
  channels: channels,
);

/// A device with a temperature channel that reads [value] °C.
DeviceView thermometer(String id, double? value, {bool online = true}) =>
    simpleDevice(
      id,
      online: online,
      channels: [
        channel(id, Ch.temperature, [P(Prop.temperature, value, unit: '°C')]),
      ],
    );

/// A heater set to [target] °C; its `temperature` is that target.
DeviceView heater(String id, double target) => simpleDevice(
  id,
  channels: [
    channel(id, Ch.heater, [
      P(Prop.temperature, target, unit: '°C', writable: true),
    ]),
  ],
);

SceneView scene(
  String id,
  String name, [
  ScenesModuleDataSceneCategory category =
      ScenesModuleDataSceneCategory.generic,
]) => SceneView(
  model: SceneModel(
    id: idOf(id),
    category: category,
    name: name,
    order: 0,
    enabled: true,
    triggerable: true,
    editable: true,
  ),
);

/// The services behind the Master overview, registered in the locator.
class MasterHome {
  final repository = FakeSpacesRepository();
  final spaces = FakeSpacesService();
  final devices = FakeDevicesService();
  final scenes = FakeScenesService();
  final intents = FakeIntents();
  final energy = FakeEnergyRepository();
  final display = FakeDisplayRepository();
  final system = FakeSystemConfig();
  final security = SecurityOverlayController();
  final events = EventBus();

  void register() {
    locator
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      )
      ..registerSingleton<EventBus>(events)
      ..registerSingleton<DeckService>(_Deck())
      ..registerSingleton<ConfigModuleService>(_Config(system))
      ..registerSingleton<SpacesRepository>(repository)
      ..registerSingleton<SpacesService>(spaces)
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<ScenesService>(scenes)
      ..registerSingleton<IntentsService>(intents)
      ..registerSingleton<EnergyRepository>(energy)
      ..registerSingleton<DisplayRepository>(display)
      ..registerSingleton<SecurityOverlayController>(security);
  }

  void alerts(int count) => security.updateStatus(
    SecurityStatusModel(
      armedState: ArmedState.disarmed,
      highestSeverity: Severity.warning,
      activeAlertsCount: count,
      hasCriticalAlert: false,
      activeAlerts: const [],
    ),
  );

  /// The home on the design canvas: eight rooms, 32 devices, one of them
  /// offline, and six scenes.
  void fill() {
    spaces.all = [
      space('master', 'Home', room: false),
      space('living', 'Living room', kind: SpaceKind.livingRoom),
      space('kitchen', 'Kitchen', kind: SpaceKind.kitchen),
      space('bedroom', 'Bedroom', kind: SpaceKind.bedroom),
      space('kids', 'Kids room', kind: SpaceKind.nursery),
      space('bathroom', 'Bathroom', kind: SpaceKind.bathroom),
      space('office', 'Office', kind: SpaceKind.office),
      space('hall', 'Hallway', kind: SpaceKind.hallway),
      space('garage', 'Garage', kind: SpaceKind.garage),
    ];
    devices.byRoom = {
      for (final (id, count, temperature) in [
        ('living', 8, 21.5),
        ('kitchen', 5, 22.1),
        ('bedroom', 4, 19.8),
        ('kids', 4, 20.4),
        ('bathroom', 3, 23.0),
        ('office', 4, 21.0),
        ('hall', 2, null),
        ('garage', 2, 12.4),
      ])
        idOf(id): [
          thermometer('$id-0', temperature),
          for (var i = 1; i < count; i++)
            simpleDevice('$id-$i', online: !(id == 'kitchen' && i == 1)),
        ],
    };
    scenes.runnable = [
      scene('morning', 'Good morning', ScenesModuleDataSceneCategory.morning),
      scene('movie', 'Movie night', ScenesModuleDataSceneCategory.movie),
      scene('dinner', 'Dinner', ScenesModuleDataSceneCategory.generic),
      scene('night', 'Good night', ScenesModuleDataSceneCategory.night),
      scene('away', 'Leaving home', ScenesModuleDataSceneCategory.away),
      scene('party', 'Party', ScenesModuleDataSceneCategory.party),
    ];
  }

  void dispose() {
    for (final notifier in <ChangeNotifier>[
      repository,
      spaces,
      devices,
      scenes,
      intents,
      energy,
      display,
      system,
      security,
    ]) {
      notifier.dispose();
    }
  }
}
