import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/startup_manager.dart';
import 'package:fastybird_smart_panel/modules/displays/constants.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/models/hardware_capabilities.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:fastybird_smart_panel/modules/displays/services/hardware_provider.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/screen_service.dart';
import 'display_fixtures.dart';

class _Hardware implements DisplayHardwareProvider {
  @override
  Future<HardwareCapabilities> probe() async =>
      const HardwareCapabilities.unknown();
}

class _StartupManager extends Fake implements StartupManagerService {
  int resets = 0;

  @override
  Future<bool> resetToDiscovery() async {
    resets++;
    return true;
  }
}

typedef _Handler = void Function(String, Map<String, dynamic>);
const _report = 'DisplaysModule.DisplayCapabilities.Report';
const _ready = 'DisplaysModule.DisplayCommand.Ready';
const _execute = 'DisplaysModule.DisplayCommand.Execute';

class _Socket extends SocketService {
  final handlers = <String, List<_Handler>>{};
  final listeners = <void Function(bool)>[];
  final reports = <Map<String, dynamic>>[];
  final ready = <Map<String, dynamic>>[];
  String? rejection = "Event '$_report' is not supported.";
  bool clearHandlersOnDispose = false;

  @override
  String? sessionId = 'legacy';

  @override
  void addConnectionListener(void Function(bool) listener) =>
      listeners.add(listener);

  @override
  void removeConnectionListener(void Function(bool) listener) =>
      listeners.remove(listener);

  void connect(String session) {
    sessionId = session;
    for (final notify in listeners) {
      notify(true);
    }
  }

  @override
  void dispose() {
    sessionId = null;
    listeners.clear();
    if (clearHandlersOnDispose) handlers.clear();
  }

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    if (event == _report) reports.add(data);
    if (event == _ready) ready.add(data);
    onAck?.call(
      SocketCommandResponseModel(
        status: rejection == null,
        message: rejection ?? 'ok',
      ),
    );
  }

  @override
  void registerEventHandler(String event, _Handler handler) =>
      (handlers[event] ??= []).add(handler);

  @override
  void unregisterEventHandler(String event, _Handler handler) {
    handlers[event]?.remove(handler);
    if (handlers[event]?.isEmpty == true) handlers.remove(event);
  }

  void receive(String event, Map<String, dynamic> payload) {
    for (final handler in handlers[event]!) {
      handler(event, payload);
    }
  }
}

class _DeviceControl extends DeviceControlService {
  _DeviceControl({super.startProcess}) : super(isLinux: true);

  // It would change the screen of the computer that runs the test.
  @override
  Future<bool> setBrightness(int percent) async => false;
}

class _Process extends Fake implements Process {
  final Completer<int> end = Completer<int>();

  @override
  int get pid => 1;

  @override
  Stream<List<int>> get stdout => const Stream.empty();

  @override
  Stream<List<int>> get stderr => const Stream.empty();

  @override
  Future<int> get exitCode => end.future;
}

