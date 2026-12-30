import 'dart:convert';
import 'dart:io';

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/room_domain_classifier.dart';
import 'package:fastybird_smart_panel/spec/channel_spec.g.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:fastybird_smart_panel/spec/device_spec.g.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final file = File('../../spec/devices/fixtures/registered-displays.json');
  final fixtures = (jsonDecode(file.readAsStringSync()) as List)
      .cast<Map<String, dynamic>>();

  for (final fixture in fixtures) {
    test('maps ${fixture['name']} through generated API and specs', () {
      final device = DevicesModuleDeviceCategory.fromJson(fixture['category']);
      expect(device, isNot(DevicesModuleDeviceCategory.$unknown));
      expect(classifyDeviceToDomain(device), isNull);

      final spec = buildDeviceChannelsSpecification(device);
      final seen = <DevicesModuleChannelCategory>{};
      for (final channel in fixture['channels'] as List) {
        final key = DevicesModuleChannelCategory.fromJson(channel['category']);
        expect(spec.all, contains(key));
        if (!seen.add(key)) expect(spec.multiple, contains(key));

        final properties = buildChannelPropertiesSpecification(key);
        final reported = channel['properties'] as Map<String, dynamic>;
        expect(
          reported.keys,
          containsAll(properties.required.map((p) => p.json)),
        );

        for (final entry in reported.entries) {
          final id = DevicesModulePropertyCategory.fromJson(entry.key);
          expect(properties.all, contains(id));
          if (device == DevicesModuleDeviceCategory.display) {
            final modes = spec.propertyPermissions[key]?[id];
            expect(modes?.map((mode) => mode.json), contains(entry.value));
          }
        }
      }
      expect(seen, containsAll(spec.required));
    });
  }

  test('keeps state, command and physical power independent', () {
    expect(ScreenStateValue.values.map((v) => v.value), [
      'awake',
      'dimmed',
      'asleep',
    ]);
    expect(ScreenCommandValue.values.map((v) => v.value), ['wake', 'sleep']);
    final spec = buildChannelPropertiesSpecification(
      DevicesModuleChannelCategory.screen,
    );
    expect(spec.required, isEmpty);
    expect(spec.constraints.single.type, PropertyConstraintType.oneOrMoreOf);
    expect(
      spec.constraints.single.groups.single,
      contains(DevicesModulePropertyCategory.valueOn),
    );
  });
}
