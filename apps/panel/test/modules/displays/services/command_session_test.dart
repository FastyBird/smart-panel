import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/screen_power.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/modules/displays/constants.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:fastybird_smart_panel/modules/displays/services/capability_publisher.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_executor.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_session.dart';
import 'package:fastybird_smart_panel/modules/displays/services/inactivity_overlay_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/telemetry_provider.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../../../helpers/screen_service.dart';
import '../display_fixtures.dart';

const _ready = 'DisplaysModule.DisplayCommand.Ready';
const _execute = 'DisplaysModule.DisplayCommand.Execute';
const _result = 'DisplaysModule.DisplayCommand.Result';
const _report = 'DisplaysModule.DisplayCapabilities.Report';
const _sample = 'DisplaysModule.DisplayTelemetry.Report';
const _supported = Evidence.supported;
const _capabilities = HardwareCapabilities([
  DisplayPeripheral(DisplayChannel.screen, [
    DisplayFunction(
      DisplayProperty.brightness,
      write: _supported,
      brightness: BrightnessRoute.window,
    ),
    DisplayFunction(
      DisplayProperty.command,
      write: _supported,
      values: ['wake', 'sleep'],
    ),
    DisplayFunction(DisplayProperty.valueOn, write: _supported),
  ]),
  DisplayPeripheral(DisplayChannel.speaker, [
    DisplayFunction(DisplayProperty.active, write: _supported),
    DisplayFunction(DisplayProperty.volume, write: _supported),
  ]),
  DisplayPeripheral(DisplayChannel.microphone, [
    DisplayFunction(DisplayProperty.active, write: _supported),
    DisplayFunction(DisplayProperty.volume, write: _supported),
  ]),
  DisplayPeripheral(DisplayChannel.indicator, [
    DisplayFunction(DisplayProperty.valueOn, write: _supported),
    DisplayFunction(
      DisplayProperty.colorRed,
      write: _supported,
      values: ['red', 'off'],
    ),
    DisplayFunction(DisplayProperty.brightness, read: _supported),
  ], identifier: 'left'),
  DisplayPeripheral(DisplayChannel.illuminance, [
    DisplayFunction(DisplayProperty.illuminance, read: _supported),
  ]),
], complete: false);

typedef _Payload = Map<String, dynamic>;
typedef _Handler = void Function(String, _Payload);

class _Api extends Mock implements ApiClient {}

String _id(int n) => '28466ea1-64be-4039-9972-${n.toString().padLeft(12, '0')}';

class _Socket extends SocketService {
  @override
  String? sessionId = 'socket';
  final listeners = <void Function(bool)>[];
  final handlers = <String, _Handler>{};
  final sent = <(String, _Payload)>[];
  bool accepted = true;
  bool skipReadyAck = false;
  bool skipResultAck = false;
  SocketCommandResponseModel? readyAnswer;
  Future<void> Function()? ready;
  List<_Payload> messages(String event) => [
    for (final msg in sent)
      if (msg.$1 == event) msg.$2,
  ];
  _Payload get header => messages(_ready).last;
  List<String> get statuses => [
    for (final result in messages(_result)) result['status'] as String,
  ];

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
  void registerEventHandler(String event, _Handler callback) {
    expect(handlers.containsKey(event), isFalse);
    handlers[event] = callback;
  }

  @override
  void unregisterEventHandler(String event, _Handler callback) {
    expect(handlers.remove(event), callback);
  }

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    expect(handler, 'devices-display');
    expect(data['session_id'], sessionId);
    sent.add((event, data as _Payload));
    if (event == _result && skipResultAck) return;
    if (event == _ready) {
      expect(handlers, contains(_execute));
      await ready?.call();
      if (skipReadyAck) return;
      if (readyAnswer != null) {
        onAck?.call(readyAnswer);
        return;
      }
    }
    onAck?.call(
      SocketCommandResponseModel(
        status: event != _report || accepted,
        message: 'ok',
        data: event == _report ? {'accepted_at': 50000} : null,
      ),
    );
  }

  void send(
    int n,
    String channel,
    String property,
    Object value, [
    _Payload extra = const {},
  ]) {
    handlers[_execute]!(_execute, {
      ...header,
      'command_id': _id(n),
      'order': n,
      'channel': channel,
      'property': property,
      'value': value,
      'source': 'admin',
      'timeout_ms': 5000,
      'deadline_ms': 60000,
      ...extra,
    });
  }
}

class _Hardware implements DisplayMicrophoneProvider, DisplayTelemetryProvider {
  HardwareCapabilities report = _capabilities;
  final stream = StreamController<DisplayObservation>.broadcast(sync: true);
  final writes = <DisplayHardwareWrite>[];
  List<Object> get values => [for (final write in writes) write.value];
  Future<bool> Function(DisplayHardwareWrite)? onWrite;
  Future<bool> Function()? permission;

  @override
  Future<HardwareCapabilities> probe() async => report;
  @override
  Stream<DisplayObservation> observe() => stream.stream;
  @override
  Future<bool> allowsMicrophone(DisplayHardwareWrite write) async =>
      await permission?.call() ?? false;
  @override
  Future<bool> execute(DisplayHardwareWrite write) async {
    expect(write.mayApply(), isTrue);
    writes.add(write);
    return await onWrite?.call(write) ?? true;
  }
}

