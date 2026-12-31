import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/runtime_benchmark.dart';
import 'package:fastybird_smart_panel/core/services/runtime_counters.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_look.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_panel.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/doorbell_ring_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/room_domain_card.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/room_overview_model_builder.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

/// Real engine timings and real PNG decoding. All pictures and results are
/// local. Copy just this fixture to the comparison checkout.
void main() {
  test(
    'DRO-4 repeated routes, pressure and doorbell',
    _run,
    timeout: const Timeout(Duration(minutes: 8)),
  );
}

class _Counter {
  int active = 0;
  int peak = 0;
  int count = 0;

  void start() {
    count++;
    peak = math.max(peak, ++active);
  }

  Map<String, int> get result => {'count': count, 'peak': peak, 'end': active};
}

class _Overlays extends OverlayManager {
  final listeners = _Counter();

  @override
  void addListener(VoidCallback listener) {
    listeners.start();
    super.addListener(listener);
  }

  @override
  void removeListener(VoidCallback listener) {
    listeners.active--;
    super.removeListener(listener);
  }
}

class _Binding extends WidgetsFlutterBinding {
  final codecs = _Counter();

  @override
  Future<ui.Codec> instantiateImageCodecWithSize(
    ui.ImmutableBuffer buffer, {
    ui.TargetImageSizeCallback? getTargetSize,
  }) async {
    codecs.start();
    try {
      final codec = await super.instantiateImageCodecWithSize(
        buffer,
        getTargetSize: getTargetSize,
      );
      return _Codec(codec, codecs);
    } catch (_) {
      codecs.active--;
      rethrow;
    }
  }
}

/// Count through completion of the actual first frame, including codec setup.
class _Codec implements ui.Codec {
  _Codec(this.inner, this.counter);
  final ui.Codec inner;
  final _Counter counter;
  bool pending = true;

  void _done() {
    if (pending) counter.active--;
    pending = false;
  }

  @override
  Future<ui.FrameInfo> getNextFrame() =>
      inner.getNextFrame().whenComplete(_done);

  @override
  void dispose() {
    _done();
    inner.dispose();
  }

  @override
  int get frameCount => inner.frameCount;

  @override
  int get repetitionCount => inner.repetitionCount;
}

Future<Uint8List> _picture() async {
  final recorder = ui.PictureRecorder();
  Canvas(recorder).drawColor(Colors.blue, BlendMode.src);
  final picture = recorder.endRecording();
  final image = await picture.toImage(1200, 1600);
  picture.dispose();
  final png = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  return png!.buffer.asUint8List();
}

class _Snapshots implements CameraSnapshotService {
  _Snapshots(this.png);
  final Uint8List png;
  final requests = _Counter();
  Completer<void>? slow;
  CancelToken? token;

  @override
  Future<SnapshotResult> fetch(
    String deviceId, {
    String? profileId,
    bool highQuality = false,
    CancelToken? cancelToken,
  }) async {
    requests.start();
    try {
      if (deviceId == 'slow') {
        token = cancelToken;
        slow = Completer<void>();
        await slow!.future; // Deliberately ignores cancellation.
      } else {
        await Future<void>.delayed(const Duration(milliseconds: 8));
      }
      if (deviceId == 'failed') return const SnapshotFailure();
      return SnapshotImage(
        bytes: Uint8List.fromList(png),
        takenAt: DateTime.now().subtract(
          Duration(
            minutes: switch (deviceId) {
              'expired' => 6,
              'stale' => 2,
              _ => 0,
            },
          ),
        ),
      );
    } finally {
      requests.active--;
    }
  }

  void finishLate() {
    expect(token?.isCancelled, isTrue);
    slow!.complete();
    slow = null;
    token = null;
  }
}

Widget _camera(String id) => CameraSnapshotView(
  deviceId: id,
  semanticLabel: id,
  highQuality: id == 'full',
  overlayId: id == 'ring' ? id : null,
  fit: BoxFit.contain,
);

final _weather = SkyPanelView(
  look: SkyLook.of(SkyDayPart.day, SkyWeather.rain),
  time: '12:00',
  date: 'Wednesday 30 December',
  weather: const SkyWeatherInfo(
    temperature: '6°',
    label: 'Rain',
    icon: Icons.water_drop,
  ),
  landscape: true,
);

