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
}

class TimeseriesPoint {
  final DateTime time;
  final double numericValue;

  /// The value as the name of a state ("good", "low", "1"), see [nameOf]; null
  /// when only the number counts.
  final String? text;

  /// The lowest and the highest of the values when the point stands for
  /// several of them, whose mean is [numericValue].
  final double? min;
  final double? max;

  TimeseriesPoint({
    required this.time,
    required this.numericValue,
    this.text,
    this.min,
    this.max,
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

  /// Whether the gateway had too many values for the range and returned them
  /// in groups, so the [points] do not have the time of every change.
  final bool isGrouped;

  PropertyTimeseries({required this.points, this.isGrouped = false});

  bool get isEmpty => points.isEmpty;
  bool get isNotEmpty => points.isNotEmpty;
}

class PropertyTimeseriesService {
  final Dio _dio;

  PropertyTimeseriesService({required Dio dio}) : _dio = dio;

  static const String _raw = 'raw';

  /// The groups that keep the changes of a state apart, to the minute.
  static const String _stateBucket = '1m';

  /// The values of [propertyId] over [timeRange], or null when they did not
  /// load. Set [states] for a state, to keep its changes apart.
  ///
  /// The gateway stores a value only when it changes, so the one the range
  /// starts with comes first, with its own earlier time.
  ///
  /// Every value comes with its own time. When the range has too many of them,
  /// the gateway groups them by time instead, see
  /// [PropertyTimeseries.isGrouped].
  Future<PropertyTimeseries?> getTimeseries({
    required String channelId,
    required String propertyId,
    required TimeRange timeRange,
    bool states = false,
  }) async {
    final to = DateTime.now();
    final from = to.subtract(timeRange.duration);
    Future<Map<String, dynamic>> load(String bucket) =>
        _query(channelId, propertyId, from: from, to: to, bucket: bucket);

    try {
      var data = await load(_raw);
      // The longer the range, the longer the groups. One keeps a single state.
      if (states && ![_raw, _stateBucket].contains(data['bucket'])) {
        data = await load(_stateBucket);
      }

      final width = _widthOf(data['bucket']);
      final points = [
        for (final item in data['points'] as List<dynamic>)
          item as Map<String, dynamic>,
      ];
      final previous = data['previous'] as Map<String, dynamic>?;

      return PropertyTimeseries(
        points: [
          if (previous != null) ?TimeseriesPoint.fromJson(previous),
          if (width == null)
            for (final point in points) ?TimeseriesPoint.fromJson(point)
          else
            ..._pointsOf(points, width, from: from, to: to, states: states),
        ],
        isGrouped: width != null,
      );
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[DEVICES MODULE][TIMESERIES] Failed to fetch timeseries: ${e.toString()}',
        );
      }
      return null;
    }
  }

  /// The points of [groups], each of them [width] long.
  ///
  /// A group has the time it starts at, also when that is before the range,
  /// but only values from within the range. Its value is the mean of its
  /// numbers; the last of them held from its end on, until the next group. A
  /// state has no mean, so there the last one is the value.
  static List<TimeseriesPoint> _pointsOf(
    List<Map<String, dynamic>> groups,
    Duration width, {
    required DateTime from,
    required DateTime to,
    required bool states,
  }) {
    final result = <TimeseriesPoint>[];

    /// What the group before ended on, when that is not its mean.
    TimeseriesPoint? ending;
    for (final group in groups) {
      final last = (group['last'] as num?)?.toDouble();
      final point = TimeseriesPoint.fromJson(
        states && last != null ? {...group, 'value': last} : group,
      );
      if (point == null) continue;
      if (ending != null && ending.time.isBefore(point.time)) {
        result.add(ending);
      }
      ending = null;
      result.add(
        TimeseriesPoint(
          time: point.time.isBefore(from) ? from : point.time,
          numericValue: point.numericValue,
          text: point.text,
          min: (group['min'] as num?)?.toDouble(),
          max: (group['max'] as num?)?.toDouble(),
        ),
      );
      if (last != null && last != point.numericValue) {
        final over = point.time.microsecondsSinceEpoch % width.inMicroseconds;
        ending = TimeseriesPoint(
          time: point.time.add(
            Duration(microseconds: width.inMicroseconds - over),
          ),
          numericValue: last,
        );
      }
    }
    // The last group may not be over yet.
    if (ending != null && !ending.time.isAfter(to)) result.add(ending);

    return result;
  }

  /// How long the groups of a [bucket] are; null when the values are single.
  static Duration? _widthOf(Object? bucket) => switch (bucket) {
    _raw => null,
    '1m' => const Duration(minutes: 1),
    '5m' => const Duration(minutes: 5),
    '15m' => const Duration(minutes: 15),
    '1h' => const Duration(hours: 1),
    _ => throw FormatException('Unknown bucket "$bucket"'),
  };

  /// What the gateway has between [from] and [to], with the value before it.
  /// Throws when it did not load.
  Future<Map<String, dynamic>> _query(
    String channelId,
    String propertyId, {
    required DateTime from,
    required DateTime to,
    required String bucket,
  }) async {
    final response = await _dio.get(
      '/modules/devices/channels/$channelId/properties/$propertyId/timeseries',
      queryParameters: {
        'from': from.toUtc().toIso8601String(),
        'to': to.toUtc().toIso8601String(),
        'bucket': bucket,
        'include_previous': true,
      },
    );

    return response.data['data'] as Map<String, dynamic>;
  }
}
