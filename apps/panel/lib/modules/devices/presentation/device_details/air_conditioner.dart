import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_conditioner.dart';
import 'package:flutter/material.dart';

/// An air conditioner on the thermostat screen: the dial, the modes it has
/// and its fan's speed, with the fan's options, the filter and the leak
/// sensor in the Details.
class AirConditionerDeviceDetail extends StatelessWidget {
  final AirConditionerDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const AirConditionerDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  @override
  Widget build(BuildContext context) =>
      ThermostatDeviceDetail(device: device, onBack: onBack, config: config);
}
