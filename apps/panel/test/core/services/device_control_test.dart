import 'dart:async';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  late List<(String, Completer<void>)> started;
  late DeviceControlService device;

  setUp(() {
    started = [];
    device = DeviceControlService(
      isLinux: true,
      runProcess: (executable, arguments) async {
        final end = Completer<void>();
        started.add((arguments.skip(1).join(' '), end));
        await end.future;

        return ProcessResult(0, 0, '', '');
      },
    );
  });

  List<String> commands() => [for (final (command, _) in started) command];

  Future<void> finish(int index) {
    started[index].$2.complete();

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

  test('goes on after a command that does not finish', () {
    fakeAsync((async) {
      bool? volume;
      device.setSpeakerVolume(50).then((success) => volume = success);
      unawaited(device.setSpeakerMute(false));
      async.elapse(const Duration(seconds: 4));
      expect(commands(), ['Master 50%']);

      async.elapse(const Duration(seconds: 1));
      expect(volume, isFalse);
      expect(commands(), ['Master 50%', 'Master unmute']);
    });
  });
}
