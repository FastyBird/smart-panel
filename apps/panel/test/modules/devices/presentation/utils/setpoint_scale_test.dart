import 'package:fastybird_smart_panel/modules/devices/presentation/utils/setpoint_scale.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  SetpointScale scale(double min, double max, [double? step]) =>
      SetpointScale(min: min, max: max, step: step);

  test('it offers half degrees, or the steps that are none of them', () {
    for (final (step, offered) in [
      (null, 0.5),
      (0.0, 0.5),
      (0.1, 0.5),
      (0.25, 0.5),
      (0.5, 0.5),
      (0.2, 0.2),
      (1.0, 1.0),
    ]) {
      expect(scale(5, 30, step).offered, offered, reason: '$step');
    }
    expect(
      const SetpointScale(min: 5, max: 30, step: 0.5, wanted: 1).offered,
      1,
    );
  });

  test('they are round where the device takes round ones', () {
    for (final (min, step, origin) in [
      (5.0, 0.5, 0.0),
      (16.2, null, 0.0),
      (16.2, 0.1, 0.0),
      (16.2, 0.5, 16.2),
      (16.5, 1.0, 16.5),
      (6.9, 0.3, 0.0),
    ]) {
      expect(scale(min, 30, step).origin, origin, reason: '$min by $step');
    }
  });

  test('a target goes to the closest one the device takes', () {
    for (final (device, celsius, taken) in [
      (scale(16, 30, 1), 22.4, 22.0),
      (scale(16.2, 30.2, 0.5), 22.0, 22.2),
      (scale(16.2, 30.2, 0.1), 22.0, 22.0),
      (scale(16, 30, 0.5), 21.111, 21.0),
      (scale(16, 30), 21.111, 21.1),
      (scale(16.25, 30), 10.0, 16.25),
      (scale(20.21, 20.24), 20.21, 20.21),
      (scale(20.26, 30), 20.26, 20.26),
      // Fine steps are kept, without a hair from counting them.
      (scale(16.00001, 30, 0.00002), 16.00001, 16.00001),
      (scale(16.00001, 30, 0.00002), 16.00003, 16.00003),
      (scale(5.2, 30, 0.1), 5.6, 5.6),
      (scale(20.21, 20.24), 20.24, 20.24),
      (scale(16, 30, 0.5), 10.0, 16.0),
      (scale(16, 30, 0.5), 40.0, 30.0),
      (scale(16, 30), 40.0, 30.0),
    ]) {
      expect(device.taken(celsius), taken, reason: '$celsius');
    }
  });

  test('its last target is on a step', () {
    expect(scale(16, 30.2, 0.5).last, 30.0);
    expect(scale(16, 30.2).last, 30.2);
    expect(scale(20.21, 20.24).last, 20.24);
    // Counting leaves this one a hair under its last step.
    expect(scale(5.2, 8.2, 0.1).last, 8.2);
    expect(scale(20, 20.4, 1).last, 20.0);
  });
}
