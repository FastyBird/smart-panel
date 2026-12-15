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

  /// How far before the range a query starts. The gateway stores a value only
  /// when it changes, so a steady value may have no point in a short range:
  /// the one before it still says what it was.
  Duration get lookback => this == TimeRange.oneHour
      ? const Duration(hours: 1)
      : Duration.zero;

  String get bucket {
    switch (this) {
      case TimeRange.oneHour:
        return '1m';
      case TimeRange.sixHours:
        return '1m';
      case TimeRange.twelveHours:
        return '5m';
      case TimeRange.oneDay:
        return '5m';
      case TimeRange.sevenDays:
        return '1h';
      case TimeRange.thirtyDays:
        return '1h';
    }
  }

  /// The bucket for a state (open, detected): it keeps the last state of each
  /// bucket, so short ones keep more changes and their times.
  String get stateBucket {
    switch (this) {
      case TimeRange.oneHour:
      case TimeRange.sixHours:
      case TimeRange.twelveHours:
      case TimeRange.oneDay:
        return '1m';
      case TimeRange.sevenDays:
        return '5m';
      case TimeRange.thirtyDays:
        return '1h';
    }
  }
}

class TimeseriesPoint {
  final DateTime time;
  final double numericValue;

  /// A value sent as text, such as a state's name ("good", "low"); null for a
  /// number or a yes or no.
  final String? text;

  TimeseriesPoint({
    required this.time,
    required this.numericValue,
    this.text,
  });

  /// Null for a point without a value.
  static TimeseriesPoint? fromJson(Map<String, dynamic> json) {
    final time = DateTime.tryParse('${json['time']}');
    if (time == null) return null;

    return switch (json['value']) {
      final num value => TimeseriesPoint(
        time: time,
        numericValue: value.toDouble(),
      ),
      final bool value => TimeseriesPoint(
        time: time,
        numericValue: value ? 1 : 0,
      ),
      'true' => TimeseriesPoint(time: time, numericValue: 1, text: 'true'),
      'false' => TimeseriesPoint(time: time, numericValue: 0, text: 'false'),
      final String value => TimeseriesPoint(
        time: time,
        numericValue: double.tryParse(value) ?? 0,
        text: value,
      ),
      _ => null,
    };
  }
}

class PropertyTimeseries {
  final List<TimeseriesPoint> points;

  PropertyTimeseries({required this.points});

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

  /// The values of [propertyId] over [timeRange], or null when they did not
  /// load. Set [states] for a state, to keep its changes apart.
  Future<PropertyTimeseries?> getTimeseries({
    required String channelId,
    required String propertyId,
    required TimeRange timeRange,
    bool states = false,
  }) async {
    try {
      final now = DateTime.now();
      final from = now.subtract(timeRange.duration + timeRange.lookback);

      final response = await _dio.get(
        '/modules/devices/channels/$channelId/properties/$propertyId/timeseries',
        queryParameters: {
          'from': from.toUtc().toIso8601String(),
          'to': now.toUtc().toIso8601String(),
          'bucket': states ? timeRange.stateBucket : timeRange.bucket,
        },
      );

      if (response.statusCode == 200 && response.data != null) {
        final responseData = response.data['data'];
        if (responseData is Map<String, dynamic>) {
          final pointsList = responseData['points'] as List<dynamic>?;
          if (pointsList != null) {
            final points = pointsList
                .map((item) =>
                    TimeseriesPoint.fromJson(item as Map<String, dynamic>))
                .whereType<TimeseriesPoint>()
                .toList();
            return PropertyTimeseries(points: points);
          }
        }
      }

      return PropertyTimeseries(points: []);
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
