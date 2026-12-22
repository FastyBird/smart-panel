// Throwaway before/after page shots; not committed.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/sensors_domain_view.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _Devices extends Mock with ChangeNotifier implements DevicesService {}
class _Device extends Mock implements DeviceView {}
class _Spaces extends Mock implements SpacesService {}
class _Display extends Mock implements DisplayRepository {}
class _Config extends Mock implements ConfigModuleService {}
class _States extends ChangeNotifier implements SpaceStateRepository {
  SensorStateModel? state;
  @override
  SensorStateModel? getSensorState(String s) => state;
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer)));
    await l.load();
  }
  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', ['${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf']);
}

SensorReadingModel _r(String c, Object? v, String n, {String? unit, String? trend, Duration age = Duration.zero}) => SensorReadingModel(
  deviceId: c, deviceName: c == 'leak' ? 'Bathroom sensor' : 'Room sensor', channelId: c, channelName: n, channelCategory: c, value: v, unit: unit, trend: trend, updatedAt: DateTime.now().subtract(age));

SensorStateModel _state(String v) => SensorStateModel(
  spaceId: 'room', hasSensors: true, totalSensors: 8, sensorsByRole: const {},
  environment: SensorEnvironmentModel(averageTemperature: 21.4, averageHumidity: 46, averageIlluminance: 320),
  safetyAlerts: [if (v == 'alert') SensorSafetyAlertModel(channelCategory: 'leak', deviceId: 'leak', deviceName: 'Bathroom sensor', channelId: 'leak', triggered: true)],
  hasSafetyAlert: v == 'alert', motionDetected: false, occupancyDetected: false,
  readings: [SensorRoleReadingsModel(role: 'other', sensorsCount: 8, readings: [
    _r('temperature', 21.4, 'Temperature', unit: '°C', trend: 'rising'),
    _r('humidity', 46, 'Humidity', unit: '%', trend: 'stable'),
    _r('illuminance', 320, 'Illuminance', unit: 'lux', trend: 'falling'),
    _r('carbon_dioxide', 612, 'CO2', unit: 'ppm', trend: 'stable'),
    _r('leak', v == 'alert', 'Leak'),
    _r('motion', false, 'Motion'),
    _r('contact', false, 'Window contact'),
    _r('electrical_power', 84.0, 'Power', unit: 'W', trend: 'stable', age: v == 'stale' ? const Duration(hours: 3) : Duration.zero),
  ])]);

void main() {
  setUpAll(_fonts);
  tearDown(() async => locator.reset());
  const boards = {
    'XS': (Size(400, 240), Size(356, 240)),
    'Mplus': (Size(640, 400), Size(584, 400)),
    'L': (Size(960, 540), Size(876, 540)),
    'XS-portrait': (Size(240, 400), Size(240, 356)),
    'M-portrait': (Size(360, 640), Size(360, 588)),
    'compact208': (Size(208, 400), Size(208, 356)),
    'square': (Size(240, 240), Size(240, 200)),
  };
  for (final v in ['default', 'alert', 'stale']) {
    for (final e in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'sensors-$v-${e.key}-${dark ? 'dark' : 'light'}';
        testWidgets(name, (tester) async {
          final (canvas, view) = e.value;
          final states = _States()..state = _state(v);
          final devices = _Devices();
          final device = _Device();
          when(() => device.isOnline).thenReturn(true);
          when(() => devices.getDevice(any())).thenReturn(device);
          locator
            ..registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2))
            ..registerSingleton<ScreenService>(ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2))
            ..registerSingleton<SpacesService>(_Spaces())
            ..registerSingleton<SpaceStateRepository>(states)
            ..registerSingleton<DevicesService>(devices)
            ..registerSingleton<EventBus>(EventBus())
            ..registerSingleton<BottomNavModeNotifier>(BottomNavModeNotifier())
            ..registerSingleton<DisplayRepository>(_Display())
            ..registerSingleton<ConfigModuleService>(_Config());
          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
          final key = GlobalKey();
          await tester.pumpWidget(ChangeNotifierProvider<DevicesService>.value(value: devices, child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: Align(alignment: Alignment.topRight, child: RepaintBoundary(key: key, child: SizedBox.fromSize(size: view,
              child: const SensorsDomainViewPage(viewItem: DomainViewItem(id: 's', domainType: DomainType.sensors, roomId: 'room', title: 'Sensors', deviceCount: 8))))),
          )));
          await tester.pump(const Duration(milliseconds: 500));
          await tester.pump(const Duration(milliseconds: 500));
          while (true) { final x = tester.takeException(); if (x == null) break; print('EXCEPTION $name: ${x.toString().split('\n').first}'); }
          await tester.runAsync(() async {
            final b = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final data = await (await b.toImage(pixelRatio: 2)).toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$name.png').writeAsBytesSync(data!.buffer.asUint8List());
          });
          await tester.pumpWidget(const SizedBox.shrink());
        });
      }
    }
  }
}
