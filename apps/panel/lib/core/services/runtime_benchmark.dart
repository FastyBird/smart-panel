import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:fastybird_smart_panel/core/services/runtime_counters.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/scheduler.dart';
import 'package:path_provider/path_provider.dart';

const _caseName = String.fromEnvironment('FB_RUNTIME_CASE');
const runtimeBenchmarkEnabled = !kIsWeb && _caseName != '';

enum RuntimeCase {
  coldStart,
  steadyRoom,
  interaction,
  covered,
  saver,
  dark,
  signage,
  camera,
  ring,
  voiceIdle,
  reconnect,
}

/// Nearest rank over the entire window, rounded up to a bucket boundary.
/// A rank above the histogram's range has no estimate (see overflow).
class RuntimeHistogram {
  RuntimeHistogram({this.bucketUs = 100}) : assert(bucketUs > 0);

  final int bucketUs;
  final _buckets = Uint32List(10001);
  int _count = 0;
  int _overflow = 0;

  void add(Duration duration) {
    if (duration.isNegative) return;
    final index = (duration.inMicroseconds + bucketUs - 1) ~/ bucketUs;
    _count++;
    if (index >= _buckets.length) {
      _overflow++;
    } else {
      _buckets[index]++;
    }
  }

  double? _percentile(int percent) {
    if (_count == 0) return null;
    var rank = (_count * percent + 99) ~/ 100;
    for (var i = 0; i < _buckets.length; i++) {
      rank -= _buckets[i];
      if (rank <= 0) return i * bucketUs / 1000;
    }
    return null;
  }

  Map<String, Object?> summary() => {
    'count': _count,
    'p50_ms': _percentile(50),
    'p95_ms': _percentile(95),
    'overflow': _overflow,
  };
}

/// One bounded, operator-labelled window per launch. No state detection,
/// polling, persistent storage, event metadata or frame scheduling.
class RuntimeBenchmark {
  RuntimeBenchmark._(this.state);

  static RuntimeBenchmark? _active;
  final RuntimeCase state;
  final _frames = RuntimeHistogram();
  final _feedback = RuntimeHistogram();
  final _confirmed = RuntimeHistogram(bucketUs: 1000);
  final _elapsed = Stopwatch();
  int _unconfirmed = 0;
  int _taps = 0;
  int? _usableUs;
  bool _postFramePending = false;
  late final int _startFrame;
  int? _endFrame;

  static Future<void> runConfigured() async {
    if (!runtimeBenchmarkEnabled) return;
    final state = RuntimeCase.values
        .where((s) => s.name == _caseName)
        .firstOrNull;
    if (state == null) return;
    final cold = state == RuntimeCase.coldStart;
    final result = await measure(
      state,
      warmUp: Duration(seconds: cold ? 0 : 60),
      duration: const Duration(seconds: 120),
    );
    debugPrintSynchronously('DRO1_RESULT ${jsonEncode(result)}');
  }

  /// Instrument only the enabled room light actions. An action can be built
  /// during warm-up, so read the active window again when it is tapped.
  static VoidCallback observeLightAction(VoidCallback action) {
    final window = _active;
    if (window != null &&
        window.state == RuntimeCase.coldStart &&
        window._usableUs == null) {
      window._afterFrame(ready: true);
    }
    return () {
      final window = _active;
      if (window != null && window.state == RuntimeCase.interaction) {
        window._taps++;
        window._afterFrame(ready: false);
      }
      action();
    };
  }

  void _afterFrame({required bool ready}) {
    // At most one outstanding callback, even when rendering stalls.
    if (_postFramePending) return;
    _postFramePending = true;
    final start = _elapsed.elapsed;
    SchedulerBinding.instance.addPostFrameCallback((_) {
      _postFramePending = false;
      if (_active != this) return;
      if (ready) {
        _usableUs = _elapsed.elapsedMicroseconds;
      } else {
        _feedback.add(_elapsed.elapsed - start);
      }
    });
  }

