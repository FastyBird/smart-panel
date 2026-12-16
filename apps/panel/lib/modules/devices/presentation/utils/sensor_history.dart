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

  /// The [points] of the gateway in order of time, with what the page itself
  /// knows: [changes], the ones it saw, and for a level [held], the live value
  /// when the points were asked for. Each was true at its own time, so that is
  /// where it goes.
  ///
  /// With a [bucket] a point has the time its bucket starts at, and stands for
  /// all the values in it. Up to the first change seen in it, the value before
  /// that change held. The points before [bucketsFrom] are single values.
  ///
  /// [held] is what the last bucket ended on: since its own time when that is
  /// within the bucket, else since the end of the bucket. The gateway moves
  /// that time on when the same value is reported again, so a later one does
  /// not say when the value changed. One of [changes] does.
  ///
  /// A bucket of a level is the average of its values, one of a state the last
  /// of them. Set [statesUntil] for a state, to the newest of [changes] when
  /// the points were asked for: a bucket that has no later one ends on its
  /// own state, as the page may have missed a change.
  static List<TimeseriesPoint> merge(
    List<TimeseriesPoint> points, {
    Duration? bucket,
    DateTime? bucketsFrom,
    TimeseriesPoint? held,
    List<SensorChange> changes = const [],
    DateTime? statesUntil,
  }) {
    // That a value was there once does not say that it held.
    if (points.isEmpty && changes.isEmpty) return points;

    /// Where the bucket of [point] ends; null when it is a single value.
    DateTime? endOf(TimeseriesPoint? point) =>
        bucket == null ||
            point == null ||
            (bucketsFrom != null && point.time.isBefore(bucketsFrom))
        ? null
        : point.time.add(bucket);

    final stored = points.sorted((a, b) => a.time.compareTo(b.time));
    final seen = [...changes];
    mergeSort(seen, compare: (a, b) => a.to.time.compareTo(b.to.time));

    final all = <TimeseriesPoint>[];
    var next = 0;
    for (final (index, SensorChange(:from, :to)) in seen.indexed) {
      final first = next;
      while (next < stored.length && !stored[next].time.isAfter(to.time)) {
        all.add(stored[next++]);
      }
      // Nothing is older: the value before the change is the first one known.
      if (all.isEmpty) {
        all.add(from.time.isAfter(to.time) ? from.at(to.time) : from);
      }

      final group = next == 0 ? null : stored[next - 1];
      final end = endOf(group);
      if (group == null || end == null || !to.time.isBefore(end)) {
        all.add(to);
        continue;
      }
      if (next > first) all.last = from.at(group.time);
      all.add(to);

      final isLast =
          index + 1 == seen.length || !seen[index + 1].to.time.isBefore(end);
      if (isLast && statesUntil != null && !to.time.isAfter(statesUntil)) {
        // InfluxDB 2 gives a bucket the time it ends at. Then this one is from
        // before the change, and the next one has it.
        final following = stored.elementAtOrNull(next);
        final isNext =
            following != null &&
            !following.time.isAfter(end) &&
            following.isSameState(to);
        // Its time is known to the bucket only: right after the change.
        if (!isNext) {
          all.add(group.at(to.time.add(const Duration(microseconds: 1))));
        }
      }
    }
    all.addAll(stored.skip(next));

    final last = stored.lastOrNull;
    // One from before the last point is older than what the gateway knows.
    if (held != null && !held.time.isBefore(last?.time ?? held.time)) {
      final at = all.lastIndexWhere((point) => !point.time.isAfter(held.time));
      final before = at < 0 ? null : all[at];
      if (before?.numericValue != held.numericValue) {
        final end = identical(before, last) ? endOf(last) : null;
        all.insert(
          at + 1,
          TimeseriesPoint(
            time: end != null && end.isBefore(held.time) ? end : held.time,
            numericValue: held.numericValue,
          ),
        );
      }
    }

    return all;
  }

  final TimeRange range;
  final DateTime now;

  /// In order of time, see [merge]. The first may be from before the range:
  /// the value it started with.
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

extension on TimeseriesPoint {
  /// The same value at another [time].
  TimeseriesPoint at(DateTime time) =>
      TimeseriesPoint(time: time, numericValue: numericValue, text: text);

  /// A yes or no of the page has no name, so there the number counts.
  bool isSameState(TimeseriesPoint other) => text == null || other.text == null
      ? numericValue == other.numericValue
      : text == other.text;
}
