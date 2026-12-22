// Throwaway screenshot harness for the DR-16 Energy PR; not committed.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_breakdown.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_timeseries.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_view.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:flutter/material.dart';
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

const _used = [0.18, 0.12, 0.10, 0.34, 0.52, 0.38, 0.30, 0.44, 0.61, 0.88, 0.72, 0.40];
const _prod = <double>[0, 0, 0, 0.08, 0.36, 0.74, 0.96, 0.82, 0.40, 0.06, 0, 0];

EnergyTimeseries _day(bool production) => EnergyTimeseries(range: 'today', interval: '2h', points: [
      for (var i = 0; i < 12; i++)
        EnergyTimeseriesPoint(timestamp: DateTime(2026, 12, 9, i * 2), consumption: _used[i], production: production ? _prod[i] : 0),
    ]);

const _breakdown = EnergyBreakdown(range: 'today', devices: [
  EnergyBreakdownDevice(deviceId: 'a', deviceName: 'Oven', roomName: 'Kitchen', consumption: 1.42),
]);

EnergyViewData? _data(String v) => switch (v) {
      'default' || 'loading' => EnergyViewData(range: EnergyRange.today, summary: const EnergySummary(consumption: 4.82, range: 'today', consumptionChangePercent: -4.1), timeseries: _day(false), breakdown: _breakdown),
      'prod' => EnergyViewData(range: EnergyRange.today, summary: const EnergySummary(consumption: 4.82, production: 6.10, net: -1.28, range: 'today'), timeseries: _day(true), breakdown: _breakdown),
      'import' => EnergyViewData(range: EnergyRange.today, summary: const EnergySummary(consumption: 4.82, production: 3.92, net: 0.90, range: 'today'), timeseries: _day(true), breakdown: _breakdown),
      'nodata' => const EnergyViewData(range: EnergyRange.today, summary: EnergySummary(consumption: 0, range: 'today')),
      _ => null,
    };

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
  const variants = ['default', 'prod', 'import', 'loading', 'nodata', 'skeleton', 'error'];

  for (final v in variants) {
    for (final entry in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'energy-$v-${entry.key}-${dark ? 'dark' : 'light'}';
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
                  child: EnergyView(
                    title: 'Energy',
                    status: v == 'skeleton' ? EnergyViewStatus.loading : v == 'error' ? EnergyViewStatus.failed : EnergyViewStatus.ready,
                    data: _data(v),
                    selectedRange: v == 'loading' ? EnergyRange.week : EnergyRange.today,
                    reloading: v == 'loading',
                    onRangeChanged: (_) {},
                    onRetry: () {},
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
