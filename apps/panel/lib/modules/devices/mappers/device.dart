import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/actuator_group.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/input_controller.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/input_controller.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/models/devices/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/devices/generic_device.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/models/device.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/air_conditioner.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/av_receiver.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/air_dehumidifier.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/air_humidifier.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/air_purifier.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/alarm.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/door.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/doorbell.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/fan.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/game_console.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/generic.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/heating_unit.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/media.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/pump.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/robot_vacuum.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/set_top_box.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/speaker.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/sprinkler.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/streaming_service.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/switcher.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/television.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/valve.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/water_heater.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/window_covering.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/validation.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_conditioner.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/av_receiver.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_dehumidifier.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_humidifier.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_purifier.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/alarm.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/door.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/doorbell.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/fan.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/game_console.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/generic.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/heating_unit.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/water_heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lighting.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/media.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/pump.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/robot_vacuum.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sensor.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/set_top_box.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/speaker.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/streaming_service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sprinkler.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/switcher.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/television.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/valve.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/window_covering.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Registry of device model builders by type
Map<String, DeviceModel Function(Map<String, dynamic>)> deviceModelMappers = {};

/// Register a device model mapper for a specific type
void registerDeviceModelMapper(
  String type,
  DeviceModel Function(Map<String, dynamic>) mapper,
) {
  deviceModelMappers[type] = mapper;
}

/// Build a device model from JSON data
/// Falls back to GenericDeviceModel for unknown types
DeviceModel buildDeviceModel(String type, Map<String, dynamic> data) {
  final builder = deviceModelMappers[type];

  if (builder != null) {
    return builder(data);
  } else {
    // Unknown type, use generic model
    return GenericDeviceModel.fromJson(data);
  }
}

/// Helper function to create a device view with extracted attributes
T _createDeviceView<T extends DeviceView>(
  DeviceModel model,
  List<ChannelView> channels,
  bool isValid,
  List<ValidationIssue> validationIssues,
  T Function({
    required String id,
    required String type,
    DevicesModuleDeviceCategory category,
    required String name,
    String? description,
    IconData? icon,
    String? roomId,
    List<String> zoneIds,
    required List<ChannelView> channels,
    bool enabled,
    bool isOnline,
    DateTime? lastStateChange,
    bool isValid,
    List<ValidationIssue> validationIssues,
  })
  constructor,
) {
  return constructor(
    id: model.id,
    type: model.type,
    category: model.category,
    name: model.name,
    description: model.description,
    icon: buildDeviceIcon(model.category),
    roomId: model.roomId,
    zoneIds: model.zoneIds,
    channels: channels,
    enabled: model.enabled,
    isOnline: model.isOnline,
    lastStateChange: model.lastStateChange,
    isValid: isValid,
    validationIssues: validationIssues,
  );
}

Map<
  DevicesModuleDeviceCategory,
  DeviceView Function(
    DeviceModel,
    List<ChannelView>,
    bool,
    List<ValidationIssue>,
  )
