import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_queue.dart';
import 'package:flutter/foundation.dart' show ChangeNotifier;

/// What there is to show: nothing yet, a picture, or the reason for none.
enum SnapshotStatus { loading, ready, failed, unsupported }

/// Decides when a camera's next snapshot is downloaded, and keeps the last
/// one with its age (docs/cameras-architecture.md, "Panel").
///
/// It asks only while it is active; what makes a view active is the view's
/// business.
class SnapshotPoller extends ChangeNotifier {
  SnapshotPoller({
    required Future<SnapshotResult> Function(CancelToken) fetch,
    required Duration interval,
    DateTime Function() clock = DateTime.now,
    SnapshotQueue? downloads,
    this.alert = false,
  }) : _fetch = fetch,
       _downloads = downloads ?? SnapshotQueue(parallel: 2),
       _interval = interval,
       _clock = clock;

  /// The longest wait between two requests.
  static const Duration maxDelay = Duration(seconds: 30);

  /// The least time between an answer and the next request.
  static const Duration minGap = Duration(milliseconds: 500);

  /// A picture this old says how old it is.
  static const Duration showAgeFrom = Duration(seconds: 10);

  /// A picture this old is not shown any more: it must never pass for the
  /// current one. The backend keeps none longer either.
  static const Duration maxAge = Duration(minutes: 5);

  static const Duration _ageStep = Duration(seconds: 30);

  final Future<SnapshotResult> Function(CancelToken) _fetch;
  final SnapshotQueue _downloads;
  final bool alert;
  final Duration _interval;
  final DateTime Function() _clock;

  bool _active = false;
  bool _visible = true;
  bool _disposed = false;

  /// The request on its way. An answer to any other one is too late.
  CancelToken? _request;
  Timer? _next;
  Timer? _ageing;

  Uint8List? _bytes;
  DateTime? _takenAt;

  /// The status while there is no picture.
  SnapshotStatus _without = SnapshotStatus.loading;

  /// Failures in a row, and how many there were before the last image: one
  /// that cannot be decoded did not end them.
  int _failures = 0;
  int _failuresBefore = 0;

  /// After a pause, no request is sent before this.
  DateTime? _earliest;

  SnapshotStatus get status => bytes == null ? _without : SnapshotStatus.ready;

  /// The last picture; null without one, and once it is older than [maxAge].
  Uint8List? get bytes => _age < maxAge ? _bytes : null;

  DateTime? get takenAt => bytes == null ? null : _takenAt;

  /// The picture's age; null below [showAgeFrom], and without a picture.
  Duration? get shownAge {
    final age = _age;

    return bytes == null || age < showAgeFrom ? null : age;
  }

  Duration get _age {
    final takenAt = _takenAt;
    if (takenAt == null) return Duration.zero;
    final age = _clock().difference(takenAt);

    return age.isNegative ? Duration.zero : age;
  }

  /// Starts or stops asking. Stopping cancels the request on its way and
  /// keeps the picture, which goes on growing old.
  /// A visible offline camera still shows its age. A hidden one needs no
  /// age callbacks at all: recompute from the timestamp when it returns.
  void setActive(bool online, {bool visible = true}) {
    if (_disposed) return;
    final resumingPicture = !_visible && visible && _bytes != null;
    if (visible != _visible) {
      _visible = visible;
      _ageing?.cancel();
      if (visible && _bytes != null) {
        if (bytes == null) {
          _dropPicture();
        } else {
          _scheduleAge();
        }
      }
    }
    final active = visible && online;
    if (active == _active) {
      if (resumingPicture) notifyListeners();
      return;
    }
    _active = active;

    if (!active) {
      _stopRequests();

      return;
    }

    final before = status;
    _without = SnapshotStatus.loading;
    if (bytes == null) _dropPicture();
    if (resumingPicture || status != before) notifyListeners();

    // The wall clock may have been set back in the meantime.
    final wait = _earliest?.difference(_clock()) ?? Duration.zero;
    _schedule(_shorter(wait, _longer(_interval, minGap)));
  }

