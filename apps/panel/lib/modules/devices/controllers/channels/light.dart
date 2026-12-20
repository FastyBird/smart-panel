import 'dart:ui';

import 'package:fastybird_smart_panel/core/utils/color.dart';
import 'package:fastybird_smart_panel/modules/devices/controllers/channels/error_callback.dart';
import 'package:fastybird_smart_panel/modules/devices/models/control_state.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/light.dart';

/// Controller for light channel with optimistic UI support.
///
/// Wraps [LightChannelView] and provides:
/// - Optimistic-aware getters that return desired values when commands are pending
/// - Command methods that manage the optimistic UI state machine
/// - Group API for color properties (RGB/HSV)
/// - Error handling with automatic state rollback
class LightChannelController {
  final String deviceId;
  final LightChannelView channel;
  final DeviceControlStateService _controlState;
  final DevicesService _devicesService;
  final ControllerErrorCallback? _onError;
  final bool compositeGroup;

  /// Group ID for color properties (RGB or HSV).
  static const String colorGroupId = 'color';

  LightChannelController({
    required this.deviceId,
    required this.channel,
    required DeviceControlStateService controlState,
    required DevicesService devicesService,
    ControllerErrorCallback? onError,
    this.compositeGroup = false,
  })  : _controlState = controlState,
        _devicesService = devicesService,
        _onError = onError;

  // ===========================================================================
  // OPTIMISTIC-AWARE GETTERS
  // ===========================================================================

  /// Whether the light is on (optimistic-aware).
  bool get isOn {
    if (_controlState.isLocked(deviceId, channel.id, channel.onProp.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, channel.onProp.id)
              as bool?;
      if (value != null) return value;
    }
    return channel.on;
  }

