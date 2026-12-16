import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  /// Every request: its range, and its bucket.
  late List<({DateTime from, DateTime to, String? bucket})> asked;

  /// What the gateway answers, by request.
  late List<(DateTime, Object?)> Function(
    DateTime from,
    DateTime to,
    String? bucket,
  )
  answer;
  late PropertyTimeseriesService service;

  setUp(() {
    asked = [];
    answer = (_, _, _) => [];
    final dio = Dio()
      ..interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            final query = options.queryParameters;
            final from = DateTime.parse(query['from'] as String);
            final to = DateTime.parse(query['to'] as String);
            final bucket = query['bucket'] as String?;
            asked.add((from: from, to: to, bucket: bucket));
            final List<(DateTime, Object?)> points;
            try {
              points = answer(from, to, bucket);
            } catch (_) {
              handler.reject(DioException(requestOptions: options));
              return;
            }
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {
                  'data': {
                    'points': [
                      for (final (time, value) in points)
                        {'time': time.toIso8601String(), 'value': value},
                    ],
                  },
                },
              ),
            );
          },
        ),
      );
    service = PropertyTimeseriesService(dio: dio);
  });

  Future<PropertyTimeseries?> load(TimeRange range, {bool states = false}) =>
      service.getTimeseries(
        channelId: 'channel',
        propertyId: 'property',
        timeRange: range,
        states: states,
      );

  test('30 days asks for 30 days', () async {
    await load(TimeRange.thirtyDays);

    // The first minutes come on their own, as every point.
    expect(asked[0].to.difference(asked[1].from).inDays, 30);
    expect(asked[0].bucket, '15m');
  });

  test('an hour asks for every point', () async {
    await load(TimeRange.oneHour);

    expect(
      asked.first.to.difference(asked.first.from),
      const Duration(hours: 1),
    );
    expect(asked.first.bucket, isNull);
    expect(asked, hasLength(2), reason: 'the range, and the time before it');
  });

  test('states keep their times to the minute in every period', () async {
    for (final range in [
      TimeRange.oneDay,
      TimeRange.sevenDays,
      TimeRange.thirtyDays,
    ]) {
      asked.clear();
      await load(range, states: true);
      expect(asked.first.bucket, '1m', reason: range.label);
    }
  });

  test('a range starts with the exact value held before it', () async {
    final now = DateTime.now().toUtc();
    final hour = now.subtract(const Duration(hours: 50));
    answer = (from, to, bucket) {
      // The range itself.
      if (bucket == '1m') return [(now.subtract(const Duration(hours: 1)), 22)];
      // Hourly averages before it, then that hour's own points.
      if (bucket == '1h') return [(hour, 19.4)];
      // The start of the range.
      if (from.isAfter(now.subtract(const Duration(hours: 25)))) return [];
      return [
        (hour.add(const Duration(minutes: 5)), 18.8),
        (hour.add(const Duration(minutes: 40)), 20),
      ];
    };
    final history = await load(TimeRange.oneDay);

    expect(history!.points.map((p) => p.numericValue), [20, 22]);
    expect(history.points.first.time, hour.add(const Duration(minutes: 40)));
    expect(asked, hasLength(4));
  });

  test('a range starts with every point, then with whole buckets', () async {
    for (final (range, states, minutes) in [
      (TimeRange.oneDay, true, 1),
      (TimeRange.sevenDays, false, 5),
      (TimeRange.thirtyDays, false, 15),
    ]) {
      asked.clear();
      final history = await load(range, states: states);
      final [buckets, start, before] = asked;
      expect(history!.bucketsFrom!.isAtSameMomentAs(buckets.from), isTrue);
      expect(
        buckets.from.millisecondsSinceEpoch %
            Duration(minutes: minutes).inMilliseconds,
        0,
        reason: range.label,
      );
      expect(buckets.to.difference(start.from), range.duration);
      expect(start.bucket, isNull);
      // Without a gap.
      expect(start.to, buckets.from);
      expect(before.to, start.from);
      // The range moves on until it loads again, after five minutes; and the
      // gateway gives every point of an hour at most.
      final exact = start.to.difference(start.from);
      expect(exact, greaterThan(const Duration(minutes: 9)));
      expect(exact, lessThan(const Duration(hours: 1)));
    }
  });

  test('the start of the range comes with its own times', () async {
    final now = DateTime.now().toUtc();
    final opened = now.subtract(const Duration(hours: 23, minutes: 58));
    answer = (from, to, bucket) =>
        bucket == null && !opened.isBefore(from) && !opened.isAfter(to)
        ? [(opened, true)]
        : bucket == '1m'
        ? [(to, false)]
        : [];
    final history = await load(TimeRange.oneDay, states: true);

    expect(history!.points.map((p) => p.numericValue), [1, 0]);
    expect(history.points.first.time, opened);
  });

  test('no point is lost or comes twice where the parts meet', () async {
    const least = Duration(microseconds: 1);
    late DateTime meet;
    // Both ends of a query count at the gateway.
    answer = (from, to, bucket) {
      // The buckets are asked for first; the rest goes up to them.
      if (bucket == '1m') meet = from;
      return [
        for (final (time, value) in [
          (meet.subtract(least), 1),
          (meet, 2),
          (meet.add(least), 3),
        ])
          if (bucket != '1h' && !time.isBefore(from) && !time.isAfter(to))
            (time, value),
      ];
    };
    final history = await load(TimeRange.oneDay);

    expect(history!.points.map((p) => p.numericValue), [1, 2, 3]);
  });

  test('a point at the very start of the range comes once', () async {
    late DateTime start;
    answer = (from, to, bucket) {
      if (bucket == '1m') start = to.subtract(const Duration(days: 1));
      return [
        for (final (time, value) in [
          (start.subtract(const Duration(minutes: 1)), 1),
          (start, 2),
        ])
          if (!time.isBefore(from) && !time.isAfter(to)) (time, value),
      ];
    };
    final history = await load(TimeRange.oneDay);

    expect(history!.points.map((p) => p.numericValue), [1, 2]);
  });

  test('the value before is found by the end of its hour too', () async {
    // As InfluxDB 2 does it: an hour has the time it ends at, and the last
    // one that of the query.
    for (final ago in [
      const Duration(hours: 50),
      const Duration(hours: 24, seconds: 5),
    ]) {
      final changed = DateTime.now().toUtc().subtract(ago);
      answer = (from, to, bucket) {
        if (changed.isBefore(from) || changed.isAfter(to)) return [];
        if (bucket == null) return [(changed, 20)];
        final width = Duration(minutes: bucket == '1h' ? 60 : 1);
        final end = changed.add(
          width -
              Duration(
                microseconds:
                    changed.microsecondsSinceEpoch % width.inMicroseconds,
              ),
        );
        return [(end.isBefore(to) ? end : to, 19)];
      };
      final history = await load(TimeRange.oneDay);

      expect(history!.points.single.numericValue, 20, reason: '$ago');
      expect(history.points.single.time, changed);
    }
  });

  test('a change just before the range is before it', () async {
    // As the gateway does it: a bucket has the time it starts at.
    final now = DateTime.now().toUtc();
    final opened = now.subtract(const Duration(hours: 24, milliseconds: 500));
    answer = (from, to, bucket) {
      if (opened.isBefore(from) || opened.isAfter(to)) return [];
      final width = switch (bucket) {
        '1m' => const Duration(minutes: 1),
        '1h' => const Duration(hours: 1),
        _ => const Duration(microseconds: 1),
      };
      return [
        (
          opened.subtract(
            Duration(
              microseconds:
                  opened.microsecondsSinceEpoch % width.inMicroseconds,
            ),
          ),
          true,
        ),
      ];
    };
    final history = await load(TimeRange.oneDay, states: true);

    expect(history!.points.single.time, opened);
  });

  test('a failed look at the time before keeps the range', () async {
    answer = (from, to, bucket) => switch (bucket) {
      '1m' => [(to, 22)],
      '1h' => throw StateError('gateway'),
      _ => [],
    };
    final history = await load(TimeRange.oneDay);

    expect(history!.points.single.numericValue, 22);
    expect(history.isComplete, isFalse);

    // That there is none is no failure.
    answer = (from, to, bucket) => bucket == '1m' ? [(to, 22)] : [];
    expect((await load(TimeRange.oneDay))!.isComplete, isTrue);
  });

  test('an average never stands in for the value held before', () async {
    final now = DateTime.now().toUtc();
    final hour = now.subtract(const Duration(hours: 50));
    answer = (from, to, bucket) => switch (bucket) {
      '1h' => [(hour, 15)],
      '1m' => [(to, 22)],
      _ when from.isAfter(now.subtract(const Duration(hours: 25))) => [],
      _ => throw StateError('gateway'),
    };
    final history = await load(TimeRange.oneDay);

    expect(history!.points.single.numericValue, 22);
    expect(history.isComplete, isFalse);
  });

  test('a failed range has no history', () async {
    answer = (from, to, bucket) =>
        bucket == '1m' ? throw StateError('gateway') : [(from, 22)];
    expect(await load(TimeRange.oneDay), isNull);

    // Nor has one whose start failed: a change may be missing.
    answer = (from, to, bucket) =>
        bucket == null ? throw StateError('gateway') : [];
    expect(await load(TimeRange.oneDay), isNull);
  });

  test(
    'reads numbers, yes or no and names, and skips missing values',
    () async {
      answer = (from, to, bucket) => bucket != '1m'
          ? []
          : [
              for (final value in [21.5, 1, 2.0, true, 'False', 'good', null])
                (to, value),
            ];
      final history = await load(TimeRange.oneDay);

      expect(history!.points.map((p) => (p.numericValue, p.text)), [
        (21.5, '21.5'),
        (1, '1'),
        (2, '2'),
        (1, 'true'),
        // As it was sent: a state may be named so.
        (0, 'False'),
        (0, 'good'),
      ]);
    },
  );
}
