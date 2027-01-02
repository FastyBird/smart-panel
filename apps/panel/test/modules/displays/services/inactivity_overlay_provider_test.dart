import 'dart:async';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/screen_power.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late OverlayManager overlays;
  late InactivityOverlayProvider provider;

  setUp(() {
    overlays = OverlayManager()
      ..register(
        AppOverlayEntry(
          id: 'full',
          displayType: OverlayDisplayType.fullScreen,
          priority: 90,
        ),
      )
      ..register(
        AppOverlayEntry(
          id: 'banner',
          displayType: OverlayDisplayType.banner,
          priority: 90,
        ),
      );
    provider = InactivityOverlayProvider(overlayManager: overlays);
  });

  bool locked() => overlays.isActive(InactivityOverlayIds.inactivity);

  void withTime(void Function(FakeAsync async) body) => fakeAsync((async) {
    provider
      ..init()
      ..updateConfig(screenLockDuration: 30, hasScreenSaver: true);
    body(async);
    provider.dispose();
    expect(async.pendingTimers, isEmpty);
  });

  group('remote power', () {
    late List<Completer<bool>> offs;
    late List<bool> results;
    late int wakes;

    void withPower(void Function(FakeAsync clock) body) => fakeAsync((clock) {
      offs = [];
      results = [];
      wakes = 0;
      provider = InactivityOverlayProvider(
        overlayManager: overlays,
        screenPowerService: ScreenPowerService(
          platformOff: () {
            final off = Completer<bool>();
            offs.add(off);
            return off.future;
          },
          platformOn: () async {
            wakes++;
            return true;
          },
        ),
      )..init();
      body(clock);
      provider.dispose();
      clock.flushMicrotasks();
      expect(clock.pendingTimers, isEmpty);
    });

    void request({
      bool wake = false,
      bool physical = true,
      bool Function()? live,
    }) {
      provider
          .requestPower(
            wake: wake,
            physical: physical,
            mayApply: live ?? () => true,
          )
          .then(results.add);
    }

    test('a failed off leaves a logical wake independent of hardware', () {
      withPower((clock) {
        request();
        clock.flushMicrotasks();
        expect(locked(), isTrue);
        expect(provider.powerOffRequested, isTrue);
        offs.single.complete(false);
        clock.flushMicrotasks();
        expect(results, [false]);
        expect(locked(), isFalse);
        expect(provider.powerOffRequested, isFalse);
        request(wake: true, physical: false);
        clock.flushMicrotasks();
        expect(results, [false, true]);
        expect(wakes, 0);
        clock.elapse(const Duration(seconds: 30));
        expect(locked(), isTrue);
      });
    });

    test('a failed off preserves a pre-existing screen saver', () {
      withPower((clock) {
        clock.elapse(const Duration(seconds: 30));
        request();
        clock.flushMicrotasks();
        offs.single.completeError(StateError('no power route'));
        clock.flushMicrotasks();
        expect(results, [false]);
        expect(locked(), isTrue);
        expect(provider.powerOffRequested, isFalse);
        overlays.hide(InactivityOverlayIds.inactivity);
        clock.flushMicrotasks();
        expect(wakes, 0);
      });
    });

    test('an expired sleep rolls back and repairs a successful late off', () {
      withPower((clock) {
        var live = true;
        request(live: () => live);
        clock.flushMicrotasks();
        live = false;
        offs.single.complete(true);
        clock.flushMicrotasks();
        expect(results, [false]);
        expect(locked(), isFalse);
        expect(provider.powerOffRequested, isFalse);
        expect(wakes, 1);
      });
    });

    for (final secondSucceeds in [true, false]) {
      test('only the newest sleep owns rollback (success $secondSucceeds)', () {
        withPower((clock) {
          request();
          clock.flushMicrotasks();
          request();
          offs.single.complete(false);
          clock.flushMicrotasks();
          expect(results, [false]);
          expect(locked(), isTrue);
          expect(provider.powerOffRequested, isTrue);
          expect(offs, hasLength(2));
          offs.last.complete(secondSucceeds);
          clock.flushMicrotasks();
          expect(results, [false, secondSucceeds]);
          expect(locked(), secondSucceeds);
          expect(provider.powerOffRequested, secondSucceeds);
          expect(wakes, 0);
        });
      });
    }

    test('a superseded wake preserves the original sleep rollback state', () {
      withPower((clock) {
        request();
        clock.flushMicrotasks();
        request(wake: true);
        request();
        offs.single.complete(false);
        clock.flushMicrotasks();
        expect(offs, hasLength(2));
        offs.last.complete(false);
        clock.flushMicrotasks();
        expect(results, [false, false, false]);
        expect(wakes, 0);
        expect(locked(), isFalse);
        expect(provider.powerOffRequested, isFalse);
      });
    });

    test('a newer logical lock survives a failed physical sleep', () {
      withPower((clock) {
        request();
        clock.flushMicrotasks();
        request(physical: false);
        offs.single.complete(false);
        clock.flushMicrotasks();
        expect(results, [true, false]);
        expect(locked(), isTrue);
        expect(provider.powerOffRequested, isFalse);
        expect(wakes, 0);
      });
    });

    test('a queued wake restores power exactly once', () {
      withPower((clock) {
        request();
        clock.flushMicrotasks();
        request(wake: true);
        offs.single.complete(true);
        clock.flushMicrotasks();
        expect(results, [false, true]);
        expect(wakes, 1);
        expect(locked(), isFalse);
        expect(provider.powerOffRequested, isFalse);
      });
    });

    test('an old off cannot wake a newer, acknowledged sleep', () {
      withPower((clock) {
        request();
        clock.elapse(const Duration(seconds: 5));
        var live = true;
        request(live: () => live);
        clock.flushMicrotasks();
        offs.last.complete(true);
        clock.flushMicrotasks();
        expect(results, [false, true]);
        live = false;
        offs.first.complete(true);
        clock.flushMicrotasks();
        expect(wakes, 0);
        expect(locked(), isTrue);
        expect(provider.powerOffRequested, isTrue);
      });
    });

    for (final lateFirst in [true, false]) {
      test(
        'repairs a late off ${lateFirst ? 'before' : 'after'} the next sleep fails',
        () {
          withPower((clock) {
            request();
            clock.elapse(const Duration(seconds: 5));
            expect(results, [false]);
            expect(locked(), isFalse);
            expect(provider.powerOffRequested, isFalse);

            request();
            clock.flushMicrotasks();
            expect(offs, hasLength(2));
            if (lateFirst) {
              offs.first.complete(true);
            } else {
              offs.last.complete(false);
            }
            clock.flushMicrotasks();
            expect(wakes, 0);

            if (lateFirst) {
              offs.last.complete(false);
            } else {
              offs.first.complete(true);
            }
            clock.flushMicrotasks();
            expect(results, [false, false]);
            expect(wakes, 1);
            expect(locked(), isFalse);
            expect(provider.powerOffRequested, isFalse);
          });
        },
      );
    }

    test('touch during sleep still wins after a later off completes', () {
      withPower((clock) {
        request();
        clock.flushMicrotasks();
        overlays.hide(InactivityOverlayIds.inactivity);
        clock.elapse(const Duration(seconds: 5));
        expect(wakes, 1);
        offs.single.complete(true);
        clock.flushMicrotasks();
        expect(wakes, 2);
        expect(results, [false]);
        expect(locked(), isFalse);
        expect(provider.powerOffRequested, isFalse);
      });
    });
  });

  test('locks after the time without use', () {
    withTime((async) {
      async.elapse(const Duration(seconds: 29));
      expect(locked(), isFalse);
      async.elapse(const Duration(seconds: 1));
      expect(locked(), isTrue);
    });
  });

  test('never sleeps while it has to stay awake', () {
    var awake = true;
    provider = InactivityOverlayProvider(
      overlayManager: overlays,
      keepAwake: () => awake,
    );

    withTime((async) {
      async.elapse(const Duration(minutes: 5));
      expect(locked(), isFalse);

      // No longer a signage board: it sleeps again.
      awake = false;
      async.elapse(const Duration(seconds: 30));
      expect(locked(), isTrue);
    });
  });

  test('wakes up when it has to stay awake while it sleeps', () {
    var awake = false;
    final changes = ChangeNotifier();
    provider = InactivityOverlayProvider(
      overlayManager: overlays,
      keepAwake: () => awake,
      keepAwakeChanges: changes,
    );

    withTime((async) {
      async.elapse(const Duration(seconds: 30));
      expect(locked(), isTrue);

      // Something else changed: it sleeps on.
      changes.notifyListeners();
      expect(locked(), isTrue);

      // It became a signage board.
      awake = true;
      changes.notifyListeners();
      expect(locked(), isFalse);

      async.elapse(const Duration(minutes: 5));
      expect(locked(), isFalse);
    });
  });

  test('counts from the end of what covered the screen', () {
    withTime((async) {
      overlays.show('full');
      async.elapse(const Duration(seconds: 89));
      expect(locked(), isFalse);

      overlays.hide('full');
      async.elapse(const Duration(seconds: 29));
      expect(locked(), isFalse);
      async.elapse(const Duration(seconds: 1));
      expect(locked(), isTrue);
    });
  });

  test('a banner does not keep the panel in use', () {
    withTime((async) {
      overlays.show('banner');
      async.elapse(const Duration(seconds: 20));
      overlays.hide('banner');
      async.elapse(const Duration(seconds: 10));
      expect(locked(), isTrue);
    });
  });
}
