// The details that share `DeviceStateDetail`: what each kind shows, the
// commands it sends, and how the shared view follows the size and the device.
import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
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
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/water_heater.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/water_heater.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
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

/// Intents of the gateway, none of them on the property a lock reports.
class _Intents extends ChangeNotifier implements IntentsRepository {
  void change() => notifyListeners();

  @override
  bool isPropertyLocked(
    String deviceId,
    String? channelId,
    String? propertyId,
  ) => false;

  @override
  String? getIntentIdForProperty(
    String deviceId,
    String? channelId,
    String? propertyId,
  ) => null;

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

  /// What was sent as one command for several properties.
  late List<List<(String, Object?)>> batches;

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
    batches = [];
    answer = null;
    registerFallbackValue(<PropertyCommandItem>[]);
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
      ),
    ).thenAnswer((i) {
      batches.add([
        for (final item
            in i.namedArguments[#properties] as List<PropertyCommandItem>)
          (item.propertyId, item.value),
      ]);

      return answer?.future ?? Future.value(true);
    });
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
        for (final id in [
          'on',
          'off',
          'run',
          'stop',
          'start',
          'close',
          'unlock',
        ]) {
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
    testWidgets('a lock shows its state in a ring', (tester) async {
      await pump(tester, samples()[Kind.lock]!);

      expect(inHero('Locked'), findsOneWidget);
      expect(ring(tester).tone, AppStatus.ok);
      expect(ring(tester).style, SecurityRingStyle.solid);
      expect(valueOf(tester, 'contact'), 'Closed');
      expect(find.text('Door'), findsOneWidget);
      expect(valueOf(tester, 'battery'), '64 %');
      expect(valueOf(tester, 'lock-tampered'), 'OK');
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

    DeviceView lock(
      String? status, {
      List<P> command = const [P(Prop.valueOn, null, writable: true)],
      bool statusWritable = false,
      bool online = true,
    }) => device(Kind.lock, name: 'Front door', online: online, [
      channel('lock', Ch.lock, [
        ...command,
        P(Prop.status, status, writable: statusWritable, at: DateTime.now()),
      ]),
    ]);
    final on = 'lock-${Prop.valueOn.json}';

    Future<void> confirm(WidgetTester tester) async {
      await tap(tester, key('unlock'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(AppDialogButton, 'Unlock'));
      await tester.pumpAndSettle(const Duration(milliseconds: 50));
    }

    bool canUnlock(WidgetTester tester) =>
        tester
            .widget<HeroButtonRow>(find.byType(HeroButtonRow))
            .buttons
            .single
            .onTap !=
        null;

    testWidgets('a lock unlocks only after a yes', (tester) async {
      await pump(tester, lock('locked'));

      await tap(tester, key('unlock'));
      await tester.pumpAndSettle();
      expect(find.text('Unlock Front door?'), findsOneWidget);
      expect(batches, isEmpty);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(batches, isEmpty);

      await tap(tester, key('unlock'));
      await tester.pumpAndSettle();
      await tester.tapAt(const Offset(4, 4));
      await tester.pumpAndSettle();
      expect(find.text('Unlock Front door?'), findsNothing);
      expect(batches, isEmpty);

      await confirm(tester);
      expect(batches, [
        [(on, false)],
      ]);
      await tester.pump(const Duration(seconds: 11));
    });

    testWidgets('it stays locked on screen until the lock says otherwise', (
      tester,
    ) async {
      answer = Completer();
      await pump(tester, lock('locked'));
      await confirm(tester);
      expect(inHero('Setting'), findsOneWidget);
      expect(inHero('Locked'), findsOneWidget);
      expect(canUnlock(tester), isFalse);

      // The gateway has passed it on; the bolt is still turning.
      answer!.complete(true);
      await tester.pump(const Duration(seconds: 5));
      expect(inHero('Setting'), findsOneWidget);
      expect(inHero('Locked'), findsOneWidget);
      await report(tester, lock('locked'));
      expect(inHero('Setting'), findsOneWidget);

      await report(tester, lock('unlocked'));
      expect(inHero('Unlocked'), findsOneWidget);
      expect(inHero('Setting'), findsNothing);
      expect(ring(tester).tone, AppStatus.warning);
      expect(key('unlock'), findsNothing);
      expect(controlState.hasActiveState, isFalse);
    });

    testWidgets('a lock that never says it has unlocked is not confirmed', (
      tester,
    ) async {
      await pump(tester, lock('locked'));
      await confirm(tester);
      await tester.pump(const Duration(seconds: 11));
      expect(line(tester), 'Not confirmed');
      expect(inHero('Locked'), findsOneWidget);
      // It can be tried again, and asks again.
      await confirm(tester);
      expect(batches, [
        [(on, false)],
        [(on, false)],
      ]);
      await report(tester, lock('unlocked'));
      expect(line(tester), 'Unlocked');
    });

    testWidgets('a bolt that jams before the gateway answers ends the unlock', (
      tester,
    ) async {
      answer = Completer();
      await pump(tester, lock('locked'));
      await confirm(tester);
      await report(tester, lock('jammed'));
      expect(inHero('Setting'), findsOneWidget);
      answer!.complete(true);
      await tester.pumpAndSettle();
      expect(inHero('Setting'), findsNothing);
      expect(line(tester), 'No data');
      expect(controlState.hasActiveState, isFalse);
    });

    testWidgets('a refused unlock says so and leaves the lock locked', (
      tester,
    ) async {
      answer = Completer()..complete(false);
      await pump(tester, lock('locked'));
      await confirm(tester);
      expect(find.text('Action could not be processed'), findsOneWidget);
      expect(inHero('Locked'), findsOneWidget);
      expect(inHero('Setting'), findsNothing);
      expect(canUnlock(tester), isTrue);
      await tester.pump(const Duration(seconds: 10));
      await tester.pumpAndSettle();
    });

    testWidgets('a lock that changed while it asked is left alone', (
      tester,
    ) async {
      for (final changed in [
        null,
        lock('unlocked'),
        lock('locked', online: false),
        lock('locked', command: const []),
        // Another lock in place of the one that was asked about.
        device(Kind.lock, name: 'Front door', [
          channel('other', Ch.lock, const [
            P(Prop.valueOn, null, writable: true),
            P(Prop.status, 'locked'),
          ]),
        ]),
      ]) {
        await pump(tester, lock('locked'));
        await tap(tester, key('unlock'));
        await tester.pumpAndSettle();
        await report(tester, changed);
        await tester.tap(find.widgetWithText(AppDialogButton, 'Unlock'));
        await tester.pumpAndSettle();
        expect(batches, isEmpty);
      }
    });

    testWidgets('a lock that unlocked late, while it asked again, is left '
        'alone', (tester) async {
      await pump(tester, lock('locked'));
      await confirm(tester);
      await tester.pump(const Duration(seconds: 11));
      expect(line(tester), 'Not confirmed');

      await tap(tester, key('unlock'));
      await tester.pumpAndSettle();
      await report(tester, lock('unlocked'));
      await tester.tap(find.widgetWithText(AppDialogButton, 'Unlock'));
      await tester.pumpAndSettle();
      expect(batches, [
        [(on, false)],
      ]);
      expect(line(tester), 'Unlocked');
    });

    testWidgets('an unlock is sent to the property that takes it', (
      tester,
    ) async {
      for (final (view, expected) in [
        (
          lock(
            'locked',
            command: const [P(Prop.locked, true, writable: true)],
            statusWritable: true,
          ),
          ('lock-${Prop.locked.json}', false),
        ),
        (
          lock(
            'locked',
            command: const [P(Prop.valueOn, true)],
            statusWritable: true,
          ),
          ('lock-${Prop.status.json}', 'unlocked'),
        ),
      ]) {
        batches.clear();
        await pump(tester, view);
        await confirm(tester);
        expect(batches, [
          [expected],
        ]);
        // A single write would show the value asked for as the reported one.
        expect(sent, isEmpty);
        expect(inHero('Locked'), findsOneWidget);
        expect(inHero('Setting'), findsOneWidget);
        await report(tester, lock('unlocked'));
        expect(controlState.hasActiveState, isFalse);
      }
    });

    testWidgets('a lock without a status is not said to have unlocked', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.lock, name: 'Front door', [
          channel('lock', Ch.lock, const [
            P(Prop.valueOn, null, writable: true),
          ]),
        ]),
      );
      await confirm(tester);
      expect(batches, [
        [(on, false)],
      ]);
      expect(sent, isEmpty);
      await tester.pump(const Duration(seconds: 9));
      expect(inHero('Setting'), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));
      expect(line(tester), 'Not confirmed');
      expect(inHero('No data'), findsOneWidget);
    });

    testWidgets('a lock without a status is sent what was confirmed, also when '
        'its switch is off already', (tester) async {
      for (final property in [Prop.valueOn, Prop.locked]) {
        batches.clear();
        await pump(
          tester,
          device(Kind.lock, name: 'Front door', [
            channel('lock', Ch.lock, [P(property, false, writable: true)]),
          ]),
        );
        await confirm(tester);
        expect(batches, [
          [('lock-${property.json}', false)],
        ]);
        // What it said before the command does not answer it.
        await tester.pump(const Duration(seconds: 1));
        expect(inHero('Setting'), findsOneWidget);
        if (property == Prop.locked) {
          await report(
            tester,
            device(Kind.lock, name: 'Front door', [
              channel('lock', Ch.lock, [
                P(property, false, writable: true, at: DateTime.now()),
              ]),
            ]),
          );
          expect(inHero('Setting'), findsNothing);
          expect(line(tester), 'No data');
        } else {
          await tester.pump(const Duration(seconds: 10));
          expect(line(tester), 'Not confirmed');
        }
      }
    });

    testWidgets('a lock without a status that reports its switch off again '
        'before the gateway answers is confirmed', (tester) async {
      for (final property in [Prop.valueOn, Prop.locked]) {
        final answered = answer = Completer<bool>();
        await pump(
          tester,
          device(Kind.lock, name: 'Front door', [
            channel('lock', Ch.lock, [P(property, false, writable: true)]),
          ]),
        );
        await confirm(tester);
        // A new report while the gateway has not answered yet.
        await report(
          tester,
          device(Kind.lock, name: 'Front door', [
            channel('lock', Ch.lock, [
              P(property, false, writable: true, at: DateTime.now()),
            ]),
          ]),
        );
        answered.complete(true);
        await tester.pump();
        await tester.pump();
        expect(inHero('Setting'), findsNothing, reason: property.json);
        expect(controlState.hasActiveState, isFalse, reason: property.json);
        await tester.pump(const Duration(seconds: 11));
        expect(line(tester), isNot('Not confirmed'), reason: property.json);
      }
    });

    testWidgets('an unlock waits for the gateway however intents change', (
      tester,
    ) async {
      final intents = _Intents();
      addTearDown(intents.dispose);
      controlState.dispose();
      controlState = DeviceControlStateService(intentsRepository: intents);
      locator
        ..unregister<DeviceControlStateService>()
        ..registerSingleton<DeviceControlStateService>(controlState);
      final answered = answer = Completer<bool>();

      await pump(tester, lock('locked'));
      await confirm(tester);
      // The gateway's intent holds the switch it writes, not the status.
      intents.change();
      await tester.pump(const Duration(seconds: 20));
      expect(inHero('Setting'), findsOneWidget);
      expect(line(tester), isNot('Not confirmed'));
      expect(canUnlock(tester), isFalse);

      answered.complete(true);
      await tester.pump();
      await tester.pump(const Duration(seconds: 9));
      expect(inHero('Setting'), findsOneWidget);
      await tester.pump(const Duration(seconds: 2));
      expect(line(tester), 'Not confirmed');
    });

    testWidgets('Unlock shows only where there is something to unlock', (
      tester,
    ) async {
      for (final (view, shown) in [
        (lock('locked'), true),
        // Jammed, or silent so far: it may be unlocked all the same.
        (lock('jammed'), true),
        (lock(null), true),
        (lock('unlocked'), false),
        (lock('locked', command: const []), false),
        (lock('locked', command: const [P(Prop.valueOn, true)]), false),
        (device(Kind.lock, const []), false),
      ]) {
        await pump(tester, view);
        expect(key('unlock'), shown ? findsOneWidget : findsNothing);
      }
    });

    testWidgets('an unlock reported while the page was closed is confirmed', (
      tester,
    ) async {
      await pump(tester, lock('locked'));
      await confirm(tester);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 11));
      await pump(tester, lock('unlocked'));
      await tester.pump();
      expect(line(tester), 'Unlocked');
      expect(controlState.hasActiveState, isFalse);
    });

    testWidgets('a lock that opened and locked again while the page was closed '
        'is not left unconfirmed', (tester) async {
      for (final late in [false, true]) {
        await pump(tester, lock('locked'));
        await confirm(tester);
        await tester.pumpWidget(const SizedBox.shrink());
        if (late) await tester.pump(const Duration(seconds: 11));
        await report(tester, lock('unlocked'));
        // The closed page has seen it, and not only the next one.
        if (!late) expect(controlState.hasActiveState, isFalse);
        await tester.pump(const Duration(seconds: 11));
        final again = lock('locked');
        await report(tester, again);

        await pump(tester, again);
        await tester.pump();
        expect(line(tester), 'Locked', reason: 'late: $late');
        expect(controlState.hasActiveState, isFalse);
        await tester.pumpWidget(const SizedBox.shrink());
        expect(listeners, isEmpty);
      }
    });

    testWidgets('a lock that opened and locked again before the gateway '
        'answered is confirmed', (tester) async {
      for (final closed in [false, true]) {
        answer = Completer();
        await pump(tester, lock('locked'));
        await confirm(tester);
        if (closed) await tester.pumpWidget(const SizedBox.shrink());
        await report(tester, lock('unlocked'));
        final again = lock('locked');
        await report(tester, again);
        answer!.complete(true);
        await tester.pump();
        await tester.pump(const Duration(seconds: 11));

        if (closed) await pump(tester, again);
        await tester.pump();
        expect(line(tester), 'Locked', reason: 'closed: $closed');
        expect(controlState.hasActiveState, isFalse);
      }
    });

    testWidgets('a lock that stayed locked while the page was closed is not '
        'confirmed', (tester) async {
      await pump(tester, lock('locked'));
      await confirm(tester);
      await tester.pumpWidget(const SizedBox.shrink());
      final still = lock('locked');
      await report(tester, still);
      await tester.pump(const Duration(seconds: 11));
      // Nobody waits for it any longer.
      expect(listeners, isEmpty);

      await pump(tester, still);
      await tester.pump();
      expect(line(tester), 'Not confirmed');
    });

    testWidgets('Unlock is filled with the accent', (tester) async {
      await pump(tester, lock('locked'));
      final accent = AppTheme.lightThemeFor(AppAccent.blue).accent.fill;
      expect(
        tester
            .widget<Material>(
              find.descendant(
                of: key('unlock'),
                matching: find.byType(Material),
              ),
            )
            .color,
        accent,
      );
    });

    testWidgets('Unlock is a primary control at every size', (tester) async {
      for (final MapEntry(key: name, value: size) in _sizes.entries) {
        await pump(tester, lock('locked'), size: size);
        final button = tester.getSize(key('unlock'));
        expect(button.height, greaterThanOrEqualTo(48), reason: name);
        expect(button.width, greaterThanOrEqualTo(48), reason: name);
        expect(
          tester.getRect(key('hero')).contains(tester.getCenter(key('unlock'))),
          isTrue,
          reason: name,
        );
      }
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
  // AIR
  // --------------------------------------------------------------------------

  AppListRow rowOf(WidgetTester tester, String id) =>
      tester.widget<AppListRow>(key('row-$id'));

  /// Whether the value of the row [id] has the colour of [status], or of a
  /// value not worth a look without one.
  void expectTone(WidgetTester tester, String id, AppStatus? status) {
    final theme = Theme.of(tester.element(key('hero')));
    final value = tester
        .widgetList<Text>(
          find.descendant(of: key('row-$id'), matching: find.byType(Text)),
        )
        .last;
    expect(
      value.style?.color,
      status == null ? theme.neutrals.textSecondary : theme.status(status).text,
      reason: '${value.data}',
    );
  }

  /// Drags the slider [id] to [share], and lets it go with [release].
  Future<void> slide(
    WidgetTester tester,
    String id,
    double share, {
    bool release = true,
  }) async {
    tester.widget<AppSlider>(key(id)).onChanged!(share);
    await tester.pump();
    if (!release) return;
    tester.widget<AppSlider>(key(id)).onChangeEnd!(share);
    await tester.pump();
  }

  /// Opens the choices of the row [id] and picks the one named [label].
  Future<void> choose(WidgetTester tester, String id, String label) async {
    await tap(tester, key('row-$id'));
    await tester.pumpAndSettle();
    await tester.tap(
      find.descendant(of: find.byType(AppDialog), matching: find.text(label)),
    );
    await tester.pump(const Duration(milliseconds: 400));
  }

  P levels(List<String> names, String? value) =>
      P(Prop.speed, value, writable: true, format: StringListFormatType(names));

  group('fan', () {
    testWidgets('it shows and sets the speed in percent', (tester) async {
      await pump(tester, samples()[Kind.fan]!);
      expect(inHero('Speed'), findsOneWidget);
      expect(find.textContaining('40 %', findRichText: true), findsWidgets);
      expect(line(tester), 'On · 40 %');
      expect(inHero('Manual mode'), findsOneWidget);

      await slide(tester, 'slider', 0.7);
      expect(sent, [('fan-speed', 70)]);
      expect(line(tester), 'On · 70 %');
      expect(inHero('Setting'), findsOneWidget);
      await tester.pump(_settled);
    });

    testWidgets('the end of the slider is the last whole step', (tester) async {
      for (final (min, max, step, last, middle) in [
        (0, 100, 8.0, 96, 48),
        (0, 100, 10.0, 100, 50),
        (10, 45, 10.0, 40, 30),
        (0, 0.3, 0.1, 0.3, 0.2),
      ]) {
        sent.clear();
        controlState.clear(deviceId, 'fan', 'fan-speed');
        await pump(
          tester,
          device(Kind.fan, [
            fan(
              speed: P(
                Prop.speed,
                max,
                unit: '%',
                writable: true,
                format: NumberListFormatType([min, max]),
                step: step,
              ),
            ),
          ]),
        );
        expect(tester.widget<AppSlider>(key('slider')).value, 1);
        await slide(tester, 'slider', 0.5);
        if (max != last) await slide(tester, 'slider', 1);
        expect(sent.map((s) => s.$2), [middle, if (max != last) last]);
        await tester.pump(_settled);
      }
    });

    testWidgets('a range shorter than a step leaves nothing to slide', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.fan, [
          fan(
            speed: P(
              Prop.speed,
              5,
              unit: '%',
              writable: true,
              format: NumberListFormatType([0, 5]),
              step: 10,
            ),
          ),
        ]),
      );
      final slider = tester.widget<AppSlider>(key('slider'));
      expect(slider.onChanged, isNull);
      expect(slider.divisions, isNull);
      expect(slider.value, 1);
      await tester.drag(key('slider'), const Offset(-200, 0));
      await tester.pump(_settled);
      expect(sent, isEmpty);
    });

    testWidgets('a fine step is sent as the number it shows', (tester) async {
      await pump(
        tester,
        device(Kind.fan, [
          fan(
            speed: P(
              Prop.speed,
              0,
              unit: '%',
              writable: true,
              format: NumberListFormatType([0, 1]),
              step: 0.1,
            ),
          ),
        ]),
      );
      await slide(tester, 'slider', 0.3);
      expect(line(tester), 'On · 0.3 %');
      expect(sent, [('fan-speed', 0.3)]);
      await tester.pump(_settled);
    });

    testWidgets('speed levels are buttons, without the one that is off', (
      tester,
    ) async {
      DeviceView view(String? speed) => device(Kind.fan, [
        fan(speed: levels(['off', 'low', 'medium', 'high', 'auto'], speed)),
      ]);
      await pump(tester, view('low'));
      expect(key('slider'), findsNothing);
      expect(key('speed-off'), findsNothing);
      expect(line(tester), 'On · Low');
      expect(
        tester
            .widgetList<HeroButtonRow>(find.byType(HeroButtonRow))
            .single
            .buttons
            .where((b) => b.selected)
            .map((b) => b.label),
        ['Low'],
      );

      await tap(tester, key('speed-high'));
      expect(sent, [('fan-speed', 'high')]);
      expect(line(tester), 'On · High');
      await report(tester, view('high'));
      await tester.pump(_settled);
      expect(inHero('Not confirmed'), findsNothing);
      expect(line(tester), 'On · High');
    });

    testWidgets('a mode the device reports ends the command, also another', (
      tester,
    ) async {
      DeviceView view(String mode) => device(Kind.fan, [
        fan(mode: mode, speed: levels(['low'], 'low')),
      ]);
      await pump(tester, view('manual'));
      await tester.tap(
        find.descendant(of: key('segments'), matching: find.text('Sleep')),
      );
      await tester.pump();
      expect(sent, [('fan-mode', 'sleep')]);
      expect(inHero('Setting'), findsOneWidget);

      await report(tester, view('natural'));
      expect(inHero('Setting'), findsNothing);
      expect(inHero('Natural mode'), findsOneWidget);
      await tester.pump(_settled);
    });

    testWidgets('the mode it is in already is not sent again', (tester) async {
      await pump(tester, samples()[Kind.fan]!);
      await tester.tap(
        find.descendant(of: key('segments'), matching: find.text('Manual')),
      );
      await tester.pump();
      expect(sent, isEmpty);
    });

    testWidgets('off it has no controls but the power', (tester) async {
      await pump(tester, device(Kind.fan, [fan(on: false)]));
      expect(line(tester), 'Off');
      expect(key('slider'), findsNothing);
      expect(key('segments'), findsNothing);
      await tap(tester, key('power'));
      expect(sent, [('fan-on', true)]);
      expect(key('slider'), findsOneWidget);
      await tester.pump(_settled);
    });

    testWidgets('one that has not said if it is on takes either', (
      tester,
    ) async {
      await pump(tester, device(Kind.fan, [fan(on: null)]));
      expect(line(tester), 'No data');
      expect(key('power'), findsNothing);
      await tap(tester, key('off'));
      expect(sent, [('fan-on', false)]);
      await tester.pump(_settled);
    });

    testWidgets(
      'a speed that says neither a value nor its range has no slider',
      (tester) async {
        await pump(
          tester,
          device(Kind.fan, [
            fan(speed: const P(Prop.speed, null, writable: true)),
          ]),
        );
        expect(inHero('–'), findsOneWidget);
        expect(key('slider'), findsNothing);
      },
    );

    testWidgets('one without a speed says it is on', (tester) async {
      await pump(tester, device(Kind.fan, [onOff('fan', Ch.fan, true)]));
      expect(inHero('On'), findsOneWidget);
      expect(inHero('Speed'), findsNothing);
    });

    testWidgets('one that only reports takes nothing', (tester) async {
      await pump(tester, device(Kind.fan, [fan(writable: false)]));
      expect(tester.widget<AppSlider>(key('slider')).onChanged, isNull);
      await tester.tap(key('segments'), warnIfMissed: false);
      await tap(tester, key('power'));
      for (final id in ['swing', 'direction', 'timer']) {
        expect(rowOf(tester, 'fan-$id').onTap, isNull, reason: id);
      }
      expect(sent, isEmpty);
    });

    testWidgets('oscillation switches, the direction is chosen', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.fan]!);
      await tap(tester, key('row-fan-swing'));
      expect(sent, [('fan-swing', false)]);
      expect(valueOf(tester, 'fan-swing'), 'Off');

      await choose(tester, 'fan-direction', 'Counter-Clockwise');
      expect(sent.last, ('fan-direction', 'counter_clockwise'));
      expect(valueOf(tester, 'fan-direction'), 'Counter-Clockwise');
      await tester.pumpAndSettle();
      await tester.pump(_settled);
    });

    testWidgets('a timer offers only times on a step of the device', (
      tester,
    ) async {
      for (final (min, max, step, offers) in [
        (0, 7200, 3600.0, ['0', '3600', '7200']),
        // The steps count from the start of the range.
        (1800, 9000, 1800.0, ['1800', '3600', '7200']),
        (1800, 9000, 3600.0, ['1800']),
        (0, 7200, null, ['0', '1800', '3600', '7200']),
      ]) {
        await pump(
          tester,
          device(Kind.fan, [
            channel('fan', Ch.fan, [
              const P(Prop.valueOn, true, writable: true),
              P(
                Prop.timer,
                min,
                unit: 's',
                writable: true,
                format: NumberListFormatType([min, max]),
                step: step,
              ),
            ]),
          ]),
        );
        await tap(tester, key('row-fan-timer'));
        await tester.pumpAndSettle();
        final options = tester
            .widget<AppSelectionList<String>>(
              find.byType(AppSelectionList<String>),
            )
            .options;
        expect(
          options.take(options.length - 1).map((o) => o.value),
          offers,
          reason: '$min to $max by $step',
        );
        // The last option opens the slider.
        expect(options.last.label, 'Other time');
        await tester.tapAt(Offset.zero);
        await tester.pumpAndSettle();
      }
    });

    testWidgets('a timer counts in the unit of the device, seconds without', (
      tester,
    ) async {
      DeviceView view(num time, String? unit, num max) => device(Kind.fan, [
        channel('fan', Ch.fan, [
          const P(Prop.valueOn, true, writable: true),
          P(
            Prop.timer,
            time,
            unit: unit,
            writable: true,
            format: NumberListFormatType([0, max]),
          ),
        ]),
      ]);

      for (final (unit, max, time, shown, sends) in [
        ('s', 86400, 5400, '1h 30m', 1800),
        (null, 86400, 61, '2m', 1800),
        ('min', 1440, 90, '1h 30m', 30),
      ]) {
        sent.clear();
        controlState.clear(deviceId, 'fan', 'fan-timer');
        await pump(tester, view(time, unit, max));
        expect(valueOf(tester, 'fan-timer'), shown, reason: '$unit');
        await choose(tester, 'fan-timer', '30m');
        expect(sent, [('fan-timer', sends)], reason: '$unit');
        expect(valueOf(tester, 'fan-timer'), '30m');
        await tester.pumpAndSettle();
        await tester.pump(_settled);
      }

      // Only the times the device takes.
      controlState.clear(deviceId, 'fan', 'fan-timer');
      await pump(tester, view(0, 's', 7200));
      expect(valueOf(tester, 'fan-timer'), 'Off');
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<AppSelectionList<String>>(
              find.byType(AppSelectionList<String>),
            )
            .options
            .map((o) => o.label),
        ['Off', '30m', '1h', '2h', 'Other time'],
      );
    });

    testWidgets('a timer is set to any time between the presets', (
      tester,
    ) async {
      DeviceView view(num time) => device(Kind.fan, [
        channel('fan', Ch.fan, [
          const P(Prop.valueOn, true, writable: true),
          P(
            Prop.timer,
            time,
            unit: 's',
            writable: true,
            format: NumberListFormatType([0, 86400]),
            step: 60,
          ),
        ]),
      ]);
      await pump(tester, view(0));
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      final other = find.descendant(
        of: find.byType(AppDialog),
        matching: find.text('Other time'),
      );
      await tester.ensureVisible(other);
      await tester.tap(other);
      await tester.pumpAndSettle();

      final slider = tester.widget<AppSlider>(key('row-slider'));
      // A day by five minutes, so a finger can pick a time.
      expect(slider.divisions, 288);
      // 45 minutes of a day, and 13 hours: between and above the presets.
      await slide(tester, 'row-slider', 45 / 1440);
      expect(sent, [('fan-timer', 2700)]);
      await tester.pump(_settled);
      await slide(tester, 'row-slider', 780 / 1440);
      expect(sent.last, ('fan-timer', 46800));
      await tester.tapAt(Offset.zero);
      await tester.pumpAndSettle();
      await tester.pump(_settled);

      // A time between the presets is the other one.
      controlState.clear(deviceId, 'fan', 'fan-timer');
      await pump(tester, view(2700));
      expect(valueOf(tester, 'fan-timer'), '45m');
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      final list = tester.widget<AppSelectionList<String>>(
        find.byType(AppSelectionList<String>),
      );
      expect(
        list.options.firstWhere((o) => o.value == list.currentValue).label,
        'Other time',
      );
    });

    testWidgets('a timer reaches the longest time the device takes', (
      tester,
    ) async {
      DeviceView view(num time) => device(Kind.fan, [
        channel('fan', Ch.fan, [
          const P(Prop.valueOn, true, writable: true),
          P(
            Prop.timer,
            time,
            unit: 's',
            writable: true,
            format: NumberListFormatType([0, 18120]),
            step: 60,
          ),
        ]),
      ]);
      Future<void> openSlider() async {
        await tap(tester, key('row-fan-timer'));
        await tester.pumpAndSettle();
        final other = find.descendant(
          of: find.byType(AppDialog),
          matching: find.text('Other time'),
        );
        await tester.ensureVisible(other);
        await tester.tap(other);
        await tester.pumpAndSettle();
      }

      // Five hours sits on the stop before the last, and a time in the
      // shorter last stop by its share of it.
      for (final (time, share) in [(18000, 60 / 61), (18060, 60.5 / 61)]) {
        controlState.clear(deviceId, 'fan', 'fan-timer');
        await pump(tester, view(time));
        await openSlider();
        expect(
          tester.widget<AppSlider>(key('row-slider')).value,
          closeTo(share, 1e-9),
          reason: '$time',
        );
        await tester.tapAt(Offset.zero);
        await tester.pumpAndSettle();
      }

      controlState.clear(deviceId, 'fan', 'fan-timer');
      await pump(tester, view(0));
      await openSlider();

      // By five minutes, and the last stop is the device's last minute.
      expect(tester.widget<AppSlider>(key('row-slider')).divisions, 61);
      await slide(tester, 'row-slider', 1);
      expect(sent, [('fan-timer', 18120)]);
      await tester.pump(_settled);
      await slide(tester, 'row-slider', 60 / 61);
      expect(sent.last, ('fan-timer', 18000));
      await tester.tapAt(Offset.zero);
      await tester.pumpAndSettle();
      await tester.pump(_settled);
    });

    testWidgets('a timer of whole hours is set by whole hours', (tester) async {
      await pump(
        tester,
        device(Kind.fan, [
          channel('fan', Ch.fan, [
            const P(Prop.valueOn, true, writable: true),
            P(
              Prop.timer,
              0,
              unit: 'h',
              writable: true,
              format: NumberListFormatType([0, 24]),
              dataType: DevicesModuleDataType.uint,
            ),
          ]),
        ]),
      );
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      expect(
        tester
            .widget<AppSelectionList<String>>(
              find.byType(AppSelectionList<String>),
            )
            .options
            .map((o) => o.label),
        ['Off', '1h', '2h', '4h', '8h', '12h', 'Other time'],
      );
      final other = find.descendant(
        of: find.byType(AppDialog),
        matching: find.text('Other time'),
      );
      await tester.ensureVisible(other);
      await tester.tap(other);
      await tester.pumpAndSettle();

      expect(tester.widget<AppSlider>(key('row-slider')).divisions, 24);
      await slide(tester, 'row-slider', 5 / 24);
      expect(sent, [('fan-timer', 5)]);
      await tester.tapAt(Offset.zero);
      await tester.pumpAndSettle();
      await tester.pump(_settled);
    });

    testWidgets('a timer stays within what its type holds', (tester) async {
      // A day in a ushort, as the channel specification has it.
      await pump(
        tester,
        device(Kind.fan, [
          channel('fan', Ch.fan, [
            const P(Prop.valueOn, true, writable: true),
            P(
              Prop.timer,
              0,
              unit: 's',
              writable: true,
              format: NumberListFormatType([0, 86400]),
              step: 60,
              dataType: DevicesModuleDataType.ushort,
            ),
          ]),
        ]),
      );
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      final other = find.descendant(
        of: find.byType(AppDialog),
        matching: find.text('Other time'),
      );
      await tester.ensureVisible(other);
      await tester.tap(other);
      await tester.pumpAndSettle();

      await slide(tester, 'row-slider', 1);
      expect(sent, [('fan-timer', 65520)]);
      await tester.tapAt(Offset.zero);
      await tester.pumpAndSettle();
      await tester.pump(_settled);
    });

    testWidgets('a timer by minutes in hours is sent on its step', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.fan, [
          channel('fan', Ch.fan, [
            const P(Prop.valueOn, true, writable: true),
            P(
              Prop.timer,
              0,
              unit: 'h',
              writable: true,
              format: NumberListFormatType([0, 24]),
              step: 1 / 60,
            ),
          ]),
        ]),
      );
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      final other = find.descendant(
        of: find.byType(AppDialog),
        matching: find.text('Other time'),
      );
      await tester.ensureVisible(other);
      await tester.tap(other);
      await tester.pumpAndSettle();

      expect(tester.widget<AppSlider>(key('row-slider')).divisions, 288);
      await slide(tester, 'row-slider', 1 / 288);
      // Five minutes, not cut to 0.0833 off the step of a minute.
      expect(sent.single.$1, 'fan-timer');
      expect(sent.single.$2 as num, closeTo(5 / 60, 1e-12));
      await tester.tapAt(Offset.zero);
      await tester.pumpAndSettle();
      await tester.pump(_settled);
    });

    testWidgets('a timer the device only reports has no other time', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.fan, [
          channel('fan', Ch.fan, [
            const P(Prop.valueOn, true, writable: true),
            P(
              Prop.timer,
              2700,
              unit: 's',
              format: NumberListFormatType([0, 86400]),
            ),
          ]),
        ]),
      );
      expect(valueOf(tester, 'fan-timer'), '45m');
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      expect(find.text('Other time'), findsNothing);
    });

    testWidgets('a choice open while the device goes offline sends nothing', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.fan]!);
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      await report(
        tester,
        device(Kind.fan, samples()[Kind.fan]!.channels, online: false),
      );
      await tester.tap(find.text('1h'));
      await tester.pumpAndSettle();
      expect(sent, isEmpty);
    });

    testWidgets('an open choice goes by what the device reports by then', (
      tester,
    ) async {
      DeviceView view(num timer) => device(Kind.fan, [fan(timer: timer)]);
      await pump(tester, view(3600));
      await tap(tester, key('row-fan-timer'));
      await tester.pumpAndSettle();
      await report(tester, view(0));
      await tester.tap(
        find.descendant(of: find.byType(AppDialog), matching: find.text('1h')),
      );
      await tester.pumpAndSettle();
      expect(sent, [('fan-timer', 3600)]);
      await tester.pump(_settled);
    });

    testWidgets('an open choice or slider closes with the detail', (
      tester,
    ) async {
      final views = {
        'fan-timer': samples()[Kind.fan]!,
        'fan-speed': device(Kind.airDehumidifier, [dehumidifier(), fan()]),
      };
      for (final MapEntry(key: row, value: view) in views.entries) {
        await pump(
          tester,
          view,
          child: Builder(
            builder: (context) => TextButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => buildDeviceWidget(view),
                ),
              ),
              child: const Text('open'),
            ),
          ),
        );
        await tester.tap(find.text('open'));
        await tester.pumpAndSettle();
        final navigator = tester.state<NavigatorState>(find.byType(Navigator));
        final page = ModalRoute.of(tester.element(key('hero')))!;
        await tap(tester, key('row-$row'));
        await tester.pumpAndSettle();
        expect(find.byType(AppDialog), findsOneWidget);

        navigator.removeRoute(page);
        await tester.pumpAndSettle();
        expect(find.byType(AppDialog), findsNothing);
      }
    });
  });

  group('heating unit', () {
    DeviceView radiator({
      bool? on = true,
      num? target = 23,
      bool heating = true,
      double? step,
      (num, num) range = (5, 30),
      P? output,
    }) => device(Kind.heatingUnit, [
      heater(
        on: on,
        target: target,
        heating: heating,
        step: step,
        range: range,
        output: output,
      ),
      channel('room', Ch.temperature, const [
        P(Prop.temperature, 21.2, unit: '°C'),
      ]),
    ]);

    AppSlider slider(WidgetTester tester) =>
        tester.widget<AppSlider>(key('slider'));

    P steps(String? value) => P(
      Prop.position,
      value,
      writable: true,
      format: StringListFormatType(['closed', 'half', 'open']),
    );

    testWidgets('it shows and sets the target in half degrees', (tester) async {
      await pump(tester, radiator());
      expect(line(tester), 'Heating to 23.0°');
      expect(inHero('Now 21.2° · Heating'), findsOneWidget);
      // 5 to 30 in halves.
      expect(slider(tester).divisions, 50);

      slider(tester).onChangeEnd!(37 / 50);
      await tester.pump();
      expect(sent, [('heater-${Prop.temperature.json}', 23.5)]);
      expect(line(tester), 'Heating to 23.5°');
      await tester.pump(_settled);

      await report(tester, radiator(target: 23.5, heating: false));
      expect(line(tester), 'On · 23.5°');
    });

    testWidgets('its target stays on the steps it takes', (tester) async {
      // In °F the slider has whole degrees: 70 °F is 21.1 °C.
      display.unit = TemperatureUnit.fahrenheit;
      await pump(tester, radiator(step: 0.5));
      expect(line(tester), 'Heating to 73.4°');
      expect(slider(tester).divisions, 45);
      // From 41 to 86 °F.
      slider(tester).onChangeEnd!(29 / 45);
      await tester.pump();
      expect(sent, [('heater-${Prop.temperature.json}', 21.0)]);
      await tester.pump(_settled);

      // Whole degrees only, counted from the start of its range.
      display.unit = TemperatureUnit.celsius;
      sent.clear();
      await pump(tester, radiator(step: 1));
      expect(slider(tester).divisions, 25);
      // Steps that halves are none of are kept.
      await pump(tester, radiator(step: 0.2));
      expect(slider(tester).divisions, 125);
      // Finer ones are not: a finger would not hit them.
      await pump(tester, radiator(step: 0.1));
      expect(slider(tester).divisions, 50);
    });

    testWidgets('what the slider shows is what it sends', (tester) async {
      final id = 'heater-${Prop.temperature.json}';

      /// Drags to [share]: the hero shows [shown], and letting go sends
      /// [celsius].
      Future<void> choose(double share, String shown, double celsius) async {
        sent.clear();
        slider(tester).onChanged!(share);
        await tester.pump();
        expect(
          tester
              .widgetList<RichText>(
                find.descendant(
                  of: key('hero'),
                  matching: find.byType(RichText),
                ),
              )
              .map((text) => text.text.toPlainText()),
          contains(startsWith(shown)),
        );
        slider(tester).onChangeEnd!(share);
        await tester.pump();
        expect(sent, [(id, celsius)]);
        await tester.pump(_settled);
      }

      // 16.2, 16.7 … 30.2: no half degree is on its steps.
      await pump(tester, radiator(step: 0.5, range: (16.2, 30.2)));
      expect(slider(tester).divisions, 28);
      await choose(1 / 28, '16.7', 16.7);
      await choose(0, '16.2', 16.2);
      await choose(1, '30.2', 30.2);

      // Half degrees are on finer steps, so they stay round between the ends
      // of the range.
      await pump(tester, radiator(step: 0.1, range: (16.2, 30.2)));
      expect(slider(tester).divisions, 29);
      await choose(0, '16.2', 16.2);
      await choose(1 / 29, '16.5', 16.5);
      await choose(1, '30.2', 30.2);

      // So do whole ones.
      await pump(
        tester,
        device(Kind.waterHeater, [heater(step: 0.5, range: (16.5, 60.5))]),
      );
      expect(slider(tester).divisions, 45);
      await choose(0, '16.5', 16.5);
      await choose(1 / 45, '17', 17);
      await choose(1, '60.5', 60.5);

      // A range between two half degrees has its ends to choose from.
      await pump(tester, radiator(target: 16.3, range: (16.2, 16.4)));
      expect(slider(tester).divisions, 1);
      await choose(0, '16.2', 16.2);
      await choose(1, '16.4', 16.4);

      // Its own steps start at the start of the range, though 9.3 / 0.3 is
      // a little over a whole number.
      await pump(tester, radiator(step: 0.3, range: (9.3, 18.3)));
      expect(slider(tester).divisions, 30);
      await choose(0, '9.3', 9.3);

      // Nor is a little under one a step more.
      await pump(tester, radiator(step: 0.2, range: (2.4, 8.4)));
      expect(slider(tester).divisions, 30);
      await choose(1 / 30, '2.6', 2.6);

      // 70 °F is sent as 21.0 °C, which is 69.8 °F.
      display.unit = TemperatureUnit.fahrenheit;
      await pump(tester, radiator(step: 0.5));
      await choose(29 / 45, '69.8', 21);
      // From 61.16 °F.
      await pump(tester, radiator(step: 0.5, range: (16.2, 30.2)));
      await choose(0, '61.2', 16.2);
      await choose(1, '86.4', 30.2);
      // The next one is 62 °F, not a degree on from there.
      await pump(tester, radiator(step: 0.1, range: (16.2, 30.2)));
      await choose(1 / 26, '62.1', 16.7);
      display.unit = TemperatureUnit.celsius;

      // Whole degrees are not on steps of 5 either.
      await pump(tester, device(Kind.waterHeater, [heater(step: 5)]));
      expect(slider(tester).divisions, 10);
      await choose(0.6, '60', 60);
    });

    testWidgets('a target not reported yet can still be set', (tester) async {
      // One that is only reported has nothing to show.
      await pump(
        tester,
        device(Kind.heatingUnit, [heater(target: null, writable: false)]),
      );
      expect(key('slider'), findsNothing);

      await pump(tester, radiator(target: null));
      expect(inHero('–'), findsOneWidget);
      expect(inHero('Target'), findsNothing);
      expect(slider(tester).value, 0);

      slider(tester).onChanged!(0.6);
      await tester.pump();
      expect(inHero('20.0°'), findsOneWidget);
      expect(inHero('Target'), findsOneWidget);
      slider(tester).onChangeEnd!(0.6);
      await tester.pump();
      expect(sent, [('heater-${Prop.temperature.json}', 20.0)]);
      expect(line(tester), 'Heating to 20.0°');
      await tester.pump(_settled);
    });

    testWidgets('off it has no slider, and its power button turns it on', (
      tester,
    ) async {
      await pump(tester, radiator(on: false, output: steps('closed')));
      expect(inHero('Off'), findsOneWidget);
      expect(key('slider'), findsNothing);
      // There is nothing to let through.
      await tap(tester, key('row-heater-${Prop.position.json}'));
      expect(find.byType(AppDialog), findsNothing);
      await tap(tester, key('power'));
      expect(sent, [('heater-${Prop.valueOn.json}', true)]);
      await tester.pump(_settled);
    });

    testWidgets('its output is chosen in percent', (tester) async {
      await pump(tester, radiator(output: steps('half')));
      final row = 'heater-${Prop.position.json}';
      expect(valueOf(tester, row), '50 %');
      await tap(tester, key('row-$row'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('100 %'));
      await tester.pumpAndSettle();
      expect(sent, [(row, 'open')]);
      await tester.pump(_settled);
    });

    testWidgets('the window beside it needs attention while it is open', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.heatingUnit]!);
      expect(find.text('Window'), findsOneWidget);
      expect(find.text('Room temperature'), findsOneWidget);
      expect(tester.widget<AppListRow>(key('row-window')).warning, isTrue);
      expect(tester.widget<AppListRow>(key('row-room')).warning, isFalse);
    });
  });

  group('humidifier and dehumidifier', () {
    testWidgets('it shows and sets the target, and what the room is at', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.airHumidifier]!);
      expect(inHero('Target humidity'), findsOneWidget);
      expect(inHero('Now 46 % · Humidifying'), findsOneWidget);
      expect(line(tester), 'On · 50 %');

      // From 30 to 80, as the device takes it.
      await slide(tester, 'slider', 0.5);
      expect(sent, [('humidifier-humidity', 55)]);
      expect(line(tester), 'On · 55 %');
      await tester.pump(_settled);
    });

    testWidgets('what it does is what it reports, not a guess', (tester) async {
      for (final (status, text) in [
        ('idle', 'Now 46 %'),
        (null, 'Now 46 %'),
        ('humidifying', 'Now 46 % · Humidifying'),
      ]) {
        await pump(
          tester,
          device(Kind.airHumidifier, [
            humidifier(status: status, target: 60),
            humidity(46),
          ]),
        );
        expect(inHero(text), findsOneWidget, reason: '$status');
      }
    });

    testWidgets('a target not reported yet can still be set', (tester) async {
      await pump(
        tester,
        device(Kind.airHumidifier, [humidifier(target: null)]),
      );
      expect(inHero('–'), findsOneWidget);
      expect(line(tester), 'On');
      expect(tester.widget<AppSlider>(key('slider')).value, 0);
      await slide(tester, 'slider', 1);
      expect(sent, [('humidifier-humidity', 80)]);
      await tester.pump(_settled);
    });

    testWidgets('the power switches the fan with it, as one command', (
      tester,
    ) async {
      DeviceView view(bool on, bool? fanOn) => device(Kind.airDehumidifier, [
        dehumidifier(on: on),
        onOff('fan', Ch.fan, fanOn),
      ]);
      await pump(tester, view(true, true));
      await tap(tester, key('power'));
      expect(batches, [
        [('dehumidifier-on', false), ('fan-on', false)],
      ]);
      expect(sent, isEmpty);
      expect(line(tester), 'Off');
      await report(tester, view(false, false));
      await tester.pump(_settled);
      expect(line(tester), 'Off');

      // A fan that is off already needs nothing.
      batches.clear();
      await pump(tester, view(true, false));
      await tap(tester, key('power'));
      expect(batches, [
        [('dehumidifier-on', false)],
      ]);
      expect(sent, isEmpty);
      await tester.pump(_settled);
    });

    testWidgets('power commands go one at a time, and only the last waiting', (
      tester,
    ) async {
      final first = answer = Completer();
      await pump(
        tester,
        device(Kind.airHumidifier, [humidifier(), onOff('fan', Ch.fan, false)]),
      );
      // Off, on, off and on again, before the first is answered.
      for (final says in ['Off', 'On · 50 %', 'Off', 'On · 50 %']) {
        await tap(tester, key('power'));
        expect(line(tester), says);
      }
      expect(batches, [
        [('humidifier-on', false)],
      ]);

      answer = Completer();
      first.complete(true);
      await tester.pump();
      expect(batches.skip(1), [
        [('humidifier-on', true), ('fan-on', true)],
      ]);
      expect(sent, isEmpty);
      expect(line(tester), 'On · 50 %');
      answer!.complete(true);
      await tester.pump();
      await tester.pump(_settled);
    });

    testWidgets('a power command without an answer is given up', (
      tester,
    ) async {
      answer = Completer();
      await pump(
        tester,
        device(Kind.airHumidifier, [humidifier(), onOff('fan', Ch.fan, true)]),
      );
      await tap(tester, key('power'));
      await tap(tester, key('power'));
      expect(batches, hasLength(1));

      answer = null;
      await tester.pump(ChannelPropertiesRepository.writeTimeout);
      await tester.pump();
      expect(batches, hasLength(2));
      expect(batches.last, [('humidifier-on', true), ('fan-on', true)]);
      await tester.pump(_settled);
    });

    testWidgets('a failed command for both tells it once and undoes both', (
      tester,
    ) async {
      answer = Completer();
      await pump(
        tester,
        device(Kind.airHumidifier, [humidifier(), onOff('fan', Ch.fan, true)]),
      );
      await tap(tester, key('power'));
      expect(line(tester), 'Off');
      answer!.complete(false);
      await tester.pump();
      await tester.pump();
      expect(find.text('Action could not be processed'), findsOneWidget);
      expect(line(tester), 'On · 50 %');
      expect(
        controlState.isLocked(deviceId, 'fan', 'fan-${Prop.valueOn.json}'),
        isFalse,
      );
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    });

    testWidgets('the water tank warns when it runs out or fills up', (
      tester,
    ) async {
      const ok = AppStatus.ok;
      const warning = AppStatus.warning;

      for (final (view, value, color, says) in [
        (humidifier(), 'OK', ok, null),
        (humidifier(tank: 20), '20 %', ok, null),
        (humidifier(tank: 19), '19 %', warning, null),
        (
          humidifier(empty: true, tank: 0),
          'Empty',
          warning,
          'Water tank empty',
        ),
        (dehumidifier(tank: 75), '75 %', ok, null),
        (dehumidifier(tank: 76), '76 %', warning, null),
        (dehumidifier(full: true), 'Full', warning, 'Water tank full'),
      ]) {
        final kind = view.category == Ch.humidifier
            ? Kind.airHumidifier
            : Kind.airDehumidifier;
        await pump(tester, device(kind, [view]));
        final id =
            '${view.id}-${view.properties.any((p) => p.category == Prop.waterTankLevel) ? 'water_tank_level' : 'water_tank_empty'}';
        expect(valueOf(tester, id), value);
        expectTone(tester, id, color);
        expect(line(tester), says ?? 'On · 50 %');
      }

      await pump(tester, device(Kind.airHumidifier, [humidifier(empty: null)]));
      expect(valueOf(tester, 'humidifier-water_tank_empty'), '–');
    });

    testWidgets('defrosting is said in either way it is reported', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.airDehumidifier, [dehumidifier(defrosting: true)]),
      );
      expect(inHero('Defrosting'), findsOneWidget);
      expect(valueOf(tester, 'dehumidifier-defrost_active'), 'Defrosting');

      await pump(
        tester,
        device(Kind.airDehumidifier, [dehumidifier(status: 'defrosting')]),
      );
      expect(inHero('Defrosting'), findsOneWidget);
    });

    testWidgets('a mist level in percent is set in a dialog', (tester) async {
      DeviceView view(num level, {bool on = true}) =>
          device(Kind.airHumidifier, [
            humidifier(
              on: on,
              mist: P(
                Prop.mistLevel,
                level,
                unit: '%',
                writable: true,
                format: NumberListFormatType([0, 100]),
                step: 10,
              ),
            ),
          ]);
      await pump(tester, view(40));
      expect(valueOf(tester, 'humidifier-mist_level'), '40 %');
      await tap(tester, key('row-humidifier-mist_level'));
      await tester.pumpAndSettle();
      final shown = key('row-slider-value');
      expect(tester.widget<Text>(shown).data, '40 %');

      await slide(tester, 'row-slider', 0.72, release: false);
      expect(tester.widget<Text>(shown).data, '70 %');
      expect(sent, isEmpty);
      await slide(tester, 'row-slider', 0.72);
      expect(sent, [('humidifier-mist_level', 70)]);

      // The dialog follows the device, and stops with it.
      await report(tester, view(20));
      await tester.pump();
      expect(tester.widget<Text>(shown).data, '20 %');
      AppSlider slider() => tester.widget<AppSlider>(key('row-slider'));
      expect(slider().onChanged, isNotNull);
      await report(tester, view(20, on: false));
      await tester.pump();
      expect(find.byType(AppDialog), findsOneWidget);
      expect(slider().onChanged, isNull);
      expect(slider().onChangeEnd, isNull);
      expect(tester.widget<Text>(shown).data, '20 %');
      await report(tester, view(30));
      await tester.pump();
      expect(slider().onChanged, isNotNull);
      await report(
        tester,
        device(Kind.airHumidifier, view(30).channels, online: false),
      );
      await tester.pump();
      expect(slider().onChanged, isNull);
      expect(tester.widget<Text>(shown).data, '30 %');
      await tester.pump(_settled);
    });

    testWidgets('the fan beside it has its speed in the options', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.airDehumidifier]!);
      expect(valueOf(tester, 'fan-speed'), 'Med');
      await choose(tester, 'fan-speed', 'High');
      expect(sent, [('fan-speed', 'high')]);
      await tester.pumpAndSettle();
      await tester.pump(_settled);

      await pump(
        tester,
        device(Kind.airDehumidifier, [dehumidifier(on: false), fan(on: false)]),
      );
      expect(rowOf(tester, 'fan-speed').onTap, isNull);
      expect(rowOf(tester, 'fan-swing').onTap, isNotNull);
    });

    testWidgets('a fan with its own timer and lock keeps them beside the '
        "device's", (tester) async {
      const lock = P(Prop.locked, false, writable: true);
      await pump(
        tester,
        device(Kind.airHumidifier, [
          humidifier(),
          fan(more: const [lock]),
        ]),
      );
      for (final (id, label) in [
        ('humidifier-timer', 'Timer'),
        ('fan-timer', 'Fan Timer'),
        ('humidifier-locked', 'Child Lock'),
        ('fan-locked', 'Fan Lock'),
      ]) {
        expect(rowOf(tester, id).title, label);
      }
      await choose(tester, 'fan-timer', '30m');
      await tester.pumpAndSettle();
      await tap(tester, key('row-fan-locked'));
      expect(sent, [('fan-timer', 1800), ('fan-locked', true)]);
      await tester.pump(_settled);

      // The only ones the device has need no fan in their names.
      await pump(
        tester,
        device(Kind.airHumidifier, [
          channel('humidifier', Ch.humidifier, const [
            P(Prop.valueOn, true, writable: true),
          ]),
          fan(more: const [lock]),
        ]),
      );
      expect(rowOf(tester, 'fan-timer').title, 'Timer');
      expect(rowOf(tester, 'fan-locked').title, 'Child Lock');
    });

    testWidgets('a timer of presets is chosen by name', (tester) async {
      await pump(tester, samples()[Kind.airHumidifier]!);
      expect(valueOf(tester, 'humidifier-timer'), 'Off');
      await choose(tester, 'humidifier-timer', '2h');
      expect(sent, [('humidifier-timer', '2h')]);
      expect(valueOf(tester, 'humidifier-timer'), '2h');
      await tester.pumpAndSettle();
      await tester.pump(_settled);
    });
  });

  group('air purifier', () {
    testWidgets('the fine dust is the hero, with how good the air is', (
      tester,
    ) async {
      await pump(tester, samples()[Kind.airPurifier]!);
      expect(inHero('PM2.5'), findsOneWidget);
      expect(inHero('Air quality · Good'), findsOneWidget);
      expect(line(tester), 'On · Auto');
      expect(key('row-dust'), findsNothing);
      expect(valueOf(tester, 'quality'), 'Good');

      // Not judged by the device: by what the dust stands for.
      await pump(
        tester,
        device(Kind.airPurifier, [fan(), dust(80, mode: 'pm10')]),
      );
      expect(inHero('PM10'), findsOneWidget);
      expect(inHero('Air quality · Moderate'), findsOneWidget);
    });

    testWidgets('an index on a limit still has the better name', (
      tester,
    ) async {
      for (final (index, name) in [
        (50, 'Good'),
        (51, 'Moderate'),
        (100, 'Moderate'),
        (150, 'Unhealthy (Sensitive)'),
        (200, 'Unhealthy'),
        (300, 'Very Unhealthy'),
        (301, 'Hazardous'),
      ]) {
        await pump(
          tester,
          device(Kind.airPurifier, [
            fan(),
            channel('quality', Ch.airQuality, [P(Prop.aqi, index)]),
          ]),
        );
        expect(inHero('Air quality · $name'), findsOneWidget);
      }
    });

    testWidgets('without dust the index or the level leads, else the speed', (
      tester,
    ) async {
      await pump(
        tester,
        device(Kind.airPurifier, [
          fan(),
          dust(null),
          channel('quality', Ch.airQuality, const [
            P(Prop.aqi, 120),
            P(Prop.level, 'unknown'),
          ]),
        ]),
      );
      expect(inHero('Air Quality Index'), findsOneWidget);
      expect(inHero('Air quality · Unhealthy (Sensitive)'), findsOneWidget);
      expect(valueOf(tester, 'dust'), '–');

      await pump(
        tester,
        device(Kind.airPurifier, [
          fan(),
          channel('quality', Ch.airQuality, const [P(Prop.level, 'fair')]),
        ]),
      );
      expect(inHero('Fair'), findsOneWidget);
      expect(inHero('Manual mode'), findsOneWidget);
      expect(key('row-quality'), findsNothing);

      await pump(tester, device(Kind.airPurifier, [fan()]));
      expect(inHero('Speed'), findsOneWidget);
    });

    testWidgets('the slider shows the speed while a finger is on it', (
      tester,
    ) async {
      await pump(tester, device(Kind.airPurifier, [fan(), dust(12)]));
      expect(inHero('Speed'), findsNothing);
      await slide(tester, 'slider', 0.8, release: false);
      expect(inHero('Speed'), findsOneWidget);
      expect(inHero('PM2.5'), findsNothing);
      await slide(tester, 'slider', 0.8);
      expect(inHero('PM2.5'), findsOneWidget);
      expect(sent, [('fan-speed', 80)]);
      await tester.pump(_settled);
    });

    testWidgets('the speed stays readable beside the air', (tester) async {
      await pump(tester, device(Kind.airPurifier, [fan(), dust(12)]));
      expect(line(tester), 'On · 40 % · Manual');
      await slide(tester, 'slider', 0.8);
      expect(line(tester), 'On · 80 % · Manual');
      await tester.pump(_settled);

      // The hero says it, or the buttons do.
      controlState.clear(deviceId, 'fan', 'fan-speed');
      await pump(tester, device(Kind.airPurifier, [fan()]));
      expect(line(tester), 'On · Manual');
      await pump(
        tester,
        device(Kind.airPurifier, [
          fan(
            speed: P(
              Prop.speed,
              'low',
              writable: true,
              format: StringListFormatType(['low', 'high']),
            ),
          ),
          dust(12),
        ]),
      );
      expect(line(tester), 'On · Manual');
    });

    testWidgets('off it still shows the air', (tester) async {
      await pump(tester, device(Kind.airPurifier, [fan(on: false), dust(12)]));
      expect(line(tester), 'Off');
      expect(inHero('PM2.5'), findsOneWidget);
      expect(key('slider'), findsNothing);
      expect(key('segments'), findsNothing);
    });

    testWidgets('the filter warns when it is nearly used up, or has to go', (
      tester,
    ) async {
      const ok = AppStatus.ok;
      const warning = AppStatus.warning;

      for (final (properties, value, color, says) in [
        (const [P(Prop.lifeRemaining, 30)], '30 %', ok, null),
        (const [P(Prop.lifeRemaining, 29)], '29 %', warning, null),
        (const [P(Prop.status, 'good')], 'Good', ok, null),
        (const [P(Prop.status, 'replace_soon')], 'Due Soon', warning, null),
        (
          const [P(Prop.status, 'replace_now')],
          'Replace',
          warning,
          'Replace the filter',
        ),
        (
          const [P(Prop.changeNeeded, true)],
          'Replace',
          warning,
          'Replace the filter',
        ),
        (const [P(Prop.changeNeeded, false)], 'Good', ok, null),
        (const [P(Prop.lifeRemaining, null)], '–', null, null),
      ]) {
        await pump(
          tester,
          device(Kind.airPurifier, [
            fan(),
            channel('filter', Ch.filter, properties),
          ]),
        );
        expect(valueOf(tester, 'filter'), value);
        expectTone(tester, 'filter', color);
        expect(line(tester), says ?? 'On · Manual');
      }
    });

    testWidgets('a gas over its limit needs attention', (tester) async {
      for (final (category, limit) in [
        (Ch.carbonMonoxide, 35),
        (Ch.carbonDioxide, 1000),
        (Ch.ozone, 100),
        (Ch.nitrogenDioxide, 200),
        (Ch.sulphurDioxide, 500),
      ]) {
        for (final over in [false, true]) {
          await pump(
            tester,
            device(Kind.airPurifier, [
              fan(),
              channel('gas', category, [
                P(Prop.concentration, over ? limit + 1 : limit),
              ]),
            ]),
          );
          expect(rowOf(tester, 'gas').warning, over, reason: category.json);
        }
      }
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
