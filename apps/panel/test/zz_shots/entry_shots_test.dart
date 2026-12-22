// Throwaway shots; not committed.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/intents_service.dart';
import 'package:fastybird_smart_panel/modules/deck/types/system_view_type.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/views/scenes/view.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/plugins/spaces-synthetic-entry/presentation/system_pages/entry_overview.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import '../modules/devices/presentation/device_details/device_state_fixtures.dart';

class _MockDevicesService extends Mock implements DevicesService {}
class _Display extends ChangeNotifier implements DisplayRepository {
  @override dynamic noSuchMethod(Invocation invocation) => null;
}
class _Config implements ConfigModuleService {
  @override dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
class _Intents extends Mock implements IntentsService {}
class _Scenes extends Mock implements ScenesService {}
DeviceView _lock(String id, String name, String? status, {bool online = true}) => LockDeviceView(id: id, type: 't', category: Kind.lock, name: name, isOnline: online, channels: [channel(id, Ch.lock, [const P(Prop.valueOn, null, writable: true), P(Prop.status, status)])]);
final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';
Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) { l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer))); }
    await l.load();
  }
  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', ['${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf']);
}
void main() {
  setUpAll(() async { registerFallbackValue(Kind.lock); await _fonts(); });
  tearDown(() async => locator.reset());
  const boards = {'XS': Size(400, 240), 'S': Size(480, 320), 'Mplus': Size(640, 400), 'L': Size(960, 540), 'M-portrait': Size(360, 640), 'compact208': Size(208, 400), 'square': Size(240, 240)};
  final only = Platform.environment['SHOTS_ONLY'];

    for (final e in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'entry-${e.key}-${dark ? 'dark' : 'light'}';
        if (only != null && !RegExp(only).hasMatch(name)) continue;
        testWidgets(name, (tester) async {
          final canvas = e.value;
          final locks = [_lock('l1', 'Front door', 'locked'), _lock('l2', 'Garage side door', 'unlocked'), _lock('l3', 'Shed', 'locked', online: false)];
          final scenes = _Scenes();
          when(() => scenes.triggerableScenes).thenReturn(const <SceneView>[]);
          final security = SecurityOverlayController()..updateStatus(const SecurityStatusModel(armedState: ArmedState.armedAway, highestSeverity: Severity.info, activeAlertsCount: 0, hasCriticalAlert: false, activeAlerts: []));
          final devices = _MockDevicesService();
          when(() => devices.addListener(any())).thenReturn(null);
          when(() => devices.removeListener(any())).thenReturn(null);
          when(() => devices.getDevice(any())).thenAnswer((i) => locks.where((l) => l.id == i.positionalArguments.first).firstOrNull);
          when(() => devices.getDevicesByCategory(any())).thenAnswer((i) => i.positionalArguments.first == Kind.lock ? locks : const []);
          locator
            ..registerSingleton<DevicesService>(devices)
            ..registerSingleton<DeviceControlStateService>(DeviceControlStateService())
            ..registerSingleton<IntentsService>(_Intents())
            ..registerSingleton<ScenesService>(scenes)
            ..registerSingleton<EventBus>(EventBus())
            ..registerSingleton<DisplayRepository>(_Display())
            ..registerSingleton<ConfigModuleService>(_Config())
            ..registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2))
            ..registerSingleton<ScreenService>(ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2));
          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
          final root = GlobalKey();
          await tester.pumpWidget(RepaintBoundary(key: root, child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            locale: Locale(Platform.environment['SHOTS_LANG'] ?? 'en'),
            home: const EntryOverviewPage(viewItem: SystemViewItem(id: 'e', viewType: SystemViewType.entry, title: 'Entry')), builder: (context, child) => MultiProvider(providers: [ChangeNotifierProvider<DevicesService>.value(value: devices), ChangeNotifierProvider<SecurityOverlayController>.value(value: security)], child: child),
          )));
          await tester.pump(const Duration(milliseconds: 500));
          if (e.key == 'square') { await tester.tap(find.byIcon(MdiIcons.lockOpenVariant).first); await tester.pump(); await tester.pump(const Duration(seconds: 1)); }
          if (Platform.environment['SHOTS_STATE'] case final st?) {
            final cs = locator<DeviceControlStateService>();
            cs.setPending('l1', 'l1', 'l1-${Prop.status.json}', 'unlocked');
            if (st == 'mixed') { cs.setSettling('l1', 'l1', 'l1-${Prop.status.json}'); await tester.pump(const Duration(seconds: 2)); }
            await tester.pump(const Duration(milliseconds: 300));
          }
          if (Platform.environment['SHOTS_TAP'] case final t?) {
            await tester.tap(find.byKey(ValueKey(t)));
            await tester.pump(const Duration(milliseconds: 500));
          }
          while (true) { final x = tester.takeException(); if (x == null) break; print('EXCEPTION $name: ${x.toString().split('\n').first}'); }
          await tester.runAsync(() async {
            final b = root.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final data = await (await b.toImage(pixelRatio: 2)).toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$name.png').writeAsBytesSync(data!.buffer.asUint8List());
          });
          await tester.pumpWidget(const SizedBox.shrink());
        });
      }
    }
  }
