import 'dart:math' as math;

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:flutter/widgets.dart';

/// What a water heater and a heating unit share: the target and the slider
/// that sets it, what it is at now, and the power.
class HeaterDetail {
  HeaterDetail._();

  /// The content of [device]'s detail with its own [sections]. The slider
  /// goes in half degrees, or [inWholeDegrees].
  static DeviceStateDetailContent content(
    BuildContext context,
    DeviceView device,
    DeviceStateControl control, {
    required bool inWholeDegrees,
    required List<DeviceStateSection> sections,
  }) {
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
    // °F are finer, so whole ones do for any heater.
    final whole = inWholeDegrees || unit == TemperatureUnit.fahrenheit;
    final step = unit == TemperatureUnit.fahrenheit
        ? 1.0
        : _step(target, whole ? 1 : 0.5);
    String text(double value) => whole
        ? DeviceStateRows.number(value, 1)
        : NumberUtils.formatDecimal(value, decimalPlaces: 1);
    final asked = channel == null ? null : control.number(channel, target);
    final shown = asked == null
        ? null
        : UnitConverter.convertTemperature(asked, unit);
    final around = numberValueOf(
      device.channels
          .where((c) => c.category == DevicesModuleChannelCategory.temperature)
          .firstOrNull
          ?.propertyOf(DevicesModulePropertyCategory.temperature),
    );
    final now = around == null
        ? null
        : l.device_state_now(
            '${text(UnitConverter.convertTemperature(around.toDouble(), unit))}$degrees',
          );
    final targetText = shown == null ? null : '${text(shown)}$degrees';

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
            : text(shown),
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
                min: _start(channel, target, unit, step),
                max: UnitConverter.convertTemperature(
                  channel.maxTemperature,
                  unit,
                ),
                step: step,
                label: l.thermostat_target_label,
                // What is sent, which in °F is seldom a whole degree.
                format: (value) => text(
                  UnitConverter.convertTemperature(
                    _celsius(value, unit, channel, target),
                    unit,
                  ),
                ),
                onChanged: target.isWritable
                    ? (value) => control.set(
                        channel,
                        target,
                        _celsius(value, unit, channel, target),
                      )
                    : null,
              )
            : null,
      ),
      sections: sections,
    );
  }

  /// The slider's step in °C: [wanted], or the heater's own where that would
  /// not be on it.
  static double _step(ChannelPropertyView? target, double wanted) {
    final step = target?.step ?? 0;

    return step <= 0 || _isWhole(wanted / step) ? wanted : step;
  }

  /// Where the slider starts: on a round value the heater takes, else at the
  /// start of its range, which its own steps count from.
  static double _start(
    HeaterChannelView channel,
    ChannelPropertyView target,
    TemperatureUnit unit,
    double step,
  ) {
    final min = UnitConverter.convertTemperature(channel.minTemperature, unit);
    final round = (min / step - 1e-6).ceil() * step;
    final own = target.step ?? 0;
    if (own <= 0) return round;
    final celsius = UnitConverter.temperatureToCelsius(round, unit);

    return _isWhole((celsius - channel.minTemperature) / own) ? round : min;
  }

  static bool _isWhole(double steps) => (steps - steps.round()).abs() < 1e-6;

  /// [value] in °C, on a step of [target] that [channel] takes, else to a
  /// tenth.
  static double _celsius(
    double value,
    TemperatureUnit unit,
    HeaterChannelView channel,
    ChannelPropertyView target,
  ) {
    final celsius = UnitConverter.temperatureToCelsius(value, unit);
    final step = target.step ?? 0;
    if (step <= 0) return (celsius * 10).round() / 10;
    final min = channel.minTemperature;
    final last = ((channel.maxTemperature - min) / step + 1e-6).floor();
    final steps = ((celsius - min) / step).round();

    return double.parse(
      (min + math.max(0, math.min(steps, last)) * step).toStringAsFixed(4),
    );
  }
}
