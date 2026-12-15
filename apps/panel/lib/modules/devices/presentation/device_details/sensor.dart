// Sensor device detail: the device's sensor channels, one of them open in the
// shared [SensorDetailView].

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_data.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/value.dart';
import 'package:flutter/material.dart';

/// The detail of a sensor device: every sensor it has, with the one opened
/// from [initialChannelId], or the first, in the hero.
class SensorDeviceDetail extends StatefulWidget {
  final SensorDeviceView _device;
  final String? initialChannelId;
  final DeviceDetailConfig? config;

  const SensorDeviceDetail({
    super.key,
    required SensorDeviceView device,
    this.initialChannelId,
    this.config,
  }) : _device = device;

  @override
  State<SensorDeviceDetail> createState() => _SensorDeviceDetailState();
}

class _SensorDeviceDetailState extends State<SensorDeviceDetail> {
  /// The channels that measure or detect something, in the order they are
  /// listed: the room's climate, inputs, air, safety and presence, power, and
  /// the device's own battery last.
  static const _order = [
    DevicesModuleChannelCategory.temperature,
    DevicesModuleChannelCategory.humidity,
    DevicesModuleChannelCategory.pressure,
    DevicesModuleChannelCategory.illuminance,
    DevicesModuleChannelCategory.analogInput,
    DevicesModuleChannelCategory.airQuality,
    DevicesModuleChannelCategory.carbonDioxide,
    DevicesModuleChannelCategory.carbonMonoxide,
    DevicesModuleChannelCategory.ozone,
    DevicesModuleChannelCategory.nitrogenDioxide,
    DevicesModuleChannelCategory.sulphurDioxide,
    DevicesModuleChannelCategory.volatileOrganicCompounds,
    DevicesModuleChannelCategory.airParticulate,
    DevicesModuleChannelCategory.gas,
    DevicesModuleChannelCategory.motion,
    DevicesModuleChannelCategory.occupancy,
    DevicesModuleChannelCategory.contact,
    DevicesModuleChannelCategory.leak,
    DevicesModuleChannelCategory.smoke,
    DevicesModuleChannelCategory.electricalPower,
    DevicesModuleChannelCategory.electricalEnergy,
    DevicesModuleChannelCategory.electricalGeneration,
    DevicesModuleChannelCategory.battery,
  ];

  final DevicesService _devicesService = locator<DevicesService>();

  late String? _selectedId = widget.initialChannelId;

  SensorDeviceView get _device {
    final current = _devicesService.getDevice(widget._device.id);

    return current is SensorDeviceView ? current : widget._device;
  }

  @override
  void initState() {
    super.initState();
    _devicesService.addListener(_onDevicesChanged);
  }

  @override
  void dispose() {
    _devicesService.removeListener(_onDevicesChanged);
    super.dispose();
  }

  void _onDevicesChanged() {
    if (mounted) setState(() {});
  }

  List<SensorData> _buildSensors(AppLocalizations localizations) => [
    for (final category in _order)
      for (final channel in _device.channels)
        if (channel.category == category) _buildSensor(channel, localizations),
  ];

  SensorData _buildSensor(ChannelView channel, AppLocalizations localizations) {
    final isInput =
        channel.category == DevicesModuleChannelCategory.analogInput;

    return SensorUtils.buildSensorData(
      channel,
      localizations: localizations,
      label: isInput ? channel.name : null,
      property: isInput
          ? channel.properties.whereType<ValueChannelPropertyView>().firstOrNull
          : null,
      isAlert: SensorUtils.isChannelAlert(channel),
      alertLabel: SensorUtils.channelAlertLabel(localizations, channel),
    );
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final device = _device;
    final lastSeen = device.lastStateChange;

    return SensorDetailView(
      title: device.name,
      icon: buildDeviceIcon(device.category, device.icon),
      sensors: _buildSensors(localizations),
      selectedId: _selectedId,
      onSelect: (id) => setState(() => _selectedId = id),
      isOnline: device.isOnline,
      lastSeenText: lastSeen == null
          ? null
          : DatetimeUtils.formatTimeAgo(lastSeen, localizations),
      config: widget.config,
    );
  }
}
