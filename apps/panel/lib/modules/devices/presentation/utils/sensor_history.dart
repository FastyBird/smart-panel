import 'dart:math' as math;

import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:flutter/foundation.dart';

/// One state a sensor changed to.
@immutable
class SensorEvent {
  const SensorEvent({required this.time, required this.state});

  final DateTime time;

  /// A yes or no as a [bool], any other state by its name.
  final Object state;
}

/// A sensor's values over [range], up to [now].
///
/// The gateway stores a value only when it changes, so each value holds until
/// the next one. [live] is the value the sensor has now: a number, a [bool] or
/// a state's name; null when it has none.
class SensorHistory {
  SensorHistory({
    required this.range,
    required this.now,
    required List<TimeseriesPoint> points,
    this.live,
    this.liveSince,
    this.isBinary = false,
    double? held,
    List<TimeseriesPoint> changes = const [],
  }) : points = _withHeld(
         [...points]..sort((a, b) => a.time.compareTo(b.time)),
         held,
         changes,
       );

  /// [points], with the value that has held since the last of them.
  ///
  /// The last point may be the average of a few values. Nothing is stored
  /// after it, so [held], the live value when the points were asked for, is
  /// what it ended on. It held until the first of [changes], the live values
  /// that came after the request. The points may have some of them already.
  static List<TimeseriesPoint> _withHeld(
    List<TimeseriesPoint> points,
    double? held,
    List<TimeseriesPoint> changes,
  ) {
    if (points.isEmpty) return points;

    final all = [...points];
    void add(DateTime? time, double value) {
      final last = all.last;
      if (last.numericValue == value) return;
      all.add(
        TimeseriesPoint(
          time: time != null && time.isAfter(last.time)
              ? time
              : last.time.add(const Duration(microseconds: 1)),
          numericValue: value,
        ),
      );
    }

    if (held != null) add(null, held);
    for (final change in changes) {
      add(change.time, change.numericValue);
    }

    return all;
  }

  final TimeRange range;
  final DateTime now;

  /// In order of time. The first may be from before the range: the value it
  /// started with.
  final List<TimeseriesPoint> points;
  final Object? live;

  /// When [live] was reported, for a change the points do not have yet.
  final DateTime? liveSince;

  /// Whether the values are a yes or no, not a level or a named state.
  final bool isBinary;

  DateTime get from => now.subtract(range.duration);

  late final List<TimeseriesPoint> _inRange = [
    for (final point in points)
      if (!point.time.isBefore(from)) point,
  ];

  double? get _liveNumber => switch (live) {
    final num value => value.toDouble(),
    _ => null,
  };

  /// The value at [time]: that of the last point until then.
  double? valueAt(DateTime time) {
    double? value;
    for (final point in points) {
      if (point.time.isAfter(time)) break;
      value = point.numericValue;
    }

    return value;
  }

  /// The values the range had, with the one it started with.
  late final List<double> _values = [
    ?valueAt(from.subtract(const Duration(microseconds: 1))),
    for (final point in _inRange) point.numericValue,
  ];

  /// Whether the range has anything to draw.
  bool get isEmpty => _values.isEmpty;

  double? get lowest => _values.isEmpty
      ? null
      : math.min(_values.reduce(math.min), _liveNumber ?? double.infinity);

  double? get highest => _values.isEmpty
      ? null
      : math.max(
          _values.reduce(math.max),
          _liveNumber ?? double.negativeInfinity,
        );

  /// The mean over the known part of the range, each value by how long it
  /// held.
  double? get average => _meanBetween(from, now) ?? _values.lastOrNull;

  /// The mean of the values held from [start] to [end], by their time; null
  /// when none is known there.
  double? _meanBetween(DateTime start, DateTime end) {
    var sum = 0.0;
    var total = 0;
    for (final (index, point) in points.indexed) {
      if (!point.time.isBefore(end)) break;
      final next = index + 1 < points.length ? points[index + 1].time : end;
      final since = point.time.isBefore(start) ? start : point.time;
      final until = next.isAfter(end) ? end : next;
      final held = until.difference(since).inMicroseconds;
      if (held <= 0) continue;
      sum += point.numericValue * held;
      total += held;
    }

    return total == 0 ? null : sum / total;
  }

  /// The value one hour ago, when the points go back that far.
  double? get hourAgo => valueAt(now.subtract(const Duration(hours: 1)));

  /// The bars of [range]: five minutes, an hour, six hours or a day each.
  static int barsFor(TimeRange range) => switch (range) {
    TimeRange.oneHour || TimeRange.twelveHours => 12,
    TimeRange.sixHours || TimeRange.oneDay => 24,
    TimeRange.sevenDays => 28,
    TimeRange.thirtyDays => 30,
  };

  /// One value per bar: the mean of what held in it. Null before the first
  /// known value. The last bar is the live value.
  List<double?> bars() {
    final count = barsFor(range);
    final width = range.duration ~/ count;
    final values = [
      for (var i = 0; i < count; i++)
        _meanBetween(from.add(width * i), from.add(width * (i + 1))),
    ];
    if (_liveNumber case final number? when !isEmpty) values.last = number;

    return values;
  }

  /// [values] as shares of the chart's height.
  ///
  /// The lowest bar is a quarter of it, so a small change of a large value
  /// (20.9 to 21.4) shows. Values that reach down to near zero are drawn from
  /// zero instead: a bar twice as high is then twice as much.
  static List<double?> heights(List<double?> values) {
    const floor = 0.25;
    const least = 0.02;
    final known = values.nonNulls.toList();
    if (known.isEmpty) return values;
    final low = known.reduce(math.min);
    final high = known.reduce(math.max);

    double share(double value) {
      if (low >= 0 && low < high * floor) return value / high;
      if (low == high) return value == 0 ? least : 0.6;

      return floor + (1 - floor) * (value - low) / (high - low);
    }

    return [
      for (final value in values)
        value == null ? null : share(value).clamp(least, 1.0),
    ];
  }

  Object _stateOf(TimeseriesPoint point) => isBinary
      ? point.numericValue >= 0.5
      : point.text ?? '${point.numericValue}';

  /// The states the sensor changed to within the range, newest first.
  late final List<SensorEvent> events = _buildEvents();

  List<SensorEvent> _buildEvents() {
    final events = <SensorEvent>[];
    Object? previous;
    for (final point in points) {
      final state = _stateOf(point);
      if (state != previous && !point.time.isBefore(from)) {
        events.add(SensorEvent(time: point.time, state: state));
      }
      previous = state;
    }
    // A change that came after the points loaded.
    final (state, time) = (live, liveSince);
    if (previous != null &&
        state != null &&
        time != null &&
        state != previous &&
        !time.isBefore(from)) {
      events.add(SensorEvent(time: time, state: state));
    }

    return events.reversed.toList();
  }

  /// When the sensor changed to its [live] state, or null when it did before
  /// the range.
  DateTime? get since {
    final newest = events.firstOrNull;

    return newest != null && newest.state == live ? newest.time : null;
  }
}
