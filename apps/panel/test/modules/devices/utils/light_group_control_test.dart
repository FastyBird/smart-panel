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