  static void command(Duration duration, {required bool confirmed}) {
    final window = _active;
    if (window == null || window.state != RuntimeCase.interaction) return;
    if (duration.isNegative || duration > window._elapsed.elapsed) return;
    if (confirmed) {
      window._confirmed.add(duration);
    } else {
      window._unconfirmed++;
    }
  }

  void _timings(List<FrameTiming> batch) {
    // Engine batches may straddle either boundary. Use engine frame numbers,
    // never callback delivery time or the wall clock.
    final end = _endFrame;
    for (final frame in batch) {
      if (frame.frameNumber > _startFrame &&
          (end == null || frame.frameNumber <= end)) {
        _frames.add(frame.totalSpan);
      }
    }
  }

  static Future<Directory?> _tempDirectory() async {
    try {
      return await getTemporaryDirectory().timeout(const Duration(seconds: 1));
    } on Exception {
      return null;
    } on UnsupportedError {
      return null;
    }
  }

  /// The controlled fixture uses shorter windows and its own scratch space.
  /// Invoke immediately before the workload. A fresh instance resets all data.
  static Future<Map<String, Object?>?> measure(
    RuntimeCase state, {
    required Duration warmUp,
    required Duration duration,
    Directory? scratch,
    VoidCallback? onStart,
  }) async {
    if (!runtimeBenchmarkEnabled) return null;
    if (duration <= Duration.zero ||
        duration > const Duration(minutes: 2) ||
        warmUp.isNegative ||
        warmUp > const Duration(minutes: 1)) {
      throw ArgumentError('Invalid benchmark window');
    }
    final binding = SchedulerBinding.instance;
    final window = RuntimeBenchmark._(state);
    final warming = Stopwatch()..start();
    if (warmUp > Duration.zero) {
      await Future<void>.delayed(warmUp);
      scratch ??= await _tempDirectory();
    }
    final before = scratch == null ? null : await measureTemp(scratch);
    if (_active != null) throw StateError('Overlapping benchmark windows');
    debugPrintSynchronously('DRO1_BEGIN ${state.name}');
    warming.stop();
    final writes = TempWriteProbe(before == null ? null : scratch);
    final initial = RuntimeCounters.capture();
    window._startFrame = binding.platformDispatcher.frameData.frameNumber;
    binding.addTimingsCallback(window._timings);
    _active = window;
    window._elapsed.start();
    try {
      onStart?.call();
      await Future<void>.delayed(duration - window._elapsed.elapsed);
      window._elapsed.stop();
      _active = null;
      window._endFrame = binding.platformDispatcher.frameData.frameNumber;
      final end = RuntimeCounters.capture();
      final modifications = writes.changes;
      final after = scratch == null ? null : await measureTemp(scratch);
      // Allow the last batch (~1s in release) to arrive outside the window.
      await Future<void>.delayed(
        kDebugMode
            ? const Duration(milliseconds: 300)
            : const Duration(seconds: 2),
      );
      return {
        'case': state.name,
        'os': Platform.operatingSystem,
        'build': kReleaseMode
            ? 'release'
            : kProfileMode
            ? 'profile'
            : 'debug',
        'warmup_us': warming.elapsedMicroseconds,
        'elapsed_us': window._elapsed.elapsedMicroseconds,
        'usable_us': window._usableUs,
        'frames': window._frames.summary(),
        'taps': window._taps,
        'feedback': window._feedback.summary(),
        'confirmed': window._confirmed.summary(),
        'unconfirmed': window._unconfirmed,
        ...initial.changesTo(end, window._elapsed.elapsed),
        'temp_modify_events': modifications,
        'temp_bytes': [before?.bytes, after?.bytes],
        'monitor_files': [before?.monitors, after?.monitors],
        'monitor_bytes': [before?.monitorBytes, after?.monitorBytes],
      };
    } finally {
      if (_active == window) _active = null;
      binding.removeTimingsCallback(window._timings);
      await writes.stop();
    }
  }
}
