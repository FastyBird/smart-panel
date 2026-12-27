import 'package:event_bus/event_bus.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_alert.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/alert_camera_picture.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import '../../helpers/screen_service.dart';
import '../cameras/camera_fixtures.dart';
import '../devices/presentation/device_details/device_state_fixtures.dart'
    show Kind;
import 'overlay_fixtures.dart';

final AppLocalizations _l = AppLocalizationsEn();

SecurityAlertModel _alert(
  String id,
  Severity severity, {
  String? message,
  int minutesAgo = 0,
  SecurityAlertType type = SecurityAlertType.smoke,
  String? device,
  bool acknowledged = false,
}) => SecurityAlertModel(
  id: id,
  type: type,
  severity: severity,
  sourceDeviceId: device,
  message: message,
  timestamp: DateTime.now().subtract(Duration(minutes: minutesAgo)),
  acknowledged: acknowledged,
);

void main() {
  late OverlayManager manager;
  late SecurityOverlayController controller;
  late SecurityOverlayProvider provider;

  late FakeDevices devices;
  late FakeCameras cameras;

  AppOverlayEntry entry() => manager.getEntry(SecurityOverlayIds.alert)!;

  setUp(() {
    manager = OverlayManager();
    controller = SecurityOverlayController();
    devices = FakeDevices();
    cameras = FakeCameras();
    provider = SecurityOverlayProvider(
      overlayManager: manager,
      securityController: controller,
      eventBus: EventBus(),
      devicesService: devices,
      cameras: cameras,
    )..init();
  });

  tearDown(() {
    provider.dispose();
  });

  test('lists the first alerts as rows with the total for +N more', () {
    final alerts = [
      _alert('a', Severity.critical, message: 'Water leak'),
      _alert('b', Severity.warning, message: 'Window open'),
      _alert(
        'c',
        Severity.info,
        message: 'Smoke sensor offline',
        minutesAgo: 5,
      ),
      _alert('d', Severity.info, message: 'Door open', minutesAgo: 30),
    ];

    controller.updateStatus(
      SecurityStatusModel(
        highestSeverity: Severity.critical,
        activeAlertsCount: alerts.length,
        hasCriticalAlert: true,
        activeAlerts: alerts,
      ),
    );

    expect(manager.isActive(SecurityOverlayIds.alert), isTrue);
    expect(entry().displayType, OverlayDisplayType.overlay);
    // An alert: the room accent stays off its actions.
    expect(entry().alert, isTrue);
    expect(entry().content, isNull);
    expect(entry().rows.map((r) => r.label(_l)).toList(), [
      'Water leak',
      'Window open',
      'Smoke sensor offline',
    ]);
    expect(entry().rows.map((r) => r.status).toList(), [
      AppStatus.danger,
      AppStatus.warning,
      AppStatus.info,
    ]);
    expect(entry().rowTotal, 4);
    expect(entry().actions.map((a) => a.label(_l)).toList(), [
      'Open security',
      'Acknowledge',
    ]);
    expect(entry().actions.first.style, OverlayActionStyle.outlined);
    expect(entry().actions.last.style, OverlayActionStyle.filled);
  });

  test('Acknowledge hides the card', () {
    final alerts = [_alert('a', Severity.critical)];

    controller.updateStatus(
      SecurityStatusModel(
        highestSeverity: Severity.critical,
        activeAlertsCount: 1,
        hasCriticalAlert: true,
        activeAlerts: alerts,
      ),
    );

    entry().actions.last.onPressed!();

    expect(manager.isActive(SecurityOverlayIds.alert), isFalse);
  });

  test('offers Acknowledge alone when there is no Security view to open', () {
    provider.dispose();
    manager = OverlayManager();
    provider = SecurityOverlayProvider(
      overlayManager: manager,
      securityController: controller,
      eventBus: EventBus(),
      devicesService: devices,
      cameras: cameras,
      canOpenSecurity: () => false,
    )..init();

    controller.updateStatus(
      SecurityStatusModel(
        highestSeverity: Severity.critical,
        activeAlertsCount: 1,
        hasCriticalAlert: true,
        activeAlerts: [_alert('a', Severity.critical)],
      ),
    );

    expect(manager.isActive(SecurityOverlayIds.alert), isTrue);
    expect(entry().actions.map((a) => a.label(_l)).toList(), ['Acknowledge']);
  });

  test('keeps the alert up when its Security view went away', () {
    var canOpen = true;
    provider.dispose();
    manager = OverlayManager();
    provider = SecurityOverlayProvider(
      overlayManager: manager,
      securityController: controller,
      eventBus: EventBus(),
      devicesService: devices,
      cameras: cameras,
      canOpenSecurity: () => canOpen,
    )..init();

    controller.updateStatus(
      SecurityStatusModel(
        highestSeverity: Severity.critical,
        activeAlertsCount: 1,
        hasCriticalAlert: true,
        activeAlerts: [_alert('a', Severity.critical)],
      ),
    );
    expect(entry().actions.first.label(_l), 'Open security');

    // The display became a signage board while the card was up.
    canOpen = false;
    entry().actions.first.onPressed!();

    expect(manager.isActive(SecurityOverlayIds.alert), isTrue);
  });

  group('the picture', () {
    SecurityAlertModel fromCamera(
      String device, {
      String? id,
      Severity severity = Severity.critical,
      bool acknowledged = false,
      int minutesAgo = 0,
    }) => _alert(
      id ?? 'alert-$device',
      severity,
      type: SecurityAlertType.intrusion,
      device: device,
      acknowledged: acknowledged,
      minutesAgo: minutesAgo,
    );

    void update(List<SecurityAlertModel> alerts) => controller.updateStatus(
      SecurityStatusModel(
        highestSeverity: alerts.isEmpty ? Severity.info : Severity.critical,
        activeAlertsCount: alerts.length,
        hasCriticalAlert: alerts.isNotEmpty,
        activeAlerts: alerts,
      ),
    );

    bool shown() => manager.isActive(SecurityOverlayIds.alert);

    /// The camera whose picture the card shows.
    String? camera() {
      final media = entry().media as AlertCameraPicture?;
      if (media != null) expect(media.key, ValueKey(media.deviceId));

      return media?.deviceId;
    }

    setUp(() {
      devices
        ..set(cameraDevice('yard'))
        ..set(cameraDevice('garage'))
        ..set(doorbell('door'))
        ..set(doorbell('bell', cameras: const []))
        ..set(cameraDevice('sensor', category: Kind.sensor));
    });

    test('is of the camera or the doorbell that raised the alert', () {
      for (final id in ['yard', 'door']) {
        update([fromCamera(id)]);
        expect(camera(), id);
      }
    });

    test('is not there for an alert from anything else', () {
      for (final source in ['sensor', 'bell', 'unknown', null]) {
        update([_alert('a', Severity.critical, device: source)]);
        expect(shown(), isTrue);
        expect(camera(), isNull, reason: '$source');
      }
      expect(cameras.loaded, isEmpty);
    });

    test('is not there for a camera known to have none', () {
      cameras.set(const CameraModel(deviceId: 'yard', hasPictures: false));
      update([fromCamera('yard')]);
      expect(camera(), isNull);

      // The next camera may have one.
      update([fromCamera('yard'), fromCamera('garage', minutesAgo: 1)]);
      expect(camera(), 'garage');
    });

    test('leaves the rows as they are', () {
      update([
        fromCamera('yard', severity: Severity.warning),
        _alert('smoke', Severity.critical, message: 'Smoke'),
      ]);
      expect(camera(), 'yard');
      expect(entry().rows.first.label(_l), 'Smoke');
    });

    test('is found behind the rows the card lists', () {
      update([
        for (var i = 0; i < 4; i++)
          _alert('smoke-$i', Severity.critical, minutesAgo: i),
        fromCamera('yard', severity: Severity.warning),
      ]);
      expect(camera(), 'yard');
    });

    test('moves on when its alert is acknowledged', () {
      update([
        fromCamera('yard'),
        fromCamera('garage', minutesAgo: 1),
        _alert('smoke', Severity.critical, minutesAgo: 2),
      ]);
      expect(camera(), 'yard');

      controller.acknowledgeAlert('alert-yard');
      expect(camera(), 'garage');

      update([
        fromCamera('yard', acknowledged: true),
        fromCamera('garage', acknowledged: true, minutesAgo: 1),
        _alert('smoke', Severity.critical, minutesAgo: 2),
      ]);
      expect(shown(), isTrue);
      expect(camera(), isNull);
    });

    test('follows the devices and what is known of the cameras', () {
      devices.remove('yard');
      update([fromCamera('yard')]);
      expect(camera(), isNull);

      // The panel may learn of the device after the alert.
      devices.set(cameraDevice('yard'));
      expect(camera(), 'yard');

      cameras.set(const CameraModel(deviceId: 'yard', hasPictures: false));
      expect(camera(), isNull);
      cameras.set(
        const CameraModel(
          deviceId: 'yard',
          hasPictures: true,
          pictures: [CameraPicture()],
        ),
      );
      expect(camera(), 'yard');

      devices.remove('yard');
      expect(camera(), isNull);
      expect(shown(), isTrue);
    });

    test('a device that changes does not draw the card again', () {
      update([fromCamera('yard')]);
      var drawn = 0;
      manager.addListener(() => drawn++);
      for (var i = 0; i < 5; i++) {
        devices.set(cameraDevice('lamp', category: Kind.lighting, name: '$i'));
      }
      expect(drawn, 0);
    });

    test('looks its camera up, and again when its channels change', () {
      fakeAsync((async) {
        update([fromCamera('yard')]);
        async.flushMicrotasks();
        expect(cameras.loaded, ['yard']);

        // Other news of the alerts and of the device change nothing.
        update([fromCamera('yard'), _alert('smoke', Severity.critical)]);
        devices.set(cameraDevice('yard', name: 'Yard'));
        async.flushMicrotasks();
        expect(cameras.loaded, ['yard']);

        devices.set(cameraDevice('yard', cameras: const ['package']));
        async.flushMicrotasks();
        expect(cameras.loaded, ['yard', 'yard']);

        // It shows again later: what was known may be old by then.
        update([]);
        expect(shown(), isFalse);
        update([fromCamera('yard')]);
        async.flushMicrotasks();
        expect(cameras.loaded, hasLength(3));
        expect(async.pendingTimers, isEmpty);
      });
    });

    test('looks the next camera up only once it is needed', () {
      fakeAsync((async) {
        cameras.answers = false;
        update([fromCamera('yard'), fromCamera('garage', minutesAgo: 1)]);
        async.elapse(const Duration(minutes: 5));
        expect(cameras.loaded.toSet(), {'yard'});

        cameras.set(const CameraModel(deviceId: 'yard', hasPictures: false));
        async.flushMicrotasks();
        expect(camera(), 'garage');
        expect(cameras.loaded, contains('garage'));
        provider.dispose();
      });
    });

    test('asks cameras known to have none one at a time, and all of them', () {
      fakeAsync((async) {
        for (final id in ['yard', 'garage', 'door']) {
          cameras.set(CameraModel(deviceId: id, hasPictures: false));
        }
        cameras.answers = false;
        update([
          fromCamera('yard'),
          fromCamera('garage', minutesAgo: 1),
          fromCamera('door', minutesAgo: 2),
        ]);
        expect(cameras.loaded, ['yard']);

        async.elapse(const Duration(seconds: 4));
        expect(cameras.loaded, ['yard', 'garage', 'door']);
        expect(async.pendingTimers, hasLength(1));

        cameras.answers = true;
        async.elapse(const Duration(minutes: 5));
        expect(cameras.loaded, hasLength(6));
        expect(async.pendingTimers, isEmpty);
      });
    });

    test('asks the camera it shows before those known to have none', () {
      fakeAsync((async) {
        for (final id in ['yard', 'garage']) {
          cameras.set(CameraModel(deviceId: id, hasPictures: false));
        }
        cameras.answers = false;
        update([
          fromCamera('yard'),
          fromCamera('garage', minutesAgo: 1),
          fromCamera('door', minutesAgo: 2),
        ]);
        expect(camera(), 'door');
        expect(cameras.loaded, ['door']);

        async.elapse(const Duration(seconds: 4));
        expect(cameras.loaded, ['door', 'yard', 'garage']);
        provider.dispose();
      });
    });

    test('repeats a failed lookup for as long as the card shows it', () {
      fakeAsync((async) {
        cameras.answers = false;
        update([fromCamera('yard')]);
        async.elapse(const Duration(seconds: 5));
        expect(cameras.loaded, hasLength(2));

        controller.acknowledgeCurrentAlerts();
        expect(shown(), isFalse);
        async.elapse(const Duration(minutes: 5));
        expect(cameras.loaded, hasLength(2));

        controller.updateStatus(SecurityStatusModel.empty);
        update([fromCamera('garage')]);
        async.flushMicrotasks();
        provider.dispose();
        async.elapse(const Duration(minutes: 5));
        expect(cameras.loaded, hasLength(3));
        expect(devices.isListenedTo, isFalse);
        expect(async.pendingTimers, isEmpty);
      });
    });

    testWidgets('ten updates of the status keep it running', (tester) async {
      registerTestScreenService();
      if (!locator.isRegistered<VisualDensityService>()) {
        locator.registerSingleton(VisualDensityService(pixelRatio: 2));
      }
      final snapshots = FakeSnapshots();
      locator
        ..registerSingleton<CameraSnapshotService>(snapshots)
        ..registerSingleton<DevicesService>(devices);
      addTearDown(() {
        locator
          ..unregister<CameraSnapshotService>()
          ..unregister<DevicesService>();
      });
      update([fromCamera('yard')]);
      await tester.pumpWidget(
        ChangeNotifierProvider<OverlayManager>.value(
          value: manager,
          child: MaterialApp(
            theme: AppTheme.lightTheme,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            builder: (context, child) =>
                Stack(children: [child!, const OverlayRenderer()]),
            home: const Scaffold(),
          ),
        ),
      );

      final picture = find.byType(CameraSnapshotView);
      final view = tester.widget<CameraSnapshotView>(picture);
      expect(view.overlayId, SecurityOverlayIds.alert);
      expect(view.semanticLabel, 'yard');
      final states = {tester.state(picture)};
      for (var i = 0; i < 10; i++) {
        update([
          _alert('smoke-$i', Severity.critical),
          fromCamera('yard', minutesAgo: 1),
        ]);
        devices.set(cameraDevice('yard', name: 'Yard $i'));
        await tester.pump();
        states.add(tester.state(picture));
      }
      expect(states, hasLength(1));
      expect(snapshots.requests, hasLength(1));
      expect(
        tester.widget<CameraSnapshotView>(picture).semanticLabel,
        'Yard 9',
      );

      // Another camera's picture is another one.
      update([fromCamera('garage')]);
      await tester.pump();
      await tester.pump();
      expect(tester.state(picture), isNot(states.single));
      expect(snapshots.requests.last.deviceId, 'garage');

      update([]);
      await tester.pump();
      expect(picture, findsNothing);
      final asked = snapshots.requests.length;
      await tester.pump(const Duration(minutes: 1));
      expect(snapshots.requests, hasLength(asked));
    });
  });
}
