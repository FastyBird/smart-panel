import 'dart:convert';

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:fastybird_smart_panel/spec/device_spec.g.dart';

typedef DisplayChannel = DevicesModuleChannelCategory;
typedef DisplayProperty = DevicesModulePropertyCategory;

enum Evidence {
  supported,
  unsupported,
  unavailable,
  permissionDenied,
  unknown;

  String get wire => this == permissionDenied ? 'permission_denied' : name;
}

enum BrightnessRoute { window, backlight }

final _catalog =
    deviceChannelsSpecificationMappers[DevicesModuleDeviceCategory.display]!;

void _require(bool condition) {
  if (!condition) throw const FormatException('Invalid display capabilities');
}

/// Only enum choices are supplied by the provider. The backend owns types, units and ranges.
class DisplayFunction {
  final DisplayProperty category;
  final Evidence? read;
  final Evidence? write;
  final Evidence? event;
  final BrightnessRoute? brightness;
  final List<String> values;

  const DisplayFunction(
    this.category, {
    this.read,
    this.write,
    this.event,
    this.brightness,
    this.values = const [],
  });

  Map<String, dynamic> _serialize(DisplayChannel channel) {
    final modes = _catalog.propertyPermissions[channel]?[category];
    _require(modes != null && (read != null || write != null || event != null));
    if (read != null) {
      _require(modes!.contains(DevicesModulePermissionType.ro));
    }
    if (write != null) {
      _require(modes!.contains(DevicesModulePermissionType.wo));
    }
    if (event != null) {
      _require(modes!.contains(DevicesModulePermissionType.ev));
    }
    final supported = [read, write, event].contains(Evidence.supported);
    final accepts = switch ((channel, category)) {
      (DisplayChannel.screen, DisplayProperty.command) =>
        ScreenCommandValue.contains,
      (DisplayChannel.screen, DisplayProperty.state) =>
        ScreenStateValue.contains,
      (DisplayChannel.button, DisplayProperty.event) =>
        ButtonEventValue.contains,
      (DisplayChannel.indicator, DisplayProperty.colorRed) =>
        IndicatorColorValue.contains,
      (DisplayChannel.battery, DisplayProperty.status) =>
        BatteryStatusValue.contains,
      (DisplayChannel.deviceInformation, DisplayProperty.connectionType) =>
        DeviceInformationConnectionTypeValue.contains,
      _ => null,
    };
    _require(values.isNotEmpty == (supported && accepts != null));
    _require(
      values.length <= 8 &&
          values.toSet().length == values.length &&
          values.every((v) => accepts!(v)),
    );
    _require(
      (brightness != null) ==
          (supported &&
              channel == DisplayChannel.screen &&
              category == DisplayProperty.brightness),
    );
    return {
      'category': category.json,
      if (read != null) 'read': read!.wire,
      if (write != null) 'write': write!.wire,
      if (event != null) 'event': event!.wire,
      if (brightness != null) 'brightness': brightness!.name,
      if (values.isNotEmpty) 'values': List.of(values),
    };
  }
}

class DisplayPeripheral {
  final DisplayChannel category;
  final String? identifier;
  final List<DisplayFunction> properties;
  final bool removed;

  const DisplayPeripheral(this.category, this.properties, {this.identifier})
    : removed = false;
  const DisplayPeripheral.removed(this.category, {this.identifier})
    : properties = const [],
      removed = true;

  Map<String, dynamic> _serialize(bool complete) {
    _require(_catalog.all.contains(category));
    _require(
      _catalog.multiple.contains(category)
          ? identifier != null &&
                RegExp(r'^[a-z][a-z0-9_-]{0,23}$').hasMatch(identifier!)
          : identifier == null,
    );
    if (removed) {
      _require(complete && !_catalog.required.contains(category));
    } else {
      _require(
        properties.isNotEmpty &&
            properties.length <= 8 &&
            properties.map((p) => p.category).toSet().length ==
                properties.length,
      );
      if (category == DisplayChannel.deviceInformation) {
        _require(
          properties.every(
            (p) => const {
              DisplayProperty.firmwareRevision,
              DisplayProperty.hardwareRevision,
              DisplayProperty.connectionType,
              DisplayProperty.linkQuality,
            }.contains(p.category),
          ),
        );
      }
    }
    return {
      'category': category.json,
      if (identifier != null) 'identifier': identifier,
      if (removed)
        'removed': true
      else
        'properties': [for (final p in properties) p._serialize(category)],
    };
  }
}

class HardwareCapabilities {
  final bool complete;
  final List<DisplayPeripheral> channels;

  /// Local discovery state. A timed-out peripheral does not invalidate other evidence.
  final bool retryDiscovery;
  const HardwareCapabilities(
    this.channels, {
    required this.complete,
    this.retryDiscovery = false,
  });
  const HardwareCapabilities.unknown() : this(const [], complete: false);

  Map<String, dynamic> report(
    String displayId,
    String sessionId,
    int sequence,
  ) {
    _require(
      channels.length <= 32 &&
          channels.map((p) => (p.category, p.identifier)).toSet().length ==
              channels.length,
    );
    _require(sequence > 0 && sequence <= 0x7fffffff);
    final payload = {
      'version': 1,
      'display_id': displayId,
      'session_id': sessionId,
      'sequence': sequence,
      'complete': complete,
      'channels': [for (final c in channels) c._serialize(complete)],
    };
    _require(utf8.encode(jsonEncode(payload)).length <= 16 * 1024);
    return payload;
  }
}
