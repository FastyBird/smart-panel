import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/scenes_module_data_scene_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_tile.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/models/intent_result.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/services/intents_service.dart';
import 'package:fastybird_smart_panel/modules/deck/types/intent_type.dart';
import 'package:fastybird_smart_panel/modules/deck/types/system_view_type.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/contact.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/views/scenes/view.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/security_screen.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_lists.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_events.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/plugins/spaces-synthetic-entry/presentation/system_pages/entry_overview.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';

import '../../modules/cameras/camera_fixtures.dart';
import '../../modules/devices/presentation/device_details/device_state_fixtures.dart';

class _Devices extends Mock implements DevicesService {}

class _Intents extends Mock implements IntentsService {}

class _Scenes extends Mock implements ScenesService {}

class _Scene extends Mock implements SceneView {}

class _Lock extends Mock implements DeviceView {}

class _Contact extends Mock implements ContactChannelView {}

final AppLocalizations _l10n = AppLocalizationsEn();

const _item = SystemViewItem(
  id: 'system-view-entry',
  viewType: SystemViewType.entry,
  title: 'Entry',
);

DeviceView _lock(
  String id,
  String name, {
  bool? locked,
  bool online = true,
  bool writable = true,
}) => LockDeviceView(
  id: id,
  type: 'test',
  category: DevicesModuleDeviceCategory.lock,
  name: name,
  isOnline: online,
  channels: [
    channel(id, Ch.lock, [
      P(Prop.valueOn, null, writable: writable),
      P(
        Prop.status,
        locked == null ? null : (locked ? 'locked' : 'unlocked'),
        at: DateTime.now(),
      ),
    ]),
  ],
);

DeviceView _door(String id, String name, {required bool open}) {
  final device = _Lock();
  final contact = _Contact();

  when(() => contact.hasDetected).thenReturn(true);
  when(() => contact.detected).thenReturn(open);
  when(() => device.id).thenReturn(id);
  when(() => device.name).thenReturn(name);
  when(() => device.isOnline).thenReturn(true);
  when(() => device.category).thenReturn(DevicesModuleDeviceCategory.door);
  when(() => device.channels).thenReturn([contact]);

  return device;
}

DeviceView _camera(String id, {required bool online}) {
  final device = _Lock();

  when(() => device.id).thenReturn(id);
  when(() => device.name).thenReturn(id);
  when(() => device.isOnline).thenReturn(online);
  when(() => device.category).thenReturn(DevicesModuleDeviceCategory.camera);
  when(() => device.channels).thenReturn(const []);

  return device;
}

SceneView _scene(String id, String name, ScenesModuleDataSceneCategory category) {
  final scene = _Scene();

  when(() => scene.id).thenReturn(id);
  when(() => scene.name).thenReturn(name);
  when(() => scene.category).thenReturn(category);
  when(() => scene.icon).thenReturn(null);

  return scene;
}

