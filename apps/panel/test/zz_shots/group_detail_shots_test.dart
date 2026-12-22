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
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/actuator_group.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_channels_section.dart';
import 'package:fastybird_smart_panel/modules/devices/services/actuator_group_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/presentation/measurement_diagnostics.dart';
import '../modules/devices/presentation/device_details/actuator_group_fixtures.dart';

class _MockDevicesService extends Mock implements DevicesService {}
class _Display extends ChangeNotifier implements DisplayRepository {
  @override dynamic noSuchMethod(Invocation invocation) => null;
}
class _Config implements ConfigModuleService {
  @override dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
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
  setUpAll(_fonts);
  tearDown(() async => locator.reset());
  const boards = {'XS': Size(400, 240), 'S': Size(480, 320), 'Mplus': Size(640, 400), 'L': Size(960, 540), 'M-portrait': Size(360, 640), 'compact208': Size(208, 400), 'square': Size(240, 240)};
  final only = Platform.environment['SHOTS_ONLY'];
  for (final kind in [...groupSamples.keys, 'lightpartial', 'lightcolor', 'diag']) {
    for (final e in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'group-$kind-${e.key}-${dark ? 'dark' : 'light'}';
        if (only != null && !RegExp(only).hasMatch(name)) continue;
        testWidgets(name, (tester) async {
          final canvas = e.value;
          final sample = groupSamples[kind] ?? lightGroup;
          final devices = _MockDevicesService();
          when(() => devices.addListener(any())).thenReturn(null);
          when(() => devices.removeListener(any())).thenReturn(null);
          when(() => devices.compositeCommands).thenReturn(null);
          when(() => devices.latestCompositeFor(any())).thenReturn(null);
          when(() => devices.getDevice(any())).thenAnswer((i) => sample.devices[i.positionalArguments.first]);
          when(() => devices.getChannel(any())).thenAnswer((i) => sample.channels[i.positionalArguments.first]);
          locator
            ..registerSingleton<DevicesService>(devices)
            ..registerSingleton<DeviceControlStateService>(DeviceControlStateService())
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
          final now = DateTime.now();
          final Widget home = kind == 'diag'
            ? Scaffold(body: Builder(builder: (c) => Center(child: TextButton(child: const Text('open'), onPressed: () => DeviceChannelsSection.showChannelsSheet(c, title: 'Details', icon: Icons.thermostat, itemCount: 1, tileBuilder: (_, __) => VirtualMeasurementDiagnostics(
                property: ChannelPropertyView(id: 'o', type: 'virtual', channel: 'c', valueState: PropertyValueState(producer: PropertyProducerState(quality: PropertyProducerQuality.degraded, reasons: const ['input_degraded'], revision: 1, evaluatedAt: now, sampledAt: now, expiresAt: now.add(const Duration(hours: 1))))),
                loader: (_) async => MeasurementDiagnostics(transform: false, outputStep: 0.1, unit: '°C', inputs: [
                  MeasurementInputDiagnostic(identity: 'a', value: 21.42, weight: 2, unit: '°C', sampledAt: now.subtract(const Duration(minutes: 3)), expiresAt: now.add(const Duration(hours: 1))),
                  MeasurementInputDiagnostic(identity: 'b', value: 35, weight: 1, unit: '°C', exclusion: 'outlier', sampledAt: now, expiresAt: now.add(const Duration(hours: 1))),
                ]),
              ))))))
            : ChangeNotifierProvider<DevicesService>.value(value: devices, child: ActuatorGroupDeviceDetail(
                device: sample.view,
                state: ActuatorGroupState(channelId: 'group-channel', loader: () async => sample.configuration),
                sender: (_) async => const CompositeCommandOutcome(id: 'p', requestId: 'r', status: 'partial', children: [
                  CompositeChildOutcome(memberId: 'a', memberIdentity: 'ceiling', status: 'confirmed'),
                  CompositeChildOutcome(memberId: 'd', memberIdentity: 'desk-lamp', status: 'timed_out'),
                ]),
              ));
          await tester.pumpWidget(RepaintBoundary(key: root, child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: home,
          )));
          await tester.pump(const Duration(milliseconds: 500));
          if (kind == 'diag') { await tester.tap(find.text('open')); }
          if (kind == 'lightpartial' && _tag == 'after') { await tester.tap(find.byKey(const ValueKey('device-state-on'))); }
          if (kind == 'lightcolor' && _tag == 'after') { await tester.tap(find.byIcon(MdiIcons.paletteOutline)); }
          await tester.pump(const Duration(milliseconds: 500));
          await tester.pump(const Duration(milliseconds: 500));
          while (true) { final x = tester.takeException(); if (x == null) break; print('EXCEPTION $name: ${x.toString().split('\n').first}'); }
          await tester.runAsync(() async {
            final b = root.currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final data = await (await b.toImage(pixelRatio: 2)).toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$name.png').writeAsBytesSync(data!.buffer.asUint8List());
          });
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pump(const Duration(seconds: 4));
        });
      }
    }
  }
}
