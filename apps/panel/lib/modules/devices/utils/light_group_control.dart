import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';

/// Uses the exposed native contract, including decimal grids with a nonzero origin.
class LightGroupNumericContract {
  final double min;
  final double max;
  final double? step;
  final bool integer;
  const LightGroupNumericContract(this.min, this.max, this.step, this.integer);

  static LightGroupNumericContract? fromMetadata(
    DevicesModuleDataType datatype,
    FormatType? format,
    double? declaredStep,
  ) {
    if (format is! NumberListFormatType || format.value.length != 2) {
      return null;
    }
    final min = format.value[0];
    final max = format.value[1];
    final integer = [
      DevicesModuleDataType.char,
      DevicesModuleDataType.uchar,
      DevicesModuleDataType.short,
      DevicesModuleDataType.ushort,
      DevicesModuleDataType.valueInt,
      DevicesModuleDataType.uint,
    ].contains(datatype);
    if (!integer && datatype != DevicesModuleDataType.float) return null;
    final step = declaredStep ?? (integer ? 1.0 : null);
    if (min is! num ||
        max is! num ||
        !min.isFinite ||
        !max.isFinite ||
        min > max ||
        (step != null && (!step.isFinite || step <= 0)) ||
        (integer &&
            (min != min.roundToDouble() ||
                (step != null && step != step.roundToDouble())))) {
      return null;
    }
    if ([min.toDouble(), max.toDouble(), if (step != null) step].any(
      (value) => (value * 1000000 - (value * 1000000).round()).abs() > 0.000001,
    )) {
      return null;
    }
    return LightGroupNumericContract(
      min.toDouble(),
      max.toDouble(),
      step,
      integer,
    );
  }

  /// [value] on the nearest step; null outside the range.
  num? target(double value) {
    if (!value.isFinite || value < min || value > max) {
      return null;
    }
    final grid = step;
    final snapped = grid == null
        ? value
        : double.parse(
            (min + ((value - min) / grid).round() * grid).toStringAsFixed(6),
          );
    if (snapped < min || snapped > max) return null;
    return integer ? snapped.toInt() : snapped;
  }
}
