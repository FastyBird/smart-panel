import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_layout.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/doorbell_ring_view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../../../helpers/screen_service.dart';
import '../../../cameras/camera_fixtures.dart';
import '../../overlay_fixtures.dart';

const _sizes = {
  'XS': Size(400, 240),
  'S': Size(480, 320),
  'M': Size(480, 480),
  'M+': Size(640, 400),
  'L': Size(960, 540),
  'portrait': Size(360, 640),
  '208': Size(208, 400),
  'square': Size(240, 240),
};

void main() {
  late FakeSnapshots snapshots;
  late FakeCameras cameras;
  late FakeDevices devices;
  late OverlayManager overlays;
  late List<String> tapped;

  setUp(() {
    registerTestScreenService();
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    snapshots = FakeSnapshots();
    cameras = FakeCameras();
    devices = FakeDevices()..set(doorbell('door', name: 'Front door'));
    overlays = OverlayManager()
      ..register(
        AppOverlayEntry(
          id: 'doorbell:ring',
          displayType: OverlayDisplayType.fullScreen,
          priority: 90,
          isActive: true,
        ),
      );
    tapped = [];
    locator
      ..registerSingleton<CameraSnapshotService>(snapshots)
      ..registerSingleton<CamerasRepository>(cameras)
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<OverlayManager>(overlays);
  });

  tearDown(() {
    locator
      ..unregister<CameraSnapshotService>()
      ..unregister<CamerasRepository>()
      ..unregister<DevicesService>()
      ..unregister<OverlayManager>();
  });

  Future<void> pump(
    WidgetTester tester, {
    Size size = const Size(480, 320),
    String language = 'en',
    bool dark = false,
    double textScale = 1,
    DateTime? rangAt,
  }) {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    return tester.pumpWidget(
      MaterialApp(
        theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
        themeAnimationDuration: Duration.zero,
        locale: Locale(language),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // As the overlays are drawn: over the navigator.
        builder: (context, _) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: DoorbellRingView(
            deviceId: 'door',
            overlayId: 'doorbell:ring',
            rangAt: rangAt ?? DateTime(2026, 12, 19, 21, 47),
            sizeClass: ScreenService.sizeClassFor(size.shortestSide),
            onOpen: () => tapped.add('open'),
            onDismiss: () => tapped.add('dismiss'),
          ),
        ),
        home: const SizedBox.shrink(),
      ),
    );
  }

  Future<void> close(WidgetTester tester) =>
      tester.pumpWidget(const SizedBox.shrink());

  final picture = find.byType(CameraSnapshotView);
  final bell = find.byKey(const ValueKey('doorbell-ring-bell'));

  testWidgets('shows the picture, the name, the time and two buttons', (
    tester,
  ) async {
    await pump(tester);

    final view = tester.widget<CameraSnapshotView>(picture);
    expect(view.deviceId, 'door');
    expect(view.semanticLabel, 'Front door');
    expect(view.fit, BoxFit.contain);
    expect(view.interval, const Duration(seconds: 2));
    expect(view.overlayId, 'doorbell:ring');
    expect(view.online, isTrue);
    expect(bell, findsNothing);
    expect(find.text('Front door'), findsOneWidget);
    expect(find.text('Ringing · 21:47'), findsOneWidget);

    await tester.tap(find.text('Details'));
    await tester.tap(find.text('Dismiss'));
    expect(tapped, ['open', 'dismiss']);

    // A tap on the picture does nothing.
    await tester.tap(picture);
    expect(tapped, hasLength(2));
    await close(tester);
  });

  testWidgets('the time the server gives is shown in the local one', (
    tester,
  ) async {
    final local = DateTime(2026, 12, 19, 7, 5);
    await pump(tester, rangAt: local.toUtc());
    expect(find.text('Ringing · 07:05'), findsOneWidget);
    await close(tester);
  });

  testWidgets('the picture refreshes while the overlay covers the pages', (
    tester,
  ) async {
    await pump(tester);
    final asked = snapshots.requests.length;
    await tester.pump(const Duration(seconds: 2));
    await tester.pump(const Duration(seconds: 2));
    expect(snapshots.requests.length, greaterThanOrEqualTo(asked + 2));
    await close(tester);
  });

  testWidgets('shows the bell for a doorbell without pictures', (tester) async {
    cameras.set(const CameraModel(deviceId: 'door', hasPictures: false));
    await pump(tester);
    expect(picture, findsNothing);
    expect(bell, findsOneWidget);
    expect(find.text('Front door'), findsOneWidget);
    expect(find.text('Ringing · 21:47'), findsOneWidget);
    expect(snapshots.requests, isEmpty);

    // A doorbell without a camera is not even looked up.
    cameras.loaded.clear();
    await close(tester);
    devices.set(doorbell('door', cameras: const []));
    await pump(tester);
    expect(bell, findsOneWidget);
    expect(cameras.loaded, isEmpty);
    await close(tester);
  });

  testWidgets('follows what becomes known of the camera', (tester) async {
    await pump(tester);
    expect(picture, findsOneWidget);
    final state = tester.state(picture);

    // Its profiles are known now: the picture is the same one.
    cameras.set(
      const CameraModel(
        deviceId: 'door',
        hasPictures: true,
        pictures: [
          CameraPicture(channelId: 'camera'),
          CameraPicture(profileId: 'package', channelId: 'package'),
        ],
      ),
    );
    await tester.pump();
    expect(tester.state(picture), state);

    cameras.set(const CameraModel(deviceId: 'door', hasPictures: false));
    await tester.pump();
    expect(bell, findsOneWidget);
    await close(tester);
  });

  testWidgets('looks the camera up again when its channels change', (
    tester,
  ) async {
    await pump(tester);
    expect(cameras.loaded, ['door']);

    // Something else about the device changed.
    devices.set(doorbell('door', name: 'Porch'));
    await tester.pump();
    expect(find.text('Porch'), findsOneWidget);
    expect(cameras.loaded, ['door']);

    devices.set(doorbell('door', cameras: const ['camera', 'package']));
    await tester.pump();
    expect(cameras.loaded, ['door', 'door']);

    devices.set(doorbell('door', cameras: const []));
    await tester.pump();
    expect(bell, findsOneWidget);
    expect(cameras.loaded, hasLength(2));

    devices.set(doorbell('door'));
    await tester.pump();
    expect(picture, findsOneWidget);
    expect(cameras.loaded, hasLength(3));
    await close(tester);
  });

  testWidgets('repeats a lookup that failed until it goes', (tester) async {
    cameras.answers = false;
    await pump(tester);
    expect(cameras.loaded, hasLength(1));
    await tester.pump(const Duration(seconds: 5));
    expect(cameras.loaded, hasLength(2));

    await close(tester);
    await tester.pump(const Duration(minutes: 5));
    expect(cameras.loaded, hasLength(2));
    expect(devices.isListenedTo, isFalse);
  });

  testWidgets('asks nothing of a doorbell that is offline', (tester) async {
    devices.set(doorbell('door', online: false));
    await pump(tester);
    expect(find.text('No image'), findsOneWidget);
    expect(snapshots.requests, isEmpty);

    devices.set(doorbell('door'));
    await tester.pump();
    expect(snapshots.requests, isNotEmpty);
    await close(tester);
  });

  testWidgets('puts the picture beside the words on a wide screen', (
    tester,
  ) async {
    await pump(tester, size: const Size(640, 400));
    final state = tester.state(picture);
    expect(
      tester.getRect(picture).right,
      lessThanOrEqualTo(tester.getRect(find.text('Front door')).left),
    );

    for (final size in const [Size(400, 640), Size(240, 240)]) {
      await pump(tester, size: size);
      expect(
        tester.getRect(picture).bottom,
        lessThanOrEqualTo(tester.getRect(find.text('Front door')).top),
      );
      // The panel was turned: the picture goes on.
      expect(tester.state(picture), state);
    }
    await close(tester);
  });

  testWidgets('fits every size, language and theme, with and without a '
      'picture', (tester) async {
    for (final pictures in [true, false]) {
      cameras.set(CameraModel(deviceId: 'door', hasPictures: pictures));
      devices.set(
        doorbell('door', name: 'The doorbell at the gate to the back garden'),
      );
      for (final MapEntry(key: name, value: size) in _sizes.entries) {
        for (final language in ['en', 'cs', 'de', 'es', 'pl', 'sk']) {
          for (final (dark, textScale) in [(false, 1.0), (true, 2.0)]) {
            await pump(
              tester,
              size: size,
              language: language,
              dark: dark,
              textScale: textScale,
            );
            final reason = '$name $language $textScale';
            expect(tester.takeException(), isNull, reason: reason);
            if (textScale > 1) continue;
            // The whole of both buttons is on the screen.
            final buttons = find.byType(OverlayActionButton);
            expect(buttons, findsNWidgets(2), reason: reason);
            for (final button in buttons.evaluate()) {
              final rect = tester.getRect(find.byWidget(button.widget));
              expect(
                (Offset.zero & size).expandToInclude(rect),
                Offset.zero & size,
                reason: reason,
              );
            }
            if (pictures) {
              expect(
                tester.getSize(picture).shortestSide,
                greaterThanOrEqualTo(90),
                reason: reason,
              );
            }
          }
        }
      }
    }
    await close(tester);
  });

  testWidgets('a screen reader hears who rings, and when', (tester) async {
    final handle = tester.ensureSemantics();
    await pump(tester);
    expect(
      tester.getSemantics(find.text('Ringing · 21:47')),
      isSemantics(isLiveRegion: true, label: 'Ringing · 21:47'),
    );
    expect(find.bySemanticsLabel('Front door'), findsWidgets);
    handle.dispose();
    await close(tester);
  });
}
