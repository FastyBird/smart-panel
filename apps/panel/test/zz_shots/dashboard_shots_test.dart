// Throwaway shots; not committed.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/pages/view.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/tiles/view.dart';
import 'package:fastybird_smart_panel/plugins/pages-cards/presentation/page.dart';
import 'package:fastybird_smart_panel/plugins/pages-cards/views/view.dart';
import 'package:fastybird_smart_panel/plugins/pages-tiles/presentation/page.dart';
import 'package:fastybird_smart_panel/plugins/pages-tiles/views/view.dart';
import 'package:fastybird_smart_panel/plugins/tiles-scene/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-time/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/mapper.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import '../plugins/dashboard/dashboard_fixtures.dart';
final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';
Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) { l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer))); }
    await l.load();
  }
  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  final cache = '${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev';
  await load('packages/material_design_icons_flutter/Material Design Icons', ['$cache/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf']);
  final w = Directory(cache).listSync().firstWhere((d) => d.path.contains('/weather_icons-')).path;
  final ttf = Directory('$w/lib').listSync(recursive: true).firstWhere((f) => f.path.endsWith('.ttf')).path;
  await load('packages/weather_icons/WeatherIcons', [ttf]);
}
TileView sc(String name, {int row = 1, int col = 1, int rows = 1, int cols = 1, bool on = false}) => tile(tilesSceneType, row: row, col: col, rows: rows, cols: cols,
  more: {'scene': idOf(name), 'label': name, 'status': on ? 'Active' : 'Run', 'is_on': on, 'icon': name == 'Movie' ? 'movie-open' : name == 'All off' ? 'power' : 'weather-night'});
