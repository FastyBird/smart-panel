import 'dart:async';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/displays/constants.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/module.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../../helpers/screen_service.dart';
import 'display_fixtures.dart';

class _ApiClient extends Mock implements ApiClient {}

class _Socket extends SocketService {
  final Map<String, Function(String, Map<String, dynamic>)> handlers = {};

  @override
  String? get sessionId => 'legacy';

  @override
  Future<void> sendCommand(
    String event,
    dynamic data,
    String handler, {
    Function(SocketCommandResponseModel?)? onAck,
  }) async {
    onAck?.call(SocketCommandResponseModel(
      status: false,
      message: "Event '$event' is not supported.",
    ));
  }

  @override
  void registerEventHandler(
    String event,
    Function(String, Map<String, dynamic>) handler,
  ) => handlers[event] = handler;

  @override
  void unregisterEventHandler(
    String event,
    Function(String, Map<String, dynamic>) handler,
  ) => handlers.remove(event);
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
    module = DisplaysModuleService(
      apiClient: _ApiClient(),
      socketService: socket,
      dio: Dio(),
    )..initializeFromRegistration(DisplayModel.fromJson(speakerAt(50)));
  });

  tearDown(() {
    module.dispose();
    locator.unregister<DeviceControlService>();
  });

  test(
    'an older volume from the backend does not follow a newer one',
    () async {
      void receive(int volume) =>
          socket.handlers[DisplaysModuleConstants.displayUpdatedEvent]!(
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
}
