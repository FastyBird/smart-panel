// Throwaway before/after page shots; not committed.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/media_activity_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/media_domain_view.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _Devices extends Mock with ChangeNotifier implements DevicesService {}
class _Device extends Mock implements DeviceView {}
class _Prop extends Mock implements ChannelPropertyView {}
class _Spaces extends Mock implements SpacesService {}
class _Socket extends Mock implements SocketService {}
class _Dio extends Mock implements Dio {}

class _Repo extends MediaActivityRepository {
  _Repo(this.v) : super(dio: _Dio());
  final String v;
  @override
  bool isLoaded(String s) => true;
  @override
  Future<void> fetchAllForSpace(String s) async {}
  @override
  List<MediaEndpointModel> getEndpoints(String s) => v == 'none' ? [] : [
    MediaEndpointModel(endpointId: 'tv', spaceId: 'room', deviceId: 'tv', type: MediaEndpointType.display, name: 'TV', capabilities: const MediaCapabilitiesModel(power: true, volume: true, input: true, playback: true), links: const MediaLinksModel(raw: {'input': {'property_id': 'input'}})),
    MediaEndpointModel(endpointId: 'bar', spaceId: 'room', deviceId: 'bar', type: MediaEndpointType.audioOutput, name: 'Soundbar', capabilities: const MediaCapabilitiesModel(power: true, volume: true, mute: true, playback: true), links: const MediaLinksModel(raw: {'volume': {'property_id': 'volume'}, 'mute': {'property_id': 'mute'}, 'playback': {'property_id': 'cmd'}, 'playback_state': {'property_id': 'state'}, 'track_metadata': {'property_id': 'track'}, 'artist': {'property_id': 'artist'}, 'position': {'property_id': 'position'}, 'duration': {'property_id': 'duration'}})),
    MediaEndpointModel(endpointId: 'rem', spaceId: 'room', deviceId: 'tv', type: MediaEndpointType.remoteTarget, name: 'TV', capabilities: const MediaCapabilitiesModel(remote: true), links: const MediaLinksModel(raw: {'remote': {'property_id': 'remote'}})),
  ];
  @override
  List<MediaActivityBindingModel> getBindings(String s) => v == 'nobind' || v == 'none' ? [] : [
    for (final k in [MediaActivityKey.watch, MediaActivityKey.listen, MediaActivityKey.gaming, MediaActivityKey.background])
      MediaActivityBindingModel(id: '$k', spaceId: 'room', activityKey: k),
  ];
  @override
  MediaActiveStateModel? getActiveState(String s) {
    const r = MediaActivityResolvedModel(displayDeviceId: 'tv', audioDeviceId: 'bar', remoteDeviceId: 'tv');
    MediaActivationPlanStepModel st(int i, String l, MediaStepStatus s) => MediaActivationPlanStepModel(index: i, label: l, status: s);
    return switch (v) {
      'active' || 'blocked' || 'remote' || 'devices' => const MediaActiveStateModel(spaceId: 'room', activityKey: MediaActivityKey.watch, state: MediaActivationState.active, resolved: r),
      'warning' || 'details' => MediaActiveStateModel(spaceId: 'room', activityKey: MediaActivityKey.watch, state: MediaActivationState.active, resolved: r, lastResult: MediaActivityLastResultModel(stepsTotal: 3, stepsSucceeded: 2, stepsFailed: 1, warningCount: 1, failures: const [MediaStepFailureModel(stepIndex: 2, critical: false, reason: 'x', targetDeviceId: 'bar', label: 'Set volume to 25%')], warnings: const [MediaStepFailureModel(stepIndex: 2, critical: false, reason: 'x', targetDeviceId: 'bar', label: 'Set volume to 25%')])),
      'activating' => MediaActiveStateModel(spaceId: 'room', activityKey: MediaActivityKey.watch, state: MediaActivationState.activating, planSteps: [st(0, 'Power on TV', MediaStepStatus.succeeded), st(1, 'Power on Soundbar', MediaStepStatus.executing), st(2, 'Set display input to hdmi1', MediaStepStatus.pending), st(3, 'Set volume to 25%', MediaStepStatus.pending)]),
      'failed' => MediaActiveStateModel(spaceId: 'room', activityKey: MediaActivityKey.watch, state: MediaActivationState.failed, resolved: r, lastResult: const MediaActivityLastResultModel(stepsTotal: 4, stepsSucceeded: 1, stepsFailed: 1, errorCount: 1, failures: [MediaStepFailureModel(stepIndex: 1, critical: true, reason: 'x', targetDeviceId: 'bar', label: 'Power on Soundbar')], errors: [MediaStepFailureModel(stepIndex: 1, critical: true, reason: 'x', targetDeviceId: 'bar', label: 'Power on Soundbar')]), planSteps: [st(0, 'Power on TV', MediaStepStatus.succeeded), st(1, 'Power on Soundbar', MediaStepStatus.failed), st(2, 'Set display input to hdmi1', MediaStepStatus.pending), st(3, 'Set volume to 25%', MediaStepStatus.pending)]),
      _ => null,
    };
  }
}

