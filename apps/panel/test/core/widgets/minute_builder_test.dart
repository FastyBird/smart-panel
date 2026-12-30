import 'package:fastybird_smart_panel/core/widgets/minute_builder.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('a sub-millisecond remainder waits for the next timer tick', () {
    expect(
      untilNextMinute(DateTime(2026, 12, 31, 23, 59, 59, 999, 999)),
      const Duration(milliseconds: 1),
    );
  });

  testWidgets(
    'resamples local time at the boundary, on corrections and on wake',
    (tester) async {
      var now = DateTime(2026, 12, 31, 23, 59, 59);
      final samples = <DateTime>[];
      final clock = MinuteBuilder(
        now: () => now,
        builder: (_, time) {
          samples.add(time);
          return const SizedBox.shrink();
        },
      );
      Future<void> show(bool enabled) =>
          tester.pumpWidget(TickerMode(enabled: enabled, child: clock));

      await show(true);
      expect(samples.single, now);
      now = DateTime(2027);
      await tester.pump(const Duration(seconds: 1));
      expect(samples, hasLength(2));
      expect(samples.last, now);
      await tester.pump(const Duration(seconds: 59));
      expect(samples, hasLength(2));

      // The local clock jumped back while the timer was running. The next
      // minute now starts in just two seconds, even in a repeated local hour.
      now = DateTime(2026, 12, 31, 23, 1, 58);
      await tester.pump(const Duration(seconds: 1));
      expect(samples.last, now);
      now = DateTime(2026, 12, 31, 23, 2);
      await tester.pump(const Duration(seconds: 2));
      expect(samples, hasLength(4));
      expect(samples.last, now);

      await show(false);
      samples.clear();
      now = DateTime(2027, 1, 2, 8, 20, 59, 999);
      await tester.pump(const Duration(days: 1));
      expect(samples, isEmpty);
      await show(true);
      expect(samples.single, now);
      now = DateTime(2027, 1, 2, 8, 21);
      await tester.pump(const Duration(milliseconds: 1));
      expect(samples, hasLength(2));
      expect(samples.last, now);
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}
