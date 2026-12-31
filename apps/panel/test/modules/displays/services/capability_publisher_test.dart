import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/capability_publisher.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

class _SuccessfulCheck extends Fake implements Process {
  @override
  int get pid => 1;
  @override
  Stream<List<int>> get stdout => const Stream.empty();
  @override
  Stream<List<int>> get stderr => const Stream.empty();
  @override
  Future<int> get exitCode async => 0;
}

class _Socket extends SocketService {
  @override
  String? sessionId;
  final listeners = <void Function(bool)>[];
  final messages = <Map<String, dynamic>>[];
  bool accepted = true;
  Future<SocketCommandResponseModel?> Function()? reply;
  void Function(String, Map<String, dynamic>)? requested;

  @override
  void registerEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) callback,
  ) {
    expect(event, 'DisplaysModule.DisplayCapabilities.Refresh');
    requested = callback;
  }

  @override
  void unregisterEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) callback,
  ) {
    if (callback == requested) requested = null;
  }

  @override
  void addConnectionListener(void Function(bool) listener) =>
      listeners.add(listener);

  @override
  void removeConnectionListener(void Function(bool) listener) =>
      listeners.remove(listener);

  void connect(String? id) {
    sessionId = id;
    for (final notify in listeners) {
      notify(id != null);
    }
  }

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    expect(event, 'DisplaysModule.DisplayCapabilities.Report');
    expect(handler, 'devices-display');
    messages.add(data as Map<String, dynamic>);
    final respond = reply;
    onAck?.call(
      respond == null
          ? SocketCommandResponseModel(status: accepted, message: '')
          : await respond(),
    );
  }
}

class _Hardware implements DisplayHardwareProvider {
  Future<HardwareCapabilities> Function() next = () async => _fixture;

  @override
  Future<HardwareCapabilities> probe() => next();
}