  /// Brightness level (optimistic-aware, supports group API).
  int get brightness {
    // First check group API (used by setColorHSV)
    final groupValue = _controlState.getGroupPropertyValue(
      deviceId,
      colorGroupId,
      channel.id,
      channel.brightnessProp?.id ?? '',
    );
    if (groupValue is num) return groupValue.toInt();

    // Then check single property API
    final prop = channel.brightnessProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toInt();
    }
    return channel.brightness;
  }

  /// Color white level (optimistic-aware).
  int get colorWhite {
    final prop = channel.colorWhiteProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toInt();
    }
    return channel.colorWhite;
  }

  /// Red color component (optimistic-aware, supports group API).
  int get colorRed {
    // First check group API
    final groupValue = _controlState.getGroupPropertyValue(
      deviceId,
      colorGroupId,
      channel.id,
      channel.colorRedProp?.id ?? '',
    );
    if (groupValue is num) return groupValue.toInt();

    // Then check single property API
    final prop = channel.colorRedProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toInt();
    }
    return channel.colorRed;
  }

  /// Green color component (optimistic-aware, supports group API).
  int get colorGreen {
    // First check group API
    final groupValue = _controlState.getGroupPropertyValue(
      deviceId,
      colorGroupId,
      channel.id,
      channel.colorGreenProp?.id ?? '',
    );
    if (groupValue is num) return groupValue.toInt();

    // Then check single property API
    final prop = channel.colorGreenProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toInt();
    }
    return channel.colorGreen;
  }

  /// Blue color component (optimistic-aware, supports group API).
  int get colorBlue {
    // First check group API
    final groupValue = _controlState.getGroupPropertyValue(
      deviceId,
      colorGroupId,
      channel.id,
      channel.colorBlueProp?.id ?? '',
    );
    if (groupValue is num) return groupValue.toInt();

    // Then check single property API
    final prop = channel.colorBlueProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toInt();
    }
    return channel.colorBlue;
  }

  /// Hue value (optimistic-aware, supports group API).
  double get hue {
    // First check group API
    final groupValue = _controlState.getGroupPropertyValue(
      deviceId,
      colorGroupId,
      channel.id,
      channel.hueProp?.id ?? '',
    );
    if (groupValue is num) return groupValue.toDouble();

    // Then check single property API
    final prop = channel.hueProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toDouble();
    }
    return channel.hue;
  }

  /// Saturation value (optimistic-aware, supports group API).
  int get saturation {
    // First check group API
    final groupValue = _controlState.getGroupPropertyValue(
      deviceId,
      colorGroupId,
      channel.id,
      channel.saturationProp?.id ?? '',
    );
    if (groupValue is num) return groupValue.toInt();

    // Then check single property API
    final prop = channel.saturationProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toInt();
    }
    return channel.saturation;
  }

  /// Color temperature in Kelvin (optimistic-aware).
  int get colorTemperature {
    final prop = channel.temperatureProp;
    if (prop != null &&
        _controlState.isLocked(deviceId, channel.id, prop.id)) {
      final value =
          _controlState.getDesiredValue(deviceId, channel.id, prop.id);
      if (value is num) return value.toInt();
    }
    // Get from property value
    final propValue = prop?.value;
    if (propValue is NumberValueType) {
      return propValue.value.toInt();
    }
    return 4000; // Default neutral white
  }

  /// Current color (optimistic-aware, supports both RGB and HSV).
  Color get color {
    if (_controlState.isGroupLocked(deviceId, colorGroupId) ||
        _isAnyColorPropertyLocked()) {
      // Build color from optimistic values
      if (channel.hasColorRed &&
          channel.hasColorGreen &&
          channel.hasColorBlue) {
        return ColorUtils.fromRGB(colorRed, colorGreen, colorBlue);
      } else if (channel.hasHue && channel.hasSaturation) {
        return ColorUtils.fromHSV(
          hue,
          saturation.toDouble(),
          brightness.toDouble(),
        );
      }
    }
    return channel.color;
  }

  // ===========================================================================
  // PASSTHROUGH GETTERS
  // ===========================================================================

  bool get hasBrightness => channel.hasBrightness;
  int get minBrightness => channel.minBrightness;
  int get maxBrightness => channel.maxBrightness;
  bool get hasColor => channel.hasColor;
  bool get hasColorWhite => channel.hasColorWhite;
  int get minColorWhite => channel.minColorWhite;
  int get maxColorWhite => channel.maxColorWhite;
  bool get hasColorRed => channel.hasColorRed;
  int get minColorRed => channel.minColorRed;
  int get maxColorRed => channel.maxColorRed;
  bool get hasColorGreen => channel.hasColorGreen;
  int get minColorGreen => channel.minColorGreen;
  int get maxColorGreen => channel.maxColorGreen;
  bool get hasColorBlue => channel.hasColorBlue;
  int get minColorBlue => channel.minColorBlue;
  int get maxColorBlue => channel.maxColorBlue;
  bool get hasHue => channel.hasHue;
  double get minHue => channel.minHue;
  double get maxHue => channel.maxHue;
  bool get hasSaturation => channel.hasSaturation;
  int get minSaturation => channel.minSaturation;
  int get maxSaturation => channel.maxSaturation;
  bool get hasTemperature => channel.hasTemperature;
  Color get temperature => channel.temperature;

  // ===========================================================================
  // COMMANDS
  // ===========================================================================

  /// Set power state with optimistic UI.
  void setPower(bool value) {
    final prop = channel.onProp;
    _runPropertyCommand(prop.id, value, 'Failed to set power');
  }

  /// Toggle power state with optimistic UI.
  void togglePower() {
    setPower(!isOn);
  }

  /// Set brightness with optimistic UI.
  void setBrightness(int value) {
    final prop = channel.brightnessProp;
    if (prop == null) return;

    _runPropertyCommand(prop.id, value, 'Failed to set brightness');
  }

  /// Set color white level with optimistic UI.
  void setColorWhite(int value) {
    final prop = channel.colorWhiteProp;
    if (prop == null) return;

    _runPropertyCommand(prop.id, value, 'Failed to set color white');
  }

  /// Set color temperature in Kelvin with optimistic UI.
  void setColorTemperature(int value) {
    final prop = channel.temperatureProp;
    if (prop == null) return;

    _runPropertyCommand(prop.id, value, 'Failed to set color temperature');
  }

  /// Set RGB color with optimistic UI using group API.
  void setColorRGB(int red, int green, int blue) {
    final redProp = channel.colorRedProp;
    final greenProp = channel.colorGreenProp;
    final blueProp = channel.colorBlueProp;

    if (redProp == null || greenProp == null || blueProp == null) return;

    if (compositeGroup) {
      _runComposite([(redProp.id, red), (greenProp.id, green), (blueProp.id, blue)]);
      return;
    }

    _controlState.setGroupPending(
      deviceId,
      colorGroupId,
      [
        PropertyConfig(
          channelId: channel.id,
          propertyId: redProp.id,
          desiredValue: red,
        ),
        PropertyConfig(
          channelId: channel.id,
          propertyId: greenProp.id,
          desiredValue: green,
        ),
        PropertyConfig(
          channelId: channel.id,
          propertyId: blueProp.id,
          desiredValue: blue,
        ),
      ],
    );
    final commandGeneration =
        _controlState.getGroupState(deviceId, colorGroupId)?.generation;

    Future.wait([
      _devicesService.setPropertyValue(redProp.id, red),
      _devicesService.setPropertyValue(greenProp.id, green),
      _devicesService.setPropertyValue(blueProp.id, blue),
    ]).then((results) {
      if (!_isCurrentGroupGeneration(commandGeneration)) return;
      if (results.every((success) => success)) {
        _controlState.setGroupSettling(deviceId, colorGroupId);
      } else {
        _controlState.clearGroup(deviceId, colorGroupId);
        _onError?.call(redProp.id, Exception('Failed to set RGB color'));
      }
    }).catchError((error) {
      if (!_isCurrentGroupGeneration(commandGeneration)) return;
      _controlState.clearGroup(deviceId, colorGroupId);
      _onError?.call(redProp.id, error);
    });
  }

  /// Set HSV color with optimistic UI using group API.
  void setColorHSV(double hue, int saturation, int brightness) {
    final hueProp = channel.hueProp;
    final satProp = channel.saturationProp;
    final brightProp = channel.brightnessProp;

    final List<PropertyConfig> properties = [];
    String? firstPropId;

    if (hueProp != null) {
      firstPropId ??= hueProp.id;
      properties.add(PropertyConfig(
        channelId: channel.id,
        propertyId: hueProp.id,
        desiredValue: hue,
      ));
    }

    if (satProp != null) {
      firstPropId ??= satProp.id;
      properties.add(PropertyConfig(
        channelId: channel.id,
        propertyId: satProp.id,
        desiredValue: saturation,
      ));
    }

    if (brightProp != null) {
      firstPropId ??= brightProp.id;
      properties.add(PropertyConfig(
        channelId: channel.id,
        propertyId: brightProp.id,
        desiredValue: brightness,
      ));
    }

    if (properties.isEmpty) return;

    if (compositeGroup) {
      _runComposite([
        if (hueProp != null) (hueProp.id, hue),
        if (satProp != null) (satProp.id, saturation),
        if (brightProp != null) (brightProp.id, brightness),
      ]);
      return;
    }

    // 1. Set pending state FIRST (before starting API calls)
    _controlState.setGroupPending(deviceId, colorGroupId, properties);
    final commandGeneration =
        _controlState.getGroupState(deviceId, colorGroupId)?.generation;

    // 2. Start API calls AFTER pending state is set
    final futures = <Future<bool>>[];
    if (hueProp != null) {
      futures.add(_devicesService.setPropertyValue(hueProp.id, hue));
    }
    if (satProp != null) {
      futures.add(_devicesService.setPropertyValue(satProp.id, saturation));
    }
    if (brightProp != null) {
      futures.add(_devicesService.setPropertyValue(brightProp.id, brightness));
    }

    Future.wait(futures).then((results) {
      if (!_isCurrentGroupGeneration(commandGeneration)) return;
      if (results.every((success) => success)) {
        _controlState.setGroupSettling(deviceId, colorGroupId);
      } else {
        _controlState.clearGroup(deviceId, colorGroupId);
        _onError?.call(firstPropId!, Exception('Failed to set HSV color'));
      }
    }).catchError((error) {
      if (!_isCurrentGroupGeneration(commandGeneration)) return;
      _controlState.clearGroup(deviceId, colorGroupId);
      _onError?.call(firstPropId!, error);
    });
  }

  /// Set color from Color object with optimistic UI.
  void setColor(Color value) {
    if (channel.hasColorRed &&
        channel.hasColorGreen &&
        channel.hasColorBlue) {
      // Convert normalized 0.0-1.0 values to 0-255 integers
      setColorRGB(
        (value.r * 255).round(),
        (value.g * 255).round(),
        (value.b * 255).round(),
      );
    } else if (channel.hasHue && channel.hasSaturation) {
      final hsv = ColorUtils.toHSV(value);
      setColorHSV(hsv.hue, hsv.saturation.toInt(), hsv.value.toInt());
    }
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  void _runPropertyCommand(
    String propertyId,
    dynamic value,
    String failureMessage,
  ) {
    if (compositeGroup) {
      _runComposite([(propertyId, value)]);
      return;
    }
    _controlState.setPending(deviceId, channel.id, propertyId, value);
    final commandGeneration = _controlState
        .getState(deviceId, channel.id, propertyId)
        ?.generation;

    _devicesService.setPropertyValue(propertyId, value).then((success) {
      if (!_isCurrentPropertyGeneration(propertyId, commandGeneration)) return;
      if (success) {
        _controlState.setSettling(deviceId, channel.id, propertyId);
      } else {
        _controlState.clear(deviceId, channel.id, propertyId);
        _onError?.call(propertyId, Exception(failureMessage));
      }
    }).catchError((error) {
      if (!_isCurrentPropertyGeneration(propertyId, commandGeneration)) return;
      _controlState.clear(deviceId, channel.id, propertyId);
      _onError?.call(propertyId, error);
    });
  }

  void _runComposite(List<(String, dynamic)> values) {
    if (values.isEmpty) return;
    _devicesService.setCompositeProperties(
      deviceId: deviceId,
      properties: values.map((entry) => PropertyCommandItem(
        deviceId: deviceId,
        channelId: channel.id,
        propertyId: entry.$1,
        value: entry.$2,
      )).toList(),
    ).then((outcome) {
      if (!outcome.confirmed) {
        _onError?.call(values.first.$1, StateError('Composite command ${outcome.status}'));
      }
    }).catchError((Object error) {
      _onError?.call(values.first.$1, error);
    });
  }

  bool _isCurrentPropertyGeneration(
    String propertyId,
    Object? commandGeneration,
  ) {
    return commandGeneration != null &&
        identical(
          _controlState
              .getState(deviceId, channel.id, propertyId)
              ?.generation,
          commandGeneration,
        );
  }

  bool _isCurrentGroupGeneration(Object? commandGeneration) {
    return commandGeneration != null &&
        identical(
          _controlState.getGroupState(deviceId, colorGroupId)?.generation,
          commandGeneration,
        );
  }

  bool _isAnyColorPropertyLocked() {
    final redProp = channel.colorRedProp;
    final greenProp = channel.colorGreenProp;
    final blueProp = channel.colorBlueProp;
    final hueProp = channel.hueProp;
    final satProp = channel.saturationProp;

    return (redProp != null &&
            _controlState.isLocked(deviceId, channel.id, redProp.id)) ||
        (greenProp != null &&
            _controlState.isLocked(deviceId, channel.id, greenProp.id)) ||
        (blueProp != null &&
            _controlState.isLocked(deviceId, channel.id, blueProp.id)) ||
        (hueProp != null &&
            _controlState.isLocked(deviceId, channel.id, hueProp.id)) ||
        (satProp != null &&
            _controlState.isLocked(deviceId, channel.id, satProp.id));
  }
}
