import 'dart:math' as math;

import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';

/// How a measured value of one sensor reads: "21.4°", "46 %", "1013 hPa".
///
/// Temperature and pressure follow the display's units. Integrations send
/// pressure in hPa or kPa, so the reading's own unit says which; one in another
/// unit, or without one, is shown as it is.
class SensorNumberFormat {
  const SensorNumberFormat._(this._convert, this._decimals, this.suffix);

  factory SensorNumberFormat.of(
    DevicesModuleChannelCategory category, {
    required DisplayUnits units,
    String? unit,
    ChannelPropertyView? property,
  }) {
    final source = unit?.trim() ?? '';
    final decimals = SensorUtils.scaleForProperty(category, property);

    if (category == DevicesModuleChannelCategory.temperature) {
      return SensorNumberFormat._(
        (value) => UnitConverter.convertTemperature(value, units.temperature),
        // The property's step is in °C: 1 °C is 1.8 °F, which needs a decimal.
        units.temperature == TemperatureUnit.celsius
            ? decimals
            : math.max(decimals, SensorUtils.scaleForCategory(category)),
        '°',
      );
    }
    if (category == DevicesModuleChannelCategory.pressure) {
      final perUnit = switch (source.toLowerCase()) {
        'hpa' || 'mbar' => 1.0,
        'kpa' => 10.0,
        _ => null,
      };
      if (perUnit != null) {
        return SensorNumberFormat._(
          (value) =>
              UnitConverter.convertPressure(value * perUnit, units.pressure),
          UnitConverter.pressureDecimals(units.pressure),
          ' ${UnitConverter.pressureSymbol(units.pressure)}',
        );
      }
    }

    final shown = source == 'lux' ? 'lx' : source;

    return SensorNumberFormat._(
      (value) => value,
      decimals,
      shown.isEmpty ? '' : ' $shown',
    );
  }

  final double Function(double value) _convert;
  final int _decimals;

  /// What follows the number, with the space before it: "°", " %".
  final String suffix;

  /// [value] without its unit: "21.4".
  String number(double value) => _format(_convert(value));

  /// [value] with its unit: "21.4°", "46 %".
  String text(double value) => '${number(value)}$suffix';

  /// How far [to] reads from [from]: null when both read the same.
  ({bool up, String text})? change(double from, double to) {
    final difference = _rounded(_convert(to)) - _rounded(_convert(from));
    final text = _format(difference.abs());
    if (text == _format(0)) return null;

    return (up: difference > 0, text: '$text$suffix');
  }

  double _rounded(double value) =>
      double.parse(value.toStringAsFixed(_decimals));

  String _format(double value) =>
      NumberUtils.formatDecimal(_rounded(value), decimalPlaces: _decimals);
}