>
deviceViewsMappers = {
  DevicesModuleDeviceCategory.generic:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          GenericDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.inputController:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          InputControllerDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.airConditioner:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          AirConditionerDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.avReceiver:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          AvReceiverDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.airDehumidifier:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          AirDehumidifierDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.airHumidifier:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          AirHumidifierDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.airPurifier:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          AirPurifierDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.alarm:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          AlarmDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.camera:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          CameraDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.door:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          DoorDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.doorbell:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          DoorbellDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.fan:
      (device, channels, isValid, validationIssues) {
        return FanDeviceView(
          id: device.id,
          type: device.type,
          category: device.category,
          name: device.name,
          description: device.description,
          icon: buildDeviceIcon(device.category),
          roomId: device.roomId,
          zoneIds: device.zoneIds,
          channels: channels,
          enabled: device.enabled,
          isOnline: device.isOnline,
          lastStateChange: device.lastStateChange,
          isValid: isValid,
          validationIssues: validationIssues,
          isCompositeGroup:
              device is VirtualDeviceModel &&
              device.mode == VirtualDeviceMode.actuatorGroup,
        );
      },
  DevicesModuleDeviceCategory.gameConsole:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          GameConsoleDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.heatingUnit:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          HeatingUnitDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.waterHeater:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          WaterHeaterDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.lighting:
      (device, channels, isValid, validationIssues) {
        return LightingDeviceView(
          id: device.id,
          type: device.type,
          category: device.category,
          name: device.name,
          description: device.description,
          icon: buildDeviceIcon(device.category),
          roomId: device.roomId,
          zoneIds: device.zoneIds,
          channels: channels,
          enabled: device.enabled,
          isOnline: device.isOnline,
          lastStateChange: device.lastStateChange,
          isValid: isValid,
          validationIssues: validationIssues,
          isCompositeGroup:
              device is VirtualDeviceModel &&
              device.mode == VirtualDeviceMode.actuatorGroup,
        );
      },
  DevicesModuleDeviceCategory.lock:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          LockDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.media:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          MediaDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.outlet:
      (device, channels, isValid, validationIssues) {
        return OutletDeviceView(
          id: device.id,
          type: device.type,
          category: device.category,
          name: device.name,
          description: device.description,
          icon: buildDeviceIcon(device.category),
          roomId: device.roomId,
          zoneIds: device.zoneIds,
          channels: channels,
          enabled: device.enabled,
          isOnline: device.isOnline,
          lastStateChange: device.lastStateChange,
          isValid: isValid,
          validationIssues: validationIssues,
          isCompositeGroup:
              device is VirtualDeviceModel &&
              device.mode == VirtualDeviceMode.actuatorGroup,
        );
      },
  DevicesModuleDeviceCategory.pump:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          PumpDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.robotVacuum:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          RobotVacuumDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.sensor:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          SensorDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.setTopBox:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          SetTopBoxDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.speaker:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          SpeakerDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.streamingService:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          StreamingServiceDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.sprinkler:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          SprinklerDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.switcher:
      (device, channels, isValid, validationIssues) {
        return SwitcherDeviceView(
          id: device.id,
          type: device.type,
          category: device.category,
          name: device.name,
          description: device.description,
          icon: buildDeviceIcon(device.category),
          roomId: device.roomId,
          zoneIds: device.zoneIds,
          channels: channels,
          enabled: device.enabled,
          isOnline: device.isOnline,
          lastStateChange: device.lastStateChange,
          isValid: isValid,
          validationIssues: validationIssues,
          isCompositeGroup:
              device is VirtualDeviceModel &&
              device.mode == VirtualDeviceMode.actuatorGroup,
        );
      },
  DevicesModuleDeviceCategory.television:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          TelevisionDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.projector:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          ProjectorDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.thermostat:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          ThermostatDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.valve:
      (device, channels, isValid, validationIssues) {
        return _createDeviceView(
          device,
          channels,
          isValid,
          validationIssues,
          ValveDeviceView.new,
        );
      },
  DevicesModuleDeviceCategory.windowCovering:
      (device, channels, isValid, validationIssues) {
        return WindowCoveringDeviceView(
          id: device.id,
          type: device.type,
          category: device.category,
          name: device.name,
          description: device.description,
          icon: buildDeviceIcon(device.category),
          roomId: device.roomId,
          zoneIds: device.zoneIds,
          channels: channels,
          enabled: device.enabled,
          isOnline: device.isOnline,
          lastStateChange: device.lastStateChange,
          isValid: isValid,
          validationIssues: validationIssues,
          isCompositeGroup:
              device is VirtualDeviceModel &&
              device.mode == VirtualDeviceMode.actuatorGroup,
        );
      },
};

DeviceView buildDeviceView(
  DeviceModel device,
  List<ChannelView> channels, {
  bool isValid = true,
  List<ValidationIssue> validationIssues = const [],
}) {
  final builder = deviceViewsMappers[device.category];

  if (builder != null) {
    return builder(device, channels, isValid, validationIssues);
  } else {
    // Fallback to generic view
    return _createDeviceView(
      device,
      channels,
      isValid,
      validationIssues,
      GenericDeviceView.new,
    );
  }
}

