import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/scenes_module_data_scene_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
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
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/contact.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/lock.dart';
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

class _LockChannel extends Mock implements LockChannelView {}

class _Contact extends Mock implements ContactChannelView {}

final AppLocalizations _l10n = AppLocalizationsEn();

const _item = SystemViewItem(
  id: 'system-view-entry',
  viewType: SystemViewType.entry,
  title: 'Entry',
);

DeviceView _lock(String id, String name, {bool? locked, bool online = true}) {
  final device = _Lock();
  final channel = _LockChannel();

  if (locked == null) {
    when(() => channel.locked).thenThrow(StateError('no state'));
  } else {
    when(() => channel.locked).thenReturn(locked);
  }
  when(() => device.id).thenReturn(id);
  when(() => device.name).thenReturn(name);
  when(() => device.isOnline).thenReturn(online);
  when(() => device.channels).thenReturn([channel]);

  return device;
}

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

  setUpAll(() {
    registerFallbackValue(DevicesModuleDeviceCategory.lock);
    registerFallbackValue(_l10n);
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

    when(() => devices.getDevicesByCategory(any())).thenReturn(const []);
    when(() => scenes.triggerableScenes).thenReturn(const []);

    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
    locator.registerSingleton<IntentsService>(intents);
    locator.registerSingleton<ScenesService>(scenes);
  });

  tearDown(() async {
    Toast.dismiss();
    controller.dispose();
    await locator.reset();
  });

  Future<void> mount(
    WidgetTester tester,
    Size size, {
    List<SingleChildWidget> providers = const [],
  }) async {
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
