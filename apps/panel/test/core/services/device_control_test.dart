import 'dart:async';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';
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

  test('sets the backlight in order, as root or directly', () async {
    final backlights = await Directory.systemTemp.createTemp('backlights');
    addTearDown(() => backlights.delete(recursive: true));
    final path = '${backlights.path}/panel';
    await File('$path/max_brightness').create(recursive: true);
    await File('$path/max_brightness').writeAsString('200');
    final lines = <String>[];
    device = DeviceControlService(
      isLinux: true,
      backlights: backlights.path,
      startProcess: (executable, arguments, {environment}) async {
        if (executable == 'test') return _Process(arguments.last)..end();
        lines.add(arguments.last);
        started.add(_Process(arguments.last));

        return started.last;
      },
    );
    Future<void> waitFor(int count) async {
      while (started.length < count) {
        await Future<void>.delayed(const Duration(milliseconds: 1));
      }
      await pumpEventQueue();
      expect(started, hasLength(count));
    }

    final first = device.setBrightness(50);
    final second = device.setBrightness(100);
    await waitFor(1);
    started[0].end(137);
    await waitFor(2);
    started[1].end();
    expect(await first, isTrue);
    await waitFor(3);
    started[2].end();
    expect(await second, isTrue);
    // Root ends a write that is stuck, the panel a sudo that is stuck.
    expect(lines, [
      "echo 100 | timeout -s KILL 6 sudo -n timeout -s KILL 5 tee '$path/brightness'",
      "echo 100 | timeout -s KILL 5 tee '$path/brightness'",
      "echo 200 | timeout -s KILL 6 sudo -n timeout -s KILL 5 tee '$path/brightness'",
    ]);
  });

  DisplayFunction brightnessOf(HardwareCapabilities report) => report.channels
      .singleWhere((channel) => channel.category == DisplayChannel.screen)
      .properties
      .singleWhere((slot) => slot.category == DisplayProperty.brightness);

  test('a read-only backlight cannot hide a writable alternative', () async {
    final root = await Directory.systemTemp.createTemp();
    addTearDown(() => root.delete(recursive: true));
    for (final name in ['a', 'b']) {
      final panel = await Directory('${root.path}/$name').create();
      await File('${panel.path}/max_brightness').writeAsString('200');
    }

    final checked = <String>[];
    final writes = <String>[];
    String? denied;
    int check(List<String> args) {
      expect(args.first, '-w');
      checked.add(args.last);
      // Directory iteration order is platform dependent.
      denied ??= args.last;
      return args.last == denied ? 1 : 0;
    }

    device = DeviceControlService(
      isLinux: true,
      backlights: root.path,
      startProcess: (program, args, {environment}) async {
        if (program == 'test') {
          return _Process(args.last)..end(check(args));
        }
        writes.add(args.last);
        return _Process(args.last)..end();
      },
    );
    final provider = PlatformHardwareProvider(
      platform: 'linux',
      device: device,
      run: (program, args) async => ProcessResult(1, 1, '', ''),
    );
    final report = await provider.probe();
    expect(brightnessOf(report).brightness, BrightnessRoute.backlight);
    expect(checked, hasLength(2));
    final first = checked.first;
    final second = checked.last;
    expect(second, isNot(first));
    expect(await device.setBrightness(50), isTrue);
    expect(writes.single, endsWith("tee '$second'"));

    // Both maxima stay valid. Only the access permissions change.
    denied = second;
    checked.clear();
    final (refresh, written) = await (
      provider.probe(),
      device.setBrightness(50),
    ).wait;
    expect(brightnessOf(refresh).brightness, BrightnessRoute.backlight);
    expect(written, isTrue);
    expect(checked, [second, first]);
    expect(writes.last, endsWith("tee '$first'"));
  });

  test(
    'a sudo-only backlight stays local until direct access returns',
    () async {
      final root = await Directory.systemTemp.createTemp();
      addTearDown(() => root.delete(recursive: true));
      final panel = await Directory('${root.path}/panel').create();
      await File('${panel.path}/max_brightness').writeAsString('200');
      var writable = false;
      final writes = <String>[];
      device = DeviceControlService(
        isLinux: true,
        backlights: root.path,
        startProcess: (program, args, {environment}) async {
          if (program == 'test') {
            return _Process(args.last)..end(writable ? 0 : 1);
          }
          writes.add(args.last);
          return _Process(args.last)..end();
        },
      );
      final provider = PlatformHardwareProvider(
        platform: 'linux',
        device: device,
        run: (program, args) async => ProcessResult(1, 1, '', ''),
      );
      Future<DisplayFunction> brightness() async =>
          brightnessOf(await provider.probe());
      expect((await brightness()).write, Evidence.unknown);
      expect(await device.linuxBacklight(), isNull);
      expect(writes, isEmpty);
      final (written, concurrent) = await (
        device.setBrightness(50),
        brightness(),
      ).wait;
      expect(written, isTrue);
      expect(concurrent.write, Evidence.unknown);
      expect(writes.single, contains('sudo -n'));
      writable = true;
      expect((await brightness()).brightness, BrightnessRoute.backlight);
      writable = false;
      expect((await brightness()).write, Evidence.unknown);
      expect(writes, hasLength(1));
    },
  );

  for (final invalid in ['0', '-1', 'broken']) {
    test(
      'probes and writes switch together when the maximum becomes $invalid',
      () async {
        final root = await Directory.systemTemp.createTemp();
        addTearDown(() => root.delete(recursive: true));
        final original = await Directory('${root.path}/original').create();
        final maximum = File('${original.path}/max_brightness');
        await maximum.writeAsString('255');
        final lines = <String>[];
        device = DeviceControlService(
          isLinux: true,
          backlights: root.path,
          startProcess: (executable, arguments, {environment}) async {
            if (executable == 'test') return _Process(arguments.last)..end();
            lines.add(arguments.last);
            return _Process(arguments.last)..end();
          },
        );
        expect((await device.linuxBacklight())?.path, original.path);

        final replacement = await Directory(
          '${root.path}/replacement',
        ).create();
        final newMaximum = File('${replacement.path}/max_brightness');
        await newMaximum.writeAsString('200');
        await maximum.writeAsString(invalid);
        final (selection, written) = await (
          device.linuxBacklight(),
          device.setBrightness(50),
        ).wait;
        expect(selection, (path: replacement.path, maximum: 200));
        expect(written, isTrue);
        expect(lines.single, startsWith('echo 100 |'));
        expect(lines.single, endsWith("tee '${replacement.path}/brightness'"));

        await newMaximum.writeAsString('300');
        expect((await device.linuxBacklight())?.maximum, 300);
      },
    );
  }
}