Map<DevicesModuleDeviceCategory, IconData Function()> deviceIconMappers = {
  DevicesModuleDeviceCategory.generic: () {
    return MdiIcons.powerPlug;
  },
  DevicesModuleDeviceCategory.inputController: () {
    return MdiIcons.gestureTapButton;
  },
  DevicesModuleDeviceCategory.airConditioner: () {
    return MdiIcons.airConditioner;
  },
  DevicesModuleDeviceCategory.avReceiver: () {
    return MdiIcons.audioVideo;
  },
  DevicesModuleDeviceCategory.airDehumidifier: () {
    return MdiIcons.airPurifier;
  },
  DevicesModuleDeviceCategory.airHumidifier: () {
    return MdiIcons.airPurifier;
  },
  DevicesModuleDeviceCategory.airPurifier: () {
    return MdiIcons.airPurifier;
  },
  DevicesModuleDeviceCategory.alarm: () {
    return MdiIcons.alarmLight;
  },
  DevicesModuleDeviceCategory.camera: () {
    return MdiIcons.cctv;
  },
  DevicesModuleDeviceCategory.door: () {
    return MdiIcons.door;
  },
  DevicesModuleDeviceCategory.doorbell: () {
    return MdiIcons.doorbell;
  },
  DevicesModuleDeviceCategory.fan: () {
    return MdiIcons.fan;
  },
  DevicesModuleDeviceCategory.gameConsole: () {
    return MdiIcons.gamepadVariant;
  },
  DevicesModuleDeviceCategory.heatingUnit: () {
    return MdiIcons.radiator;
  },
  DevicesModuleDeviceCategory.waterHeater: () {
    return MdiIcons.waterBoiler;
  },
  DevicesModuleDeviceCategory.lighting: () {
    return MdiIcons.lightbulb;
  },
  DevicesModuleDeviceCategory.lock: () {
    return MdiIcons.keyVariant;
  },
  DevicesModuleDeviceCategory.media: () {
    return MdiIcons.multimedia;
  },
  DevicesModuleDeviceCategory.outlet: () {
    return MdiIcons.powerSocketFr;
  },
  DevicesModuleDeviceCategory.pump: () {
    return MdiIcons.pump;
  },
  DevicesModuleDeviceCategory.robotVacuum: () {
    return MdiIcons.robotVacuum;
  },
  DevicesModuleDeviceCategory.sensor: () {
    return MdiIcons.accessPoint;
  },
  DevicesModuleDeviceCategory.setTopBox: () {
    return MdiIcons.setTopBox;
  },
  DevicesModuleDeviceCategory.speaker: () {
    return MdiIcons.speaker;
  },
  DevicesModuleDeviceCategory.streamingService: () {
    return MdiIcons.playNetwork;
  },
  DevicesModuleDeviceCategory.sprinkler: () {
    return MdiIcons.sprinklerVariant;
  },
  DevicesModuleDeviceCategory.switcher: () {
    return MdiIcons.lightSwitch;
  },
  DevicesModuleDeviceCategory.television: () {
    return MdiIcons.television;
  },
  DevicesModuleDeviceCategory.projector: () {
    return MdiIcons.projector;
  },
  DevicesModuleDeviceCategory.thermostat: () {
    return MdiIcons.thermostat;
  },
  DevicesModuleDeviceCategory.valve: () {
    return MdiIcons.valve;
  },
  DevicesModuleDeviceCategory.windowCovering: () {
    return MdiIcons.blindsHorizontal;
  },
};

IconData buildDeviceIcon(
  DevicesModuleDeviceCategory category, [
  IconData? icon,
]) {
  if (icon != null) {
    return icon;
  }

  final builder = deviceIconMappers[category];

  if (builder != null) {
    return builder();
  } else {
    // Fallback to generic icon
    return MdiIcons.powerPlug;
  }
}

/// Registry of device widget builders by category
Map<
  DevicesModuleDeviceCategory,
  Widget Function(DeviceView, {DeviceDetailConfig? config})
