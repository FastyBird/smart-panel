import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/models/intent_result.dart';
import 'package:fastybird_smart_panel/modules/deck/types/intent_type.dart';
import 'package:fastybird_smart_panel/modules/deck/types/navigate_event.dart';
import 'package:fastybird_smart_panel/modules/deck/types/system_view_type.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/spaces/export.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/system_pages/room_overview.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/room_domain_card.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/room_overview_pills.dart';
import 'package:fastybird_smart_panel/plugins/spaces-synthetic-master/presentation/system_pages/master_overview.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

import 'master_fixtures.dart';

final AppLocalizations _l10n = AppLocalizationsEn();

const _xs = Size(400, 240);
const _square = Size(240, 240);
const _mPlus = Size(640, 400);

ClimateStateModel _climate(
  double? temperature, {
  ClimateTemperatureContribution? contribution,
}) => ClimateStateModel(
  spaceId: 'room',
  hasClimate: true,
  currentTemperature: temperature,
  temperatureContribution: contribution,
  minSetpoint: 5,
  maxSetpoint: 35,
  supportsHeating: true,
  supportsCooling: false,
  isHeating: false,
  isCooling: false,
  isMixed: false,
  devicesCount: 1,
);

Finder _room(String name) => find.byKey(ValueKey('room-${idOf(name)}'));

Finder _inRoom(String room, String text) =>
    find.descendant(of: _room(room), matching: find.text(text));