void main() {
  late List<(String, _Process)> started;
  late DeviceControlService device;
  late _Socket socket;
  late DisplaysModuleService module;
  late bool settingsAvailable;

  Map<String, dynamic> speakerAt(int volume) => displayJson({
    'audio_output_supported': true,
    'speaker': true,
    'speaker_volume': volume,
  });

  setUp(() {
    registerTestScreenService();
    started = [];
    device = _DeviceControl(
      startProcess: (executable, arguments, {environment}) async {
        final process = _Process();
        started.add((arguments.last, process));

        return process;
      },
    );
    locator.registerSingleton<DeviceControlService>(device);
    socket = _Socket();
    settingsAvailable = true;
    final dio = Dio();
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          if (!settingsAvailable) {
            handler.reject(DioException(requestOptions: options));
            return;
          }
          handler.resolve(
            Response(
              requestOptions: options,
              statusCode: 200,
              data: displaySettingsResponse(
                socket.sessionId == 'legacy'
                    ? speakerAt(50)
                    : displayJson({'id': module.displayId}),
              ),
            ),
          );
        },
      ),
    );
    module = DisplaysModuleService(
      apiClient: ApiClient(dio),
      socketService: socket,
      dio: dio,
      hardwareProvider: _Hardware(),
    );
  });

  tearDown(() {
    module.dispose();
    locator.unregister<DeviceControlService>();
    expect(socket.handlers, isEmpty);
    expect(socket.listeners, isEmpty);
  });

  test(
    'a consent reset cannot substitute a system mixer for an input adapter',
    () async {
      socket.sessionId = null;
      module.initializeFromRegistration(
        DisplayModel.fromJson(
          displayJson({'audio_input_supported': true, 'microphone': true}),
        ),
      );
      module.displayRepository.setDisplay(null);
      await pumpEventQueue();
      expect(started, isEmpty);
      expect(module.displayRepository.hasMicrophoneEnabled, isFalse);
    },
  );

  test(
    'an older volume from the backend does not follow a newer one',
    () async {
      module.initializeFromRegistration(DisplayModel.fromJson(speakerAt(50)));
      void receive(int volume) => socket.receive(
        DisplaysModuleConstants.displayUpdatedEvent,
        speakerAt(volume),
      );

      // The first command still runs while two displays are received, and then
      // the settings page sets the volume that was saved.
      await pumpEventQueue();
      receive(30);
      receive(20);
      unawaited(device.setSpeakerVolume(40));
      for (var index = 0; index < started.length; index++) {
        started[index].$2.end.complete(0);
        await pumpEventQueue();
      }

      expect(
        [for (final (value, _) in started) value],
        ['50%', 'unmute', '40%'],
      );
    },
  );

  test(
    'legacy fallback applies a live edit without replaying stale settings',
    () {
      fakeAsync((clock) {
        settingsAvailable = false;
        module.initializeFromRegistration(DisplayModel.fromJson(speakerAt(80)));
        clock.elapse(const Duration(minutes: 1));
        expect(module.displayRepository.choices.usesHardwareCommands, isFalse);
        expect(started, isEmpty);
        socket.receive(
          DisplaysModuleConstants.displayUpdatedEvent,
          speakerAt(40),
        );
        clock.flushMicrotasks();
        expect(started.single.$1, '40%');
        started.single.$2.end.complete(0);
        clock.flushMicrotasks();
      });
    },
  );

  for (final event in [
    DisplaysModuleConstants.displayDeletedEvent,
    DisplaysModuleConstants.displayTokenRevokedEvent,
  ]) {
    test('restarts negotiation once after $event and re-registration', () {
      final startup = _StartupManager();
      locator.registerSingleton<StartupManagerService>(startup);
      addTearDown(() => locator.unregister<StartupManagerService>());
      fakeAsync((clock) {
        final deleted = event == DisplaysModuleConstants.displayDeletedEvent;
        socket.clearHandlersOnDispose = deleted;
        socket.sessionId = 'old';
        socket.rejection = null;
        module.initializeFromRegistration(DisplayModel.fromJson(displayJson()));
        clock.elapse(Duration.zero);
        expect(socket.ready.single['session_id'], 'old');
        socket.receive(event, {'id': 'other'});
        expect(startup.resets, 0);

        socket.receive(event, {'id': 'display'});
        expect(startup.resets, 1);
        expect(module.displayId, isNull);
        expect(socket.listeners, isEmpty);
        // Exercise both reuse before the deferred cleanup and a later pairing
        // with a socket that retains event callbacks on disposal.
        if (!deleted) {
          clock.flushMicrotasks();
          expect(socket.handlers, isEmpty);
        }

        final id = deleted ? 'replacement' : 'display';
        final display = DisplayModel.fromJson(displayJson({'id': id}));
        module.initializeFromRegistration(display);
        module.initializeFromRegistration(display);
        expect(socket.listeners, hasLength(1));
        expect(socket.reports, hasLength(1));
        socket.rejection = 'Display capability refresh busy';
        socket.connect('new');
        clock.flushMicrotasks();
        expect(socket.reports, hasLength(2));
        expect(socket.ready, hasLength(1));
        expect(socket.handlers, isNot(contains(_execute)));
        expect(module.displayRepository.choices.usesHardwareCommands, isTrue);

        socket.rejection = null;
        clock.elapse(const Duration(minutes: 1));
        expect(socket.reports, hasLength(3));
        expect(socket.ready, hasLength(2));
        expect(socket.ready.last['display_id'], id);
        expect(socket.ready.last['session_id'], 'new');
        expect(
          socket.ready.last['capability_sequence'],
          socket.reports.last['sequence'],
        );
        expect(
          socket.handlers.keys,
          unorderedEquals([
            DisplaysModuleConstants.displayUpdatedEvent,
            DisplaysModuleConstants.displayDeletedEvent,
            DisplaysModuleConstants.displayTokenRevokedEvent,
            'DisplaysModule.DisplayCapabilities.Refresh',
            _execute,
          ]),
        );
        expect(socket.handlers.values, everyElement(hasLength(1)));
        expect(module.displayRepository.choices.usesHardwareCommands, isTrue);
        expect(started, isEmpty);
      });
    });
  }
}
