import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/utils/light_group_control.dart';
import 'package:flutter_test/flutter_test.dart';

LightGroupNumericContract? contract({double? step = 0.25}) =>
    LightGroupNumericContract.fromMetadata(
      DevicesModuleDataType.float,
      NumberListFormatType([0.125, 1.125]),
      step,
    );

void main() {
  test(
    'snaps fractional native values onto an offset common grid without integer narrowing',
    () {
      final fractional = contract()!;
      expect(fractional.target(0.6), 0.625);
      expect(fractional.target(0.125), 0.125);
      expect(fractional.target(1.125), 1.125);
      for (final invalid in [0.124, 1.126, double.nan, double.infinity]) {
        expect(fractional.target(invalid), isNull);
      }
    },
  );
  test('its decimals tell two settings apart', () {
    LightGroupNumericContract of(
      DevicesModuleDataType type,
      List<num> range,
      double? step,
    ) => LightGroupNumericContract.fromMetadata(
      type,
      NumberListFormatType(range),
      step,
    )!;
    const float = DevicesModuleDataType.float;

    expect(of(DevicesModuleDataType.uchar, [0, 100], 1).decimals, 0);
    expect(of(float, [0, 100], 1).decimals, 0);
    expect(of(float, [0, 100], 0.5).decimals, 1);
    // The grid starts at 0.125, so its values need all three.
    expect(contract()!.decimals, 3);
    expect(of(float, [0, 1], 0.000001).decimals, 6);
    expect(of(float, [0, 100], null).decimals, 0);
    expect(of(float, [0, 10], null).decimals, 1);
    expect(of(float, [0, 1], null).decimals, 2);
  });
  test('a setting is not the one beside it', () {
    final fractional = contract()!;
    expect(fractional.isSame(0.625, 0.625), isTrue);
    expect(fractional.isSame(0.6250001, 0.625), isTrue);
    expect(fractional.isSame(0.375, 0.625), isFalse);
    expect(contract(step: 0.000001)!.isSame(1.999999, 2), isFalse);
    expect(contract(step: null)!.isSame(0.61, 0.6), isFalse);
    expect(contract(step: null)!.isSame(0.6000000238, 0.6), isTrue);
  });
  test('refuses an unsupported step', () {
    expect(contract(step: 0), isNull);
  });
  test(
    'supports continuous native float contracts and refuses unrepresentable step precision',
    () {
      expect(contract(step: null)!.target(0.6), 0.6);
      expect(contract(step: 0.0000001), isNull);
    },
  );
}
