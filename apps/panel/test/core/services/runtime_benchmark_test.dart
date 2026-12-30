import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:fastybird_smart_panel/core/services/metrics_service.dart';
import 'package:fastybird_smart_panel/core/services/runtime_benchmark.dart';
import 'package:fastybird_smart_panel/core/services/runtime_counters.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('empty, negative and zero durations are distinct', () {
    final histogram = RuntimeHistogram()..add(const Duration(microseconds: -1));
    expect(histogram.summary(), {
      'count': 0,
      'p50_ms': null,
      'p95_ms': null,
      'overflow': 0,
    });
    histogram.add(Duration.zero);
    expect(histogram.summary()['p95_ms'], 0);
  });

  test(
    'fixed histogram includes early samples and reports saturated ranks',
    () {
      final h = RuntimeHistogram();
      for (var i = 0; i < 100000; i++) {
        h.add(Duration(microseconds: i < 50000 ? 3201 : 7000));
      }
      expect(h.summary(), {
        'count': 100000,
        'p50_ms': 3.3,
        'p95_ms': 7,
        'overflow': 0,
      });
      for (var i = 0; i < 6000; i++) {
        h.add(const Duration(seconds: 2));
      }
      expect(h.summary(), {
        'count': 106000,
        'p50_ms': 7,
        'p95_ms': null,
        'overflow': 6000,
      });
    },
  );

  test('one-core CPU, genuine zero, reset and unavailable sensors', () {
    const start = RuntimeCounters(
      cpuUs: 5,
      rssBytes: 120,
      rxBytes: 123,
      txBytes: 20,
      writeBytes: 10,
    );
    const end = RuntimeCounters(
      cpuUs: 1500005,
      rssBytes: 90,
      rxBytes: 1,
      txBytes: 20,
      writeBytes: 30,
    );
    final data = start.changesTo(end, const Duration(seconds: 1));
    expect(data['cpu_pct_one_core'], 150);
    expect(data['rss_bytes'], [120, 90]);
    expect(data['zone0_mC'], [null, null]);
    expect(data['rx_bytes'], isNull);
    expect(data['tx_bytes'], 0);
    expect(data['process_write_bytes'], 20);
    expect(start.changesTo(end, Duration.zero)['cpu_pct_one_core'], isNull);
    final reset = end.changesTo(start, const Duration(seconds: 1));
    expect(reset['process_write_bytes'], isNull);
    expect(reset['cpu_pct_one_core'], isNull);
    final missing = start.changesTo(
      const RuntimeCounters(),
      const Duration(seconds: 1),
    );
    expect(missing['cpu_us'], isNull);
    expect(missing['tx_bytes'], isNull);
    expect(missing['process_write_bytes'], isNull);
  });

  test(
    'temporary footprint is metadata only, bounded and non-recursive',
    () async {
      final dir = Directory.systemTemp.createTempSync('dro1-test-');
      addTearDown(() => dir.delete(recursive: true));
      expect(await measureTemp(dir), (bytes: 0, monitors: 0, monitorBytes: 0));
      final nested = Directory('${dir.path}/nested');
      expect(await measureTemp(nested), isNull);
      nested.createSync();
      File('${nested.path}/unrelated').writeAsBytesSync([1]);
      File('${dir.path}/ww_monitor_fixture').writeAsBytesSync([1, 2]);
      File('${dir.path}/other').writeAsBytesSync([3]);
      expect(await measureTemp(dir), (bytes: 3, monitors: 1, monitorBytes: 2));
      for (var i = 0; i < 126; i++) {
        File('${dir.path}/$i').createSync();
      }
      expect(await measureTemp(dir), isNull);
    },
  );

  test(
    'temp notifications count only file content changes and stop on error',
    () async {
      final events = StreamController<FileSystemEvent>(sync: true);
      final probe = IOOverrides.runZoned(
        () => TempWriteProbe(Directory.systemTemp),
        fsWatchIsSupported: () => true,
        fsWatch: (_, _, _) => events.stream,
      );
      expect(probe.changes, 0);
      events.add(FileSystemModifyEvent('private', false, false));
      events.add(FileSystemModifyEvent('private', true, true));
      events.add(FileSystemModifyEvent('private', false, true));
      expect(probe.changes, 1);
      events.addError(const FileSystemException('unavailable'));
      expect(probe.changes, isNull);
      await probe.stop();
      expect(events.hasListener, isFalse);
      await events.close();
      expect(TempWriteProbe(null).changes, isNull);
    },
  );

  if (!runtimeBenchmarkEnabled) {
    test(
      'default build does not start a timer, sample or require a binding',
      () async {
        await RuntimeBenchmark.runConfigured();
        expect(
          await RuntimeBenchmark.measure(
            RuntimeCase.coldStart,
            warmUp: Duration.zero,
            duration: const Duration(minutes: 2),
            onStart: () => fail('disabled probe started'),
          ).timeout(const Duration(seconds: 1)),
          isNull,
        );
      },
    );
    return;
  }

  const sample = Duration(milliseconds: 100);
  const drain = Duration(milliseconds: 300);

  testWidgets('empty engine window and stalled feedback reset cleanly', (
    tester,
  ) async {
    var calls = 0;
    final action = RuntimeBenchmark.observeLightAction(() => calls++);
    final first = RuntimeBenchmark.measure(
      RuntimeCase.interaction,
      warmUp: Duration.zero,
      duration: sample,
    );
    action();
    action();
    await tester.pump(sample);
    await tester.pump(drain);
    final data = (await first)!;
    expect(calls, 2);
    expect(data['taps'], 2);
    expect((data['feedback'] as Map)['count'], 0);
    expect(data['frames'], {
      'count': 0,
      'p50_ms': null,
      'p95_ms': null,
      'overflow': 0,
    });
    final next = RuntimeBenchmark.measure(
      RuntimeCase.steadyRoom,
      warmUp: Duration.zero,
      duration: sample,
    );
    await tester.pump(sample + drain);
    final reset = (await next)!;
    expect(reset['taps'], 0);
    expect((reset['feedback'] as Map)['count'], 0);
    expect(reset['usable_us'], isNull);
  });

  testWidgets('discard warm-up and post-window batches, detach callback', (
    tester,
  ) async {
    final dispatcher = tester.binding.platformDispatcher;
    final start = dispatcher.frameData.frameNumber;
    FrameTiming frame(int number) => FrameTiming(
      frameNumber: number,
      vsyncStart: 0,
      buildStart: 1000,
      buildFinish: 1500,
      rasterStart: 1600,
      rasterFinish: 3500,
      rasterFinishWallTime: 123456,
    );
    final result = RuntimeBenchmark.measure(
      RuntimeCase.interaction,
      warmUp: Duration.zero,
      duration: sample,
    );
    dispatcher.onReportTimings!([frame(start), frame(start + 1)]);
    await tester.pump(sample);
    dispatcher.onReportTimings!([frame(dispatcher.frameData.frameNumber + 1)]);
    await tester.pump(drain);
    expect((await result)!['frames'], {
      'count': 1,
      'p50_ms': 3.5,
      'p95_ms': 3.5,
      'overflow': 0,
    });
  });

  testWidgets('only in-window lighting successes contribute, no metadata', (
    tester,
  ) async {
    MetricsService.resetForTesting();
    final metrics = MetricsService.instance;
    final result = RuntimeBenchmark.measure(
      RuntimeCase.interaction,
      warmUp: Duration.zero,
      duration: sample,
    );
    for (final status in MetricStatus.values) {
      metrics.trackIntent(
        'lighting_private',
        status,
        Duration.zero,
        spaceId: 'private',
      );
    }
    metrics.trackIntent('other', MetricStatus.success, Duration.zero);
    metrics.trackIntent(
      'lighting_stale',
      MetricStatus.success,
      const Duration(days: 1),
    );
    metrics.setEnabled(false);
    metrics.trackIntent(
      'lighting_disabled',
      MetricStatus.success,
      Duration.zero,
    );
    await tester.pump(sample + drain);
    final data = (await result)!;
    expect((data['confirmed'] as Map)['count'], 1);
    expect(data['unconfirmed'], 2);
    expect(jsonEncode(data), isNot(contains('private')));
    MetricsService.resetForTesting();
  });

  testWidgets('reject unbounded durations and clean up on fixture failure', (
    tester,
  ) async {
    await expectLater(
      RuntimeBenchmark.measure(
        RuntimeCase.camera,
        warmUp: Duration.zero,
        duration: const Duration(minutes: 3),
      ),
      throwsArgumentError,
    );
    await expectLater(
      RuntimeBenchmark.measure(
        RuntimeCase.camera,
        warmUp: Duration.zero,
        duration: sample,
        onStart: () => throw StateError('stop'),
      ),
      throwsStateError,
    );
    final retry = RuntimeBenchmark.measure(
      RuntimeCase.camera,
      warmUp: Duration.zero,
      duration: sample,
    );
    await tester.pump(sample + drain);
    expect((await retry)!['case'], 'camera');
  });
}
