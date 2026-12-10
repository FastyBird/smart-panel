import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';

/// Which energy meters have a reading now, 0 included.
///
/// The gateway's energy data cannot say: it drops zero deltas and zero-fills
/// the rest, so a meter that only reads 0 looks like no meter there.
typedef EnergyMeters = ({
  /// A consumption meter: a range's 0 for consumption is measured.
  bool consumption,

  /// Any meter: consumption, production or grid.
  bool any,
});

const EnergyMeters noEnergyMeters = (consumption: false, any: false);

/// The meters of [devices], by the same channel and property pairs the
/// gateway's energy module reads.
EnergyMeters energyMetersOf(Iterable<DeviceView> devices) {
  var consumption = false;
  var any = false;

  for (final device in devices) {
    for (final channel in device.channels) {
      for (final property in channel.properties) {
        final meter = switch ((channel.category, property.category)) {
          (
            DevicesModuleChannelCategory.electricalEnergy,
            DevicesModulePropertyCategory.consumption ||
                DevicesModulePropertyCategory.gridImport ||
                DevicesModulePropertyCategory.gridExport,
          ) ||
          (
            DevicesModuleChannelCategory.electricalGeneration,
            DevicesModulePropertyCategory.production,
          ) => true,
          _ => false,
        };
        if (!meter || property.value is! NumberValueType) continue;

        any = true;
        if (property.category == DevicesModulePropertyCategory.consumption) {
          consumption = true;
        }
      }
    }
  }

  return (consumption: consumption, any: any);
}