final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer)));
    await l.load();
  }
  await load('Roboto', ['assets/fonts/Roboto-Regular.ttf', 'assets/fonts/Roboto-Medium.ttf', 'assets/fonts/Roboto-Bold.ttf']);
  await load('BarlowSemiCondensed', ['assets/fonts/BarlowSemiCondensed-Light.ttf', 'assets/fonts/BarlowSemiCondensed-Medium.ttf']);
  await load('packages/material_design_icons_flutter/Material Design Icons', ['${Platform.environment['HOME']}/.pub-cache/hosted/pub.dev/material_design_icons_flutter-7.0.7296/lib/fonts/materialdesignicons-webfont.ttf']);
}

void main() {
  setUpAll(_fonts);
  tearDown(() async => locator.reset());
  const boards = {
    'XS': (Size(400, 240), Size(356, 240)),
    'S': (Size(480, 320), Size(436, 320)),
    'Mplus': (Size(640, 400), Size(584, 400)),
    'L': (Size(960, 540), Size(876, 540)),
    'XS-portrait': (Size(240, 400), Size(240, 356)),
    'M-portrait': (Size(360, 640), Size(360, 588)),
    'compact208': (Size(208, 400), Size(208, 356)),
    'square': (Size(240, 240), Size(240, 200)),
  };
  final only = Platform.environment['SHOTS_ONLY'];
  for (final v in ['active', 'warning', 'off', 'activating', 'failed', 'blocked', 'nobind', 'none', 'remote', 'devices', 'details']) {
    for (final e in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'media-$v-${e.key}-${dark ? 'dark' : 'light'}';
        if (only != null && !RegExp(only).hasMatch(name)) continue;
        testWidgets(name, (tester) async {
          final (canvas, view) = e.value;
          final devices = _Devices();
          DeviceView dev(String id, String n) {
            final d = _Device();
            when(() => d.id).thenReturn(id);
            when(() => d.name).thenReturn(n);
            when(() => d.isOnline).thenReturn(true);
            when(() => d.isOn).thenReturn(true);
            when(() => d.category).thenReturn(DevicesModuleDeviceCategory.television);
            when(() => d.icon).thenReturn(null);
            when(() => d.lastStateChange).thenReturn(DateTime.now().subtract(const Duration(minutes: 5)));
            return d;
          }
          final tv = dev('tv', 'TV'), bar = dev('bar', 'Soundbar');
          if (v == 'devices') when(() => bar.isOnline).thenReturn(false);
          when(() => devices.getDevice('tv')).thenReturn(tv);
          when(() => devices.getDevice('bar')).thenReturn(bar);
          when(() => devices.deviceSupportsPowerOn(any())).thenReturn(true);
          when(() => devices.getChannelProperty(any())).thenReturn(null);
          void prop(String id, ValueType val) {
            final p = _Prop();
            when(() => p.value).thenReturn(val);
            when(() => p.isWritable).thenReturn(false);
            when(() => devices.getChannelProperty(id)).thenReturn(p);
          }
          prop('volume', NumberValueType(34));
          prop('mute', BooleanValueType(false));
          prop('state', StringValueType('playing'));
          prop('track', StringValueType('Planet Earth III'));
          prop('artist', StringValueType('BBC · Episode 2'));
          prop('position', NumberValueType(84));
          prop('duration', NumberValueType(228));
          final remote = _Prop();
          when(() => remote.format).thenReturn(StringListFormatType(['arrow_up', 'arrow_down', 'arrow_left', 'arrow_right', 'select', 'back', 'exit', 'info', 'play', 'pause', 'next', 'previous', 'rewind', 'fast_forward']));
          when(() => devices.getChannelProperty('remote')).thenReturn(remote);
          prop('input', StringValueType('hdmi1'));
          final repo = _Repo(v);
          final service = MediaActivityService(repository: repo);
          final spaces = _Spaces();
          when(() => spaces.getSpace(any())).thenReturn(null);
          final socket = _Socket();
          when(() => socket.isConnected).thenReturn(v != 'blocked');
          locator
            ..registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2))
            ..registerSingleton<ScreenService>(ScreenService(screenWidth: canvas.width * 2, screenHeight: canvas.height * 2, pixelRatio: 2))
            ..registerSingleton<SpacesService>(spaces)
            ..registerSingleton<SocketService>(socket)
            ..registerSingleton<MediaActivityService>(service)
            ..registerSingleton<DevicesService>(devices)
            ..registerSingleton<EventBus>(EventBus())
            ..registerSingleton<BottomNavModeNotifier>(BottomNavModeNotifier());
          tester.view.physicalSize = canvas * 2;
          tester.view.devicePixelRatio = 2;
          addTearDown(tester.view.reset);
          final base = dark ? AppTheme.darkThemeFor(AppAccent.blue) : AppTheme.lightThemeFor(AppAccent.blue);
          final key = GlobalKey();
          final root = GlobalKey();
          final overlay = const {'remote', 'devices', 'details'}.contains(v);
          await tester.pumpWidget(RepaintBoundary(key: root, child: MultiProvider(providers: [
            ChangeNotifierProvider<DevicesService>.value(value: devices),
            ChangeNotifierProvider<MediaActivityService>.value(value: service),
          ], child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: Align(alignment: Alignment.topRight, child: RepaintBoundary(key: key, child: SizedBox.fromSize(size: view,
              child: const MediaDomainViewPage(viewItem: DomainViewItem(id: 's', domainType: DomainType.media, roomId: 'room', title: 'Media', deviceCount: 2))))),
          ))));
          await tester.pump(const Duration(milliseconds: 500));
          await tester.pump(const Duration(milliseconds: 500));
          final icon = switch (v) { 'remote' => MdiIcons.remote, 'devices' => MdiIcons.speakerMultiple, _ => null };
          if (overlay) {
            final target = icon != null ? find.byIcon(icon) : find.text('1 device did not answer');
            if (target.evaluate().isEmpty) { print('NO TARGET $name'); } else {
            await tester.tap(target.first);
            for (var i = 0; i < 8; i++) { await tester.pump(const Duration(milliseconds: 100)); } }
          }
          while (true) { final x = tester.takeException(); if (x == null) break; print('EXCEPTION $name: ${x.toString().split('\n').first}'); }
          await tester.runAsync(() async {
            final b = (overlay ? root : key).currentContext!.findRenderObject()! as RenderRepaintBoundary;
            final data = await (await b.toImage(pixelRatio: 2)).toByteData(format: ui.ImageByteFormat.png);
            Directory(_out).createSync(recursive: true);
            File('$_out/$_tag-$name.png').writeAsBytesSync(data!.buffer.asUint8List());
          });
          await tester.pumpWidget(const SizedBox.shrink());
        });
      }
    }
  }
}
