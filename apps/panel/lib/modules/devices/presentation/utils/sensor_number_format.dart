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
        // The property's step is in °C. It is 1.8 times as large in °F, so
        // the decimals that tell two values apart in °C do so in °F too; one
        // at least, as 1 °C is 1.8 °F.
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
        double convert(double value) =>
            UnitConverter.convertPressure(value * perUnit, units.pressure);
        final step = SensorUtils.stepOf(property);

        return SensorNumberFormat._(
          convert,
          math.max(
            UnitConverter.pressureDecimals(units.pressure),
            step == null ? 0 : _decimalsToTell(convert(step)),
          ),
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

  /// The most decimals a reading can have: a pressure in the thousands is not
  /// known any closer.
  static const int _maxDecimals = 12;

  /// The fewest decimals that tell two values a [step] apart.
  static int _decimalsToTell(double step) {
    var decimals = 0;
    for (
      var unit = 1.0;
      unit > step * (1 + 1e-9) && decimals < _maxDecimals;
      unit /= 10
    ) {
      decimals++;
    }

    return decimals;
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
