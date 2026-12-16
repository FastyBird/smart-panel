import 'dart:math' as math;

import 'package:collection/collection.dart' show IterableExtension;
import 'package:fastybird_smart_panel/modules/devices/services/property_timeseries.dart';
import 'package:flutter/foundation.dart';

/// One state a sensor changed to, or the first one known of it.
@immutable
class SensorEvent {
  const SensorEvent({
    required this.time,
    required this.state,
    this.isFirst = false,
  });

  final DateTime time;

  /// A yes or no as a [bool], any other state by its name.
  final Object state;

  /// Whether nothing is known from before: the sensor may have had this state
  /// for long.
  final bool isFirst;
}

/// A change of a sensor that the page saw: [to] with the time it came, and
/// [from], the value before it.
@immutable
class SensorChange {
  const SensorChange({required this.from, required this.to});

  final TimeseriesPoint from;
  final TimeseriesPoint to;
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
    required this.points,
    this.live,
    this.liveSince,
    this.isBinary = false,
  });

  /// The [points] of the gateway with the changes that the page saw, [seen], in
  /// order of time. The gateway stores a change with the time it has here, so
  /// one that both know is there twice, which changes nothing. One that it
  /// could not store yet, or no longer has, is not lost.
  ///
  /// A point that stands for several values has the changes in its time, but
  /// not when they were. Beside it they would count twice, so it leaves out
  /// the [known] ones: those the page saw before it asked for the points.
  static List<TimeseriesPoint> merge(
    List<TimeseriesPoint> points,
    List<SensorChange> seen, {
    Set<SensorChange> known = const {},
  }) {
    final changes = [
      for (final change in seen)
        if (!known.contains(change) || !_isCovered(change.to.time, points))
          change,
    ];
    if (changes.isEmpty) return points;

    final all = [...points, for (final change in changes) change.to];
    mergeSort(all, compare: (a, b) => a.time.compareTo(b.time));

    // Nothing is older than the first change: the value before it is the first
    // one known.
    final first = changes.reduce(
      (a, b) => b.to.time.isBefore(a.to.time) ? b : a,
    );
    final time = first.to.time;
    if (!all.first.time.isBefore(time)) {
      final from = first.from;
      all.insert(
        0,
        from.time.isAfter(time)
            ? TimeseriesPoint(
                time: time,
                numericValue: from.numericValue,
                text: from.text,
              )
            : from,
      );
    }

    return all;
  }

  /// Whether one of the [points] stands for the values at [time].
  static bool _isCovered(DateTime time, List<TimeseriesPoint> points) {
    // The last one until then.
    var (low, high) = (0, points.length);
    while (low < high) {
      final middle = (low + high) ~/ 2;
      if (points[middle].time.isAfter(time)) {
        high = middle;
      } else {
        low = middle + 1;
      }
    }

    return low > 0 && (points[low - 1].until?.isAfter(time) ?? false);
  }

  final TimeRange range;
  final DateTime now;

  /// In order of time, see [merge]. The first may be from before the range:
  /// the value it started with.
  final List<TimeseriesPoint> points;

  /// The [points], and for a level the [live] one, which they do not have when
  /// the gateway could not store it. Its time is that of its last report, so it
  /// may have held for longer.
  late final List<TimeseriesPoint> _levels = switch ((live, liveSince)) {
    (final num value, final time?) when points.isNotEmpty && !_isLiveStale => [
      ...points,
      TimeseriesPoint(time: time, numericValue: value.toDouble()),
    ],
    _ => points,
  };
  final Object? live;

  /// When [live] was reported, for a change the points do not have yet.
  final DateTime? liveSince;

  /// Whether the values are a yes or no, not a level or a named state.
  final bool isBinary;

  DateTime get from => now.subtract(range.duration);

  /// The newest level: the live one, unless a point is newer.
  double? get _liveNumber => switch (live) {
    final num value =>
      _isLiveStale ? points.last.numericValue : value.toDouble(),
    _ => null,
  };

  /// Whether the gateway has a point from after the [live] value was reported.
  bool get _isLiveStale =>
      points.isNotEmpty && (liveSince?.isBefore(points.last.time) ?? false);

  /// The value at [time]: that of the last point until then.
  double? valueAt(DateTime time) {
    double? value;
    for (final point in _levels) {
      if (point.time.isAfter(time)) break;
      value = point.numericValue;
    }

    return value;
  }

  /// The values the range had, with the one it started with.
  late final List<double> _values = [
    ?valueAt(from.subtract(const Duration(microseconds: 1))),
    for (final point in points)
      if (!point.time.isBefore(from)) ...[
        point.numericValue,
        ?point.min,
        ?point.max,
      ],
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
    for (final (index, point) in _levels.indexed) {
      if (!point.time.isBefore(end)) break;
      final next = index + 1 < _levels.length ? _levels[index + 1].time : end;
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

  /// The states the sensor changed to within the range, newest first. The last
  /// may be the first one known, see [SensorEvent.isFirst].
  late final List<SensorEvent> events = _buildEvents();

  List<SensorEvent> _buildEvents() {
    final events = <SensorEvent>[];
    Object? previous;
    for (final point in points) {
      final state = _stateOf(point);
      if (state != previous && !point.time.isBefore(from)) {
        events.add(
          SensorEvent(
            time: point.time,
            state: state,
            isFirst: previous == null,
          ),
        );
      }
      previous = state;
    }
    // A change that came after the points loaded.
    final (state, time) = (live, liveSince);
    if (previous != null &&
        state != null &&
        time != null &&
        state != previous &&
        !_isLiveStale &&
        !time.isBefore(from)) {
      events.add(SensorEvent(time: time, state: state));
    }

    return events.reversed.toList();
  }

  /// When the sensor changed to its [live] state, or null when that is not
  /// known: it did before the range, or before the first state known.
  DateTime? get since {
    final newest = events.firstOrNull;

    return newest != null && !newest.isFirst && newest.state == live
        ? newest.time
        : null;
  }
}
