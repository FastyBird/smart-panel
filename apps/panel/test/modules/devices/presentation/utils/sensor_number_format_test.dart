import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_number_format.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/intl.dart';

const _imperial = DisplayUnits(
  numberFormat: NumberFormatSetting.commaDot,
  temperature: TemperatureUnit.fahrenheit,
  windSpeed: WindSpeedUnit.milesPerHour,
  pressure: PressureUnit.inchesOfMercury,
  precipitation: PrecipitationUnit.inches,
  distance: DistanceUnit.miles,
);

SensorNumberFormat _format(
  DevicesModuleChannelCategory category, {
  DisplayUnits units = DisplayUnits.metric,
  String? unit,
}) => SensorNumberFormat.of(category, units: units, unit: unit);

void main() {
  setUp(() => Intl.defaultLocale = 'en_US');

  test('temperature follows the display', () {
    const temperature = DevicesModuleChannelCategory.temperature;

    expect(_format(temperature).text(21.44), '21.4°');
    expect(_format(temperature, units: _imperial).text(20), '68.0°');
    // A difference of 1 °C is 1.8 °F, not 33.8.
    expect(_format(temperature, units: _imperial).change(20, 21)?.text, '1.8°');
  });

  test('pressure reads the same in hPa and kPa', () {
    const pressure = DevicesModuleChannelCategory.pressure;

    expect(_format(pressure, unit: 'hPa').text(1013), '1,013 hPa');
    expect(_format(pressure, unit: 'kPa').text(101.3), '1,013 hPa');
    expect(
      _format(pressure, unit: 'kPa', units: _imperial).text(101.3),
      endsWith(' inHg'),
    );
    expect(_format(pressure, unit: 'bar').text(1), '1.0 bar');
  });

  test('other units follow the number, rounded', () {
    const humidity = DevicesModuleChannelCategory.humidity;

    expect(_format(humidity, unit: '%').text(45.9), '46 %');
    expect(
      _format(DevicesModuleChannelCategory.illuminance, unit: 'lux').text(12),
      '12 lx',
    );
    expect(_format(humidity, unit: '%').change(46, 43), (
      up: false,
      text: '3 %',
    ));
    expect(_format(humidity, unit: '%').change(46, 46.3), isNull);
  });
}
