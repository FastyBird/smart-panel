// The details that share `DeviceStateDetail`: what each kind shows, the
// commands it sends, and how the shared view follows the size and the device.
import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/camera_full_screen_page.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_lookup.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/water_heater.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/water_heater.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart'
    show HeroButtonRow;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

import '../../../cameras/camera_fixtures.dart';
import 'device_state_fixtures.dart';

class _MockDevicesService extends Mock implements DevicesService {}

class _Display extends ChangeNotifier implements DisplayRepository {
  TemperatureUnit unit = TemperatureUnit.celsius;

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      invocation.memberName == #temperatureUnit ? unit : null;
}

class _Config implements ConfigModuleService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _sizes = {
  'XS': Size(400, 240),
  'S': Size(480, 320),
  'M': Size(480, 480),
  'M+': Size(640, 400),
  'L': Size(960, 540),
  'portrait': Size(360, 640),
  '208': Size(208, 400),
  'square': Size(240, 240),
};

/// Lets a command that was not confirmed show it.
const _settled = Duration(milliseconds: 900);

void main() {
  late _MockDevicesService devices;
  late DeviceControlStateService controlState;
  late _Display display;
  late Set<VoidCallback> listeners;
  late FakeCameras cameras;
  late FakeSnapshots snapshots;
  DeviceView? current;

  /// What was sent: the property and the value.
  late List<(String, Object?)> sent;

  /// What the next command is answered with; true right away without one.
  Completer<bool>? answer;

  setUp(() {
    devices = _MockDevicesService();
    controlState = DeviceControlStateService();
    display = _Display();
    listeners = {};
    cameras = FakeCameras();
    snapshots = FakeSnapshots();
    sent = [];
    answer = null;
    when(() => devices.addListener(any())).thenAnswer((i) {
      listeners.add(i.positionalArguments.first as VoidCallback);
    });
    when(() => devices.removeListener(any())).thenAnswer((i) {
      listeners.remove(i.positionalArguments.first);
    });
    when(() => devices.getDevice(any())).thenAnswer((_) => current);
    when(() => devices.setPropertyValue(any(), any())).thenAnswer((i) {
      sent.add((
        i.positionalArguments[0] as String,
        i.positionalArguments[1] as Object?,
      ));

      return answer?.future ?? Future.value(true);
    });
    locator
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<DeviceControlStateService>(controlState)
      ..registerSingleton<EventBus>(EventBus())
      ..registerSingleton<DisplayRepository>(display)
      ..registerSingleton<CamerasRepository>(cameras)
      ..registerSingleton<CameraSnapshotService>(snapshots)
      ..registerSingleton<ConfigModuleService>(_Config());
  });

  tearDown(() async {
    controlState.dispose();
    await locator.reset();
  });

  Future<void> pump(
    WidgetTester tester,
    DeviceView view, {
    Size size = const Size(640, 400),
    Widget? child,
    bool dark = false,
    String language = 'en',
    bool page = false,
  }) async {
    current = view;
    if (locator.isRegistered<ScreenService>()) {
      locator.unregister<ScreenService>();
      locator.unregister<VisualDensityService>();
    }
    locator
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      )
      ..registerSingleton<ScreenService>(
        ScreenService(
          screenWidth: size.width * 2,
          screenHeight: size.height * 2,
          pixelRatio: 2,
        ),
      );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        key: UniqueKey(),
        locale: Locale(language),
        theme: dark
            ? AppTheme.darkThemeFor(AppAccent.blue)
            : AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: page
            ? ChangeNotifierProvider<DevicesService>.value(
                value: devices,
                child: const DeviceDetailPage(deviceId),
              )
            : child ?? buildDeviceWidget(view),
      ),
    );
    await tester.pump();
  }

  /// The device reports [view]; any device's change calls the listeners.
  Future<void> report(WidgetTester tester, DeviceView? view) async {
    current = view;
    for (final listener in [...listeners]) {
      listener();
    }
    await tester.pump();
  }

  Finder key(String id) => find.byKey(ValueKey('device-state-$id'));

  /// The value of the row [id].
  String? valueOf(WidgetTester tester, String id) {
    final row = key('row-$id');
    if (row.evaluate().isEmpty) return null;
    final texts = tester.widgetList<Text>(
      find.descendant(of: row, matching: find.byType(Text)),
    );

    return texts.last.data;
  }

  SecurityAlarmLook ring(WidgetTester tester) =>
      tester.widget<SecurityStatusRing>(find.byType(SecurityStatusRing)).look;

  String? line(WidgetTester tester) =>
      tester.widget<PageHeader>(find.byType(PageHeader)).subtitle;

  Finder inHero(String text) =>
      find.descendant(of: key('hero'), matching: find.text(text));

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.tap(finder);
    await tester.pump();
  }

  // --------------------------------------------------------------------------
  // EVERY KIND
  // --------------------------------------------------------------------------

  group('every kind', () {
    for (final kind in samples().keys) {
      testWidgets('${kind.json} fits every size', (tester) async {
        for (final MapEntry(key: name, value: size) in _sizes.entries) {
          for (final dark in [false, true]) {
            for (final view in [
              samples()[kind]!,
              // Nothing known, and a device without channels.
              device(kind, [
                for (final channel in samples()[kind]!.channels)
                  emptied(channel),
              ], name: 'A device with a name too long for a small header'),
              device(kind, const []),
              device(kind, samples()[kind]!.channels, online: false),
            ]) {
              await pump(tester, view, size: size, dark: dark);
              expect(tester.takeException(), isNull, reason: '$name $dark');
              expect(find.byType(PageHeader), findsOneWidget, reason: name);
            }
          }
        }
        await tester.pumpWidget(const SizedBox.shrink());
      });

      testWidgets('${kind.json} fits in every language, without a header too', (
        tester,
      ) async {
        for (final language in ['cs', 'de', 'es', 'pl', 'sk']) {
          for (final name in ['208', 'square', 'XS']) {
            await pump(
              tester,
              samples()[kind]!,
              size: _sizes[name]!,
              language: language,
            );
            expect(tester.takeException(), isNull, reason: '$language $name');
          }
        }
        for (final size in _sizes.values) {
          await pump(
            tester,
            samples()[kind]!,
            size: size,
            child: Scaffold(
              body: buildDeviceWidget(
                samples()[kind]!,
                config: const DeviceDetailConfig(showHeader: false),
              ),
            ),
          );
          expect(tester.takeException(), isNull, reason: '$size');
          expect(find.byType(PageHeader), findsNothing);
        }
        await tester.pumpWidget(const SizedBox.shrink());
      });

      testWidgets('${kind.json} says it is offline and takes no command', (
        tester,
      ) async {
        await pump(
          tester,
          device(kind, samples()[kind]!.channels, online: false),
        );

        expect(find.byType(DeviceOfflineState), findsOneWidget);
        expect(line(tester), startsWith('Offline'));
        for (final id in ['on', 'off', 'run', 'stop', 'start', 'close']) {
          if (key(id).evaluate().isEmpty) continue;
          await tester.tap(key(id), warnIfMissed: false);
        }
        await tester.pump();
        expect(sent, isEmpty);
        // Nor are the buttons under the overlay offered to a screen reader.
        for (final row in tester.widgetList<HeroButtonRow>(
          find.byType(HeroButtonRow),
        )) {
          expect(row.buttons.map((b) => b.onTap), everyElement(isNull));
        }
      });
    }
  });

  // --------------------------------------------------------------------------
  // WHAT EACH SHOWS
  // --------------------------------------------------------------------------

  group('lock and door', () {
    testWidgets('a lock shows its state in a ring and nothing to press', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.lock]!);

      expect(inHero('Locked'), findsOneWidget);
      expect(ring(tester).tone, AppStatus.ok);
      expect(ring(tester).style, SecurityRingStyle.solid);
      expect(valueOf(tester, 'contact'), 'Closed');
      expect(find.text('Door'), findsOneWidget);
      expect(valueOf(tester, 'battery'), '64 %');
      expect(valueOf(tester, 'lock-tampered'), 'OK');
      expect(
        find.descendant(of: key('hero'), matching: find.byType(InkWell)),
        findsNothing,
      );
    });

    testWidgets('the ring and the word sit in the middle together', (
      tester,
    ) async {
      for (final size in _sizes.values) {
        await pump(tester, samples()[Kind.lock]!, size: size);
        final hero = tester.getRect(key('hero'));
        final status = tester.getRect(find.byType(SecurityStatusRing));
        final word = tester.getRect(inHero('Locked'));
        expect(
          status.left - hero.left,
          closeTo(hero.right - word.right, 1.5),
          reason: '$size',
        );
      }
    });

    testWidgets('the lock reads its status and not what it was asked', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.lock, [
          channel('lock', Ch.lock, const [
            P(Prop.valueOn, true, writable: true),
            P(Prop.status, 'unlocked'),
          ]),
        ]),
      );
      expect(inHero('Unlocked'), findsOneWidget);
      expect(ring(tester).tone, AppStatus.warning);

      await pump(
        tester,
        device(Kind.lock, [channel('lock', Ch.lock, const [])]),
      );
      expect(inHero('No data'), findsOneWidget);
      expect(ring(tester).style, SecurityRingStyle.dashed);
    });

    testWidgets('an open door warns and says how far, an obstruction first', (
      tester,
    ) async {
      DeviceView door(String status, num percent, {bool blocked = false}) =>
          device(Kind.door, [
            channel('door', Ch.door, [
              P(Prop.status, status),
              P(Prop.obstruction, blocked),
              P(Prop.percentage, percent, unit: '%'),
            ]),
          ]);

      await pump(tester, door('closed', 0));
      expect(inHero('Closed'), findsOneWidget);
      expect(ring(tester).tone, AppStatus.info);
      expect(key('feedback'), findsNothing);

      await report(tester, door('opened', 40));
      expect(inHero('Open'), findsOneWidget);
      expect(ring(tester).tone, AppStatus.warning);
      expect(inHero('40% Open'), findsOneWidget);

      await report(tester, door('stopped', 40, blocked: true));
      expect(line(tester), isNot('Stopped'));
      expect(tester.widget<AppListRow>(key('row-obstruction')).warning, isTrue);
      expect(sent, isEmpty);
    });
  });

  group('alarm, camera and doorbell', () {
    DeviceView alarm(String state, {String? event, bool? triggered}) =>
        device(Kind.alarm, [
          channel('alarm', Ch.alarm, [
            P(Prop.state, state),
            if (event != null) P(Prop.alarmState, event),
            if (triggered != null) P(Prop.triggered, triggered),
          ]),
        ]);

    testWidgets('an alarm says how it is set', (tester) async {
      await pump(tester, alarm('armed_away', event: 'idle'));
      expect(inHero('Armed away'), findsOneWidget);
      expect(ring(tester).tone, AppStatus.ok);

      await report(tester, alarm('disarmed', event: 'idle'));
      expect(inHero('Disarmed'), findsOneWidget);
    });

    testWidgets('an alarm that went off says so before how it is set', (
      tester,
    ) async {
      await pump(tester, alarm('armed_away', event: 'triggered'));
      expect(ring(tester).tone, AppStatus.danger);
      final word = ring(tester).label;
      expect(word, isNot('Armed away'));
      expect(line(tester), contains(word));

      // An alarm without the lifecycle state has the plain trigger.
      await report(tester, alarm('armed_away', triggered: true));
      expect(ring(tester).tone, AppStatus.danger);
      await report(tester, alarm('armed_away', triggered: false));
      expect(ring(tester).tone, AppStatus.ok);
    });

    testWidgets('a lock that is neither locked nor unlocked is not called so', (
      tester,
    ) async {
      for (final kind in [Kind.door, Kind.doorbell]) {
        for (final (status, value) in [
          ('locked', 'Locked'),
          ('unlocked', 'Unlocked'),
          ('jammed', '–'),
          (null, null),
        ]) {
          await pump(
            tester,
            device(kind, [
              channel('lock', Ch.lock, [P(Prop.status, status)]),
            ]),
          );
          expect(valueOf(tester, 'lock'), value, reason: '$kind $status');
        }
      }
    });

    testWidgets('a camera that does not work warns', (tester) async {
      cameras.set(const CameraModel(deviceId: deviceId, hasPictures: false));
      DeviceView camera(String? status) => device(Kind.camera, [
        channel('camera', Ch.camera, [P(Prop.status, status)]),
        channel('microphone', Ch.microphone, const [P(Prop.active, true)]),
      ]);

      await pump(tester, camera('available'));
      expect(ring(tester).style, SecurityRingStyle.solid);
      expect(valueOf(tester, 'microphone'), 'On');

      await report(tester, camera('error'));
      expect(ring(tester).tone, AppStatus.warning);
      expect(line(tester), ring(tester).label);

      await report(tester, camera(null));
      expect(inHero('No data'), findsOneWidget);
      expect(ring(tester).style, SecurityRingStyle.dashed);
    });

    testWidgets('a doorbell says when it rang, and keeps time', (tester) async {
      await pump(tester, samples()[Kind.doorbell]!);
      expect(inHero('Pressed'), findsOneWidget);
      expect(inHero('Last ring'), findsOneWidget);
      expect(valueOf(tester, 'lock'), 'Locked');
      // The low battery is what the header has to say.
      expect(line(tester), contains('18 %'));

      await report(
        tester,
        device(Kind.doorbell, [
          channel('bell', Ch.doorbell, const [P(Prop.event, null)]),
        ]),
      );
      expect(inHero('Idle'), findsOneWidget);
      expect(inHero('Last ring'), findsNothing);
    });
  });

  // --------------------------------------------------------------------------
  // CAMERA PICTURES
  // --------------------------------------------------------------------------

  group('camera pictures', () {
    const one = CameraModel(
      deviceId: deviceId,
      hasPictures: true,
      pictures: [CameraPicture(channelId: 'camera')],
    );
    const two = CameraModel(
      deviceId: deviceId,
      hasPictures: true,
      pictures: [
        CameraPicture(channelId: 'camera'),
        CameraPicture(profileId: 'package', channelId: 'porch'),
      ],
    );
    final picture = find.byType(CameraSnapshotView);
    final statusRing = find.byType(SecurityStatusRing);

    DeviceView camera({
      String? status = 'available',
      bool person = false,
      bool vehicle = false,
      bool online = true,
    }) => device(Kind.camera, online: online, [
      channel('camera', Ch.camera, [P(Prop.status, status)]),
      channel('person', Ch.objectDetection, [
        P(Prop.detected, person),
        const P(Prop.objectType, 'person'),
      ]),
      channel('vehicle', Ch.objectDetection, [
        P(Prop.detected, vehicle),
        const P(Prop.objectType, 'vehicle'),
      ]),
      channel('light', Ch.light, const [P(Prop.valueOn, true)]),
      channel('microphone', Ch.microphone, const [P(Prop.active, false)]),
    ]);

    DeviceView doorbell({String? event = 'single_press', bool camera = true}) =>
        device(Kind.doorbell, name: 'Front door', [
          channel('bell', Ch.doorbell, [
            P(Prop.event, event, at: ago(const Duration(minutes: 12))),
          ]),
          if (camera) ...[
            channel('camera', Ch.camera, const [
              P(Prop.status, 'available'),
            ], name: 'Visitors'),
            channel('porch', Ch.camera, const [
              P(Prop.status, 'available'),
            ], name: 'Parcels'),
          ],
        ]);

    Future<void> close(WidgetTester tester) =>
        tester.pumpWidget(const SizedBox.shrink());

    testWidgets('a camera shows its picture, its status and what it detects', (
      tester,
    ) async {
      cameras.set(one);
      await pump(tester, camera(person: true, vehicle: true));
      await decode(tester);
      expect(
        find.descendant(of: key('hero'), matching: picture),
        findsOneWidget,
      );
      expect(statusRing, findsNothing);
      expect(snapshots.requests.first.highQuality, isFalse);
      expect(snapshots.requests.first.profileId, isNull);
      expect(line(tester), 'Available');
      expect(inHero('Person'), findsOneWidget);
      expect(inHero('Vehicle'), findsOneWidget);
      expect(valueOf(tester, 'light'), 'On');
      expect(valueOf(tester, 'microphone'), 'Off');
      expect(key('picture-0'), findsNothing);

      await report(tester, camera(status: 'in_use', vehicle: true));
      expect(line(tester), 'In use');
      expect(inHero('Person'), findsNothing);
      expect(inHero('Vehicle'), findsOneWidget);

      await report(tester, camera(status: 'offline'));
      expect(line(tester), 'Offline');
      expect(inHero('Vehicle'), findsNothing);
      await close(tester);
    });

    testWidgets('the card keeps its edges: no inset around the picture', (
      tester,
    ) async {
      cameras.set(one);
      await pump(tester, camera());
      final card = tester.getRect(key('hero'));
      final inside = tester.getRect(picture);
      expect(inside.left - card.left, lessThanOrEqualTo(1));
      expect(card.right - inside.right, lessThanOrEqualTo(1));
      expect(inside.top - card.top, lessThanOrEqualTo(1));
      expect(card.bottom - inside.bottom, lessThanOrEqualTo(1));
      await close(tester);
    });

    testWidgets('a camera without pictures keeps its ring and is not asked', (
      tester,
    ) async {
      cameras.set(const CameraModel(deviceId: deviceId, hasPictures: false));
      await pump(tester, camera());
      await tester.pump(const Duration(seconds: 31));
      expect(statusRing, findsOneWidget);
      expect(picture, findsNothing);
      expect(snapshots.requests, isEmpty);
    });

    testWidgets('a camera not known yet loads, and is looked up once', (
      tester,
    ) async {
      snapshots.result = null;
      await pump(tester, camera());
      expect(picture, findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('Device, Loading')), findsOneWidget);
      await report(tester, camera(person: true));
      expect(cameras.loaded, [deviceId]);

      // It turns out to have none.
      cameras.set(const CameraModel(deviceId: deviceId, hasPictures: false));
      await tester.pump();
      expect(picture, findsNothing);
      expect(statusRing, findsOneWidget);
      expect(snapshots.requests.single.token?.isCancelled, isTrue);
    });

    testWidgets('a camera that drops out and returns goes on by itself', (
      tester,
    ) async {
      cameras.set(one);
      await pump(tester, camera());
      await report(tester, camera(online: false));
      final asked = snapshots.requests.length;
      await tester.pump(const Duration(seconds: 31));
      expect(snapshots.requests, hasLength(asked));
      expect(picture, findsOneWidget);

      await report(tester, camera());
      await tester.pump(const Duration(seconds: 2));
      expect(snapshots.requests.length, greaterThan(asked));
      await close(tester);
    });

    testWidgets('a doorbell with two pictures lets one choose', (tester) async {
      cameras.set(two);
      await pump(tester, doorbell());
      expect(find.text('Visitors'), findsOneWidget);
      expect(find.text('Parcels'), findsOneWidget);
      expect(snapshots.requests.single.profileId, isNull);

      await tap(tester, key('picture-1'));
      expect(snapshots.requests.last.profileId, 'package');
      final first = tester
          .widget<HeroButtonRow>(find.byType(HeroButtonRow))
          .buttons;
      expect(first.map((b) => b.selected), [false, true]);

      // The list changes under it: the first picture is left.
      cameras.set(one);
      await tester.pump();
      expect(key('picture-0'), findsNothing);
      expect(snapshots.requests.last.profileId, isNull);
      await close(tester);
    });

    testWidgets('a doorbell with a picture says when it last rang', (
      tester,
    ) async {
      cameras.set(one);
      await pump(tester, doorbell());
      expect(inHero('Last ring · 12 min ago'), findsOneWidget);
      expect(line(tester), 'Pressed');

      await report(tester, doorbell(event: null));
      expect(inHero('Last ring · 12 min ago'), findsNothing);
      expect(line(tester), 'Idle');
      await close(tester);
    });

    testWidgets('a doorbell without a camera stays as it is', (tester) async {
      await pump(tester, doorbell(camera: false));
      expect(picture, findsNothing);
      expect(statusRing, findsOneWidget);
      expect(inHero('Pressed'), findsOneWidget);
      expect(line(tester), '12 min ago');
      expect(cameras.loaded, isEmpty);
      expect(snapshots.requests, isEmpty);
      await close(tester);
    });

    testWidgets('a doorbell that gains a camera while open loads it', (
      tester,
    ) async {
      await pump(tester, doorbell(camera: false));
      expect(cameras.loaded, isEmpty);

      await report(tester, doorbell());
      expect(cameras.loaded, [deviceId]);
      expect(picture, findsOneWidget);

      // A value that changes is no reason to load again; a camera is.
      await report(tester, doorbell(event: null));
      expect(cameras.loaded, [deviceId]);
      await report(tester, doorbell(camera: false));
      await report(tester, doorbell());
      expect(cameras.loaded, [deviceId, deviceId]);
      await close(tester);
    });

    testWidgets('a lookup that fails is repeated while the page is open', (
      tester,
    ) async {
      cameras.answers = false;
      await pump(tester, doorbell());
      expect(cameras.loaded, hasLength(1));
      await tester.pump(CameraLookup.firstDelay);
      expect(cameras.loaded, hasLength(2));

      // Without a camera there is nothing to ask for.
      await report(tester, doorbell(camera: false));
      await tester.pump(CameraLookup.maxDelay);
      expect(cameras.loaded, hasLength(2));

      await report(tester, doorbell());
      cameras.answers = true;
      await tester.pump(CameraLookup.firstDelay);
      expect(cameras.loaded, hasLength(4));
      await tester.pump(CameraLookup.maxDelay * 2);
      expect(cameras.loaded, hasLength(4));

      cameras.answers = false;
      await report(tester, doorbell(camera: false));
      await report(tester, doorbell());
      await close(tester);
      await tester.pump(CameraLookup.maxDelay * 2);
      expect(cameras.loaded, hasLength(5));
    });

    testWidgets('without a header a doorbell says its state and last ring', (
      tester,
    ) async {
      cameras.set(one);
      await pump(
        tester,
        doorbell(),
        child: Scaffold(
          body: buildDeviceWidget(
            doorbell(),
            config: const DeviceDetailConfig(showHeader: false),
          ),
        ),
      );
      expect(inHero('Pressed · Last ring · 12 min ago'), findsOneWidget);
      await close(tester);
    });

    testWidgets('without a header the hero says the status', (tester) async {
      cameras.set(one);
      Widget detail(DeviceView view) => Scaffold(
        body: buildDeviceWidget(
          view,
          config: const DeviceDetailConfig(showHeader: false),
        ),
      );
      await pump(tester, camera(), child: detail(camera()));
      expect(inHero('Available'), findsOneWidget);

      await report(tester, camera(status: 'error'));
      expect(key('warning'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a tap opens the picture on the whole screen', (tester) async {
      final handle = tester.ensureSemantics();
      cameras.set(two);
      await pump(tester, doorbell());
      await decode(tester);
      await tap(tester, key('picture-1'));
      expect(
        tester.getSemantics(find.byKey(const ValueKey('camera-picture'))),
        isSemantics(isButton: true, hasTapAction: true),
      );

      await tester.tap(find.byKey(const ValueKey('camera-picture')));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(CameraFullScreenPage), findsOneWidget);
      expect(snapshots.requests.last.highQuality, isTrue);
      expect(snapshots.requests.last.profileId, 'package');
      await close(tester);
      handle.dispose();
    });

    for (final dark in [false, true]) {
      testWidgets('fit every size${dark ? ' in the dark' : ''}', (
        tester,
      ) async {
        cameras.set(two);
        for (final MapEntry(key: name, value: size) in _sizes.entries) {
          for (final (result, header) in [
            (FakeSnapshots.image, true),
            (() => const SnapshotFailure(), false),
          ]) {
            snapshots.result = result;
            final view = doorbell();
            await pump(
              tester,
              view,
              size: size,
              dark: dark,
              child: Scaffold(
                body: buildDeviceWidget(
                  view,
                  config: DeviceDetailConfig(showHeader: header),
                ),
              ),
            );
            await decode(tester);
            expect(tester.takeException(), isNull, reason: '$name $header');
            expect(
              tester.getSize(picture).height,
              greaterThan(60),
              reason: '$name $header',
            );
          }
        }
        await close(tester);
      });
    }
  });

  // --------------------------------------------------------------------------
  // SWITCHES
  // --------------------------------------------------------------------------

  group('outlet, switch and pump', () {
    DeviceView outlet(bool? on, {DateTime? at, bool writable = true}) => device(
      Kind.outlet,
      [onOff('outlet', Ch.outlet, on, at: at, writable: writable), meter()],
    );

    testWidgets('an outlet shows its power and switches', (tester) async {
      await pump(tester, outlet(true));
      expect(inHero('Power now'), findsOneWidget);
      expect(line(tester), 'On · 42 W');
      expect(valueOf(tester, 'meter-voltage'), '231 V');
      expect(valueOf(tester, 'meter'), isNull);

      await tap(tester, key('off'));
      expect(sent, [('outlet-${Prop.valueOn.json}', false)]);
      await tester.pump(_settled);
    });

    testWidgets('an outlet without a meter says On or Off', (tester) async {
      await pump(
        tester,
        device(Kind.outlet, [onOff('outlet', Ch.outlet, false)]),
      );
      expect(line(tester), 'Off');
      expect(inHero('Power now'), findsNothing);
      await tap(tester, key('off'));
      // It is off already.
      expect(sent, isEmpty);
    });

    testWidgets('an outlet that only reports has its buttons disabled', (
      tester,
    ) async {
      await pump(tester, outlet(true, writable: false));
      await tap(tester, key('off'));
      expect(sent, isEmpty);
    });

    testWidgets('a command shows Setting, then Not confirmed', (tester) async {
      answer = Completer();
      await pump(tester, outlet(true));
      await tap(tester, key('off'));

      expect(
        find.descendant(of: key('outcome'), matching: find.text('Setting')),
        findsOneWidget,
      );
      // It shows what was asked.
      expect(line(tester), 'Off');

      answer!.complete(true);
      await tester.pump();
      await tester.pump(_settled);
      expect(line(tester), 'Not confirmed');
      expect(
        find.descendant(
          of: key('hero'),
          matching: find.textContaining('Not confirmed'),
        ),
        findsOneWidget,
      );
    });

    testWidgets('the report ends the command, also one before the answer', (
      tester,
    ) async {
      await pump(tester, outlet(true));
      await tap(tester, key('off'));
      await report(tester, outlet(false));
      expect(key('outcome'), findsNothing);
      expect(line(tester), 'Off');

      answer = Completer();
      await tap(tester, key('on'));
      await report(tester, outlet(true));
      expect(key('outcome'), findsOneWidget);
      answer!.complete(true);
      await tester.pump();
      await tester.pump();
      expect(key('outcome'), findsNothing);
      await tester.pump(_settled);
      expect(line(tester), 'On · 42 W');
    });

    testWidgets("another device's update or an old report ends nothing", (
      tester,
    ) async {
      final at = DateTime(2026, 12, 17, 10);
      await pump(tester, outlet(true, at: at));
      await tap(tester, key('off'));
      await report(tester, outlet(true, at: at));
      expect(line(tester), 'Off');
      expect(key('outcome'), findsOneWidget);

      // The same old value, reported while it settles, says nothing either.
      await report(
        tester,
        outlet(true, at: at.add(const Duration(milliseconds: 200))),
      );
      expect(key('outcome'), findsOneWidget);

      await tester.pump(_settled);
      expect(line(tester), 'Not confirmed');
      await report(
        tester,
        outlet(true, at: at.add(const Duration(milliseconds: 200))),
      );
    });

    testWidgets('once it was not confirmed, only a new report ends it', (
      tester,
    ) async {
      final at = DateTime(2026, 12, 17, 10);
      await pump(tester, outlet(true, at: at));
      await tap(tester, key('off'));
      await tester.pump(_settled);
      expect(line(tester), 'Not confirmed');

      await report(tester, outlet(true, at: at));
      expect(line(tester), 'Not confirmed');

      await report(
        tester,
        outlet(true, at: at.add(const Duration(seconds: 5))),
      );
      expect(line(tester), 'On · 42 W');
    });

    testWidgets('a command that fails says so and shows what is reported', (
      tester,
    ) async {
      answer = Completer();
      await pump(tester, outlet(true));
      await tap(tester, key('off'));
      answer!.complete(false);
      await tester.pump();
      await tester.pump();

      expect(find.text('Action could not be processed'), findsOneWidget);
      expect(key('outcome'), findsNothing);
      expect(line(tester), 'On · 42 W');
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    });

    testWidgets('a newer command is not undone by an older one that fails', (
      tester,
    ) async {
      final first = answer = Completer<bool>();
      await pump(tester, outlet(true));
      await tap(tester, key('off'));
      answer = Completer();
      await tap(tester, key('on'));
      first.complete(false);
      await tester.pump();

      expect(find.text('Action could not be processed'), findsNothing);
      expect(key('outcome'), findsOneWidget);
      answer!.complete(true);
      await tester.pump();
      expect(sent.map((s) => s.$2), [false, true]);
      await tester.pump(_settled);
    });

    testWidgets('All on sends only to the channels that are off', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.switcher]!);
      expect(inHero('1 of 2'), findsOneWidget);
      expect(line(tester), '1 of 2 on');

      await tap(tester, key('on'));
      expect(sent, [('wall-${Prop.valueOn.json}', true)]);
      expect(line(tester), '2 of 2 on');
      await tester.pump(_settled);
    });

    testWidgets('All off leaves a channel that only reports alone', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.switcher, [
          onOff('a', Ch.switcher, true),
          onOff('b', Ch.switcher, true, writable: false),
        ]),
      );
      await tap(tester, key('off'));
      expect(sent, [('a-${Prop.valueOn.json}', false)]);
      await tester.pump(_settled);
    });

    testWidgets('a channel row switches its channel and shows its feedback', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.switcher]!);
      expect(tester.widget<AppListRow>(key('row-ceiling')).selected, isTrue);

      await tap(tester, key('row-ceiling'));
      expect(sent, [('ceiling-${Prop.valueOn.json}', false)]);
      expect(tester.widget<AppListRow>(key('row-ceiling')).subtitle, 'Setting');
      expect(tester.widget<AppListRow>(key('row-wall')).subtitle, isNull);
      await tester.pump(_settled);
      expect(
        tester.widget<AppListRow>(key('row-ceiling')).subtitle,
        'Not confirmed',
      );
    });

    testWidgets('a pump runs, and warns of a leak', (tester) async {
      DeviceView pumpDevice(bool wet) => device(Kind.pump, [
        onOff('pump', Ch.switcher, true),
        channel('flow', Ch.flow, const [P(Prop.rate, 0.72, unit: 'm³/h')]),
        leak(wet),
      ]);
      await pump(tester, pumpDevice(false));
      expect(inHero('Running'), findsOneWidget);
      expect(find.text('Flow'), findsOneWidget);
      expect(valueOf(tester, 'flow'), '0.72 m³/h');
      expect(valueOf(tester, 'leak'), 'Dry');

      await report(tester, pumpDevice(true));
      expect(line(tester), 'Leak detected');
      expect(tester.widget<AppListRow>(key('row-leak')).warning, isTrue);
      await tap(tester, key('off'));
      expect(sent, hasLength(1));
      await tester.pump(_settled);
    });
  });

  // --------------------------------------------------------------------------
  // WATER
  // --------------------------------------------------------------------------

  group('valve and sprinkler', () {
    DeviceView valve(bool? open) => device(Kind.valve, name: 'Main valve', [
      onOff(
        'valve',
        Ch.valve,
        open,
        more: const [P(Prop.remaining, 90, unit: 's')],
      ),
    ]);

    testWidgets('a valve closes at once and asks before it opens', (
      tester,
    ) async {
      await pump(tester, valve(true));
      expect(ring(tester).style, SecurityRingStyle.solid);
      expect(inHero('2 min left'), findsOneWidget);
      expect(key('open'), findsNothing);
      await tap(tester, key('close'));
      expect(sent, [('valve-${Prop.valueOn.json}', false)]);
      await report(tester, valve(false));

      sent.clear();
      expect(key('close'), findsNothing);
      await tap(tester, key('open'));
      await tester.pumpAndSettle();
      expect(find.text('Open Main valve?'), findsOneWidget);
      expect(sent, isEmpty);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(sent, isEmpty);

      await tap(tester, key('open'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Open valve').last);
      await tester.pumpAndSettle();
      expect(sent, [('valve-${Prop.valueOn.json}', true)]);
      await tester.pump(_settled);
    });

    testWidgets('a valve removed while it asks is not opened', (tester) async {
      await pump(tester, valve(false));
      await tap(tester, key('open'));
      await tester.pumpAndSettle();
      await report(tester, null);
      await tester.tap(find.text('Open valve').last);
      await tester.pumpAndSettle();
      expect(sent, isEmpty);
    });

    testWidgets('a valve that does not say where it stands takes either', (
      tester,
    ) async {
      await pump(tester, valve(null));
      expect(key('open'), findsOneWidget);
      expect(key('close'), findsOneWidget);
      expect(ring(tester).style, SecurityRingStyle.dashed);
    });

    DeviceView sprinkler({num? seconds, bool on = false}) =>
        device(Kind.sprinkler, name: 'Garden', [
          onOff(
            'valve',
            Ch.valve,
            on,
            more: [P(Prop.duration, seconds, unit: 's', writable: true)],
          ),
        ]);

    testWidgets('a sprinkler with a run time runs for it', (tester) async {
      await pump(tester, sprinkler(seconds: 600));
      expect(find.text('Run 10 min'), findsOneWidget);
      await tap(tester, key('run'));
      expect(sent, [('valve-${Prop.valueOn.json}', true)]);
      expect(inHero('Running'), findsOneWidget);
      await report(tester, sprinkler(seconds: 600, on: true));
      await tap(tester, key('stop'));
      expect(sent.last, ('valve-${Prop.valueOn.json}', false));
      await tester.pump(_settled);
    });

    testWidgets('a sprinkler without a run time asks first', (tester) async {
      await pump(tester, sprinkler());
      await tap(tester, key('run'));
      await tester.pumpAndSettle();
      expect(find.text('Run Garden?'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(sent, isEmpty);

      await tap(tester, key('run'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Run').last);
      await tester.pumpAndSettle();
      expect(sent, [('valve-${Prop.valueOn.json}', true)]);
      await tester.pump(_settled);
    });
  });

  group('robot vacuum', () {
    DeviceView vacuum({bool on = false, String? status = 'charging'}) =>
        device(Kind.robotVacuum, [
          onOff('vacuum', Ch.robotVacuum, on, more: [P(Prop.status, status)]),
          battery(level: 100),
        ]);

    testWidgets('it says what it does and takes Start and Stop any time', (
      tester,
    ) async {
      await pump(tester, vacuum(on: true));
      expect(inHero('Charging'), findsOneWidget);
      expect(line(tester), 'Charging · Battery 100 %');

      // It reports on while it charges: Start is sent all the same.
      await tap(tester, key('start'));
      expect(sent, [('vacuum-${Prop.valueOn.json}', true)]);
      await report(tester, vacuum(status: 'docking'));
      await tap(tester, key('stop'));
      expect(sent.last, ('vacuum-${Prop.valueOn.json}', false));
      expect(sent, hasLength(2));
      await tester.pump(_settled);
    });

    testWidgets('without a status it is on or off', (tester) async {
      await pump(tester, vacuum(on: true, status: null));
      expect(inHero('On'), findsOneWidget);
    });
  });

  group('water heater', () {
    DeviceView heaterDevice({
      bool? on = true,
      num? target = 55,
      bool heating = true,
      bool writable = true,
    }) => device(Kind.waterHeater, [
      heater(on: on, target: target, heating: heating, writable: writable),
      channel('water', Ch.temperature, const [
        P(Prop.temperature, 52, unit: '°C'),
      ]),
    ]);

    AppSlider slider(WidgetTester tester) =>
        tester.widget<AppSlider>(key('slider'));

    testWidgets('it shows and sets the target, sent once on release', (
      tester,
    ) async {
      await pump(tester, heaterDevice());
      expect(line(tester), 'Heating to 55°');
      expect(slider(tester).value, closeTo(0.5, 0.001));

      slider(tester).onChanged!(0.6);
      await tester.pump();
      expect(sent, isEmpty);
      expect(find.textContaining('60', findRichText: true), findsWidgets);
      slider(tester).onChangeEnd!(0.6);
      await tester.pump();
      expect(sent, [('heater-${Prop.temperature.json}', 60.0)]);
      expect(line(tester), 'Heating to 60°');
      await tester.pump(_settled);
    });

    testWidgets('in °F it shows °F and sends °C', (tester) async {
      display.unit = TemperatureUnit.fahrenheit;
      await pump(tester, heaterDevice());
      expect(line(tester), 'Heating to 131°');
      // 86 to 176 °F: the middle is 131, two steps on is 133 °F.
      slider(tester).onChangeEnd!(47 / 90);
      await tester.pump();
      expect(sent, [('heater-${Prop.temperature.json}', 56.1)]);
      await tester.pump(_settled);
    });

    testWidgets('off it has no slider, and its power button turns it on', (
      tester,
    ) async {
      await pump(tester, heaterDevice(on: false));
      expect(inHero('Off'), findsOneWidget);
      expect(key('slider'), findsNothing);
      await tap(tester, key('power'));
      expect(sent, [('heater-${Prop.valueOn.json}', true)]);
      expect(key('slider'), findsOneWidget);
      await tester.pump(_settled);
    });

    testWidgets('one that has not said if it is on takes either', (
      tester,
    ) async {
      await pump(tester, heaterDevice(on: null, writable: false));
      expect(key('off'), findsNothing);
      expect(key('power'), findsNothing);

      await pump(tester, heaterDevice(on: null));
      expect(inHero('No data'), findsOneWidget);
      // A power button would show it as off.
      expect(key('power'), findsNothing);
      await tap(tester, key('off'));
      expect(sent, [('heater-${Prop.valueOn.json}', false)]);
      expect(key('on'), findsNothing);
      expect(key('power'), findsOneWidget);
      await tester.pump(_settled);
    });

    testWidgets('a heater that only reports has a slider that does not move', (
      tester,
    ) async {
      await pump(tester, heaterDevice(writable: false));
      expect(slider(tester).onChanged, isNull);
      expect(slider(tester).onChangeEnd, isNull);
    });

    testWidgets('without the header the power is in the hero', (tester) async {
      final view = heaterDevice();
      await pump(
        tester,
        view,
        child: Scaffold(
          body: WaterHeaterDeviceDetail(
            device: view as WaterHeaterDeviceView,
            config: const DeviceDetailConfig(showHeader: false),
          ),
        ),
      );
      expect(
        find.descendant(of: key('hero'), matching: key('power')),
        findsOneWidget,
      );
      await tap(tester, key('power'));
      expect(sent, [('heater-${Prop.valueOn.json}', false)]);
      await tester.pump(_settled);
    });
  });

  // --------------------------------------------------------------------------
  // INPUTS AND GENERIC
  // --------------------------------------------------------------------------

  group('inputs', () {
    testWidgets('the one used last is the hero, the rest are rows', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.inputController]!);
      expect(inHero('F1'), findsOneWidget);
      expect(inHero('Pressed · 2 min ago'), findsOneWidget);
      expect(line(tester), 'Read only · 4 inputs');
      expect(valueOf(tester, 'f1'), 'Pressed · 2 min');
      expect(valueOf(tester, 'f2'), 'Idle');
      expect(valueOf(tester, 'door-in'), 'On');
      expect(valueOf(tester, 'supply'), '3.2 V');
    });

    testWidgets('of several used buttons the newest is the hero', (
      tester,
    ) async {
      final buttons = [
        for (final (id, minutes) in [('F1', 9), ('F2', 3), ('F3', 40)])
          channel(id, Ch.button, [
            P(Prop.event, 'press', at: ago(Duration(minutes: minutes))),
          ], name: id),
        channel('F4', Ch.button, const [P(Prop.event, 'press')], name: 'F4'),
      ];
      for (final order in [buttons, buttons.reversed.toList()]) {
        await pump(tester, device(Kind.inputController, order));
        expect(inHero('F2'), findsOneWidget);
      }
    });

    testWidgets('a held button says so, and one without a name its number', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.inputController, [
          channel('held', Ch.button, const [P(Prop.detected, true)]),
          channel('other', Ch.button, const [
            P(Prop.event, 'shake'),
          ], name: 'Shaker'),
          channel('level', Ch.analogInput, const [
            P(Prop.value, 4.8),
            P(Prop.unit, 'V'),
          ], name: 'Level'),
        ]),
      );
      expect(valueOf(tester, 'held'), 'Held');
      expect(tester.widget<AppListRow>(key('row-held')).title, 'Input 1');
      // An event not known here keeps its own word.
      expect(valueOf(tester, 'other'), 'shake');
      expect(valueOf(tester, 'level'), '4.8 V');
    });

    testWidgets('a short name leaves its room to the value', (tester) async {
      await pump(tester, samples()[Kind.inputController]!, size: _sizes['XS']!);
      // What the paddings, the gap and the outline leave.
      final row =
          tester.getSize(key('row-f1')).width -
          AppListRowMetrics.paddingStart -
          AppListRowMetrics.paddingEndControl -
          AppListRowMetrics.gap;
      final value = tester.getSize(find.text('Pressed · 2 min')).width;
      expect(value, greaterThan(row * AppListRowMetrics.trailingShare));
    });

    testWidgets('the time goes on while nothing is reported', (tester) async {
      final pressed = DateTime.now().subtract(const Duration(seconds: 59));
      await pump(
        tester,
        device(Kind.inputController, [
          channel('f1', Ch.button, [P(Prop.event, 'press', at: pressed)]),
        ]),
      );
      final builds = tester.widget<AppListRow>(key('row-f1')).hashCode;
      await tester.pump(const Duration(seconds: 31));
      expect(tester.widget<AppListRow>(key('row-f1')).hashCode, isNot(builds));
    });
  });

  group('generic', () {
    testWidgets(
      'it lists what the device reports, the device information last',
      (tester) async {
        await pump(tester, samples()[Kind.generic]!);
        expect(key('grid'), findsOneWidget);
        expect(key('hero'), findsNothing);
        expect(find.text('Uptime'), findsOneWidget);
        expect(find.text('12 days'), findsOneWidget);
        expect(valueOf(tester, 'info-${Prop.linkQuality.json}'), '61 %');
        expect(valueOf(tester, 'info-${Prop.connectionType.json}'), 'Wired');
        final rows = tester
            .widgetList<AppListRow>(find.byType(AppListRow))
            .toList();
        expect(rows.first.title, 'Uptime');
      },
    );

    testWidgets('a channel with a row keeps the rest of what it reports', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.generic, [
          battery(level: 64, status: 'low'),
          channel('meter', Ch.electricalPower, const [
            P(Prop.power, 42, unit: 'W'),
            P(Prop.overCurrent, false),
          ], name: 'Boiler'),
          channel('info', Ch.deviceInformation, const [
            P(Prop.model, 'X1'),
            P(Prop.status, 'connected'),
          ]),
        ]),
      );
      final rows = [
        for (final row in tester.widgetList<AppListRow>(
          find.byType(AppListRow),
        ))
          row.title,
      ];
      expect(rows, [
        'Power',
        'Battery',
        'Battery · Status',
        'Boiler · Over current',
        'Model',
        'Status',
      ]);
      expect(valueOf(tester, 'battery'), '64 %');
      expect(valueOf(tester, 'battery-${Prop.status.json}'), 'Low Battery');
      expect(valueOf(tester, 'meter-${Prop.overCurrent.json}'), 'Off');
    });

    testWidgets('a value of another kind than expected is still listed', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.generic, [
          channel('info', Ch.deviceInformation, const [
            P(Prop.linkQuality, 'excellent'),
          ]),
          channel('flow', Ch.flow, const [P(Prop.rate, 'slow')], name: 'Pipe'),
          channel('input', Ch.analogInput, const [
            P(Prop.value, 'high'),
          ], name: 'Level'),
        ]),
      );
      expect(valueOf(tester, 'info-${Prop.linkQuality.json}'), 'excellent');
      expect(valueOf(tester, 'flow-${Prop.rate.json}'), 'slow');
      expect(valueOf(tester, 'input-${Prop.value.json}'), 'high');
    });

    testWidgets('a detector or button reporting text keeps its value', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.generic, [
          channel('leak', Ch.leak, const [P(Prop.detected, 'wet')]),
          channel('button', Ch.button, const [
            P(Prop.event, 'press'),
            P(Prop.detected, 'pushed'),
          ], name: 'Bell'),
          channel('door', Ch.binaryInput, const [
            P(Prop.state, 'ajar'),
          ], name: 'Door'),
        ]),
      );
      expect(valueOf(tester, 'leak'), '–');
      expect(valueOf(tester, 'leak-${Prop.detected.json}'), 'wet');
      expect(valueOf(tester, 'button'), startsWith('Pressed'));
      expect(valueOf(tester, 'button-${Prop.event.json}'), isNull);
      expect(valueOf(tester, 'button-${Prop.detected.json}'), 'pushed');
      // A binary input names a state it does not know.
      expect(valueOf(tester, 'door'), 'ajar');
      expect(valueOf(tester, 'door-${Prop.state.json}'), isNull);
    });

    testWidgets('a button keeps the value its row does not say', (
      tester,
    ) async {
      final event = 'button-${Prop.event.json}';
      final detected = 'button-${Prop.detected.json}';
      Future<void> pumpButton(List<P> properties) => pump(
        tester,
        device(Kind.generic, [
          channel('button', Ch.button, properties, name: 'Bell'),
        ]),
      );

      await pumpButton(const [
        P(Prop.event, 'long_press'),
        P(Prop.detected, true),
      ]);
      expect(valueOf(tester, 'button'), 'Held');
      expect(valueOf(tester, detected), isNull);
      expect(valueOf(tester, event), 'Long press');

      await pumpButton(const [
        P(Prop.event, 'long_press'),
        P(Prop.detected, false),
      ]);
      expect(valueOf(tester, 'button'), 'Long press');
      expect(valueOf(tester, detected), 'Off');
      expect(valueOf(tester, event), isNull);

      // Idle is what a button that is not held reports.
      await pumpButton(const [P(Prop.detected, false)]);
      expect(valueOf(tester, 'button'), 'Idle');
      expect(valueOf(tester, detected), isNull);
    });

    testWidgets('the unit of an analog input is listed without a number', (
      tester,
    ) async {
      final unit = 'input-${Prop.unit.json}';
      for (final (value, row, rest) in [
        (4.8, '4.8 V', null),
        ('high', '–', 'V'),
        (null, '–', 'V'),
      ]) {
        await pump(
          tester,
          device(Kind.generic, [
            channel('input', Ch.analogInput, [
              P(Prop.value, value),
              const P(Prop.unit, 'V'),
            ], name: 'Level'),
          ]),
        );
        expect(valueOf(tester, 'input'), row);
        expect(valueOf(tester, unit), rest, reason: '$value');
      }
    });

    testWidgets('a binary input reporting yes or no has one row', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.generic, [
          channel('door', Ch.binaryInput, const [
            P(Prop.state, true),
          ], name: 'Door'),
        ]),
      );
      expect(valueOf(tester, 'door'), 'On');
      expect(valueOf(tester, 'door-${Prop.state.json}'), isNull);
    });

    testWidgets('a detector reporting an unknown word is not clear', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.generic, [
          for (final category in [Ch.smoke, Ch.contact])
            channel(category.json!, category, const [
              P(Prop.detected, 'alarm'),
            ]),
          channel('known', Ch.motion, const [P(Prop.detected, 'false')]),
        ]),
      );
      for (final category in [Ch.smoke, Ch.contact]) {
        expect(valueOf(tester, category.json!), '–');
        expect(
          valueOf(tester, '${category.json}-${Prop.detected.json}'),
          'alarm',
        );
      }
      expect(valueOf(tester, 'known'), 'Clear');
      expect(valueOf(tester, 'known-${Prop.detected.json}'), isNull);
    });

    testWidgets('without a value it says it has no controls', (tester) async {
      await pump(tester, device(Kind.generic, const []));
      expect(key('empty'), findsOneWidget);
    });

    testWidgets('the square shows the values on the page', (tester) async {
      await pump(tester, samples()[Kind.generic]!, size: _sizes['square']!);
      expect(key('list'), findsNothing);
      expect(key('grid'), findsOneWidget);
    });
  });

  // --------------------------------------------------------------------------
  // THE SQUARE'S SHEET
  // --------------------------------------------------------------------------

  group('on the square', () {
    testWidgets('the list is in a sheet that follows and acts', (tester) async {
      await pump(tester, samples()[Kind.switcher]!, size: _sizes['square']!);
      expect(key('row-ceiling'), findsNothing);
      await tap(tester, key('list'));
      await tester.pumpAndSettle();
      expect(tester.widget<AppListRow>(key('row-ceiling')).selected, isTrue);

      await report(
        tester,
        device(Kind.switcher, [
          onOff('ceiling', Ch.switcher, false, name: 'Ceiling'),
          onOff('wall', Ch.switcher, false, name: 'Wall lamp'),
        ]),
      );
      await tester.pump();
      expect(tester.widget<AppListRow>(key('row-ceiling')).selected, isFalse);

      await tap(tester, key('row-wall'));
      expect(sent, [('wall-${Prop.valueOn.json}', true)]);
      await tester.pump(_settled);
    });

    testWidgets('the sheet closes with the detail', (tester) async {
      final view = samples()[Kind.outlet]! as OutletDeviceView;
      final shown = ValueNotifier(true);
      await pump(
        tester,
        view,
        size: _sizes['square']!,
        child: ValueListenableBuilder<bool>(
          valueListenable: shown,
          builder: (_, value, _) => value
              ? OutletDeviceDetail(device: view)
              : const SizedBox.shrink(),
        ),
      );
      await tap(tester, key('list'));
      await tester.pumpAndSettle();
      expect(key('row-meter-voltage'), findsOneWidget);

      shown.value = false;
      await tester.pumpAndSettle();
      expect(key('row-meter-voltage'), findsNothing);
      shown.dispose();
    });
  });

  // --------------------------------------------------------------------------
  // THE PAGE
  // --------------------------------------------------------------------------

  group('the device page', () {
    testWidgets('has one header for every kind', (tester) async {
      for (final view in samples().values) {
        await pump(tester, view, page: true);
        expect(find.byType(PageHeader), findsOneWidget, reason: view.name);
        expect(find.byType(Scaffold), findsOneWidget, reason: view.name);
      }
    });

    testWidgets('says the device is gone, with a way back', (tester) async {
      final missing = find.byKey(const ValueKey('device-not-found'));
      await pump(tester, samples()[Kind.lock]!, page: true);
      expect(inHero('Locked'), findsOneWidget);
      expect(missing, findsNothing);

      // It is removed while its page is open.
      await report(tester, null);
      expect(missing, findsOneWidget);
      expect(key('hero'), findsNothing);
      expect(find.text('Back'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
