import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_not_found.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/window_covering.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

/// The detail of one device, by its kind; each brings its own page and header.
class DeviceDetailPage extends StatelessWidget {
  final String id;
  final String? initialChannelId;

  const DeviceDetailPage(this.id, {this.initialChannelId, super.key});

  @override
  Widget build(BuildContext context) {
    return Consumer<DevicesService>(
      builder: (context, devicesService, _) {
        var device = devicesService.getDevice(id);

        if (device == null) {
          return DeviceNotFound(onBack: () => Navigator.of(context).pop());
        }

        if (device.isCompositeGroup) return buildDeviceWidget(device);

        // For lighting devices, pass initial channel ID if available
        if (device.category == DevicesModuleDeviceCategory.lighting &&
            device is LightingDeviceView) {
          return LightingDeviceDetail(
            device: device,
            initialChannelId: initialChannelId,
          );
        }
        // For window covering devices, pass initial channel ID if available
        if (device.category == DevicesModuleDeviceCategory.windowCovering &&
            device is WindowCoveringDeviceView) {
          return WindowCoveringDeviceDetail(
            device: device,
            initialChannelId: initialChannelId,
          );
        }
        // For sensor devices, pass initial channel ID to preselect the sensor
        if (device.category == DevicesModuleDeviceCategory.sensor &&
            device is SensorDeviceView) {
          return SensorDeviceDetail(
            device: device,
            initialChannelId: initialChannelId,
          );
        }
        return buildDeviceWidget(device);
      },
    );
  }
}
