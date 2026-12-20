import 'dart:math' as math;

/// The targets a heater or a cooler takes, in °C, and those to offer.
///
/// Its own [step] counts from [min], and the gateway refuses a target that is
/// not on it.
class SetpointScale {
  /// [wanted] is the step to offer where the device takes it.
  const SetpointScale({
    required this.min,
    required this.max,
    double? step,
    this.wanted = 0.5,
  }) : step = step != null && step > 0 ? step : null;

  final double min;
  final double max;

  /// The device's own step; null for one that takes any target.
  final double? step;

  final double wanted;

  /// The step to offer: [wanted], or the device's own where that would not be
  /// on it.
  double get offered {
    final own = step;

    return own == null || _isWhole(wanted / own) ? wanted : own;
  }

  /// Where the offered targets count from: zero, so they are round, or [min]
  /// for a device that takes no round ones.
  double get origin {
    final own = step;

    return own == null || _isWhole(min / own) ? 0 : min;
  }

  /// The highest target the device takes: [max], or its last step before.
  double get last => taken(max);

  /// The target closest to [celsius] that the device takes; for one that
  /// takes any a tenth, or the exact end of its range.
  double taken(double celsius) {
    final own = step;
    if (own == null) {
      if (celsius <= min) return min;
      if (celsius >= max) return max;

      return math.max(min, math.min(max, (celsius * 10).round() / 10));
    }
    final last = ((max - min) / own + 1e-6).floor();
    final steps = ((celsius - min) / own).round();

    // Without the hair that counting in steps leaves, and no coarser.
    return double.parse(
      (min + math.max(0, math.min(steps, last)) * own).toStringAsFixed(10),
    );
  }

  static bool _isWhole(double steps) => (steps - steps.round()).abs() < 1e-6;
}
