import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_number_format.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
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

  test('a change is that of the readings shown', () {
    final format = _format(DevicesModuleChannelCategory.temperature);

    // 20.0° and 20.1°.
    expect(format.change(20.04, 20.06), (up: true, text: '0.1°'));
    // 20.1° and 20.1°, though 0.08 apart.
    expect(format.change(20.06, 20.14), isNull);
  });

  test('a coarse step in °C keeps its decimal in °F', () {
    final property = ChannelPropertyView(
      id: 'p',
      type: 'virtual',
      channel: 'c',
      step: 1,
    );
    SensorNumberFormat format(DisplayUnits units) => SensorNumberFormat.of(
      DevicesModuleChannelCategory.temperature,
      units: units,
      property: property,
    );

    expect(format(DisplayUnits.metric).text(21), '21°');
    expect(format(_imperial).text(21), '69.8°');
  });

  test('two temperatures one step apart read differently in °F', () {
    for (final step in [1.0, 0.5, 0.1, 0.01]) {
      final format = SensorNumberFormat.of(
        DevicesModuleChannelCategory.temperature,
        units: _imperial,
        property: ChannelPropertyView(
          id: 'p',
          type: 'virtual',
          channel: 'c',
          step: step,
        ),
      );
      final shown = {for (var i = 0; i < 100; i++) format.text(20 + i * step)};
      expect(shown, hasLength(100), reason: 'step $step');
    }
  });

  test('a fine pressure step shows, in the unit it is shown in', () {
    SensorNumberFormat format(DisplayUnits units, String unit, double step) =>
        SensorNumberFormat.of(
          DevicesModuleChannelCategory.pressure,
          units: units,
          unit: unit,
          property: ChannelPropertyView(
            id: 'p',
            type: 'virtual',
            channel: 'c',
            step: step,
          ),
        );

    final hPa = format(DisplayUnits.metric, 'hPa', 0.1);
    expect(hPa.text(1013.1), '1,013.1 hPa');
    expect(hPa.change(1013.1, 1013.2)?.text, '0.1 hPa');
    // 0.1 kPa is 1 hPa.
    expect(format(DisplayUnits.metric, 'kPa', 0.1).text(101.3), '1,013 hPa');
    // 0.1 hPa is 0.003 inHg.
    expect(format(_imperial, 'hPa', 0.1).text(1013.1), '29.917 inHg');
    expect(format(_imperial, 'hPa', 1).text(1013), '29.91 inHg');

    // 0.00001 hPa is 0.0000003 inHg: every step still reads differently.
    for (final step in [1e-5, 1e-6, 1e-8]) {
      final fine = format(_imperial, 'hPa', step);
      final shown = {for (var i = 0; i < 100; i++) fine.text(1013 + i * step)};
      expect(shown, hasLength(100), reason: 'step $step');
      expect(fine.change(1013, 1013 + step)?.up, isTrue, reason: 'step $step');
    }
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
