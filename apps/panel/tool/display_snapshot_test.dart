// Run through apps/backend/test/fixtures/display-scope/snapshot.sh. These are
// freshly serialized Fastify responses from the synthetic DDS-1 home.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/displays_module/displays_module_client.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:flutter_test/flutter_test.dart';

const directory = String.fromEnvironment('FB_DDS_SNAPSHOT_FIXTURE_DIR');

Future<DisplaysModuleDataSnapshot> read(String fixture) async {
  final dio = Dio();
  addTearDown(dio.close);
  final payload =
      jsonDecode(File('$directory/$fixture.json').readAsStringSync())
          as Map<String, dynamic>;
  dio.interceptors.add(
    InterceptorsWrapper(
      onRequest: (options, handler) {
        expect(options.method, 'GET');
        expect(options.path, '/modules/displays/displays/me/snapshot');
        expect(options.queryParameters, {'protocol': '1'});
        handler.resolve(
          Response<Map<String, dynamic>>(
            requestOptions: options,
            statusCode: 200,
            data: payload,
          ),
        );
      },
    ),
  );
  final response = await DisplaysModuleClient(
    dio,
  ).getDisplaysModuleSnapshot(protocol: '1');
  final data = response.data.data;
  expect(data.protocol, '1');
  expect(data.result, 'complete');
  expect(data.revision, matches(RegExp(r'^[a-f0-9]{64}$')));
  expect(data.validation.summary.totalDevices, data.devices.length);
  return data;
}

void main() {
  test('two authenticated selections decode into independent models', () async {
    final kitchen = await read('kitchen');
    final hall = await read('hall');
    expect(kitchen.displayId, isNot(hall.displayId));
    expect(kitchen.revision, isNot(hall.revision));
    expect(kitchen.devices, hasLength(4));
    expect(hall.devices, hasLength(3));
    expect(kitchen.home?.pageId, hall.pages.single.id);
    expect(kitchen.pages, hasLength(2));
    expect(kitchen.automations.single.enabled, isFalse);
    expect(hall.automations, isEmpty);
    expect(kitchen.scenes.single.name, 'Lights off');
    expect(hall.scenes, isEmpty);
    final lamp = kitchen.devices.singleWhere((d) => d.type == 'virtual');
    expect(lamp.mode, 'projection');
    expect(lamp.controls.single.device, lamp.id);
    expect(lamp.channels.first.controls.single.channel, lamp.channels.first.id);
    final property = lamp.channels.first.properties.single;
    expect(property.isLinked, isTrue);
    expect(property.valueOrigin, 'source');
    expect(property.value?.value, isTrue);
    expect(property.value?.lastUpdated, isNotNull);
  });

  test(
    'Master has room summaries and signage only has its board and alerts',
    () async {
      final overview = await read('master');
      expect(overview.master?.openRoomId, isNull);
      expect(overview.master?.onlineDevices, 6);
      expect(
        overview.master?.rooms.map((room) => room.temperature),
        contains(18.5),
      );
      final board = await read('signage');
      expect(board.board?.announcements.single.title, 'Active');
      expect(board.security?.hasCriticalAlert, isTrue);
      expect(board.security?.activeAlerts.single.acknowledged, isFalse);
      expect(board.security?.armedState, isNull);
      expect(board.devices, isEmpty);
      expect(board.pages, isEmpty);
    },
  );

  test('the complete empty selection clears collections', () async {
    final empty = await read('empty');
    expect(empty.devices, isEmpty);
    expect(empty.validation.devices, isEmpty);
    expect(empty.spaceId, isNull);
    expect(empty.setupRoomIds, isNotEmpty);
    expect(empty.pages, isEmpty);
    expect(empty.home?.pageId, isNull);
    expect(empty.doorbellDeviceIds, isNull);
  });

  test('the nested source points at its exact hydrated path', () async {
    final data = await read('nested');
    final card = data.pages.expand((page) => page.cards).single;
    final source = card.tiles.single.dataSource.single;
    final device = data.devices.singleWhere((d) => d.id == source.device);
    final channel = device.channels.singleWhere((c) => c.id == source.channel);
    expect(channel.properties.single.id, source.property);
  });

  test('HA and Third Party decode without integration credentials', () async {
    final data = await read('integrations');
    for (final type in ['devices-home-assistant', 'devices-third-party']) {
      final device = data.devices.singleWhere((d) => d.type == type);
      expect(device.enabled, isTrue);
      expect(device.controls, isEmpty);
      expect(device.channels, isEmpty);
      expect(device.roomId, data.spaceId);
    }
  });
}