  /// Pressure may reclaim a covered picture, without resetting the next
  /// permissible request time or changing an on-screen offline picture.
  void releaseHiddenPicture() {
    if (_visible || _disposed || _bytes == null) return;
    _dropPicture();
    notifyListeners();
  }

  /// The image turned out not to be one: drops it and counts a failure.
  void reportUndecodable() {
    if (_disposed || _bytes == null) return;
    _dropPicture();
    _failures = _failuresBefore;
    _failed(SnapshotStatus.failed);
    notifyListeners();
  }

  void _stopRequests() {
    _next?.cancel();
    _downloads.cancelRetry(_ask);
    _request?.cancel();
    _request = null;
  }

  void _schedule(Duration wait) {
    _next?.cancel();
    _downloads.cancelRetry(_ask);
    if (!_active || _request != null) return;
    if (wait <= Duration.zero) {
      unawaited(_ask());
    } else {
      _next = Timer(wait, _ask);
    }
  }

  Future<void> _ask() async {
    final token = _request = CancelToken();
    late final DateTime startedAt;

    final admitted = _downloads.run(
      token,
      () {
        // Queue time must not shorten the interval between real requests.
        startedAt = _clock();
        return _fetch(token);
      },
      alert: alert,
      retry: _ask,
    );
    if (admitted == null) {
      // Local pressure says nothing about the camera or its retry interval.
      _request = null;
      return;
    }

    SnapshotResult? result;
    try {
      result = await admitted;
    } catch (_) {
      result = const SnapshotFailure();
    }
    if (_disposed || !identical(token, _request)) return;
    _request = null;
    if (result == null) return;

    switch (result) {
      case SnapshotImage(:final bytes, :final takenAt)
          when _clock().difference(takenAt) < maxAge:
        _bytes = bytes;
        _takenAt = takenAt;
        _without = SnapshotStatus.failed;
        _failuresBefore = _failures;
        _failures = 0;
        _scheduleAge();
        final wait = _longer(
          _interval - _clock().difference(startedAt),
          minGap,
        );
        _earliest = _clock().add(wait);
        _schedule(wait);
        notifyListeners();
      case SnapshotImage():
        _failed(SnapshotStatus.failed);
        notifyListeners();
      case SnapshotFailure(:final supported):
        final before = status;
        _failed(supported ? SnapshotStatus.failed : SnapshotStatus.unsupported);
        if (status != before) notifyListeners();
    }
  }

  void _failed(SnapshotStatus status) {
    _without = status;
    _failures++;
    _earliest = _clock().add(minGap);
    _schedule(
      status == SnapshotStatus.unsupported
          ? maxDelay
          // Past 2^5 even the shortest wait is the longest.
          : _shorter(_interval * (1 << math.min(_failures, 6)), maxDelay),
    );
  }

  void _dropPicture() {
    _ageing?.cancel();
    _bytes = null;
    _takenAt = null;
  }

  /// Tells the listeners when the age starts to show, every half a minute
  /// after that, and when the picture is too old. Goes on in a pause: the
  /// picture may still be in view, such as one of a camera gone offline.
  void _scheduleAge() {
    _ageing?.cancel();
    final age = _age;
    final steps = (age - showAgeFrom).inMicroseconds ~/ _ageStep.inMicroseconds;
    final next = age < showAgeFrom
        ? showAgeFrom
        : _shorter(showAgeFrom + _ageStep * (steps + 1), maxAge);

    _ageing = Timer(next - age, () {
      if (bytes == null) {
        _dropPicture();
      } else {
        _scheduleAge();
      }
      notifyListeners();
    });
  }

  static Duration _shorter(Duration a, Duration b) => a < b ? a : b;

  static Duration _longer(Duration a, Duration b) => a > b ? a : b;

  @override
  void dispose() {
    _disposed = true;
    _dropPicture();
    _stopRequests();
    super.dispose();
  }
}
