import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_tile.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_lookup.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../../../helpers/screen_service.dart';
import '../../../devices/presentation/device_details/device_state_fixtures.dart';
import '../../camera_fixtures.dart';

void main() {
  late FakeSnapshots snapshots;
  late FakeCameras cameras;
  late List<String> opened;

  setUp(() {
    registerTestScreenService();
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    snapshots = FakeSnapshots();
    cameras = FakeCameras();
    opened = [];
    locator
      ..registerSingleton<CameraSnapshotService>(snapshots)
      ..registerSingleton<CamerasRepository>(cameras);
  });

  tearDown(() {
    locator
      ..unregister<CameraSnapshotService>()
      ..unregister<CamerasRepository>();
  });

  DeviceView camera(
    String id, {
    String? name,
    bool online = true,
    bool person = false,
    List<String> cameraChannels = const [],
  }) => DeviceView(
    id: id,
    type: 'test',
    category: Kind.camera,
    name: name ?? id,
    isOnline: online,
    channels: [
      channel('$id-person', Ch.objectDetection, [
        P(Prop.detected, person),
        const P(Prop.objectType, 'person'),
      ]),
      for (final id in cameraChannels) channel(id, Ch.camera, const []),
    ],
  );

  Future<void> pump(
    WidgetTester tester,
    List<DeviceView> list, {
    Size size = const Size(400, 300),
    ScreenSizeClass sizeClass = ScreenSizeClass.regular,
    bool dark = false,
    double textScale = 1,
  }) => tester.pumpWidget(
    MaterialApp(
      theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(
          context,
        ).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Scaffold(
        body: Center(
          child: SizedBox.fromSize(
            size: size,
            child: CameraGrid(
              cameras: list,
              sizeClass: sizeClass,
              onOpen: (c) => opened.add(c.id),
            ),
          ),
        ),
      ),
    ),
  );

  Future<void> close(WidgetTester tester) =>
      tester.pumpWidget(const SizedBox.shrink());

  testWidgets('a tile shows its picture, name and detections, and opens', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await pump(tester, [
      camera('a', name: 'Yard', person: true),
      camera('b', name: 'Garage', online: false, person: true),
    ]);
    await tester.pump();
    await decode(tester);

    final yard = find.byKey(const ValueKey('camera-a'));
    Finder within(Finder tile, String text) =>
        find.descendant(of: tile, matching: find.text(text));
    final picture = tester.getSize(
      find.descendant(of: yard, matching: find.byType(CameraSnapshotView)),
    );
    expect(picture.width / picture.height, closeTo(16 / 9, 0.03));
    expect(within(yard, 'Yard'), findsOneWidget);
    expect(within(yard, 'Person'), findsOneWidget);
    expect(within(yard, 'Offline'), findsNothing);

    final garage = find.byKey(const ValueKey('camera-b'));
    expect(within(garage, 'Offline'), findsOneWidget);
    expect(within(garage, 'Person'), findsNothing);
    expect(within(garage, 'No image'), findsOneWidget);
    expect(snapshots.countFor('b'), 0);

    expect(
      tester.getSemantics(yard),
      isSemantics(label: 'Yard\nPerson', isButton: true, hasTapAction: true),
    );
    await tester.tap(yard);
    expect(opened, ['a']);
    await close(tester);
    handle.dispose();
  });

  testWidgets('a tile asks every 5 s; one without pictures never does', (
    tester,
  ) async {
    cameras.set(const CameraModel(deviceId: 'b', hasPictures: false));
    await pump(tester, [camera('a'), camera('b')]);
    expect(snapshots.countFor('a'), 1);
    // Real time passes too, more of it on a busy machine.
    await tester.pump(const Duration(seconds: 4));
    expect(snapshots.countFor('a'), 1);
    await tester.pump(const Duration(milliseconds: 1100));
    expect(snapshots.countFor('a'), 2);

    await tester.pump(const Duration(seconds: 31));
    expect(snapshots.countFor('b'), 0);
    expect(find.text('No image'), findsOneWidget);

    // Its integration learns to provide them.
    cameras.set(
      const CameraModel(
        deviceId: 'b',
        hasPictures: true,
        pictures: [CameraPicture()],
      ),
    );
    await tester.pump();
    expect(snapshots.countFor('b'), 1);
    expect(snapshots.requests.every((r) => r.profileId == null), isTrue);
    expect(snapshots.requests.every((r) => !r.highQuality), isTrue);
    await close(tester);
  });

  testWidgets('loads the cameras once, and one that is added by itself', (
    tester,
  ) async {
    await pump(tester, [camera('a')]);
    expect(cameras.listed, 1);

    await pump(tester, [camera('a', person: true)]);
    expect(cameras.loaded, isEmpty);

    await pump(tester, [camera('a'), camera('b')]);
    expect(cameras.loaded, ['b']);
    expect(cameras.listed, 1);
    await close(tester);
  });

  testWidgets('loads a camera again when its camera channels change', (
    tester,
  ) async {
    await pump(tester, [
      camera('a', cameraChannels: ['main']),
      camera('b'),
    ]);
    await pump(tester, [
      camera('a', cameraChannels: ['main', 'package']),
      camera('b'),
    ]);
    expect(cameras.loaded, ['a']);

    // The order of the channels says nothing.
    await pump(tester, [
      camera('a', cameraChannels: ['package', 'main']),
      camera('b'),
    ]);
    expect(cameras.loaded, ['a']);

    await pump(tester, [
      camera('a', cameraChannels: ['main']),
      camera('b'),
    ]);
    expect(cameras.loaded, ['a', 'a']);
    expect(cameras.listed, 1);
    await close(tester);
  });

  testWidgets('asks again after a failure, until it is answered or gone', (
    tester,
  ) async {
    cameras.answers = false;
    await pump(tester, [camera('a')]);
    await pump(tester, [camera('a'), camera('b')]);
    expect([cameras.listed, ...cameras.loaded], [1, 'b']);
    await tester.pump(CameraLookup.firstDelay);
    expect([cameras.listed, ...cameras.loaded], [2, 'b', 'b']);

    // A camera that is gone is not asked for any more.
    await pump(tester, [camera('a')]);
    cameras.answers = true;
    await tester.pump(CameraLookup.maxDelay);
    expect([cameras.listed, ...cameras.loaded], [3, 'b', 'b']);
    await tester.pump(CameraLookup.maxDelay * 3);
    expect(cameras.listed, 3);

    // Neither is anything once the grid is closed.
    cameras.answers = false;
    await pump(tester, [camera('a'), camera('c')]);
    expect(cameras.loaded, ['b', 'b', 'c']);
    await close(tester);
    await tester.pump(CameraLookup.maxDelay * 3);
    expect([cameras.listed, ...cameras.loaded], [3, 'b', 'b', 'c']);
  });

  testWidgets('tiles out of sight do not ask', (tester) async {
    final list = [for (var i = 0; i < 12; i++) camera('c$i')];
    await pump(tester, list, size: const Size(200, 200));
    await tester.pump(const Duration(seconds: 6));
    expect(snapshots.countFor('c0'), greaterThan(1));
    expect(snapshots.countFor('c3'), 0);
    expect(snapshots.countFor('c11'), 0);

    await tester.drag(find.byType(GridView), const Offset(0, -3000));
    await tester.pumpAndSettle();
    final asked = snapshots.countFor('c0');
    await tester.pump(const Duration(seconds: 11));
    expect(snapshots.countFor('c0'), asked);
    expect(snapshots.countFor('c11'), greaterThan(1));
    await close(tester);
  });

  testWidgets('fits every size, at least one column', (tester) async {
    final list = [
      camera('a', name: 'A camera with a very long name', person: true),
      camera('b', online: false),
      camera('c'),
    ];
    for (final dark in [false, true]) {
      for (final (size, sizeClass, columns) in [
        (const Size(120, 100), ScreenSizeClass.compact, 1),
        (const Size(228, 150), ScreenSizeClass.compact, 1),
        (const Size(330, 150), ScreenSizeClass.compact, 2),
        (const Size(280, 250), ScreenSizeClass.regular, 1),
        (const Size(468, 380), ScreenSizeClass.expanded, 2),
        (const Size(780, 600), ScreenSizeClass.expanded, 3),
      ]) {
        for (final textScale in [1.0, 2.0]) {
          await pump(
            tester,
            list,
            size: size,
            sizeClass: sizeClass,
            dark: dark,
            textScale: textScale,
          );
          await tester.pump();
          await decode(tester);
          final reason = '$size $dark $textScale';
          expect(tester.takeException(), isNull, reason: reason);
          final width = tester
              .getSize(find.byKey(const ValueKey('camera-a')))
              .width;
          expect(
            width,
            closeTo((size.width - 4 * (columns - 1)) / columns, 0.1),
            reason: reason,
          );
        }
      }
    }
    await close(tester);
  });
}
