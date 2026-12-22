// Throwaway screenshot harness for the DR-12 PR; not committed.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_climate_target_device_category.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_climate_target_role.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_covers_target_role.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_light_target_role.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/deck_page_activated_event.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/light.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/climate_state/climate_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/climate_targets/climate_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/covers_state/covers_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/covers_targets/covers_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/light_targets/light_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/lighting_state/lighting_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/climate_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/lights_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/shading_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/views/climate_targets/view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/views/covers_targets/view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/views/light_targets/view.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _Spaces extends Mock implements SpacesService {}

class _Devices extends Mock implements DevicesService {}

class _Light extends Mock implements LightingDeviceView {}

class _Channel extends Mock implements LightChannelView {}

class _Thermostat extends Mock implements DeviceView {}

class _Display extends Mock implements DisplayRepository {}

class _Config extends Mock implements ConfigModuleService {}

const _room = '00000000-0000-4000-8000-000000000001';
String _id(int n) => '00000000-0000-4000-8000-${n.toString().padLeft(12, '0')}';

final _out = Platform.environment['SHOTS_DIR'] ?? '/tmp/shots';
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

Future<void> _loadFonts() async {
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final f in files) {
      final bytes = File(f).readAsBytesSync();
      loader.addFont(Future.value(ByteData.view(bytes.buffer)));
    }
    await loader.load();
  }

  await load('Roboto', [
    'assets/fonts/Roboto-Regular.ttf',
    'assets/fonts/Roboto-Medium.ttf',
    'assets/fonts/Roboto-Bold.ttf',
  ]);
  await load('BarlowSemiCondensed', [
    'assets/fonts/BarlowSemiCondensed-Light.ttf',
    'assets/fonts/BarlowSemiCondensed-Medium.ttf',
  ]);
  await load('DIN1451', ['assets/fonts/DIN-1451.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', [
    '${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf',
  ]);
}

