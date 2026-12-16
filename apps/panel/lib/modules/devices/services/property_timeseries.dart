import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

enum TimeRange {
  oneHour('1h'),
  sixHours('6h'),
  twelveHours('12h'),
  oneDay('24h'),
  sevenDays('7d'),
  thirtyDays('30d');

  final String label;
  const TimeRange(this.label);

  Duration get duration {
    switch (this) {
      case TimeRange.oneHour:
        return const Duration(hours: 1);
      case TimeRange.sixHours:
        return const Duration(hours: 6);
      case TimeRange.twelveHours:
        return const Duration(hours: 12);
      case TimeRange.oneDay:
        return const Duration(hours: 24);
      case TimeRange.sevenDays:
        return const Duration(days: 7);
      case TimeRange.thirtyDays:
        return const Duration(days: 30);
    }
  }

  /// How the gateway groups the points of a level; null for none: up to an
  /// hour it returns every point.
  ///
  /// A group is the average of its values, also when the last of them held
  /// long after it. So the groups are as short as the number of points
  /// allows: at most about 3,000.
  String? get bucket {
    switch (this) {
      case TimeRange.oneHour:
        return null;
      case TimeRange.sixHours:
      case TimeRange.twelveHours:
      case TimeRange.oneDay:
        return '1m';
      case TimeRange.sevenDays:
        return '5m';
      case TimeRange.thirtyDays:
        return '15m';
    }
  }

  /// The same for a state (open, detected). A bucket has the time it starts
  /// at and the last state in it, so one minute keeps the changes apart and
  /// their times true to the minute.
  String? get stateBucket => bucket == null ? null : '1m';

  /// How long a [bucket] is; null without one.
  static Duration? widthOf(String? bucket) => switch (bucket) {
        '1m' => const Duration(minutes: 1),
        '5m' => const Duration(minutes: 5),
        '15m' => const Duration(minutes: 15),
        _ => null,
      };
}

class TimeseriesPoint {
  final DateTime time;
  final double numericValue;

  /// The value as the name of a state ("good", "low", "1"), see [nameOf]; null
  /// when only the number counts.
  final String? text;

  TimeseriesPoint({
    required this.time,
    required this.numericValue,
    this.text,
  });

  /// How a state reads that was sent as [value]: a number and a yes or no have
  /// one name, whether they come from the history or live.
  static String nameOf(Object value) =>
      '$value'.replaceFirst(RegExp(r'\.0$'), '');

  /// Null for a point without a value.
  static TimeseriesPoint? fromJson(Map<String, dynamic> json) {
    final time = DateTime.tryParse('${json['time']}');
    if (time == null) return null;

    return switch (json['value']) {
      final num value => TimeseriesPoint(
        time: time,
        numericValue: value.toDouble(),
        text: nameOf(value),
      ),
      final bool value => TimeseriesPoint(
        time: time,
        numericValue: value ? 1 : 0,
        text: nameOf(value),
      ),
      final String value => TimeseriesPoint(
        time: time,
        numericValue: switch (value.toLowerCase()) {
          'true' => 1,
          'false' => 0,
          _ => double.tryParse(value) ?? 0,
        },
        text: value,
      ),
      _ => null,
    };
  }
}

class PropertyTimeseries {
  final List<TimeseriesPoint> points;

  /// Whether it is known what the range starts with: false when the value from
  /// before it did not load.
  final bool isComplete;

  /// Where the first bucket starts: the [points] before it are single values
  /// with their own times. Null when there is no such start.
  final DateTime? bucketsFrom;

  PropertyTimeseries({
    required this.points,
    this.isComplete = true,
    this.bucketsFrom,
  });

  bool get isEmpty => points.isEmpty;
  bool get isNotEmpty => points.isNotEmpty;

  double get minValue {
    if (points.isEmpty) return 0;
    return points.map((p) => p.numericValue).reduce((a, b) => a < b ? a : b);
  }

  double get maxValue {
    if (points.isEmpty) return 0;
    return points.map((p) => p.numericValue).reduce((a, b) => a > b ? a : b);
  }

  double get avgValue {
    if (points.isEmpty) return 0;
    return points.map((p) => p.numericValue).reduce((a, b) => a + b) /
        points.length;
  }
}

class PropertyTimeseriesService {
  final Dio _dio;

  PropertyTimeseriesService({required Dio dio}) : _dio = dio;

  /// How far back the value a range starts with is looked for.
  static const Duration _previousWindow = Duration(days: 30);

  /// How much of the start of a range comes as every point, at least. The
  /// start moves on until the history loads again, which an open page does
  /// every five minutes.
  static const Duration _exactStart = Duration(minutes: 10);

