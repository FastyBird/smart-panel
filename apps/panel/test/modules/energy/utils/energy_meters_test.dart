import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/modules/energy/utils/energy_meters.dart';
import 'package:flutter_test/flutter_test.dart';

DeviceView _meter(
  DevicesModuleChannelCategory channel,
  DevicesModulePropertyCategory property, {
  num? reading,
}) => DeviceView(
  id: 'meter',
  type: 'test',
  name: 'Meter',
  channels: [
    ChannelView(
      id: 'channel',
      type: 'test',
      category: channel,
      device: 'meter',
      properties: [
        ChannelPropertyView(
          id: 'property',
          type: 'test',
          channel: 'channel',
          category: property,
          valueState: reading == null
              ? null
              : PropertyValueState(value: NumberValueType(reading)),
        ),
      ],
    ),
  ],
);

void main() {
  const energy = DevicesModuleChannelCategory.electricalEnergy;
  const generation = DevicesModuleChannelCategory.electricalGeneration;

  test('a consumption meter that reads 0 has a reading', () {
    expect(
      energyMetersOf([
        _meter(energy, DevicesModulePropertyCategory.consumption, reading: 0),
      ]),
      (consumption: true, any: true),
    );
  });

  test('production and grid meters are meters, but do not measure use', () {
    for (final (channel, property) in [
      (generation, DevicesModulePropertyCategory.production),
      (energy, DevicesModulePropertyCategory.gridImport),
      (energy, DevicesModulePropertyCategory.gridExport),
    ]) {
      expect(energyMetersOf([_meter(channel, property, reading: 0)]), (
        consumption: false,
        any: true,
      ), reason: '$property');
    }
  });

  test('a meter that has not read yet, or other channels, are no meter', () {
    expect(energyMetersOf([]), noEnergyMeters);
    expect(
      energyMetersOf([
        _meter(energy, DevicesModulePropertyCategory.consumption),
        // The gateway's energy module reads neither of these.
        _meter(
          DevicesModuleChannelCategory.electricalPower,
          DevicesModulePropertyCategory.power,
          reading: 5,
        ),
        _meter(
          generation,
          DevicesModulePropertyCategory.consumption,
          reading: 1,
        ),
      ]),
      noEnergyMeters,
    );
  });
}
