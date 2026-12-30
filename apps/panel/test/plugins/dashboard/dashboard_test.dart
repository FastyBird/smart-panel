import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/tile.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/data_sources/value.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/pages/view.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/tiles/view.dart';
import 'package:fastybird_smart_panel/modules/deck/models/intent_result.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/deck/types/intent_type.dart';
import 'package:fastybird_smart_panel/modules/scenes/utils/scene_state.dart';
import 'package:fastybird_smart_panel/modules/scenes/views/scenes/view.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/plugins/pages-cards/presentation/page.dart';
import 'package:fastybird_smart_panel/plugins/pages-cards/views/view.dart';
import 'package:fastybird_smart_panel/plugins/pages-tiles/presentation/page.dart';
import 'package:fastybird_smart_panel/plugins/pages-tiles/views/view.dart';
import 'package:fastybird_smart_panel/plugins/tiles-scene/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-scene/views/view.dart';
import 'package:fastybird_smart_panel/plugins/tiles-time/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/mapper.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/presentation/forecast.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/presentation/weather.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/scenes_module_data_scene_category.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/generic.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

import '../../modules/devices/presentation/device_details/device_state_fixtures.dart'
    show Ch, Prop;
import 'dashboard_fixtures.dart';

/// Design px; one of them is one logical px here.
const _canvases = {
  'square': Size(240, 240),
  'compact 208': Size(208, 400),
  'XS': Size(400, 240),
  'S': Size(480, 320),
  'M': Size(533, 353),
  'M+': Size(640, 400),
  'L': Size(960, 540),
  'M portrait': Size(360, 640),
  'L portrait': Size(540, 960),
};

class _Routes extends NavigatorObserver {
  final pushed = <Route<dynamic>>[];

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      pushed.add(route);
}