  /// The values of [propertyId] over [timeRange], or null when they did not
  /// load. Set [states] for a state, to keep its changes apart.
  ///
  /// The gateway stores a value only when it changes, so the one the range
  /// starts with comes first, with its own earlier time.
  ///
  /// A bucket has the time it starts at, so one across the start of the range
  /// would mix what came before it with what came after. The buckets start a
  /// little later, and until then every point comes with its own time.
  Future<PropertyTimeseries?> getTimeseries({
    required String channelId,
    required String propertyId,
    required TimeRange timeRange,
    bool states = false,
  }) async {
    final now = DateTime.now();
    final bucket = states ? timeRange.stateBucket : timeRange.bucket;
    final from = now.subtract(timeRange.duration);
    final bucketsFrom = _bucketsFrom(from, bucket);
    final (points, start, previous) = await (
      _query(
        channelId,
        propertyId,
        from: bucketsFrom ?? from,
        to: now,
        bucket: bucket,
      ),
      bucketsFrom == null
          ? Future.value(const <TimeseriesPoint>[])
          : _query(
              channelId,
              propertyId,
              from: from,
              to: bucketsFrom,
            ).then((points) => points?.before(bucketsFrom)),
      _lastBefore(channelId, propertyId, from),
    ).wait;

    // Without its start the range would miss the changes in it.
    return points == null || start == null
        ? null
        : PropertyTimeseries(
            points: [?previous.point, ...start, ...points],
            isComplete: !previous.failed,
            bucketsFrom: bucketsFrom,
          );
  }

  /// Where the first [bucket] starts in a range from [from], or null when the
  /// range has none.
  static DateTime? _bucketsFrom(DateTime from, String? bucket) {
    final width = TimeRange.widthOf(bucket);
    if (width == null) return null;

    final exact = from.add(_exactStart);
    final over = exact.microsecondsSinceEpoch % width.inMicroseconds;

    return over == 0
        ? exact
        : exact.add(Duration(microseconds: width.inMicroseconds - over));
  }

  /// The last value before [time], or no point when there is none.
  ///
  /// Hourly buckets find the hour it is in. Their numbers are averages, so
  /// only that hour's own points say what the value was. A bucket has the time
  /// it starts at, but the one it ends at when the gateway stores its values in
  /// InfluxDB 2: then the hour before has the points.
  Future<({TimeseriesPoint? point, bool failed})> _lastBefore(
    String channelId,
    String propertyId,
    DateTime time,
  ) async {
    const hour = Duration(hours: 1);
    final hours = await _query(
      channelId,
      propertyId,
      from: time.subtract(_previousWindow),
      to: time,
      bucket: '1h',
    );
    if (hours == null) return (point: null, failed: true);
    final found = hours.lastOrNull?.time;
    if (found == null) return (point: null, failed: false);

    for (final start in [found, found.subtract(hour)]) {
      if (!start.isBefore(time)) continue;
      final end = start.add(hour);
      final points = await _query(
        channelId,
        propertyId,
        from: start,
        to: end.isBefore(time) ? end : time,
      );
      if (points == null) return (point: null, failed: true);
      final last = points.before(time).lastOrNull;
      if (last != null) return (point: last, failed: false);
    }

    return (point: null, failed: false);
  }

  /// The points between [from] and [to], or null when they did not load.
  /// Both ends count. Without a [bucket] an hour at most comes as every point.
  Future<List<TimeseriesPoint>?> _query(
    String channelId,
    String propertyId, {
    required DateTime from,
    required DateTime to,
    String? bucket,
  }) async {
    try {
      final response = await _dio.get(
        '/modules/devices/channels/$channelId/properties/$propertyId/timeseries',
        queryParameters: {
          'from': from.toUtc().toIso8601String(),
          'to': to.toUtc().toIso8601String(),
          'bucket': ?bucket,
        },
      );

      if (response.statusCode == 200 && response.data != null) {
        final responseData = response.data['data'];
        if (responseData is Map<String, dynamic>) {
          final pointsList = responseData['points'] as List<dynamic>?;
          if (pointsList != null) {
            return pointsList
                .map((item) =>
                    TimeseriesPoint.fromJson(item as Map<String, dynamic>))
                .whereType<TimeseriesPoint>()
                .toList();
          }
        }
      }

      return [];
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][TIMESERIES] Failed to fetch timeseries: ${e.toString()}',
        );
      }
      return null;
    }
  }
}

extension on List<TimeseriesPoint> {
  /// Those before [time], as both ends of a query count.
  List<TimeseriesPoint> before(DateTime time) =>
      where((point) => point.time.isBefore(time)).toList();
}
