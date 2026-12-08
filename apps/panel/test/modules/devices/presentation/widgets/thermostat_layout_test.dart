import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUp(() {
    // One design px is one logical px at DPR 2.
    locator.registerSingleton<ScreenService>(
      ScreenService(screenWidth: 480, screenHeight: 600, pixelRatio: 2),
      dispose: (screen) => screen.dispose(),
    );
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDown(() => locator.reset());

  testWidgets(
    'a compact portrait dial keeps its 150 px floor inside the card',
    (tester) async {
      expect(AppSpacings.scale(ThermostatMetrics.minDial), 150);
      double? dialSize;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightThemeFor(AppAccent.blue),
          home: Align(
            alignment: Alignment.topLeft,
            child: SizedBox(
              width: 240,
              height: 300,
              child: ThermostatLayout(
                sizeClass: ScreenSizeClass.compact,
                square: false,
                // Four rows leave the dial less than its floor.
                controls: const [
                  SizedBox(height: 36),
                  SizedBox(height: 36),
                  SizedBox(height: 36),
                  SizedBox(height: 36),
                ],
                dial: (size) {
                  dialSize = size;
                  return SizedBox.square(dimension: size);
                },
              ),
            ),
          ),
        ),
      );
      expect(dialSize, isNotNull);
      expect(dialSize, greaterThanOrEqualTo(150));
      expect(tester.takeException(), isNull);
    },
  );
}
