import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_covers_target_role.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/deck_page_activated_event.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/role_control_state_repository.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/window_covering.dart';
import 'package:fastybird_smart_panel/modules/intents/models/intents/intent.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/covers_state/covers_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/covers_targets/covers_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/intent_result/intent_result.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/grouped_covers_room_controls.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/shading_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/views/covers_targets/view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class MockShadingSpaces extends Mock implements SpacesService {}

class MockShadingDevices extends Mock implements DevicesService {}

class _Device extends Mock implements DeviceView {}

class _Cover extends Mock implements WindowCoveringDeviceView {}

class _CoverChannel extends Mock implements WindowCoveringChannelView {}

const roomId = '00000000-0000-4000-8000-000000000001';
const item = DomainViewItem(
  id: 'shading',
  domainType: DomainType.shading,
  roomId: roomId,
  title: 'Shading',
  deviceCount: 1,
);
CoversStateModel state({required bool grouped}) => CoversStateModel.fromJson({
  'has_covers': true,
  'devices_count': 1,
  'average_position': 100,
  'detected_mode': 'open',
  'is_mode_from_intent': true,
  'mode_confidence': 'exact',
  'covers_by_role': {'primary': 1},
  'roles': {
    'primary': {'position': 100, 'devices_count': 1},
  },
  if (grouped)
    'group_operations': [
      {'operation': 'open', 'commandable': true},
      {
        'operation': 'stop',
        'commandable': false,
        'reasons': ['tag_unavailable'],
      },
    ],
}, spaceId: roomId);

