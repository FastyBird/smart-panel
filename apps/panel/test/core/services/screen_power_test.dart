import 'dart:async';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/screen_power.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late List<String> calls;
  late Completer<bool> off;
  late Completer<bool> on;
  late ScreenPowerService service;

  void create() {
    calls = [];
    off = Completer<bool>();
    on = Completer<bool>()..complete(true);
    service = ScreenPowerService(
      platformOff: () {
        calls.add('off');

        return off.future;
      },
      platformOn: () {
        calls.add('on');

        return on.future;
      },
    );
  }

  /// The futures are created on the fake clock too, or it would not run them.
  void onFakeClock(void Function(FakeAsync async) body) => fakeAsync((async) {
    create();
    body(async);
  });

  setUp(create);

  test('an expired off wakes locally even without another power request', () {
    onFakeClock((clock) {
      var live = true;
      bool? result;
      service
          .requestPower(off: true, mayApply: () => live)
          .then((success) => result = success);
      clock.flushMicrotasks();
      expect(calls, ['off']);
      live = false;
      off.complete(true);
      clock.flushMicrotasks();
      expect(result, isFalse);
      expect(service.isScreenOff, isFalse);
      expect(calls, ['off', 'on']);
      expect(clock.pendingTimers, isEmpty);
    });
  });

  test('a hung guarded off times out once and repairs its late write', () {
    onFakeClock((clock) {
      final results = <bool>[];
      service.requestPower(off: true, mayApply: () => true).then(results.add);
      clock.elapse(const Duration(seconds: 5));
      expect(results, [false]);
      expect(calls, ['off']);
      off.complete(true);
      clock.flushMicrotasks();
      expect(results, [false]);
      expect(calls, ['off', 'on']);
      expect(service.isScreenOff, isFalse);
    });
  });

  for (final localWake in [false, true]) {
    test(
      'a late wake restores sleep unless superseded (local wake: $localWake)',
      () {
        onFakeClock((clock) {
          unawaited(service.screenOff());
          off.complete(true);
          clock.flushMicrotasks();
          expect(service.isScreenOff, isTrue);
          on = Completer<bool>();
          final results = <bool>[];
          service
              .requestPower(off: false, mayApply: () => true)
              .then(results.add);
          clock.elapse(const Duration(seconds: 5));
          expect(results, [false]);
          if (localWake) unawaited(service.screenOn());
          on.complete(true);
          clock.flushMicrotasks();
          expect(results, [false]);
          expect(calls, ['off', 'on', localWake ? 'on' : 'off']);
          expect(service.isScreenOff, !localWake);
          expect(clock.pendingTimers, isEmpty);
        });
      },
    );
  }

  for (final timeout in [true, false]) {
    test('a failed wake still repairs late brightness (timeout $timeout)', () {
      onFakeClock((clock) {
        off.complete(true);
        unawaited(service.requestPower(off: true, mayApply: () => true));
        clock.flushMicrotasks();
        on = Completer<bool>();
        final results = <bool>[];
        service
            .requestPower(off: false, mayApply: () => true)
            .then(results.add);
        if (!timeout) on.complete(false);
        clock.elapse(const Duration(seconds: 5));
        expect(results, [false]);
        service.brightnessWritten();
        clock.flushMicrotasks();
        expect(calls, ['off', 'on', 'off']);
        expect(service.isScreenOff, isTrue);
        if (timeout) {
          on.complete(true);
          clock.flushMicrotasks();
          expect(calls, ['off', 'on', 'off', 'off']);
          expect(service.isScreenOff, isTrue);
        }
      });
    });
  }

  for (final newerTouch in [false, true]) {
    test(
      'brightness during a failed wake respects a newer touch ($newerTouch)',
      () {
        onFakeClock((clock) {
          off.complete(true);
          unawaited(service.screenOff());
          clock.flushMicrotasks();
          final wake = on = Completer<bool>();
          unawaited(service.requestPower(off: false, mayApply: () => true));
          clock.flushMicrotasks();
          service.brightnessWritten();
          if (newerTouch) {
            on = Completer<bool>()..complete(true);
            unawaited(service.screenOn());
          }
          wake.complete(false);
          clock.flushMicrotasks();
          expect(calls, ['off', 'on', newerTouch ? 'on' : 'off']);
          expect(service.isScreenOff, !newerTouch);
        });
      },
    );
  }

  test('a failed wake retains the confirmed sleep for a late second wake', () {
    onFakeClock((clock) {
      off.complete(true);
      unawaited(service.screenOff());
      clock.flushMicrotasks();
      final results = <bool>[];
      on = Completer<bool>()..complete(false);
      service.requestPower(off: false, mayApply: () => true).then(results.add);
      clock.flushMicrotasks();
      expect(results, [false]);
      on = Completer<bool>();
      service.requestPower(off: false, mayApply: () => true).then(results.add);
      clock.elapse(const Duration(seconds: 5));
      expect(results, [false, false]);
      on.complete(true);
      clock.flushMicrotasks();
      expect(calls, ['off', 'on', 'on', 'off']);
      expect(service.isScreenOff, isTrue);
      expect(clock.pendingTimers, isEmpty);
    });
  });

  test('a newer sleep can take over a successful, expired off', () {
    onFakeClock((clock) {
      var live = true;
      final results = <bool>[];
      service.requestPower(off: true, mayApply: () => live).then(results.add);
      clock.flushMicrotasks();
      live = false;
      service.requestPower(off: true, mayApply: () => true).then(results.add);
      off.complete(true);
      clock.flushMicrotasks();
      expect(results, [false, true]);
      expect(calls, ['off']);
      expect(service.isScreenOff, isTrue);
    });
  });

  test(
    'a late wake cannot undo an acknowledged sleep after its guard retires',
    () {
      onFakeClock((clock) {
        on = Completer<bool>();
        final results = <bool>[];
        service
            .requestPower(off: false, mayApply: () => true)
            .then(results.add);
        clock.elapse(const Duration(seconds: 5));
        var pending = true;
        service.requestPower(off: true, mayApply: () => pending).then((ok) {
          results.add(ok);
          pending = false;
        });
        off.complete(true);
        clock.flushMicrotasks();
        expect(results, [false, true]);
        expect(service.isScreenOff, isTrue);
        on.complete(true);
        clock.flushMicrotasks();
        expect(calls, ['on', 'off', 'off']);
        expect(service.isScreenOff, isTrue);
        unawaited(service.screenOn());
        clock.flushMicrotasks();
        expect(calls.last, 'on');
        expect(service.isScreenOff, isFalse);
      });
    },
  );

  test('wakes the screen only once it is off', () async {
    final turnedOff = service.screenOff();
    final wokenUp = service.screenOn();
    await pumpEventQueue();
    // Waking it now would restore nothing, and it would go dark after that.
    expect(calls, ['off']);

    off.complete(true);
    expect(await turnedOff, isTrue);
    expect(await wokenUp, isTrue);
    expect(calls, ['off', 'on']);
    expect(service.isScreenOff, isFalse);
  });

  test('wakes the screen after turning it off has failed', () async {
    final turnedOff = service.screenOff();
    final wokenUp = service.screenOn();
    off.completeError(StateError('no backlight'));

    expect(await turnedOff, isFalse);
    expect(await wokenUp, isTrue);
  });

  test('does not wait for a call that hangs', () {
    onFakeClock((async) {
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      async.elapse(const Duration(seconds: 5));
      expect(calls, ['off', 'on']);
    });
  });

  test('wakes the screen again when a call that hung turns it off after all', () {
    onFakeClock((async) {
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      async.elapse(const Duration(seconds: 5));
      off.complete(true);
      async.flushMicrotasks();
      expect(calls, ['off', 'on', 'on']);
      expect(service.isScreenOff, isFalse);
    });
  });

  test('leaves the screen off when that was asked for again in the meantime', () {
    onFakeClock((async) {
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      async.elapse(const Duration(seconds: 5));
      unawaited(service.screenOff());
      off.complete(true);
      async.flushMicrotasks();
      expect(calls.last, 'off');
      expect(service.isScreenOff, isTrue);
    });
  });

  test('turns the screen off again when a wake that hung wakes it after all', () {
    onFakeClock((async) {
      off.complete(true);
      on = Completer<bool>();
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      async.flushMicrotasks();
      unawaited(service.screenOff());
      async.elapse(const Duration(seconds: 5));
      expect(calls, ['off', 'on', 'off']);

      on.complete(true);
      async.flushMicrotasks();
      expect(calls, ['off', 'on', 'off', 'off']);
      expect(service.isScreenOff, isTrue);
    });
  });

  test('comes to rest when every call takes longer than it is waited for', () {
    onFakeClock((async) {
      service = ScreenPowerService(
        platformOff: () {
          calls.add('off');

          return Future.delayed(const Duration(seconds: 6), () => true);
        },
        platformOn: () {
          calls.add('on');

          return Future.delayed(const Duration(seconds: 6), () => true);
        },
      );
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      async.elapse(const Duration(minutes: 5));
      // The last one makes up for the first, which finished during the wake.
      expect(calls, ['off', 'on', 'on']);
      expect(service.isScreenOff, isFalse);
    });
  });

  test('turns the screen off after a wake, although an earlier call was late', () {
    onFakeClock((async) {
      on = Completer<bool>();
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      unawaited(service.screenOff());
      async.elapse(const Duration(seconds: 5));
      // It is done before the wake is, so it does not count as off.
      off.complete(true);
      async.flushMicrotasks();
      on.complete(true);
      async.flushMicrotasks();
      expect(calls, ['off', 'on', 'off']);
      expect(service.isScreenOff, isTrue);
    });
  });

  test('waits for each call from when it starts, not from when it is asked for', () {
    onFakeClock((async) {
      on = Completer<bool>();
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      unawaited(service.screenOff());
      async.elapse(const Duration(seconds: 4));
      off.complete(true);
      async.elapse(const Duration(seconds: 4));
      expect(calls, ['off', 'on']);

      on.complete(true);
      async.flushMicrotasks();
      expect(calls, ['off', 'on', 'off']);
      expect(service.isScreenOff, isTrue);
    });
  });

  test('turns it off only once', () async {
    off.complete(true);
    await service.screenOff();
    await service.screenOff();
    expect(calls, ['off']);
    expect(service.isScreenOff, isTrue);
  });

  group('Linux backlight', () {
    late Directory directory;
    late List<(int, Completer<bool>)> writes;
    late LinuxBacklight backlight;

    setUp(() {
      directory = Directory.systemTemp.createTempSync('backlight');
      File('${directory.path}/panel/brightness')
        ..createSync(recursive: true)
        ..writeAsStringSync('80\n');
      writes = [];
      backlight = LinuxBacklight(
        directory: directory.path,
        write: (path, brightness) {
          expect(path, '${directory.path}/panel/brightness');
          final done = Completer<bool>();
          writes.add((brightness, done));

          return done.future;
        },
      );
    });

    tearDown(() => directory.deleteSync(recursive: true));

    /// Waits for the next write; the files before it are read for real.
    Future<void> written(int count) async {
      while (writes.length < count) {
        await Future<void>.delayed(const Duration(milliseconds: 1));
      }
    }

    test('restores the brightness once', () async {
      final turnedOff = backlight.off();
      await written(1);
      writes[0].$2.complete(true);
      expect(await turnedOff, isTrue);

      final wokenUp = backlight.on();
      writes[1].$2.complete(true);
      expect(await wokenUp, isTrue);
      expect(writes.map((write) => write.$1), [0, 80]);
      expect(await backlight.on(), isFalse);
    });

    test('stays lit when it is no longer wanted dark by the time it is ready', () async {
      expect(await backlight.off(isWanted: () => false), isFalse);
      expect(writes, isEmpty);
    });

    test('restores the first brightness after turning it off twice', () async {
      unawaited(backlight.off());
      await written(1);
      unawaited(backlight.on());
      // The first call has reached the display, although it has not finished.
      File('${directory.path}/panel/brightness').writeAsStringSync('0\n');
      unawaited(backlight.off());
      await written(3);

      unawaited(backlight.on());
      expect(writes.map((write) => write.$1), [0, 80, 0, 80]);
    });

    for (final wakeFinishesFirst in [true, false]) {
      test('can restore it again when it goes dark ${wakeFinishesFirst ? 'after' : 'during'} a wake', () async {
        final turnedOff = backlight.off();
        await written(1);
        final wokenUp = backlight.on();

        if (wakeFinishesFirst) {
          writes[1].$2.complete(true);
          await wokenUp;
        }
        writes[0].$2.complete(true);
        await turnedOff;
        if (!wakeFinishesFirst) {
          writes[1].$2.complete(true);
          await wokenUp;
        }

        unawaited(backlight.on());
        expect(writes.map((write) => write.$1), [0, 80, 80]);
      });
    }
  });
}
