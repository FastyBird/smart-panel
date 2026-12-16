import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  /// The query of every request.
  late List<Map<String, dynamic>> asked;

  /// What the gateway answers to a request for a bucket.
  late Map<String, dynamic> Function(String bucket) answer;
  late PropertyTimeseriesService service;

  setUp(() {
    asked = [];
    final dio = Dio()
      ..interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            asked.add(options.queryParameters);
            try {
              handler.resolve(
                Response(
                  requestOptions: options,
                  statusCode: 200,
                  data: {
                    'data': answer(options.queryParameters['bucket'] as String),
                  },
                ),
              );
            } catch (_) {
              handler.reject(DioException(requestOptions: options));
            }
          },
        ),
      );
    service = PropertyTimeseriesService(dio: dio);
  });

  Map<String, dynamic> point(DateTime time, Object? value) => {
    'time': time.toUtc().toIso8601String(),
    'value': value,
  };

  Map<String, dynamic> data(
    List<Map<String, dynamic>> points, {
    String bucket = 'raw',
    Map<String, dynamic>? previous,
  }) => {'bucket': bucket, 'points': points, 'previous': previous};

  Future<PropertyTimeseries?> load(TimeRange range, {bool states = false}) =>
      service.getTimeseries(
        channelId: 'channel',
        propertyId: 'property',
        timeRange: range,
        states: states,
      );

  test('asks once for every point and the one before the range', () async {
    answer = (_) => data([]);
    for (final range in TimeRange.values) {
      for (final states in [false, true]) {
        asked.clear();
        final history = await load(range, states: states);

        expect(history!.isEmpty, isTrue);
        final query = asked.single;
        expect(query['bucket'], 'raw');
        expect(query['include_previous'], true);
        expect(
          DateTime.parse(
            query['to'] as String,
          ).difference(DateTime.parse(query['from'] as String)),
          range.duration,
        );
      }
    }
  });

  test('a range starts with the value held before it', () async {
    final now = DateTime.now().toUtc();
    final before = now.subtract(const Duration(days: 40));
    final changed = now.subtract(const Duration(hours: 1));
    answer = (_) => data([point(changed, 22)], previous: point(before, 18.8));
    final history = await load(TimeRange.oneDay);

    expect(history!.points.map((p) => (p.time, p.numericValue)), [
      (before, 18.8),
      (changed, 22),
    ]);
    expect(history.points.map((p) => p.until), [null, null]);
  });

  test('a range that did not load has no history', () async {
    answer = (_) => throw StateError('gateway');
    expect(await load(TimeRange.oneDay), isNull);

    // Nor has one in groups of a length that is not known.
    answer = (_) => data([], bucket: '1y');
    expect(await load(TimeRange.oneDay), isNull);
  });

  test(
    'reads numbers, yes or no and names, and skips missing values',
    () async {
      answer = (_) => data([
        for (final value in [21.5, 1, 2.0, true, 'False', 'good', null])
          point(DateTime.now(), value),
      ]);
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

  group('too many points come in groups', () {
    /// The start of the hour before the one [ago].
    DateTime hourAt(Duration ago) {
      final time = DateTime.now().toUtc().subtract(ago);

      return DateTime.utc(time.year, time.month, time.day, time.hour);
    }

    Map<String, dynamic> numbers(
      DateTime time,
      num mean,
      num min,
      num max,
      num last,
    ) => {...point(time, mean), 'min': min, 'max': max, 'last': last};

    test('whose last value holds from their end on', () async {
      final hour = hourAt(const Duration(hours: 10));
      const width = Duration(minutes: 5);
      answer = (_) => data([
        numbers(hour, 20, 10, 30, 30),
        // Right after it, so nothing held in between.
        numbers(hour.add(width), 25, 24, 26, 24),
        // Its mean is what it ended on.
        numbers(hour.add(width * 4), 22, 22, 22, 22),
      ], bucket: '5m');
      final history = await load(TimeRange.oneDay);

      expect(
        history!.points.map(
          (p) => (p.time.difference(hour).inMinutes, p.numericValue),
        ),
        [(0, 20), (5, 25), (10, 24), (20, 22)],
      );
      expect(history.points.map((p) => (p.min, p.max)), [
        (10, 30),
        (24, 26),
        (null, null),
        (22, 22),
      ]);
      expect(history.points.map((p) => p.until?.difference(hour).inMinutes), [
        5,
        10,
        null,
        25,
      ]);
      expect(asked, hasLength(1));
    });

    test('the last of which may not be over yet', () async {
      // The hour under way, and the one before.
      for (final (ago, values) in [
        (Duration.zero, [20]),
        (const Duration(hours: 1), [20, 30]),
      ]) {
        answer = (_) =>
            data([numbers(hourAt(ago), 20, 10, 30, 30)], bucket: '1h');
        final history = await load(TimeRange.thirtyDays);

        expect(history!.points.map((p) => p.numericValue), values);
      }
    });

    test('the first of which starts with the range', () async {
      late DateTime from;
      late DateTime group;
      answer = (_) {
        from = DateTime.parse(asked.last['from'] as String);
        group = DateTime.utc(from.year, from.month, from.day, from.hour);
        return data(
          [numbers(group, 20, 10, 30, 30)],
          bucket: '1h',
          previous: point(from.subtract(const Duration(microseconds: 1)), 5),
        );
      };
      final history = await load(TimeRange.thirtyDays);

      expect(history!.points.map((p) => p.numericValue), [5, 20, 30]);
      expect(history.points[1].time.isAtSameMomentAs(from), isTrue);
      expect(history.points[2].time, group.add(const Duration(hours: 1)));

      // InfluxDB 2 gives it the time the range starts at. It ends as before.
      answer = (_) {
        from = DateTime.parse(asked.last['from'] as String);
        group = DateTime.utc(from.year, from.month, from.day, from.hour);
        return data([numbers(from, 20, 10, 30, 30)], bucket: '1h');
      };
      expect((await load(TimeRange.thirtyDays))!.points.map((p) => p.time), [
        from,
        group.add(const Duration(hours: 1)),
      ]);
    });

    test('of a minute for a state, with the one they end on', () async {
      final hour = hourAt(const Duration(hours: 10));
      answer = (bucket) => data([
        if (bucket == '1m') ...[
          // A yes or no that is sent as a number.
          numbers(hour, 1, 0, 1, 0),
          numbers(hour.add(const Duration(minutes: 1)), 0, 0, 1, 1),
          point(hour.add(const Duration(minutes: 2)), 'good'),
        ] else
          point(hour, 'of an hour'),
      ], bucket: bucket == 'raw' ? '1h' : bucket);
      final history = await load(TimeRange.thirtyDays, states: true);

      expect(asked.map((query) => query['bucket']), ['raw', '1m']);
      expect(asked.map((query) => query['include_previous']), [true, true]);
      expect(asked.last['from'], asked.first['from']);
      expect(history!.points.map((p) => (p.numericValue, p.text)), [
        (0, '0'),
        (1, '1'),
        (0, 'good'),
      ]);
      expect(history.points.map((p) => p.until!.difference(p.time).inMinutes), [
        1,
        1,
        1,
      ]);

      // A short range has groups of a minute anyway.
      asked.clear();
      answer = (_) => data([point(hour, true)], bucket: '1m');
      await load(TimeRange.oneHour, states: true);
      expect(asked, hasLength(1));
    });
  });
}
