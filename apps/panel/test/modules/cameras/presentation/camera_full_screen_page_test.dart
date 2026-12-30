import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/camera_full_screen_page.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../../../helpers/screen_service.dart';
import '../../devices/presentation/device_details/device_state_fixtures.dart';
import '../camera_fixtures.dart';

class _Devices extends Mock with ChangeNotifier implements DevicesService {
  DeviceView? current;

  @override
  DeviceView? getDevice(String id) => current;

  void report(DeviceView? device) {
    current = device;
    notifyListeners();
  }
}

void main() {
  late FakeSnapshots snapshots;
  late _Devices devices;

  setUp(() {
    registerTestScreenService();
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    snapshots = FakeSnapshots();
    devices = _Devices()..current = device(Kind.camera, const [], name: 'Yard');
    locator
      ..registerSingleton<CameraSnapshotService>(snapshots)
      ..registerSingleton<DevicesService>(devices);
  });

  tearDown(() {
    locator
      ..unregister<CameraSnapshotService>()
      ..unregister<DevicesService>();
  });

  final page = find.byType(CameraFullScreenPage);

  Future<void> open(WidgetTester tester, {CameraPicture? picture}) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const Scaffold(),
      ),
    );
    tester
        .state<NavigatorState>(find.byType(Navigator))
        .push(
          MaterialPageRoute<void>(
            builder: (_) =>
                CameraFullScreenPage(deviceId: deviceId, picture: picture),
          ),
        );
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    await decode(tester);
  }

  testWidgets('shows the whole picture in its best quality, and goes back', (
    tester,
  ) async {
    await open(
      tester,
      picture: const CameraPicture(profileId: 'package', channelId: 'B'),
    );
    expect(snapshots.requests.first.highQuality, isTrue);
    expect(snapshots.requests.first.profileId, 'package');
    expect(tester.widget<RawImage>(find.byType(RawImage)).fit, BoxFit.contain);

    final back = find.byKey(const ValueKey('camera-full-screen-back'));
    expect(tester.getSize(back).shortestSide, greaterThanOrEqualTo(36));
    await tester.tap(back);
    await tester.pumpAndSettle();
    expect(page, findsNothing);
  });

  testWidgets('follows the camera and closes when it is removed', (
    tester,
  ) async {
    await open(tester);
    devices.report(device(Kind.camera, const [], online: false));
    await tester.pump();
    final asked = snapshots.requests.length;
    await tester.pump(const Duration(seconds: 31));
    expect(snapshots.requests, hasLength(asked));
    expect(page, findsOneWidget);

    devices.report(null);
    await tester.pumpAndSettle();
    expect(page, findsNothing);
    expect(tester.takeException(), isNull);
  });
}
