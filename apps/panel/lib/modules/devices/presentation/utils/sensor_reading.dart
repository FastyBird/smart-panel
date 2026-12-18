import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_number_format.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_data.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';

/// What a sensor channel reads now, and how it is written: the sensor detail
/// and the rows of the other details say it the same way.
class SensorReading {
  SensorReading._();

  static bool isBinary(SensorData sensor) =>
      sensor.isDetection != null ||
      sensor.property?.dataType == DevicesModuleDataType.valueBool;

  /// Whether the sensor has states ("Open", "Good") and not a level.
  static bool isState(SensorData sensor) =>
      isBinary(sensor) ||
      switch (sensor.property?.dataType) {
        DevicesModuleDataType.valueEnum || DevicesModuleDataType.string => true,
        _ => false,
      };

  /// What the sensor reads now: a number, a yes or no, or a state's name.
  /// Null without a valid reading.
  static Object? liveOf(SensorData sensor) {
    final property = sensor.property;
    final value = property?.value;
    if (property == null || value == null) return null;
    if (sensor.isDetection case final detected?) {
      return _isYesOrNo(value) ? detected : null;
    }

    final format =
        sensor.valueFormatter ??
        SensorUtils.valueFormatterForCategory(sensor.channel.category);
    final text = format(property);
    if (text == null) return null;

    return switch (value) {
      BooleanValueType(:final value) when isBinary(sensor) => value,
      NumberValueType(:final value) when !isState(sensor) => value.toDouble(),
      // A named state may be called "True" or "01": it stays the name that was
      // sent, as it does in the history.
      NumberValueType(:final value, :final source) =>
        source ?? TimeseriesPoint.nameOf(value),
      BooleanValueType(:final value, :final source) =>
        source ?? TimeseriesPoint.nameOf(value),
      StringValueType(:final value) => value,
      _ => text,
    };
  }

  /// Whether a detector's [value] says yes or no. A word not known here, such
  /// as "alarm", is neither: it must not read as clear.
  static bool _isYesOrNo(ValueType value) => switch (value) {
    StringValueType(:final value) => const {
      'true',
      'false',
      '1',
      '0',
    }.contains(value),
    _ => true,
  };

  static SensorNumberFormat formatOf(SensorData sensor) =>
      SensorNumberFormat.of(
        sensor.channel.category,
        units: DisplayUnits.fromLocator(),
        unit: sensor.unit,
        property: sensor.property,
      );

  static String stateLabel(
    AppLocalizations l,
    SensorData sensor,
    Object state,
  ) => state is bool
      ? SensorUtils.translateBinaryState(
          l,
          sensor.channel.category,
          state,
          short: false,
        )
      : SensorUtils.translateSensorValue(
          l,
          '$state',
          sensor.channel.category,
          short: false,
        );
}
