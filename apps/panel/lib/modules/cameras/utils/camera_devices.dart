import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/widgets.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Whether [device] counts as a camera: a camera, or a doorbell that has one.
bool isCameraDevice(DeviceView device) => switch (device.category) {
  DevicesModuleDeviceCategory.camera => true,
  DevicesModuleDeviceCategory.doorbell => device.channels.any(
    (c) => c.category == DevicesModuleChannelCategory.camera,
  ),
  _ => false,
};

/// The camera channels of [device]: what can be shown of it changes with them.
Set<String> cameraChannelsOf(DeviceView device) => {
  for (final channel in device.channels)
    if (channel.category == DevicesModuleChannelCategory.camera) channel.id,
};

/// Every camera of the home, by name.
List<DeviceView> cameraDevicesOf(DevicesService service) =>
    [
      ...service.getDevicesByCategory(DevicesModuleDeviceCategory.camera),
      ...service
          .getDevicesByCategory(DevicesModuleDeviceCategory.doorbell)
          .where(isCameraDevice),
    ]..sort((a, b) {
      final byName = a.name.toLowerCase().compareTo(b.name.toLowerCase());

      return byName != 0 ? byName : a.id.compareTo(b.id);
    });

/// Something a camera detects.
enum CameraDetection {
  person,
  vehicle,
  animal,
  package,
  licensePlate,
  face,
  object,
  motion;

  static CameraDetection _ofObject(String? type) =>
      switch (ObjectDetectionObjectTypeValue.fromValue(type ?? '')) {
        ObjectDetectionObjectTypeValue.person => person,
        ObjectDetectionObjectTypeValue.vehicle => vehicle,
        ObjectDetectionObjectTypeValue.animal => animal,
        ObjectDetectionObjectTypeValue.package => package,
        ObjectDetectionObjectTypeValue.licensePlate => licensePlate,
        ObjectDetectionObjectTypeValue.face => face,
        ObjectDetectionObjectTypeValue.unknown || null => object,
      };

  IconData get icon => switch (this) {
    person => MdiIcons.account,
    vehicle => MdiIcons.car,
    animal => MdiIcons.paw,
    package => MdiIcons.packageVariantClosed,
    licensePlate => MdiIcons.cardText,
    face => MdiIcons.faceRecognition,
    object => MdiIcons.shape,
    motion => MdiIcons.motionSensor,
  };

  String label(AppLocalizations localizations) => switch (this) {
    person => localizations.camera_detection_person,
    vehicle => localizations.camera_detection_vehicle,
    animal => localizations.camera_detection_animal,
    package => localizations.camera_detection_package,
    licensePlate => localizations.camera_detection_license_plate,
    face => localizations.camera_detection_face,
    object => localizations.camera_detection_object,
    motion => localizations.sensor_label_motion,
  };
}

/// What [device] detects now: each kind of object once, or motion when it is
/// nothing it can tell. What a device last said before it went offline is not
/// now.
List<CameraDetection> activeDetectionsOf(DeviceView device) {
  if (!device.isOnline) return const [];

  final objects = <CameraDetection>{};
  var moves = false;

  for (final channel in device.channels) {
    final detected = channel.propertyOf(DevicesModulePropertyCategory.detected);
    if (boolValueOf(detected) != true) continue;

    switch (channel.category) {
      case DevicesModuleChannelCategory.objectDetection:
        objects.add(
          CameraDetection._ofObject(
            textValueOf(
              channel.propertyOf(DevicesModulePropertyCategory.objectType),
            ),
          ),
        );
      case DevicesModuleChannelCategory.motion:
        moves = true;
      default:
    }
  }

  return objects.isEmpty
      ? [if (moves) CameraDetection.motion]
      : (objects.toList()..sort((a, b) => a.index.compareTo(b.index)));
}
