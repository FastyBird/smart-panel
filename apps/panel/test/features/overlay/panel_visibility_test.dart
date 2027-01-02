import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen_power.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_panel.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/lock.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/screen_saver.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_alert.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/services/doorbell_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import '../../helpers/screen_service.dart';
import '../../modules/cameras/camera_fixtures.dart';
import '../../modules/security/overlay_fixtures.dart';

const _room = Key('room');
const _timeout = Duration(seconds: 3);

bool _running(WidgetTester tester, Finder finder) =>
    TickerMode.getValuesNotifier(tester.element(finder)).value.enabled;

Finder _camera(String deviceId) => find.byWidgetPredicate(
  (widget) => widget is CameraSnapshotView && widget.deviceId == deviceId,
);

void _lifecycle(WidgetTester tester, List<AppLifecycleState> states) {
  for (final state in states) {
    tester.binding.handleAppLifecycleStateChanged(state);
  }
}

void main() {
  late OverlayManager overlays;
  late InactivityOverlayProvider inactivity;
  late ChannelInputOccurrencesService occurrences;
  late SecurityOverlayController security;
  late DoorbellOverlayProvider rings;
  late SecurityOverlayProvider alerts;
  late FakeSnapshots snapshots;
  late FakeCameras cameras;
  late List<bool> power;
  late ValueNotifier<bool> signage;
  late int taps;

  setUp(() {
    registerTestScreenService();
    overlays = OverlayManager();
    occurrences = ChannelInputOccurrencesService();
    security = SecurityOverlayController();
    snapshots = FakeSnapshots()
      ..result = null
      ..settleOnCancel = true;
    cameras = FakeCameras();
    final devices = FakeDevices()
      ..set(doorbell('door'))
      ..set(cameraDevice('yard'));
    signage = ValueNotifier(false);
    taps = 0;
    power = [];
    locator
      ..registerSingleton(VisualDensityService(pixelRatio: 2))
      ..registerSingleton(overlays)
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<CamerasRepository>(cameras)
      ..registerSingleton<CameraSnapshotService>(snapshots);

    alerts = SecurityOverlayProvider(
      overlayManager: overlays,
      securityController: security,
      eventBus: EventBus(),
      devicesService: devices,
      cameras: cameras,
    );
    rings = DoorbellOverlayProvider(
      overlayManager: overlays,
      occurrences: occurrences,
      devicesService: devices,
      settings: signage,
      isEnabled: () => true,
      openDevice: (_) {},
    );
  });

  tearDown(() async {
    inactivity.dispose();
    rings.dispose();
    alerts.dispose();
    occurrences.dispose();
    security.dispose();
    signage.dispose();
    overlays.dispose();
    await locator.reset();
  });

  Future<void> start(
    WidgetTester tester, {
    bool saver = false,
    bool off = true,
  }) async {
    overlays.observeLifecycle();
    alerts.init();
    rings.init();
    inactivity = InactivityOverlayProvider(
      overlayManager: overlays,
      keepAwakeChanges: signage,
      keepAwake: () => signage.value,
      screenPowerService: ScreenPowerService(
        platformOff: () async {
          power.add(false);
          return true;
        },
        platformOn: () async {
          power.add(true);
          return true;
        },
      ),
    );
    inactivity
      ..init()
      ..updateConfig(
        screenLockDuration: _timeout.inSeconds,
        hasScreenSaver: saver,
        screenPowerOff: off,
      );
    await tester.pumpWidget(
      ChangeNotifierProvider.value(
        value: overlays,
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          builder: (_, child) => PanelLayers(child: child!),
          home: Scaffold(
            body: GestureDetector(
              key: _room,
              onTap: () => taps++,
              behavior: HitTestBehavior.opaque,
              child: const Stack(
                fit: StackFit.expand,
                children: [
                  SkyPanel(landscape: true),
                  CameraSnapshotView(deviceId: 'room', semanticLabel: 'Room'),
                  Center(
                    child: BurnInDrift(
                      amplitude: Offset(3, 2),
                      interval: Duration(seconds: 1),
                      child: CircularProgressIndicator(),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> stop(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox.shrink());
    inactivity.dispose();
    rings.dispose();
    alerts.dispose();
    await tester.pump();
  }

  void alert() => security.updateStatus(
    SecurityStatusModel(
      highestSeverity: Severity.critical,
      activeAlertsCount: 1,
      hasCriticalAlert: true,
      activeAlerts: [
        SecurityAlertModel(
          id: 'alarm',
          type: SecurityAlertType.intrusion,
          severity: Severity.critical,
          sourceDeviceId: 'yard',
          timestamp: DateTime.now(),
        ),
      ],
    ),
  );

  void banner() => overlays.register(
    AppOverlayEntry(
      id: 'banner',
      priority: 200,
      displayType: OverlayDisplayType.banner,
      isActive: true,
      showProgress: true,
      title: (_) => 'Banner',
    ),
  );

  testWidgets('a panel starting inactive waits for the first resume', (
    tester,
  ) async {
    _lifecycle(tester, [AppLifecycleState.inactive]);
    await start(tester);
    expect(_running(tester, find.byKey(_room)), isFalse);
    expect(snapshots.requests, isEmpty);
    _lifecycle(tester, [AppLifecycleState.resumed]);
    await tester.pump();
    expect(_running(tester, find.byKey(_room)), isTrue);
    expect(snapshots.requests, hasLength(1));
    await stop(tester);
  });

  testWidgets('a modal blocks its peers in paint order at equal priority', (
    tester,
  ) async {
    await start(tester);
    for (final id in ['first', 'second']) {
      overlays.register(
        AppOverlayEntry(
          id: id,
          priority: 100,
          displayType: OverlayDisplayType.overlay,
          isActive: true,
          customBuilder: (_) => SizedBox(key: ValueKey('content-$id')),
        ),
      );
    }
    await tester.pump();
    expect(_running(tester, find.byKey(_room)), isFalse);
    final first = find.byKey(const ValueKey('content-first'));
    final second = find.byKey(const ValueKey('content-second'));
    expect(_running(tester, first), isFalse);
    expect(_running(tester, second), isTrue);
    overlays.show('second', displayType: OverlayDisplayType.banner);
    await tester.pump();
    expect(_running(tester, first), isTrue);
    expect(_running(tester, second), isTrue);
    expect(_running(tester, find.byKey(_room)), isFalse);
    await stop(tester);
  });

  for (final off in [true, false]) {
    testWidgets(
      'black lock, power off $off: no frames or requests for 60 s, first tap only wakes',
      (tester) async {
        await start(tester, off: off);
        snapshots.requests.single.answer.complete(FakeSnapshots.image());
        await tester.pump();
        await decode(tester);
        banner();
        await tester.pump();
        expect(_running(tester, find.byKey(_room)), isTrue);
        await tester.pump(const Duration(seconds: 2));
        expect(snapshots.requests, hasLength(2));
        await tester.pump(const Duration(seconds: 1));
        await tester.pumpAndSettle();
        expect(find.byType(LockScreen), findsOneWidget);
        expect(_running(tester, find.byKey(_room)), isFalse);
        expect(snapshots.requests.last.token!.isCancelled, isTrue);
        expect(power, off ? [false] : isEmpty);

        // AutomatedTestWidgetsFlutterBinding only delivers a frame during
        // pump if one was requested. A post-frame callback requests none.
        var drewFrame = false;
        tester.binding.addPostFrameCallback((_) => drewFrame = true);
        expect(tester.binding.hasScheduledFrame, isFalse);
        await tester.pump(const Duration(seconds: 60));
        expect(drewFrame, isFalse);
        expect(tester.binding.hasScheduledFrame, isFalse);
        expect(tester.binding.transientCallbackCount, 0);
        expect(snapshots.requests, hasLength(2));

        await tester.tapAt(const Offset(400, 300));
        await tester.pump();
        expect(taps, 0);
        expect(_running(tester, find.byKey(_room)), isTrue);
        expect(power, off ? [false, true] : isEmpty);
        await tester.tapAt(const Offset(400, 300));
        await tester.pump();
        expect(taps, 1);
        await stop(tester);
      },
    );
  }

  testWidgets('lock → ring → critical alert → ring → room, including a pause', (
    tester,
  ) async {
    cameras.answers = false;
    await start(tester);
    await tester.pump(_timeout);
    expect(power, [false]);
    expect(snapshots.requests.single.token!.isCancelled, isTrue);
    occurrences.add({
      'id': 'ring',
      'deviceId': 'door',
      'channelId': 'button',
      'channelCategory': 'doorbell',
      'event': 'single_press',
      'timestamp': DateTime.now().toUtc().toIso8601String(),
    });
    await tester.pump();
    await tester.pump();
    expect(power, [false, true]);
    expect(find.byType(LockScreen), findsNothing);
    expect(_running(tester, _camera('door')), isTrue);
    final door = tester.state(_camera('door'));
    expect(snapshots.countFor('door'), 1);
    alert();
    await tester.pump();
    expect(_running(tester, _camera('room')), isFalse);
    expect(_running(tester, _camera('door')), isFalse);
    expect(_running(tester, _camera('yard')), isTrue);
    expect(snapshots.countFor('yard'), 1);
    await tester.pump(const Duration(seconds: 6));
    expect(cameras.loaded, ['door', 'yard', 'yard']);

    // No intervening frame before the OS suspends the application.
    _lifecycle(tester, [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
    ]);
    expect(snapshots.requests.last.token!.isCancelled, isTrue);
    await tester.pump(const Duration(seconds: 15));
    expect(cameras.loaded, ['door', 'yard', 'yard']);
    expect(snapshots.requests, hasLength(3));
    _lifecycle(tester, [
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]);
    await tester.pump();
    expect(snapshots.countFor('yard'), 2);
    expect(snapshots.countFor('door'), 1);
    expect(snapshots.countFor('room'), 1);

    security.acknowledgeCurrentAlerts();
    await tester.pump();
    expect(tester.state(_camera('door')), same(door));
    expect(_running(tester, _camera('door')), isTrue);
    expect(snapshots.countFor('door'), 2);
    expect(cameras.loaded.last, 'door');
    await tester.tap(find.text('Dismiss'));
    await tester.pump();
    expect(_running(tester, _camera('room')), isTrue);
    expect(snapshots.countFor('room'), 2);
    expect(taps, 0);
    await stop(tester);
  });

  testWidgets('an alert wakes a black lock without unlocking it', (
    tester,
  ) async {
    await start(tester);
    await tester.pump(_timeout);
    alert();
    await tester.pump();
    expect(power, [false, true]);
    expect(_running(tester, _camera('yard')), isTrue);
    expect(_running(tester, find.byType(LockScreen)), isFalse);
    security.acknowledgeCurrentAlerts();
    await tester.pump();
    expect(power, [false, true, false]);
    expect(find.byType(LockScreen), findsOneWidget);
    expect(snapshots.countFor('room'), 1);
    await stop(tester);
  });

  testWidgets('an unfocused saver keeps time but never wakes room cameras', (
    tester,
  ) async {
    await start(tester, saver: true);
    await tester.pump(_timeout);
    final startTime = tester.binding.clock.now();
    var reads = 0;
    DateTime now() {
      reads++;
      return DateTime(
        2026,
        1,
        1,
        12,
        34,
        59,
      ).add(tester.binding.clock.now().difference(startTime));
    }

    overlays.show(
      InactivityOverlayIds.inactivity,
      customBuilder: (_) => ScreenSaverScreen(now: now),
    );
    await tester.pump();
    final requests = snapshots.requests.length;
    _lifecycle(tester, [AppLifecycleState.inactive]);
    await tester.pump();
    expect(find.bySemanticsLabel(RegExp('12:34')), findsOneWidget);
    await tester.pump(const Duration(seconds: 1));
    expect(find.bySemanticsLabel(RegExp('12:35')), findsOneWidget);
    expect(reads, 2);

    _lifecycle(tester, [AppLifecycleState.hidden, AppLifecycleState.paused]);
    await tester.pump(const Duration(minutes: 2));
    expect(reads, 2);
    _lifecycle(tester, [AppLifecycleState.hidden, AppLifecycleState.inactive]);
    await tester.pump();
    expect(find.bySemanticsLabel(RegExp('12:37')), findsOneWidget);
    _lifecycle(tester, [AppLifecycleState.resumed]);
    await tester.pump();
    expect(reads, 3);
    expect(snapshots.requests.length, requests);
    expect(_running(tester, find.byKey(_room)), isFalse);
    await stop(tester);
  });

  testWidgets('only a visible saver runs, including across stacked overlays', (
    tester,
  ) async {
    await start(tester, saver: true);
    await tester.pump(_timeout);
    // Count actual wall-clock reads. TickerMode alone cannot stop a Timer.
    final startTime = tester.binding.clock.now();
    var reads = 0;
    DateTime now() {
      reads++;
      final elapsed = tester.binding.clock.now().difference(startTime);
      return DateTime(2026, 1, 1, 12, 34, 59).add(elapsed);
    }

    overlays.show(
      InactivityOverlayIds.inactivity,
      customBuilder: (_) => ScreenSaverScreen(now: now),
    );
    await tester.pump();
    expect(reads, 1);
    await tester.pump(const Duration(seconds: 1));
    expect(reads, 2);
    final saver = find.byType(ScreenSaverScreen);
    expect(_running(tester, saver), isTrue);
    banner();
    await tester.pump();
    expect(_running(tester, saver), isTrue);
    alert();
    await tester.pump();
    expect(_running(tester, saver), isFalse);
    expect(_running(tester, _camera('yard')), isTrue);
    overlays.show('banner', displayType: OverlayDisplayType.fullScreen);
    await tester.pump();
    expect(_running(tester, _camera('yard')), isFalse);
    _lifecycle(tester, [AppLifecycleState.inactive]);
    overlays.hide('banner');
    await tester.pump();
    expect(_running(tester, _camera('yard')), isFalse);
    _lifecycle(tester, [AppLifecycleState.resumed]);
    await tester.pump();
    expect(_running(tester, _camera('yard')), isTrue);
    expect(_running(tester, saver), isFalse);
    final hiddenReads = reads;
    await tester.pump(const Duration(seconds: 61));
    expect(reads, hiddenReads);
    security.acknowledgeCurrentAlerts();
    await tester.pump();
    expect(_running(tester, saver), isTrue);
    expect(_running(tester, find.byKey(_room)), isFalse);
    expect(reads, hiddenReads + 1);
    await tester.pump(const Duration(seconds: 59));
    expect(reads, hiddenReads + 2);
    expect(power, isEmpty);
    await stop(tester);
  });

  testWidgets('signage stays awake and resumes once after every cover', (
    tester,
  ) async {
    signage.value = true;
    await start(tester);
    banner();
    await tester.pump();
    for (var cycle = 0; cycle < 3; cycle++) {
      await tester.pump(const Duration(minutes: 1));
      expect(_running(tester, find.byKey(_room)), isTrue);
      expect(snapshots.requests, hasLength(cycle + 1));
      overlays.show('banner', displayType: OverlayDisplayType.fullScreen);
      await tester.pump();
      await tester.pump(const Duration(minutes: 1));
      expect(_running(tester, find.byKey(_room)), isFalse);
      expect(snapshots.requests, hasLength(cycle + 1));
      overlays.show('banner', displayType: OverlayDisplayType.banner);
      await tester.pump();
      expect(snapshots.requests, hasLength(cycle + 2));
    }
    expect(power, isEmpty);
    signage.value = false;
    await tester.pump(_timeout);
    expect(power, [false]);
    await stop(tester);
  });
}