_Payload _display({bool microphone = true, int brightness = 55}) =>
    displayJson({
      'audio_output_supported': true,
      'speaker': true,
      'audio_input_supported': true,
      'microphone': microphone,
      'brightness': brightness,
    });

void main() {
  late _Hardware hardware;
  late _Socket socket;
  late DeviceControlService device;
  late DisplayRepository display;
  late DisplayCapabilityPublisher publisher;
  InactivityOverlayProvider? inactivity;
  late Duration elapsed;
  late int legacy;

  setUp(() {
    inactivity = null;
    elapsed = Duration.zero;
    legacy = 0;
    socket = _Socket();
    hardware = _Hardware();
    device = DeviceControlService(isLinux: false);
    display = DisplayRepository(apiClient: _Api(), dio: Dio())
      ..setDisplay(DisplayModel.fromJson(_display()));
    final executor = DisplayCommandExecutor(
      display: display,
      device: device,
      inactivity: () => inactivity,
      provider: hardware,
    );
    publisher = DisplayCapabilityPublisher(
      socket,
      () => display.display?.id,
      hardware,
      commands: DisplayCommandSession(socket, executor, elapsed: () => elapsed),
      now: () => DateTime.fromMillisecondsSinceEpoch(10000),
      onLegacy: (_) => legacy++,
    );
  });

  tearDown(() {
    inactivity?.dispose();
    publisher.dispose();
    unawaited(hardware.stream.close());
  });

  Future<void> start() async {
    publisher.start();
    await pumpEventQueue();
  }

  Future<void> enableLocally() async {
    final success = InterceptorsWrapper(
      onRequest: (options, handler) {
        handler.resolve(Response(requestOptions: options, statusCode: 200));
      },
    );
    display.dio.interceptors.add(success);
    expect(await display.setMicrophoneState(true), isTrue);
    display.dio.interceptors.remove(success);
    expect(display.hasMicrophoneEnabled, isTrue);
  }

  for (final failure in ['throw', 'timeout', 'missing ACK']) {
    test('two ambiguous Ready sends recover on the live socket ($failure)', () {
      fakeAsync((clock) {
        final delayed = Completer<void>();
        socket.skipReadyAck = failure == 'missing ACK';
        socket.ready = () async {
          if (failure == 'throw') throw StateError('offline');
          if (failure == 'timeout') await delayed.future;
        };
        publisher.start();
        clock.flushMicrotasks();
        if (failure == 'timeout') clock.elapse(const Duration(seconds: 10));
        expect(socket.messages(_ready), hasLength(2));
        socket.ready = null;
        socket.skipReadyAck = false;
        clock.elapse(const Duration(seconds: 1));
        expect(socket.header['capability_sequence'], 2);
        delayed.complete();
        socket.send(1, 'screen', 'brightness', 64);
        clock.flushMicrotasks();
        expect(hardware.values, [64]);
        expect(legacy, 0);
        publisher.dispose();
        expect(clock.pendingTimers, isEmpty);
      });
    });
  }

  test(
    'a mixer timeout keeps verified screen controls usable until recovery',
    () {
      fakeAsync((clock) {
        hardware.report = HardwareCapabilities(
          [_capabilities.channels.first],
          complete: false,
          retryDiscovery: true,
        );
        publisher.start();
        clock.flushMicrotasks();
        expect(socket.header['capability_sequence'], 1);
        socket.send(1, 'screen', 'brightness', 65);
        clock.flushMicrotasks();
        expect(hardware.values, [65]);
        hardware.report = _capabilities;
        clock.elapse(const Duration(seconds: 1));
        expect(socket.header['capability_sequence'], 2);
        socket.send(2, 'speaker', 'volume', 30);
        clock.flushMicrotasks();
        expect(hardware.values, [65, 30]);
        clock.elapse(const Duration(minutes: 2));
        expect(socket.messages(_report), hasLength(2));
        publisher.dispose();
      });
    },
  );

  test('two refused Ready attempts trigger a delayed fresh negotiation', () {
    fakeAsync((clock) {
      socket.readyAnswer = SocketCommandResponseModel(
        status: false,
        message: 'sync unavailable',
      );
      publisher.start();
      clock.flushMicrotasks();
      expect(socket.messages(_ready), hasLength(2));
      expect(socket.handlers, isNot(contains(_execute)));
      socket.readyAnswer = null;
      clock.elapse(const Duration(milliseconds: 999));
      expect(socket.messages(_report), hasLength(1));
      clock.elapse(const Duration(milliseconds: 1));
      expect(socket.messages(_report), hasLength(2));
      expect(socket.header['capability_sequence'], 2);
      socket.send(1, 'screen', 'brightness', 65);
      clock.flushMicrotasks();
      expect(hardware.values, [65]);
      expect(legacy, 0);
      publisher.dispose();
    });
  });

  for (final disconnect in [true, false]) {
    test(
      'Ready recovery is bounded and session scoped (disconnect $disconnect)',
      () {
        fakeAsync((clock) {
          socket.readyAnswer = SocketCommandResponseModel(
            status: false,
            message: 'sync unavailable',
          );
          publisher.start();
          clock.flushMicrotasks();
          if (disconnect) socket.connect(null);
          clock.elapse(const Duration(minutes: 1));
          expect(socket.messages(_report), hasLength(disconnect ? 1 : 4));
          expect(socket.messages(_ready), hasLength(disconnect ? 2 : 8));
          expect(legacy, 0);
          expect(socket.handlers, isNot(contains(_execute)));
          socket.readyAnswer = null;
          clock.elapse(const Duration(seconds: 7));
          expect(socket.messages(_ready), hasLength(disconnect ? 2 : 9));
          if (!disconnect) expect(socket.header['capability_sequence'], 5);
          publisher.dispose();
          expect(clock.pendingTimers, isEmpty);
        });
      },
    );
  }

  test(
    'only an explicitly unsupported Ready enables the legacy path',
    () async {
      socket.readyAnswer = SocketCommandResponseModel(
        status: false,
        message: 'denied',
      );
      await start();
      expect(legacy, 0);
      expect(socket.handlers, isNot(contains(_execute)));
      socket.readyAnswer = SocketCommandResponseModel(
        status: false,
        message: "Event '$_ready' is not supported.",
      );
      socket.connect('legacy');
      await pumpEventQueue();
      expect(legacy, 1);
      expect(socket.handlers, isNot(contains(_execute)));
      expect(hardware.stream.hasListener, isTrue);
    },
  );

  test(
    'handles initial Execute before ACK, keeps readback independent, deduplicates results',
    () async {
      final ack = Completer<void>();
      socket.ready = () {
        socket.send(1, 'screen', 'brightness', 28);
        socket.send(1, 'screen', 'brightness', 28);
        return ack.future;
      };
      await start();
      expect(socket.header, {
        'version': 1,
        'display_id': 'display',
        'session_id': 'socket',
        'capability_sequence': 1,
      });
      expect(hardware.values, [28]);
      expect(hardware.writes.single.brightness, BrightnessRoute.window);
      expect(display.brightness, 55);
      expect(socket.messages(_result), [
        {...socket.header, 'command_id': _id(1), 'status': 'applied'},
      ]);
      expect(socket.messages(_sample), isEmpty);
      hardware.stream.add(
        DisplayObservation(
          channel: DisplayChannel.illuminance,
          property: DisplayProperty.illuminance,
          observedAt: DateTime.fromMillisecondsSinceEpoch(10000),
          value: 3,
          unit: 'lx',
        ),
      );
      await pumpEventQueue();
      expect(socket.messages(_sample).single['observed_at'], 50000);
      ack.complete();
    },
  );

  test(
    'uses the first monotonic Ready origin across a lost ACK, rejects delivery at expiry',
    () {
      fakeAsync((clock) {
        final ack = Completer<void>();
        socket.ready = () => ack.future;
        publisher.start();
        clock.flushMicrotasks();
        elapsed = const Duration(seconds: 5);
        clock.elapse(elapsed);
        expect(socket.messages(_ready), [socket.header, socket.header]);
        socket.send(1, 'screen', 'brightness', 10, {'deadline_ms': 5000});
        socket.send(2, 'screen', 'brightness', 20, {'deadline_ms': 5001});
        clock.flushMicrotasks();
        expect(socket.statuses, ['timed_out', 'applied']);
        expect(hardware.values, [20]);
        ack.complete();
        clock.flushMicrotasks();
        publisher.dispose();
      });
    },
  );

  for (final absolute in [false, true]) {
    test(
      'rechecks ${absolute ? "Ready deadline" : "receipt timeout"} behind the device queue',
      () async {
        final hold = Completer<bool>();
        await start();
        elapsed = const Duration(milliseconds: 100);
        unawaited(device.runGuarded('speaker', () => true, () => hold.future));
        socket.send(1, 'speaker', 'active', true, {
          'timeout_ms': absolute ? 5000 : 100,
          'deadline_ms': absolute ? 200 : 10000,
        });
        elapsed = const Duration(milliseconds: 200);
        hold.complete(true);
        await pumpEventQueue();
        expect(hardware.writes, isEmpty);
        expect(socket.statuses, ['timed_out']);
      },
    );
  }

  test('times out a hung adapter once and releases its queue', () {
    fakeAsync((clock) {
      final hold = Completer<bool>();
      hardware.onWrite = (_) => hold.future;
      publisher.start();
      clock.flushMicrotasks();
      socket.send(1, 'speaker', 'active', true, {'timeout_ms': 50});
      clock.elapse(const Duration(milliseconds: 50));
      expect(socket.statuses, ['timed_out']);
      expect(hardware.writes.single.mayApply(), isFalse);
      clock.elapse(const Duration(seconds: 5));
      hardware.onWrite = null;
      socket.send(2, 'speaker', 'active', false);
      hold.complete(true);
      clock.flushMicrotasks();
      expect(socket.statuses, ['timed_out', 'applied']);
      publisher.dispose();
    });
  });

  test(
    'rejects malformed, unauthorized, read-only and unnegotiated operations',
    () async {
      await enableLocally();
      hardware.permission = () async => true;
      await start();
      socket.send(1, 'speaker', 'active', 1);
      socket.send(2, 'speaker', 'volume', 101);
      socket.send(3, 'screen', 'brightness', 1.5);
      socket.send(4, 'screen', 'command', 'reset');
      socket.send(5, 'indicator:right', 'on', true);
      socket.send(6, 'indicator:left', 'color_red', 'blue');
      socket.send(7, 'indicator:left', 'brightness', 12);
      socket.send(8, 'microphone', 'active', true, {'source': 'automation'});
      socket.send(9, 'screen', 'brightness', 10, {'extra': 1});
      socket.send(10, 'screen', 'brightness', 10, {'timeout_ms': 5001});
      socket.send(11, 'speaker', 'volume', 30, {'deadline_ms': null});
      socket.send(12, 'indicator:left', 'color_red', 'red');
      await pumpEventQueue();
      expect(hardware.values, ['red']);
      expect(hardware.writes.single.identifier, 'left');
      expect(socket.statuses, [...List.filled(11, 'rejected'), 'applied']);
    },
  );

  test(
    'newer sliders supersede queued writes, failures leave the next operation usable',
    () async {
      final hold = Completer<bool>();
      await start();
      hardware.onWrite = (_) => hold.future;
      socket.send(1, 'screen', 'brightness', 10);
      socket.send(2, 'screen', 'brightness', 20);
      socket.send(4, 'screen', 'brightness', 40);
      socket.send(3, 'screen', 'brightness', 30);
      hardware.onWrite = null;
      hold.complete(true);
      await pumpEventQueue();
      expect(hardware.values, [10, 40]);
      expect(socket.statuses, [
        'superseded',
        'superseded',
        'superseded',
        'applied',
      ]);
      hardware.onWrite = (_) async => throw StateError('private diagnostics');
      socket.send(5, 'screen', 'brightness', 50);
      await pumpEventQueue();
      hardware.onWrite = null;
      socket.send(6, 'screen', 'brightness', 60);
      await pumpEventQueue();
      expect(socket.statuses.skip(4), ['rejected', 'applied']);
      expect(socket.sent.toString(), isNot(contains('private diagnostics')));
    },
  );

  test(
    'a level never unmutes, even before a mute echo or during a local choice',
    () async {
      await start();
      socket.send(1, 'speaker', 'active', false);
      socket.send(2, 'speaker', 'volume', 90);
      socket.send(3, 'speaker', 'active', true);
      socket.send(4, 'speaker', 'volume', 70);
      await pumpEventQueue();
      expect(hardware.values, [false, true, 70]);
      display.choices.choose(SettingChoices.speaker, false);
      socket.send(5, 'speaker', 'active', true);
      socket.send(6, 'speaker', 'volume', 90);
      await pumpEventQueue();
      expect(hardware.values, [false, true, 70]);
      expect(socket.statuses.skip(4), ['rejected', 'rejected']);
    },
  );

  test(
    'a fresh app refuses remote microphone enable before local consent',
    () async {
      expect(display.hasMicrophoneEnabled, isFalse);
      hardware.permission = () async => true;
      await start();
      socket.send(1, 'microphone', 'active', true, {'source': 'reconcile'});
      socket.send(2, 'microphone', 'volume', 30);
      await pumpEventQueue();
      expect(hardware.writes, isEmpty);
      expect(socket.statuses, ['rejected', 'rejected']);
    },
  );

  test('reconnecting the socket preserves a confirmed local enable', () async {
    hardware.permission = () async => true;
    await start();
    await enableLocally();
    socket.connect(null);
    display.insertDisplay(_display(brightness: 70));
    socket.connect('reconnected');
    await pumpEventQueue();
    socket.send(1, 'microphone', 'active', true, {'source': 'reconcile'});
    await pumpEventQueue();
    expect(hardware.values, [true]);
    expect(socket.statuses, ['applied']);
  });

  test(
    'a saturated command queue reserves a slot for microphone mute',
    () async {
      final blocked = Completer<bool>();
      hardware.onWrite = (write) async =>
          write.channel == DisplayChannel.microphone || await blocked.future;
      await start();
      for (var n = 1; n <= 64; n++) {
        socket.send(n, 'indicator:left', 'on', true);
      }
      socket.send(65, 'microphone', 'active', false);
      await pumpEventQueue();
      expect(hardware.values, [true, false]);
      expect(
        socket.messages(_result),
        contains(
          allOf(
            containsPair('command_id', _id(65)),
            containsPair('status', 'applied'),
          ),
        ),
      );
      blocked.complete(true);
      await pumpEventQueue();
      expect(socket.messages(_result), hasLength(65));
    },
  );

  test(
    'local mute follows a slow adapter enable even with an input ID',
    () async {
      await enableLocally();
      hardware.permission = () async => true;
      final enabled = Completer<bool>();
      hardware.onWrite = (write) async =>
          write.value == false || await enabled.future;
      final executor = DisplayCommandExecutor(
        display: display,
        device: device,
        inactivity: () => null,
        provider: hardware,
      );
      final enabling = executor.apply(
        channel: DisplayChannel.microphone,
        identifier: 'input',
        grant: const DisplayFunction(DisplayProperty.active, write: _supported),
        value: true,
        current: () => true,
      );
      await pumpEventQueue();
      final muting = executor.muteLocally(() => true, explicit: true);
      await pumpEventQueue();
      expect(hardware.values, [true]);
      enabled.complete(true);
      expect(await enabling, isTrue);
      expect(await muting, isTrue);
      expect(hardware.values, [true, false]);
    },
  );

  test('revoked input permission cannot prevent a negotiated mute', () async {
    await enableLocally();
    await start();
    var permissions = 0;
    hardware.permission = () async {
      permissions++;
      return false;
    };
    socket.send(1, 'microphone', 'active', false);
    await pumpEventQueue();
    expect(permissions, 0);
    expect(hardware.values, [false]);
    expect(socket.statuses, ['applied']);
    socket.send(2, 'microphone', 'active', true);
    await pumpEventQueue();
    expect(permissions, 1);
    expect(hardware.values, [false]);
    expect(socket.statuses, ['applied', 'rejected']);
  });

  test(
    'denial, local privacy and expiry are checked again after permission checks',
    () async {
      await enableLocally();
      await start();
      socket.send(1, 'microphone', 'active', true);
      await pumpEventQueue();
      final permission = Completer<bool>();
      hardware.permission = () => permission.future;
      socket.send(2, 'microphone', 'volume', 30);
      display.choices.choose(SettingChoices.microphone, false);
      permission.complete(true);
      await pumpEventQueue();
      display.choices.remove(SettingChoices.microphone);
      socket.send(3, 'microphone', 'active', true, {'timeout_ms': 10});
      elapsed = const Duration(milliseconds: 10);
      await pumpEventQueue();
      expect(hardware.values, isEmpty);
      expect(socket.statuses, ['rejected', 'rejected', 'timed_out']);
      socket.send(4, 'microphone', 'active', false);
      await pumpEventQueue();
      socket.send(5, 'microphone', 'volume', 60);
      await pumpEventQueue();
      expect(hardware.values, [false]);
      expect(socket.statuses.last, 'rejected');
    },
  );

  test(
    'coalesces a slider burst longer than the pending limit to its newest value',
    () async {
      await start();
      final hold = Completer<bool>();
      hardware.onWrite = (_) => hold.future;
      for (var n = 1; n <= 100; n++) {
        socket.send(n, 'screen', 'brightness', n);
      }
      expect(socket.statuses, List.filled(99, 'superseded'));
      hardware.onWrite = null;
      hold.complete(true);
      await pumpEventQueue();
      expect(hardware.values, [1, 100]);
      expect(socket.statuses.last, 'applied');
    },
  );

  test(
    'a failed local mute save still vetoes input and gain after reconnect',
    () async {
      await enableLocally();
      display.dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            handler.resolve(Response(requestOptions: options, statusCode: 403));
          },
        ),
      );
      hardware.permission = () async => true;
      await start();
      final local = display.choices.choose(SettingChoices.microphone, false);
      final save = display.setMicrophoneState(false);
      expect(display.hasMicrophoneEnabled, isFalse);
      expect(await save, isFalse);
      expect(display.choices.isLast(SettingChoices.microphone, local), isTrue);
      display.choices.remove(SettingChoices.microphone);
      socket.connect(null);
      display.insertDisplay(_display(brightness: 70));
      socket.connect('reconnected');
      await pumpEventQueue();
      socket.send(1, 'microphone', 'active', true, {'source': 'reconcile'});
      socket.send(2, 'microphone', 'volume', 40);
      await pumpEventQueue();
      expect(socket.statuses, ['rejected', 'rejected']);
      expect(hardware.writes, isEmpty);
      expect(display.hasMicrophoneEnabled, isFalse);
      expect(display.display!.microphone, isTrue);
    },
  );

  test(
    'local microphone enable waits for the save and rechecks permission before execution',
    () async {
      final answer = Completer<void>();
      display.dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) async {
            if (options.data['data']['microphone'] == true) await answer.future;
            handler.resolve(Response(requestOptions: options, statusCode: 200));
          },
        ),
      );
      hardware.permission = () async => true;
      await start();
      expect(await display.setMicrophoneState(false), isTrue);
      final enabling = display.setMicrophoneState(true);
      socket.send(1, 'microphone', 'active', true, {'source': 'panel'});
      await pumpEventQueue();
      expect(hardware.writes, isEmpty);
      answer.complete();
      expect(await enabling, isTrue);
      await pumpEventQueue();
      expect(hardware.values, [true]);
      expect(socket.statuses, ['applied']);
      hardware.permission = () async => false;
      socket.send(2, 'microphone', 'volume', 30);
      await pumpEventQueue();
      expect(hardware.values, [true]);
      expect(socket.statuses.last, 'rejected');
    },
  );

  test('a revoked probe withdraws a grant even from queued writes', () async {
    await enableLocally();
    await start();
    final permission = Completer<bool>();
    hardware.permission = () => permission.future;
    socket.send(1, 'microphone', 'active', true);
    hardware.report = const HardwareCapabilities([
      DisplayPeripheral(DisplayChannel.microphone, [
        DisplayFunction(
          DisplayProperty.active,
          write: Evidence.permissionDenied,
        ),
        DisplayFunction(DisplayProperty.volume, write: Evidence.unsupported),
      ]),
    ], complete: false);
    await publisher.refresh();
    permission.complete(true);
    socket.send(2, 'microphone', 'active', true);
    socket.send(3, 'microphone', 'volume', 50);
    await pumpEventQueue();
    expect(socket.statuses, ['rejected', 'rejected']);
    expect(hardware.writes, isEmpty);
  });

  test(
    'disconnect and refresh discard stale actions/results, preserve order only on the same socket',
    () async {
      await start();
      final old = socket.header;
      final hold = Completer<bool>();
      hardware.onWrite = (_) => hold.future;
      socket.send(10, 'screen', 'brightness', 10);
      socket.send(11, 'screen', 'brightness', 11);
      expect(socket.statuses, ['superseded']);
      socket.sent.removeWhere((message) => message.$1 == _result);
      await publisher.refresh();
      socket.send(12, 'screen', 'brightness', 12, old);
      socket.send(13, 'screen', 'brightness', 13, {'display_id': 'other'});
      socket.send(14, 'screen', 'brightness', 14, {'session_id': 'other'});
      socket.send(5, 'screen', 'brightness', 5);
      expect(socket.statuses, ['superseded']);
      socket.connect(null);
      expect(socket.handlers.containsKey(_execute), isFalse);
      expect(hardware.writes.single.mayApply(), isFalse);
      hardware.onWrite = null;
      elapsed = const Duration(minutes: 2);
      socket.connect('other');
      await pumpEventQueue();
      socket.send(1, 'screen', 'brightness', 80, {'deadline_ms': 5000});
      hold.complete(true);
      await pumpEventQueue();
      expect(hardware.values, [10, 80]);
      expect(socket.statuses, ['superseded', 'applied']);
      publisher.dispose();
      expect(socket.listeners, isEmpty);
      expect(socket.handlers, isEmpty);
    },
  );

  OverlayManager powerControls(List<String> calls, {bool Function()? wake}) {
    final overlays = OverlayManager();
    inactivity =
        InactivityOverlayProvider(
            overlayManager: overlays,
            screenPowerService: ScreenPowerService(
              platformOff: () async {
                calls.add('off');
                return true;
              },
              platformOn: () async {
                calls.add('on');
                return wake?.call() ?? true;
              },
            ),
          )
          ..init()
          ..updateConfig(
            screenLockDuration: 30,
            hasScreenSaver: false,
            screenPowerOff: true,
          );
    return overlays;
  }

  test(
    'wake renews the grant when the rejected brightness Result was lost',
    () {
      fakeAsync((clock) {
        final overlays = powerControls([]);
        publisher.start();
        clock.flushMicrotasks();
        socket.send(1, 'screen', 'command', 'sleep');
        clock.flushMicrotasks();
        socket.skipResultAck = true;
        socket.send(2, 'screen', 'brightness', 65);
        clock.flushMicrotasks();
        socket.skipResultAck = false;
        overlays.hide(InactivityOverlayIds.inactivity);
        clock.flushMicrotasks();
        expect(socket.messages(_ready), hasLength(1));
        socket.ready = () async {
          // The gateway still has a cached sync for the original revision.
          if (socket.header['capability_sequence'] == 2) {
            socket.send(3, 'screen', 'brightness', 81, {'source': 'reconcile'});
          }
        };
        clock.elapse(const Duration(seconds: 1));
        expect(socket.header['capability_sequence'], 2);
        expect(hardware.values, [81]);
        expect(socket.statuses, ['applied', 'rejected', 'applied']);
        inactivity!.dispose();
        publisher.dispose();
        expect(clock.pendingTimers, isEmpty);
      });
    },
  );

  for (final touch in [true, false]) {
    test(
      'a failed touch wake can retry and restore brightness (touch $touch)',
      () async {
        final calls = <String>[];
        var succeeds = false;
        final overlays = powerControls(calls, wake: () => succeeds);
        await start();
        socket.send(1, 'screen', 'command', 'sleep');
        await pumpEventQueue();
        socket.send(2, 'screen', 'brightness', 65);
        await pumpEventQueue();
        overlays.hide(InactivityOverlayIds.inactivity);
        await pumpEventQueue();
        expect(inactivity!.blocksBrightness, isTrue);
        expect(socket.messages(_ready), hasLength(1));
        socket.send(3, 'screen', 'command', 'wake');
        await pumpEventQueue();
        expect(socket.statuses.last, 'rejected');
        succeeds = true;
        if (touch) {
          inactivity!.resetTimer();
        } else {
          socket.send(4, 'screen', 'command', 'wake');
        }
        await pumpEventQueue();
        expect(calls, ['off', 'on', 'on', 'on']);
        expect(inactivity!.blocksBrightness, isFalse);
        expect(socket.messages(_ready), hasLength(2));
      },
    );

    test('wake requests the latest brightness once (touch $touch)', () async {
      final calls = <String>[];
      final overlays = powerControls(calls);
      await start();
      final initial = socket.header;
      socket.send(1, 'screen', 'command', 'sleep');
      await pumpEventQueue();
      socket.send(2, 'screen', 'brightness', 65);
      await pumpEventQueue();
      socket.send(3, 'screen', 'brightness', 80);
      await pumpEventQueue();
      expect(hardware.writes, isEmpty);
      expect(socket.messages(_ready), [initial]);
      // The gateway owns the saved preference. Never replay a rejected value.
      display.insertDisplay(_display(brightness: 85));
      socket.ready = () async {
        expect(calls, ['off', 'on']);
        socket.send(5, 'screen', 'brightness', display.brightness, {
          'source': 'reconcile',
        });
      };
      if (touch) {
        overlays.hide(InactivityOverlayIds.inactivity);
      } else {
        socket.send(4, 'screen', 'command', 'wake');
      }
      await pumpEventQueue();
      expect(socket.messages(_ready), [initial, initial]);
      expect(hardware.values, [85]);
      expect(socket.statuses.where((s) => s == 'rejected'), hasLength(2));
      expect(socket.messages(_report), hasLength(1));
    });
  }

  test(
    'a failed wake and a disconnected touch cannot replay a brightness edit',
    () async {
      final calls = <String>[];
      var wakeSucceeds = false;
      final overlays = powerControls(calls, wake: () => wakeSucceeds);
      await start();
      socket.send(1, 'screen', 'command', 'sleep');
      await pumpEventQueue();
      socket.send(2, 'screen', 'brightness', 80);
      await pumpEventQueue();
      socket.send(3, 'screen', 'command', 'wake');
      await pumpEventQueue();
      expect(socket.messages(_ready), hasLength(1));
      expect(inactivity!.powerOffRequested, isTrue);
      socket.connect(null);
      wakeSucceeds = true;
      overlays.hide(InactivityOverlayIds.inactivity);
      await pumpEventQueue();
      expect(calls, ['off', 'on', 'on']);
      expect(socket.messages(_ready), hasLength(1));
      expect(hardware.writes, isEmpty);
    },
  );

  for (final touch in [true, false]) {
    test(
      'late brightness respects the latest physical power request (touch $touch)',
      () {
        fakeAsync((clock) {
          final calls = <String>[];
          final overlays = powerControls(calls);
          final writing = Completer<bool>();
          hardware.onWrite = (_) => writing.future;
          publisher.start();
          clock.flushMicrotasks();
          socket.send(1, 'screen', 'brightness', 80);
          clock.flushMicrotasks();
          expect(hardware.values, [80]);
          socket.send(2, 'screen', 'command', 'sleep');
          clock.flushMicrotasks();
          expect(socket.statuses, ['applied']);
          expect(calls, ['off']);
          if (touch) overlays.hide(InactivityOverlayIds.inactivity);
          clock.elapse(const Duration(seconds: 6));
          expect(socket.statuses, ['applied', 'timed_out']);
          writing.complete(true);
          clock.flushMicrotasks();
          expect(calls, ['off', touch ? 'on' : 'off']);
          expect(inactivity!.powerOffRequested, !touch);
          expect(socket.statuses, ['applied', 'timed_out']);
          publisher.dispose();
          inactivity!.dispose();
          clock.flushMicrotasks();
        });
      },
    );
  }

  test(
    'a refused report starts neither command handler nor telemetry',
    () async {
      socket.accepted = false;
      await start();
      expect(socket.handlers, isNot(contains(_execute)));
      expect(socket.messages(_ready), isEmpty);
      expect(hardware.stream.hasListener, isFalse);
    },
  );

  test(
    'an expired queued wake leaves a working touch wake and cannot change brightness',
    () async {
      final off = Completer<bool>();
      final calls = <String>[];
      final overlays = OverlayManager();
      inactivity =
          InactivityOverlayProvider(
              overlayManager: overlays,
              screenPowerService: ScreenPowerService(
                platformOff: () {
                  calls.add('off');
                  return off.future;
                },
                platformOn: () async {
                  calls.add('on');
                  return true;
                },
              ),
            )
            ..init()
            ..updateConfig(
              screenLockDuration: 30,
              hasScreenSaver: false,
              screenPowerOff: true,
            );
      await start();
      socket.send(1, 'screen', 'command', 'sleep');
      await pumpEventQueue();
      socket.send(2, 'screen', 'command', 'wake', {'timeout_ms': 100});
      elapsed = const Duration(milliseconds: 100);
      off.complete(true);
      await pumpEventQueue();
      expect(socket.statuses, ['superseded', 'timed_out']);
      expect(calls, ['off']);
      expect(overlays.isActive(InactivityOverlayIds.inactivity), isTrue);
      socket.send(3, 'screen', 'brightness', 80);
      await pumpEventQueue();
      expect(socket.statuses.last, 'rejected');
      expect(hardware.writes, isEmpty);
      overlays.hide(InactivityOverlayIds.inactivity);
      await pumpEventQueue();
      expect(calls, ['off', 'on']);
    },
  );

  test('a late off cannot undo a touch or ring, and signage cannot sleep', () {
    fakeAsync((clock) {
      final off = Completer<bool>();
      final calls = <String>[];
      var signage = false;
      final overlays = OverlayManager()
        ..register(
          AppOverlayEntry(
            id: 'ring',
            displayType: OverlayDisplayType.fullScreen,
            priority: 100,
          ),
        );
      inactivity =
          InactivityOverlayProvider(
              overlayManager: overlays,
              keepAwake: () => signage,
              screenPowerService: ScreenPowerService(
                platformOff: () {
                  calls.add('off');
                  return off.future;
                },
                platformOn: () async {
                  calls.add('on');
                  return true;
                },
              ),
            )
            ..init()
            ..updateConfig(
              screenLockDuration: 30,
              hasScreenSaver: false,
              screenPowerOff: true,
            );
      publisher.start();
      clock.flushMicrotasks();
      socket.send(2, 'screen', 'on', false);
      clock.flushMicrotasks();
      socket.send(1, 'screen', 'command', 'wake');
      expect(socket.statuses, ['superseded']);
      overlays
        ..show('ring')
        ..hide(InactivityOverlayIds.inactivity);
      clock.elapse(const Duration(seconds: 5));
      expect(calls, ['off', 'on']);
      off.complete(true);
      clock.flushMicrotasks();
      expect(calls, ['off', 'on', 'on']);
      socket.send(3, 'screen', 'command', 'sleep');
      clock.flushMicrotasks();
      overlays.hide('ring');
      signage = true;
      socket.send(4, 'screen', 'command', 'sleep');
      clock.flushMicrotasks();
      expect(calls, ['off', 'on', 'on']);
      expect(socket.statuses.skip(2), ['rejected', 'rejected']);
      expect(display.brightness, 55);
      publisher.dispose();
      inactivity!.dispose();
    });
  });

  test(
    'cold start, reset and offline mute reach hardware independently of PATCH',
    () async {
      registerTestScreenService();
      locator.registerSingleton<DeviceControlService>(device);
      final dio = Dio();
      final answer = Completer<void>();
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) async {
            if (options.method == 'GET') {
              handler.resolve(
                Response(
                  requestOptions: options,
                  statusCode: 200,
                  data: displaySettingsResponse(_display()),
                ),
              );
              return;
            }
            final enable = options.data['data']['microphone'] == true;
            if (!enable) await answer.future;
            handler.resolve(
              Response(requestOptions: options, statusCode: enable ? 200 : 403),
            );
          },
        ),
      );
      final module = DisplaysModuleService(
        apiClient: ApiClient(dio),
        dio: dio,
        socketService: socket,
        hardwareProvider: hardware,
      );
      addTearDown(() {
        module.dispose();
        locator.unregister<DeviceControlService>();
      });
      await pumpEventQueue();
      expect(hardware.values, [false]);
      expect(hardware.writes.single.channel, DisplayChannel.microphone);
      module.initializeFromRegistration(DisplayModel.fromJson(_display()));
      await pumpEventQueue();
      final repository = module.displayRepository;
      expect(repository.hasMicrophoneEnabled, isFalse);
      expect(await repository.setMicrophoneState(true), isTrue);
      hardware.permission = () async => true;
      socket.send(1, 'microphone', 'active', true);
      await pumpEventQueue();
      expect(hardware.values, [false, true]);
      socket.connect(null);
      socket.connect('another');
      await pumpEventQueue();
      expect(repository.hasMicrophoneEnabled, isTrue);
      expect(hardware.values, [false, true]);
      socket.connect(null);
      hardware.permission = () async => false;
      final saving = repository.setMicrophoneState(false);
      expect(repository.hasMicrophoneEnabled, isFalse);
      await pumpEventQueue();
      expect(hardware.values, [false, true, false]);
      expect(hardware.writes.last.channel, DisplayChannel.microphone);
      expect(hardware.writes.last.property, DisplayProperty.active);
      answer.complete();
      expect(await saving, isFalse);
      expect(repository.hasMicrophoneEnabled, isFalse);
      expect(hardware.values, [false, true, false]);
      expect(await repository.setMicrophoneState(true), isTrue);
      repository.setDisplay(null);
      await pumpEventQueue();
      expect(hardware.values, [false, true, false, false]);
      expect(repository.hasMicrophoneEnabled, isFalse);
    },
  );

  test(
    'registration and Display.Updated are settings only, including after reconnect',
    () async {
      registerTestScreenService();
      final controls = _Controls();
      locator.registerSingleton<DeviceControlService>(controls);
      final dio = Dio();
      final response = Completer<_Payload>();
      var fetches = 0;
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) async {
            expect(options.method, 'GET');
            expect(options.path, '/modules/displays/displays/me');
            if (++fetches == 2) {
              handler.reject(DioException(requestOptions: options));
              return;
            }
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: displaySettingsResponse(
                  fetches == 1
                      ? _display(brightness: 60)
                      : await response.future,
                ),
              ),
            );
          },
        ),
      );
      final module = DisplaysModuleService(
        apiClient: ApiClient(dio),
        dio: dio,
        socketService: socket,
        hardwareProvider: hardware,
      );
      addTearDown(() {
        module.dispose();
        locator.unregister<DeviceControlService>();
      });
      socket.connect(null);
      module.initializeFromRegistration(DisplayModel.fromJson(_display()));
      expect(module.displayRepository.choices.usesHardwareCommands, isTrue);
      socket.connect('a');
      await pumpEventQueue();
      expect(fetches, 1);
      expect(module.displayRepository.brightness, 60);
      expect(hardware.values, [false]);
      socket.send(1, 'screen', 'brightness', 55, {'source': 'reconcile'});
      const event = DisplaysModuleConstants.displayUpdatedEvent;
      socket.handlers[event]!(event, _display(brightness: 65));
      socket.send(2, 'screen', 'brightness', 65, {'source': 'panel'});
      await pumpEventQueue();
      expect(module.displayRepository.brightness, 65);
      socket.connect(null);
      socket.connect('b');
      await pumpEventQueue();
      expect(fetches, 2);
      final refreshed = module.refreshCapabilities();
      await pumpEventQueue();
      expect(fetches, 3);
      expect(socket.messages(_ready), hasLength(1));
      response.complete({
        ..._display(brightness: 85),
        'rows': 8,
        'cols': 16,
        'unit_size': 90,
      });
      expect(await refreshed, isTrue);
      await pumpEventQueue();
      final screen = locator<ScreenService>();
      expect((screen.rows, screen.columns, screen.unitSize), (8, 16, 90.0));
      expect(module.displayRepository.brightness, 85);
      expect(hardware.values, [false, 55, 65]);
      socket.send(3, 'screen', 'brightness', 85, {
        'order': 1,
        'source': 'reconcile',
      });
      await pumpEventQueue();
      expect(hardware.values, [false, 55, 65, 85]);
      expect(controls.legacyCalls, 0);
      expect(module.displayRepository.brightness, 85);
      socket.connect('c');
      socket.handlers[event]!(event, _display(brightness: 75));
      await pumpEventQueue();
      expect(module.displayRepository.brightness, 75);
      expect((screen.rows, screen.columns, screen.unitSize), (12, 24, 120.0));
    },
  );
}

class _Controls extends DeviceControlService {
  int legacyCalls = 0;
  @override
  Future<bool> setBrightness(int percent) async {
    legacyCalls++;
    return true;
  }
}
