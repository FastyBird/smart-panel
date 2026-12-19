import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/api/devices_module/devices_module_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/modules/devices/module.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _ApiClient extends Mock implements ApiClient {}

class _DevicesClient extends Mock implements DevicesModuleClient {}

class _Socket extends Mock implements SocketService {
  void Function(String, Map<String, dynamic>)? handler;

  @override
  void registerEventHandler(
    String event,
    void Function(String, Map<String, dynamic>) handler,
  ) {
    if (event == 'DevicesModule.*') this.handler = handler;
  }
}

Map<String, dynamic> _ring(Map<String, dynamic> changes) => {
  'id': 'ring',
  'deviceId': 'door',
  'channelId': 'button',
  'channelCategory': 'doorbell',
  'event': 'single_press',
  'timestamp': '2026-12-19T20:47:00.000Z',
  ...changes,
};

void main() {
  setUp(() => locator.reset());
  tearDown(() => locator.reset());

  test('passes the input events on, and only the usable ones', () async {
    final devices = _DevicesClient();
    when(
      () => devices.getDevicesModuleDevices(),
    ).thenThrow(DioException(requestOptions: RequestOptions()));
    final api = _ApiClient();
    when(() => api.devicesModule).thenReturn(devices);
    final socket = _Socket();
    final module = DevicesModuleService(apiClient: api, socketService: socket);
    await expectLater(module.initialize(), throwsA(anything));

    final heard = <String>[];
    var ended = false;
    locator<ChannelInputOccurrencesService>().stream.listen(
      (o) => heard.add(o.id),
      onDone: () => ended = true,
    );

    const event = 'DevicesModule.ChannelInput.Occurrence';
    socket.handler!(event, _ring({'id': 'a'}));
    socket.handler!(event, _ring({'id': 'b', 'channelCategory': 'brand_new'}));
    socket.handler!(event, _ring({'id': 'c'})..remove('deviceId'));
    // Another event of the module is none of these.
    socket.handler!('DevicesModule.Device.Deleted', _ring({'id': 'd'}));
    socket.handler!(event, _ring({'id': 'e'}));
    await pumpEventQueue();
    expect(heard, ['a', 'e']);

    module.dispose();
    await pumpEventQueue();
    expect(ended, isTrue);
    expect(locator.isRegistered<ChannelInputOccurrencesService>(), isFalse);
  });
}