const _yes = Evidence.supported;
const _fixture = HardwareCapabilities([
  DisplayPeripheral(DisplayChannel.screen, [
    DisplayFunction(
      DisplayProperty.brightness,
      write: _yes,
      brightness: BrightnessRoute.window,
    ),
    DisplayFunction(DisplayProperty.command, write: _yes, values: ['wake']),
  ]),
  DisplayPeripheral(DisplayChannel.speaker, [
    DisplayFunction(DisplayProperty.active, read: _yes, write: _yes),
    DisplayFunction(DisplayProperty.volume, write: _yes),
  ]),
  DisplayPeripheral(DisplayChannel.microphone, [
    DisplayFunction(DisplayProperty.active, write: Evidence.permissionDenied),
    DisplayFunction(DisplayProperty.volume, write: Evidence.unsupported),
  ]),
  DisplayPeripheral(DisplayChannel.proximity, [
    DisplayFunction(DisplayProperty.detected, read: _yes),
  ]),
  DisplayPeripheral(DisplayChannel.illuminance, [
    DisplayFunction(DisplayProperty.illuminance, read: _yes),
  ]),
  DisplayPeripheral(DisplayChannel.button, [
    DisplayFunction(
      DisplayProperty.event,
      event: _yes,
      values: ['press', 'up'],
    ),
  ], identifier: 'left'),
  DisplayPeripheral(DisplayChannel.indicator, [
    DisplayFunction(DisplayProperty.valueOn, write: _yes),
    DisplayFunction(
      DisplayProperty.colorRed,
      write: _yes,
      values: ['red', 'off'],
    ),
  ], identifier: 'left'),
], complete: true);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late _Socket socket;
  late _Hardware hardware;
  late DisplayCapabilityPublisher publisher;
  late int legacy;
  late String display;
  const id = 'ff7ee487-85f1-46c5-9682-610a93dcaa52';
  setUp(() {
    socket = _Socket();
    hardware = _Hardware();
    legacy = 0;
    display = id;
    publisher = DisplayCapabilityPublisher(
      socket,
      () => display,
      hardware,
      onLegacy: (_) => legacy++,
    );
  });
  tearDown(() => publisher.dispose());

  test(
    'publishes the shared backend fixture when already paired and reconnects only once',
    () async {
      socket.connect('fixture-socket');
      publisher.start();
      publisher.start();
      await pumpEventQueue();
      final fixture = jsonDecode(
        await File(
          '../../spec/devices/fixtures/display-capability-report-v1.json',
        ).readAsString(),
      );
      expect(socket.messages.single, fixture);
      socket.connect(null);
      expect(await publisher.refresh(), isFalse);
      socket.connect('second');
      await pumpEventQueue();
      expect(socket.messages, hasLength(2));
      expect(socket.messages.last['session_id'], 'second');
      socket.requested!('DisplaysModule.DisplayCapabilities.Refresh', {
        'version': 1,
      });
      await pumpEventQueue();
      expect(socket.messages, hasLength(3));
      publisher.dispose();
      expect(socket.listeners, isEmpty);
      expect(socket.requested, isNull);
    },
  );

  test('replacement publisher continues the live socket sequence', () async {
    socket.connect('a');
    publisher.start();
    await pumpEventQueue();
    for (var i = 0; i < 3; i++) {
      expect(await publisher.refresh(), isTrue);
    }
    publisher.dispose();
    publisher = DisplayCapabilityPublisher(socket, () => display, hardware);
    publisher.start();
    await pumpEventQueue();
    expect(socket.messages.map((m) => m['sequence']), [1, 2, 3, 4, 5]);

    socket.connect('b');
    await pumpEventQueue();
    expect(socket.messages.last['session_id'], 'b');
    expect(socket.messages.last['sequence'], 1);
  });

  test(
    'reports grant, denial, partial evidence and permanent removal separately',
    () async {
      publisher.start();
      expect(socket.messages, isEmpty);
      socket.connect('a');
      await pumpEventQueue();
      for (final evidence in [
        Evidence.supported,
        Evidence.permissionDenied,
        Evidence.unavailable,
        Evidence.unsupported,
        Evidence.supported,
      ]) {
        hardware.next = () async => HardwareCapabilities([
          DisplayPeripheral(DisplayChannel.microphone, [
            DisplayFunction(DisplayProperty.active, write: evidence),
          ]),
        ], complete: false);
        expect(await publisher.refresh(), isTrue);
        final report = socket.messages.last;
        expect(report['complete'], isFalse);
        expect(report['channels'], [
          {
            'category': 'microphone',
            'properties': [
              {'category': 'active', 'write': evidence.wire},
            ],
          },
        ]);
      }
      hardware.next = () async => const HardwareCapabilities([
        DisplayPeripheral.removed(DisplayChannel.microphone),
      ], complete: true);
      expect(await publisher.refresh(), isTrue);
      expect(socket.messages.last['channels'], [
        {'category': 'microphone', 'removed': true},
      ]);
      final sequences = socket.messages
          .map((m) => m['sequence'] as int)
          .toList();
      expect(sequences, orderedEquals(sequences.toSet().toList()..sort()));
    },
  );

  test(
    'never publishes late results across refresh, reconnect or disposal',
    () async {
      final slow = Completer<HardwareCapabilities>();
      hardware.next = () => slow.future;
      publisher.start();
      socket.connect('old');
      socket.connect(null);
      socket.connect('new');
      final stale = publisher.refresh();
      hardware.next = () async => _fixture;
      expect(await publisher.refresh(), isTrue);
      slow.complete(const HardwareCapabilities.unknown());
      expect(await stale, isFalse);
      await pumpEventQueue();
      expect(socket.messages.single['session_id'], 'new');
      expect(socket.messages.single['complete'], isTrue);
      final disposed = publisher.refresh();
      publisher.dispose();
      expect(await disposed, isFalse);
      expect(socket.messages, hasLength(1));
    },
  );

  test(
    'failed or unsafe probes send only missing evidence and a rejected ack is not success',
    () async {
      publisher.start();
      hardware.next = () async => throw StateError('private diagnostics');
      socket.connect('a');
      await pumpEventQueue();
      expect(socket.messages.single['channels'], isEmpty);
      expect(socket.messages.single['complete'], isFalse);
      expect(
        jsonEncode(socket.messages),
        isNot(contains('private diagnostics')),
      );
      for (final invalid in [
        const HardwareCapabilities([
          DisplayPeripheral(DisplayChannel.microphone, [
            DisplayFunction(DisplayProperty.active, write: _yes),
          ], identifier: 'input'),
        ], complete: false),
        const HardwareCapabilities([
          DisplayPeripheral.removed(DisplayChannel.speaker),
        ], complete: false),
        const HardwareCapabilities([
          DisplayPeripheral(DisplayChannel.screen, [
            DisplayFunction(
              DisplayProperty.command,
              write: _yes,
              values: ['private diagnostics'],
            ),
          ]),
        ], complete: true),
        const HardwareCapabilities([
          DisplayPeripheral(DisplayChannel.button, [
            DisplayFunction(
              DisplayProperty.event,
              event: _yes,
              values: ['press'],
            ),
          ], identifier: '00:00:00:00:00:00'),
        ], complete: true),
        HardwareCapabilities(
          List.filled(33, _fixture.channels.first),
          complete: true,
        ),
      ]) {
        hardware.next = () async => invalid;
        await publisher.refresh();
        expect(socket.messages.last['channels'], isEmpty);
        expect(socket.messages.last['complete'], isFalse);
      }
      socket.accepted = false;
      hardware.next = () async => _fixture;
      expect(await publisher.refresh(), isFalse);
    },
  );

  test(
    'a failed reconnect read retries on the same socket until settings are fresh',
    () {
      fakeAsync((clock) {
        var fetches = 0;
        publisher = DisplayCapabilityPublisher(
          socket,
          () => display,
          hardware,
          refreshSettings: (current) async =>
              (++fetches == 1 || fetches == 4) && current(),
        );
        socket.connect('first');
        publisher.start();
        clock.flushMicrotasks();
        expect(fetches, 1);
        socket.accepted = false;
        socket.connect('second');
        clock.flushMicrotasks();
        expect(fetches, 2);
        socket.accepted = true;
        clock.elapse(const Duration(seconds: 1));
        expect(fetches, 3);
        clock.elapse(const Duration(seconds: 2));
        expect(fetches, 4);
        unawaited(publisher.refresh());
        clock.elapse(const Duration(minutes: 1));
        expect(fetches, 4);
        expect(clock.nonPeriodicTimerCount, 0);
      });
    },
  );

  test(
    'failed settings reads stay bounded and explicit refresh can recover',
    () {
      fakeAsync((clock) {
        var fetches = 0;
        publisher = DisplayCapabilityPublisher(
          socket,
          () => display,
          hardware,
          refreshSettings: (current) async => ++fetches == 5,
        );
        socket.connect('first');
        publisher.start();
        clock.flushMicrotasks();
        clock.elapse(const Duration(minutes: 1));
        expect(fetches, 4);
        expect(clock.nonPeriodicTimerCount, 0);
        unawaited(publisher.refresh());
        clock.flushMicrotasks();
        unawaited(publisher.refresh());
        clock.flushMicrotasks();
        expect(fetches, 5);
      });
    },
  );

  test('a refresh during negotiation supersedes the first probe', () async {
    var negotiations = 0;
    var probes = 0;
    hardware.next = () async {
      probes++;
      return _fixture;
    };
    publisher = DisplayCapabilityPublisher(
      socket,
      () => display,
      hardware,
      onNegotiating: () {
        if (++negotiations == 1) unawaited(publisher.refresh());
      },
    );
    socket.connect('a');
    publisher.start();
    await pumpEventQueue();

    expect(negotiations, 2);
    expect(probes, 1);
    expect(socket.messages.single['sequence'], 2);
  });

  test('a busy refresh supersedes both pending reports and probes again', () {
    fakeAsync((clock) {
      final pending = Completer<SocketCommandResponseModel?>();
      socket.reply = () => pending.future;
      socket.connect('a');
      publisher.start();
      clock.flushMicrotasks();
      socket.requested!('', {'version': 1});
      clock.flushMicrotasks();
      socket.reply = () async => SocketCommandResponseModel(
        status: false,
        message: 'Display capability refresh busy',
      );
      socket.requested!('', {'version': 1});
      clock.flushMicrotasks();
      pending.complete(null);
      clock.flushMicrotasks();
      expect(socket.messages, hasLength(3));
      expect(clock.nonPeriodicTimerCount, 1);

      socket.reply = null;
      hardware.next = () async => const HardwareCapabilities.unknown();
      clock.elapse(const Duration(seconds: 1));
      expect(socket.messages.map((m) => m['sequence']), [1, 2, 3, 4]);
      expect(socket.messages.last['complete'], isFalse);
      expect(clock.nonPeriodicTimerCount, 0);
    });
  });

  test('re-probes on the same socket after timeout and ignores a late ACK', () {
    fakeAsync((clock) {
      final lateAck = Completer<SocketCommandResponseModel?>();
      socket.reply = () => lateAck.future;
      socket.connect('a');
      publisher.start();
      clock.elapse(const Duration(seconds: 5));
      expect(socket.messages.single['complete'], isTrue);
      expect(legacy, 0);

      hardware.next = () async => const HardwareCapabilities.unknown();
      socket.reply = null;
      clock.elapse(const Duration(seconds: 1));
      expect(socket.messages, hasLength(2));
      expect(socket.messages.last['session_id'], 'a');
      expect(socket.messages.last['display_id'], id);
      expect(socket.messages.last['sequence'], 2);
      expect(socket.messages.last['complete'], isFalse);

      lateAck.complete(
        SocketCommandResponseModel(
          status: false,
          message:
              "Event 'DisplaysModule.DisplayCapabilities.Report' is not supported.",
        ),
      );
      clock.elapse(const Duration(minutes: 1));
      expect(legacy, 0);
      expect(socket.messages, hasLength(2));
    });
  });

  test(
    'recovers ambiguous failures on the same socket after the fast retries',
    () {
      fakeAsync((clock) {
        socket.reply = () async => null;
        socket.connect('a');
        publisher.start();
        clock.flushMicrotasks();
        expect(socket.messages, hasLength(1));
        socket.reply = () async => throw StateError('failed send');
        clock.elapse(const Duration(seconds: 1));
        expect(socket.messages, hasLength(2));
        socket.reply = null;
        socket.accepted = false;
        clock.elapse(const Duration(seconds: 2));
        expect(socket.messages, hasLength(3));
        clock.elapse(const Duration(seconds: 3));
        expect(socket.messages, hasLength(3));
        clock.elapse(const Duration(seconds: 60));
        expect(socket.messages.map((m) => m['sequence']), [1, 2, 3, 4]);
        expect(clock.nonPeriodicTimerCount, 1);
        clock.elapse(const Duration(seconds: 1));
        expect(socket.messages, hasLength(5));
        socket.accepted = true;
        clock.elapse(const Duration(minutes: 1));
        expect(socket.messages.last['sequence'], 6);
        expect(clock.nonPeriodicTimerCount, 0);
        expect(legacy, 0);

        // An explicit refresh has its own retry budget.
        socket.accepted = false;
        unawaited(publisher.refresh());
        clock.flushMicrotasks();
        socket.accepted = true;
        clock.elapse(const Duration(seconds: 1));
        expect(socket.messages, hasLength(8));
        expect(legacy, 0);
      });
    },
  );

  test('an old gateway accepts live edits after settings retries run out', () {
    fakeAsync((clock) {
      var fetches = 0;
      final snapshots = <bool>[];
      publisher = DisplayCapabilityPublisher(
        socket,
        () => display,
        hardware,
        refreshSettings: (current) async => ++fetches == 5 && current(),
        onLegacy: snapshots.add,
      );
      socket.reply = () async => SocketCommandResponseModel(
        status: false,
        message:
            "Event 'DisplaysModule.DisplayCapabilities.Report' is not supported.",
      );
      socket.connect('old');
      publisher.start();
      clock.elapse(const Duration(seconds: 6));
      expect(snapshots, isEmpty);
      clock.elapse(const Duration(minutes: 1));
      expect(fetches, 4);
      expect(snapshots, [false]);
      expect(clock.nonPeriodicTimerCount, 0);
      unawaited(publisher.refresh());
      clock.flushMicrotasks();
      expect(fetches, 5);
      expect(snapshots, [false, true]);
    });
  });

  test('only an explicitly unsupported report selects legacy without retry', () {
    fakeAsync((clock) {
      socket.reply = () async => SocketCommandResponseModel(
        status: false,
        message:
            "Event 'DisplaysModule.DisplayCapabilities.Report' is not supported.",
      );
      socket.connect('a');
      publisher.start();
      clock.elapse(const Duration(minutes: 1));
      expect(legacy, 1);
      expect(socket.messages, hasLength(1));
    });
  });

  test('refresh, disconnect and disposal cancel pending retries', () {
    fakeAsync((clock) {
      socket.accepted = false;
      socket.connect('a');
      publisher.start();
      clock.flushMicrotasks();
      expect(clock.nonPeriodicTimerCount, 1);
      socket.accepted = true;
      unawaited(publisher.refresh());
      clock.flushMicrotasks();
      expect(clock.nonPeriodicTimerCount, 0);

      socket.accepted = false;
      unawaited(publisher.refresh());
      clock.flushMicrotasks();
      expect(clock.nonPeriodicTimerCount, 1);
      socket.connect(null);
      expect(clock.nonPeriodicTimerCount, 0);
      socket.connect('b');
      clock.flushMicrotasks();
      expect(clock.nonPeriodicTimerCount, 1);
      publisher.dispose();
      expect(clock.nonPeriodicTimerCount, 0);
      clock.elapse(const Duration(minutes: 1));
      expect(socket.messages.map((m) => m['session_id']), ['a', 'a', 'a', 'b']);
      expect(legacy, 0);
    });
  });

  test('a retry cannot transfer to another display or socket', () {
    fakeAsync((clock) {
      socket.accepted = false;
      socket.connect('a');
      publisher.start();
      clock.flushMicrotasks();
      display = 'replacement';
      clock.elapse(const Duration(minutes: 1));
      expect(socket.messages, hasLength(1));

      unawaited(publisher.refresh());
      clock.flushMicrotasks();
      socket.sessionId = 'b';
      clock.elapse(const Duration(minutes: 1));
      expect(socket.messages, hasLength(2));
      expect(legacy, 0);
    });
  });

  test('an acknowledged probe failure is retried on the same socket', () {
    fakeAsync((clock) {
      hardware.next = () async => throw StateError('failed discovery');
      publisher.start();
      socket.connect('a');
      clock.flushMicrotasks();
      expect(socket.messages.single['channels'], isEmpty);
      hardware.next = () async => _fixture;
      clock.elapse(const Duration(milliseconds: 999));
      expect(socket.messages, hasLength(1));
      clock.elapse(const Duration(milliseconds: 1));
      expect(socket.messages.map((m) => m['sequence']), [1, 2]);
      expect(socket.messages.last['session_id'], 'a');
      expect(socket.messages.last['complete'], isTrue);
      expect(clock.nonPeriodicTimerCount, 0);
    });
  });

  test('disposal cancels slow recovery after a failed discovery', () {
    fakeAsync((clock) {
      hardware.next = () async => throw StateError('failed discovery');
      publisher.start();
      socket.connect('a');
      clock.elapse(const Duration(minutes: 1));
      expect(socket.messages.map((m) => m['sequence']), [1, 2, 3, 4]);
      expect(socket.messages.every((m) => m['complete'] == false), isTrue);
      expect(clock.nonPeriodicTimerCount, 1);
      publisher.dispose();
      expect(clock.nonPeriodicTimerCount, 0);
    });
  });

  test('a hung probe cannot stall startup or send a late descriptor', () {
    fakeAsync((clock) {
      final slow = Completer<HardwareCapabilities>();
      hardware.next = () => slow.future;
      publisher.start();
      socket.connect('a');
      clock.elapse(const Duration(seconds: 5));
      expect(socket.messages.single['channels'], isEmpty);
      hardware.next = () async => _fixture;
      clock.elapse(const Duration(seconds: 1));
      expect(socket.messages.last['complete'], isTrue);
      slow.complete(_fixture);
      clock.flushMicrotasks();
      expect(socket.messages.map((m) => m['sequence']), [1, 2]);
      expect(clock.nonPeriodicTimerCount, 0);
    });
  });

  test(
    'Android reports only verified window and music routes and never requests microphone access',
    () async {
      const channel = MethodChannel('com.fastybird.smartpanel/device_control');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      var denied = true;
      final calls = <String>[];
      messenger.setMockMethodCallHandler(channel, (call) async {
        calls.add(call.method);
        return {'window': true, 'music': true, 'microphoneDenied': denied};
      });
      addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
      final provider = PlatformHardwareProvider(platform: 'android');
      final result = await provider.probe();
      expect(
        result.channels.first.properties.first.brightness,
        BrightnessRoute.window,
      );
      expect(result.channels.first.properties.first.read, isNull);
      final logical = result.channels.first.properties.last;
      expect(logical.category, DisplayProperty.command);
      expect(logical.values, ['wake', 'sleep']);
      expect(logical.read, isNull);
      expect(result.channels[1].properties.first.write, Evidence.supported);
      expect(
        result.channels.last.properties.first.write,
        Evidence.permissionDenied,
      );
      expect(result.channels.last.properties.last.write, Evidence.unsupported);
      denied = false;
      expect(
        (await provider.probe()).channels.last.properties.first.write,
        Evidence.unknown,
      );
      expect(calls, ['describeControls', 'describeControls']);
    },
  );

  test(
    'Linux probes rediscover a backlight and keep the replacement while valid',
    () async {
      final directory = await Directory.systemTemp.createTemp();
      addTearDown(() => directory.delete(recursive: true));
      final path = '${directory.path}/panel';
      await Directory(path).create();
      await File('$path/max_brightness').writeAsString('255');
      final checks = <String>[];
      final device = DeviceControlService(
        isLinux: true,
        backlights: directory.path,
        startProcess: (program, args, {environment}) async {
          expect(program, 'test');
          expect(args.first, '-w');
          checks.add(args.last);
          return _SuccessfulCheck();
        },
      );
      expect((await device.linuxBacklight())?.path, path);
      expect(checks, ['$path/brightness']);
      checks.clear();
      await Directory(path).delete(recursive: true);
      await Directory('${directory.path}/broken').create();
      final provider = PlatformHardwareProvider(
        platform: 'linux',
        device: device,
        run: (program, args) async => ProcessResult(0, 0, '', ''),
      );
      expect(
        (await provider.probe()).channels.first.properties
            .singleWhere((slot) => slot.category == DisplayProperty.brightness)
            .brightness,
        isNull,
      );
      expect(checks, isEmpty);
      final replacement = '${directory.path}/replacement';
      await Directory(replacement).create();
      await File('$replacement/max_brightness').writeAsString('100');
      expect(
        (await provider.probe()).channels.first.properties
            .singleWhere((slot) => slot.category == DisplayProperty.brightness)
            .brightness,
        BrightnessRoute.backlight,
      );
      expect(checks, ['$replacement/brightness']);
      await Directory(path).create();
      await File('$path/max_brightness').writeAsString('255');
      await provider.probe();
      expect(await device.linuxBacklight(), (path: replacement, maximum: 100));
      await Directory(replacement).delete(recursive: true);
      await provider.probe();
      expect(checks, [
        '$replacement/brightness',
        '$replacement/brightness',
        '$replacement/brightness',
        '$path/brightness',
      ]);
    },
  );

  for (final exitCode in [137, 124, -9, 1]) {
    test(
      'Linux mixer exit $exitCode keeps backlight evidence and retries only timeouts',
      () async {
        final directory = await Directory.systemTemp.createTemp();
        addTearDown(() => directory.delete(recursive: true));
        final backlight = await Directory('${directory.path}/panel').create();
        await File('${backlight.path}/max_brightness').writeAsString('255');
        final provider = PlatformHardwareProvider(
          platform: 'linux',
          device: DeviceControlService(
            isLinux: true,
            backlights: directory.path,
            startProcess: (program, args, {environment}) async =>
                _SuccessfulCheck(),
          ),
          run: (program, args) async => ProcessResult(1, exitCode, '', ''),
        );
        final partial = await provider.probe();
        expect(
          partial.channels.first.properties.first.brightness,
          BrightnessRoute.backlight,
        );
        expect(partial.channels[1].properties.first.write, Evidence.unknown);
        fakeAsync((clock) {
          hardware.next = () async => partial;
          publisher.start();
          socket.connect('a');
          clock.elapse(const Duration(milliseconds: 999));
          expect(socket.messages.single, partial.report(id, 'a', 1));
          expect(
            socket.messages.single.keys,
            isNot(contains('retryDiscovery')),
          );
          hardware.next = () async => _fixture;
          clock.elapse(const Duration(seconds: 10));
          expect(
            socket.messages.map((m) => m['sequence']),
            exitCode == 1 ? [1] : [1, 2],
          );
          if (exitCode != 1) expect(socket.messages.last['complete'], isTrue);
          expect(clock.nonPeriodicTimerCount, 0);
        });
      },
    );
  }

  test(
    'Linux probes mixer controls independently and never publishes command output',
    () async {
      final directory = await Directory.systemTemp.createTemp();
      addTearDown(() => directory.delete(recursive: true));
      final backlight = await Directory('${directory.path}/panel').create();
      await File('${backlight.path}/max_brightness').writeAsString('255');
      var mixer = true;
      final calls = <String>[];
      final provider = PlatformHardwareProvider(
        platform: 'linux',
        device: DeviceControlService(
          isLinux: true,
          backlights: directory.path,
          startProcess: (program, args, {environment}) async {
            calls.add('$program ${args.join(' ')}');
            return _SuccessfulCheck();
          },
        ),
        run: (program, args) async {
          calls.add('$program ${args.join(' ')}');
          if (!mixer) throw const ProcessException('timeout', []);
          return ProcessResult(
            1,
            0,
            'private diagnostics\n  Capabilities: pswitch\n',
            '',
          );
        },
      );
      final first = await provider.probe();
      expect(
        first.channels.first.properties.first.brightness,
        BrightnessRoute.backlight,
      );
      expect(first.channels[1].properties.first.write, Evidence.supported);
      expect(first.channels[1].properties.last.write, Evidence.unsupported);
      expect(
        jsonEncode(first.report(id, 'a', 1)),
        isNot(contains('private diagnostics')),
      );
      mixer = false;
      final second = await provider.probe();
      expect(
        second.channels.first.properties.first.brightness,
        BrightnessRoute.backlight,
      );
      expect(second.channels[1].properties.first.write, Evidence.unknown);
      expect(calls, [
        for (var i = 0; i < 2; i++) ...[
          'test -w ${backlight.path}/brightness',
          'timeout -s KILL 2 amixer sget Master',
        ],
      ]);
    },
  );
}
