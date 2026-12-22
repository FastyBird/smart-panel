// Throwaway before/after media detail shots; not committed.
import 'dart:io';
import 'dart:ui' as ui;
import 'package:event_bus/event_bus.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/speaker.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/speaker.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/television.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/media_input.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/media_playback.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/speaker.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/television.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/television.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/active.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/artist.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/brightness.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/command.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/duration.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/mute.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/on.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/position.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/remote_key.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/source.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/status.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/track.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/volume.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

class _MockDevicesService extends Mock implements DevicesService {}

class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Config implements ConfigModuleService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _id = 'media-1';
const _rw = [DevicesModulePermissionType.rw];

const _remoteKeys = [
  'arrow_up',
  'arrow_down',
  'arrow_left',
  'arrow_right',
  'select',
  'back',
];

SpeakerChannelView _speaker({int volume = 32, bool muted = false}) =>
    SpeakerChannelView(
      id: 'speaker',
      type: 'speaker',
      category: DevicesModuleChannelCategory.speaker,
      device: _id,
      properties: [
        VolumeChannelPropertyView(
          id: 'speaker-volume',
          type: 'volume',
          channel: 'speaker',
          category: DevicesModulePropertyCategory.volume,
          permission: _rw,
          valueState: PropertyValueState(value: NumberValueType(volume)),
          format: NumberListFormatType([0, 100]),
        ),
        MuteChannelPropertyView(
          id: 'speaker-mute',
          type: 'mute',
          channel: 'speaker',
          category: DevicesModulePropertyCategory.mute,
          permission: _rw,
          valueState: PropertyValueState(value: BooleanValueType(muted)),
        ),
        ActiveChannelPropertyView(
          id: 'speaker-active',
          type: 'active',
          channel: 'speaker',
          category: DevicesModulePropertyCategory.active,
          permission: _rw,
          valueState: PropertyValueState(value: BooleanValueType(true)),
        ),
      ],
    );

MediaInputChannelView _input() => MediaInputChannelView(
  id: 'input',
  type: 'media_input',
  category: DevicesModuleChannelCategory.mediaInput,
  device: _id,
  properties: [
    SourceChannelPropertyView(
      id: 'input-source',
      type: 'source',
      channel: 'input',
      category: DevicesModulePropertyCategory.source,
      permission: _rw,
      valueState: PropertyValueState(value: StringValueType('hdmi1')),
      format: StringListFormatType(['hdmi1', 'hdmi2', 'tv']),
    ),
  ],
);

MediaPlaybackChannelView _playback({
  String status = 'playing',
  List<String> commands = const ['play', 'pause', 'next', 'previous'],
  int? duration,
}) => MediaPlaybackChannelView(
  id: 'playback',
  type: 'media_playback',
  category: DevicesModuleChannelCategory.mediaPlayback,
  device: _id,
  properties: [
    StatusChannelPropertyView(
      id: 'playback-status',
      type: 'status',
      channel: 'playback',
      category: DevicesModulePropertyCategory.status,
      valueState: PropertyValueState(value: StringValueType(status)),
      format: StringListFormatType(['playing', 'paused', 'stopped']),
    ),
    TrackChannelPropertyView(
      id: 'playback-track',
      type: 'track',
      channel: 'playback',
      category: DevicesModulePropertyCategory.track,
      valueState: PropertyValueState(
        value: StringValueType('Evening Jazz Mix'),
      ),
    ),
    ArtistChannelPropertyView(
      id: 'playback-artist',
      type: 'artist',
      channel: 'playback',
      category: DevicesModulePropertyCategory.artist,
      valueState: PropertyValueState(value: StringValueType('Quiet Trio')),
    ),
    if (commands.isNotEmpty)
      CommandChannelPropertyView(
        id: 'playback-command',
        type: 'command',
        channel: 'playback',
        category: DevicesModulePropertyCategory.command,
        permission: _rw,
        format: StringListFormatType(commands),
      ),
    if (duration != null) ...[
      DurationChannelPropertyView(
        id: 'playback-duration',
        type: 'duration',
        channel: 'playback',
        category: DevicesModulePropertyCategory.duration,
        valueState: PropertyValueState(value: NumberValueType(duration)),
        format: NumberListFormatType([0, 100000]),
      ),
      PositionChannelPropertyView(
        id: 'playback-position',
        type: 'position',
        channel: 'playback',
        category: DevicesModulePropertyCategory.position,
        permission: _rw,
        valueState: PropertyValueState(value: NumberValueType(60)),
        format: NumberListFormatType([0, 100000]),
      ),
    ],
  ],
);

