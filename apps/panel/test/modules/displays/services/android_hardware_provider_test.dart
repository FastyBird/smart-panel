import 'dart:async';

import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/services/android_hardware_provider.dart';
import 'package:fastybird_smart_panel/modules/displays/services/capability_publisher.dart';
import 'package:fastybird_smart_panel/modules/displays/services/command_provider.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

const _sensors = MethodChannel('com.fastybird.smartpanel/display_sensors');
const _controls = MethodChannel('com.fastybird.smartpanel/device_control');

class _Socket extends SocketService {
  @override
  String? sessionId = 'a';
  late final void Function(bool) connection;
  final reports = <Map>[];
  final samples = <Map>[];

  @override
  void addConnectionListener(void Function(bool) listener) =>
      connection = listener;
  @override
  void removeConnectionListener(void Function(bool) listener) {}
  @override
  void registerEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) callback,
  ) {}
  @override
  void unregisterEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) callback,
  ) {}

  void connect(String? id) {
    sessionId = id;
    connection(id != null);
  }

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    if (event == 'DisplaysModule.DisplayTelemetry.Report') {
      samples.add(data);
      return;
    }
    reports.add(data);
    onAck?.call(
      SocketCommandResponseModel(
        status: true,
        message: 'ok',
        data: {'accepted_at': 50000},
      ),
    );
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
  late AndroidHardwareProvider android;
  late DisplayCapabilityPublisher publisher;
  late _Socket socket;
  late Map<String, Object> evidence;
  late List<MethodCall> controls;
  late List<MethodCall> sensors;
  late bool denied;
  late int now;
  Completer<Object?>? pending;

  setUp(() {
    socket = _Socket();
    now = 10000;
    denied = true;
    pending = null;
    evidence = {
      'light': 'supported',
      'proximity': 'supported',
      'battery': 'unsupported',
    };
    controls = [];
    sensors = [];
    messenger.setMockMethodCallHandler(_sensors, (call) async {
      sensors.add(call);
      if (call.method == 'probe') return pending?.future ?? evidence;
      return null;
    });
    messenger.setMockMethodCallHandler(_controls, (call) async {
      controls.add(call);
      if (call.method == 'describeControls') {
        return {'window': true, 'music': true, 'microphoneDenied': denied};
      }
      return call.method != 'setSpeakerVolume';
    });
    android = AndroidHardwareProvider(refresh: () => publisher.refresh());
    publisher = DisplayCapabilityPublisher(
      socket,
      () => 'panel',
      android,
      now: () => DateTime.fromMillisecondsSinceEpoch(now),
    );
  });

  tearDown(() {
    publisher.dispose();
    android.dispose();
    messenger.setMockMethodCallHandler(_sensors, null);
    messenger.setMockMethodCallHandler(_controls, null);
  });

  Future<void> native(String method, Object arguments) async {
    await messenger.handlePlatformMessage(
      _sensors.name,
      _sensors.codec.encodeMethodCall(MethodCall(method, arguments)),
      null,
    );
    await pumpEventQueue();
  }

  Future<void> sample(int id, String source, Object value, {int? at}) => native(
    'sample',
    {'id': id, 'source': source, 'value': value, 'at': at ?? now},
  );

  int latest(String method) =>
      sensors.lastWhere((c) => c.method == method).arguments['id'];
  Map property(String channel, String name) => socket.reports.last['channels']
      .firstWhere((c) => c['category'] == channel)['properties']
      .firstWhere((p) => p['category'] == name);

  test(
    'a partial probe keeps controls, never infers temperature, power or gain',
    () async {
      evidence = {
        'light': 'unavailable',
        'proximity': 'unsupported',
        'battery': 'permission_denied',
        'thermalStatus': 3,
        'ssid': 'private',
      };
      publisher.start();
      await pumpEventQueue();
      expect(sensors.map((c) => c.method), ['probe']);
      expect(property('illuminance', 'illuminance')['read'], 'unavailable');
      expect(property('proximity', 'detected')['read'], 'unsupported');
      expect(property('battery', 'status'), {
        'category': 'status',
        'read': 'permission_denied',
      });
      expect(property('screen', 'brightness')['brightness'], 'window');
      expect(property('screen', 'command')['values'], ['wake', 'sleep']);
      expect(property('microphone', 'active')['write'], 'permission_denied');
      expect(property('microphone', 'volume')['write'], 'unsupported');
      expect(socket.reports.toString(), isNot(contains('private')));
      expect(socket.reports.toString(), isNot(contains('temperature')));
      expect(socket.reports.toString(), isNot(contains('category: on')));
      denied = false;
      evidence = {'proximity': 'supported'};
      await publisher.refresh();
      expect(property('microphone', 'active')['write'], 'unknown');
      expect(property('illuminance', 'illuminance')['read'], 'unknown');
      expect(sensors.last.arguments['sources'], ['proximity']);
      await native('active', false);
      denied = true;
      await native('active', true);
      expect(property('microphone', 'active')['write'], 'permission_denied');
      expect(controls.map((c) => c.method), [
        'describeControls',
        'describeControls',
        'describeControls',
      ]);
    },
  );

  test(
    'only new post-ACK samples survive pause, recreation, permission loss and reconnect',
    () async {
      publisher.start();
      await pumpEventQueue();
      var id = latest('observe');
      await sample(latest('probe'), 'light', 100);
      await sample(id, 'light', 10, at: now - 1);
      await sample(id, 'light', double.nan);
      await sample(id, 'proximity', 1);
      expect(socket.samples, isEmpty);
      now += 20;
      await sample(id, 'light', 0.0, at: now - 10);
      await sample(id, 'proximity', false);
      expect(socket.samples.first['observed_at'], 50010);
      expect(socket.samples.map((s) => s['value']), [0.0, false]);
      expect(socket.samples.map((s) => s['unit']), ['lx', null]);

      for (var i = 0; i < 3; i++) {
        await native('active', false);
        expect(latest('stop'), id);
        expect(socket.reports.last['channels'], isEmpty);
        await sample(id, 'proximity', true);
        await native('active', true);
        await sample(id, 'light', 80);
        id = latest('observe');
      }
      expect(sensors.where((c) => c.method == 'observe'), hasLength(4));
      expect(sensors.where((c) => c.method == 'stop'), hasLength(3));
      expect(socket.samples, hasLength(2));
      await native('lost', {
        'id': id,
        'sources': {'light': 'permission_denied'},
      });
      expect(
        property('illuminance', 'illuminance')['read'],
        'permission_denied',
      );
      expect(sensors.last.arguments['sources'], ['proximity']);
      await sample(id, 'light', 25);
      id = latest('observe');
      await sample(id, 'proximity', true);
      socket.connect(null);
      expect(latest('stop'), id);
      now += 1000;
      socket.connect('b');
      await pumpEventQueue();
      await sample(id, 'proximity', false);
      await sample(latest('observe'), 'proximity', true, at: now - 100);
      expect(socket.samples, hasLength(3));
      await sample(latest('observe'), 'proximity', false);
      expect(socket.samples.last['session_id'], 'b');
      expect(socket.samples.last['sequence'], 1);
      expect(socket.samples.last['value'], false);
    },
  );

  test(
    'a broken sensor bridge leaves the window and music routes usable',
    () async {
      messenger.setMockMethodCallHandler(_sensors, (call) async {
        throw PlatformException(code: 'denied', message: 'private');
      });
      publisher.start();
      await pumpEventQueue();
      expect(property('illuminance', 'illuminance')['read'], 'unknown');
      expect(property('screen', 'brightness')['brightness'], 'window');
      expect(property('speaker', 'active')['write'], 'supported');
      expect(socket.reports.toString(), isNot(contains('private')));
    },
  );

  test(
    'disconnect cancels discovery even when observation has not started',
    () async {
      pending = Completer<Object?>();
      publisher.start();
      await pumpEventQueue();
      final probe = latest('probe');
      socket.connect(null);
      expect(latest('stop'), probe);
      pending!.complete(evidence);
      await pumpEventQueue();
      expect(socket.reports, isEmpty);
      expect(sensors.map((c) => c.method), ['probe', 'stop']);
    },
  );

  test('battery needs both valid properties and a new reading', () async {
    evidence = {'battery': 'supported'};
    publisher.start();
    await pumpEventQueue();
    final id = latest('observe');
    expect(socket.samples, isEmpty);
    await sample(id, 'battery', [101, 'ok']);
    await sample(id, 'battery', [0, 'unknown']);
    await sample(id, 'battery', [13, 'low']);
    expect(socket.samples.map((s) => s['property']), ['percentage', 'status']);
    expect(socket.samples.map((s) => s['value']), [13, 'low']);
  });

  test(
    'guarded writes use the window and music stream and propagate failures',
    () async {
      Future<bool> write(
        DisplayChannel channel,
        DisplayProperty property,
        Object value, {
        BrightnessRoute? route,
        bool current = true,
      }) => android.execute(
        DisplayHardwareWrite(
          channel: channel,
          property: property,
          value: value,
          identifier: null,
          brightness: route,
          mayApply: () => current,
        ),
      );
      expect(
        await write(
          DisplayChannel.screen,
          DisplayProperty.brightness,
          0,
          route: BrightnessRoute.window,
        ),
        isTrue,
      );
      expect(
        await write(
          DisplayChannel.screen,
          DisplayProperty.brightness,
          90,
          route: BrightnessRoute.backlight,
        ),
        isFalse,
      );
      expect(
        await write(DisplayChannel.screen, DisplayProperty.valueOn, true),
        isFalse,
      );
      expect(
        await write(DisplayChannel.speaker, DisplayProperty.active, false),
        isTrue,
      );
      expect(
        await write(
          DisplayChannel.speaker,
          DisplayProperty.active,
          true,
          current: false,
        ),
        isFalse,
      );
      expect(
        await write(DisplayChannel.speaker, DisplayProperty.volume, 60),
        isFalse,
      );
      expect(
        await write(DisplayChannel.microphone, DisplayProperty.active, true),
        isFalse,
      );
      expect(
        await write(DisplayChannel.microphone, DisplayProperty.volume, 80),
        isFalse,
      );
      expect(controls.map((c) => c.method), [
        'setBrightness',
        'setSpeakerMute',
        'setSpeakerVolume',
      ]);
      expect(controls[0].arguments, {'percent': 0, 'negotiated': true});
      expect(controls[1].arguments['mute'], isTrue);
      expect(controls[2].arguments['requireActive'], isTrue);
      expect(sensors, isEmpty);
    },
  );
}