void main() {
  late _Spaces spaces;
  late _Devices devices;
  late BottomNavModeNotifier modes;
  late EventBus bus;

  setUpAll(_loadFonts);

  setUp(() {
    spaces = _Spaces();
    devices = _Devices();
    modes = BottomNavModeNotifier();
    bus = EventBus(sync: true);
    when(() => spaces.addListener(any())).thenReturn(null);
    when(() => spaces.removeListener(any())).thenReturn(null);
    when(() => devices.addListener(any())).thenReturn(null);
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => spaces.getSpace(any())).thenReturn(null);
    when(() => devices.devicesList).thenReturn(const []);

    // Lights: Main at 62 %, Ambient at 30 %, Task off.
    LightTargetView light(int n, SpacesModuleDataLightTargetRole role) =>
        LightTargetView(
          model: LightTargetModel(
            deviceId: _id(10 + n),
            deviceName: 'Light $n',
            channelId: _id(20 + n),
            channelName: 'Light $n',
            priority: n,
            hasBrightness: true,
            hasColorTemp: false,
            hasColor: false,
            role: role,
            spaceId: _room,
          ),
        );
    when(() => spaces.getLightTargetsForSpace(_room)).thenReturn([
      light(1, SpacesModuleDataLightTargetRole.main),
      light(2, SpacesModuleDataLightTargetRole.task),
      light(3, SpacesModuleDataLightTargetRole.ambient),
    ]);
    final lighting = LightingStateModel.fromJson({
      'has_lights': true,
      'total_lights': 3,
      'lights_on': 2,
      'roles': {
        'main': {'role': 'main', 'is_on': true, 'brightness': 62, 'devices_count': 1, 'devices_on': 1},
        'task': {'role': 'task', 'is_on': false, 'devices_count': 1, 'devices_on': 0},
        'ambient': {'role': 'ambient', 'is_on': true, 'brightness': 30, 'devices_count': 1, 'devices_on': 1},
      },
    }, spaceId: _room);
    when(() => spaces.getLightingState(_room)).thenReturn(lighting);
    when(() => spaces.fetchLightTargetsForSpace(_room)).thenAnswer((_) async {});
    when(() => spaces.fetchLightingState(_room)).thenAnswer((_) async => lighting);

    for (var n = 1; n <= 3; n++) {
      final device = _Light();
      final channel = _Channel();
      when(() => device.id).thenReturn(_id(10 + n));
      when(() => device.name).thenReturn('Light $n');
      when(() => device.isOnline).thenReturn(true);
      when(() => device.lightChannels).thenReturn([channel]);
      when(() => channel.id).thenReturn(_id(20 + n));
      when(() => channel.hasBrightness).thenReturn(true);
      when(() => channel.hasTemperature).thenReturn(false);
      when(() => channel.hasColor).thenReturn(false);
      when(() => channel.hasHue).thenReturn(false);
      when(() => channel.hasSaturation).thenReturn(false);
      when(() => channel.hasColorWhite).thenReturn(false);
      when(() => channel.on).thenReturn(n != 2);
      when(() => channel.brightness).thenReturn(n == 1 ? 62 : 30);
      when(() => devices.getDevice(_id(10 + n))).thenReturn(device);
    }

    // Shading: Primary 40 % and Blackout closed.
    CoversTargetView cover(int n, SpacesModuleDataCoversTargetRole role) =>
        CoversTargetView(
          model: CoversTargetModel(
            deviceId: _id(30 + n),
            deviceName: 'Cover $n',
            channelId: _id(40 + n),
            channelName: 'Cover $n',
            priority: 0,
            hasPosition: true,
            hasCommand: true,
            hasTilt: false,
            role: role,
            spaceId: _room,
          ),
        );
    when(() => spaces.getCoversTargetsForSpace(_room)).thenReturn([
      cover(1, SpacesModuleDataCoversTargetRole.primary),
      cover(2, SpacesModuleDataCoversTargetRole.blackout),
    ]);
    final covers = CoversStateModel.fromJson({
      'has_covers': true,
      'devices_count': 2,
      'average_position': 20,
      'covers_by_role': {'primary': 1, 'blackout': 1},
      'roles': {
        'primary': {'position': 40, 'devices_count': 1},
        'blackout': {'position': 0, 'devices_count': 1},
      },
    }, spaceId: _room);
    when(() => spaces.getCoversState(_room)).thenReturn(covers);
    when(() => spaces.fetchCoversState(_room)).thenAnswer((_) async => covers);
    when(() => spaces.fetchCoversTargetsForSpace(_room)).thenAnswer((_) async {});

    // Climate: one thermostat heating to 22.0, room at 21.4, 46 %.
    when(() => spaces.getClimateTargetsForSpace(_room)).thenReturn([
      ClimateTargetView(
        model: ClimateTargetModel(
          deviceId: _id(50),
          deviceName: 'Thermostat',
          deviceCategory: SpacesModuleDataClimateTargetDeviceCategory.thermostat,
          priority: 0,
          hasTemperature: true,
          hasHumidity: true,
          hasAirQuality: false,
          hasAirParticulate: false,
          hasCarbonDioxide: false,
          hasVolatileOrganicCompounds: false,
          hasPressure: false,
          hasMode: true,
          role: SpacesModuleDataClimateTargetRole.heatingOnly,
          spaceId: _room,
        ),
      ),
    ]);
    final thermostat = _Thermostat();
    when(() => thermostat.id).thenReturn(_id(50));
    when(() => thermostat.name).thenReturn('Thermostat');
    when(() => thermostat.isOnline).thenReturn(true);
    when(() => thermostat.category).thenReturn(DevicesModuleDeviceCategory.thermostat);
    when(() => devices.getDevice(_id(50))).thenReturn(thermostat);
    if (Platform.environment['SHOTS_VIRTUAL'] == '1') {
      when(() => devices.getDevice(_id(50))).thenReturn(
        ThermostatDeviceView(id: _id(50), type: 'virtual', name: 'Thermostat', channels: const []),
      );
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      dio.interceptors.add(InterceptorsWrapper(onRequest: (options, handler) => handler.resolve(Response(
            requestOptions: options,
            statusCode: 200,
            data: {
              'data': {
                'controller': _id(50),
                'revision': 4,
                'graph_revision': 9,
                'configuration': {
                  'heating_range': {'minimum': 5, 'maximum': 30},
                  'presets': [
                    for (final (p, t) in [('comfort', 22), ('eco', 18), ('away', 16)])
                      {'preset': p, 'setpoints': {'heating_setpoint': t, 'cooling_setpoint': null}},
                  ],
                  'selected_preset': 'eco',
                  'user_off': false,
                  'temporary_override': {
                    'id': 'o',
                    'status': 'active',
                    'resolved_setpoints': {'heating_setpoint': 22.0, 'cooling_setpoint': null},
                    'expires_at': DateTime.now().toUtc().add(const Duration(hours: 2)).toIso8601String(),
                  },
                },
                'effective': {'source': 'override', 'heating_setpoint': 22.0},
              },
            },
          ))));
      locator.registerSingleton<Dio>(dio);
    }
    final climate = ClimateStateModel.fromJson({
      'has_climate': true,
      'mode': 'heat',
      'current_temperature': 21.4,
      'current_humidity': 46,
      'heating_setpoint': 22.0,
      'min_setpoint': 16,
      'max_setpoint': 28,
      'supports_heating': true,
      'is_heating': true,
    }, spaceId: _room);
    when(() => spaces.getClimateState(_room)).thenReturn(climate);
    when(() => spaces.fetchClimateState(_room)).thenAnswer((_) async => climate);
    when(() => spaces.fetchClimateTargetsForSpace(_room)).thenAnswer((_) async {});

    final display = _Display();
    when(() => display.display).thenReturn(null);
    when(() => display.addListener(any())).thenReturn(null);
    when(() => display.removeListener(any())).thenReturn(null);
    locator.registerSingleton<DisplayRepository>(display);
    locator.registerSingleton<ConfigModuleService>(_Config());
    locator.registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2));
    locator.registerSingleton<SpacesService>(spaces);
    locator.registerSingleton<DevicesService>(devices);
    locator.registerSingleton<BottomNavModeNotifier>(modes);
    locator.registerSingleton<EventBus>(bus);
  });

  tearDown(() async {
    Toast.dismiss();
    bus.destroy();
    modes.dispose();
    await locator.reset();
  });

  const boards = {
    'XS': (Size(400, 240), Size(356, 240)),
    'Mplus': (Size(640, 400), Size(584, 400)),
    'L': (Size(960, 540), Size(876, 540)),
    'XS-portrait': (Size(240, 400), Size(240, 356)),
    'square': (Size(240, 240), Size(240, 200)),
  };

  for (final domain in ['lights', 'climate', 'shading']) {
    for (final entry in boards.entries) {
      for (final dark in [false, true]) {
        testWidgets('$domain ${entry.key} ${dark ? 'dark' : 'light'}', (tester) async {
          final (canvas, view) = entry.value;
          locator.registerSingleton<ScreenService>(
            ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2),
          );
          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final item = DomainViewItem(
            id: domain,
            domainType: DomainType.values.byName(domain),
            roomId: _room,
            title: domain,
            deviceCount: 2,
          );
          final page = switch (domain) {
            'lights' => LightsDomainViewPage(viewItem: item),
            'climate' => ClimateDomainViewPage(viewItem: item),
            _ => ShadingDomainViewPage(viewItem: item),
          };
          final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
          final key = GlobalKey();
          await tester.pumpWidget(
            MultiProvider(
              providers: [
                ChangeNotifierProvider<DevicesService>.value(value: devices),
                ChangeNotifierProvider<BottomNavModeNotifier>.value(value: modes),
              ],
              child: MaterialApp(
                debugShowCheckedModeBanner: false,
                theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
                localizationsDelegates: AppLocalizations.localizationsDelegates,
                supportedLocales: AppLocalizations.supportedLocales,
                locale: const Locale('en'),
                // The deck's dock or bar takes the rest of the canvas.
                home: Align(
                  alignment: Alignment.topRight,
                  child: RepaintBoundary(
                    key: key,
                    child: SizedBox.fromSize(size: view, child: page),
                  ),
                ),
              ),
            ),
          );
          await tester.pumpAndSettle();
          bus.fire(DeckPageActivatedEvent(itemId: item.id, item: item));
          await tester.pumpAndSettle();
          final exception = tester.takeException();
          if (exception != null) {
            // ignore: avoid_print
            print('EXCEPTION $domain ${entry.key}: $exception');
          }
          await tester.runAsync(() async {
            final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 2);
            final data = await image.toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$domain-${entry.key}-${dark ? 'dark' : 'light'}.png')
                .writeAsBytesSync(data!.buffer.asUint8List());
          });
          Toast.dismiss();
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 3));
        });
      }
    }
  }
}
