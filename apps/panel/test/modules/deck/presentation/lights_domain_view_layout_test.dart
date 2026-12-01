import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/scenes_module_data_scene_category.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_light_target_role.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/deck_page_activated_event.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/light.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/on.dart';
import 'package:fastybird_smart_panel/modules/intents/models/intents/intent.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/views/scenes/view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/intent_result/intent_result.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/light_targets/light_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/lighting_state/lighting_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/lights_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/views/light_targets/view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _Spaces extends Mock implements SpacesService {}

class _Devices extends Mock implements DevicesService {}

class _Light extends Mock implements LightingDeviceView {}

class _Channel extends Mock implements LightChannelView {}

class _OnProp extends Mock implements OnChannelPropertyView {}

class _Scenes extends Mock implements ScenesService {}

const _room = '00000000-0000-4000-8000-000000000001';
const _item = DomainViewItem(
  id: 'lights',
  domainType: DomainType.lights,
  roomId: _room,
  title: 'Lights',
  deviceCount: 2,
);

LightTargetView _target(int n, SpacesModuleDataLightTargetRole role) =>
    LightTargetView(
      model: LightTargetModel(
        deviceId: '00000000-0000-4000-8000-00000000001$n',
        deviceName: 'Light $n',
        channelId: '00000000-0000-4000-8000-00000000002$n',
        channelName: 'Light $n',
        priority: n,
        hasBrightness: true,
        hasColorTemp: false,
        hasColor: false,
        role: role,
        spaceId: _room,
      ),
    );

/// Main at 50 %, Ambient off.
final _state = LightingStateModel.fromJson({
  'has_lights': true,
  'total_lights': 2,
  'lights_on': 1,
  'roles': {
    'main': {
      'role': 'main',
      'is_on': true,
      'brightness': 50,
      'devices_count': 1,
      'devices_on': 1,
    },
    'ambient': {
      'role': 'ambient',
      'is_on': false,
      'devices_count': 1,
      'devices_on': 0,
    },
  },
}, spaceId: _room);