void main() {
  late MasterHome home;

  setUpAll(() async {
    // The test font is far wider than the panel's own.
    for (final (family, files) in const [
      ('Roboto', ['Roboto-Regular', 'Roboto-Medium', 'Roboto-Bold']),
      (
        AppNumeralFont.family,
        ['BarlowSemiCondensed-Light', 'BarlowSemiCondensed-Medium'],
      ),
    ]) {
      final font = FontLoader(family);
      for (final file in files) {
        font.addFont(rootBundle.load('assets/fonts/$file.ttf'));
      }
      await font.load();
    }
  });

  setUp(() {
    home = MasterHome()
      ..fill()
      ..register();
  });

  tearDown(() async {
    Toast.dismiss();
    await locator.reset();
    home.dispose();
  });

  Future<void> mount(
    WidgetTester tester,
    Size size, {
    String language = 'en',
    bool dark = false,
    double textScale = 1,
  }) async {
    if (locator.isRegistered<ScreenService>()) {
      await locator.unregister<ScreenService>();
    }
    // One design px is one logical px at DPR 2 and density 1.0.
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
      dispose: (s) => s.dispose(),
    );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<EnergyRepository>.value(value: home.energy),
          // As the app provides it, for a room's domain view.
          ChangeNotifierProvider<DevicesService>.value(value: home.devices),
        ],
        child: MaterialApp(
          key: UniqueKey(),
          theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: Locale(language),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: const MasterOverviewPage(
            viewItem: SystemViewItem(
              id: 'system-view-master',
              viewType: SystemViewType.master,
              title: 'Home',
            ),
          ),
        ),
      ),
    );
    await tester.pump();
  }

  /// Lets the timers of a toast or a pushed room end.
  Future<void> unmount(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 7));
  }

  group('a room\'s temperature', () {
    test('is what its climate says', () {
      expect(
        masterRoomTemperature(_climate(21.5), [thermometer('a', 18)]),
        21.5,
      );
    });

    test('is unknown while the climate\'s sensors are unavailable', () {
      expect(
        masterRoomTemperature(
          _climate(
            21.5,
            contribution: const ClimateTemperatureContribution(
              status: 'unavailable',
            ),
          ),
          [thermometer('a', 18)],
        ),
        isNull,
      );
    });

    test('without climate is the first reading of a device online', () {
      expect(
        masterRoomTemperature(null, [
          thermometer('offline', 5, online: false),
          thermometer('silent', null),
          thermometer('a', 18.4),
          thermometer('b', 25),
        ]),
        18.4,
      );
    });

    test('is never the one a heater is set to', () {
      expect(masterRoomTemperature(null, [heater('a', 24)]), isNull);
      expect(
        masterRoomTemperature(null, [heater('a', 24), thermometer('b', 19)]),
        19,
      );
    });
  });

  testWidgets('counts the devices that are online and follows changes', (
    tester,
  ) async {
    await mount(tester, _mPlus);

    expect(find.text('8 rooms · 31 of 32 devices online'), findsOneWidget);
    expect(find.text('31/32'), findsOneWidget);
    expect(_inRoom('kitchen', '4/5 online'), findsOneWidget);
    expect(
      find.descendant(
        of: _room('kitchen'),
        matching: find.byIcon(MdiIcons.alertOutline),
      ),
      findsOneWidget,
    );
    expect(
      find.descendant(
        of: _room('living'),
        matching: find.byIcon(MdiIcons.alertOutline),
      ),
      findsNothing,
    );

    home.devices
      ..byRoom[idOf('garage')] = [
        thermometer('garage-0', 11.2),
        simpleDevice('garage-1', online: false),
      ]
      ..changed();
    await tester.pump();

    expect(find.text('30/32'), findsOneWidget);
    expect(_inRoom('garage', '1/2 online'), findsOneWidget);
    expect(_inRoom('garage', '11.2°'), findsOneWidget);
  });

  testWidgets('a new room, scene and climate reading show at once', (
    tester,
  ) async {
    await mount(tester, _mPlus);

    home.spaces
      ..all = [...home.spaces.all, space('attic', 'Attic')]
      ..climate = {idOf('living'): _climate(23.7)}
      ..changed();
    home.scenes
      ..runnable = [scene('new', 'Reading')]
      ..changed();
    await tester.pump();

    expect(find.text('9'), findsOneWidget);
    expect(_inRoom('living', '23.7°'), findsOneWidget);
    expect(find.byType(RoomScenePill), findsOneWidget);
    expect(find.text('Reading'), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('Attic'),
      50,
      scrollable: find.byType(Scrollable).last,
    );
    // No devices is not "0 of 0 online".
    expect(
      _inRoom('attic', _l10n.room_overview_device_count(0)),
      findsOneWidget,
    );
  });

  test('one device is not "1 of 1 devices"', () {
    for (final (language, one, two) in const [
      ('en', '1 of 1 device online', '1 of 2 devices online'),
      ('cs', 'Online 1 z 1 zařízení', 'Online 1 z 2 zařízení'),
      ('de', '1 von 1 Gerät online', '1 von 2 Geräten online'),
      ('es', '1 de 1 dispositivo en línea', '1 de 2 dispositivos en línea'),
      ('pl', 'Online: 1 z 1 urządzenia', 'Online: 1 z 2 urządzeń'),
      ('sk', 'Online 1 z 1 zariadenia', 'Online 1 z 2 zariadení'),
    ]) {
      final l10n = lookupAppLocalizations(Locale(language));
      expect(l10n.master_devices_online_of(1, 1), one);
      expect(l10n.master_devices_online_of(1, 2), two);
    }
  });

  testWidgets('rooms stand side by side only where each has its width', (
    tester,
  ) async {
    // 12 of the width is the page's padding; two rows and a gap need 380.
    for (final (width, beside) in const [(391.0, false), (392.0, true)]) {
      await mount(tester, Size(width, 240));

      final living = tester.getRect(_room('living'));
      final kitchen = tester.getRect(_room('kitchen'));
      expect(kitchen.top == living.top, beside, reason: '$width');
      expect(living.width, greaterThanOrEqualTo(188), reason: '$width');
    }
  });

  testWidgets('temperatures follow the display\'s unit, else the system\'s', (
    tester,
  ) async {
    await mount(tester, _mPlus);
    expect(_inRoom('living', '21.5°'), findsOneWidget);

    home.system
      ..unit = TemperatureUnit.fahrenheit
      ..changed();
    await tester.pump();
    expect(_inRoom('living', '70.7°'), findsOneWidget);

    home.display
      ..unit = TemperatureUnit.celsius
      ..changed();
    await tester.pump();
    expect(_inRoom('living', '21.5°'), findsOneWidget);
  });

  testWidgets('a room says what it shows and opens with a way back', (
    tester,
  ) async {
    await mount(tester, _mPlus);

    expect(
      tester.getSemantics(_room('kitchen')),
      matchesSemantics(
        label: 'Kitchen, 4 of 5 devices online, 22.1°',
        isButton: true,
        hasTapAction: true,
      ),
    );

    await tester.tap(_room('kitchen'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(home.intents.contexts, [idOf('kitchen')]);
    expect(find.byType(RoomOverviewPage), findsOneWidget);
    expect(find.text('Kitchen'), findsOneWidget);

    await tester.tap(find.byIcon(MdiIcons.chevronLeft));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(find.byType(RoomOverviewPage), findsNothing);
    expect(find.textContaining('12.4 kWh'), findsOneWidget);

    await unmount(tester);
  });

  testWidgets('a domain card in an opened room pushes its view, which leads '
      'back to the room', (tester) async {
    final opened = <String>[];
    final subscription = home.events.on<NavigateToDeckItemEvent>().listen(
      (event) => opened.add(event.itemId),
    );
    addTearDown(subscription.cancel);
    await mount(tester, _mPlus);

    await tester.tap(_room('living'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    final card = find.byType(RoomDomainCard).first;
    final domain = tester.widget<RoomDomainCard>(card).card.domain;
    await tester.tap(
      find.descendant(
        of: card,
        matching: find.text(tester.widget<RoomDomainCard>(card).card.title),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    // Pushed over the room, not sent to the deck, which has no such view.
    expect(opened, isEmpty);
    expect(find.byType(RoomOverviewPage), findsNothing);
    expect(
      find.byWidgetPredicate(
        (widget) =>
            widget.runtimeType.toString() ==
            '${domain.name[0].toUpperCase()}${domain.name.substring(1)}'
                'DomainViewPage',
      ),
      findsOneWidget,
    );

    await tester.tap(find.byIcon(MdiIcons.chevronLeft));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(find.byType(RoomOverviewPage), findsOneWidget);
    expect(find.text('Living room'), findsOneWidget);

    await tester.tap(find.byIcon(MdiIcons.chevronLeft));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    expect(find.byType(RoomOverviewPage), findsNothing);
    expect(find.textContaining('12.4 kWh'), findsOneWidget);

    await unmount(tester);
  });

  testWidgets('an opened room fits under its header', (tester) async {
    for (final size in const [_square, _xs, Size(208, 400), _mPlus]) {
      await mount(tester, size);
      await tester.tap(_room('living'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));

      expect(find.byType(RoomDomainCard), findsWidgets, reason: '$size');
      expect(tester.takeException(), isNull, reason: '$size');
      await unmount(tester);
    }
  });

  testWidgets('a scene runs once, however often it is tapped', (tester) async {
    final answer = Completer<IntentResult>();
    home.intents.answer = () => answer.future;
    await mount(tester, _mPlus);

    // Twice before the page is drawn again, then while the scene runs.
    await tester.tap(find.text('Movie night'));
    await tester.tap(find.text('Movie night'));
    await tester.pump();
    await tester.tap(find.text('Movie night'));
    await tester.tap(find.text('Good night'));
    await tester.pump();

    expect(home.intents.ran, [idOf('movie')]);

    answer.complete(IntentResult.success(IntentType.activateScene));
    await tester.pump();
    await tester.pump();

    expect(find.text(_l10n.space_scene_triggered), findsOneWidget);

    await tester.tap(find.text('Good night'));
    await tester.pump();

    expect(home.intents.ran, [idOf('movie'), idOf('night')]);

    await unmount(tester);
  });

  testWidgets('a scene that fails says so', (tester) async {
    home.intents.answer = () async => throw StateError('no gateway');
    await mount(tester, _mPlus);

    await tester.tap(find.text('Party'));
    await tester.pump();
    await tester.pump();

    expect(find.text(_l10n.action_failed), findsOneWidget);
    expect(tester.takeException(), isNull);

    await unmount(tester);
  });

  testWidgets('the square keeps its scenes behind a header button', (
    tester,
  ) async {
    await mount(tester, _square);

    expect(find.byType(RoomScenePill), findsNothing);
    expect(find.byType(RoomEnergyPill), findsNothing);

    await tester.tap(find.bySemanticsLabel(_l10n.master_scenes));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Movie night'));
    await tester.pumpAndSettle();

    expect(home.intents.ran, [idOf('movie')]);
    expect(find.byType(RoomScenePill), findsNothing);

    await unmount(tester);
  });

  testWidgets('without scenes the square has no button for them', (
    tester,
  ) async {
    home.scenes.runnable = [];
    await mount(tester, _square);

    expect(find.bySemanticsLabel(_l10n.master_scenes), findsNothing);
  });

  testWidgets('alerts are a badge, and the header\'s line on Compact', (
    tester,
  ) async {
    await mount(tester, _mPlus);
    expect(find.text('2 alerts'), findsNothing);

    home.alerts(2);
    await tester.pump();
    expect(find.text('2 alerts'), findsOneWidget);
    expect(find.text('8 rooms · 31 of 32 devices online'), findsOneWidget);

    await mount(tester, _xs);
    expect(find.text('2 alerts'), findsOneWidget);
    expect(find.text('8 rooms'), findsNothing);

    home.alerts(0);
    await tester.pump();
    expect(find.text('8 rooms'), findsOneWidget);
  });

  testWidgets('energy opens its page and hides when it is not supported', (
    tester,
  ) async {
    final opened = <String>[];
    final subscription = home.events.on<NavigateToDeckItemEvent>().listen(
      (event) => opened.add(event.itemId),
    );
    addTearDown(subscription.cancel);
    await mount(tester, _mPlus);

    await tester.tap(find.byType(RoomEnergyPill));
    await tester.pump();
    expect(opened, [EnergyViewItem.generateId()]);

    home.energy.supported = false;
    await mount(tester, _mPlus);
    expect(find.byType(RoomEnergyPill), findsNothing);
  });

  testWidgets('loads, fails, retries and shows the home', (tester) async {
    final all = home.spaces.all;
    home.spaces.all = [];
    home.repository.loading = true;
    await mount(tester, _mPlus);

    expect(find.byType(PageSkeleton), findsOneWidget);
    expect(find.text(_l10n.master_error_title), findsNothing);

    home.repository
      ..loading = false
      ..changed();
    await tester.pump();
    expect(find.text(_l10n.master_error_title), findsOneWidget);

    await tester.tap(find.text(_l10n.action_retry));
    await tester.pump();
    expect(home.repository.fetches, 1);
    expect(find.byType(PageSkeleton), findsOneWidget);

    // Loaded, but the service has not taken it over yet.
    home.repository
      ..loading = false
      ..loaded = [spaceModel('master', 'Home', room: false)]
      ..changed();
    await tester.pump();
    expect(find.text(_l10n.master_error_title), findsNothing);

    home.spaces
      ..all = all
      ..changed();
    await tester.pump();
    expect(_room('living'), findsOneWidget);
  });

  testWidgets('a reload keeps the home on screen', (tester) async {
    await mount(tester, _mPlus);

    unawaited(home.repository.fetchAll());
    await tester.pump();

    expect(find.byType(PageSkeleton), findsNothing);
    expect(_room('living'), findsOneWidget);
  });

  testWidgets('a home without rooms says where to add them', (tester) async {
    home.spaces.all = [space('master', 'Home', room: false)];
    await mount(tester, _mPlus);

    expect(find.text(_l10n.master_no_rooms_title), findsOneWidget);
    expect(find.text(_l10n.master_error_title), findsNothing);
    // The scenes are still there.
    expect(find.text('Movie night'), findsOneWidget);
  });

  testWidgets('a room\'s name is not cut off beside its temperature', (
    tester,
  ) async {
    for (final size in const [
      Size(400, 240),
      Size(533, 320),
      Size(640, 400),
      Size(360, 640),
      Size(960, 540),
      Size(208, 400),
    ]) {
      await mount(tester, size);

      final name = tester.renderObject<RenderBox>(
        find.descendant(
          of: _inRoom('living', 'Living room'),
          matching: find.byType(RichText),
        ),
      );
      expect(
        name.size.width,
        greaterThanOrEqualTo(name.getMaxIntrinsicWidth(double.infinity)),
        reason: '$size',
      );
    }
  });

  for (final size in const [
    Size(240, 240),
    Size(208, 400),
    Size(400, 240),
    Size(480, 320),
    Size(533, 320),
    Size(360, 640),
    Size(640, 400),
    Size(400, 640),
    Size(960, 540),
    Size(540, 960),
  ]) {
    testWidgets('fits ${size.width.toInt()} × ${size.height.toInt()}', (
      tester,
    ) async {
      home.alerts(3);
      for (final language in ['en', 'cs', 'de', 'es', 'pl', 'sk']) {
        for (final dark in [false, true]) {
          await mount(tester, size, language: language, dark: dark);
          expect(tester.takeException(), isNull, reason: '$language $dark');
        }
        await mount(tester, size, language: language, textScale: 1.3);
        expect(tester.takeException(), isNull, reason: '$language large text');
      }

      final all = home.spaces.all;
      for (final spaces in [
        <SpaceView>[],
        [all.first],
      ]) {
        home.spaces.all = spaces;
        await mount(tester, size);
        expect(tester.takeException(), isNull, reason: '${spaces.length}');
      }
    });
  }
}
