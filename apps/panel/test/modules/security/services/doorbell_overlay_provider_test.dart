import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen_power.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/doorbell_ring_view.dart';
import 'package:fastybird_smart_panel/modules/security/services/doorbell_overlay_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

import '../../../helpers/screen_service.dart';
import '../../cameras/camera_fixtures.dart';
import '../overlay_fixtures.dart';

/// When the backend received the first ring.
final _start = DateTime.utc(2026, 12, 19, 20, 47);

class _ScreenPower implements ScreenPowerService {
  final List<String> calls = [];

  @override
  bool get isScreenOff => calls.isNotEmpty && calls.last == 'off';

  @override
  Future<bool> screenOff() async {
    calls.add('off');

    return true;
  }

  @override
  Future<bool> screenOn() async {
    calls.add('on');

    return true;
  }
}

void main() {
  late OverlayManager overlays;
  late ChannelInputOccurrencesService occurrences;
  late FakeDevices devices;
  late DoorbellOverlayProvider provider;
  late ChangeNotifier settings;
  late bool enabled;
  late List<String> opened;

  /// The panel's clock: it is wrong by years and only ever measures time.
  late Duration Function() elapsed;

  setUp(() {
    overlays = OverlayManager();
    occurrences = ChannelInputOccurrencesService(elapsed: () => elapsed());
    devices = FakeDevices()
      ..set(doorbell('door'))
      ..set(doorbell('gate'));
    settings = ChangeNotifier();
    enabled = true;
    opened = [];
    elapsed = () => Duration.zero;
    provider = DoorbellOverlayProvider(
      overlayManager: overlays,
      occurrences: occurrences,
      devicesService: devices,
      settings: settings,
      isEnabled: () => enabled,
      openDevice: opened.add,
      clock: () => DateTime(2001).add(elapsed()),
    );
  });

  tearDown(() {
    provider.dispose();
    occurrences.dispose();
  });

  bool shown() => overlays.isActive(DoorbellOverlayProvider.overlayId);

  void bufferRing({Duration? sourceDelay}) => occurrences.addPrivateRing({
    'id': 'startup',
    'deviceId': 'door',
    'channelId': 'button',
    'channelCategory': 'doorbell',
    'event': 'single_press',
    'timestamp': _start.toIso8601String(),
    if (sourceDelay != null)
      'sourceTimestamp': _start.subtract(sourceDelay).toIso8601String(),
  });

  /// The view the overlay shows now.
  DoorbellRingView view() {
    final entry = overlays.getEntry(DoorbellOverlayProvider.overlayId)!;

    return entry.customBuilder!(_NoContext()) as DoorbellRingView;
  }

  /// Publishes an input event [after] the first one.
  void publish({
    String deviceId = 'door',
    String category = 'doorbell',
    String event = 'single_press',
    Duration after = Duration.zero,
    DateTime? happened,
  }) => occurrences.add({
    'id': '$deviceId-$after',
    'deviceId': deviceId,
    'channelId': 'button',
    'channelCategory': category,
    'event': event,
    'timestamp': _start.add(after).toIso8601String(),
    if (happened != null) 'sourceTimestamp': happened.toIso8601String(),
  });

  void withTime(void Function(FakeAsync async) body) => fakeAsync((async) {
    elapsed = () => async.elapsed;
    provider.init();
    body(async);
    provider.dispose();
    expect(async.pendingTimers, isEmpty);
  });

  test('every event of a doorbell channel is a ring', () {
    for (final event in ['single_press', 'double_press', 'long_press']) {
      withTime((async) {
        publish(event: event);
        async.flushMicrotasks();
        expect(shown(), isTrue, reason: event);
        expect(view().deviceId, 'door');
      });
    }
  });

  test('a press of any other button shows nothing', () {
    withTime((async) {
      for (final category in ['button', 'binary_input', 'brand_new']) {
        publish(category: category);
        async.flushMicrotasks();
        expect(shown(), isFalse, reason: category);
      }
    });
  });

  test('covers the screen, over the screen saver and under the alerts', () {
    withTime((async) {
      publish();
      async.flushMicrotasks();

      final entry = overlays.getEntry(DoorbellOverlayProvider.overlayId)!;
      expect(entry.id, 'doorbell:ring');
      expect(entry.displayType, OverlayDisplayType.fullScreen);
      expect(entry.priority, 90);
      // A tap on the picture does nothing.
      expect(entry.closable, isFalse);
    });
  });

  test('closes when it is switched off', () {
    withTime((async) {
      publish();
      async.flushMicrotasks();

      settings.notifyListeners();
      expect(shown(), isTrue);

      enabled = false;
      settings.notifyListeners();
      expect(shown(), isFalse);
    });
  });

  test('hides the screen saver, unless the setting is off', () {
    withTime((async) {
      overlays
        ..register(
          AppOverlayEntry(
            id: InactivityOverlayIds.inactivity,
            displayType: OverlayDisplayType.fullScreen,
            priority: 50,
          ),
        )
        ..show(InactivityOverlayIds.inactivity);

      enabled = false;
      publish();
      async.flushMicrotasks();
      expect(shown(), isFalse);
      expect(overlays.isActive(InactivityOverlayIds.inactivity), isTrue);

      enabled = true;
      publish();
      async.flushMicrotasks();
      expect(shown(), isTrue);
      expect(overlays.isActive(InactivityOverlayIds.inactivity), isFalse);
    });
  });

  test('closes 60 s after the last ring', () {
    withTime((async) {
      publish();
      async.elapse(const Duration(seconds: 59));
      expect(shown(), isTrue);
      async.elapse(const Duration(seconds: 1));
      expect(shown(), isFalse);

      publish(after: const Duration(minutes: 2));
      async.elapse(const Duration(seconds: 50));
      publish(after: const Duration(minutes: 2, seconds: 50));
      async.elapse(const Duration(seconds: 59));
      expect(shown(), isTrue);
      async.elapse(const Duration(seconds: 1));
      expect(shown(), isFalse);
    });
  });

  test(
    'startup waiting consumes the overlay lifetime despite source clock skew',
    () {
      fakeAsync((async) {
        elapsed = () => async.elapsed;
        bufferRing(sourceDelay: const Duration(hours: 2));
        async.elapse(const Duration(seconds: 59));
        provider.init();
        expect(shown(), isTrue);
        expect(view().rangAt, _start);
        async.elapse(const Duration(seconds: 1));
        expect(shown(), isFalse);
        expect(async.pendingTimers, isEmpty);
      });
    },
  );

  test('delivery delay and startup waiting consume the same lifetime', () {
    fakeAsync((async) {
      elapsed = () => async.elapsed;
      bufferRing(sourceDelay: const Duration(seconds: 20));
      async.elapse(const Duration(seconds: 35));
      provider.init();
      async.elapse(const Duration(seconds: 4));
      expect(shown(), isTrue);
      async.elapse(const Duration(seconds: 1));
      expect(shown(), isFalse);
    });
  });

  test('a new ring of the same doorbell updates the time', () {
    withTime((async) {
      publish();
      async.flushMicrotasks();
      final first = view();
      expect(first.rangAt, _start);

      publish(after: const Duration(minutes: 1));
      async.flushMicrotasks();
      expect(view().rangAt, _start.add(const Duration(minutes: 1)));
      expect(view().key, first.key);
    });
  });

  test('a ring of another doorbell takes its place', () {
    withTime((async) {
      publish();
      async.elapse(const Duration(seconds: 30));
      final first = view();

      publish(deviceId: 'gate');
      async.flushMicrotasks();
      expect(view().deviceId, 'gate');
      expect(view().key, isNot(first.key));

      // The buttons and the removal of the first one do nothing to it.
      first.onDismiss();
      first.onOpen();
      devices.remove('door');
      expect(shown(), isTrue);
      expect(opened, isEmpty);
      async.elapse(const Duration(seconds: 59));
      expect(shown(), isTrue);
      async.elapse(const Duration(seconds: 1));
      expect(shown(), isFalse);
    });
  });

  test('is quiet for 10 s after Dismiss, for that doorbell alone', () {
    withTime((async) {
      publish();
      async.elapse(const Duration(seconds: 5));
      view().onDismiss();
      expect(shown(), isFalse);

      async.elapse(const Duration(seconds: 9));
      publish();
      async.flushMicrotasks();
      expect(shown(), isFalse);

      publish(deviceId: 'gate');
      async.flushMicrotasks();
      expect(view().deviceId, 'gate');
      view().onDismiss();

      async.elapse(const Duration(seconds: 2));
      publish();
      async.flushMicrotasks();
      expect(view().deviceId, 'door');
    });
  });

  test('is quiet after Details too: its page shows the same picture', () {
    withTime((async) {
      publish();
      async.flushMicrotasks();
      view().onOpen();
      expect(opened, ['door']);

      async.elapse(const Duration(seconds: 9));
      publish(after: const Duration(seconds: 9));
      async.flushMicrotasks();
      expect(shown(), isFalse);

      async.elapse(const Duration(seconds: 2));
      publish(after: const Duration(seconds: 11));
      async.flushMicrotasks();
      expect(shown(), isTrue);
    });
  });

  test('a clock that was set back does not keep it quiet', () {
    withTime((async) {
      publish();
      async.flushMicrotasks();
      view().onDismiss();

      elapsed = () => const Duration(hours: -1);
      publish();
      async.flushMicrotasks();
      expect(shown(), isTrue);
    });
  });

  group('a late ring', () {
    /// Whether a ring shows that the source says happened [ago].
    bool shows(Duration? ago) {
      var result = false;
      withTime((async) {
        publish(happened: ago == null ? null : _start.subtract(ago));
        async.flushMicrotasks();
        result = shown();
        if (result) expect(view().rangAt, _start);
      });

      return result;
    }

    test('is not shown', () {
      expect(shows(const Duration(seconds: 61)), isFalse);
      expect(shows(const Duration(minutes: 10)), isFalse);
    });

    test('is told from an ordinary one', () {
      expect(shows(const Duration(seconds: 2)), isTrue);
      expect(shows(const Duration(seconds: 59)), isTrue);
      expect(shows(const Duration(seconds: 60)), isFalse);
    });

    test('is told from a source whose clock is wrong or missing', () {
      expect(shows(null), isTrue);
      expect(shows(const Duration(minutes: 10, seconds: 1)), isTrue);
      expect(shows(const Duration(hours: 2)), isTrue);
      expect(shows(const Duration(hours: -2)), isTrue);
    });

    test('leaves the ring that shows as it is', () {
      withTime((async) {
        publish();
        async.elapse(const Duration(seconds: 50));
        publish(
          deviceId: 'gate',
          after: const Duration(seconds: 50),
          happened: _start.subtract(const Duration(seconds: 20)),
        );
        async.flushMicrotasks();
        expect(view().deviceId, 'door');
        async.elapse(const Duration(seconds: 10));
        expect(shown(), isFalse);
      });
    });
  });

  test('a doorbell the panel does not know shows nothing', () {
    withTime((async) {
      publish(deviceId: 'hidden');
      async.flushMicrotasks();
      expect(shown(), isFalse);
    });
  });

  test('closes when the doorbell is removed', () {
    withTime((async) {
      publish();
      async.flushMicrotasks();
      devices.set(doorbell('gate', name: 'Gate'));
      expect(shown(), isTrue);

      devices.remove('door');
      expect(shown(), isFalse);
      expect(async.pendingTimers, isEmpty);
    });
  });

  test('Details closes it and opens the device', () {
    withTime((async) {
      publish();
      async.flushMicrotasks();
      final ring = view();
      ring.onOpen();
      ring.onOpen();

      expect(shown(), isFalse);
      expect(opened, ['door']);
      expect(async.pendingTimers, isEmpty);
    });
  });

  test('a security alert is above the ring and leaves it in place', () {
    withTime((async) {
      overlays.register(
        AppOverlayEntry(
          id: 'security:alert',
          displayType: OverlayDisplayType.overlay,
          priority: 100,
        ),
      );
      publish();
      async.elapse(const Duration(seconds: 30));

      overlays.show('security:alert');
      expect(overlays.activeEntries.map((e) => e.id), [
        'doorbell:ring',
        'security:alert',
      ]);

      overlays.hide('security:alert');
      expect(shown(), isTrue);
      async.elapse(const Duration(seconds: 30));
      expect(shown(), isFalse);
    });
  });

  test('a lost connection leaves the ring to its own end', () {
    withTime((async) {
      overlays.register(
        AppOverlayEntry(
          id: 'connection',
          displayType: OverlayDisplayType.fullScreen,
          priority: 200,
        ),
      );
      publish();
      async.flushMicrotasks();
      overlays.show('connection');
      // The module and its stream may end before the overlay does.
      occurrences.dispose();
      async.elapse(const Duration(seconds: 60));
      expect(overlays.activeEntries.map((e) => e.id), ['connection']);
    });
  });

  test('dispose hides it and ends everything', () {
    fakeAsync((async) {
      elapsed = () => async.elapsed;
      provider
        ..init()
        ..init();
      publish();
      async.flushMicrotasks();
      expect(shown(), isTrue);

      provider
        ..dispose()
        ..dispose();
      expect(shown(), isFalse);
      expect(async.pendingTimers, isEmpty);
      expect(devices.isListenedTo, isFalse);

      publish();
      async.flushMicrotasks();
      expect(shown(), isFalse);
      expect(async.pendingTimers, isEmpty);
    });
  });

  group('a screen that is off', () {
    late _ScreenPower power;
    late InactivityOverlayProvider inactivity;

    setUp(() {
      power = _ScreenPower();
      inactivity = InactivityOverlayProvider(
        overlayManager: overlays,
        screenPowerService: power,
      );
    });

    void withScreen(void Function(FakeAsync async) body) => withTime((async) {
      inactivity
        ..init()
        ..updateConfig(
          screenLockDuration: 45,
          hasScreenSaver: false,
          screenPowerOff: true,
        );
      async.elapse(const Duration(seconds: 45));
      expect(power.calls, ['off']);
      body(async);
      inactivity.dispose();
    });

    test('comes on for a ring and goes off again after it', () {
      withScreen((async) {
        publish();
        async.flushMicrotasks();
        expect(power.calls, ['off', 'on']);
        expect(shown(), isTrue);

        // It stays on for as long as the ring shows, and then for the time
        // the panel takes to lock.
        async.elapse(const Duration(seconds: 60));
        expect(shown(), isFalse);
        async.elapse(const Duration(seconds: 44));
        expect(power.calls, ['off', 'on']);
        async.elapse(const Duration(seconds: 1));
        expect(power.calls, ['off', 'on', 'off']);
      });
    });

    for (final (sourceDelay, wait) in [
      (null, const Duration(seconds: 61)),
      (const Duration(seconds: 20), const Duration(seconds: 45)),
    ]) {
      test(
        'stays off after a $wait startup wait and $sourceDelay delivery delay',
        () {
          fakeAsync((async) {
            elapsed = () => async.elapsed;
            inactivity
              ..init()
              ..updateConfig(
                screenLockDuration: 45,
                hasScreenSaver: false,
                screenPowerOff: true,
              );
            bufferRing(sourceDelay: sourceDelay);
            async.elapse(wait);
            provider.init();
            async.flushMicrotasks();
            expect(shown(), isFalse);
            expect(power.calls, ['off']);
            inactivity.dispose();
          });
        },
      );
    }

    test('has the whole lock time left after Dismiss', () {
      withScreen((async) {
        publish();
        async.elapse(const Duration(seconds: 44));
        view().onDismiss();
        async.elapse(const Duration(seconds: 44));
        expect(power.calls, ['off', 'on']);
        async.elapse(const Duration(seconds: 1));
        expect(power.calls, ['off', 'on', 'off']);
      });
    });

    test('stays off when the setting is off', () {
      withScreen((async) {
        enabled = false;
        publish();
        async.elapse(const Duration(seconds: 30));
        expect(power.calls, ['off']);
        // It comes on when the provider ends, as always.
      });
    });
  });

  group('on the screen', () {
    late FakeSnapshots snapshots;
    late FakeCameras cameras;

    setUp(() {
      registerTestScreenService();
      if (!locator.isRegistered<VisualDensityService>()) {
        locator.registerSingleton(VisualDensityService(pixelRatio: 2));
      }
      snapshots = FakeSnapshots();
      cameras = FakeCameras();
      locator
        ..registerSingleton<CameraSnapshotService>(snapshots)
        ..registerSingleton<CamerasRepository>(cameras)
        ..registerSingleton<DevicesService>(devices)
        ..registerSingleton<OverlayManager>(overlays);
    });

    tearDown(() async {
      locator
        ..unregister<CameraSnapshotService>()
        ..unregister<CamerasRepository>()
        ..unregister<DevicesService>()
        ..unregister<OverlayManager>();
    });

    Future<void> pump(WidgetTester tester) => tester.pumpWidget(
      ChangeNotifierProvider<OverlayManager>.value(
        value: overlays,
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

    testWidgets('ten rings in two seconds keep one running picture', (
      tester,
    ) async {
      provider.init();
      await pump(tester);

      final states = <State>{};
      for (var i = 0; i < 10; i++) {
        publish(after: Duration(milliseconds: 200 * i));
        await tester.pump(const Duration(milliseconds: 200));
        expect(find.byType(DoorbellRingView), findsOneWidget);
        states.add(tester.state(find.byType(CameraSnapshotView)));
      }
      expect(states, hasLength(1));
      // One for the start and one after two seconds, not one for each ring.
      expect(snapshots.requests.length, lessThanOrEqualTo(2));
      expect(cameras.loaded, ['door']);
      expect(overlays.activeEntries, hasLength(1));

      provider.dispose();
      await tester.pump();
    });

    testWidgets('another doorbell gets a picture of its own', (tester) async {
      provider.init();
      await pump(tester);
      publish();
      await tester.pump();
      await tester.pump();
      final first = tester.state(find.byType(CameraSnapshotView));

      publish(deviceId: 'gate');
      await tester.pump();
      await tester.pump();
      expect(tester.state(find.byType(CameraSnapshotView)), isNot(first));
      expect(snapshots.requests.last.deviceId, 'gate');

      provider.dispose();
      await tester.pump();
      expect(find.byType(DoorbellRingView), findsNothing);
      final asked = snapshots.requests.length;
      await tester.pump(const Duration(minutes: 1));
      expect(snapshots.requests, hasLength(asked));
    });

    testWidgets('the doorbell is removed while it shows', (tester) async {
      provider.init();
      await pump(tester);
      publish();
      await tester.pump();
      await tester.pump();

      devices.remove('door');
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(find.byType(DoorbellRingView), findsNothing);
    });
  });
}

/// The overlay's builder needs no context.
class _NoContext extends Fake implements BuildContext {}
