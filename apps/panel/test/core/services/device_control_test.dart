import 'dart:async';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:flutter_test/flutter_test.dart';

class _Process extends Fake implements Process {
  _Process(this.command);

  final String command;
  final Completer<int> _end = Completer<int>();
  ProcessSignal? killedBy;

  void end([int code = 0]) => _end.complete(code);

  @override
  int get pid => 1;

  @override
  Stream<List<int>> get stdout => const Stream.empty();

  @override
  Stream<List<int>> get stderr => const Stream.empty();

  @override
  Future<int> get exitCode => _end.future;

  @override
  bool kill([ProcessSignal signal = ProcessSignal.sigterm]) {
    killedBy = signal;

    return true;
  }
}

void main() {
  late List<_Process> started;
  late DeviceControlService device;

  setUp(() {
    started = [];
    device = DeviceControlService(
      isLinux: true,
      startProcess: (executable, arguments, {environment}) async {
        started.add(_Process(arguments.skip(1).join(' ')));

        return started.last;
      },
    );
  });

  List<String> commands() => [for (final process in started) process.command];

  Future<void> finish(int index) {
    started[index].end();

    return pumpEventQueue();
  }

  test('unmutes only after the volume is set', () async {
    final volume = device.setSpeakerVolume(50);
    final unmute = device.setSpeakerMute(false);
    await pumpEventQueue();
    expect(commands(), ['Master 50%']);

    await finish(0);
    expect(commands(), ['Master 50%', 'Master unmute']);

    await finish(1);
    expect(await volume, isTrue);
    expect(await unmute, isTrue);
  });

  test('the speaker does not wait for the microphone', () async {
    unawaited(device.setMicrophoneVolume(50));
    unawaited(device.setSpeakerVolume(50));
    await pumpEventQueue();
    expect(commands(), ['Capture 50%', 'Master 50%']);
  });

  test('skips what a newer command of its kind replaces', () async {
    final results = [
      for (final volume in [10, 20, 30]) device.setSpeakerVolume(volume),
      device.setSpeakerMute(true),
      device.setSpeakerMute(false),
      device.setSpeakerMute(true),
      device.setSpeakerVolume(40),
    ];
    await pumpEventQueue();
    for (var index = 0; index < 4; index++) {
      await finish(index);
    }

    expect(commands(), [
      'Master 10%',
      'Master 30%',
      'Master mute',
      'Master 40%',
    ]);
    expect(await Future.wait(results), everyElement(isTrue));
  });

  test('stops a program that does not finish before the next one', () {
    fakeAsync((async) {
      bool? unmuted;
      device.setSpeakerMute(false).then((success) => unmuted = success);
      unawaited(device.setSpeakerVolume(50));
      unawaited(device.setSpeakerMute(true));
      async.elapse(const Duration(seconds: 4));
      expect(started.single.killedBy, isNull);

      async.elapse(const Duration(seconds: 1));
      expect(started.single.killedBy, ProcessSignal.sigkill);
      // It may still unmute until it has really ended.
      expect(commands(), ['Master unmute']);

      started.single.end(-9);
      async.flushMicrotasks();
      expect(unmuted, isFalse);
      expect(commands(), ['Master unmute', 'Master 50%']);
    });
  });

  test('leaves a program alone that finishes in time', () {
    fakeAsync((async) {
      unawaited(device.setSpeakerVolume(50));
      async.flushMicrotasks();
      started.single.end();
      async.elapse(const Duration(seconds: 10));
      expect(started.single.killedBy, isNull);
    });
  });
}
