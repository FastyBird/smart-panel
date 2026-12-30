import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Offset shift(WidgetTester tester) {
    final transform = tester.widget<Transform>(
      find
          .descendant(
            of: find.byType(BurnInDrift),
            matching: find.byType(Transform),
          )
          .first,
    );
    final translation = transform.transform.getTranslation();

    return Offset(translation.x, translation.y);
  }

  testWidgets('hidden minutes do not advance or multiply the drift timer', (
    tester,
  ) async {
    const amplitude = Offset(3, 2);
    Future<void> show(bool visible) => tester.pumpWidget(
      TickerMode(
        enabled: visible,
        child: const BurnInDrift(amplitude: amplitude, child: SizedBox()),
      ),
    );
    await show(true);
    for (var step = 0; step < 3; step++) {
      await show(false);
      await tester.pump(const Duration(minutes: 10));
      expect(shift(tester), BurnInDrift.offsetAt(step, amplitude));
      await show(true);
      await tester.pump(const Duration(seconds: 59));
      expect(shift(tester), BurnInDrift.offsetAt(step, amplitude));
      await tester.pump(const Duration(seconds: 1));
      expect(shift(tester), BurnInDrift.offsetAt(step + 1, amplitude));
    }
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('moves by a few px every minute and comes back round', (
    tester,
  ) async {
    const amplitude = Offset(7, 5);

    await tester.pumpWidget(
      const Directionality(
        textDirection: TextDirection.ltr,
        child: BurnInDrift(amplitude: amplitude, child: SizedBox()),
      ),
    );

    final seen = <Offset>[shift(tester)];

    for (var minute = 1; minute <= BurnInDrift.path.length; minute++) {
      await tester.pump(const Duration(seconds: 59));
      expect(shift(tester), seen.last, reason: 'still within the minute');

      await tester.pump(const Duration(seconds: 1));
      final now = shift(tester);

      expect(now, isNot(seen.last), reason: 'every minute moves it');
      expect(now.dx.abs(), lessThanOrEqualTo(amplitude.dx));
      expect(now.dy.abs(), lessThanOrEqualTo(amplitude.dy));
      seen.add(now);
    }

    // Eight positions, then the loop starts again.
    expect(seen.last, seen.first);
    expect(seen.toSet(), hasLength(BurnInDrift.path.length));
  });
}