>
deviceWidgetMappers = {
  DevicesModuleDeviceCategory.airConditioner:
      (device, {DeviceDetailConfig? config}) {
        if (device is! AirConditionerDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Air conditioner device detail',
          );
        }
        return AirConditionerDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.avReceiver:
      (device, {DeviceDetailConfig? config}) {
        if (device is! AvReceiverDeviceView) {
          throw ArgumentError(
            'Device view is not valid for AV Receiver device detail',
          );
        }
        return AvReceiverDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.airDehumidifier:
      (device, {DeviceDetailConfig? config}) {
        if (device is! AirDehumidifierDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Air dehumidifier device detail',
          );
        }
        return AirDehumidifierDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.airHumidifier:
      (device, {DeviceDetailConfig? config}) {
        if (device is! AirHumidifierDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Air humidifier device detail',
          );
        }
        return AirHumidifierDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.airPurifier:
      (device, {DeviceDetailConfig? config}) {
        if (device is! AirPurifierDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Air purifier device detail',
          );
        }
        return AirPurifierDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.alarm: (device, {DeviceDetailConfig? config}) {
    if (device is! AlarmDeviceView) {
      throw ArgumentError('Device view is not valid for Alarm device detail');
    }
    return AlarmDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.camera: (device, {DeviceDetailConfig? config}) {
    if (device is! CameraDeviceView) {
      throw ArgumentError('Device view is not valid for Camera device detail');
    }
    return CameraDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.door: (device, {DeviceDetailConfig? config}) {
    if (device is! DoorDeviceView) {
      throw ArgumentError('Device view is not valid for Door device detail');
    }
    return DoorDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.doorbell: (device, {DeviceDetailConfig? config}) {
    if (device is! DoorbellDeviceView) {
      throw ArgumentError(
        'Device view is not valid for Doorbell device detail',
      );
    }
    return DoorbellDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.fan: (device, {DeviceDetailConfig? config}) {
    if (device is! FanDeviceView) {
      throw ArgumentError('Device view is not valid for Fan device detail');
    }
    return FanDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.gameConsole:
      (device, {DeviceDetailConfig? config}) {
        if (device is! GameConsoleDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Game Console device detail',
          );
        }
        return GameConsoleDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.heatingUnit:
      (device, {DeviceDetailConfig? config}) {
        if (device is! HeatingUnitDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Heating Unit device detail',
          );
        }
        return HeatingUnitDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.waterHeater:
      (device, {DeviceDetailConfig? config}) {
        if (device is! WaterHeaterDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Water Heater device detail',
          );
        }
        return WaterHeaterDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.lighting: (device, {DeviceDetailConfig? config}) {
    if (device is! LightingDeviceView) {
      throw ArgumentError(
        'Device view is not valid for Lighting device detail',
      );
    }
    return LightingDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.lock: (device, {DeviceDetailConfig? config}) {
    if (device is! LockDeviceView) {
      throw ArgumentError('Device view is not valid for Lock device detail');
    }
    return LockDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.media: (device, {DeviceDetailConfig? config}) {
    if (device is! MediaDeviceView) {
      throw ArgumentError('Device view is not valid for Media device detail');
    }
    return MediaDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.outlet: (device, {DeviceDetailConfig? config}) {
    if (device is! OutletDeviceView) {
      throw ArgumentError('Device view is not valid for Outlet device detail');
    }
    return OutletDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.pump: (device, {DeviceDetailConfig? config}) {
    if (device is! PumpDeviceView) {
      throw ArgumentError('Device view is not valid for Pump device detail');
    }
    return PumpDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.robotVacuum:
      (device, {DeviceDetailConfig? config}) {
        if (device is! RobotVacuumDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Robot vacuum device detail',
          );
        }
        return RobotVacuumDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.sensor: (device, {DeviceDetailConfig? config}) {
    if (device is! SensorDeviceView) {
      throw ArgumentError('Device view is not valid for Sensor device detail');
    }
    return SensorDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.setTopBox:
      (device, {DeviceDetailConfig? config}) {
        if (device is! SetTopBoxDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Set-top Box device detail',
          );
        }
        return SetTopBoxDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.speaker: (device, {DeviceDetailConfig? config}) {
    if (device is! SpeakerDeviceView) {
      throw ArgumentError('Device view is not valid for Speaker device detail');
    }
    return SpeakerDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.streamingService:
      (device, {DeviceDetailConfig? config}) {
        if (device is! StreamingServiceDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Streaming Service device detail',
          );
        }
        return StreamingServiceDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.sprinkler:
      (device, {DeviceDetailConfig? config}) {
        if (device is! SprinklerDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Sprinkler device detail',
          );
        }
        return SprinklerDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.switcher: (device, {DeviceDetailConfig? config}) {
    if (device is! SwitcherDeviceView) {
      throw ArgumentError(
        'Device view is not valid for Switcher device detail',
      );
    }
    return SwitcherDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.television:
      (device, {DeviceDetailConfig? config}) {
        if (device is! TelevisionDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Television device detail',
          );
        }
        return TelevisionDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.projector:
      (device, {DeviceDetailConfig? config}) {
        if (device is! ProjectorDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Projector device detail',
          );
        }
        return ProjectorDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory
      .thermostat: (device, {DeviceDetailConfig? config}) {
    if (device is! ThermostatDeviceView) {
      throw ArgumentError(
        'Device view is not valid for Thermostat device detail',
      );
    }
    if (device.type == 'virtual') {
      return VirtualThermostatDeviceDetail(device: device, detectNative: true);
    }
    return ThermostatDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.valve: (device, {DeviceDetailConfig? config}) {
    if (device is! ValveDeviceView) {
      throw ArgumentError('Device view is not valid for Valve device detail');
    }
    return ValveDeviceDetail(device: device, config: config);
  },
  DevicesModuleDeviceCategory.windowCovering:
      (device, {DeviceDetailConfig? config}) {
        if (device is! WindowCoveringDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Window covering device detail',
          );
        }
        return WindowCoveringDeviceDetail(device: device, config: config);
      },
  DevicesModuleDeviceCategory.inputController:
      (device, {DeviceDetailConfig? config}) {
        if (device is! InputControllerDeviceView) {
          throw ArgumentError(
            'Device view is not valid for Input controller device detail',
          );
        }
        return InputControllerDeviceDetail(device: device, config: config);
      },
};

/// Build a device detail widget for the given device view
Widget buildDeviceWidget(DeviceView device, {DeviceDetailConfig? config}) {
  if (device.isCompositeGroup) {
    return ActuatorGroupDeviceDetail(device: device, config: config);
  }
  final builder = deviceWidgetMappers[device.category];

  if (builder == null) {
    return GenericDeviceDetail(device: device, config: config);
  }

  return builder(device, config: config);
}
