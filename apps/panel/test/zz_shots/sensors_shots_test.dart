// Throwaway screenshot harness for the DR-16 Energy PR; not committed.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/sensors_view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

final _out = Platform.environment['SHOTS_DIR'] ?? '/tmp/shots';
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';
final _only = Platform.environment['SHOTS_ONLY'];

Future<void> _loadFonts() async {
  Future<void> load(String family, List<String> files) async {
    final loader = FontLoader(family);
    for (final f in files) {
      final bytes = File(f).readAsBytesSync();
      loader.addFont(Future.value(ByteData.view(bytes.buffer)));
    }
    await loader.load();
  }

  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', [
    '${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf',
  ]);
}


SensorCardData _c(String id, IconData i, String v, String n, {SensorTrend? t, SensorCardState st = SensorCardState.normal, String? note, bool off = false, String? alert, String dev = '', SensorFilter f = SensorFilter.climate}) =>
    SensorCardData(id: id, deviceId: id, filter: f, icon: i, value: v, name: n, trend: t, state: st, note: note, offline: off, alertText: alert, deviceName: dev);

List<SensorCardData> _sensors(String v) => [
  _c('1', MdiIcons.thermometer, '21.4°', 'Temperature', t: SensorTrend.rising),
  _c('2', MdiIcons.waterPercent, '46 %', 'Humidity', t: SensorTrend.stable),
  _c('3', MdiIcons.brightness6, '320 lx', 'Illuminance', t: SensorTrend.falling),
  _c('4', MdiIcons.moleculeCo2, '612 ppm', 'CO₂', t: SensorTrend.stable),
  v == 'alert' ? _c('5', MdiIcons.pipeLeak, 'Detected', 'Leak', st: SensorCardState.alert, alert: 'Leak detected', dev: 'Bathroom sensor', f: SensorFilter.safety) : _c('5', MdiIcons.pipeLeak, 'Clear', 'Leak', f: SensorFilter.safety),
  _c('6', MdiIcons.motionSensor, 'Clear', 'Motion', f: SensorFilter.presence),
  _c('7', MdiIcons.doorOpen, 'Closed', 'Window contact', f: SensorFilter.presence),
  v == 'stale' ? _c('8', MdiIcons.gauge, '1013 hPa', 'Pressure', st: SensorCardState.notReporting, note: '3 h ago') : _c('8', MdiIcons.gauge, '1013 hPa', 'Pressure', t: SensorTrend.stable),
  if (v == 'stale') _c('9', MdiIcons.moleculeCo, '2.0 ppm', 'Carbon monoxide', st: SensorCardState.notReporting, note: 'Offline', off: true, f: SensorFilter.safety),
];

final _summary = [
  SensorSummaryData(icon: MdiIcons.thermometer, value: '21.4°', label: 'Temperature'),
  SensorSummaryData(icon: MdiIcons.waterPercent, value: '46 %', label: 'Humidity'),
  SensorSummaryData(icon: MdiIcons.weatherSunny, value: '320 lx', label: 'Light'),
];

void main() {
  setUpAll(_loadFonts);

  tearDown(() async => locator.reset());

  const boards = {
    'XS': (Size(400, 240), Size(356, 240)),
    'Mplus': (Size(640, 400), Size(584, 400)),
    'L': (Size(960, 540), Size(876, 540)),
    'XS-portrait': (Size(240, 400), Size(240, 356)),
    'M-portrait': (Size(360, 640), Size(360, 588)),
    'narrow208': (Size(208, 400), Size(208, 356)),
    'square': (Size(240, 240), Size(240, 200)),
  };
  const variants = ['default', 'alert', 'stale', 'skeleton', 'error', 'notconf', 'filter'];

  for (final v in variants) {
    for (final entry in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'sensors-$v-${entry.key}-${dark ? 'dark' : 'light'}';
        if (_only != null && !name.contains(RegExp(_only!))) continue;
        testWidgets(name, (tester) async {
          final (canvas, view) = entry.value;
          locator.registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2));
          locator.registerSingleton<ScreenService>(ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2));
          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
          final key = GlobalKey();
          await tester.pumpWidget(MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            locale: const Locale('en'),
            home: Align(
              alignment: Alignment.topRight,
              child: RepaintBoundary(
                key: key,
                child: SizedBox.fromSize(
                  size: view,
                  child: SensorsView(
                    status: switch (v) { 'skeleton' => SensorsViewStatus.loading, 'error' => SensorsViewStatus.failed, 'notconf' => SensorsViewStatus.notConfigured, _ => SensorsViewStatus.ready },
                    sensors: _sensors(v), summary: _summary,
                    filter: v == 'filter' ? SensorFilter.presence : SensorFilter.all,
                    onFilterChanged: (_) {}, onOpenSensor: (_) {}, onRetry: () {},
                  ),
                ),
              ),
            ),
          ));
          await tester.pump(const Duration(milliseconds: 500));
          final exception = tester.takeException();
          if (exception != null) {
            // ignore: avoid_print
            print('EXCEPTION $name: $exception');
          }
          await tester.runAsync(() async {
            final boundary = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final image = await boundary.toImage(pixelRatio: 2);
            final data = await image.toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$name.png').writeAsBytesSync(data!.buffer.asUint8List());
          });
        });
      }
    }
  }
}
