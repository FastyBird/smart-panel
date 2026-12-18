import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/water_heater.dart';
import 'package:flutter/material.dart';

/// A water heater: the target and the slider that sets it, what the water
/// is at now, and the power in the header.
class WaterHeaterDeviceDetail extends StatelessWidget {
  final WaterHeaterDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const WaterHeaterDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<WaterHeaterDeviceView>(
        device: device,
        config: config,
        onBack: onBack,
        color: ThemeColors.climate,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    WaterHeaterDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels.whereType<HeaterChannelView>().firstOrNull;
    final power = channel?.onProperty;
    final target = channel?.propertyOf(
      DevicesModulePropertyCategory.temperature,
    );
    final reportsOn = channel == null ? null : control.isOn(channel, power);
    // Without a power it is on.
    final isOn = reportsOn ?? power == null;
    final heating =
        isOn &&
        (boolValueOf(
              channel?.propertyOf(DevicesModulePropertyCategory.status),
            ) ??
            false);
    final unit = DisplayUnits.fromLocator().temperature;
    final degrees = UnitConverter.temperatureDegreeSymbol(unit);
    final asked = channel == null ? null : control.number(channel, target);
    final shown = asked == null
        ? null
        : UnitConverter.convertTemperature(asked, unit);
    final water = numberValueOf(
      device.channels
          .where((c) => c.category == DevicesModuleChannelCategory.temperature)
          .firstOrNull
          ?.propertyOf(DevicesModulePropertyCategory.temperature),
    );
    final now = water == null
        ? null
        : l.device_state_now(
            '${_degrees(UnitConverter.convertTemperature(water.toDouble(), unit))}$degrees',
          );
    final targetText = shown == null ? null : '${_degrees(shown)}$degrees';

    return DeviceStateDetailContent(
      line: reportsOn == null && power != null
          ? l.outcome_no_data
          : !isOn
          ? l.on_state_off
          : heating
          ? targetText == null
                ? l.thermostat_state_heating
                : l.thermostat_state_heating_to(targetText)
          : outcomeLine([l.on_state_on, targetText]),
      warnings: DeviceStateRows.warnings(l, device),
      isActive: isOn && channel != null,
      // A heater that has not said whether it is on gets both buttons in the
      // hero: the power button would show it as off.
      power: channel == null || power == null || reportsOn == null
          ? null
          : DeviceStatePower(
              isOn: isOn,
              onTap: power.isWritable
                  ? () => control.set(channel, power, !isOn)
                  : null,
            ),
      hero: DeviceStateHero(
        value: !isOn
            ? reportsOn == null
                  ? l.outcome_no_data
                  : l.on_state_off
            : shown == null
            ? DeviceStateRows.unknown
            : _degrees(shown),
        unit: isOn && shown != null ? degrees : null,
        caption: isOn && shown != null ? l.thermostat_target_label : null,
        isWord: !isOn,
        dimmed: !isOn || shown == null,
        feedback: outcomeLine([now, if (heating) l.thermostat_state_heating]),
        state: channel == null
            ? ControlState.idle
            : worstControlState([
                control.stateOf(channel, power),
                control.stateOf(channel, target),
              ]),
        buttons: [
          if (channel != null &&
              power != null &&
              power.isWritable &&
              reportsOn == null)
            for (final on in const [false, true])
              DeviceStateButton(
                id: on ? 'on' : 'off',
                label: on ? l.on_state_on : l.on_state_off,
                onTap: () => control.set(channel, power, on),
              ),
        ],
        slider: isOn && channel != null && target != null && shown != null
            ? DeviceStateSlider(
                value: shown,
                min: UnitConverter.convertTemperature(
                  channel.minTemperature,
                  unit,
                ).ceilToDouble(),
                max: UnitConverter.convertTemperature(
                  channel.maxTemperature,
                  unit,
                ).floorToDouble(),
                // Whole degrees: the water takes no finer target.
                step: 1,
                label: l.thermostat_target_label,
                format: _degrees,
                onChanged: target.isWritable
                    ? (value) =>
                          control.set(channel, target, _celsius(value, unit))
                    : null,
              )
            : null,
      ),
      sections: [
        DeviceStateSection(
          title: l.thermostat_details,
          rows: DeviceStateRows.readings(l, device),
        ),
      ],
    );
  }

  static String _degrees(double value) => DeviceStateRows.number(value, 1);

  /// [value] in °C, to a tenth.
  static double _celsius(double value, TemperatureUnit unit) =>
      (UnitConverter.temperatureToCelsius(value, unit) * 10).round() / 10;
}
