// Throwaway before/after sensor detail shots; not committed.
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/channel.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/battery.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/contact.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/humidity.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/temperature.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/detected.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/humidity.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/percentage.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/status.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/temperature.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _Devices extends Mock implements DevicesService {}
class _Series extends Mock implements PropertyTimeseriesService {}
class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  dynamic noSuchMethod(Invocation i) => null;
}
class _Config extends Mock implements ConfigModuleService {}

PropertyValueState _v(ValueType v) => PropertyValueState(value: v, lastUpdated: DateTime.now().subtract(const Duration(minutes: 2)));
const _ro = [DevicesModulePermissionType.ro];

SensorDeviceView _device(String v) => SensorDeviceView(
  id: 'd1', type: 'sensor', name: 'Room sensor', isOnline: v != 'offline', category: DevicesModuleDeviceCategory.sensor,
  lastStateChange: DateTime.now().subtract(const Duration(hours: 2)),
  channels: [
    if (v == 'contact')
      ContactChannelView(id: 'contact', type: 'x', category: DevicesModuleChannelCategory.contact, name: 'Window', device: 'd1', properties: [
        DetectedChannelPropertyView(id: 'p-contact', type: 'x', channel: 'contact', category: DevicesModulePropertyCategory.detected, dataType: DevicesModuleDataType.valueBool, permission: _ro, valueState: _v(BooleanValueType(true))),
      ])
    else ...[
      TemperatureChannelView(id: 'temp', type: 'x', category: DevicesModuleChannelCategory.temperature, name: 'Temperature', device: 'd1', properties: [
        TemperatureChannelPropertyView(id: 'p-temp', type: 'x', channel: 'temp', category: DevicesModulePropertyCategory.temperature, dataType: DevicesModuleDataType.float, unit: '°C', permission: _ro, valueState: _v(NumberValueType(21.4))),
      ]),
      HumidityChannelView(id: 'hum', type: 'x', category: DevicesModuleChannelCategory.humidity, name: 'Humidity', device: 'd1', properties: [
        HumidityChannelPropertyView(id: 'p-hum', type: 'x', channel: 'hum', category: DevicesModulePropertyCategory.humidity, dataType: DevicesModuleDataType.uint, unit: '%', permission: _ro, valueState: _v(NumberValueType(46))),
      ]),
    ],
    BatteryChannelView(id: 'bat', type: 'x', category: DevicesModuleChannelCategory.battery, name: 'Battery', device: 'd1', properties: [
      PercentageChannelPropertyView(id: 'p-bat', type: 'x', channel: 'bat', category: DevicesModulePropertyCategory.percentage, dataType: DevicesModuleDataType.uint, unit: '%', permission: _ro, valueState: _v(NumberValueType(82))),
      StatusChannelPropertyView(id: 'p-bat-s', type: 'x', channel: 'bat', category: DevicesModulePropertyCategory.status, dataType: DevicesModuleDataType.valueEnum, permission: _ro, valueState: _v(StringValueType('ok'))),
    ]),
  ],
);

final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) {
      l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer)));
    }
    await l.load();
  }
  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('FlutterTest', ['assets/fonts/Roboto-Regular.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', ['${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf']);
}

void main() {
  setUpAll(() async {
    registerFallbackValue(TimeRange.oneDay);
    await _fonts();
  });
  tearDown(() async => locator.reset());
  const boards = {
    'XS': Size(400, 240), 'S': Size(480, 320), 'M': Size(640, 360), 'Mplus': Size(640, 400), 'L': Size(960, 540),
    'M-portrait': Size(360, 640), 'XS-portrait': Size(240, 400), 'L-portrait': Size(540, 960), 'compact208': Size(208, 400), 'square': Size(240, 240),
  };
  final only = Platform.environment['SHOTS_ONLY'];
  for (final v in ['temp', 'contact', 'offline']) {
    for (final e in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'sensor-$v-${e.key}-${dark ? 'dark' : 'light'}';
        if (only != null && !RegExp(only).hasMatch(name)) continue;
        testWidgets(name, (tester) async {
          final canvas = e.value;
          final device = _device(v);
          final devices = _Devices();
          final series = _Series();
          final now = DateTime.now();
          when(() => devices.addListener(any())).thenReturn(null);
          when(() => devices.removeListener(any())).thenReturn(null);
          when(() => devices.getDevice('d1')).thenReturn(device);
          when(() => series.getTimeseries(channelId: any(named: 'channelId'), propertyId: any(named: 'propertyId'), timeRange: any(named: 'timeRange'), states: any(named: 'states'))).thenAnswer((_) async => PropertyTimeseries(points: v == 'contact'
            ? [for (final (h, s) in [(23.0, 0.0), (18.2, 1.0), (17.9, 0.0), (12.4, 1.0), (12.1, 0.0), (9.0, 1.0), (8.5, 0.0), (1.3, 1.0)]) TimeseriesPoint(time: now.subtract(Duration(minutes: (h * 60).round())), numericValue: s)]
            : [for (var i = 96; i >= 0; i--) TimeseriesPoint(time: now.subtract(Duration(minutes: i * 15)), numericValue: 20.6 + 1.1 * math.sin(i / 14) + 0.2 * math.sin(i / 3))]));
          locator
            ..registerSingleton<DevicesService>(devices)
            ..registerSingleton<PropertyTimeseriesService>(series)
            ..registerSingleton<EventBus>(EventBus())
            ..registerSingleton<DisplayRepository>(_Display())
            ..registerSingleton<ConfigModuleService>(_Config())
            ..registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2))
            ..registerSingleton<ScreenService>(ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2));
          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
          final root = GlobalKey();
          await tester.pumpWidget(RepaintBoundary(key: root, child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: SensorDeviceDetail(device: device),
          )));
          await tester.pump(const Duration(milliseconds: 500));
          await tester.pump(const Duration(milliseconds: 500));
          while (true) { final x = tester.takeException(); if (x == null) break; print('EXCEPTION $name: ${x.toString().split('\n').first}'); }
          await tester.runAsync(() async {
            final b = root.currentContext!.findRenderObject()! as RenderRepaintBoundary;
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