TelevisionDeviceView _tv({
  bool on = true,
  bool online = true,
  bool brightness = false,
  bool remote = true,
  String status = 'playing',
  int volume = 32,
  bool muted = false,
  int? duration,
}) => TelevisionDeviceView(
  id: _id,
  type: 'television',
  category: DevicesModuleDeviceCategory.television,
  name: 'Living room TV',
  isOnline: online,
  channels: [
    TelevisionChannelView(
      id: 'tv',
      type: 'television',
      category: DevicesModuleChannelCategory.television,
      device: _id,
      properties: [
        OnChannelPropertyView(
          id: 'tv-on',
          type: 'on',
          channel: 'tv',
          category: DevicesModulePropertyCategory.valueOn,
          permission: _rw,
          valueState: PropertyValueState(value: BooleanValueType(on)),
        ),
        if (brightness)
          BrightnessChannelPropertyView(
            id: 'tv-brightness',
            type: 'brightness',
            channel: 'tv',
            category: DevicesModulePropertyCategory.brightness,
            permission: _rw,
            valueState: PropertyValueState(value: NumberValueType(70)),
            format: NumberListFormatType([0, 100]),
          ),
        if (remote)
          RemoteKeyChannelPropertyView(
            id: 'tv-remote',
            type: 'remote_key',
            channel: 'tv',
            category: DevicesModulePropertyCategory.remoteKey,
            permission: _rw,
            format: StringListFormatType(_remoteKeys),
          ),
      ],
    ),
    _speaker(volume: volume, muted: muted),
    _input(),
    _playback(status: status, duration: duration),
  ],
);

ProjectorDeviceView _projector() => ProjectorDeviceView(
  id: _id,
  type: 'projector',
  category: DevicesModuleDeviceCategory.projector,
  name: 'Cinema projector',
  isOnline: true,
  channels: [
    ProjectorChannelView(
      id: 'projector',
      type: 'projector',
      category: DevicesModuleChannelCategory.projector,
      device: _id,
      properties: [
        OnChannelPropertyView(
          id: 'projector-on',
          type: 'on',
          channel: 'projector',
          category: DevicesModulePropertyCategory.valueOn,
          permission: _rw,
          valueState: PropertyValueState(value: BooleanValueType(true)),
        ),
        RemoteKeyChannelPropertyView(
          id: 'projector-remote',
          type: 'remote_key',
          channel: 'projector',
          category: DevicesModulePropertyCategory.remoteKey,
          permission: _rw,
          format: StringListFormatType(_remoteKeys),
        ),
      ],
    ),
  ],
);


SpeakerDeviceView _speakerDevice() => SpeakerDeviceView(
  id: _id,
  type: 'speaker',
  category: DevicesModuleDeviceCategory.speaker,
  name: 'Kitchen speaker',
  isOnline: true,
  channels: [_speaker(volume: 24), _input(), _playback(duration: 228)],
);

final _out = Platform.environment['SHOTS_DIR']!;
final _tag = Platform.environment['SHOTS_TAG'] ?? 'after';

Future<void> _fonts() async {
  Future<void> load(String family, List<String> files) async {
    final l = FontLoader(family);
    for (final f in files) {
      l.addFont(Future.value(ByteData.view(File(f).readAsBytesSync().buffer)));
    }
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
    'XS': Size(400, 240),
    'S': Size(480, 320),
    'Mplus': Size(640, 400),
    'L': Size(960, 540),
    'M-portrait': Size(360, 640),
    'compact208': Size(208, 400),
    'square': Size(240, 240),
  };
  final only = Platform.environment['SHOTS_ONLY'];
  for (final v in ['tv', 'tv-off', 'speaker']) {
    for (final e in boards.entries) {
      for (final dark in [false, true]) {
        final name = 'detail-$v-${e.key}-${dark ? 'dark' : 'light'}';
        if (only != null && !RegExp(only).hasMatch(name)) continue;
        testWidgets(name, (tester) async {
          final canvas = e.value;
          final DeviceView device = switch (v) {
            'tv' => _tv(brightness: true, duration: 228),
            'tv-off' => _tv(on: false, brightness: true),
            _ => _speakerDevice(),
          };
          final devices = _MockDevicesService();
          when(() => devices.addListener(any())).thenReturn(null);
          when(() => devices.removeListener(any())).thenReturn(null);
          when(() => devices.getDevice(_id)).thenAnswer((_) => device);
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
          await tester.pumpWidget(RepaintBoundary(key: root, child: MaterialApp(
            debugShowCheckedModeBanner: false,
            theme: base.copyWith(textTheme: base.textTheme.apply(fontFamily: 'Roboto')),
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: switch (device) {
              final TelevisionDeviceView d => TelevisionDeviceDetail(device: d),
              final SpeakerDeviceView d => SpeakerDeviceDetail(device: d),
              _ => const SizedBox(),
            },
          )));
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
        });
      }
    }
  }
}
