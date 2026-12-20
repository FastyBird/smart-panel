import 'package:fastybird_smart_panel/modules/devices/views/channels/contact.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/cooler.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/electrical_energy.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/electrical_power.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/fan.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/humidity.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/temperature.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';

/// A device that keeps a room at a target with a heater, a cooler or both:
/// what the thermostat screen reads and sets.
mixin DeviceClimateUnitMixin on DeviceView {
  TemperatureChannelView get temperatureChannel;

  HeaterChannelView? get heaterChannel;

  CoolerChannelView? get coolerChannel;

  HumidityChannelView? get humidityChannel;

  ContactChannelView? get contactChannel;

  ElectricalEnergyChannelView? get electricalEnergyChannel;

  ElectricalPowerChannelView? get electricalPowerChannel;

  /// The channel with the child lock; null for a unit without one.
  ThermostatChannelView? get thermostatChannel => null;

  /// The fan that blows the air, on an air conditioner.
  FanChannelView? get fanChannel => null;

  bool get hasThermostatLock => thermostatChannel?.lockedProp != null;

  bool get isThermostatLocked => thermostatChannel?.isLocked ?? false;
}