DashboardPageView board(String kind, Size c) {
  final chips = [weatherValue('temperature'), deviceValue('Room sensor', 'humidity')];
  final sensor = [deviceValue('Room sensor', 'temperature'), deviceValue('Room sensor', 'humidity')];
  final lamp = [deviceValue('Floor lamp', 'lamp level')];
  final port = c.height > c.width, sq = c.width == c.height, tight = c.shortestSide < 340, land = !port && !sq;
  if (kind == 'empty') return tilesPage([]);
  if (kind == 'cards') {
    final C = land ? 6 : 4;
    return cardsPage([
      card('Evening', cols: C, [sc('Movie'), sc('All off', col: 2), sc('Good night', col: 3, cols: 2, on: true), if (land) deviceTile('Floor lamp', col: 5, cols: 2, sources: lamp)]),
      card('Climate', cols: C, rows: 2, sources: sensor, [tile(tilesWeatherDayType, cols: 2), deviceTile('Room sensor', col: 3, cols: 2, sources: sensor), if (land) deviceTile('Fan', col: 5), if (land) deviceTile('TV', col: 6),
        tile(tilesWeatherForecastType, row: 2, cols: 4), if (land) tile(tilesTimeType, row: 2, col: 5, cols: 2)]),
    ], sources: chips);
  }
  if (kind == 'catalog') return tilesPage(cols: 8, rows: 8, title: 'Tiles at every size step', [
    deviceTile('Room sensor', cols: 4, rows: 2, sources: sensor), deviceTile('Room sensor', col: 5, cols: 2, rows: 2, sources: sensor), deviceTile('Floor lamp', col: 7, cols: 2, sources: lamp), deviceTile('TV', row: 2, col: 7), sc('Movie', row: 2, col: 8),
    tile(tilesTimeType, row: 3, cols: 4, rows: 3), tile(tilesTimeType, row: 3, col: 5, cols: 4, rows: 2), tile(tilesTimeType, row: 5, col: 5, cols: 2), sc('Good night', row: 5, col: 7, cols: 2, on: true),
    tile(tilesWeatherForecastType, row: 6, cols: 4, rows: 2), tile(tilesWeatherDayType, row: 6, col: 5, cols: 2, rows: 2), tile(tilesWeatherDayType, row: 6, col: 7, cols: 2), tile(tilesWeatherDayType, row: 7, col: 7), sc('All off', row: 7, col: 8),
    tile(tilesWeatherForecastType, row: 8, cols: 4), deviceTile('Desk lamp', row: 8, col: 5, cols: 2), deviceTile('Gone', row: 8, col: 7), deviceTile('Fan', row: 8, col: 8)]);
  if (sq) return tilesPage(cols: 4, rows: 3, sources: chips, [tile(tilesTimeType, cols: 2), tile(tilesWeatherDayType, col: 3, cols: 2), deviceTile('Floor lamp', row: 2, cols: 2, sources: lamp), deviceTile('Fan', row: 2, col: 3), deviceTile('TV', row: 2, col: 4), sc('Movie', row: 3), sc('All off', row: 3, col: 2), sc('Good night', row: 3, col: 3, cols: 2, on: true)]);
  if (port) return tilesPage(cols: 4, rows: 6, sources: chips, [tile(tilesTimeType, cols: 4, rows: 2), tile(tilesWeatherDayType, row: 3, cols: 2, rows: 2), deviceTile('Floor lamp', row: 3, col: 3, cols: 2, sources: lamp), deviceTile('Fan', row: 4, col: 3), deviceTile('TV', row: 4, col: 4), sc('Movie', row: 5), sc('All off', row: 5, col: 2), sc('Good night', row: 5, col: 3, cols: 2, on: true), tile(tilesWeatherForecastType, row: 6, cols: 4)]);
  if ((tight && c.width >= 480) || c.width >= 900) return tilesPage(cols: 8, rows: 4, sources: chips, [tile(tilesTimeType, cols: 2, rows: 2), tile(tilesWeatherDayType, col: 3, cols: 2, rows: 2), deviceTile('Floor lamp', col: 5, cols: 2, sources: lamp), deviceTile('Room sensor', col: 7, cols: 2, rows: 2, sources: sensor), deviceTile('Fan', row: 2, col: 5), deviceTile('TV', row: 2, col: 6),
    sc('Movie', row: 3), sc('All off', row: 3, col: 2), sc('Good night', row: 3, col: 3, cols: 2, on: true), deviceTile('Desk lamp', row: 3, col: 5, cols: 2), tile(tilesWeatherDayType, row: 3, col: 7, cols: 2), tile(tilesWeatherForecastType, row: 4, cols: 4), tile(tilesTimeType, row: 4, col: 5, cols: 2), tile(tilesWeatherDayType, row: 4, col: 7), sc('All off', row: 4, col: 8)]);
  if (tight) return tilesPage(cols: 6, rows: 3, sources: chips, [tile(tilesTimeType, cols: 2, rows: 2), tile(tilesWeatherDayType, col: 3, cols: 2), deviceTile('Floor lamp', col: 5, cols: 2, sources: lamp), sc('Good night', row: 2, col: 3, cols: 2, on: true), deviceTile('Fan', row: 2, col: 5), deviceTile('TV', row: 2, col: 6), tile(tilesWeatherForecastType, row: 3, cols: 4), deviceTile('Room sensor', row: 3, col: 5, cols: 2, sources: sensor)]);
  return tilesPage(cols: 6, rows: 4, sources: chips, [tile(tilesTimeType, cols: 2, rows: 2), tile(tilesWeatherDayType, col: 3, cols: 2, rows: 2), deviceTile('Floor lamp', col: 5, cols: 2, sources: lamp), deviceTile('Fan', row: 2, col: 5), deviceTile('TV', row: 2, col: 6), sc('Movie', row: 3), sc('All off', row: 3, col: 2), sc('Good night', row: 3, col: 3, cols: 2, on: true), deviceTile('Room sensor', row: 3, col: 5, cols: 2, rows: 2, sources: sensor), tile(tilesWeatherForecastType, row: 4, cols: 4)]);
}
void main() {
  setUpAll(_fonts);
  tearDown(() async => locator.reset());
  const boards = {'XS': Size(400, 240), 'S': Size(480, 320), 'M': Size(533, 353), 'Mplus': Size(640, 400), 'L': Size(960, 540), 'M-portrait': Size(360, 640), 'L-portrait': Size(540, 960), 'compact208': Size(208, 400), 'square': Size(240, 240)};
  final only = Platform.environment['SHOTS_ONLY'];
  for (final kind in ['tiles', 'cards', 'catalog', 'empty', 'missing']) {
  for (final e in boards.entries) {
    for (final dark in [false, true]) {
      final name = '$kind-${e.key}-${dark ? 'dark' : 'light'}';
      if (only != null && !RegExp(only).hasMatch(name)) continue;
      testWidgets(name, (tester) async {
        final canvas = e.value;
        final home = DashboardHome()..fill();
        for (final (n, on) in [('Movie', false), ('All off', false), ('Good night', true)]) { home.scene(n, active: on); }
        home.register();
        final screen = ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2);
        locator.registerSingleton<ScreenService>(screen);
        final page = kind == 'missing' ? tilesPage([]) : board(kind, canvas);
        home.dashboard.page = kind == 'missing' ? null : page;
        tester.view.physicalSize = canvas * 2;
        tester.view.devicePixelRatio = 2;
        addTearDown(tester.view.reset);
        final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
        final root = GlobalKey();
        await tester.pumpWidget(RepaintBoundary(key: root, child: home.provide(ChangeNotifierProvider<ScreenService>.value(value: screen, child: MaterialApp(
          debugShowCheckedModeBanner: false,
          theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: Locale(Platform.environment['SHOTS_LANG'] ?? 'en'),
          home: page is CardsPageView ? CardsPage(page: page) : TilesPage(page: page as TilesPageView),
        )))));
        await tester.pump(const Duration(milliseconds: 500));
        while (true) { final x = tester.takeException(); if (x == null) break; print('EXCEPTION $name: ${x.toString().split('\n').first}'); }
        await tester.runAsync(() async {
          final b = root.currentContext!.findRenderObject()! as RenderRepaintBoundary;
          final data = await (await b.toImage(pixelRatio: 2)).toByteData(format: ui.ImageByteFormat.png);
          Directory(_out).createSync(recursive: true);
          File('$_out/$_tag-$name.png').writeAsBytesSync(data!.buffer.asUint8List());
        });
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 7));
      });
    }
  }
  }
}
