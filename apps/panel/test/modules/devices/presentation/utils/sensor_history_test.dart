import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_history.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:flutter_test/flutter_test.dart';

final _now = DateTime.utc(2026, 12, 15, 12);

TimeseriesPoint _at(Duration ago, double value, {String? text}) =>
    TimeseriesPoint(time: _now.subtract(ago), numericValue: value, text: text);

SensorHistory _history(
  List<TimeseriesPoint> points, {
  TimeRange range = TimeRange.oneDay,
  Object? live,
  DateTime? liveSince,
  bool isBinary = false,
  double? held,
  List<TimeseriesPoint> changes = const [],
}) => SensorHistory(
  range: range,
  now: _now,
  points: points,
  live: live,
  liveSince: liveSince,
  isBinary: isBinary,
  held: held,
  changes: changes,
);

void main() {
  group('bars', () {
    test(
      'a value holds until the next one, and none shows before the first',
      () {
        final bars = _history([
          _at(const Duration(hours: 21), 20),
          _at(const Duration(hours: 11), 22),
        ]).bars();

        expect(bars, hasLength(24));
        expect(bars.sublist(0, 3), [null, null, null]);
        expect(bars.sublist(3, 13), everyElement(20));
        expect(bars.sublist(13), everyElement(22));
      },
    );

    test('a bar is the mean by how long each value held in it', () {
      final bars = _history([
        _at(const Duration(hours: 5, minutes: 50), 20),
        _at(const Duration(hours: 5, minutes: 10), 24),
      ]).bars();

      // Known for 50 minutes of that hour: 20 for 40 of them, 24 for 10.
      expect(bars[18], closeTo(20.8, 1e-9));
      expect(bars[19], 24);
    });

    test('the last bar is the live value', () {
      final bars = _history([
        _at(const Duration(hours: 3), 20),
      ], live: 21.5).bars();

      expect(bars[22], 20);
      expect(bars.last, 21.5);
    });

    test('a point from before the hour fills it', () {
      final history = _history([
        _at(const Duration(minutes: 100), 20),
      ], range: TimeRange.oneHour);

      expect(history.isEmpty, isFalse);
      expect(history.bars(), everyElement(20));
      expect(history.lowest, 20);
    });

    test('without points there are none', () {
      final history = _history(const [], live: 21);

      expect(history.isEmpty, isTrue);
      expect(history.lowest, isNull);
      expect(history.average, isNull);
      expect(history.bars(), everyElement(isNull));
    });
  });

  group('heights', () {
    test('a small change of a large value shows', () {
      final heights = SensorHistory.heights([null, 20, 20.5, 21]);

      expect(heights.first, isNull);
      expect(heights[1], 0.25);
      expect(heights[2], closeTo(0.625, 1e-9));
      expect(heights[3], 1);
    });

    test('values near zero are drawn from zero', () {
      expect(SensorHistory.heights([0, 50, 100]), [0.02, 0.5, 1]);
    });

    test('a level below zero still has a bar', () {
      expect(SensorHistory.heights([-10, 0]), [0.25, 1]);
    });

    test('an even history has even bars', () {
      expect(SensorHistory.heights([21, 21]), [0.6, 0.6]);
      expect(SensorHistory.heights([0, 0]), [0.02, 0.02]);
    });
  });

  test('the statistics count the live value as lowest or highest', () {
    final points = [
      _at(const Duration(hours: 3), 20),
      _at(const Duration(hours: 2), 22),
    ];

    expect(_history(points, live: 23.0).highest, 23);
    expect(_history(points, live: 19.0).lowest, 19);
  });

  test('the live value has held since the last, averaged, point', () {
    // 20 and 30 within one bucket, and 30 ever since.
    final history = _history([_at(const Duration(hours: 10), 25)], held: 30);

    expect(history.average, closeTo(30, 1e-3));
    expect(history.hourAgo, 30);
    expect(history.bars()[20], 30);
    // Without points nothing says that it held.
    expect(_history(const [], held: 30).isEmpty, isTrue);
  });

  test('a value held until the live one changed', () {
    // 20 since ten hours ago, and 30 for the last two. The points may have
    // been read before the change or after it.
    final changes = [_at(const Duration(hours: 2), 30)];
    for (final points in [
      [_at(const Duration(hours: 10), 20)],
      [
        _at(const Duration(hours: 10), 20),
        _at(const Duration(hours: 2, seconds: 1), 30),
      ],
    ]) {
      final history = _history(points, held: 20, changes: changes);

      expect(history.average, closeTo(22, 1e-2));
      expect(history.hourAgo, 30);
      expect(history.bars()[20], 20);
      expect(history.bars()[22], 30);
    }
  });

  test('a change reported with an older time still comes last', () {
    final history = _history(
      [_at(const Duration(hours: 5), 20)],
      held: 21,
      changes: [
        _at(const Duration(hours: 6), 22),
        _at(const Duration(hours: 7), 23),
      ],
    );

    expect(history.points.map((p) => p.numericValue), [20, 21, 22, 23]);
    expect(
      history.points.map((p) => p.time.difference(history.points.first.time)),
      [for (var i = 0; i < 4; i++) Duration(microseconds: i)],
    );
    expect(history.hourAgo, 23);
  });

  test('the average counts how long each value held', () {
    final points = [
      _at(const Duration(hours: 30), 20),
      _at(const Duration(hours: 1), 30),
    ];

    // 23 of the 24 hours at 20, and the last one at 30.
    expect(_history(points).average, closeTo((23 * 20 + 30) / 24, 1e-9));
    expect(_history([points.last]).average, 30);
  });

  test('the value an hour ago is the one that held then', () {
    final points = [
      _at(const Duration(hours: 5), 20),
      _at(const Duration(minutes: 30), 22),
    ];

    expect(_history(points).hourAgo, 20);
    expect(_history([points.last]).hourAgo, isNull);
  });

  group('events', () {
    test('only changes count, newest first', () {
      final events = _history(
        [
          _at(const Duration(hours: 4), 0),
          _at(const Duration(hours: 3), 1),
          _at(const Duration(hours: 2), 1),
          _at(const Duration(hours: 1), 0),
        ],
        isBinary: true,
        live: false,
      ).events;

      expect(events.map((e) => e.state), [false, true, false]);
      expect(events.first.time, _now.subtract(const Duration(hours: 1)));
    });

    test('named states keep their names', () {
      final history = _history([
        _at(const Duration(hours: 4), 0, text: 'good'),
        _at(const Duration(hours: 3), 0, text: 'poor'),
      ], live: 'poor');

      expect(history.events.map((e) => e.state), ['poor', 'good']);
      expect(history.since, _now.subtract(const Duration(hours: 3)));
    });

    test('a state named "true" matches the live one', () {
      final history = _history(
        [_at(const Duration(hours: 4), 1, text: 'true')],
        live: 'true',
        liveSince: _now,
      );

      expect(history.events, hasLength(1));
      expect(history.since, _now.subtract(const Duration(hours: 4)));
    });

    test('a change the points do not have yet is the newest', () {
      final since = _now.subtract(const Duration(minutes: 1));
      final history = _history(
        [_at(const Duration(hours: 4), 0)],
        isBinary: true,
        live: true,
        liveSince: since,
      );

      expect(history.events.first.state, true);
      expect(history.since, since);
    });

    test('a state whose change is not known has no since', () {
      final history = _history(
        [_at(const Duration(hours: 4), 0)],
        isBinary: true,
        live: true,
      );

      expect(history.events.single.state, false);
      expect(history.since, isNull);
    });

    test('only a change within the range counts, to the second', () {
      // The day starts 30 s into this minute.
      SensorHistory openedAt(int second) => SensorHistory(
        range: TimeRange.oneDay,
        now: DateTime.utc(2026, 12, 15, 12, 0, 30),
        points: [
          TimeseriesPoint(
            time: DateTime.utc(2026, 12, 14, 11),
            numericValue: 0,
          ),
          TimeseriesPoint(
            time: DateTime.utc(2026, 12, 14, 12, 0, second),
            numericValue: 1,
          ),
        ],
        live: true,
        isBinary: true,
      );

      expect(openedAt(10).events, isEmpty);
      expect(openedAt(10).since, isNull);
      expect(openedAt(40).events.single.state, true);
      expect(openedAt(40).since, DateTime.utc(2026, 12, 14, 12, 0, 40));
    });

    test('a state from before the hour is no event of it', () {
      final history = _history(
        [_at(const Duration(minutes: 90), 1)],
        range: TimeRange.oneHour,
        isBinary: true,
        live: true,
      );

      expect(history.events, isEmpty);
      expect(history.since, isNull);
    });
  });
}