final _room = Center(
  child: SizedBox(
    width: 240,
    height: 160,
    child: RoomDomainCard(
      card: const DomainCardInfo(
        domain: DomainType.lights,
        title: 'Light',
        icon: Icons.lightbulb,
        primaryValue: '1',
        subtitle: 'Fixture',
        isActive: true,
      ),
      onOpen: () {},
    ),
  ),
);

final _grid = Center(
  child: SizedBox(
    width: 640,
    height: 180,
    child: Wrap(
      children: [
        for (final id in [
          'a',
          'b',
          'c',
          'd',
          'stale',
          'failed',
          'expired',
          'slow',
        ])
          SizedBox(
            width: 160,
            height: 90,
            child: CameraSnapshotView(
              deviceId: id,
              semanticLabel: id,
              interval: const Duration(seconds: 5),
            ),
          ),
      ],
    ),
  ),
);

List<ui.Image> get _images => [
  for (final element in find.byType(RawImage).evaluate())
    if ((element.widget as RawImage).image case final image?) image,
];

int get _bytes =>
    _images.fold(0, (n, image) => n + image.width * image.height * 4);

Future<void> _until(bool Function() ready) async {
  final timer = Stopwatch()..start();
  while (!ready()) {
    if (timer.elapsed > const Duration(seconds: 5)) {
      fail('Timed out with ${_images.length} pictures');
    }
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
}

int _rank(List<int> values, int percentile) =>
    (values.toList()..sort())[(values.length * percentile / 100).ceil() - 1];

Map<String, int> _distribution(List<int> values) => {
  'p50': _rank(values, 50),
  'p95': _rank(values, 95),
  'max': _rank(values, 100),
};

Future<void> _run() async {
  final binding = _Binding();
  final view = binding.platformDispatcher.views.single;
  final screen = ScreenService(
    screenWidth: view.physicalSize.width,
    screenHeight: view.physicalSize.height,
    pixelRatio: view.devicePixelRatio,
  );
  final snapshots = _Snapshots(await _picture());
  final overlays = _Overlays();
  overlays.register(
    AppOverlayEntry(
      id: 'ring',
      displayType: OverlayDisplayType.fullScreen,
      priority: 100,
      customBuilder: (_) => DoorbellRingLayout(
        name: 'Door',
        rangAt: DateTime(2026, 12, 30, 12),
        picture: _camera('ring'),
        onOpen: () {},
        onDismiss: () => overlays.hide('ring'),
      ),
    ),
  );
  locator
    ..registerSingleton(screen)
    ..registerSingleton(VisualDensityService(pixelRatio: view.devicePixelRatio))
    ..registerSingleton<CameraSnapshotService>(snapshots)
    ..registerSingleton<OverlayManager>(overlays);
  addTearDown(screen.dispose);
  addTearDown(overlays.dispose);
  addTearDown(() => locator.reset());
  final key = GlobalKey<NavigatorState>();
  runApp(
    ChangeNotifierProvider<OverlayManager>.value(
      value: overlays,
      child: MaterialApp(
        navigatorKey: key,
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        locale: const Locale('en'),
        builder: (_, child) => PanelLayers(child: child!),
        home: _room,
      ),
    ),
  );
  await _until(() => key.currentState != null);
  final navigator = key.currentState!;
  final initialListeners = overlays.listeners.active;
  final cache = binding.imageCache;
  final rss = <int>[];
  final grid = <int>[];
  final detail = <int>[];
  final pressure = <int>[];
  final frames = RuntimeHistogram();
  final ringTime = RuntimeHistogram(bucketUs: 1000);

  Future<void> push(Widget page) async {
    unawaited(
      navigator.push(
        PageRouteBuilder<void>(
          pageBuilder: (_, _, _) => page,
          transitionDuration: Duration.zero,
          reverseTransitionDuration: Duration.zero,
        ),
      ),
    );
    await binding.endOfFrame;
  }

  Future<void> pop() async {
    navigator.pop();
    await binding.endOfFrame;
    await binding.endOfFrame;
  }

  Future<void> cycle({required bool measure}) async {
    await push(_weather);
    expect(find.text('6°'), findsOneWidget);
    await pop();
    await push(_grid);
    await _until(
      () =>
          snapshots.slow != null &&
          _images.length == 5 &&
          find.text('2 min ago').evaluate().length == 1 &&
          find.text('No image').evaluate().length == 2,
    );
    expect(find.text('2 min ago'), findsOneWidget);
    expect(find.text('No image'), findsNWidgets(2));
    if (measure) grid.add(_bytes);
    final timer = Stopwatch()..start();
    overlays.show('ring');
    await _until(
      () => find
          .descendant(
            of: find.byType(DoorbellRingLayout),
            matching: find.byType(RawImage),
          )
          .evaluate()
          .isNotEmpty,
    );
    if (measure) ringTime.add(timer.elapsed);
    snapshots.finishLate();
    final count = snapshots.requests.count;
    binding.handleMemoryPressure();
    await binding.endOfFrame;
    await binding.endOfFrame;
    expect(snapshots.requests.count, count);
    expect(find.text('Dismiss'), findsOneWidget);
    if (measure) pressure.add(_bytes);
    await pop();
    overlays.hide('ring');
    await binding.endOfFrame;
    final id = ValueNotifier('slow');
    await push(
      ValueListenableBuilder<String>(
        valueListenable: id,
        builder: (_, name, _) => Center(
          child: SizedBox(width: 480, height: 240, child: _camera(name)),
        ),
      ),
    );
    await _until(() => snapshots.slow != null);
    id.value = 'full';
    await binding.endOfFrame;
    snapshots.finishLate();
    await _until(() => _images.length == 1 && snapshots.requests.active == 0);
    if (measure) detail.add(_bytes);
    await pop();
    id.dispose();
    expect(find.byType(RoomDomainCard), findsOneWidget);
    expect(overlays.listeners.active, initialListeners);
    expect(
      cache.currentSize + cache.pendingImageCount + cache.liveImageCount,
      0,
    );
    expect(binding.codecs.active, 0);
    expect(_images, isEmpty);
    if (measure) rss.add(ProcessInfo.currentRss);
  }

  for (var i = 0; i < 10; i++) {
    await cycle(measure: false);
  }
  final start = binding.platformDispatcher.frameData.frameNumber;
  int? end;
  void timings(List<ui.FrameTiming> batch) {
    for (final frame in batch) {
      if (frame.frameNumber > start &&
          (end == null || frame.frameNumber <= end)) {
        frames.add(frame.totalSpan);
      }
    }
  }

  binding.addTimingsCallback(timings);
  final before = RuntimeCounters.capture();
  final elapsed = Stopwatch()..start();
  final requests = snapshots.requests.count;
  final decodes = binding.codecs.count;
  for (var i = 0; i < 100; i++) {
    await cycle(measure: true);
  }
  elapsed.stop();
  final after = RuntimeCounters.capture();
  end = binding.platformDispatcher.frameData.frameNumber;
  await Future<void>.delayed(const Duration(milliseconds: 300));
  binding.removeTimingsCallback(timings);
  final first = _rank(rss.sublist(0, 10), 50);
  final last = _rank(rss.sublist(90), 50);
  final report = {
    'size': [
      view.physicalSize.width,
      view.physicalSize.height,
      view.devicePixelRatio,
    ],
    'png': snapshots.png.length,
    'elapsed_ms': elapsed.elapsedMilliseconds,
    'frames': frames.summary(),
    'ring_ms': ringTime.summary(),
    'fetches': snapshots.requests.count - requests,
    'decodes': binding.codecs.count - decodes,
    'fetch_peak': snapshots.requests.peak,
    'decode_peak': binding.codecs.peak,
    'overlay_listeners': overlays.listeners.result,
    'grid_bytes': _distribution(grid),
    'pressure_bytes': _distribution(pressure),
    'detail_bytes': _distribution(detail),
    'room_rss': _distribution(rss),
    'first_last': [first, last],
    ...before.changesTo(after, elapsed.elapsed),
  };
  debugPrintSynchronously('DRO4_FIXTURE ${jsonEncode(report)}');
  runApp(const SizedBox.shrink());
  await binding.endOfFrame;
  await binding.endOfFrame;
  expect(overlays.listeners.active, 0);
  expect(
    last - first,
    lessThanOrEqualTo(math.max(first * 0.15, 16 * 1024 * 1024)),
  );
}
