import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_queue.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderImage;
import 'package:flutter_test/flutter_test.dart';

import '../../../../helpers/screen_service.dart';
import '../../camera_fixtures.dart';

const _interval = Duration(seconds: 2);

void main() {
  late FakeSnapshots snapshots;
  late OverlayManager overlays;

  setUp(() {
    registerTestScreenService();
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    snapshots = FakeSnapshots();
    overlays = OverlayManager()
      ..register(
        AppOverlayEntry(
          id: 'saver',
          displayType: OverlayDisplayType.fullScreen,
          priority: 1,
        ),
      )
      ..register(
        AppOverlayEntry(
          id: 'banner',
          displayType: OverlayDisplayType.banner,
          priority: 1,
        ),
      );
    locator
      ..registerSingleton<CameraSnapshotService>(snapshots)
      ..registerSingleton<OverlayManager>(overlays);
    PaintingBinding.instance.imageCache
      ..clear()
      ..clearLiveImages();
  });

  tearDown(() async {
    locator
      ..unregister<CameraSnapshotService>()
      ..unregister<OverlayManager>();
    overlays.dispose();
  });

  Widget app(Widget home, {bool dark = false}) => MaterialApp(
    theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    home: Scaffold(body: Center(child: home)),
  );

  Widget view({
    String deviceId = 'door',
    CameraPicture? picture,
    bool online = true,
    String? overlayId,
    bool showAge = true,
    Size size = const Size(320, 180),
  }) => SizedBox.fromSize(
    size: size,
    child: CameraSnapshotView(
      deviceId: deviceId,
      semanticLabel: 'Front door',
      picture: picture,
      online: online,
      overlayId: overlayId,
      showAge: showAge,
    ),
  );

  final raw = find.byType(RawImage);
  final skeleton = find.byType(SkeletonBlock);
  final noImage = find.text('No image');

  bool shows(WidgetTester tester) =>
      raw.evaluate().isNotEmpty && tester.widget<RawImage>(raw).image != null;

  /// Checks that nothing is asked for now, whatever the time.
  Future<void> expectPaused(WidgetTester tester) async {
    final asked = snapshots.requests.length;
    await tester.pump(const Duration(seconds: 31));
    expect(snapshots.requests, hasLength(asked));
  }

  Future<void> expectPolling(WidgetTester tester) async {
    final asked = snapshots.requests.length;
    await tester.pump(_interval);
    expect(snapshots.requests.length, greaterThan(asked));
  }

  /// Ends the view's timers before the test does.
  Future<void> close(WidgetTester tester) =>
      tester.pumpWidget(const SizedBox.shrink());

  testWidgets('loads, shows the picture and refreshes it', (tester) async {
    snapshots.result = null;
    await tester.pumpWidget(app(view()));
    expect(skeleton, findsOneWidget);
    expect(snapshots.requests.single.deviceId, 'door');
    expect(snapshots.requests.single.profileId, isNull);
    expect(snapshots.requests.single.highQuality, isFalse);

    snapshots.requests.single.answer.complete(FakeSnapshots.image());
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isTrue);
    expect(skeleton, findsNothing);

    snapshots.result = FakeSnapshots.image;
    await expectPolling(tester);
    await expectPolling(tester);
    expect(shows(tester), isTrue);
    await close(tester);
  });

  testWidgets('stops under another page and goes on when it closes', (
    tester,
  ) async {
    await tester.pumpWidget(app(view()));
    final navigator = tester.state<NavigatorState>(find.byType(Navigator));

    navigator.push(MaterialPageRoute<void>(builder: (_) => const Scaffold()));
    await tester.pumpAndSettle();
    await expectPaused(tester);

    navigator.pop();
    await tester.pumpAndSettle();
    await expectPolling(tester);

    // A sheet leaves the page drawn, and its tickers running.
    showModalBottomSheet<void>(
      context: navigator.context,
      builder: (_) => const SizedBox(height: 50),
    );
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await expectPaused(tester);

    navigator.pop();
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await expectPolling(tester);
    await close(tester);
  });

  testWidgets('stops while a full-screen overlay covers it', (tester) async {
    await tester.pumpWidget(app(view()));

    overlays.show('saver');
    await expectPaused(tester);

    overlays.hide('saver');
    await expectPolling(tester);

    // A banner leaves the page in view.
    overlays.show('banner');
    await expectPolling(tester);
    await close(tester);
  });

  testWidgets('goes on inside an overlay, where there is no route', (
    tester,
  ) async {
    overlays.show('saver');
    await tester.pumpWidget(
      Localizations(
        locale: const Locale('en'),
        delegates: AppLocalizations.localizationsDelegates,
        child: MediaQuery(
          data: const MediaQueryData(),
          child: Directionality(
            textDirection: TextDirection.ltr,
            child: Center(child: view(overlayId: 'saver')),
          ),
        ),
      ),
    );
    await tester.pump();

    await expectPolling(tester);
    await expectPolling(tester);

    // Another one lies over it.
    overlays
      ..register(
        AppOverlayEntry(
          id: 'connection',
          displayType: OverlayDisplayType.fullScreen,
          priority: 1000,
        ),
      )
      ..show('connection');
    await expectPaused(tester);

    overlays.hide('connection');
    await expectPolling(tester);
    await close(tester);
  });

  testWidgets('stops while the app is in the background', (tester) async {
    await tester.pumpWidget(app(view()));

    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await expectPaused(tester);

    for (final state in [
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await expectPolling(tester);
    await close(tester);
  });

  testWidgets('stops while its tickers are off', (tester) async {
    Widget muted(bool enabled) =>
        app(TickerMode(enabled: enabled, child: view()));
    await tester.pumpWidget(muted(true));
    await tester.pumpWidget(muted(false));
    await expectPaused(tester);

    await tester.pumpWidget(muted(true));
    await expectPolling(tester);
    await close(tester);
  });

  testWidgets('stops while the camera is offline, and comes back with it', (
    tester,
  ) async {
    await tester.pumpWidget(app(view(online: false)));
    expect(noImage, findsOneWidget);
    await expectPaused(tester);
    expect(snapshots.requests, isEmpty);

    await tester.pumpWidget(app(view()));
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isTrue);

    // The last picture stays when it goes offline again.
    await tester.pumpWidget(app(view(online: false)));
    await expectPaused(tester);
    expect(shows(tester), isTrue);

    await tester.pumpWidget(app(view()));
    await expectPolling(tester);
    await close(tester);
  });

  testWidgets('another camera or picture starts from nothing', (tester) async {
    await tester.pumpWidget(app(view()));
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isTrue);

    snapshots.result = null;
    await tester.pump(_interval);
    final late = snapshots.requests.last;

    const package = CameraPicture(profileId: 'package', channelId: 'B');
    await tester.pumpWidget(app(view(picture: package)));
    expect(late.token?.isCancelled, isTrue);
    expect(shows(tester), isFalse);
    expect(skeleton, findsOneWidget);
    expect(snapshots.requests.last.profileId, 'package');

    late.answer.complete(FakeSnapshots.image());
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isFalse);

    snapshots.requests.last.answer.complete(FakeSnapshots.image());
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isTrue);

    await tester.pumpWidget(app(view(deviceId: 'garden', picture: package)));
    expect(shows(tester), isFalse);
    expect(snapshots.requests.last.deviceId, 'garden');
    await close(tester);
  });

  testWidgets('background pressure frees both image handles without a frame', (
    tester,
  ) async {
    await tester.pumpWidget(app(view()));
    await tester.pump();
    await decode(tester);
    final still = tester.widget<RawImage>(raw).image!;
    final render = tester.renderObject<RenderImage>(raw);
    final painted = render.image!;
    expect(painted.debugDisposed, isFalse);
    for (final state in [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    try {
      expect(tester.binding.framesEnabled, isFalse);
      tester.binding.handleMemoryPressure();
      tester.binding.handleMemoryPressure();
      expect(still.debugDisposed, isTrue);
      expect(painted.debugDisposed, isTrue);
      expect(render.image, isNull);
      expect(snapshots.requests, hasLength(1));
    } finally {
      for (final state in [
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(state);
      }
    }
    await tester.pump();
    expect(shows(tester), isFalse);
    await expectPolling(tester);
    await decode(tester);
    expect(shows(tester), isTrue);
    await close(tester);
  });

  testWidgets('pressure releases a covered frame and keeps the alert', (
    tester,
  ) async {
    Widget stack({bool ringing = false}) => app(
      Stack(
        children: [
          view(),
          if (ringing) view(deviceId: 'ring', overlayId: 'saver'),
        ],
      ),
    );

    await tester.pumpWidget(stack());
    await tester.pump();
    await decode(tester);
    final covered = tester.widget<RawImage>(raw).image!;
    overlays.show('saver');
    await tester.pumpWidget(stack(ringing: true));
    await tester.pump();
    await decode(tester);
    expect(raw, findsNWidgets(2));
    final ring = tester.widget<RawImage>(raw.last).image!;

    tester.binding.handleMemoryPressure();
    await tester.pump();
    expect(covered.debugDisposed, isTrue);
    expect(ring.debugDisposed, isFalse);
    expect(tester.widget<RawImage>(raw).image, same(ring));
    await tester.pump(_interval);
    expect(snapshots.countFor('door'), 1);
    expect(snapshots.countFor('ring'), 2);
    await close(tester);
    expect(ring.debugDisposed, isTrue);
  });

  testWidgets('a ring starts before slow cancelled downloads settle', (
    tester,
  ) async {
    snapshots.result = null;
    Widget stack({bool ringing = false}) => app(
      Stack(
        children: [
          for (var i = 0; i < 5; i++) view(deviceId: 'tile-$i'),
          if (ringing) view(deviceId: 'ring', overlayId: 'saver'),
        ],
      ),
    );
    await tester.pumpWidget(stack());
    expect(snapshots.requests, hasLength(2));
    overlays.show('saver');
    await tester.pumpWidget(stack(ringing: true));
    expect(snapshots.requests, hasLength(3));
    expect(snapshots.requests.last.deviceId, 'ring');
    snapshots.requests.last.answer.complete(FakeSnapshots.image());
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isTrue);
    for (final request in snapshots.requests.take(2)) {
      expect(request.token?.isCancelled, isTrue);
      request.answer.complete(FakeSnapshots.image());
    }
    await tester.pump();
    await decode(tester);
    expect(snapshots.requests, hasLength(3));
    expect(raw, findsOneWidget);
    await close(tester);
  });

  testWidgets('a new camera service has no outstanding work from setup', (
    tester,
  ) async {
    snapshots.result = null;
    await tester.pumpWidget(
      app(
        Stack(
          children: [
            view(),
            view(deviceId: 'garage'),
          ],
        ),
      ),
    );
    expect(snapshots.requests, hasLength(2));
    await close(tester);

    final replacement = FakeSnapshots();
    locator
      ..unregister<CameraSnapshotService>()
      ..registerSingleton<CameraSnapshotService>(replacement);
    await tester.pumpWidget(app(view()));
    expect(replacement.requests, hasLength(1));
    for (final request in snapshots.requests) {
      expect(request.token?.isCancelled, isTrue);
      request.answer.complete(FakeSnapshots.image());
    }
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isTrue);
    await close(tester);
  });

  testWidgets('a frame finished during coverage is disposed before display', (
    tester,
  ) async {
    snapshots.result = null;
    await tester.pumpWidget(app(view()));
    ui.Image? lateImage;
    final previous = ui.Image.onCreate;
    try {
      // Hide between the native frame completing and its Future being read.
      ui.Image.onCreate = (image) {
        previous?.call(image);
        if (lateImage != null) return;
        lateImage = image;
        overlays.show('saver');
      };
      snapshots.requests.single.answer.complete(FakeSnapshots.image());
      await tester.pump();
      await decode(tester);
    } finally {
      ui.Image.onCreate = previous;
    }
    expect(lateImage?.debugDisposed, isTrue);
    expect(raw, findsNothing);
    overlays.hide('saver');
    await tester.pump();
    await decode(tester);
    expect(shows(tester), isTrue);
    expect(snapshots.requests, hasLength(1));
    await close(tester);
  });

  testWidgets('days on one page do not fill the image cache', (tester) async {
    await tester.pumpWidget(app(view()));
    await tester.pump();
    await decode(tester);
    for (var i = 0; i < 50; i++) {
      await tester.pump(_interval);
      await decode(tester);
      expect(cachedImages(), 0);
    }
    expect(snapshots.requests.length, greaterThan(50));
    expect(shows(tester), isTrue);

    await close(tester);
    await tester.pump();
    expect(cachedImages(), 0);
    expect(PaintingBinding.instance.imageCache.liveImageCount, 0);
  });

  testWidgets('pictures that come faster than they decode do not pile up', (
    tester,
  ) async {
    await tester.pumpWidget(app(view()));
    for (var i = 0; i < 20; i++) {
      // No real time passes, so none is decoded.
      await tester.pump(_interval);
      await tester.pump();
    }
    expect(snapshots.requests.length, greaterThan(15));
    expect(cachedImages(), 0);
    await close(tester);
    await tester.pump();
    expect(cachedImages(), 0);
  });

  testWidgets(
    'decode overflow keeps the last frame and retries the same bytes offline',
    (tester) async {
      await tester.pumpWidget(app(view()));
      await tester.pump();
      await decode(tester);
      final old = tester.widget<RawImage>(raw).image!;
      final queue = SnapshotQueues.of(snapshots).decodes;
      final release = Completer<int>();
      for (var i = 0; i < queue.parallel + SnapshotQueue.maxWaiting; i++) {
        expect(
          queue.run(CancelToken(), () => release.future, alert: false),
          isNotNull,
        );
      }

      await tester.pump(_interval);
      await tester.pump();
      await tester.pumpWidget(app(view(online: false)));
      expect(snapshots.requests, hasLength(2));
      expect(tester.widget<RawImage>(raw).image, same(old));
      expect(old.debugDisposed, isFalse);
      expect(noImage, findsNothing);

      // Even without another fetch, the new picture should replace the old one.
      release.complete(0);
      await tester.pump();
      await decode(tester);
      expect(tester.widget<RawImage>(raw).image, isNot(same(old)));
      expect(old.debugDisposed, isTrue);
      expect(snapshots.requests, hasLength(2));
      await close(tester);
    },
  );

  testWidgets('bytes that are no picture say so, and the next one shows', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    snapshots.result = () => SnapshotImage(
      bytes: Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]),
      takenAt: DateTime.now(),
    );
    await tester.pumpWidget(app(view()));
    await tester.pump();
    await decode(tester);
    expect(tester.takeException(), isNull);
    expect(noImage, findsOneWidget);
    expect(find.bySemanticsLabel('Front door, No image'), findsOneWidget);
    expect(cachedImages(), 0);

    // It counts as a failure: the next request waits longer.
    final asked = snapshots.requests.length;
    await tester.pump(const Duration(milliseconds: 3900));
    expect(snapshots.requests, hasLength(asked));

    snapshots.result = FakeSnapshots.image;
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump();
    await decode(tester);
    expect(noImage, findsNothing);
    expect(shows(tester), isTrue);
    expect(tester.takeException(), isNull);
    await close(tester);
    handle.dispose();
  });

  testWidgets('an old picture says how old it is, aloud too', (tester) async {
    final handle = tester.ensureSemantics();
    snapshots.result = () => FakeSnapshots.image(const Duration(minutes: 2));
    await tester.pumpWidget(app(view()));
    await tester.pump();
    await decode(tester);
    expect(find.text('2 min ago'), findsOneWidget);
    expect(find.bySemanticsLabel('Front door, 2 min ago'), findsOneWidget);

    await tester.pumpWidget(app(view(showAge: false)));
    expect(find.text('2 min ago'), findsNothing);
    expect(find.bySemanticsLabel('Front door, 2 min ago'), findsOneWidget);

    snapshots.result = FakeSnapshots.image;
    await tester.pump(_interval);
    await tester.pump();
    await decode(tester);
    expect(find.bySemanticsLabel('Front door'), findsOneWidget);

    snapshots.result = () => const SnapshotFailure(supported: false);
    await tester.pumpWidget(app(view(deviceId: 'garden')));
    await tester.pump();
    expect(find.bySemanticsLabel('Front door, No image'), findsOneWidget);
    await close(tester);
    handle.dispose();
  });

  testWidgets('a picture that stopped refreshing is never "just now"', (
    tester,
  ) async {
    for (final (seconds, word) in [
      (5, null),
      (15, 'under 1 min ago'),
      (55, 'under 1 min ago'),
      (65, '1 min ago'),
    ]) {
      snapshots.result = () => FakeSnapshots.image(Duration(seconds: seconds));
      await tester.pumpWidget(app(view(deviceId: 'camera-$seconds')));
      await tester.pump();
      await decode(tester);
      expect(find.text('just now'), findsNothing, reason: '$seconds s');
      expect(
        find.textContaining('min ago'),
        word == null ? findsNothing : findsOneWidget,
        reason: '$seconds s',
      );
      if (word != null) expect(find.text(word), findsOneWidget);
    }
    await close(tester);
  });

  testWidgets('fits any space; a narrow one drops the words', (tester) async {
    for (final dark in [false, true]) {
      for (final size in const [
        Size(20, 12),
        Size(80, 45),
        Size(95, 160),
        Size(96, 56),
        Size(400, 20),
        Size(320, 180),
        Size(180, 600),
      ]) {
        for (final (result, word) in [
          (() => const SnapshotFailure(), 'No image'),
          (() => FakeSnapshots.image(const Duration(minutes: 3)), '3 min ago'),
        ]) {
          snapshots.result = result;
          await tester.pumpWidget(
            app(
              view(deviceId: '$size$word$dark', size: size),
              dark: dark,
            ),
          );
          await tester.pump();
          await decode(tester);
          expect(tester.takeException(), isNull, reason: '$size $word');
          final narrow =
              size.width < 96 || (word == 'No image' && size.height < 56);
          expect(
            find.text(word),
            narrow ? findsNothing : findsOneWidget,
            reason: '$size $word',
          );
        }
      }
    }
    await close(tester);
  });
}
