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

    expect(asked.first.to.difference(asked.first.from).inDays, 30);
    expect(asked.first.bucket, '15m');
  });

  test('an hour asks for every point', () async {
    await load(TimeRange.oneHour);

    expect(
      asked.first.to.difference(asked.first.from),
      const Duration(hours: 1),
    );
    expect(asked.first.bucket, isNull);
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
      if (to.difference(from).inDays == 1) {
        return [(now.subtract(const Duration(hours: 1)), 22)];
      }
      // Hourly averages before it, then that hour's own points.
      return bucket == '1h'
          ? [(hour, 19.4)]
          : [
              (hour.add(const Duration(minutes: 5)), 18.8),
              (hour.add(const Duration(minutes: 40)), 20),
            ];
    };
    final history = await load(TimeRange.oneDay);

    expect(history!.points.map((p) => p.numericValue), [20, 22]);
    expect(history.points.first.time, hour.add(const Duration(minutes: 40)));
    expect(asked, hasLength(3));
  });

  test('a range starts with a whole bucket, and before it is before', () async {
    for (final (range, states, minutes) in [
      (TimeRange.oneDay, true, 1),
      (TimeRange.sevenDays, false, 5),
      (TimeRange.thirtyDays, false, 15),
    ]) {
      asked.clear();
      await load(range, states: states);
      final from = asked.first.from;
      expect(
        from.millisecondsSinceEpoch % Duration(minutes: minutes).inMilliseconds,
        0,
        reason: range.label,
      );
      expect(asked.last.to.isBefore(from), isTrue, reason: range.label);
    }
  });

  test('a failed look at the time before keeps the range', () async {
    answer = (from, to, bucket) => to.difference(from).inDays == 1
        ? [(to, 22)]
        : throw StateError('gateway');

    expect((await load(TimeRange.oneDay))!.points.single.numericValue, 22);
  });

  test('an average never stands in for the value held before', () async {
    final hour = DateTime.now().toUtc().subtract(const Duration(hours: 50));
    answer = (from, to, bucket) => bucket == '1h'
        ? [(hour, 15)]
        : to.difference(from).inDays == 1
        ? [(to, 22)]
        : throw StateError('gateway');

    expect((await load(TimeRange.oneDay))!.points.single.numericValue, 22);
  });

  test('a failed range has no history', () async {
    answer = (from, to, bucket) => to.difference(from).inDays == 1
        ? throw StateError('gateway')
        : [(from, 22)];

    expect(await load(TimeRange.oneDay), isNull);
  });

  test(
    'reads numbers, yes or no and names, and skips missing values',
    () async {
      answer = (from, to, _) => to.difference(from).inDays != 1
          ? []
          : [
              for (final value in [21.5, true, 'False', 'good', null])
                (to, value),
            ];
      final history = await load(TimeRange.oneDay);

      expect(history!.points.map((p) => (p.numericValue, p.text)), [
        (21.5, null),
        (1, null),
        (0, 'false'),
        (0, 'good'),
      ]);
    },
  );
}