void main() {
  late DashboardHome home;
  late _Routes routes;

  // The real faces: what fits depends on them.
  setUpAll(() async {
    for (final (family, files) in [
      ('Roboto', ['Roboto-Regular', 'Roboto-Medium', 'Roboto-Bold']),
      (
        'BarlowSemiCondensed',
        ['BarlowSemiCondensed-Light', 'BarlowSemiCondensed-Medium'],
      ),
    ]) {
      final loader = FontLoader(family);
      for (final file in files) {
        loader.addFont(rootBundle.load('assets/fonts/$file.ttf'));
      }
      await loader.load();
    }
  });

  setUp(() {
    home = DashboardHome()..fill();
    routes = _Routes();
  });
  tearDown(() async => locator.reset());

  Future<void> pump(
    WidgetTester tester,
    Widget child, {
    Size canvas = const Size(640, 400),
    Brightness brightness = Brightness.light,
    AppAccent accent = AppAccent.blue,
    String language = 'en',
  }) async {
    if (!locator.isRegistered<ScreenService>()) {
      home.register();
      locator.registerSingleton<ScreenService>(
        ScreenService(
          screenWidth: canvas.width * 2,
          screenHeight: canvas.height * 2,
          pixelRatio: 2,
        ),
      );
    }
    tester.view.physicalSize = canvas * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    final base = brightness == Brightness.dark
        ? AppTheme.darkThemeFor(accent)
        : AppTheme.lightThemeFor(accent);

    await tester.pumpWidget(
      home.provide(
        ChangeNotifierProvider<ScreenService>.value(
          value: locator<ScreenService>(),
          child: MaterialApp(
            theme: base.copyWith(
              textTheme: base.textTheme.apply(fontFamily: 'Roboto'),
            ),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            locale: Locale(language),
            navigatorObservers: [routes],
            onGenerateRoute: (settings) => MaterialPageRoute<void>(
              settings: settings,
              builder: (_) => const SizedBox(),
            ),
            home: child,
          ),
        ),
      ),
    );
    await tester.pump();
  }

  /// Toasts and the clock leave timers behind.
  Future<void> leave(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 7));
  }

  Future<void> pumpPage(
    WidgetTester tester,
    DashboardPageView page, {
    Size canvas = const Size(640, 400),
    Brightness brightness = Brightness.light,
    AppAccent accent = AppAccent.blue,
    String language = 'en',
  }) {
    home.dashboard.page = page;

    return pump(
      tester,
      page is CardsPageView
          ? CardsPage(page: page)
          : TilesPage(page: page as TilesPageView),
      canvas: canvas,
      brightness: brightness,
      accent: accent,
      language: language,
    );
  }

  /// One tile of [size] design px, as a grid would hold it.
  Future<void> pumpTile(
    WidgetTester tester,
    TileView view, {
    Size size = const Size(200, 64),
    String language = 'en',
  }) => pump(
    tester,
    Scaffold(
      body: Align(
        alignment: Alignment.topLeft,
        child: SizedBox.fromSize(size: size, child: buildTileWidget(view)),
      ),
    ),
    language: language,
  );

  TileView sceneTile(String name, {int cols = 1, int col = 1, int row = 1}) =>
      tile(
        tilesSceneType,
        cols: cols,
        col: col,
        row: row,
        more: {'scene': idOf(name)},
      );

  Material surface(WidgetTester tester, Finder of) => tester.widget<Material>(
    find
        .descendant(
          of: find.descendant(
            of: of,
            matching: find.byType(TileSurface),
            matchRoot: true,
          ),
          matching: find.byType(Material),
        )
        .first,
  );

  group('Pages', () {
    TilesPageView everything() {
      home
        ..scene('Movie')
        ..scene('Good night', active: true);
      final sensor = [
        deviceValue('Room sensor', 'temperature'),
        deviceValue('Room sensor', 'humidity'),
      ];

      return tilesPage(
        [
          tile(tilesTimeType, cols: 2, rows: 2),
          tile(tilesWeatherDayType, col: 3, cols: 2, rows: 2),
          tile(tilesTimeType, row: 3),
          tile(tilesWeatherDayType, row: 3, col: 2),
          deviceTile('Fan', row: 3, col: 3),
          sceneTile('Movie', row: 3, col: 4),
          deviceTile(
            'Floor lamp',
            row: 4,
            cols: 2,
            sources: [deviceValue('Floor lamp', 'lamp level')],
          ),
          sceneTile('Good night', row: 4, col: 3, cols: 2),
          deviceTile('Room sensor', row: 5, cols: 2, rows: 2, sources: sensor),
          deviceTile('Desk lamp', row: 5, col: 3, cols: 2),
          deviceTile('Gone', row: 6, col: 3, cols: 2),
          tile(tilesWeatherForecastType, row: 7, cols: 4),
          tile(tilesTimeType, row: 8, cols: 2),
          tile(tilesWeatherDayType, row: 8, col: 3, cols: 2),
          tile(tilesWeatherForecastType, row: 9, cols: 4, rows: 2),
        ],
        rows: 10,
        cols: 4,
        title: 'A dashboard with a rather long name',
        sources: [
          weatherValue('temperature'),
          deviceValue('Room sensor', 'humidity'),
          weatherValue('weather_description'),
        ],
      );
    }

    void inside(WidgetTester tester, Size canvas) {
      expect(tester.takeException(), isNull);
      for (final element in find.byType(TileSurface).evaluate()) {
        final rect = tester.getRect(find.byWidget(element.widget));
        expect(rect.left, greaterThanOrEqualTo(0));
        expect(rect.right, lessThanOrEqualTo(canvas.width));
      }
    }

    for (final MapEntry(key: name, value: canvas) in _canvases.entries) {
      for (final (language, brightness, accent) in [
        ('en', Brightness.light, AppAccent.blue),
        ('en', Brightness.dark, AppAccent.sand),
        ('cs', Brightness.light, AppAccent.terracotta),
        ('de', Brightness.light, AppAccent.blue),
        ('es', Brightness.light, AppAccent.blue),
        ('pl', Brightness.light, AppAccent.blue),
        ('sk', Brightness.dark, AppAccent.blue),
      ]) {
        testWidgets('fit $name in $language, ${brightness.name}', (
          tester,
        ) async {
          final page = everything();
          await pumpPage(
            tester,
            page,
            canvas: canvas,
            language: language,
            brightness: brightness,
            accent: accent,
          );
          expect(find.byType(TileSurface), findsNWidgets(page.tiles.length));
          inside(tester, canvas);

          await pumpPage(
            tester,
            cardsPage([
              card('All of them', page.tiles, cols: 4),
            ], sources: page.dataSources),
            canvas: canvas,
            language: language,
            brightness: brightness,
            accent: accent,
          );
          inside(tester, canvas);
          await leave(tester);
        });
      }
    }

    testWidgets('keep the page padding and the gap of the size class', (
      tester,
    ) async {
      final page = tilesPage(
        [deviceTile('Fan'), deviceTile('TV', col: 2)],
        rows: 2,
        cols: 2,
      );
      await pumpPage(tester, page, canvas: const Size(960, 540));

      final fan = tester.getRect(find.byType(TileSurface).first);
      final tv = tester.getRect(find.byType(TileSurface).last);
      expect(fan.left, 12);
      expect(tv.left - fan.right, 12);
      expect(tv.right, 948);
      expect(fan.top, tester.getRect(find.byType(PageHeader)).bottom);
      expect(fan.height, closeTo((540 - fan.top - 12 - 12) / 2, 0.01));
    });

    testWidgets('without the top bar the tiles start at the padding', (
      tester,
    ) async {
      await pumpPage(
        tester,
        tilesPage([deviceTile('Fan')], rows: 1, cols: 1, topBar: false),
      );
      expect(find.byType(PageHeader), findsNothing);
      expect(
        tester.getRect(find.byType(TileSurface)),
        const Rect.fromLTRB(8, 8, 632, 392),
      );
    });

    testWidgets('a target tile size divides the whole page', (tester) async {
      await pumpPage(
        tester,
        tilesPage(
          [deviceTile('Fan'), deviceTile('TV', col: 7)],
          tileSize: 100,
          topBar: false,
        ),
      );
      // 624 px of 100 px tiles are six columns, the seventh is not drawn.
      expect(find.text('TV'), findsNothing);
      expect(
        tester.getSize(find.byType(TileSurface)),
        within<Size>(
          distance: 0.01,
          from: const Size((624 - 5 * 8) / 6, (384 - 2 * 8) / 3),
        ),
      );
    });

    testWidgets('a tile that reaches past the grid ends at its edge', (
      tester,
    ) async {
      final page = [deviceTile('Fan', col: 2, cols: 3, rows: 5)];
      for (final view in [
        tilesPage(page, rows: 2, cols: 2),
        tilesPage(page, tileSize: 200),
      ]) {
        await pumpPage(tester, view);
        final rect = tester.getRect(find.byType(TileSurface));
        expect(rect.right, 632);
        expect(rect.bottom, 392);
      }
    });

    testWidgets('header pills that do not fit are left out whole', (
      tester,
    ) async {
      await pumpPage(
        tester,
        tilesPage(
          [deviceTile('Fan')],
          rows: 1,
          cols: 1,
          sources: [
            weatherValue('temperature'),
            deviceValue('Room sensor', 'humidity'),
            weatherValue('pressure'),
          ],
        ),
        canvas: const Size(300, 300),
      );

      final header = tester.getRect(find.byType(PageHeader));
      final pills = [
        for (final element in find.byType(DataSourceValue).evaluate())
          tester.getRect(find.byWidget(element.widget)),
      ];
      expect(pills.first.height, 28);
      expect(pills[1].top, pills.first.top);
      expect(pills[1].right, lessThanOrEqualTo(300 - 6));
      // The third is on a second line, below the clip.
      expect(pills[2].top, greaterThanOrEqualTo(pills.first.bottom));
      expect(header.height, lessThan(60));
      expect(find.text('6.4°'), findsOneWidget);
      expect(find.text('46 %'), findsOneWidget);
      expect(find.byIcon(MdiIcons.waterPercent), findsOneWidget);
    });

    testWidgets('empty, removed and filled again', (tester) async {
      await pumpPage(tester, tilesPage([]));
      expect(find.text('No tiles on this page yet'), findsOneWidget);
      expect(
        tester.widget<StateTemplate>(find.byType(StateTemplate)).state,
        AppScreenState.notConfigured,
      );
      expect(find.byType(PageHeader), findsOneWidget);

      home.dashboard
        ..page = null
        ..changed();
      await tester.pump();
      expect(find.text('This page no longer exists'), findsOneWidget);
      expect(
        tester.widget<StateTemplate>(find.byType(StateTemplate)).state,
        AppScreenState.error,
      );

      home.dashboard
        ..page = tilesPage([deviceTile('Fan')])
        ..changed();
      await tester.pump();
      expect(find.text('Fan'), findsOneWidget);

      await pumpPage(tester, cardsPage([]));
      expect(find.text('No cards on this page yet'), findsOneWidget);
      home.dashboard
        ..page = null
        ..changed();
      await tester.pump();
      expect(find.text('This page no longer exists'), findsOneWidget);
    });

    testWidgets('a card is as high as its tiles, on fill.light', (
      tester,
    ) async {
      await pumpPage(
        tester,
        cardsPage([
          card('Evening', [deviceTile('Fan'), deviceTile('TV', row: 2)]),
          card('Two rows', [deviceTile('Room sensor')], rows: 2, cols: 2),
          card('', []),
        ]),
        canvas: const Size(480, 400),
      );

      expect(find.text('EVENING'), findsOneWidget);
      final fan = find.ancestor(
        of: find.text('Fan'),
        matching: find.byType(TileSurface),
      );
      final sensor = find.ancestor(
        of: find.text('Room sensor'),
        matching: find.byType(TileSurface),
      );
      expect(tester.getSize(fan).height, 64);
      expect(tester.getSize(sensor).height, 64);
      expect(surface(tester, fan).color, AppNeutralPalette.light.fillLight);
      // Two rows of 64 with a gap of 8, then the next card's title.
      final next = tester.getRect(find.text('TWO ROWS'));
      expect(next.top, greaterThan(tester.getRect(fan).top + 64 + 8 + 64 + 8));
      expect(tester.takeException(), isNull);
    });

    testWidgets('a tile this panel does not know leaves the page usable', (
      tester,
    ) async {
      await pumpPage(
        tester,
        tilesPage([
          tile('tiles-from-an-extension', cols: 2),
          deviceTile('Fan', col: 3),
        ]),
      );
      expect(find.text('Unknown tile'), findsOneWidget);
      expect(find.text('tiles-from-an-extension'), findsOneWidget);
      expect(find.text('Fan'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('Device tile', () {
    testWidgets('the icon switches it, the body opens it', (tester) async {
      await pumpTile(tester, deviceTile('Floor lamp', cols: 2));

      final lights = AppTonePalette.of(ThemeData(brightness: Brightness.light), AppTone.lights);
      expect(surface(tester, find.byType(ButtonTileWidget)).color, lights.soft);
      expect(find.text('On'), findsOneWidget);

      await tester.tap(find.byKey(ButtonTileWidget.toggleKey));
      expect(home.devices.toggled, [idOf('Floor lamp')]);
      expect(routes.pushed, hasLength(1));

      await tester.tapAt(tester.getCenter(find.text('Floor lamp')));
      expect(routes.pushed.last.settings.name, '/device/${idOf('Floor lamp')}');
      expect(home.devices.toggled, hasLength(1));
      await leave(tester);
    });

    testWidgets('1 × 1: a tap switches it, press and hold opens it', (
      tester,
    ) async {
      await pumpTile(tester, deviceTile('Fan'), size: const Size(60, 60));

      await tester.tap(find.byType(ButtonTileWidget));
      expect(home.devices.toggled, [idOf('Fan')]);
      expect(routes.pushed, hasLength(1));

      await tester.longPress(find.byType(ButtonTileWidget));
      expect(routes.pushed.last.settings.name, '/device/${idOf('Fan')}');
      await leave(tester);
    });

    testWidgets('1 × 1 without a switch: a tap opens it', (tester) async {
      // Some devices report "on" without anything to switch.
      home.devices.switchless.add(idOf('Fan'));
      await pumpTile(tester, deviceTile('Fan'), size: const Size(60, 60));

      await tester.tap(find.byType(ButtonTileWidget));
      expect(home.devices.toggled, isEmpty);
      expect(routes.pushed.last.settings.name, '/device/${idOf('Fan')}');
      await leave(tester);
    });

    testWidgets('says so when the switch did not work', (tester) async {
      home.devices.answer = () async => false;
      await pumpTile(tester, deviceTile('Fan', cols: 2));
      await tester.tap(find.byKey(ButtonTileWidget.toggleKey));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('Action could not be processed'), findsOneWidget);
      await leave(tester);
    });

    testWidgets('a sensor shows its readings and has no switch', (
      tester,
    ) async {
      final sources = [
        deviceValue('Room sensor', 'temperature'),
        deviceValue('Room sensor', 'humidity'),
      ];
      await pumpTile(
        tester,
        deviceTile('Room sensor', cols: 2, sources: sources),
      );
      expect(find.byKey(ButtonTileWidget.toggleKey), findsNothing);
      expect(find.text('Reporting'), findsNothing);
      expect(find.text('21.4 °C'), findsOneWidget);
      expect(find.text('46 %'), findsOneWidget);
      expect(
        tester.widgetList<Icon>(find.byType(Icon)).single.color,
        AppTonePalette.of(ThemeData(brightness: Brightness.light), AppTone.sensors).text,
      );

      // Two rows: large, both of them.
      await pumpTile(
        tester,
        deviceTile('Room sensor', cols: 2, rows: 2, sources: sources),
        size: const Size(130, 130),
      );
      final box = tester.getRect(find.byType(ButtonTileWidget));
      for (final text in ['21.4 °C', '46 %']) {
        final rect = tester.getRect(find.text(text));
        expect(rect.bottom, lessThanOrEqualTo(box.bottom));
        expect(rect.top, greaterThan(80));
      }

      await pumpTile(tester, deviceTile('Room sensor', cols: 2));
      expect(find.text('Reporting'), findsOneWidget);
    });

    testWidgets('does not say "On" twice', (tester) async {
      home.devices.put(
        SwitchDevice(
          'Plug',
          category: DevicesModuleDeviceCategory.outlet,
          on: true,
          channels: [
            reading('plug on', Ch.outlet, Prop.valueOn, true),
            reading('plug power', Ch.electricalPower, Prop.power, 42, 'W'),
          ],
        ),
      );
      await pumpTile(
        tester,
        deviceTile(
          'Plug',
          cols: 2,
          sources: [
            deviceValue('Plug', 'plug on'),
            deviceValue('Plug', 'plug power'),
          ],
        ),
      );
      expect(find.text('On'), findsOneWidget);
      expect(find.textContaining('W'), findsOneWidget);
      // Of no domain: the accent.
      expect(
        surface(tester, find.byType(ButtonTileWidget)).color,
        AppAccentPalette.of(AppAccent.blue, Brightness.light).soft,
      );
    });

    testWidgets('one light of several says its own state', (tester) async {
      Future<void> show({required bool on, required List<bool> lights}) async {
        home.devices.put(
          SwitchDevice(
            'Lamp',
            category: DevicesModuleDeviceCategory.lighting,
            on: on,
            channels: [
              for (final (index, light) in lights.indexed)
                reading('light $index', Ch.light, Prop.valueOn, light),
            ],
          ),
        );
        await pumpTile(
          tester,
          deviceTile(
            'Lamp',
            cols: 2,
            sources: [deviceValue('Lamp', 'light 0')],
          ),
        );
      }

      await show(on: true, lights: [false, true]);
      expect(find.text('On'), findsOneWidget);
      expect(find.text('Off'), findsOneWidget);

      // The same word, but about that light.
      await show(on: true, lights: [true, true]);
      expect(find.text('On'), findsNWidgets(2));

      // The only one, but the device's state is another one.
      await show(on: false, lights: [true]);
      expect(find.text('Off'), findsOneWidget);
      expect(find.text('On'), findsOneWidget);

      await show(on: true, lights: [true]);
      expect(find.text('On'), findsOneWidget);

      // Not reported yet: the light says so, whatever the device shows.
      home.devices.put(
        SwitchDevice(
          'Lamp',
          category: DevicesModuleDeviceCategory.lighting,
          on: false,
          channels: [reading('light 0', Ch.light, Prop.valueOn, null)],
        ),
      );
      await tester.pump();
      expect(find.text('Off'), findsOneWidget);
      expect(find.text('N/A'), findsOneWidget);
    });

    testWidgets('offline: no old readings, no switch, a tap opens it', (
      tester,
    ) async {
      home.devices.put(
        SwitchDevice(
          'Lamp',
          category: DevicesModuleDeviceCategory.lighting,
          on: true,
          isOnline: false,
          channels: [reading('level', Ch.light, Prop.brightness, 60, '%')],
        ),
      );
      await pumpTile(
        tester,
        deviceTile('Lamp', cols: 2, sources: [deviceValue('Lamp', 'level')]),
      );
      expect(find.text('Offline'), findsOneWidget);
      expect(find.text('60 %'), findsNothing);
      expect(find.byIcon(MdiIcons.alert), findsOneWidget);
      await tester.tapAt(const Offset(12, 32));
      expect(home.devices.toggled, isEmpty);
      expect(routes.pushed.last.settings.name, '/device/${idOf('Lamp')}');
      await leave(tester);
    });

    testWidgets('loading until the devices are read, then not found', (
      tester,
    ) async {
      home.devices.loaded = false;
      await pumpTile(tester, deviceTile('Gone', cols: 2));
      expect(find.text('Loading'), findsOneWidget);

      home.devices
        ..loaded = true
        ..changed();
      await tester.pump();
      expect(find.text('Device not found'), findsOneWidget);
      expect(find.text('Check it in the admin app'), findsOneWidget);
      await tester.tap(find.byType(ButtonTileWidget), warnIfMissed: false);
      expect(routes.pushed, hasLength(1));
    });
  });

  group('Scene tile', () {
    test('reads what the gateway sends', () {
      // `tiles-scene` with a scene and an icon, nothing else.
      expect(tilesSceneType, 'tiles-scene');
      final view = tile(
        'tiles-scene',
        more: {'scene': idOf('Movie'), 'icon': null},
      );
      expect(view, isA<SceneTileView>());
      expect((view as SceneTileView).scene, idOf('Movie'));
      expect(view.icon, isNull);
    });

    testWidgets('a tap runs its scene, once', (tester) async {
      home.scene('Movie');
      final answer = Completer<IntentResult>();
      home.intents.answer = () => answer.future;
      await pumpTile(tester, sceneTile('Movie', cols: 2));
      expect(find.text('Run'), findsOneWidget);

      await tester.tap(find.byType(ButtonTileWidget));
      await tester.pump();
      expect(find.text('Running…'), findsOneWidget);
      await tester.tap(find.byType(ButtonTileWidget));
      expect(home.intents.ran, [idOf('Movie')]);

      answer.complete(IntentResult.success(IntentType.activateScene));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('Scene activated'), findsOneWidget);
      expect(find.text('Run'), findsOneWidget);

      await tester.tap(find.byType(ButtonTileWidget));
      expect(home.intents.ran, hasLength(2));
      await leave(tester);
    });

    testWidgets('given another scene while one runs, it starts afresh', (
      tester,
    ) async {
      home
        ..scene('Movie')
        ..scene('Night');
      final movie = Completer<IntentResult>();
      home.intents.answer = () => movie.future;
      await pumpTile(tester, sceneTile('Movie', cols: 2));
      await tester.tap(find.byType(ButtonTileWidget));
      await tester.pump();
      expect(find.text('Running…'), findsOneWidget);

      // The admin app put another scene on the tile.
      await pumpTile(tester, sceneTile('Night', cols: 2));
      expect(find.text('Run'), findsOneWidget);
      final night = Completer<IntentResult>();
      home.intents.answer = () => night.future;
      await tester.tap(find.byType(ButtonTileWidget));
      await tester.pump();
      expect(home.intents.ran, [idOf('Movie'), idOf('Night')]);

      // The first scene's answer says nothing about the second one.
      movie.complete(IntentResult.success(IntentType.activateScene));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('Scene activated'), findsNothing);
      expect(find.text('Running…'), findsOneWidget);

      night.complete(IntentResult.success(IntentType.activateScene));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text('Scene activated'), findsOneWidget);
      await leave(tester);
    });

    for (final (name, answer, message) in [
      (
        'partly',
        () async => IntentResult.partialSuccess(
          IntentType.activateScene,
          message: 'One light did not answer',
        ),
        'One light did not answer',
      ),
      (
        'not at all',
        () async => IntentResult.failure(
          IntentType.activateScene,
          message: 'Failed to activate scene',
        ),
        'Failed to activate scene',
      ),
      (
        'with an exception',
        () async => throw StateError('gone'),
        'Action could not be processed',
      ),
    ]) {
      testWidgets('a scene that ran $name says so', (tester) async {
        home.scene('Movie');
        home.intents.answer = answer;
        await pumpTile(tester, sceneTile('Movie', cols: 2));
        await tester.tap(find.byType(ButtonTileWidget));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
        expect(find.text(message), findsOneWidget);
        expect(find.text('Run'), findsOneWidget);
        await leave(tester);
      });
    }

    testWidgets('takes the accent while the home is as it sets it', (
      tester,
    ) async {
      home.scene('Movie');
      await pumpTile(tester, sceneTile('Movie', cols: 2));
      final accent = AppAccentPalette.of(AppAccent.blue, Brightness.light);
      Material card() => surface(tester, find.byType(ButtonTileWidget));
      Color? border() => (card().shape! as RoundedRectangleBorder).side.color;

      expect(card().color, AppNeutralPalette.light.surfaceCard);
      expect(
        tester.widgetList<Icon>(find.byType(Icon)).single.color,
        AppNeutralPalette.light.textPrimary,
      );

      home.switchFor('Movie', on: true);
      await tester.pump();
      expect(find.text('Active'), findsOneWidget);
      expect(card().color, accent.soft);
      expect(border(), accent.text);
      expect(
        tester.widgetList<Icon>(find.byType(Icon)).single.color,
        accent.text,
      );

      // Changed by hand: no longer what the scene set.
      home.switchFor('Movie', on: false);
      await tester.pump();
      expect(find.text('Run'), findsOneWidget);
      expect(card().color, AppNeutralPalette.light.surfaceCard);
    });

    testWidgets('a scene that is gone or turned off does not run', (
      tester,
    ) async {
      await pumpTile(tester, sceneTile('Gone', cols: 2));
      expect(find.text('Scene not found'), findsOneWidget);
      await tester.tap(find.byType(ButtonTileWidget), warnIfMissed: false);

      home.scene('Off', enabled: false, active: true);
      await pumpTile(tester, sceneTile('Off', cols: 2));
      expect(find.text('Turned off'), findsOneWidget);
      await tester.tap(find.byType(ButtonTileWidget), warnIfMissed: false);
      expect(home.intents.ran, isEmpty);
    });

    testWidgets('reads as "Run scene" with its state', (tester) async {
      final handle = tester.ensureSemantics();
      home.scene('Movie', active: true);
      await pumpTile(tester, sceneTile('Movie'), size: const Size(60, 60));
      expect(find.bySemanticsLabel('Run scene Movie, Active'), findsOneWidget);
      handle.dispose();
    });

    test('is active only when all it sets holds', () {
      SceneView with_(List<(String, Object?)> actions) => SceneView(
        model: home.scene('Movie').model,
        actions: [
          for (final (name, value) in actions)
            home.switchOn(name, value: value),
        ],
      );
      bool active(List<(String, Object?)> actions) =>
          isSceneActive(with_(actions), home.devices);
      void level(String name, Object? value) => home.devices.put(
        SwitchDevice(
          '$name switch',
          category: DevicesModuleDeviceCategory.lighting,
          channels: [reading('$name on', Ch.light, Prop.brightness, value)],
        ),
      );

      level('one', 60);
      level('two', 30.4);
      level('silent', null);

      expect(active([]), isFalse);
      expect(active([('one', 60)]), isTrue);
      expect(active([('one', 60), ('two', 30)]), isFalse);
      expect(active([('one', 60), ('two', 30.4)]), isTrue);
      expect(active([('silent', 60)]), isFalse);
      expect(active([('nobody', 60)]), isFalse);
      // The later of two actions for one property counts.
      expect(active([('one', 10), ('one', 60)]), isTrue);
      expect(active([('one', 60), ('one', 10)]), isFalse);
      // The gateway sends some numbers as text.
      expect(active([('one', '60')]), isTrue);

      // What an offline device last said is no proof.
      home.devices.put(
        SwitchDevice(
          'one switch',
          category: DevicesModuleDeviceCategory.lighting,
          isOnline: false,
          channels: [reading('one on', Ch.light, Prop.brightness, 60)],
        ),
      );
      expect(active([('one', 60)]), isFalse);
    });

    test('is not active on part of the evidence', () {
      home.switchFor('Movie', on: true);
      final action = home.switchOn('Movie');
      SceneView withIds(List<String> ids) => SceneView(
        model: SceneModel(
          id: idOf('Movie'),
          category: ScenesModuleDataSceneCategory.generic,
          name: 'Movie',
          order: 0,
          enabled: true,
          triggerable: true,
          editable: true,
          actions: ids,
        ),
        actions: [action],
      );

      expect(isSceneActive(withIds([action.id]), home.devices), isTrue);
      // An action the panel has not read may not hold.
      expect(
        isSceneActive(withIds([action.id, idOf('unread')]), home.devices),
        isFalse,
      );
    });

    test('compares text as text', () {
      void mode(Object value) => home.devices.put(
        SwitchDevice(
          'mode switch',
          category: DevicesModuleDeviceCategory.airConditioner,
          channels: [
            GenericChannelView(
              id: idOf('mode on channel'),
              type: 'test',
              category: Ch.cooler,
              device: idOf('mode switch'),
              properties: [
                ChannelPropertyView(
                  id: idOf('mode on property'),
                  type: 'test',
                  channel: idOf('mode on channel'),
                  category: Prop.mode,
                  permission: const [DevicesModulePermissionType.rw],
                  dataType: DevicesModuleDataType.valueEnum,
                  valueState: PropertyValueState(
                    value: ValueType.fromJson(value),
                  ),
                ),
              ],
            ),
          ],
        ),
      );
      bool active(Object target) => isSceneActive(
        SceneView(
          model: home.scene('Movie').model,
          actions: [home.switchOn('mode', value: target)],
        ),
        home.devices,
      );

      mode('01');
      expect(active('1'), isFalse);
      expect(active('01'), isTrue);
      mode('auto');
      expect(active('auto'), isTrue);
    });
  });

  group('Clock tile', () {
    testWidgets(
      'a hidden clock requests no frames and samples settings on return',
      (tester) async {
        final visible = ValueNotifier(true);
        final clock = buildTileWidget(tile(tilesTimeType, cols: 2));
        await pump(
          tester,
          Scaffold(
            body: ValueListenableBuilder<bool>(
              valueListenable: visible,
              builder: (_, enabled, child) =>
                  TickerMode(enabled: enabled, child: child!),
              child: SizedBox(width: 200, height: 64, child: clock),
            ),
          ),
        );
        await tester.pumpAndSettle();
        visible.value = false;
        await tester.pumpAndSettle();
        home.system.format = TimeFormat.twelveHour;
        var frame = false;
        tester.binding.addPostFrameCallback((_) => frame = true);
        await tester.pump(const Duration(minutes: 2));
        expect(frame, isFalse);
        visible.value = true;
        await tester.pump();
        expect(find.textContaining(RegExp('AM|PM')), findsOneWidget);
        await leave(tester);
        visible.dispose();
      },
    );

    testWidgets('follows the 12 or 24 hour setting', (tester) async {
      final clock = RegExp(r'^\d\d:\d\d$');
      await pumpTile(tester, tile(tilesTimeType, cols: 2));
      expect(find.textContaining(clock), findsOneWidget);
      expect(find.textContaining(RegExp('AM|PM')), findsNothing);

      home.system.format = TimeFormat.twelveHour;
      await pumpTile(tester, tile(tilesTimeType, cols: 2));
      await tester.pump(const Duration(seconds: 1));
      expect(find.textContaining(RegExp(r'^\d{1,2}:\d\d$')), findsOneWidget);
      expect(find.textContaining(RegExp(r'^(AM|PM)$')), findsOneWidget);
      await leave(tester);
    });

    testWidgets('has the date from two rows up, in the language', (
      tester,
    ) async {
      // Any day: the test may run over midnight.
      final date = find.textContaining(RegExp(r'\d{1,2}\. (?!\d)'));
      await pumpTile(
        tester,
        tile(tilesTimeType, cols: 2, rows: 2),
        size: const Size(240, 160),
        language: 'cs',
      );
      expect(date, findsOneWidget);

      await pumpTile(tester, tile(tilesTimeType, cols: 2), language: 'cs');
      expect(date, findsNothing);
      await leave(tester);
    });
  });

  group('Weather tiles', () {
    testWidgets('show the temperature in the unit of the panel', (
      tester,
    ) async {
      await pumpTile(tester, tile(tilesWeatherDayType, cols: 2));
      expect(find.text('6.4°'), findsOneWidget);
      expect(find.text('Few clouds'), findsOneWidget);

      home.display.unit = TemperatureUnit.fahrenheit;
      home.weather.changed();
      await tester.pump();
      expect(find.text('43.5°'), findsOneWidget);

      await pumpTile(
        tester,
        tile(tilesWeatherDayType, cols: 2, rows: 2),
        size: const Size(180, 180),
      );
      expect(find.text('High 47° · low 34°'), findsOneWidget);
    });

    testWidgets('a tall row keeps room for the gap before the condition', (
      tester,
    ) async {
      // The temperature grows with the height and fills the row.
      await pumpTile(
        tester,
        tile(tilesWeatherDayType, cols: 2),
        size: const Size(160, 500),
      );
      expect(tester.takeException(), isNull);
      expect(find.text('6.4°'), findsOneWidget);
    });

    testWidgets('open the weather page', (tester) async {
      for (final (type, widget) in [
        (tilesWeatherDayType, WeatherTileWidget),
        (tilesWeatherForecastType, ForecastTileWidget),
      ]) {
        await pumpTile(tester, tile(type, cols: 4));
        final before = routes.pushed.length;
        await tester.tap(find.byType(widget));
        expect(routes.pushed, hasLength(before + 1));
        // The page itself needs more than these tiles do.
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      }
    });

    testWidgets('say when there is no weather', (tester) async {
      home.weather
        ..current = null
        ..days = [];
      for (final (type, configured) in [
        (tilesWeatherDayType, true),
        (tilesWeatherDayType, false),
        (tilesWeatherForecastType, true),
        (tilesWeatherForecastType, false),
      ]) {
        home.weather.configured = configured;
        await pumpTile(tester, tile(type, cols: 2));
        // Only without a location is there something to do in the admin app.
        final (texts, others) = (
          ['Not configured', 'Check it in the admin app'],
          ['No weather data'],
        );
        for (final text in configured ? others : texts) {
          expect(find.text(text), findsOneWidget);
        }
        for (final text in configured ? texts : others) {
          expect(find.text(text), findsNothing);
        }
        final before = routes.pushed.length;
        await tester.tap(find.byType(ButtonTileWidget), warnIfMissed: false);
        expect(routes.pushed, hasLength(before));
      }
    });

    testWidgets('a day a column, as many as fit', (tester) async {
      Finder days() => find.textContaining(RegExp('^(Sun|Mon|Tue|Wed|Thu)'));
      for (final (cols, width, count) in [
        (4, 300.0, 4),
        (2, 110.0, 2),
        (6, 500.0, 5),
        (1, 50.0, 1),
      ]) {
        await pumpTile(
          tester,
          tile(tilesWeatherForecastType, cols: cols),
          size: Size(width, 60),
        );
        expect(days(), findsNWidgets(count), reason: '$cols columns');
      }
    });

    testWidgets('a day says its weather and its unit', (tester) async {
      final semantics = tester.ensureSemantics();
      home.weather.days = [weatherDay(0, day: 8.2, night: 1.1)];
      await pumpTile(tester, tile(tilesWeatherForecastType, cols: 4));
      String spoken() =>
          tester.getSemantics(find.byType(ForecastTileWidget)).label;
      expect(spoken(), matches(RegExp(r'day, Few clouds, 8 °C, 1 °C$')));

      home.display.unit = TemperatureUnit.fahrenheit;
      home.weather.changed();
      await tester.pump();
      expect(spoken(), endsWith('Few clouds, 47 °F, 34 °F'));
      semantics.dispose();
    });

    testWidgets('fall back to the morning and the evening', (tester) async {
      home.weather.days = [weatherDay(0, day: 8.2, night: 1.1), weatherDay(1)];
      await pumpTile(tester, tile(tilesWeatherForecastType, cols: 4));
      expect(find.text('8° 1°'), findsOneWidget);
      expect(find.text('– –'), findsOneWidget);

      home.weather.days = [weatherDay(0, morning: 4.4, evening: 2.6)];
      home.weather.changed();
      await tester.pump();
      expect(find.text('4° 3°'), findsOneWidget);
    });
  });

  group('Data sources', () {
    Future<void> pumpPills(WidgetTester tester, List<Widget> pills) => pump(
      tester,
      Scaffold(
        body: DataSourceChips(child: Wrap(children: pills)),
      ),
    );

    testWidgets('read the weather with units', (tester) async {
      final page = tilesPage(
        [deviceTile('Fan')],
        sources: [
          weatherValue('temperature_min'),
          weatherValue('temperature_max'),
          weatherValue('humidity'),
          weatherValue('wind_speed'),
        ],
      );
      await pumpPage(tester, page, canvas: const Size(960, 540));
      for (final text in ['1.2°', '8.1°', '46 %', '3.5 m/s']) {
        expect(find.text(text), findsOneWidget, reason: text);
      }

      await pumpPage(
        tester,
        tilesPage(
          [deviceTile('Fan')],
          sources: [
            forecastValue('temperature_max', offset: 1),
            // Past the last day there is.
            forecastValue('temperature_max', offset: 9),
            weatherValue('temperature', unit: 'K'),
          ],
        ),
        canvas: const Size(960, 540),
      );
      expect(find.text('6.0°'), findsOneWidget);
      expect(find.text('N/A'), findsOneWidget);
      expect(find.text('6.4 K'), findsOneWidget);
    });

    testWidgets('a removed device is not loading for ever', (tester) async {
      home.devices.loaded = false;
      await pumpPage(
        tester,
        tilesPage([deviceTile('Fan')], sources: [deviceValue('Gone', 'x')]),
      );
      expect(find.text('Loading'), findsOneWidget);

      home.devices
        ..loaded = true
        ..changed();
      await tester.pump();
      expect(find.text('Loading'), findsNothing);
      expect(find.text('N/A'), findsOneWidget);
    });

    testWidgets('an icon alone is a reading too', (tester) async {
      await pumpPills(tester, [
        DataSourceValue(icon: MdiIcons.weatherSunny, value: '', unit: '°'),
      ]);
      expect(find.byIcon(MdiIcons.weatherSunny), findsOneWidget);
      expect(find.byType(Text), findsNothing);

      // On a tile the icon shows only when it was chosen, or is all there is.
      Future<void> onTile(DataSourceValue value) =>
          pump(tester, Scaffold(body: Center(child: value)));
      await onTile(DataSourceValue(icon: MdiIcons.weatherSunny, value: ''));
      expect(find.byIcon(MdiIcons.weatherSunny), findsOneWidget);
      await onTile(
        DataSourceValue(icon: MdiIcons.thermometer, value: '6', unit: '°'),
      );
      expect(find.byIcon(MdiIcons.thermometer), findsNothing);
      await onTile(
        DataSourceValue(
          icon: MdiIcons.thermometer,
          value: '6',
          unit: '°',
          hasOwnIcon: true,
        ),
      );
      expect(find.byIcon(MdiIcons.thermometer), findsOneWidget);
    });
  });
}