void main() {
  late _Spaces spaces;
  late _Devices devices;
  late BottomNavModeNotifier modes;
  late EventBus bus;

  setUp(() {
    spaces = _Spaces();
    devices = _Devices();
    modes = BottomNavModeNotifier();
    bus = EventBus(sync: true);
    when(() => spaces.addListener(any())).thenReturn(null);
    when(() => spaces.removeListener(any())).thenReturn(null);
    when(() => devices.addListener(any())).thenReturn(null);
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => spaces.getLightTargetsForSpace(_room)).thenReturn([
      _target(1, SpacesModuleDataLightTargetRole.main),
      _target(2, SpacesModuleDataLightTargetRole.ambient),
    ]);
    when(() => spaces.getLightingState(_room)).thenReturn(_state);
    when(
      () => spaces.fetchLightTargetsForSpace(_room),
    ).thenAnswer((_) async {});
    when(
      () => spaces.fetchLightingState(_room),
    ).thenAnswer((_) async => _state);
    when(() => spaces.getSpace(_room)).thenReturn(null);
    when(() => devices.getDevice(any())).thenReturn(null);
    when(() => devices.devicesList).thenReturn(const []);
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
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

  /// Mounts the view on a [size] screen, in the [view] the deck's dock or
  /// bar leaves it (the whole screen when null).
  Future<void> mountAt(WidgetTester tester, Size size, {Size? view}) async {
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
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<DevicesService>.value(value: devices),
          ChangeNotifierProvider<BottomNavModeNotifier>.value(value: modes),
        ],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: view == null
              ? const LightsDomainViewPage(viewItem: _item)
              : Align(
                  alignment: Alignment.topCenter,
                  child: SizedBox.fromSize(
                    size: view,
                    child: const LightsDomainViewPage(viewItem: _item),
                  ),
                ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    bus.fire(DeckPageActivatedEvent(itemId: _item.id, item: _item));
    await tester.pumpAndSettle();
  }

  Future<void> unmount(WidgetTester tester) async {
    Toast.dismiss();
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 3));
  }

  for (final size in const [
    Size(240, 240),
    Size(208, 304),
    Size(356, 240),
    Size(584, 360),
    Size(876, 540),
    Size(360, 588),
  ]) {
    testWidgets('$size shows the hero and reaches every role', (tester) async {
      await mountAt(tester, size);
      expect(tester.takeException(), isNull);
      expect(find.byKey(const ValueKey('lights-hero')), findsOneWidget);
      // Compact landscape drops the badge (spec §4, "Domain hero"); the
      // square keeps it.
      final compactLandscape = size.width > size.height && size.height < 340;
      expect(
        find.byKey(const ValueKey('lights-hero-badge')),
        compactLandscape ? findsNothing : findsOneWidget,
      );

      final square = size.width == size.height;
      // Where the badge drops, or chooses the role on the square, the header
      // opens the role's lights.
      expect(
        find.byKey(const ValueKey('lights-role-lights-button')),
        compactLandscape || square ? findsOneWidget : findsNothing,
      );
      // The square puts the roles behind a header button and the badge;
      // elsewhere they are tiles.
      expect(
        find.byKey(const ValueKey('lights-roles-button')),
        square ? findsOneWidget : findsNothing,
      );
      expect(
        find.byKey(const ValueKey('lights-role-main')),
        square ? findsNothing : findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('lights-role-ambient')),
        square ? findsNothing : findsOneWidget,
      );
      await unmount(tester);
    });
  }

  testWidgets('selecting a role tile moves the hero to that role', (
    tester,
  ) async {
    await mountAt(tester, const Size(584, 360));
    final badge = find.byKey(const ValueKey('lights-hero-badge'));
    expect(
      find.descendant(of: badge, matching: find.text('Main')),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
    await tester.pumpAndSettle();
    expect(
      find.descendant(of: badge, matching: find.text('Ambient')),
      findsOneWidget,
    );
    // Ambient is off: the hero says so and offers Off and On.
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('lights-hero')),
        matching: find.text('Off'),
      ),
      findsWidgets,
    );
    await unmount(tester);
  });

  testWidgets('the square chooses roles from the header', (tester) async {
    await mountAt(tester, const Size(240, 240));
    await tester.tap(find.byKey(const ValueKey('lights-roles-button')));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Ambient').last);
    await tester.pumpAndSettle();
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('lights-hero-badge')),
        matching: find.text('Ambient'),
      ),
      findsOneWidget,
    );
    await unmount(tester);
  });

  group('every light property keeps the role power', () {
    /// Both roles' lights dim and take a colour temperature.
    void tunableWhite({bool mainOnline = true, bool saturation = false}) {
      for (final (n, on) in [(1, true), (2, false)]) {
        final device = _Light();
        final channel = _Channel();
        when(
          () => device.id,
        ).thenReturn('00000000-0000-4000-8000-00000000001$n');
        when(() => device.name).thenReturn('Light $n');
        when(() => device.isOnline).thenReturn(n != 1 || mainOnline);
        when(() => device.lightChannels).thenReturn([channel]);
        when(
          () => channel.id,
        ).thenReturn('00000000-0000-4000-8000-00000000002$n');
        when(() => channel.hasBrightness).thenReturn(true);
        // With [saturation], the lights take a saturation instead.
        when(() => channel.hasTemperature).thenReturn(!saturation);
        when(() => channel.temperatureProp).thenReturn(null);
        when(() => channel.hasColor).thenReturn(false);
        when(() => channel.hasHue).thenReturn(false);
        when(() => channel.hasSaturation).thenReturn(saturation);
        when(() => channel.hasColorWhite).thenReturn(false);
        when(() => channel.on).thenReturn(on);
        final onProp = _OnProp();
        when(
          () => onProp.id,
        ).thenReturn('00000000-0000-4000-8000-00000000003$n');
        when(() => channel.onProp).thenReturn(onProp);
        when(() => channel.brightness).thenReturn(on ? 50 : 0);
        when(
          () => devices.getDevice('00000000-0000-4000-8000-00000000001$n'),
        ).thenReturn(device);
      }
      when(() => spaces.turnRoleOn(_room, any())).thenAnswer((_) async => null);
      when(
        () => spaces.turnRoleOff(_room, any()),
      ).thenAnswer((_) async => null);
    }

    Future<void> showTemperature(WidgetTester tester) async {
      await tester.tap(find.byKey(const ValueKey('lights-hero-property')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Temp').last);
      await tester.pumpAndSettle();
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text('Warm'),
        ),
        findsOneWidget,
      );
    }

    setUpAll(() => registerFallbackValue(LightingStateRole.main));

    testWidgets('Off turns an on role off from colour temperature', (
      tester,
    ) async {
      tunableWhite();
      await mountAt(tester, const Size(584, 360));
      await showTemperature(tester);

      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text('Off'),
        ),
      );
      await tester.pumpAndSettle();
      verify(() => spaces.turnRoleOff(_room, LightingStateRole.main)).called(1);
      await unmount(tester);
    });

    LightingIntentResult accepted() => LightingIntentResult(
      success: true,
      affectedDevices: 1,
      failedDevices: 0,
    );

    Future<void> tapInHero(WidgetTester tester, String label) => tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('lights-hero')),
        matching: find.text(label),
      ),
    );

    /// Ambient (off) selected, its hero on colour temperature.
    Future<void> ambientTemperature(WidgetTester tester) async {
      await mountAt(tester, const Size(584, 360));
      await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
      await tester.pumpAndSettle();
      await showTemperature(tester);
    }

    testWidgets('a colour temperature preset turns an off role on, then '
        'applies its temperature', (tester) async {
      tunableWhite();
      when(
        () => spaces.turnRoleOn(_room, any()),
      ).thenAnswer((_) async => accepted());
      when(
        () => spaces.setRoleColorTemp(_room, any(), any()),
      ).thenAnswer((_) async => accepted());
      await ambientTemperature(tester);

      await tapInHero(tester, 'Warm');
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 1));
      verify(
        () => spaces.turnRoleOn(_room, LightingStateRole.ambient),
      ).called(1);
      // Warm is the range's warm end: 2700 K without a range of its own.
      verify(
        () => spaces.setRoleColorTemp(_room, LightingStateRole.ambient, 2700),
      ).called(1);
      await unmount(tester);
    });

    for (final name in ['is refused', 'throws', 'reports failure']) {
      testWidgets('a preset sends no temperature when the power-on $name', (
        tester,
      ) async {
        tunableWhite();
        if (name == 'throws') {
          when(
            () => spaces.turnRoleOn(_room, any()),
          ).thenThrow(Exception('offline'));
        } else if (name == 'reports failure') {
          // A result with success false: every light failed.
          final failed = LightingIntentResult(
            success: false,
            affectedDevices: 0,
            failedDevices: 1,
          );
          when(
            () => spaces.turnRoleOn(_room, any()),
          ).thenAnswer((_) async => failed);
        }
        when(
          () => spaces.setRoleColorTemp(_room, any(), any()),
        ).thenAnswer((_) async => accepted());
        await ambientTemperature(tester);

        await tapInHero(tester, 'Warm');
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 1));
        verify(
          () => spaces.turnRoleOn(_room, LightingStateRole.ambient),
        ).called(1);
        verifyNever(() => spaces.setRoleColorTemp(_room, any(), any()));
        await unmount(tester);
      });
    }

    testWidgets('an older power request\'s failure leaves the newer one\'s '
        'pending power alone', (tester) async {
      tunableWhite();
      final onRequests = <Completer<LightingIntentResult?>>[];
      final offRequest = Completer<LightingIntentResult?>();
      when(() => spaces.turnRoleOn(_room, any())).thenAnswer((_) {
        final request = Completer<LightingIntentResult?>();
        onRequests.add(request);
        return request.future;
      });
      when(
        () => spaces.turnRoleOff(_room, any()),
      ).thenAnswer((_) => offRequest.future);
      await mountAt(tester, const Size(584, 360));
      await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
      await tester.pumpAndSettle();
      HeroCard hero() =>
          tester.widget<HeroCard>(find.byKey(const ValueKey('lights-hero')));

      // Ambient (off): on, off, on again.
      await tapInHero(tester, '50%');
      await tester.pump();
      await tapInHero(tester, 'Off');
      await tester.pump();
      await tapInHero(tester, '50%');
      await tester.pump();
      expect(onRequests, hasLength(2));
      expect(hero().value, isNot('Off'));

      // The older Off fails; the newest request is still On.
      offRequest.complete(
        LightingIntentResult(
          success: false,
          affectedDevices: 0,
          failedDevices: 1,
        ),
      );
      await tester.pump();
      expect(hero().value, isNot('Off'));

      for (final request in onRequests) {
        request.complete(null);
      }
      await tester.pump();
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    testWidgets('a 1 % saturation is sent as 1 %, not full colour', (
      tester,
    ) async {
      tunableWhite(saturation: true);
      when(
        () => spaces.setRoleColor(_room, any(), any()),
      ).thenAnswer((_) async => accepted());
      await mountAt(tester, const Size(584, 360));
      await tester.tap(find.byKey(const ValueKey('lights-hero-property')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Sat').last);
      await tester.pumpAndSettle();

      tester
          .widget<AppSlider>(find.byKey(const ValueKey('lights-hero-slider')))
          .onChanged!(0.01);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));

      final hex =
          verify(
                () => spaces.setRoleColor(
                  _room,
                  LightingStateRole.main,
                  captureAny(),
                ),
              ).captured.single
              as String;
      // Near white (#FFFCFC), not pure red (#FF0000).
      expect(int.parse(hex.substring(3, 5), radix: 16), greaterThan(0xF0));
      await unmount(tester);
    });

    testWidgets('a newer preset wins over one still waiting for power-on', (
      tester,
    ) async {
      tunableWhite();
      final powerOn = Completer<LightingIntentResult?>();
      when(
        () => spaces.turnRoleOn(_room, any()),
      ).thenAnswer((_) => powerOn.future);
      when(
        () => spaces.setRoleColorTemp(_room, any(), any()),
      ).thenAnswer((_) async => accepted());
      await ambientTemperature(tester);

      // Warm starts the power-on and waits for it; Cool, on the optimistic
      // on state, waits for the same request.
      await tapInHero(tester, 'Warm');
      await tester.pump();
      await tapInHero(tester, 'Cool');
      await tester.pump();

      powerOn.complete(accepted());
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 1));
      verify(
        () => spaces.setRoleColorTemp(_room, LightingStateRole.ambient, 6500),
      ).called(1);
      verifyNever(
        () => spaces.setRoleColorTemp(_room, LightingStateRole.ambient, 2700),
      );
      await unmount(tester);
    });

    for (final outcome in ['accepted', 'refused']) {
      testWidgets('a later preset waits for the pending power-on, which is '
          '$outcome', (tester) async {
        tunableWhite();
        final powerOn = Completer<LightingIntentResult?>();
        when(
          () => spaces.turnRoleOn(_room, any()),
        ).thenAnswer((_) => powerOn.future);
        when(
          () => spaces.setRoleColorTemp(_room, any(), any()),
        ).thenAnswer((_) async => accepted());
        await ambientTemperature(tester);

        await tapInHero(tester, 'Warm');
        await tester.pump();
        await tapInHero(tester, 'Cool');
        await tester.pump();
        // Well past the debounce: nothing goes out before the power-on.
        await tester.pump(const Duration(seconds: 1));
        verifyNever(() => spaces.setRoleColorTemp(_room, any(), any()));

        powerOn.complete(
          outcome == 'accepted'
              ? accepted()
              : LightingIntentResult(
                  success: false,
                  affectedDevices: 0,
                  failedDevices: 1,
                ),
        );
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 1));
        verify(
          () => spaces.turnRoleOn(_room, LightingStateRole.ambient),
        ).called(1);
        if (outcome == 'accepted') {
          verify(
            () =>
                spaces.setRoleColorTemp(_room, LightingStateRole.ambient, 6500),
          ).called(1);
        }
        verifyNever(
          () => spaces.setRoleColorTemp(_room, LightingStateRole.ambient, 2700),
        );
        if (outcome == 'refused') {
          verifyNever(() => spaces.setRoleColorTemp(_room, any(), any()));
        }
        await tester.pump(const Duration(seconds: 5));
        await unmount(tester);
      });
    }

    for (final outcome in ['accepted', 'refused']) {
      testWidgets('a slider change waits for the pending power-on, which is '
          '$outcome', (tester) async {
        tunableWhite();
        final powerOn = Completer<LightingIntentResult?>();
        when(
          () => spaces.turnRoleOn(_room, any()),
        ).thenAnswer((_) => powerOn.future);
        when(
          () => spaces.setRoleColorTemp(_room, any(), any()),
        ).thenAnswer((_) async => accepted());
        await ambientTemperature(tester);

        // Warm starts the power-on; the role reads on, so the slider moves.
        await tapInHero(tester, 'Warm');
        await tester.pump();
        tester
            .widget<AppSlider>(find.byKey(const ValueKey('lights-hero-slider')))
            .onChanged!(0.9);
        await tester.pump();
        // Well past the debounce: nothing goes out before the power-on.
        await tester.pump(const Duration(seconds: 1));
        verifyNever(() => spaces.setRoleColorTemp(_room, any(), any()));

        powerOn.complete(
          outcome == 'accepted'
              ? accepted()
              : LightingIntentResult(
                  success: false,
                  affectedDevices: 0,
                  failedDevices: 1,
                ),
        );
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 1));
        if (outcome == 'accepted') {
          final sent = verify(
            () => spaces.setRoleColorTemp(
              _room,
              LightingStateRole.ambient,
              captureAny(),
            ),
          ).captured;
          // Only the slider's value (0.9 of 2700-6500 K), not Warm's 2700 K.
          expect(sent, [6120]);
        } else {
          verifyNever(() => spaces.setRoleColorTemp(_room, any(), any()));
        }
        await tester.pump(const Duration(seconds: 5));
        await unmount(tester);
      });
    }

    testWidgets('a value waiting for a power-on gives way to a newer '
        'adjustment made before its debounce ended', (tester) async {
      tunableWhite();
      final powerOn = Completer<LightingIntentResult?>();
      when(
        () => spaces.turnRoleOn(_room, any()),
      ).thenAnswer((_) => powerOn.future);
      when(
        () => spaces.setRoleColorTemp(_room, any(), any()),
      ).thenAnswer((_) async => accepted());
      await ambientTemperature(tester);

      // Warm starts the power-on; the slider moves, and before its
      // debounce ends the user taps Cool.
      await tapInHero(tester, 'Warm');
      await tester.pump();
      tester
          .widget<AppSlider>(find.byKey(const ValueKey('lights-hero-slider')))
          .onChanged!(0.9);
      await tester.pump();
      await tapInHero(tester, 'Cool');
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));

      // Once the role is on, only Cool (6500 K) goes out, not the
      // slider's older 6120 K.
      powerOn.complete(accepted());
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 1));
      final sent = verify(
        () => spaces.setRoleColorTemp(
          _room,
          LightingStateRole.ambient,
          captureAny(),
        ),
      ).captured;
      expect(sent, [6500]);
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    testWidgets('a slider change sends nothing when the power-on it waits '
        'for fails before its debounce ends', (tester) async {
      tunableWhite();
      final powerOn = Completer<LightingIntentResult?>();
      when(
        () => spaces.turnRoleOn(_room, any()),
      ).thenAnswer((_) => powerOn.future);
      when(
        () => spaces.setRoleColorTemp(_room, any(), any()),
      ).thenAnswer((_) async => accepted());
      await ambientTemperature(tester);

      await tapInHero(tester, 'Warm');
      await tester.pump();
      tester
          .widget<AppSlider>(find.byKey(const ValueKey('lights-hero-slider')))
          .onChanged!(0.9);
      await tester.pump();
      // The power-on is refused while the slider's value still debounces.
      powerOn.complete(
        LightingIntentResult(
          success: false,
          affectedDevices: 0,
          failedDevices: 1,
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      verifyNever(() => spaces.setRoleColorTemp(_room, any(), any()));
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text('Setting'),
        ),
        findsNothing,
      );
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    testWidgets('toggling the hero role\'s tile off drops a preset still '
        'waiting for power-on', (tester) async {
      tunableWhite();
      final powerOns = <Completer<LightingIntentResult?>>[];
      when(() => spaces.turnRoleOn(_room, any())).thenAnswer((_) {
        final request = Completer<LightingIntentResult?>();
        powerOns.add(request);
        return request.future;
      });
      when(
        () => spaces.turnRoleOff(_room, any()),
      ).thenAnswer((_) async => accepted());
      when(
        () => spaces.setRoleColorTemp(_room, any(), any()),
      ).thenAnswer((_) async => accepted());
      await ambientTemperature(tester);
      final toggle = find.descendant(
        of: find.byKey(const ValueKey('lights-role-ambient')),
        matching: find.byType(DomainTileToggle),
      );

      // Warm waits for its power-on; the tile reads on with the hero, so
      // one tap turns Ambient off.
      await tapInHero(tester, 'Warm');
      await tester.pump();
      expect(tester.widget<DomainTileToggle>(toggle).on, isTrue);
      await tester.tap(toggle);
      await tester.pump();
      verify(
        () => spaces.turnRoleOff(_room, LightingStateRole.ambient),
      ).called(1);
      expect(powerOns, hasLength(1));

      for (final request in powerOns) {
        request.complete(accepted());
      }
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 1));
      verifyNever(() => spaces.setRoleColorTemp(_room, any(), any()));
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    testWidgets('an older brightness request\'s failure leaves a newer '
        'value pending', (tester) async {
      final listeners = <VoidCallback>[];
      when(() => spaces.addListener(any())).thenAnswer((invocation) {
        listeners.add(invocation.positionalArguments.first as VoidCallback);
      });
      tunableWhite();
      final requests = <Completer<LightingIntentResult?>>[];
      when(() => spaces.setRoleBrightness(_room, any(), any())).thenAnswer((_) {
        final request = Completer<LightingIntentResult?>();
        requests.add(request);
        return request.future;
      });
      await mountAt(tester, const Size(584, 360));
      HeroCard hero() =>
          tester.widget<HeroCard>(find.byKey(const ValueKey('lights-hero')));
      AppSlider slider() => tester.widget<AppSlider>(
        find.byKey(const ValueKey('lights-hero-slider')),
      );
      final reported = hero().value;

      // 90 % goes out; 30 % is set while 90 % is still in flight.
      slider().onChanged!(0.9);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(requests, hasLength(1));
      slider().onChanged!(0.3);
      await tester.pump();
      final newer = hero().value;
      expect(newer, isNot(reported));

      // 90 % fails; 30 % goes out after its debounce and an update arrives.
      requests[0].complete(null);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(requests, hasLength(2));
      for (final listener in List.of(listeners)) {
        listener();
      }
      await tester.pump();
      await tester.pump();
      expect(hero().value, newer);

      requests[1].complete(accepted());
      Toast.dismiss();
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    testWidgets('a refused tile toggle reads the reported state at once, '
        'unless a newer toggle owns the tile', (tester) async {
      tunableWhite();
      final powerOns = <Completer<LightingIntentResult?>>[];
      when(() => spaces.turnRoleOn(_room, any())).thenAnswer((_) {
        final request = Completer<LightingIntentResult?>();
        powerOns.add(request);
        return request.future;
      });
      when(
        () => spaces.turnRoleOff(_room, any()),
      ).thenAnswer((_) async => accepted());
      await mountAt(tester, const Size(584, 360));
      final tile = find.byKey(const ValueKey('lights-role-ambient'));
      final toggle = find.descendant(
        of: tile,
        matching: find.byType(DomainTileToggle),
      );
      String value() => tester.widget<DomainTile>(tile).value;
      LightingIntentResult refused() => LightingIntentResult(
        success: false,
        affectedDevices: 0,
        failedDevices: 1,
      );
      expect(value(), 'Off');

      // Ambient (off): on, off, on again.
      for (var i = 0; i < 3; i++) {
        await tester.tap(toggle);
        await tester.pump();
      }
      expect(powerOns, hasLength(2));
      expect(value(), 'On');

      // The first power-on is refused: the newest toggle keeps the tile.
      powerOns[0].complete(refused());
      await tester.pump();
      expect(value(), 'On');

      // The newest is refused too: the tile reads Off at once.
      powerOns[1].complete(refused());
      await tester.pump();
      expect(value(), 'Off');
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    testWidgets('an offline light shows on the hero line, which stays the '
        'property chooser', (tester) async {
      tunableWhite(mainOnline: false);
      await mountAt(tester, const Size(584, 360));

      final line = find.byKey(const ValueKey('lights-hero-property'));
      expect(
        find.descendant(of: line, matching: find.textContaining('1 offline')),
        findsOneWidget,
      );
      expect(tester.widget<HeroFeedback>(line).warning, isTrue);
      await tester.tap(line);
      await tester.pumpAndSettle();
      expect(find.text('Temp'), findsWidgets);
      await unmount(tester);
    });

    testWidgets('Compact landscape opens the selected role\'s lights from the '
        'header', (tester) async {
      tunableWhite();
      await mountAt(tester, const Size(356, 240));
      await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
      await tester.pumpAndSettle();

      await tester.tap(find.byKey(const ValueKey('lights-role-lights-button')));
      await tester.pumpAndSettle();
      // Ambient's one light, in the drawer.
      expect(find.text('Light 2'), findsWidgets);
      expect(find.text('Light 1'), findsNothing);
      await unmount(tester);
    });

    testWidgets('the square opens the selected role\'s lights from a full '
        'header', (tester) async {
      tunableWhite();
      // The fullest square header: the mode chip, the roles, the lights and
      // the scenes.
      final scenes = _Scenes();
      when(() => scenes.addListener(any())).thenReturn(null);
      when(() => scenes.removeListener(any())).thenReturn(null);
      when(() => scenes.getScenesForSpace(_room)).thenReturn([
        for (final (id, name) in [('1', 'Relax'), ('2', 'Reading')])
          SceneView(
            model: SceneModel(
              id: '00000000-0000-4000-8000-00000000004$id',
              name: name,
              description: null,
              enabled: true,
              triggerable: true,
              editable: true,
              order: 0,
              category: ScenesModuleDataSceneCategory.lighting,
              actions: const [],
            ),
          ),
      ]);
      locator.registerSingleton<ScenesService>(scenes);

      // 240 × 240 less the 40 px bar.
      await mountAt(tester, const Size(240, 240), view: const Size(240, 200));
      expect(tester.takeException(), isNull);
      for (final key in [
        'lights-roles-button',
        'lights-role-lights-button',
        'lights-scenes-button',
      ]) {
        expect(find.byKey(ValueKey(key)), findsOneWidget, reason: key);
      }

      await tester.tap(find.byKey(const ValueKey('lights-role-lights-button')));
      await tester.pumpAndSettle();
      // Main's one light, in the drawer.
      expect(find.text('Light 1'), findsWidgets);
      expect(find.text('Light 2'), findsNothing);
      await unmount(tester);
    });

    testWidgets('a preset whose power-on outlasts a role switch goes to its '
        'role and leaves the new hero alone', (tester) async {
      tunableWhite();
      final powerOn = Completer<LightingIntentResult?>();
      when(
        () => spaces.turnRoleOn(_room, any()),
      ).thenAnswer((_) => powerOn.future);
      when(
        () => spaces.setRoleColorTemp(_room, any(), any()),
      ).thenAnswer((_) async => null);
      await mountAt(tester, const Size(584, 360));
      await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
      await tester.pumpAndSettle();
      await showTemperature(tester);

      // Warm on the off Ambient role waits for the power-on...
      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text('Warm'),
        ),
      );
      await tester.pump();
      // ...while the user moves to Main.
      await tester.tap(find.byKey(const ValueKey('lights-role-main')));
      await tester.pumpAndSettle();

      // The power-on succeeds after the switch: Warm still goes to
      // Ambient, once, and not to Main.
      powerOn.complete(accepted());
      await tester.pumpAndSettle();
      await tester.pump(const Duration(seconds: 2));
      verify(
        () => spaces.setRoleColorTemp(_room, LightingStateRole.ambient, any()),
      ).called(1);
      verifyNever(
        () => spaces.setRoleColorTemp(_room, LightingStateRole.main, any()),
      );
      // Main's hero takes no pending value from it.
      final hero = find.byKey(const ValueKey('lights-hero'));
      expect(
        find.descendant(of: hero, matching: find.text('Setting')),
        findsNothing,
      );
      await unmount(tester);
    });
    testWidgets('Off during a slider debounce drops the value it '
        'replaced', (tester) async {
      tunableWhite();
      when(
        () => spaces.setRoleBrightness(_room, any(), any()),
      ).thenAnswer((_) async => accepted());
      when(
        () => spaces.turnRoleOff(_room, any()),
      ).thenAnswer((_) async => accepted());
      await mountAt(tester, const Size(584, 360));

      // 100 % on Main is still debouncing when the user taps Off.
      await tapInHero(tester, '100%');
      await tester.pump();
      await tapInHero(tester, 'Off');
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      verify(() => spaces.turnRoleOff(_room, LightingStateRole.main)).called(1);
      // The older value does not follow Off and turn Main back on.
      verifyNever(() => spaces.setRoleBrightness(_room, any(), any()));
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    testWidgets('a value result that reports failure clears the pending '
        'value at once', (tester) async {
      tunableWhite();
      when(() => spaces.setRoleBrightness(_room, any(), any())).thenAnswer(
        (_) async => LightingIntentResult(
          success: false,
          affectedDevices: 0,
          failedDevices: 1,
        ),
      );
      await mountAt(tester, const Size(584, 360));
      HeroCard hero() =>
          tester.widget<HeroCard>(find.byKey(const ValueKey('lights-hero')));
      expect(hero().value, '50');

      await tapInHero(tester, '100%');
      await tester.pump();
      expect(hero().value, '100');

      // The debounce ends and every light refuses the value: Main reads
      // its reported brightness again, not Setting.
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump();
      verify(
        () => spaces.setRoleBrightness(_room, LightingStateRole.main, 100),
      ).called(1);
      expect(hero().value, '50');
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text('Setting'),
        ),
        findsNothing,
      );
      Toast.dismiss();
      await tester.pump(const Duration(seconds: 5));
      await unmount(tester);
    });

    group('choosing a role', () {
      HeroCard hero(WidgetTester tester) =>
          tester.widget<HeroCard>(find.byKey(const ValueKey('lights-hero')));

      Future<void> tapInHero(WidgetTester tester, String label) => tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text(label),
        ),
      );

      testWidgets('choosing the role the hero shows keeps its pending value', (
        tester,
      ) async {
        tunableWhite();
        when(
          () => spaces.setRoleBrightness(_room, any(), any()),
        ).thenAnswer((_) async => null);
        await mountAt(tester, const Size(584, 360));

        await tapInHero(tester, '100%');
        await tester.pump();
        // Main is already the hero's role.
        await tester.tap(find.byKey(const ValueKey('lights-role-main')));
        await tester.pump();
        expect(hero(tester).value, '100');

        await tester.pump(const Duration(seconds: 1));
        verify(
          () => spaces.setRoleBrightness(_room, LightingStateRole.main, 100),
        ).called(1);
        await unmount(tester);
      });

      testWidgets('a role switch sends the previous role\'s pending value '
          'to that role at once', (tester) async {
        tunableWhite();
        when(
          () => spaces.setRoleBrightness(_room, any(), any()),
        ).thenAnswer((_) async => accepted());
        await mountAt(tester, const Size(584, 360));

        // Main's 100 % is still debouncing when the user moves to Ambient.
        await tapInHero(tester, '100%');
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
        await tester.pump();
        verify(
          () => spaces.setRoleBrightness(_room, LightingStateRole.main, 100),
        ).called(1);

        await tester.pump(const Duration(seconds: 1));
        verifyNever(() => spaces.setRoleBrightness(_room, any(), any()));
        await unmount(tester);
      });

      testWidgets('a value waiting for a power-on is dropped once a newer '
          'command for its role came, even after leaving the role', (
        tester,
      ) async {
        tunableWhite();
        final powerOns = <Completer<LightingIntentResult?>>[];
        when(() => spaces.turnRoleOn(_room, any())).thenAnswer((_) {
          final request = Completer<LightingIntentResult?>();
          powerOns.add(request);
          return request.future;
        });
        when(
          () => spaces.setRoleColorTemp(_room, any(), any()),
        ).thenAnswer((_) async => accepted());
        await ambientTemperature(tester);

        // Warm powers Ambient on; the slider's value waits behind it.
        await tapInHero(tester, 'Warm');
        await tester.pump();
        tester
            .widget<AppSlider>(find.byKey(const ValueKey('lights-hero-slider')))
            .onChanged!(0.9);
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));

        // Away to Main and back; Cool powers Ambient on again.
        await tester.tap(find.byKey(const ValueKey('lights-role-main')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
        await tester.pumpAndSettle();
        await showTemperature(tester);
        await tapInHero(tester, 'Cool');
        await tester.pump();
        expect(powerOns, hasLength(2));

        // Cool's power-on answers first, the original one last.
        powerOns[1].complete(accepted());
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 1));
        powerOns[0].complete(accepted());
        await tester.pumpAndSettle();
        await tester.pump(const Duration(seconds: 1));

        final sent = verify(
          () => spaces.setRoleColorTemp(
            _room,
            LightingStateRole.ambient,
            captureAny(),
          ),
        ).captured;
        expect(sent, [6500]);
        await tester.pump(const Duration(seconds: 5));
        await unmount(tester);
      });

      testWidgets('a flushed value that waited for its power-on leaves the '
          'new role\'s pending value alone when it fails', (tester) async {
        tunableWhite();
        final powerOn = Completer<LightingIntentResult?>();
        when(
          () => spaces.turnRoleOn(_room, any()),
        ).thenAnswer((_) => powerOn.future);
        when(
          () =>
              spaces.setRoleColorTemp(_room, LightingStateRole.ambient, any()),
        ).thenAnswer((_) async => null);
        final mainTemperature = Completer<LightingIntentResult?>();
        when(
          () => spaces.setRoleColorTemp(_room, LightingStateRole.main, any()),
        ).thenAnswer((_) => mainTemperature.future);
        await ambientTemperature(tester);
        final slider = find.byKey(const ValueKey('lights-hero-slider'));
        final setting = find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text('Setting'),
        );

        // Ambient's slider value waits behind Warm's power-on, and still
        // goes to Ambient when the user moves to Main.
        await tapInHero(tester, 'Warm');
        await tester.pump();
        tester.widget<AppSlider>(slider).onChanged!(0.9);
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('lights-role-main')));
        await tester.pumpAndSettle();

        // Main's own temperature is in flight.
        await showTemperature(tester);
        tester.widget<AppSlider>(slider).onChanged!(0.2);
        await tester.pump();
        await tester.pump(const Duration(seconds: 1));
        verify(
          () => spaces.setRoleColorTemp(_room, LightingStateRole.main, any()),
        ).called(1);
        expect(setting, findsOneWidget);

        // Ambient powers on, and its temperature is refused.
        powerOn.complete(accepted());
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 100));
        verify(
          () => spaces.setRoleColorTemp(_room, LightingStateRole.ambient, 6120),
        ).called(1);
        expect(setting, findsOneWidget);

        mainTemperature.complete(accepted());
        await tester.pump(const Duration(seconds: 5));
        await unmount(tester);
      });

      testWidgets('a flushed value sent after the role switch does not tie '
          'the new role\'s value to its intent', (tester) async {
        final intents = IntentsRepository();
        locator.registerSingleton<IntentsRepository>(intents);
        tunableWhite();
        final powerOn = Completer<LightingIntentResult?>();
        when(
          () => spaces.turnRoleOn(_room, any()),
        ).thenAnswer((_) => powerOn.future);
        IntentModel? ambientIntent;
        when(
          () =>
              spaces.setRoleColorTemp(_room, LightingStateRole.ambient, any()),
        ).thenAnswer((_) async {
          // As the spaces repository does: a local space intent per command.
          ambientIntent = intents.createLocalSpaceIntent(
            spaceId: _room,
            type: IntentType.spaceLightingRoleColorTemp,
            value: const <String, dynamic>{},
            ttlMs: 35000,
          );
          return accepted();
        });
        final mainTemperature = Completer<LightingIntentResult?>();
        when(
          () => spaces.setRoleColorTemp(_room, LightingStateRole.main, any()),
        ).thenAnswer((_) => mainTemperature.future);
        await ambientTemperature(tester);
        final slider = find.byKey(const ValueKey('lights-hero-slider'));
        final setting = find.descendant(
          of: find.byKey(const ValueKey('lights-hero')),
          matching: find.text('Setting'),
        );

        // Ambient's slider value waits behind Warm's power-on; the user
        // moves to Main and starts a temperature change there.
        await tapInHero(tester, 'Warm');
        await tester.pump();
        tester.widget<AppSlider>(slider).onChanged!(0.9);
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('lights-role-main')));
        await tester.pumpAndSettle();
        await showTemperature(tester);
        tester.widget<AppSlider>(slider).onChanged!(0.2);
        await tester.pump();

        // Before Main's debounce ends, Ambient powers on, its value goes
        // out, and that intent ends.
        powerOn.complete(accepted());
        await tester.pump();
        await tester.pump();
        verify(
          () => spaces.setRoleColorTemp(_room, LightingStateRole.ambient, 6120),
        ).called(1);
        intents.remove(ambientIntent!.id);
        await tester.pump();

        // Main's own value goes out and is still in flight well past the
        // settling window: it still reads as setting.
        await tester.pump(const Duration(milliseconds: 400));
        verify(
          () => spaces.setRoleColorTemp(_room, LightingStateRole.main, any()),
        ).called(1);
        await tester.pump(const Duration(seconds: 3));
        expect(setting, findsOneWidget);

        mainTemperature.complete(accepted());
        await tester.pump(const Duration(seconds: 5));
        await unmount(tester);
        intents.dispose();
      });

      testWidgets('a role switch during a slider debounce still follows the '
          'new role\'s updates', (tester) async {
        final listeners = <VoidCallback>[];
        when(() => spaces.addListener(any())).thenAnswer((invocation) {
          listeners.add(invocation.positionalArguments.first as VoidCallback);
        });
        tunableWhite();
        when(
          () => spaces.setRoleBrightness(_room, any(), any()),
        ).thenAnswer((_) async => null);
        await mountAt(tester, const Size(584, 360));

        // Main's brightness is still debouncing when the user moves to Ambient.
        await tapInHero(tester, '100%');
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('lights-role-ambient')));
        await tester.pumpAndSettle();

        // Ambient comes on at 80 %.
        final ambientOn = LightingStateModel.fromJson({
          'has_lights': true,
          'total_lights': 2,
          'lights_on': 2,
          'roles': {
            'main': {
              'role': 'main',
              'is_on': true,
              'brightness': 50,
              'devices_count': 1,
              'devices_on': 1,
            },
            'ambient': {
              'role': 'ambient',
              'is_on': true,
              'brightness': 80,
              'devices_count': 1,
              'devices_on': 1,
            },
          },
        }, spaceId: _room);
        when(() => spaces.getLightingState(_room)).thenReturn(ambientOn);
        for (final listener in listeners) {
          listener();
        }
        await tester.pumpAndSettle();
        expect(hero(tester).value, '80');
        await unmount(tester);
      });
    });
  });

  testWidgets('a refresh that removes the selected role leaves its pending '
      'state behind', (tester) async {
    registerFallbackValue(LightingStateRole.main);
    final listeners = <VoidCallback>[];
    when(() => spaces.addListener(any())).thenAnswer((invocation) {
      listeners.add(invocation.positionalArguments.first as VoidCallback);
    });
    final powerOff = Completer<LightingIntentResult?>();
    when(
      () => spaces.turnRoleOff(_room, any()),
    ).thenAnswer((_) => powerOff.future);
    await mountAt(tester, const Size(584, 360));

    // Main is turning off...
    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('lights-hero')),
        matching: find.text('Off'),
      ),
    );
    await tester.pump();
    HeroCard hero() =>
        tester.widget<HeroCard>(find.byKey(const ValueKey('lights-hero')));
    expect(hero().value, 'Off');

    // ...when a refresh removes Main; Ambient, now on, takes the hero.
    final ambientOnly = LightingStateModel.fromJson({
      'has_lights': true,
      'total_lights': 1,
      'lights_on': 1,
      'roles': {
        'ambient': {
          'role': 'ambient',
          'is_on': true,
          'devices_count': 1,
          'devices_on': 1,
        },
      },
    }, spaceId: _room);
    when(
      () => spaces.getLightTargetsForSpace(_room),
    ).thenReturn([_target(2, SpacesModuleDataLightTargetRole.ambient)]);
    when(() => spaces.getLightingState(_room)).thenReturn(ambientOnly);
    for (final listener in listeners) {
      listener();
    }
    await tester.pumpAndSettle();

    expect(
      find.descendant(
        of: find.byKey(const ValueKey('lights-hero-badge')),
        matching: find.text('Ambient'),
      ),
      findsOneWidget,
    );
    // Main's pending Off does not dress Ambient.
    expect(hero().value, 'On');

    powerOff.complete(null);
    await tester.pumpAndSettle();
    expect(hero().value, 'On');
    await unmount(tester);
  });

  testWidgets('a near-square portrait canvas opens the role\'s lights from '
      'the header', (tester) async {
    // 240 × 260 is square by the size system although taller than wide.
    await mountAt(tester, const Size(240, 260));
    expect(tester.takeException(), isNull);
    expect(find.byKey(const ValueKey('lights-roles-button')), findsOneWidget);
    expect(
      find.byKey(const ValueKey('lights-role-lights-button')),
      findsOneWidget,
    );
    await unmount(tester);
  });

  testWidgets('a single-role square opens its lights from the header', (
    tester,
  ) async {
    when(
      () => spaces.getLightTargetsForSpace(_room),
    ).thenReturn([_target(1, SpacesModuleDataLightTargetRole.main)]);
    await mountAt(tester, const Size(240, 240));
    expect(find.byKey(const ValueKey('lights-roles-button')), findsNothing);
    expect(
      find.byKey(const ValueKey('lights-role-lights-button')),
      findsOneWidget,
    );
    await unmount(tester);
  });

  testWidgets('the mode chip and popup name the domain in its colour', (
    tester,
  ) async {
    await mountAt(tester, const Size(584, 360));
    expect(modes.config?.title, 'Lights mode');
    await unmount(tester);
  });
}
