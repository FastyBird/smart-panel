import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/devices/models/channels/channel.dart';
import 'package:fastybird_smart_panel/modules/devices/models/channels/generic_channel.dart';
import 'package:fastybird_smart_panel/modules/devices/models/controls/controls.dart';
import 'package:fastybird_smart_panel/modules/devices/models/devices/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/devices/generic_device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/properties/generic_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/models/properties/properties.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channels.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/devices.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/validation.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/constants.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/models/device.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/models/property.dart';

/// Snapshot entities only contain public fields. Never dispatch an integration
/// discriminator to its private settings decoder.
void stageDevices(SnapshotBatch batch, DisplaysModuleDataSnapshot snapshot) {
  final devices = <String, DeviceModel>{};
  final channels = <String, ChannelModel>{};
  final properties = <String, ChannelPropertyModel>{};
  final deviceControls = <String, DeviceControlModel>{};
  final channelControls = <String, ChannelControlDataModel>{};
  for (final device in snapshot.devices) {
    requireSnapshot(!device.hidden && device.enabled, 'unavailable device');
    final json = device.toJson();
    addUnique(
      devices,
      device.id,
      device.type == virtualDeviceType
          ? VirtualDeviceModel.fromJson(json)
          : GenericDeviceModel.fromJson(json),
    );
    for (final control in device.controls) {
      requireSnapshot(control.device == device.id, 'device control');
      addUnique(
        deviceControls,
        control.id,
        DeviceControlModel.fromJson(control.toJson()),
      );
    }
    for (final channel in device.channels) {
      requireSnapshot(channel.device == device.id, 'channel');
      addUnique(
        channels,
        channel.id,
        GenericChannelModel.fromJson(channel.toJson()),
      );
      for (final control in channel.controls) {
        requireSnapshot(control.channel == channel.id, 'channel control');
        addUnique(
          channelControls,
          control.id,
          ChannelControlDataModel.fromJson(control.toJson()),
        );
      }
      for (final property in channel.properties) {
        requireSnapshot(property.channel == channel.id, 'property');
        final data = property.toJson();
        addUnique(
          properties,
          property.id,
          property.type == virtualDeviceType
              ? VirtualChannelPropertyModel.fromJson(data)
              : GenericChannelPropertyModel.fromJson(data),
        );
      }
    }
  }
  for (final channel in channels.values) {
    requireSnapshot(
      channel.parent == null ||
          channels[channel.parent]?.device == channel.device,
      'channel parent',
    );
  }
  final validation = snapshot.validation;
  final ids = validation.devices.map((d) => d.deviceId).toSet();
  requireSnapshot(
    validation.summary.totalDevices == devices.length &&
        ids.length == devices.length &&
        ids.length == validation.devices.length &&
        ids.every(devices.containsKey),
    'validation',
  );
  final repository = locator<DevicesRepository>();
  final controls = locator<DeviceControlStateService>();
  final removed = repository
      .getItems()
      .where((d) => !devices.containsKey(d.id))
      .toList();
  for (final device in removed) {
    controls.stageRemoval(batch, device.id);
  }
  repository.stageSnapshot(batch, devices);
  locator<ChannelsRepository>().stageSnapshot(batch, channels);
  locator<ChannelPropertiesRepository>().stageSnapshot(batch, properties);
  locator<DeviceControlsRepository>().stageSnapshot(batch, deviceControls);
  locator<ChannelControlsRepository>().stageSnapshot(batch, channelControls);
  locator<DeviceValidationRepository>().stageSnapshot(batch, validation);
  final service = locator<DevicesService>();
  service.compositeCommands?.stageMembership(batch, devices.keys.toSet());
  service.stageSnapshotViews(batch);
}