void main() {
  late MockShadingSpaces spaces;
  late MockShadingDevices devices;
  late BottomNavModeNotifier modes;
  late EventBus bus;
  late CoversStateModel current;
  late List<VoidCallback> listeners;
  final popup = ValueNotifier<Widget?>(null);
  setUpAll(() => registerFallbackValue(CoversMode.open));
  setUp(() {
    spaces = MockShadingSpaces();
    devices = MockShadingDevices();
    modes = BottomNavModeNotifier();
    bus = EventBus(sync: true);
    listeners = [];
    current = state(grouped: false);
    popup.value = null;
    when(() => spaces.addListener(any())).thenAnswer(
      (call) => listeners.add(call.positionalArguments.first as VoidCallback),
    );
    when(
      () => spaces.removeListener(any()),
    ).thenAnswer((call) => listeners.remove(call.positionalArguments.first));
    when(() => spaces.getCoversState(roomId)).thenAnswer((_) => current);
    // The grouped covers list the room's covers as member tiles.
    when(() => devices.devicesList).thenReturn(const []);
    when(
      () => spaces.fetchCoversState(roomId),
    ).thenAnswer((_) async => current);
    when(() => spaces.getCoversTargetsForSpace(roomId)).thenReturn([
      CoversTargetView(
        model: CoversTargetModel(
          deviceId: '00000000-0000-4000-8000-000000000002',
          deviceName: 'Cover',
          channelId: '00000000-0000-4000-8000-000000000003',
          channelName: 'Cover',
          priority: 0,
          hasPosition: true,
          hasCommand: true,
          hasTilt: false,
          role: SpacesModuleDataCoversTargetRole.primary,
          spaceId: roomId,
        ),
      ),
    ]);
    when(() => spaces.setCoversMode(roomId, any())).thenAnswer(
      (_) async => CoversIntentResult(
        success: false,
        affectedDevices: 0,
        failedDevices: 1,
      ),
    );
    locator.registerSingleton<ScreenService>(
      ScreenService(screenWidth: 1800, screenHeight: 2400, pixelRatio: 2),
      dispose: (s) => s.dispose(),
    );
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

  Future<void> mountPage(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1800, 2400);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ChangeNotifierProvider<DevicesService>.value(
        value: devices,
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: Stack(
              children: [
                const ShadingDomainViewPage(viewItem: item),
                ValueListenableBuilder<Widget?>(
                  valueListenable: popup,
                  builder: (_, child, _) => child == null
                      ? const SizedBox.shrink()
                      : Positioned(
                          bottom: 0,
                          left: 0,
                          right: 0,
                          child: Material(child: child),
                        ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    bus.fire(DeckPageActivatedEvent(itemId: item.id, item: item));
    await tester.pumpAndSettle();
  }

  Future<void> changeState(WidgetTester tester, bool grouped) async {
    current = state(grouped: grouped);
    for (final listener in List<VoidCallback>.of(listeners)) {
      listener();
    }
    await tester.pumpAndSettle();
  }

  testWidgets(
    'group rooms with configured roles have no mode popup and restore ordinary modes after transition',
    (tester) async {
      current = state(grouped: true);
      await mountPage(tester);
      expect(find.byType(GroupedCoversRoomControls), findsOneWidget);
      expect(modes.hasConfig, isFalse);
      verifyNever(() => spaces.setCoversMode(roomId, any()));
      await changeState(tester, false);
      expect(modes.hasConfig, isTrue);
      await changeState(tester, true);
      expect(modes.hasConfig, isFalse);
      verifyNever(() => spaces.setCoversMode(roomId, any()));
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets(
    'a retained physical popup cannot send or optimistically set a mode after group transition',
    (tester) async {
      await mountPage(tester);
      final physicalConfig = modes.config!;
      final context = tester.element(find.byType(ShadingDomainViewPage));
      popup.value = physicalConfig.popupBuilder(context, () {});
      await tester.pumpAndSettle();
      await changeState(tester, true);
      expect(modes.hasConfig, isFalse);
      await tester.tap(find.text('Privacy').last);
      await tester.pumpAndSettle();
      expect(modes.hasConfig, isFalse);
      verifyNever(() => spaces.setCoversMode(roomId, any()));
      popup.value = null;
      await changeState(tester, false);
      expect(modes.config!.label, physicalConfig.label);
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
  testWidgets(
    'ordinary room mode refusal is failure and does not retain a requested optimistic mode',
    (tester) async {
      await mountPage(tester);
      final original = modes.config!;
      popup.value = original.popupBuilder(
        tester.element(find.byType(ShadingDomainViewPage)),
        () {},
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Privacy').last);
      await tester.pumpAndSettle();
      verify(() => spaces.setCoversMode(roomId, CoversMode.privacy)).called(1);
      expect(modes.config!.label, original.label);
      expect(current.detectedMode, CoversMode.open);
      // A refused response must also release the mode lock so an ordinary retry is possible.
      await tester.tap(find.text('Closed').last);
      await tester.pumpAndSettle();
      verify(() => spaces.setCoversMode(roomId, CoversMode.closed)).called(1);
      expect(modes.config!.label, original.label);
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );

  group('the redesigned view at the canvas checkpoints', () {
    Future<void> mountAt(WidgetTester tester, Size size) async {
      // One design px is one logical px at DPR 2 and density 1.0.
      await locator.unregister<ScreenService>();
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
            // The landscape header's mode chip watches it, as in the deck.
            ChangeNotifierProvider<BottomNavModeNotifier>.value(value: modes),
          ],
          child: MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: const ShadingDomainViewPage(viewItem: item),
          ),
        ),
      );
      await tester.pumpAndSettle();
      bus.fire(DeckPageActivatedEvent(itemId: item.id, item: item));
      await tester.pumpAndSettle();
    }

    for (final size in const [
      Size(240, 240),
      Size(208, 304),
      Size(356, 240),
      Size(876, 540),
    ]) {
      testWidgets('$size shows the hero with Open, Stop and Close', (
        tester,
      ) async {
        await mountAt(tester, size);
        expect(tester.takeException(), isNull);
        expect(find.byKey(const ValueKey('shading-hero')), findsOneWidget);
        // Fully open: the numeral reads 100 and Open is selected.
        expect(find.text('100 %'), findsOneWidget);
        for (final operation in ['open', 'stop', 'close']) {
          final button = find.byKey(ValueKey('shading-$operation'));
          expect(button, findsOneWidget, reason: '$operation on $size');
          expect(tester.getSize(button).width, greaterThanOrEqualTo(36));
        }
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
      });
    }

    testWidgets('an offline cover shows on the idle hero line, which opens '
        'the covers', (tester) async {
      final cover = _Device();
      when(() => cover.isOnline).thenReturn(false);
      when(
        () => devices.getDevice('00000000-0000-4000-8000-000000000002'),
      ).thenReturn(cover);
      await mountAt(tester, const Size(876, 540));

      final line = find.byKey(const ValueKey('shading-hero-offline'));
      expect(
        find.descendant(of: line, matching: find.textContaining('1 offline')),
        findsOneWidget,
      );
      final feedback = tester.widget<HeroFeedback>(line);
      expect(feedback.warning, isTrue);
      expect(feedback.onTap, isNotNull);
      // The covers that still answer stay controllable.
      expect(
        tester
            .widget<HeroCard>(find.byKey(const ValueKey('shading-hero')))
            .dimmed,
        isFalse,
      );
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('a grouped member that has not reported a position reads '
        'Unknown, not 0 %, and an offline one reads Offline', (tester) async {
      _Cover member(int n, int? reported, {bool online = true}) {
        final cover = _Cover();
        final channel = _CoverChannel();
        when(() => cover.id).thenReturn('cover-$n');
        when(() => cover.name).thenReturn('Cover $n');
        when(() => cover.roomId).thenReturn(roomId);
        when(() => cover.zoneIds).thenReturn(const []);
        when(() => cover.isOnline).thenReturn(online);
        when(() => cover.windowCoveringChannel).thenReturn(channel);
        when(() => cover.windowCoveringChannels).thenReturn([channel]);
        when(() => channel.reportedPosition).thenReturn(reported);
        // The fallback a missing sample would read as.
        when(() => cover.isWindowCoveringPercentage).thenReturn(reported ?? 0);
        return cover;
      }

      final members = [
        member(1, null),
        member(2, 0),
        member(3, null, online: false),
      ];
      when(() => devices.devicesList).thenReturn(members);
      current = state(grouped: true);
      await mountAt(tester, const Size(876, 540));

      tileNamed(String name) =>
          find.byWidgetPredicate((w) => w is DomainTile && w.name == name);
      expect(tester.widget<DomainTile>(tileNamed('Cover 1')).value, 'Unknown');
      // A reported zero stays 0 %.
      expect(tester.widget<DomainTile>(tileNamed('Cover 2')).value, '0 %');
      // Offline reads as in the devices sheet, in the warning colour.
      final offline = tester.widget<DomainTile>(tileNamed('Cover 3'));
      expect(offline.value, 'Offline');
      expect(offline.warning, isTrue);
      expect(tester.widget<DomainTile>(tileNamed('Cover 1')).warning, isFalse);
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('a grouped member without a covering channel reads Unknown', (
      tester,
    ) async {
      final cover = _Cover();
      when(() => cover.id).thenReturn('cover-1');
      when(() => cover.name).thenReturn('Cover 1');
      when(() => cover.roomId).thenReturn(roomId);
      when(() => cover.zoneIds).thenReturn(const []);
      when(() => cover.isOnline).thenReturn(true);
      when(() => cover.windowCoveringChannels).thenReturn(const []);
      when(
        () => cover.windowCoveringChannel,
      ).thenThrow(StateError('No element'));
      when(() => devices.devicesList).thenReturn([cover]);
      current = state(grouped: true);
      await mountAt(tester, const Size(876, 540));

      expect(tester.takeException(), isNull);
      final tile = find.byWidgetPredicate(
        (w) => w is DomainTile && w.name == 'Cover 1',
      );
      expect(tester.widget<DomainTile>(tile).value, 'Unknown');
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('the group devices list marks an offline cover with the '
        'warning treatment', (tester) async {
      _Cover member(int n, {required bool online}) {
        final cover = _Cover();
        final channel = _CoverChannel();
        when(() => cover.id).thenReturn('cover-$n');
        when(() => cover.name).thenReturn('Cover $n');
        when(() => cover.roomId).thenReturn(roomId);
        when(() => cover.zoneIds).thenReturn(const []);
        when(() => cover.isOnline).thenReturn(online);
        when(() => cover.windowCoveringChannel).thenReturn(channel);
        when(() => cover.windowCoveringChannels).thenReturn([channel]);
        when(() => channel.reportedPosition).thenReturn(null);
        return cover;
      }

      final members = [member(1, online: true), member(2, online: false)];
      when(() => devices.devicesList).thenReturn(members);
      current = state(grouped: true);
      await mountAt(tester, const Size(876, 540));
      await tester.tap(find.byKey(const ValueKey('room-cover-devices')));
      await tester.pumpAndSettle();

      AppListRow row(String id) => tester.widget<AppListRow>(
        find.byKey(ValueKey('shading-group-device-$id')),
      );
      expect(row('cover-2').subtitle, 'Offline');
      expect(row('cover-2').warning, isTrue);
      // An online cover with no sample is Unknown, not a warning.
      expect(row('cover-1').subtitle, 'Unknown');
      expect(row('cover-1').warning, isFalse);
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('the open group devices list follows its covers\' reports', (
      tester,
    ) async {
      final deviceListeners = <VoidCallback>[];
      when(() => devices.addListener(any())).thenAnswer(
        (call) =>
            deviceListeners.add(call.positionalArguments.first as VoidCallback),
      );
      when(() => devices.removeListener(any())).thenAnswer(
        (call) => deviceListeners.remove(
          call.positionalArguments.first as VoidCallback,
        ),
      );
      final cover = _Cover();
      final channel = _CoverChannel();
      when(() => cover.id).thenReturn('cover-1');
      when(() => cover.name).thenReturn('Cover 1');
      when(() => cover.roomId).thenReturn(roomId);
      when(() => cover.zoneIds).thenReturn(const []);
      when(() => cover.isOnline).thenReturn(true);
      when(() => cover.windowCoveringChannel).thenReturn(channel);
      when(() => cover.windowCoveringChannels).thenReturn([channel]);
      when(() => channel.reportedPosition).thenReturn(20);
      when(() => cover.isWindowCoveringPercentage).thenReturn(20);
      when(() => devices.devicesList).thenReturn([cover]);
      current = state(grouped: true);
      await mountAt(tester, const Size(876, 540));
      await tester.tap(find.byKey(const ValueKey('room-cover-devices')));
      await tester.pumpAndSettle();
      AppListRow row() => tester.widget<AppListRow>(
        find.byKey(const ValueKey('shading-group-device-cover-1')),
      );
      expect(row().subtitle, '20 %');

      // With the list open, the cover moves, then drops off.
      when(() => channel.reportedPosition).thenReturn(60);
      for (final listener in List.of(deviceListeners)) {
        listener();
      }
      await tester.pump();
      await tester.pump();
      expect(row().subtitle, '60 %');

      when(() => cover.isOnline).thenReturn(false);
      for (final listener in List.of(deviceListeners)) {
        listener();
      }
      await tester.pump();
      await tester.pump();
      expect(row().subtitle, 'Offline');
      expect(row().warning, isTrue);
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('a grouped member tile follows its cover\'s reports', (
      tester,
    ) async {
      final deviceListeners = <VoidCallback>[];
      when(() => devices.addListener(any())).thenAnswer(
        (call) =>
            deviceListeners.add(call.positionalArguments.first as VoidCallback),
      );
      final cover = _Cover();
      final channel = _CoverChannel();
      when(() => cover.id).thenReturn('cover-1');
      when(() => cover.name).thenReturn('Cover 1');
      when(() => cover.roomId).thenReturn(roomId);
      when(() => cover.zoneIds).thenReturn(const []);
      when(() => cover.isOnline).thenReturn(true);
      when(() => cover.windowCoveringChannel).thenReturn(channel);
      when(() => cover.windowCoveringChannels).thenReturn([channel]);
      when(() => channel.reportedPosition).thenReturn(20);
      when(() => cover.isWindowCoveringPercentage).thenReturn(20);
      when(() => devices.devicesList).thenReturn([cover]);
      current = state(grouped: true);
      await mountAt(tester, const Size(876, 540));
      final tile = find.byWidgetPredicate(
        (w) => w is DomainTile && w.name == 'Cover 1',
      );
      expect(tester.widget<DomainTile>(tile).value, '20 %');

      // Only the devices service reports: the cover moved, then dropped off.
      when(() => channel.reportedPosition).thenReturn(60);
      when(() => cover.isWindowCoveringPercentage).thenReturn(60);
      for (final listener in List.of(deviceListeners)) {
        listener();
      }
      await tester.pump();
      await tester.pump();
      expect(tester.widget<DomainTile>(tile).value, '60 %');

      when(() => cover.isOnline).thenReturn(false);
      for (final listener in List.of(deviceListeners)) {
        listener();
      }
      await tester.pump();
      await tester.pump();
      expect(tester.widget<DomainTile>(tile).value, 'Offline');
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    });

    group('with two roles', () {
      setUpAll(() => registerFallbackValue(CoversStateRole.primary));

      setUp(() {
        CoversTargetView target(int n, SpacesModuleDataCoversTargetRole role) =>
            CoversTargetView(
              model: CoversTargetModel(
                deviceId: '00000000-0000-4000-8000-00000000001$n',
                deviceName: 'Cover $n',
                channelId: '00000000-0000-4000-8000-00000000002$n',
                channelName: 'Cover $n',
                priority: n,
                hasPosition: true,
                hasCommand: true,
                hasTilt: false,
                role: role,
                spaceId: roomId,
              ),
            );
        when(() => spaces.getCoversTargetsForSpace(roomId)).thenReturn([
          target(1, SpacesModuleDataCoversTargetRole.primary),
          target(2, SpacesModuleDataCoversTargetRole.blackout),
        ]);
        current = CoversStateModel.fromJson({
          'has_covers': true,
          'devices_count': 2,
          'average_position': 100,
          'detected_mode': 'open',
          'is_mode_from_intent': true,
          'mode_confidence': 'exact',
          'covers_by_role': {'primary': 1, 'blackout': 1},
          'roles': {
            'primary': {'position': 100, 'devices_count': 1},
            'blackout': {'position': 100, 'devices_count': 1},
          },
        }, spaceId: roomId);
        when(() => devices.getDevice(any())).thenReturn(null);
      });

      bool heroPending(WidgetTester tester) => tester
          .widget<HeroCard>(find.byKey(const ValueKey('shading-hero')))
          .dimmed;

      String? heroValue(WidgetTester tester) => tester
          .widget<HeroCard>(find.byKey(const ValueKey('shading-hero')))
          .value;

      Finder inHero(Finder matching) => find.descendant(
        of: find.byKey(const ValueKey('shading-hero')),
        matching: matching,
      );

      final notConfirmed = find.byWidgetPredicate(
        (w) => w is OutcomeIndicator && w.outcome == AppOutcome.notConfirmed,
      );

      /// Closes the hero's role (Primary), its command still in flight.
      Future<Completer<CoversIntentResult?>> closeHero(
        WidgetTester tester,
      ) async {
        final command = Completer<CoversIntentResult?>();
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.primary, any()),
        ).thenAnswer((_) => command.future);
        await mountAt(tester, const Size(876, 540));
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();
        expect(heroPending(tester), isTrue);
        return command;
      }

      testWidgets('choosing the role the hero shows keeps its pending '
          'position', (tester) async {
        final command = await closeHero(tester);
        await tester.tap(find.byKey(const ValueKey('shading-role-primary')));
        await tester.pump();
        expect(heroPending(tester), isTrue);

        command.complete(null);
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('an older hero command\'s failure leaves a newer one\'s '
          'pending position alone', (tester) async {
        final commands = <Completer<CoversIntentResult?>>[];
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.primary, any()),
        ).thenAnswer((_) {
          final command = Completer<CoversIntentResult?>();
          commands.add(command);
          return command.future;
        });
        await mountAt(tester, const Size(876, 540));

        // Close, then Open, on the same role.
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-open')));
        await tester.pump();
        expect(commands, hasLength(2));
        expect(heroValue(tester), '100');

        commands[0].complete(null);
        await tester.pump();
        expect(heroPending(tester), isTrue);
        expect(heroValue(tester), '100');

        commands[1].complete(null);
        await tester.pump();
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a role switch sends the previous role\'s slider change, '
          'whose failure leaves the new hero alone', (tester) async {
        final primary = Completer<CoversIntentResult?>();
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.primary, any()),
        ).thenAnswer((_) => primary.future);
        final blackout = Completer<CoversIntentResult?>();
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer((_) => blackout.future);
        await mountAt(tester, const Size(876, 540));

        tester
            .widget<AppSlider>(
              find.byKey(const ValueKey('shading-hero-slider')),
            )
            .onChanged!(0.3);
        await tester.pump();
        // Switching before the debounce ends still sends Primary's change.
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        verify(
          () => spaces.setRolePosition(roomId, CoversStateRole.primary, 30),
        ).called(1);

        // Blackout's own command is in flight when Primary's fails.
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();
        expect(heroPending(tester), isTrue);
        primary.complete(null);
        await tester.pump();
        expect(heroPending(tester), isTrue);

        // Past the debounce, nothing more goes out for Primary.
        await tester.pump(const Duration(seconds: 1));
        verifyNever(
          () => spaces.setRolePosition(roomId, CoversStateRole.primary, any()),
        );
        blackout.complete(null);
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a failed tile command shows the reported position again, '
          'unless a newer toggle owns the tile', (tester) async {
        current = CoversStateModel.fromJson({
          'has_covers': true,
          'devices_count': 2,
          'average_position': 75,
          'detected_mode': 'open',
          'is_mode_from_intent': true,
          'mode_confidence': 'exact',
          'covers_by_role': {'primary': 1, 'blackout': 1},
          'roles': {
            'primary': {'position': 100, 'devices_count': 1},
            'blackout': {'position': 50, 'devices_count': 1},
          },
        }, spaceId: roomId);
        final commands = <Completer<CoversIntentResult?>>[];
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer((_) {
          final command = Completer<CoversIntentResult?>();
          commands.add(command);
          return command.future;
        });
        await mountAt(tester, const Size(876, 540));
        final tile = find.byKey(const ValueKey('shading-role-blackout'));
        final toggle = find.descendant(
          of: tile,
          matching: find.byType(DomainTileToggle),
        );
        String value() => tester.widget<DomainTile>(tile).value;
        final reported = value();

        // Half open closes; the closed tile then opens.
        await tester.tap(toggle);
        await tester.pump();
        final closed = value();
        await tester.tap(toggle);
        await tester.pump();
        final opened = value();
        expect(commands, hasLength(2));
        expect({reported, closed, opened}, hasLength(3));

        // The older close fails: the newer open keeps the tile.
        commands[0].complete(null);
        await tester.pump();
        expect(value(), opened);

        // The open fails too: the tile reads the reported position at once.
        commands[1].complete(null);
        await tester.pump();
        expect(value(), reported);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      CoversStateModel positions(int primary, int blackout) =>
          CoversStateModel.fromJson({
            'has_covers': true,
            'devices_count': 2,
            'average_position': (primary + blackout) ~/ 2,
            'detected_mode': 'open',
            'is_mode_from_intent': true,
            'mode_confidence': 'exact',
            'covers_by_role': {'primary': 1, 'blackout': 1},
            'roles': {
              'primary': {'position': primary, 'devices_count': 1},
              'blackout': {'position': blackout, 'devices_count': 1},
            },
          }, spaceId: roomId);

      void slide(WidgetTester tester, double value) => tester
          .widget<AppSlider>(find.byKey(const ValueKey('shading-hero-slider')))
          .onChanged!(value);

      String tileValue(WidgetTester tester, String role) => tester
          .widget<DomainTile>(find.byKey(ValueKey('shading-role-$role')))
          .value;

      testWidgets('Stop drops the slider change still in its debounce', (
        tester,
      ) async {
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) async => null);
        when(() => spaces.stopCovers(roomId)).thenAnswer((_) async => null);
        await mountAt(tester, const Size(876, 540));

        slide(tester, 0.3);
        await tester.pump();
        expect(heroPending(tester), isTrue);
        await tester.tap(find.byKey(const ValueKey('shading-stop')));
        await tester.pump();
        expect(heroPending(tester), isFalse);

        await tester.pump(const Duration(seconds: 1));
        verify(() => spaces.stopCovers(roomId)).called(1);
        verifyNever(() => spaces.setRolePosition(roomId, any(), any()));
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('Close during the slider debounce ends the drag, so updates '
          'reach the view again', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) async => null);
        await mountAt(tester, const Size(876, 540));

        slide(tester, 0.3);
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();

        // Blackout moves to 20 %.
        current = positions(100, 20);
        for (final listener in List.of(listeners)) {
          listener();
        }
        await tester.pump();
        await tester.pump();
        expect(tileValue(tester, 'blackout'), '20 %');
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a hero change replaces the role\'s tile toggle', (
        tester,
      ) async {
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) => Completer<CoversIntentResult?>().future);
        await mountAt(tester, const Size(876, 540));

        // The tile closes Primary; the hero then sets 30 %.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-primary')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        final closed = tileValue(tester, 'primary');
        slide(tester, 0.3);
        await tester.pump();
        expect(tileValue(tester, 'primary'), isNot(closed));
        expect(tileValue(tester, 'primary'), '30 %');

        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('selecting a role whose tile toggle is settling shows its '
          'target in the hero', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer((_) => Completer<CoversIntentResult?>().future);
        await mountAt(tester, const Size(876, 540));

        // Blackout (open) closes from its tile, then becomes the hero's role.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(
          tester
              .widget<HeroCard>(find.byKey(const ValueKey('shading-hero')))
              .value,
          '0',
        );
        expect(tileValue(tester, 'blackout'), 'Closed');
        // Until the toggle resolves, the hero says it is setting.
        expect(heroPending(tester), isTrue);
        expect(inHero(find.text('Setting')), findsOneWidget);

        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('another role\'s failed tile command leaves the hero\'s '
          'pending position alone', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer((_) async => null);
        final command = await closeHero(tester);

        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.pump();
        verify(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, 0),
        ).called(1);
        expect(heroPending(tester), isTrue);

        command.complete(null);
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a refused tile command shows the reported position again '
          'at once', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer(
          (_) async => CoversIntentResult(
            success: false,
            affectedDevices: 0,
            failedDevices: 1,
          ),
        );
        await mountAt(tester, const Size(876, 540));
        final reported = tileValue(tester, 'blackout');

        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.pump();
        expect(tileValue(tester, 'blackout'), reported);
        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a command whose intent replaces the previous one stays '
          'pending until its own intent ends', (tester) async {
        final intents = IntentsRepository();
        locator.registerSingleton<IntentsRepository>(intents);
        final requests = <CoversStateRole, IntentModel>{};
        when(() => spaces.setRolePosition(roomId, any(), any())).thenAnswer((
          call,
        ) {
          // As the spaces repository does: one local space intent per
          // command, replacing the one before it.
          requests[call.positionalArguments[1] as CoversStateRole] = intents
              .createLocalSpaceIntent(
                spaceId: roomId,
                type: IntentType.spaceCoversRolePosition,
                value: const <String, dynamic>{},
                ttlMs: 35000,
              );
          return Completer<CoversIntentResult?>().future;
        });
        await mountAt(tester, const Size(876, 540));

        // Primary's slider change goes out on the switch to Blackout, whose
        // Close then replaces Primary's intent.
        slide(tester, 0.3);
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();

        // Well past the settling window, Close is still in flight.
        await tester.pump(const Duration(seconds: 3));
        expect(inHero(find.text('Setting')), findsOneWidget);
        expect(inHero(notConfirmed), findsNothing);

        // Close's own intent ends and Blackout never reports it: the hero
        // settles, then reads not confirmed.
        intents.remove(requests[CoversStateRole.blackout]!.id);
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        expect(inHero(find.text('Setting')), findsNothing);
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        intents.dispose();
      });

      testWidgets('Stop leaves no slider target for a mixed role to restore', (
        tester,
      ) async {
        final cache = RoleControlStateRepository();
        locator.registerSingleton<RoleControlStateRepository>(cache);
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) async => null);
        when(() => spaces.stopCovers(roomId)).thenAnswer((_) async => null);
        await mountAt(tester, const Size(876, 540));

        slide(tester, 0.3);
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-stop')));
        await tester.pump();

        // Primary's covers then disagree.
        current = CoversStateModel.fromJson({
          'has_covers': true,
          'devices_count': 2,
          'average_position': 80,
          'detected_mode': 'open',
          'is_mode_from_intent': true,
          'mode_confidence': 'exact',
          'covers_by_role': {'primary': 1, 'blackout': 1},
          'roles': {
            'primary': {
              'position': 60,
              'devices_count': 1,
              'is_position_mixed': true,
            },
            'blackout': {'position': 100, 'devices_count': 1},
          },
        }, spaceId: roomId);
        for (final listener in List.of(listeners)) {
          listener();
        }
        await tester.pump();
        await tester.pump();
        expect(heroValue(tester), isNot('30'));
        expect(inHero(notConfirmed), findsNothing);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        cache.dispose();
      });

      /// Primary's covers report positions that disagree.
      Future<void> reportPrimaryMixed(WidgetTester tester) async {
        current = CoversStateModel.fromJson({
          'has_covers': true,
          'devices_count': 2,
          'average_position': 80,
          'detected_mode': 'open',
          'is_mode_from_intent': true,
          'mode_confidence': 'exact',
          'covers_by_role': {'primary': 1, 'blackout': 1},
          'roles': {
            'primary': {
              'position': 60,
              'devices_count': 1,
              'is_position_mixed': true,
            },
            'blackout': {'position': 100, 'devices_count': 1},
          },
        }, spaceId: roomId);
        for (final listener in List.of(listeners)) {
          listener();
        }
        await tester.pump();
        await tester.pump();
      }

      testWidgets('a refused target leaves no cached value for a mixed role '
          'to restore', (tester) async {
        final cache = RoleControlStateRepository();
        locator.registerSingleton<RoleControlStateRepository>(cache);
        when(() => spaces.setRolePosition(roomId, any(), any())).thenAnswer(
          (_) async => CoversIntentResult(
            success: false,
            affectedDevices: 0,
            failedDevices: 1,
          ),
        );
        await mountAt(tester, const Size(876, 540));

        // No cover takes Close.
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();
        await tester.pump();
        expect(heroPending(tester), isFalse);

        // Primary's covers then disagree: the refused 0 is not shown as
        // an unconfirmed target.
        await reportPrimaryMixed(tester);
        expect(heroValue(tester), isNot('0'));
        expect(inHero(notConfirmed), findsNothing);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        cache.dispose();
      });

      testWidgets('Stop clears a slider target already sent, and its cached '
          'value', (tester) async {
        final cache = RoleControlStateRepository();
        locator.registerSingleton<RoleControlStateRepository>(cache);
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) => Completer<CoversIntentResult?>().future);
        when(() => spaces.stopCovers(roomId)).thenAnswer(
          (_) async => CoversIntentResult(
            success: true,
            affectedDevices: 2,
            failedDevices: 0,
          ),
        );
        await mountAt(tester, const Size(876, 540));

        // The slider change goes out, and the covers are moving.
        slide(tester, 0.3);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        verify(
          () => spaces.setRolePosition(roomId, CoversStateRole.primary, 30),
        ).called(1);
        expect(heroPending(tester), isTrue);

        // Stop: 30 will not be reached.
        await tester.tap(find.byKey(const ValueKey('shading-stop')));
        await tester.pump();
        await tester.pump();
        expect(heroPending(tester), isFalse);
        expect(heroValue(tester), '100');
        expect(inHero(find.text('Setting')), findsNothing);

        // Nor does a mixed report bring it back.
        await reportPrimaryMixed(tester);
        expect(heroValue(tester), isNot('30'));
        expect(inHero(notConfirmed), findsNothing);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        cache.dispose();
      });

      testWidgets('a partial Stop keeps the feedback of a role whose cover '
          'did not stop', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) => Completer<CoversIntentResult?>().future);
        await mountAt(tester, const Size(876, 540));

        // Primary closes from the hero, Blackout from its tile.
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        expect(heroPending(tester), isTrue);
        expect(tileValue(tester, 'blackout'), 'Closed');

        // Stop reaches Primary's cover; Blackout's fails.
        when(() => spaces.stopCovers(roomId)).thenAnswer(
          (_) async => CoversIntentResult(
            success: true,
            affectedDevices: 1,
            failedDevices: 1,
            failedTargets: ['00000000-0000-4000-8000-000000000012'],
          ),
        );
        await tester.tap(find.byKey(const ValueKey('shading-stop')));
        await tester.pump();
        await tester.pump();
        expect(heroPending(tester), isFalse);
        expect(tileValue(tester, 'blackout'), 'Closed');

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a Stop that does not name its failed covers keeps every '
          'role\'s feedback', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) => Completer<CoversIntentResult?>().future);
        when(() => spaces.stopCovers(roomId)).thenAnswer(
          (_) async => CoversIntentResult(
            success: true,
            affectedDevices: 1,
            failedDevices: 1,
          ),
        );
        await mountAt(tester, const Size(876, 540));

        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-stop')));
        await tester.pump();
        await tester.pump();
        // Primary's cover may be the one still moving.
        expect(heroPending(tester), isTrue);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('overlapping refused targets leave neither cached for a '
          'mixed role', (tester) async {
        final cache = RoleControlStateRepository();
        locator.registerSingleton<RoleControlStateRepository>(cache);
        final commands = <Completer<CoversIntentResult?>>[];
        when(() => spaces.setRolePosition(roomId, any(), any())).thenAnswer((
          _,
        ) {
          final command = Completer<CoversIntentResult?>();
          commands.add(command);
          return command.future;
        });
        CoversIntentResult refused() => CoversIntentResult(
          success: false,
          affectedDevices: 0,
          failedDevices: 1,
        );
        await mountAt(tester, const Size(876, 540));

        // 30 % goes out, then Close, both in flight.
        slide(tester, 0.3);
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 400));
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();
        expect(commands, hasLength(2));

        // The older is refused first, then the newer.
        commands[0].complete(refused());
        await tester.pump();
        commands[1].complete(refused());
        await tester.pump();
        await tester.pump();

        await reportPrimaryMixed(tester);
        expect(heroValue(tester), isNot('30'));
        expect(heroValue(tester), isNot('0'));
        expect(inHero(notConfirmed), findsNothing);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        cache.dispose();
      });

      testWidgets('a target sent during a Stop that is then refused does not '
          'bring back what the cache held before the Stop', (tester) async {
        final cache = RoleControlStateRepository();
        locator.registerSingleton<RoleControlStateRepository>(cache);
        // A target cached before this view's commands (an earlier visit).
        cache.set(
          RoleControlStateRepository.generateKey(roomId, 'shading', 'primary'),
          position: 30,
        );
        final close = Completer<CoversIntentResult?>();
        when(
          () => spaces.setRolePosition(roomId, any(), any()),
        ).thenAnswer((_) => close.future);
        final stop = Completer<CoversIntentResult?>();
        when(() => spaces.stopCovers(roomId)).thenAnswer((_) => stop.future);
        await mountAt(tester, const Size(876, 540));

        // Stop is in flight when Close goes out.
        await tester.tap(find.byKey(const ValueKey('shading-stop')));
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-close')));
        await tester.pump();

        // Every cover stops, then Close is refused.
        stop.complete(
          CoversIntentResult(
            success: true,
            affectedDevices: 2,
            failedDevices: 0,
          ),
        );
        await tester.pump();
        await tester.pump();
        close.complete(
          CoversIntentResult(
            success: false,
            affectedDevices: 0,
            failedDevices: 1,
          ),
        );
        await tester.pump();
        await tester.pump();

        await reportPrimaryMixed(tester);
        expect(heroValue(tester), isNot('30'));
        expect(heroValue(tester), isNot('0'));

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        cache.dispose();
      });

      testWidgets('a tile target that settled unreached reads not confirmed '
          'once its role is selected', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer(
          (_) async => CoversIntentResult(
            success: true,
            affectedDevices: 1,
            failedDevices: 0,
          ),
        );
        await mountAt(tester, const Size(876, 540));

        // Blackout closes from its tile, and still reports 100 when its
        // settling window ends.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));
        expect(tileValue(tester, 'blackout'), 'Open');

        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);

        // Away to Primary and back: still not confirmed.
        await tester.tap(find.byKey(const ValueKey('shading-role-primary')));
        await tester.pump();
        expect(inHero(notConfirmed), findsNothing);
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      Future<void> closeBlackoutUnreached(WidgetTester tester) async {
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer(
          (_) async => CoversIntentResult(
            success: true,
            affectedDevices: 1,
            failedDevices: 0,
          ),
        );
        await mountAt(tester, const Size(876, 540));

        // Blackout closes from its tile, and still reports 100 when its
        // settling window ends; the hero then shows it.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);
      }

      Future<void> awayAndBack(WidgetTester tester) async {
        await tester.tap(find.byKey(const ValueKey('shading-role-primary')));
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
      }

      testWidgets('an update that leaves the role where it was keeps its '
          'unconfirmed tile outcome', (tester) async {
        await closeBlackoutUnreached(tester);

        // An update with Blackout still at 100, as any device update brings.
        for (final listener in List.of(listeners)) {
          listener();
        }
        await tester.pump();
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);
        await awayAndBack(tester);
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a report that moves the role elsewhere ends its '
          'unconfirmed tile outcome', (tester) async {
        await closeBlackoutUnreached(tester);

        // Blackout reports 60: the hero and the role read it.
        current = positions(100, 60);
        for (final listener in List.of(listeners)) {
          listener();
        }
        await tester.pump();
        await tester.pump();
        expect(inHero(notConfirmed), findsNothing);
        await awayAndBack(tester);
        expect(inHero(notConfirmed), findsNothing);
        expect(heroValue(tester), '60');

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a tile target the hero took over stays with its role '
          'across a switch away and back', (tester) async {
        final intents = IntentsRepository();
        locator.registerSingleton<IntentsRepository>(intents);
        IntentModel? request;
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer((_) {
          request = intents.createLocalSpaceIntent(
            spaceId: roomId,
            type: IntentType.spaceCoversRolePosition,
            value: const <String, dynamic>{},
            ttlMs: 35000,
          );
          return Completer<CoversIntentResult?>().future;
        });
        await mountAt(tester, const Size(876, 540));

        // Blackout closes from its tile; the hero takes the target over
        // while the covers are still moving.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(inHero(find.text('Setting')), findsOneWidget);

        // Away to Primary and back: Blackout still reads its target.
        await tester.tap(find.byKey(const ValueKey('shading-role-primary')));
        await tester.pump();
        expect(tileValue(tester, 'blackout'), 'Closed');
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(heroValue(tester), '0');
        expect(inHero(find.text('Setting')), findsOneWidget);

        // The intent ends and Blackout never reports 0: not confirmed.
        intents.remove(request!.id);
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        intents.dispose();
      });

      testWidgets('a tile target the hero took over that settles unreached '
          'stays not confirmed on an update that leaves the role where it '
          'was', (tester) async {
        final intents = IntentsRepository();
        locator.registerSingleton<IntentsRepository>(intents);
        IntentModel? request;
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer((_) {
          request = intents.createLocalSpaceIntent(
            spaceId: roomId,
            type: IntentType.spaceCoversRolePosition,
            value: const <String, dynamic>{},
            ttlMs: 35000,
          );
          return Completer<CoversIntentResult?>().future;
        });
        await mountAt(tester, const Size(876, 540));

        // The hero takes Blackout's close over while its intent runs; the
        // intent ends and Blackout never reports 0.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        intents.remove(request!.id);
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);

        // An update with Blackout still at 100, as any device update brings.
        for (final listener in List.of(listeners)) {
          listener();
        }
        await tester.pump();
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        intents.dispose();
      });

      testWidgets('a late Stop result keeps the unconfirmed outcome of a '
          'tile toggle made after the tap', (tester) async {
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer(
          (_) async => CoversIntentResult(
            success: true,
            affectedDevices: 1,
            failedDevices: 0,
          ),
        );
        final stop = Completer<CoversIntentResult?>();
        when(() => spaces.stopCovers(roomId)).thenAnswer((_) => stop.future);
        await mountAt(tester, const Size(876, 540));

        // Stop's answer is slow; meanwhile Blackout closes from its tile and
        // still reports 100 when its settling window ends.
        await tester.tap(find.byKey(const ValueKey('shading-stop')));
        await tester.pump();
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));

        // Every cover stopped, but the toggle came after the tap.
        stop.complete(
          CoversIntentResult(
            success: true,
            affectedDevices: 2,
            failedDevices: 0,
          ),
        );
        await tester.pump();
        await tester.pump();

        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
      });

      testWidgets('a tile target outlasting its settling window keeps it '
          'while the intent runs, then the hero settles it', (tester) async {
        final intents = IntentsRepository();
        locator.registerSingleton<IntentsRepository>(intents);
        IntentModel? request;
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer((_) {
          request = intents.createLocalSpaceIntent(
            spaceId: roomId,
            type: IntentType.spaceCoversRolePosition,
            value: const <String, dynamic>{},
            ttlMs: 35000,
          );
          return Completer<CoversIntentResult?>().future;
        });
        await mountAt(tester, const Size(876, 540));

        // Blackout (open) closes from its tile; the covers are still
        // moving well past the settling window.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));
        expect(tileValue(tester, 'blackout'), 'Closed');

        // Selected now, the hero shows the target as setting.
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(heroValue(tester), '0');
        expect(inHero(find.text('Setting')), findsOneWidget);
        await tester.pump(const Duration(seconds: 3));
        expect(inHero(find.text('Setting')), findsOneWidget);

        // The intent ends and Blackout never reports 0: not confirmed.
        intents.remove(request!.id);
        await tester.pump();
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        expect(inHero(find.text('Setting')), findsNothing);
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        intents.dispose();
      });

      testWidgets('a settling tile target the hero takes over reads not '
          'confirmed when its covers never reach it', (tester) async {
        final intents = IntentsRepository();
        locator.registerSingleton<IntentsRepository>(intents);
        when(
          () => spaces.setRolePosition(roomId, CoversStateRole.blackout, any()),
        ).thenAnswer(
          (_) async => CoversIntentResult(
            success: true,
            affectedDevices: 1,
            failedDevices: 0,
          ),
        );
        await mountAt(tester, const Size(876, 540));

        // Blackout closes from its tile; no intent is left in flight.
        await tester.tap(
          find.descendant(
            of: find.byKey(const ValueKey('shading-role-blackout')),
            matching: find.byType(DomainTileToggle),
          ),
        );
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey('shading-role-blackout')));
        await tester.pump();
        expect(heroValue(tester), '0');

        // Blackout still reports 100 when the window ends.
        await tester.pump(const Duration(seconds: 3));
        await tester.pump();
        expect(inHero(find.text('Setting')), findsNothing);
        expect(inHero(notConfirmed), findsOneWidget);

        Toast.dismiss();
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump(const Duration(seconds: 6));
        intents.dispose();
      });
    });

    testWidgets('grouped covers keep the layout with the group buttons', (
      tester,
    ) async {
      current = state(grouped: true);
      await mountAt(tester, const Size(208, 304));
      expect(tester.takeException(), isNull);
      expect(find.byKey(const ValueKey('room-cover-hero')), findsOneWidget);
      expect(find.byKey(const ValueKey('room-cover-open')), findsOneWidget);
      Toast.dismiss();
      await tester.pumpWidget(const SizedBox.shrink());
    });
  });
}
