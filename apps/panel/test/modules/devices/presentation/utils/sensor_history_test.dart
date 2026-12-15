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
  TimeseriesPoint? held,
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

  test('a live value older than the last point does not count', () {
    final points = [
      _at(const Duration(hours: 3), 25),
      _at(const Duration(minutes: 10), 30),
    ];
    SensorHistory reported(Duration ago) =>
        _history(points, live: 20.0, liveSince: _now.subtract(ago));

    final stale = reported(const Duration(minutes: 18));
    expect(stale.bars().last, 30);
    expect(stale.lowest, 25);
    expect(stale.highest, 30);

    final fresh = reported(const Duration(minutes: 2));
    expect(fresh.bars().last, 20);
    expect(fresh.lowest, 20);
  });

  group('the live value', () {
    test('has held since the bucket it changed in', () {
      // 20 and 30 within one bucket, and 30 ever since. It is reported again
      // and again, so its own time says only that it held until then.
      final history = _history([
        _at(const Duration(hours: 10), 25),
      ], held: _at(const Duration(minutes: 5), 30));

      expect(history.points.last.numericValue, 30);
      expect(
        history.points.last.time,
        _now.subtract(const Duration(hours: 9, minutes: 59)),
      );
      expect(history.average, closeTo(30, 0.01));
      expect(history.hourAgo, 30);
      expect(history.bars()[20], 30);
    });

    test('keeps its own time within the bucket', () {
      final changed = _now.subtract(const Duration(minutes: 9, seconds: 20));
      final history = _history([
        _at(const Duration(minutes: 10), 25),
      ], held: TimeseriesPoint(time: changed, numericValue: 30));

      expect(history.points.last.time, changed);
    });

    test('counts from the change when the page saw it', () {
      final history = _history(
        [_at(const Duration(hours: 5), 25)],
        held: _at(const Duration(minutes: 5), 30),
        changes: [_at(const Duration(hours: 2), 30)],
      );

      expect(history.points.last.time, _now.subtract(const Duration(hours: 2)));
      expect(history.average, closeTo((3 * 25 + 2 * 30) / 5, 1e-9));
    });

    test('from before the last bucket is out of date', () {
      final history = _history([
        _at(const Duration(minutes: 10), 25),
      ], held: _at(const Duration(minutes: 11), 20));

      expect(history.points.single.numericValue, 25);
    });

    test('says nothing without points', () {
      final held = _at(const Duration(hours: 2), 30);

      expect(_history(const [], held: held).isEmpty, isTrue);
    });

    test('that the gateway did not store counts from its report', () {
      // Every point of the hour: 10 is the last one stored, and 20 was
      // reported 45 minutes later.
      final history = _history(
        [_at(const Duration(minutes: 50), 10)],
        range: TimeRange.oneHour,
        held: _at(const Duration(minutes: 5), 20),
      );

      expect(history.average, closeTo((45 * 10 + 5 * 20) / 50, 1e-9));
    });

    test('older than the last point of the hour is out of date', () {
      final history = _history(
        [
          _at(const Duration(minutes: 50), 20),
          _at(const Duration(minutes: 40), 30),
        ],
        range: TimeRange.oneHour,
        held: _at(const Duration(minutes: 50), 20),
      );

      expect(history.points.last.numericValue, 30);
      expect(history.points, hasLength(2));
    });
  });

  group('a change of the live value', () {
    test('ends the one before', () {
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
        final history = _history(
          points,
          held: _at(const Duration(hours: 3), 20),
          changes: changes,
        );

        expect(history.average, closeTo(22, 1e-2));
        expect(history.hourAgo, 30);
        expect(history.bars()[20], 20);
        expect(history.bars()[22], 30);
      }
    });

    test('that comes late goes where it belongs', () {
      for (final range in [TimeRange.oneHour, TimeRange.oneDay]) {
        final history = _history(
          [
            _at(const Duration(minutes: 50), 20),
            _at(const Duration(minutes: 30), 25),
          ],
          range: range,
          changes: [
            _at(const Duration(minutes: 40), 30),
            _at(const Duration(minutes: 10), 22),
            _at(const Duration(minutes: 20), 31),
          ],
        );

        expect(history.points.map((p) => p.numericValue), [20, 30, 25, 31, 22]);
      }
    });

    test('ends with a newer report of another value', () {
      // 20 is the live value again since ten minutes ago, at the latest.
      final history = _history(
        [_at(const Duration(hours: 5), 19)],
        held: _at(const Duration(minutes: 10), 20),
        changes: [_at(const Duration(minutes: 30), 30)],
      );

      expect(history.points.map((p) => p.numericValue), [19, 30, 20]);
      expect(history.valueAt(_now.subtract(const Duration(minutes: 5))), 20);
    });

    test('keeps its time beside the average of its bucket', () {
      // The minute two hours ago had 20 and 30: 25 on average, until 30 came
      // after 40 seconds. An hour ago another one did.
      final bucket = _now.subtract(const Duration(hours: 2));
      final changed = bucket.add(const Duration(seconds: 40));
      final history = _history(
        [
          TimeseriesPoint(time: bucket, numericValue: 25),
          _at(const Duration(hours: 1), 40),
        ],
        held: _at(Duration.zero, 40),
        changes: [TimeseriesPoint(time: changed, numericValue: 30)],
      );

      expect(history.points.map((p) => p.numericValue), [25, 30, 40]);
      expect(history.points[1].time, changed);
      expect(history.average, closeTo(35, 0.05));
    });

    test('at the start of a bucket comes after its average', () {
      const ago = Duration(minutes: 10);
      final history = _history([_at(ago, 25)], changes: [_at(ago, 30)]);

      expect(history.points.last.numericValue, 30);
    });

    test('starts a history that has no points', () {
      final history = _history(
        const [],
        held: _at(const Duration(hours: 3), 20),
        changes: [_at(const Duration(hours: 1), 30)],
      );

      expect(history.isEmpty, isFalse);
      expect(history.average, closeTo((2 * 20 + 30) / 3, 1e-9));
    });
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

    test('a live state older than the last change is no event', () {
      // Closed was reported before the sensor opened.
      final history = _history(
        [_at(const Duration(hours: 4), 0), _at(const Duration(minutes: 5), 1)],
        isBinary: true,
        live: false,
        liveSince: _now.subtract(const Duration(minutes: 10)),
      );

      expect(history.events.map((e) => e.state), [true, false]);
      expect(history.events.first.time.minute, 55);
      expect(history.since, isNull);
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
