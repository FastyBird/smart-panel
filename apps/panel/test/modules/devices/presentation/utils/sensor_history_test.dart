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
  List<SensorChange> changes = const [],
}) => SensorHistory(
  range: range,
  now: _now,
  points: SensorHistory.merge(points, changes),
  live: live,
  liveSince: liveSince,
  isBinary: isBinary,
);

/// A change that the page saw, [ago].
SensorChange _changed(Duration ago, double from, double to) => SensorChange(
  from: _at(ago + const Duration(minutes: 1), from),
  to: _at(ago, to),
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

  test('a point that stands for several counts their lowest and highest', () {
    final points = [
      TimeseriesPoint(
        time: _now.subtract(const Duration(hours: 30)),
        numericValue: 50,
        min: 1,
        max: 99,
      ),
      TimeseriesPoint(
        time: _now.subtract(const Duration(hours: 3)),
        numericValue: 20,
        min: 10,
        max: 60,
      ),
    ];
    final history = _history(points, live: 25.0);

    // Those of the point before the range are not in it, only its value.
    expect(history.lowest, 10);
    expect(history.highest, 60);
  });

  group('the live value', () {
    test('that the gateway did not store counts from its report', () {
      // 10 is the last one stored, and 20 was reported 45 minutes later.
      final history = _history(
        [_at(const Duration(minutes: 50), 10)],
        range: TimeRange.oneHour,
        live: 20.0,
        liveSince: _now.subtract(const Duration(minutes: 5)),
      );

      expect(history.average, closeTo((45 * 10 + 5 * 20) / 50, 1e-9));
      expect(history.valueAt(_now), 20);
    });

    test('that is the last one stored has held since then', () {
      // It is reported again and again.
      final history = _history(
        [_at(const Duration(hours: 10), 25), _at(const Duration(hours: 5), 30)],
        live: 30.0,
        liveSince: _now,
      );

      expect(history.average, closeTo(27.5, 1e-9));
    });

    test('older than the last point is out of date', () {
      final history = _history(
        [
          _at(const Duration(minutes: 50), 20),
          _at(const Duration(minutes: 40), 30),
        ],
        range: TimeRange.oneHour,
        live: 20.0,
        liveSince: _now.subtract(const Duration(minutes: 50)),
      );

      expect(history.valueAt(_now), 30);
      expect(history.average, closeTo(28, 1e-9));
    });

    test('says nothing without points', () {
      // That it was there once does not say that it held.
      final history = _history(
        const [],
        live: 30.0,
        liveSince: _now.subtract(const Duration(hours: 2)),
      );

      expect(history.isEmpty, isTrue);
      expect(history.average, isNull);
    });
  });

  group('a change that the page saw', () {
    test('counts once, whether the points have it or not', () {
      // 20 since ten hours ago, and 30 for the last two.
      final changes = [_changed(const Duration(hours: 2), 20, 30)];
      for (final points in [
        [_at(const Duration(hours: 10), 20)],
        [_at(const Duration(hours: 10), 20), _at(const Duration(hours: 2), 30)],
      ]) {
        final history = _history(points, changes: changes);

        expect(history.average, closeTo(22, 1e-9));
        expect(history.hourAgo, 30);
        expect(history.bars()[20], 20);
        expect(history.bars()[22], 30);
      }
    });

    test('goes where it belongs, also when it comes late', () {
      final history = _history(
        [
          _at(const Duration(minutes: 50), 20),
          _at(const Duration(minutes: 30), 25),
        ],
        changes: [
          _changed(const Duration(minutes: 40), 20, 30),
          _changed(const Duration(minutes: 10), 31, 22),
          _changed(const Duration(minutes: 20), 25, 31),
        ],
      );

      expect(history.points.map((p) => p.numericValue), [20, 30, 25, 31, 22]);
    });

    test('keeps the order of those at one time', () {
      const ago = Duration(minutes: 10);
      final history = _history(
        [_at(const Duration(hours: 1), 10)],
        changes: [_changed(ago, 10, 20), _changed(ago, 20, 30)],
      );

      expect(history.points.map((p) => p.numericValue), [10, 20, 30]);
    });

    test('counts once beside a point that stands for its time', () {
      const start = Duration(hours: 5);
      final group = TimeseriesPoint(
        time: _now.subtract(start),
        numericValue: 20,
        until: _now.subtract(const Duration(hours: 4)),
      );
      List<double> values(Duration ago, {bool isKnown = true}) {
        final change = _changed(ago, 10, 30);

        return [
          for (final point in SensorHistory.merge(
            [_at(const Duration(hours: 8), 10), group],
            [change],
            known: {if (isKnown) change},
          ))
            point.numericValue,
        ];
      }

      const second = Duration(seconds: 1);
      expect(values(start), [10, 20]);
      expect(values(const Duration(hours: 4) + second), [10, 20]);
      // The group may not have one that came after it was asked for.
      expect(values(start, isKnown: false), [10, 20, 30]);
      // None of the points stands for these.
      expect(values(start + second), [10, 30, 20]);
      expect(values(const Duration(hours: 4)), [10, 20, 30]);
      expect(values(const Duration(hours: 9)), [10, 30, 10, 20]);
    });

    test('starts a history that has no points', () {
      final history = _history(
        const [],
        changes: [
          SensorChange(
            from: _at(const Duration(hours: 3), 20),
            to: _at(const Duration(hours: 1), 30),
          ),
        ],
      );

      expect(history.isEmpty, isFalse);
      expect(history.average, closeTo((2 * 20 + 30) / 3, 1e-9));

      // With the value before the first one, also when that comes late.
      final late = _history(
        const [],
        changes: [
          _changed(const Duration(hours: 1), 30, 40),
          _changed(const Duration(hours: 2), 20, 30),
        ],
      );
      expect(late.points.map((p) => p.numericValue), [20, 30, 40]);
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
        [
          _at(const Duration(hours: 30), 0, text: 'false'),
          _at(const Duration(hours: 4), 1, text: 'true'),
        ],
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

    test('the first state known is not a change', () {
      // Nothing says how long it was open before.
      final first = _history(
        [_at(const Duration(hours: 4), 1)],
        isBinary: true,
        live: true,
      );
      expect(first.events.single.isFirst, isTrue);
      expect(first.since, isNull);

      final changed = _history(
        [_at(const Duration(hours: 30), 0), _at(const Duration(hours: 4), 1)],
        isBinary: true,
        live: true,
      );
      expect(changed.events.single.isFirst, isFalse);
      expect(changed.since, _now.subtract(const Duration(hours: 4)));
    });

    test('a change the page saw has the state before it', () {
      final opened = _now.subtract(const Duration(hours: 1));
      final change = _changed(const Duration(hours: 1), 0, 1);
      SensorHistory since(SensorChange change) =>
          _history(const [], isBinary: true, live: true, changes: [change]);

      final history = since(change);
      expect(history.events.map((e) => (e.state, e.isFirst)), [
        (true, false),
        (false, true),
      ]);
      expect(history.since, opened);

      // A time before it that is later than its own does not count.
      final late = since(
        SensorChange(from: _at(const Duration(minutes: 5), 0), to: change.to),
      );
      expect(late.points.map((p) => p.time), [opened, opened]);
      expect(late.since, opened);
    });

    test('a change whose state before is no longer stored is one', () {
      // Closed for longer than the gateway keeps it. The gateway has the change
      // with the same time.
      final history = _history(
        [_at(const Duration(hours: 1), 1)],
        isBinary: true,
        live: true,
        changes: [_changed(const Duration(hours: 1), 0, 1)],
      );

      expect(history.events.map((e) => (e.state, e.isFirst)), [
        (true, false),
        (false, true),
      ]);
      expect(history.since, _now.subtract(const Duration(hours: 1)));
    });

    test('the state before a change is the one stored, when there is one', () {
      // The page missed poor.
      final history = _history(
        [
          _at(const Duration(hours: 4), 0, text: 'good'),
          _at(const Duration(hours: 3), 0, text: 'poor'),
        ],
        changes: [
          SensorChange(
            from: _at(const Duration(hours: 4), 0, text: 'good'),
            to: _at(const Duration(hours: 1), 0, text: 'fair'),
          ),
        ],
      );

      expect(history.events.map((e) => e.state), ['fair', 'poor', 'good']);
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