void main() {
  late _Devices devices;
  late _Intents intents;
  late _Scenes scenes;
  late SecurityOverlayController controller;
  late DeviceControlStateService controlState;
  late Set<VoidCallback> listeners;

  /// What was sent: the property and the value.
  late List<(String, Object?)> sent;
  late bool accepted;

  setUpAll(() {
    registerFallbackValue(DevicesModuleDeviceCategory.lock);
    registerFallbackValue(_l10n);
    registerFallbackValue(<PropertyCommandItem>[]);
  });

  setUp(() {
    devices = _Devices();
    intents = _Intents();
    scenes = _Scenes();
    controller = SecurityOverlayController()
      ..updateStatus(
        const SecurityStatusModel(
          armedState: ArmedState.armedHome,
          highestSeverity: Severity.info,
          activeAlertsCount: 0,
          hasCriticalAlert: false,
          activeAlerts: [],
        ),
      );

    controlState = DeviceControlStateService();
    listeners = {};
    sent = [];
    accepted = true;
    when(() => devices.addListener(any())).thenAnswer((i) {
      listeners.add(i.positionalArguments.first as VoidCallback);
    });
    when(() => devices.removeListener(any())).thenAnswer((i) {
      listeners.remove(i.positionalArguments.first);
    });
    when(() => devices.getDevice(any())).thenReturn(null);
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
      ),
    ).thenAnswer((i) async {
      for (final item
          in i.namedArguments[#properties] as List<PropertyCommandItem>) {
        sent.add((item.propertyId, item.value));
      }

      return accepted;
    });
    when(() => devices.getDevicesByCategory(any())).thenReturn(const []);
    when(() => scenes.triggerableScenes).thenReturn(const []);

    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
    locator.registerSingleton<DevicesService>(devices);
    locator.registerSingleton<DeviceControlStateService>(controlState);
    locator.registerSingleton<IntentsService>(intents);
    locator.registerSingleton<ScenesService>(scenes);
  });

  tearDown(() async {
    Toast.dismiss();
    controller.dispose();
    controlState.dispose();
    await locator.reset();
  });

  Future<void> mount(
    WidgetTester tester,
    Size size, {
    List<SingleChildWidget> providers = const [],
    String language = 'en',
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
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<SecurityOverlayController>.value(
            value: controller,
          ),
          ChangeNotifierProvider<DevicesService>.value(value: devices),
          ...providers,
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: Locale(language),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: const EntryOverviewPage(viewItem: _item),
        ),
      ),
    );
    await tester.pump();
  }

  test('a lock reports Locked, Unlocked, Offline or No data', () {
    expect(EntryLockStatus.of(_lock('a', 'A', locked: true)), EntryLockStatus.locked);
    expect(EntryLockStatus.of(_lock('a', 'A', locked: false)), EntryLockStatus.unlocked);
    expect(
      EntryLockStatus.of(_lock('a', 'A', locked: true, online: false)),
      EntryLockStatus.offline,
    );
    expect(EntryLockStatus.of(_lock('a', 'A')), EntryLockStatus.noData);
  });

  testWidgets(
    'without house-mode scenes the defaults are placeholders and the header says to set them up',
    (tester) async {
      await mount(tester, const Size(800, 480));

      expect(find.byType(SecurityAlarmCard), findsOneWidget);
      expect(find.text('Armed home'), findsWidgets);
      expect(find.text(_l10n.entry_house_modes_not_set), findsOneWidget);
      expect(find.text(_l10n.entry_mode_away), findsOneWidget);

      await tester.tap(find.text(_l10n.entry_mode_away));
      await tester.pump();

      verifyNever(
        () => intents.activateScene(any(), localizations: any(named: 'localizations')),
      );
      // A placeholder is not a button and none is shown as the current mode.
      expect(
        tester.getSemantics(find.bySemanticsLabel(_l10n.entry_mode_home)),
        matchesSemantics(
          label: _l10n.entry_mode_home,
          hasSelectedState: true,
          hasEnabledState: true,
        ),
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('runs a house-mode scene and marks it current', (tester) async {
    final modes = [
      _scene('s-away', 'Leaving', ScenesModuleDataSceneCategory.away),
      _scene('s-night', 'Good night', ScenesModuleDataSceneCategory.night),
    ];
    when(() => scenes.triggerableScenes).thenReturn(modes);
    when(
      () => intents.activateScene(
        's-night',
        localizations: any(named: 'localizations'),
      ),
    ).thenAnswer((_) async => IntentResult.success(IntentType.activateScene));

    await mount(tester, const Size(800, 480));

    expect(find.text(_l10n.entry_house_modes_not_set), findsNothing);

    await tester.tap(find.text('Good night'));
    await tester.pump();
    await tester.pump();

    verify(
      () => intents.activateScene(
        's-night',
        localizations: any(named: 'localizations'),
      ),
    ).called(1);
    expect(find.text(_l10n.entry_mode_activated), findsOneWidget);
    expect(
      tester.getSemantics(find.bySemanticsLabel('Good night')),
      matchesSemantics(
        label: 'Good night',
        isButton: true,
        isSelected: true,
        hasSelectedState: true,
        isEnabled: true,
        hasEnabledState: true,
        hasTapAction: true,
      ),
    );

    // Let the toast time out.
    await tester.pump(const Duration(seconds: 10));
    await tester.pumpAndSettle();
  });

  testWidgets('lists the locks with their state and counts the locked ones', (
    tester,
  ) async {
    final locks = [
      _lock('l1', 'Front door lock', locked: true),
      _lock('l2', 'Garage lock', locked: false),
      _lock('l3', 'Shed lock', locked: true, online: false),
    ];
    when(
      () => devices.getDevicesByCategory(DevicesModuleDeviceCategory.lock),
    ).thenReturn(locks);

    await mount(tester, const Size(800, 480));

    expect(find.text(_l10n.entry_locks_count(1, 3)), findsOneWidget);
    expect(find.byType(SecurityListRow), findsNWidgets(3));
    expect(find.text(_l10n.security_point_locked), findsOneWidget);
    expect(find.text(_l10n.security_point_unlocked), findsOneWidget);
    expect(find.text(_l10n.security_point_offline), findsOneWidget);
  });

  group('Unlock', () {
    /// The entry space has these locks, now and for who asks by id.
    Future<void> report(WidgetTester tester, List<DeviceView> locks) async {
      when(
        () => devices.getDevicesByCategory(DevicesModuleDeviceCategory.lock),
      ).thenReturn(locks);
      when(() => devices.getDevice(any())).thenAnswer(
        (i) => locks
            .where((lock) => lock.id == i.positionalArguments.first)
            .firstOrNull,
      );
      for (final listener in [...listeners]) {
        listener();
      }
      await tester.pump();
    }

    Finder unlock(String id) => find.byKey(ValueKey('unlock-$id'));
    Finder inRow(String id, String text) => find.descendant(
      of: find.byKey(ValueKey('lock-$id')),
      matching: find.text(text),
    );
    final front = _lock('l1', 'Front door', locked: true);
    final garage = _lock('l2', 'Garage', locked: true);
    final l1 = 'l1-${Prop.valueOn.json}';
    final setting = '${_l10n.security_point_locked} · ${_l10n.outcome_setting}';
    final notConfirmed =
        '${_l10n.security_point_locked} · ${_l10n.outcome_not_confirmed}';

    Future<void> confirmOpen(WidgetTester tester) async {
      await tester.tap(
        find.widgetWithText(AppDialogButton, _l10n.lock_unlock_action),
      );
      await tester.pumpAndSettle();
    }

    Future<void> confirm(WidgetTester tester, String id) async {
      await tester.tap(unlock(id));
      await tester.pumpAndSettle();
      await confirmOpen(tester);
    }

    testWidgets('asks first, and unlocks only the lock it named', (
      tester,
    ) async {
      await report(tester, [front, garage]);
      await mount(tester, const Size(800, 480));

      await tester.tap(unlock('l1'));
      await tester.pumpAndSettle();
      expect(
        find.text(_l10n.lock_unlock_confirm_title('Front door')),
        findsOneWidget,
      );
      expect(find.byType(DeviceDetailPage), findsNothing);
      await tester.tap(find.text(_l10n.button_cancel));
      await tester.pumpAndSettle();
      expect(sent, isEmpty);

      await confirm(tester, 'l1');
      expect(sent, [(l1, false)]);
      expect(inRow('l1', setting), findsOneWidget);
      expect(find.bySemanticsLabel('Front door, $setting'), findsOneWidget);
      expect(inRow('l2', _l10n.security_point_locked), findsOneWidget);
      // The count and the row say what the locks report.
      expect(find.text(_l10n.entry_locks_count(2, 2)), findsOneWidget);
      // A second, impatient tap neither asks again nor opens the device.
      await tester.tap(unlock('l1'));
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsNothing);
      expect(sent, hasLength(1));
      expect(find.byType(EntryOverviewPage), findsOneWidget);

      await tester.pump(const Duration(seconds: 5));
      expect(inRow('l1', setting), findsOneWidget);
      await report(tester, [
        _lock('l1', 'Front door', locked: false),
        garage,
      ]);
      expect(inRow('l1', _l10n.security_point_unlocked), findsOneWidget);
      expect(unlock('l1'), findsNothing);
      expect(unlock('l2'), findsOneWidget);
      expect(find.text(_l10n.entry_locks_count(1, 2)), findsOneWidget);
      expect(controlState.hasActiveState, isFalse);
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('says when it failed and when it was not confirmed', (
      tester,
    ) async {
      await report(tester, [front]);
      await mount(tester, const Size(800, 480));

      accepted = false;
      await confirm(tester, 'l1');
      expect(find.text(_l10n.action_failed), findsOneWidget);
      expect(inRow('l1', _l10n.security_point_locked), findsOneWidget);
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();

      accepted = true;
      await confirm(tester, 'l1');
      await tester.pump(const Duration(seconds: 11));
      final detail = inRow('l1', notConfirmed);
      expect(
        tester.widget<Text>(detail).style!.color,
        AppTheme.lightTheme.status(AppStatus.warning).text,
      );
      expect(unlock('l1'), findsOneWidget);
    });

    testWidgets('sends nothing more to a lock that unlocked late, while it '
        'asked again', (tester) async {
      await report(tester, [front]);
      await mount(tester, const Size(800, 480));
      await confirm(tester, 'l1');
      await tester.pump(const Duration(seconds: 11));
      expect(inRow('l1', notConfirmed), findsOneWidget);

      await tester.tap(unlock('l1'));
      await tester.pumpAndSettle();
      await report(tester, [_lock('l1', 'Front door', locked: false)]);
      await confirmOpen(tester);
      expect(sent, [(l1, false)]);
      expect(inRow('l1', _l10n.security_point_unlocked), findsOneWidget);
    });

    testWidgets('leaves a command from the page of the lock alone', (
      tester,
    ) async {
      await report(tester, [_lock('l1', 'Front door')]);
      await mount(tester, const Size(800, 480));
      accepted = false;
      await confirm(tester, 'l1');
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
      await report(tester, [front]);

      // What the row knew before its own command says nothing about this one.
      controlState
        ..setPending(
          'l1',
          'l1',
          'l1-${Prop.status.json}',
          'unlocked',
          settlingDuration: const Duration(seconds: 10),
        )
        ..setSettling('l1', 'l1', 'l1-${Prop.status.json}');
      await tester.pump();
      expect(inRow('l1', setting), findsOneWidget);
      await tester.pump(const Duration(seconds: 11));
      expect(inRow('l1', notConfirmed), findsOneWidget);
    });

    testWidgets('done while the page was closed is not left unconfirmed', (
      tester,
    ) async {
      await report(tester, [front]);
      await mount(tester, const Size(800, 480));
      await confirm(tester, 'l1');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 11));

      await report(tester, [_lock('l1', 'Front door', locked: false)]);
      await mount(tester, const Size(800, 480));
      await tester.pump();
      expect(inRow('l1', _l10n.security_point_unlocked), findsOneWidget);
      expect(controlState.hasActiveState, isFalse);
    });

    testWidgets('fits on the narrowest panel in every language, and with '
        'large text', (tester) async {
      await report(tester, [
        _lock('l1', 'Front door lock with a long name', locked: true),
      ]);
      for (final language in ['en', 'cs', 'de', 'es', 'pl', 'sk']) {
        for (final scale in [1.0, 1.5]) {
          await mount(
            tester,
            const Size(208, 400),
            language: language,
            textScale: scale,
          );
          expect(tester.takeException(), isNull, reason: '$language $scale');
          expect(unlock('l1'), findsOneWidget);
        }
      }
    });

    testWidgets('is there only for a lock the panel can unlock', (
      tester,
    ) async {
      await report(tester, [
        front,
        _lock('l2', 'Garage', locked: false),
        _lock('l3', 'Shed', locked: true, online: false),
        _lock('l4', 'Cellar', locked: true, writable: false),
        _lock('l5', 'Gate'),
      ]);
      await mount(tester, const Size(1280, 800));

      VoidCallback? tapOf(String id) =>
          tester.widget<SecurityListButton>(unlock(id)).onTap;
      expect(tapOf('l1'), isNotNull);
      expect(unlock('l2'), findsNothing);
      expect(tapOf('l3'), isNull);
      expect(unlock('l4'), findsNothing);
      expect(tapOf('l5'), isNotNull);
    });

    testWidgets('is a button of its own beside the row, for a screen reader '
        'too', (tester) async {
      await report(tester, [front]);
      await mount(tester, const Size(800, 480));

      final button = tester.getSemantics(
        find.bySemanticsLabel(_l10n.lock_unlock_named('Front door')),
      );
      final row = tester.getSemantics(
        find.bySemanticsLabel('Front door, ${_l10n.security_point_locked}'),
      );
      for (final node in [button, row]) {
        expect(node, isSemantics(isButton: true, hasTapAction: true));
      }
      expect(button.id, isNot(row.id));
      expect(button.rect.width, lessThan(row.rect.width / 2));
      expect(find.bySemanticsLabel('Front door'), findsNothing);
    });

    for (final size in const [
      Size(208, 400),
      Size(240, 240),
      Size(400, 240),
      Size(480, 320),
      Size(640, 400),
      Size(960, 540),
      Size(360, 640),
    ]) {
      testWidgets(
        'takes a tap on 48 px at ${size.width.toInt()}x${size.height.toInt()}',
        (tester) async {
          await report(tester, [
            _lock('l1', 'Front door lock with a long name', locked: true),
          ]);
          await mount(tester, size);
          if (size.width == size.height) {
            await tester.tap(find.bySemanticsLabel(_l10n.entry_locks));
            await tester.pumpAndSettle();
          }
          final button = tester.getRect(unlock('l1'));
          expect(button.height, greaterThanOrEqualTo(48));
          expect(button.width, greaterThanOrEqualTo(48));

          // Its edge takes the tap, and not the row.
          await tester.tapAt(button.topCenter + const Offset(0, 1));
          await tester.pumpAndSettle();
          expect(find.byType(AppDialog), findsOneWidget);
          await confirmOpen(tester);
          expect(sent, [(l1, false)]);
          expect(tester.takeException(), isNull);
          await tester.pump(const Duration(seconds: 11));
        },
      );
    }

    testWidgets('what became of the command is readable on narrow screens in '
        'every language', (tester) async {
      // The test font is far wider than the panel's, so it would never fit.
      // It stays loaded: this test is the last of the group.
      await tester.runAsync(() async {
        final font = FontLoader('Roboto');
        for (final weight in ['Regular', 'Medium', 'Bold']) {
          font.addFont(rootBundle.load('assets/fonts/Roboto-$weight.ttf'));
        }
        await font.load();
      });
      await report(tester, [front]);
      controlState.setPending('l1', 'l1', 'l1-${Prop.status.json}', 'unlocked');
      for (final unconfirmed in [false, true]) {
        if (unconfirmed) {
          controlState.setSettling('l1', 'l1', 'l1-${Prop.status.json}');
          await tester.pump(const Duration(seconds: 1));
        }
        for (final size in const [Size(208, 400), Size(400, 240)]) {
          for (final language in ['en', 'cs', 'de', 'es', 'pl', 'sk']) {
            for (final scale in [1.0, 1.5]) {
              await mount(tester, size, language: language, textScale: scale);
              final reason = '$size $language $scale $unconfirmed';
              expect(tester.takeException(), isNull, reason: reason);
              if (scale > 1) continue;
              final l = lookupAppLocalizations(Locale(language));
              final outcome = unconfirmed
                  ? l.outcome_not_confirmed
                  : l.outcome_setting;
              final text = tester.renderObject<RenderParagraph>(
                find.descendant(
                  of: inRow('l1', '${l.security_point_locked} · $outcome'),
                  matching: find.byType(RichText),
                ),
              );
              expect(text.didExceedMaxLines, isFalse, reason: reason);
            }
          }
        }
      }
    });
  });

  testWidgets('on Compact the house modes open from the header', (tester) async {
    await mount(tester, const Size(208, 400));

    expect(find.text(_l10n.entry_mode_away), findsNothing);
    expect(tester.takeException(), isNull);

    await tester.tap(find.bySemanticsLabel(_l10n.entry_house_modes).first);
    await tester.pumpAndSettle();

    expect(find.text(_l10n.entry_mode_away), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the square shows the alarm card; the locks open from the header', (
    tester,
  ) async {
    final locks = [_lock('l1', 'Front door lock', locked: false)];
    when(
      () => devices.getDevicesByCategory(DevicesModuleDeviceCategory.lock),
    ).thenReturn(locks);

    await mount(tester, const Size(240, 240));

    expect(find.byType(SecurityAlarmCard), findsOneWidget);
    expect(find.text('Front door lock'), findsNothing);

    await tester.tap(find.bySemanticsLabel(_l10n.entry_locks));
    await tester.pumpAndSettle();

    expect(find.text('Front door lock'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('warns about a house mode without an answer', (tester) async {
    final modes = [
      _scene('s-night', 'Good night', ScenesModuleDataSceneCategory.night),
    ];
    when(() => scenes.triggerableScenes).thenReturn(modes);
    when(
      () => intents.activateScene(
        's-night',
        localizations: any(named: 'localizations'),
      ),
    ).thenAnswer(
      (_) async => IntentResult.unconfirmed(IntentType.activateScene),
    );

    await mount(tester, const Size(800, 480));
    await tester.tap(find.text('Good night'));
    await tester.pump();
    await tester.pump();

    expect(find.text(_l10n.space_scene_unconfirmed), findsOneWidget);
    expect(find.text(_l10n.action_failed), findsNothing);

    // Let the toast time out.
    await tester.pump(const Duration(seconds: 10));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('marks only the scene that ran when two share a category', (
    tester,
  ) async {
    final modes = [
      _scene('s-away', 'Leaving', ScenesModuleDataSceneCategory.away),
      _scene('s-away-2', 'Holiday', ScenesModuleDataSceneCategory.away),
    ];
    when(() => scenes.triggerableScenes).thenReturn(modes);
    when(
      () => intents.activateScene(
        's-away',
        localizations: any(named: 'localizations'),
      ),
    ).thenAnswer((_) async => IntentResult.success(IntentType.activateScene));

    await mount(tester, const Size(800, 480));

    await tester.tap(find.text('Leaving'));
    await tester.pump();
    await tester.pump();

    bool selected(String label) => tester
        .getSemantics(find.bySemanticsLabel(label))
        .flagsCollection
        .isSelected
        .toBoolOrNull() == true;

    expect(selected('Leaving'), isTrue);
    expect(selected('Holiday'), isFalse);

    // Let the toast time out.
    await tester.pump(const Duration(seconds: 10));
    await tester.pumpAndSettle();
  });

  testWidgets('counts only online cameras as active', (tester) async {
    final cameras = [
      _camera('c1', online: true),
      _camera('c2', online: false),
    ];
    when(
      () => devices.getDevicesByCategory(DevicesModuleDeviceCategory.camera),
    ).thenReturn(cameras);

    await mount(tester, const Size(800, 480));

    expect(find.text(_l10n.entry_cameras_status_active(1)), findsOneWidget);
    expect(find.text(_l10n.entry_cameras_status_active(2)), findsNothing);
  });

  group('the Cameras row', () {
    late BottomNavModeNotifier modes;
    late SecurityEventsRepository events;

    setUp(() {
      modes = BottomNavModeNotifier();
      events = SecurityEventsRepository(dio: Dio());
      locator
        ..registerSingleton<CamerasRepository>(FakeCameras())
        ..registerSingleton<CameraSnapshotService>(FakeSnapshots());
      final cameras = [_camera('Yard', online: true)];
      final doorbells = [
        device(Kind.doorbell, name: 'Front door', [
          channel('camera', Ch.camera, const []),
        ]),
        // A doorbell without a camera is none.
        device(Kind.doorbell, const [], name: 'Back door'),
      ];
      when(
        () => devices.getDevicesByCategory(DevicesModuleDeviceCategory.camera),
      ).thenReturn(cameras);
      when(
        () =>
            devices.getDevicesByCategory(DevicesModuleDeviceCategory.doorbell),
      ).thenReturn(doorbells);
    });

    tearDown(() {
      modes.dispose();
      events.dispose();
    });

    List<SingleChildWidget> more() => [
      ChangeNotifierProvider<SecurityEventsRepository>.value(value: events),
      ChangeNotifierProvider<BottomNavModeNotifier>.value(value: modes),
    ];
    final row = find.widgetWithText(SecurityListRow, _l10n.entry_cameras);

    Future<void> expectCameras(WidgetTester tester) async {
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(SecurityScreen), findsOneWidget);
      expect(find.byType(CameraGrid), findsOneWidget);
      expect(tester.widget<PageHeader>(
        find.descendant(
          of: find.byType(SecurityScreen),
          matching: find.byType(PageHeader),
        ),
      ).onBack, isNotNull);
      expect(tester.takeException(), isNull);
    }

    testWidgets('counts doorbells with a camera, and opens the cameras', (
      tester,
    ) async {
      await mount(tester, const Size(800, 480), providers: more());
      expect(find.text(_l10n.entry_cameras_status_active(2)), findsOneWidget);

      await tester.tap(row);
      await expectCameras(tester);
      await tester.pumpWidget(const SizedBox.shrink());
    });

    testWidgets('on the square the sheet closes first', (tester) async {
      await mount(tester, const Size(240, 240), providers: more());
      await tester.tap(find.bySemanticsLabel(_l10n.entry_locks));
      await tester.pumpAndSettle();
      await tester.tap(row);
      await expectCameras(tester);

      tester.state<NavigatorState>(find.byType(Navigator)).pop();
      await tester.pumpAndSettle();
      expect(find.byType(SecurityAlarmCard), findsOneWidget);
      expect(row, findsNothing);
    });
  });

  testWidgets('the alarm card says how many entry points are open', (
    tester,
  ) async {
    final doors = [
      _door('d1', 'Front door', open: true),
      _door('d2', 'Back door', open: false),
    ];
    when(
      () => devices.getDevicesByCategory(DevicesModuleDeviceCategory.door),
    ).thenReturn(doors);

    await mount(tester, const Size(800, 480));

    expect(find.text(_l10n.security_ring_points_open(1)), findsOneWidget);
  });

  for (final size in const [Size(800, 480), Size(480, 800)]) {
    testWidgets(
      'many house modes scroll at ${size.width.toInt()}x${size.height.toInt()} and keep their height',
      (tester) async {
        final modes = [
          for (var i = 0; i < 24; i++)
            _scene('s$i', 'Mode $i', ScenesModuleDataSceneCategory.home),
        ];
        when(() => scenes.triggerableScenes).thenReturn(modes);

        await mount(tester, size);

        expect(tester.takeException(), isNull);
        expect(
          tester.getSize(find.bySemanticsLabel('Mode 0')).height,
          greaterThanOrEqualTo(SecurityMetrics.houseModeMinFor(ScreenService.sizeClassFor(size.shortestSide))),
        );

        final grid = find.ancestor(
          of: find.bySemanticsLabel('Mode 0'),
          matching: find.byType(SingleChildScrollView),
        );
        expect(grid, findsOneWidget);

        await tester.drag(grid, const Offset(0, -2000));
        await tester.pump();

        expect(find.bySemanticsLabel('Mode 23'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  }

  for (final size in const [
    Size(208, 400),
    Size(320, 480),
    Size(480, 320),
    Size(800, 480),
    Size(480, 800),
    Size(1280, 800),
    Size(800, 1280),
  ]) {
    testWidgets(
      'lays out without overflow at ${size.width.toInt()}x${size.height.toInt()}',
      (tester) async {
        final locks = [
          _lock('l1', 'Front door lock with a long name', locked: true),
          _lock('l2', 'Garage lock', locked: false),
        ];
        when(
          () => devices.getDevicesByCategory(DevicesModuleDeviceCategory.lock),
        ).thenReturn(locks);

        await mount(tester, size);

        expect(tester.takeException(), isNull);
      },
    );
  }
}
