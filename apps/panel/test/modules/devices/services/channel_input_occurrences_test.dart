import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:flutter_test/flutter_test.dart';

/// What the backend publishes.
Map<String, dynamic> _payload([Map<String, dynamic> changes = const {}]) => {
  'id': 'occurrence',
  'deviceId': 'door',
  'channelId': 'button',
  'propertyId': 'event',
  'deviceCategory': 'doorbell',
  'channelCategory': 'doorbell',
  'propertyCategory': 'event',
  'event': 'single_press',
  'timestamp': '2026-12-19T20:47:00.500Z',
  'sourceTimestamp': '2026-12-19T20:46:59.000Z',
  ...changes,
};

void main() {
  test('only the latest private ring waits once for initial overlay setup', () {
    final occurrences = ChannelInputOccurrencesService();
    addTearDown(occurrences.dispose);
    occurrences.addPrivateRing(_payload());
    occurrences.addPrivateRing(_payload({'id': 'new'}));
    occurrences.addPrivateRing(_payload({'channelCategory': 'button'}));
    expect(occurrences.takeStartupRing()?.id, 'new');
    expect(occurrences.takeStartupRing(), isNull);
    occurrences.add(_payload());
    expect(occurrences.takeStartupRing(), isNull);
  });

  test('reads what the backend publishes', () {
    final occurrence = ChannelInputOccurrence.tryParse(_payload())!;

    expect(occurrence.id, 'occurrence');
    expect(occurrence.deviceId, 'door');
    expect(occurrence.channelId, 'button');
    expect(occurrence.channelCategory, DevicesModuleChannelCategory.doorbell);
    expect(occurrence.event, 'single_press');
    expect(occurrence.receivedAt, DateTime.utc(2026, 12, 19, 20, 47, 0, 500));
    expect(occurrence.happenedAt, DateTime.utc(2026, 12, 19, 20, 46, 59));
  });

  test('the time of the source is optional', () {
    for (final value in [null, 'yesterday', 5]) {
      final occurrence = ChannelInputOccurrence.tryParse(
        _payload({'sourceTimestamp': value}),
      );
      expect(occurrence, isNotNull, reason: '$value');
      expect(occurrence!.happenedAt, isNull, reason: '$value');
    }
    expect(
      ChannelInputOccurrence.tryParse(_payload()..remove('sourceTimestamp')),
      isNotNull,
    );
  });

  test('is nothing when a required field is unusable', () {
    for (final field in [
      'id',
      'deviceId',
      'channelId',
      'channelCategory',
      'event',
      'timestamp',
    ]) {
      expect(
        ChannelInputOccurrence.tryParse(_payload()..remove(field)),
        isNull,
        reason: 'no $field',
      );
      for (final value in [null, '', 5, <String, dynamic>{}]) {
        expect(
          ChannelInputOccurrence.tryParse(_payload({field: value})),
          isNull,
          reason: '$field: $value',
        );
      }
    }
    expect(
      ChannelInputOccurrence.tryParse(
        _payload({'channelCategory': 'brand_new'}),
      ),
      isNull,
    );
    expect(
      ChannelInputOccurrence.tryParse(_payload({'timestamp': 'now'})),
      isNull,
    );
  });

  test('the stream gives every listener what is usable', () async {
    final service = ChannelInputOccurrencesService();
    final first = <String>[];
    final second = <String>[];
    service.stream.listen((o) => first.add(o.id));
    service.stream.listen((o) => second.add(o.id));

    service
      ..add(_payload({'id': 'a'}))
      ..add(_payload({'id': 'b', 'channelCategory': 'brand_new'}))
      ..add(_payload({'id': 'c'}));
    await pumpEventQueue();
    expect(first, ['a', 'c']);
    expect(second, ['a', 'c']);

    // The socket may still deliver one while the module ends.
    service
      ..dispose()
      ..add(_payload({'id': 'd'}));
    await pumpEventQueue();
    expect(first, ['a', 'c']);
  });
}
