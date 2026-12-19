import 'dart:async';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/screen_power.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late List<String> calls;
  late Completer<bool> off;
  late ScreenPowerService service;

  setUp(() {
    calls = [];
    off = Completer<bool>();
    service = ScreenPowerService(
      platformOff: () {
        calls.add('off');

        return off.future;
      },
      platformOn: () async {
        calls.add('on');

        return true;
      },
    );
  });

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
    fakeAsync((async) {
      unawaited(service.screenOff());
      unawaited(service.screenOn());
      async.elapse(const Duration(seconds: 5));
      expect(calls, ['off', 'on']);
    });
  });

  test('wakes the screen again when a call that hung turns it off after all', () {
    fakeAsync((async) {
      // Created here, so that its callbacks run on the fake clock
      off = Completer<bool>();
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
    fakeAsync((async) {
      // Created here, so that its callbacks run on the fake clock
      off = Completer<bool>();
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

  test('turns it off only once', () async {
    off.complete(true);
    await service.screenOff();
    await service.screenOff();
    expect(calls, ['off']);
    expect(service.isScreenOff, isTrue);
  });
}
