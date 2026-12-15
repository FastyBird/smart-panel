import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_permission_type.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/av_receiver.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/game_console.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/media.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/set_top_box.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/speaker.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/streaming_service.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/television.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/media_input.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/media_playback.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/speaker.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/switcher.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/television.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/av_receiver.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/game_console.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/media.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/projector.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/set_top_box.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/speaker.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/streaming_service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/television.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/active.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/album.dart';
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
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_remote_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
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
const _ro = [DevicesModulePermissionType.ro];

const _remoteKeys = [
  'arrow_up',
  'arrow_down',
  'arrow_left',
  'arrow_right',
  'select',
  'back',
];

SpeakerChannelView _speaker({
  int volume = 32,
  bool muted = false,
  bool withVolume = true,
  bool readOnly = false,
}) => SpeakerChannelView(
  id: 'speaker',
  type: 'speaker',
  category: DevicesModuleChannelCategory.speaker,
  device: _id,
  properties: [
    if (withVolume)
      VolumeChannelPropertyView(
        id: 'speaker-volume',
        type: 'volume',
        channel: 'speaker',
        category: DevicesModulePropertyCategory.volume,
        permission: readOnly ? _ro : _rw,
        valueState: PropertyValueState(value: NumberValueType(volume)),
        format: NumberListFormatType([0, 100]),
      ),
    MuteChannelPropertyView(
      id: 'speaker-mute',
      type: 'mute',
      channel: 'speaker',
      category: DevicesModulePropertyCategory.mute,
      permission: readOnly ? _ro : _rw,
      valueState: PropertyValueState(value: BooleanValueType(muted)),
    ),
    ActiveChannelPropertyView(
      id: 'speaker-active',
      type: 'active',
      channel: 'speaker',
      category: DevicesModulePropertyCategory.active,
      permission: readOnly ? _ro : _rw,
      valueState: PropertyValueState(value: BooleanValueType(true)),
    ),
  ],
);

MediaInputChannelView _input({bool readOnly = false}) => MediaInputChannelView(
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
      permission: readOnly ? _ro : _rw,
      valueState: PropertyValueState(value: StringValueType('hdmi1')),
      format: StringListFormatType(['hdmi1', 'hdmi2', 'tv']),
    ),
  ],
);

MediaPlaybackChannelView _playback({
  String status = 'playing',
  String? track = 'Evening Jazz Mix',
  String? artist = 'Quiet Trio',
  String? album,
  List<String> commands = const ['play', 'pause', 'next', 'previous'],
  int? duration,
  int position = 60,
  bool readOnlyCommand = false,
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
    if (track != null)
      TrackChannelPropertyView(
        id: 'playback-track',
        type: 'track',
        channel: 'playback',
        category: DevicesModulePropertyCategory.track,
        valueState: PropertyValueState(value: StringValueType(track)),
      ),
    if (artist != null)
      ArtistChannelPropertyView(
        id: 'playback-artist',
        type: 'artist',
        channel: 'playback',
        category: DevicesModulePropertyCategory.artist,
        valueState: PropertyValueState(value: StringValueType(artist)),
      ),
    if (album != null)
      AlbumChannelPropertyView(
        id: 'playback-album',
        type: 'album',
        channel: 'playback',
        category: DevicesModulePropertyCategory.album,
        valueState: PropertyValueState(value: StringValueType(album)),
      ),
    if (commands.isNotEmpty)
      CommandChannelPropertyView(
        id: 'playback-command',
        type: 'command',
        channel: 'playback',
        category: DevicesModulePropertyCategory.command,
        permission: readOnlyCommand ? _ro : _rw,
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
        valueState: PropertyValueState(value: NumberValueType(position)),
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
  bool withVolume = true,
  bool readOnly = false,
  bool readOnlySource = false,
  bool readOnlyPower = false,
  bool readOnlyCommand = false,
  bool readOnlyRemote = false,
  String track = 'Evening Jazz Mix',
  int? duration,
  int position = 60,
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
          permission: readOnlyPower ? _ro : _rw,
          valueState: PropertyValueState(value: BooleanValueType(on)),
        ),
        if (brightness)
          BrightnessChannelPropertyView(
            id: 'tv-brightness',
            type: 'brightness',
            channel: 'tv',
            category: DevicesModulePropertyCategory.brightness,
            permission: readOnly ? _ro : _rw,
            valueState: PropertyValueState(value: NumberValueType(70)),
            format: NumberListFormatType([0, 100]),
          ),
        if (remote)
          RemoteKeyChannelPropertyView(
            id: 'tv-remote',
            type: 'remote_key',
            channel: 'tv',
            category: DevicesModulePropertyCategory.remoteKey,
            permission: readOnlyRemote ? _ro : _rw,
            format: StringListFormatType(_remoteKeys),
          ),
      ],
    ),
    _speaker(
      volume: volume,
      muted: muted,
      withVolume: withVolume,
      readOnly: readOnly,
    ),
    _input(readOnly: readOnlySource),
    _playback(
      status: status,
      track: track,
      duration: duration,
      position: position,
      readOnlyCommand: readOnlyCommand,
    ),
  ],
);

SwitcherChannelView _switcher({bool readOnly = false}) => SwitcherChannelView(
  id: 'switcher',
  type: 'switcher',
  category: DevicesModuleChannelCategory.switcher,
  device: _id,
  properties: [
    OnChannelPropertyView(
      id: 'switcher-on',
      type: 'on',
      channel: 'switcher',
      category: DevicesModulePropertyCategory.valueOn,
      permission: readOnly ? _ro : _rw,
      valueState: PropertyValueState(value: BooleanValueType(true)),
    ),
  ],
);

SpeakerDeviceView _speakerDevice({
  bool withVolume = true,
  bool muted = false,
  String status = 'playing',
  String? track = 'Evening Jazz Mix',
  String? album,
  List<String> commands = const ['play', 'pause', 'next', 'previous'],
}) => SpeakerDeviceView(
  id: _id,
  type: 'speaker',
  category: DevicesModuleDeviceCategory.speaker,
  name: 'Kitchen speaker',
  isOnline: true,
  channels: [
    _speaker(withVolume: withVolume, muted: muted),
    _playback(status: status, track: track, album: album, commands: commands),
  ],
);

ProjectorDeviceView _projector({bool readOnly = false}) => ProjectorDeviceView(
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
          permission: readOnly ? _ro : _rw,
          valueState: PropertyValueState(value: BooleanValueType(true)),
        ),
        RemoteKeyChannelPropertyView(
          id: 'projector-remote',
          type: 'remote_key',
          channel: 'projector',
          category: DevicesModulePropertyCategory.remoteKey,
          permission: readOnly ? _ro : _rw,
          format: StringListFormatType(_remoteKeys),
        ),
      ],
    ),
  ],
);

/// The media devices that turn on and off with a switcher, and their details.
final _switched =
    <
      String,
      (
        DeviceView Function(SwitcherChannelView switcher),
        Widget Function(DeviceView device),
      )
    >{
      'a speaker': (
        (switcher) => SpeakerDeviceView(
          id: _id,
          type: 'speaker',
          category: DevicesModuleDeviceCategory.speaker,
          name: 'Speaker',
          isOnline: true,
          channels: [switcher, _speaker()],
        ),
        (device) => SpeakerDeviceDetail(device: device as SpeakerDeviceView),
      ),
      'an AV receiver': (
        (switcher) => AvReceiverDeviceView(
          id: _id,
          type: 'av_receiver',
          category: DevicesModuleDeviceCategory.avReceiver,
          name: 'Receiver',
          isOnline: true,
          channels: [switcher, _speaker()],
        ),
        (device) =>
            AvReceiverDeviceDetail(device: device as AvReceiverDeviceView),
      ),
      'a set-top box': (
        (switcher) => SetTopBoxDeviceView(
          id: _id,
          type: 'set_top_box',
          category: DevicesModuleDeviceCategory.setTopBox,
          name: 'Set-top box',
          isOnline: true,
          channels: [switcher, _playback()],
        ),
        (device) =>
            SetTopBoxDeviceDetail(device: device as SetTopBoxDeviceView),
      ),
      'a media device': (
        (switcher) => MediaDeviceView(
          id: _id,
          type: 'media',
          category: DevicesModuleDeviceCategory.media,
          name: 'Media',
          isOnline: true,
          channels: [switcher, _playback()],
        ),
        (device) => MediaDeviceDetail(device: device as MediaDeviceView),
      ),
      'a game console': (
        (switcher) => GameConsoleDeviceView(
          id: _id,
          type: 'game_console',
          category: DevicesModuleDeviceCategory.gameConsole,
          name: 'Console',
          isOnline: true,
          channels: [switcher, _playback()],
        ),
        (device) =>
            GameConsoleDeviceDetail(device: device as GameConsoleDeviceView),
      ),
    };

void main() {
  late _MockDevicesService devices;
  late VoidCallback onDevicesChanged;
  late DeviceView current;
  final writes = <(String, Object?)>[];

  setUp(() {
    writes.clear();
    devices = _MockDevicesService();
    when(() => devices.addListener(any())).thenAnswer((invocation) {
      onDevicesChanged = invocation.positionalArguments.first as VoidCallback;
    });
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => devices.getDevice(_id)).thenAnswer((_) => current);
    when(
      () => devices.setPropertyValueWithContext(
        deviceId: any(named: 'deviceId'),
        channelId: any(named: 'channelId'),
        propertyId: any(named: 'propertyId'),
        value: any(named: 'value'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((invocation) async {
      writes.add((
        invocation.namedArguments[#propertyId] as String,
        invocation.namedArguments[#value],
      ));
      return true;
    });
    locator.registerSingleton<DevicesService>(devices);
    locator.registerSingleton<DeviceControlStateService>(
      DeviceControlStateService(),
    );
    locator.registerSingleton<EventBus>(EventBus());
    locator.registerSingleton<DisplayRepository>(_Display());
    locator.registerSingleton<ConfigModuleService>(_Config());
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDown(() => locator.reset());

  /// One design px is one logical px at DPR 2 and density 1.0.
  Future<void> mount(
    WidgetTester tester,
    DeviceView device,
    Widget Function(DeviceDetailConfig? config) detail, {
    Size size = const Size(1280, 800),
    DeviceDetailConfig? config,
  }) async {
    current = device;
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
      dispose: (screen) => screen.dispose(),
    );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // Without its header the detail sits in the device page's scaffold.
        home: config == null ? detail(null) : Scaffold(body: detail(config)),
      ),
    );
    await tester.pump();
  }

  Future<void> mountTv(
    WidgetTester tester,
    TelevisionDeviceView device, {
    Size size = const Size(1280, 800),
    DeviceDetailConfig? config,
  }) => mount(
    tester,
    device,
    (config) => TelevisionDeviceDetail(device: device, config: config),
    size: size,
    config: config,
  );

  /// Lets the debounce, settling and optimistic timers run out.
  Future<void> settle(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  Finder inHero(Finder matching) => find.descendant(
    of: find.byKey(const ValueKey('media-hero')),
    matching: matching,
  );

  testWidgets('the TV shows its volume, track, sources and header buttons', (
    tester,
  ) async {
    await mountTv(tester, _tv());

    expect(find.text('Living room TV'), findsOneWidget);
    expect(find.text('On · HDMI 1'), findsOneWidget);
    expect(inHero(find.textContaining('32', findRichText: true)), findsWidgets);
    expect(inHero(find.text('Evening Jazz Mix · Quiet Trio')), findsOneWidget);
    expect(inHero(find.byType(AppSlider)), findsOneWidget);
    expect(find.byKey(const ValueKey('media-previous')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-pause')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-play')), findsNothing);
    expect(find.byKey(const ValueKey('media-next')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-mute')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-source-hdmi1')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-source-tv')), findsOneWidget);
    expect(find.text('Playing'), findsOneWidget);
    expect(find.byKey(const ValueKey('media-remote')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-power')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-list')), findsNothing);
  });

  testWidgets('a source row switches the source', (tester) async {
    await mountTv(tester, _tv());

    await tester.tap(find.byKey(const ValueKey('media-source-hdmi2')));
    await tester.pump();

    expect(writes, [('input-source', 'hdmi2')]);
  });

  testWidgets('Pause sends its command and the hero offers Play', (
    tester,
  ) async {
    await mountTv(tester, _tv());

    await tester.tap(find.byKey(const ValueKey('media-pause')));
    await tester.pump();

    expect(writes, [('playback-command', 'pause')]);
    expect(find.byKey(const ValueKey('media-pause')), findsNothing);
    expect(find.byKey(const ValueKey('media-play')), findsOneWidget);
    await settle(tester);
  });

  testWidgets('the slider sets the volume and shows Setting', (tester) async {
    await mountTv(tester, _tv());

    final slider = tester.widget<AppSlider>(inHero(find.byType(AppSlider)));
    slider.onChanged!(0.5);
    await tester.pump();

    expect(inHero(find.textContaining('50', findRichText: true)), findsWidgets);
    expect(inHero(find.text('Setting')), findsOneWidget);
    expect(writes, isEmpty);

    await tester.pump(const Duration(milliseconds: 300));
    expect(writes, [('speaker-volume', 50)]);
    await settle(tester);
  });

  testWidgets('Mute sends the mute and the hero says Muted', (tester) async {
    await mountTv(tester, _tv(muted: true));

    expect(inHero(find.text('Muted')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-mute')));
    await tester.pump();

    expect(writes, [('speaker-mute', false)]);
    await settle(tester);
  });

  testWidgets('a volume the TV never confirms reads Not confirmed', (
    tester,
  ) async {
    await mountTv(tester, _tv());

    final slider = tester.widget<AppSlider>(inHero(find.byType(AppSlider)));
    slider.onChanged!(0.8);
    await tester.pump(const Duration(milliseconds: 300));
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(inHero(find.textContaining('Not confirmed')), findsOneWidget);
    // The header says it too; the hero's line still opens the sheet.
    expect(find.text('Not confirmed'), findsNWidgets(2));
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('media-playback')),
        matching: find.text('Not confirmed'),
      ),
      findsOneWidget,
    );
    await settle(tester);
  });

  testWidgets('a TV that is off shows Off and only the power', (tester) async {
    await mountTv(tester, _tv(on: false));

    // The header's line and the hero's value.
    expect(find.text('Off'), findsNWidgets(2));
    expect(inHero(find.text('Off')), findsOneWidget);
    expect(inHero(find.textContaining('32', findRichText: true)), findsNothing);
    expect(inHero(find.byType(AppSlider)), findsNothing);
    expect(find.byKey(const ValueKey('media-pause')), findsNothing);
    expect(find.byKey(const ValueKey('media-mute')), findsNothing);
    expect(find.text('Playing'), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-power')));
    await tester.pump();
    expect(writes, [('tv-on', true)]);

    // The sources wait until the TV is on.
    await tester.tap(find.byKey(const ValueKey('media-source-hdmi2')));
    await tester.pump();
    expect(writes, [('tv-on', true)]);
  });

  testWidgets('an offline TV says so and pauses its controls', (tester) async {
    await mountTv(tester, _tv(online: false));

    expect(find.text('Offline'), findsOneWidget);
    expect(find.byType(DeviceOfflineState), findsOneWidget);
  });

  testWidgets('the hero switches between the volume and the brightness', (
    tester,
  ) async {
    await mountTv(tester, _tv(brightness: true));

    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('media-property')),
        matching: find.text('Brightness'),
      ),
    );
    await tester.pump();

    expect(inHero(find.textContaining('70', findRichText: true)), findsWidgets);
    expect(find.byKey(const ValueKey('media-mute')), findsNothing);

    final slider = tester.widget<AppSlider>(inHero(find.byType(AppSlider)));
    slider.onChanged!(0.4);
    await tester.pump(const Duration(milliseconds: 300));
    expect(writes, [('tv-brightness', 40)]);
    await settle(tester);
  });

  testWidgets('Compact moves the brightness selector into the header', (
    tester,
  ) async {
    await mountTv(tester, _tv(brightness: true), size: const Size(320, 240));

    expect(find.byKey(const ValueKey('media-property')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-property-toggle')));
    await tester.pump();

    expect(inHero(find.textContaining('70', findRichText: true)), findsWidgets);
  });

  testWidgets('without the header the hero keeps the selector and the power', (
    tester,
  ) async {
    await mountTv(
      tester,
      _tv(brightness: true),
      size: const Size(320, 240),
      config: const DeviceDetailConfig(showHeader: false),
    );

    expect(find.byKey(const ValueKey('media-property')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-power')));
    await tester.pump();
    expect(writes, [('tv-on', false)]);
  });

  testWidgets('the progress shows on wider screens and seeks', (tester) async {
    await mountTv(tester, _tv(duration: 240));

    final progress = tester.widget<MediaProgressRow>(
      find.byKey(const ValueKey('media-progress')),
    );
    expect(progress.playing.position, 60);
    expect(progress.playing.canSeek, isTrue);

    progress.onSeekBy(10);
    expect(writes, [('playback-position', 70)]);
  });

  testWidgets('a narrow portrait screen lists the remote under the hero', (
    tester,
  ) async {
    // Back, the icon, the brightness, the remote and the power do not fit
    // in 208 px.
    await mountTv(tester, _tv(brightness: true), size: const Size(208, 400));

    expect(find.byKey(const ValueKey('media-remote')), findsNothing);
    expect(find.byKey(const ValueKey('media-property-toggle')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-power')), findsOneWidget);
    // With the header the hero row keeps every transport button.
    for (final key in ['media-previous', 'media-pause', 'media-next']) {
      expect(find.byKey(ValueKey(key)), findsOneWidget);
    }

    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('media-remote-row')),
      100,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.tap(find.byKey(const ValueKey('media-remote-row')));
    await tester.pumpAndSettle();
    expect(find.byType(MediaRemoteView), findsOneWidget);
  });

  testWidgets('the progress bar spans its row when it can seek', (
    tester,
  ) async {
    await mountTv(tester, _tv(duration: 240));

    final progress = find.byKey(const ValueKey('media-progress'));
    final area = tester.getSize(
      find.descendant(of: progress, matching: find.byType(GestureDetector)),
    );
    final bar = tester.getSize(
      find.descendant(of: progress, matching: find.byType(ClipRRect)),
    );
    expect(bar.width, area.width);
  });

  testWidgets('the square lists the sources and the remote in a sheet', (
    tester,
  ) async {
    await mountTv(tester, _tv(), size: const Size(240, 240));

    expect(find.byKey(const ValueKey('media-remote')), findsNothing);
    for (final key in ['media-previous', 'media-next', 'media-mute']) {
      expect(find.byKey(ValueKey(key)), findsOneWidget);
    }
    expect(find.byKey(const ValueKey('media-source-hdmi2')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-list')));
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('media-source-hdmi2')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-remote-row')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-source-hdmi2')));
    await tester.pumpAndSettle();
    expect(writes, [('input-source', 'hdmi2')]);
    expect(find.byKey(const ValueKey('media-remote-row')), findsNothing);
  });

  testWidgets('the remote sends the keys the TV lists', (tester) async {
    await mountTv(tester, _tv());

    await tester.tap(find.byKey(const ValueKey('media-remote')));
    await tester.pumpAndSettle();

    final remote = tester.widget<MediaRemoteView>(find.byType(MediaRemoteView));
    expect(remote.keys, hasLength(_remoteKeys.length));

    await tester.tap(find.bySemanticsLabel('OK'));
    await tester.pump();
    expect(writes, [('tv-remote', 'select')]);
  });

  testWidgets('the projector remote sends the projector keys', (tester) async {
    final device = _projector();
    await mount(
      tester,
      device,
      (config) => ProjectorDeviceDetail(device: device, config: config),
    );

    // Without a speaker the hero shows the state and no slider.
    expect(inHero(find.byType(AppSlider)), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-remote')));
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('OK'));
    await tester.pump();

    expect(writes, [('projector-remote', 'select')]);
  });

  testWidgets('a game console with nothing to control shows the empty state', (
    tester,
  ) async {
    final device = GameConsoleDeviceView(
      id: _id,
      type: 'game_console',
      category: DevicesModuleDeviceCategory.gameConsole,
      name: 'Console',
      isOnline: true,
      channels: const [],
    );
    await mount(
      tester,
      device,
      (config) => GameConsoleDeviceDetail(device: device, config: config),
    );

    expect(find.byKey(const ValueKey('media-empty')), findsOneWidget);
    expect(find.text('No controls for this device'), findsOneWidget);
  });

  testWidgets('a streaming service shows the playback state as its value', (
    tester,
  ) async {
    final device = StreamingServiceDeviceView(
      id: _id,
      type: 'streaming_service',
      category: DevicesModuleDeviceCategory.streamingService,
      name: 'Music',
      isOnline: true,
      channels: [_playback(status: 'paused')],
    );
    await mount(
      tester,
      device,
      (config) => StreamingServiceDeviceDetail(device: device, config: config),
    );

    expect(inHero(find.text('Paused')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-power')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-play')));
    await tester.pump();
    expect(writes, [('playback-command', 'play')]);
    await settle(tester);
  });

  testWidgets('a headerless device with nothing to control shows offline', (
    tester,
  ) async {
    final device = GameConsoleDeviceView(
      id: _id,
      type: 'game_console',
      category: DevicesModuleDeviceCategory.gameConsole,
      name: 'Console',
      isOnline: false,
      channels: const [],
    );
    await mount(
      tester,
      device,
      (config) => GameConsoleDeviceDetail(device: device, config: config),
      config: const DeviceDetailConfig(showHeader: false),
    );

    expect(find.byKey(const ValueKey('media-empty')), findsOneWidget);
    expect(find.byType(DeviceOfflineState), findsOneWidget);
  });

  testWidgets('Compact seeks from the playback sheet', (tester) async {
    await mountTv(tester, _tv(duration: 240), size: const Size(320, 240));

    expect(find.byKey(const ValueKey('media-progress')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();

    final progress = tester.widget<MediaProgressRow>(
      find.byKey(const ValueKey('media-sheet-progress')),
    );
    expect(progress.playing.canSeek, isTrue);
    progress.onSeekBy(10);
    expect(writes, [('playback-position', 70)]);
  });

  testWidgets('Compact keeps the playback sheet while a volume settles', (
    tester,
  ) async {
    await mountTv(tester, _tv(duration: 240), size: const Size(320, 240));

    Finder line(String text) => find.descendant(
      of: find.byKey(const ValueKey('media-playback')),
      matching: find.text(text),
    );

    final slider = tester.widget<AppSlider>(inHero(find.byType(AppSlider)));
    slider.onChanged!(0.6);
    await tester.pump();
    expect(line('Setting'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('media-sheet-progress')), findsOneWidget);
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();

    // The volume never comes back: Not confirmed, and the sheet still opens.
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(line('Not confirmed'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('media-sheet-progress')), findsOneWidget);
    await settle(tester);
  });

  testWidgets('the playback sheet offers Stop, Rewind and Forward', (
    tester,
  ) async {
    final device = _speakerDevice(
      commands: const [
        'play',
        'pause',
        'stop',
        'rewind',
        'fast_forward',
        'next',
        'previous',
      ],
    );
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    expect(find.byKey(const ValueKey('media-pause')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-stop')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('media-sheet-track')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-sheet-rewind')), findsOneWidget);
    expect(
      find.byKey(const ValueKey('media-sheet-fast_forward')),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const ValueKey('media-sheet-stop')));
    await tester.pump();
    expect(writes, [('playback-command', 'stop')]);
    await settle(tester);
  });

  testWidgets('a speaker keeps Stop in reach while a mute settles', (
    tester,
  ) async {
    final device = _speakerDevice(
      commands: const ['play', 'pause', 'stop', 'rewind', 'fast_forward'],
    );
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    Finder line(String text) => find.descendant(
      of: find.byKey(const ValueKey('media-playback')),
      matching: find.text(text),
    );

    Future<void> stopFromSheet() async {
      await tester.tap(find.byKey(const ValueKey('media-playback')));
      await tester.pumpAndSettle();
      writes.clear();
      await tester.tap(find.byKey(const ValueKey('media-sheet-stop')));
      await tester.pump();
      expect(writes, [('playback-command', 'stop')]);
      await tester.tapAt(const Offset(10, 10));
      await tester.pumpAndSettle();
    }

    await tester.tap(find.byKey(const ValueKey('media-mute')));
    await tester.pump();
    expect(line('Setting'), findsOneWidget);
    await stopFromSheet();

    // The mute never comes back: Not confirmed, and Stop is still there.
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(line('Not confirmed'), findsOneWidget);
    await stopFromSheet();
    await settle(tester);
  });

  testWidgets('a speaker without a volume still mutes', (tester) async {
    final device = _speakerDevice(withVolume: false);
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    expect(inHero(find.byType(AppSlider)), findsNothing);
    expect(inHero(find.text('Playing')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-mute')));
    await tester.pump();
    expect(writes, [('speaker-mute', true)]);
    await settle(tester);
  });

  testWidgets('a TV with a brightness and a mute but no volume still mutes', (
    tester,
  ) async {
    await mountTv(
      tester,
      _tv(brightness: true, withVolume: false, muted: true),
    );

    expect(inHero(find.textContaining('70', findRichText: true)), findsWidgets);
    expect(inHero(find.text('Muted')), findsOneWidget);
    // Muted dims the volume, not the brightness the hero shows.
    expect(
      tester.widget<HeroCard>(find.byKey(const ValueKey('media-hero'))).dimmed,
      isFalse,
    );

    await tester.tap(find.byKey(const ValueKey('media-mute')));
    await tester.pump();
    expect(writes, [('speaker-mute', false)]);
    await settle(tester);
  });

  testWidgets('a crowded headerless row keeps the mute and moves Next', (
    tester,
  ) async {
    // The power, Previous, Pause, Next, Mute and the list do not fit the
    // square: Next and Previous go, and the playback sheet keeps them.
    await mountTv(
      tester,
      _tv(),
      size: const Size(240, 240),
      config: const DeviceDetailConfig(showHeader: false),
    );

    expect(find.byKey(const ValueKey('media-power')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-pause')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-mute')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-list')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-next')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('media-sheet-next')));
    await tester.pump();
    expect(writes, [('playback-command', 'next')]);
    await settle(tester);
  });

  testWidgets('the playback line says Muted on a muted speaker', (
    tester,
  ) async {
    final device = _speakerDevice(
      muted: true,
      commands: const ['play', 'pause', 'stop'],
    );
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    expect(
      find.descendant(
        of: find.byKey(const ValueKey('media-playback')),
        matching: find.text('Muted'),
      ),
      findsOneWidget,
    );
  });

  testWidgets('a paused speaker that only pauses still offers Pause', (
    tester,
  ) async {
    final device = _speakerDevice(status: 'paused', commands: const ['pause']);
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    await tester.tap(find.byKey(const ValueKey('media-pause')));
    await tester.pump();
    expect(writes, [('playback-command', 'pause')]);
    await settle(tester);
  });

  testWidgets('a playing speaker that only plays still offers Play', (
    tester,
  ) async {
    final device = _speakerDevice(commands: const ['play']);
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    await tester.tap(find.byKey(const ValueKey('media-play')));
    await tester.pump();
    expect(writes, [('playback-command', 'play')]);
    await settle(tester);
  });

  testWidgets('a read-only volume and mute are shown but not set', (
    tester,
  ) async {
    await mountTv(tester, _tv(readOnly: true));

    expect(inHero(find.textContaining('32', findRichText: true)), findsWidgets);
    final slider = tester.widget<AppSlider>(inHero(find.byType(AppSlider)));
    expect(slider.onChanged, isNull);

    await tester.tap(find.byKey(const ValueKey('media-mute')));
    await tester.pump();
    expect(writes, isEmpty);
  });

  testWidgets('a read-only brightness is shown but not set', (tester) async {
    await mountTv(
      tester,
      _tv(brightness: true, withVolume: false, readOnly: true),
    );

    expect(inHero(find.textContaining('70', findRichText: true)), findsWidgets);
    final slider = tester.widget<AppSlider>(inHero(find.byType(AppSlider)));
    expect(slider.onChanged, isNull);
  });

  testWidgets('a small landscape screen keeps Next in the playback sheet', (
    tester,
  ) async {
    // Beside its list the hero is too narrow for every button, so the
    // playback line opens the sheet that has Previous and Next.
    await mountTv(tester, _tv(), size: const Size(240, 208));
    expect(find.byKey(const ValueKey('media-next')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('media-sheet-next')));
    await tester.pump();
    expect(writes, [('playback-command', 'next')]);
    await settle(tester);
  });

  testWidgets('a stopped speaker that only stops still offers Stop', (
    tester,
  ) async {
    final device = _speakerDevice(status: 'stopped', commands: const ['stop']);
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    await tester.tap(find.byKey(const ValueKey('media-stop')));
    await tester.pump();
    expect(writes, [('playback-command', 'stop')]);
    await settle(tester);
  });

  testWidgets('the sheet keeps Stop beside the hero Pause when stopped', (
    tester,
  ) async {
    final device = _speakerDevice(
      status: 'stopped',
      commands: const ['pause', 'stop'],
    );
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    expect(find.byKey(const ValueKey('media-pause')), findsOneWidget);
    expect(find.byKey(const ValueKey('media-stop')), findsNothing);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('media-sheet-stop')));
    await tester.pump();
    expect(writes, [('playback-command', 'stop')]);
    await settle(tester);
  });

  testWidgets('without a track the artist and the album say what plays', (
    tester,
  ) async {
    final device = _speakerDevice(track: null, album: 'Late Hours');
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    expect(inHero(find.text('Quiet Trio · Late Hours')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    final row = tester.widget<AppListRow>(
      find.byKey(const ValueKey('media-sheet-track')),
    );
    expect(row.title, 'Quiet Trio');
    expect(row.subtitle, 'Late Hours');
  });

  testWidgets('the playback sheet names the album under the track', (
    tester,
  ) async {
    final device = _speakerDevice(album: 'Late Hours');
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    expect(inHero(find.text('Evening Jazz Mix · Quiet Trio')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    final row = tester.widget<AppListRow>(
      find.byKey(const ValueKey('media-sheet-track')),
    );
    expect(row.title, 'Evening Jazz Mix');
    expect(row.subtitle, 'Quiet Trio · Late Hours');
  });

  testWidgets('a speaker with only Pause still names the album in a sheet', (
    tester,
  ) async {
    // The hero names the track and the artist and offers the one command,
    // so only the sheet can name the album.
    final device = _speakerDevice(
      album: 'Late Hours',
      commands: const ['pause'],
    );
    await mount(
      tester,
      device,
      (config) => SpeakerDeviceDetail(device: device, config: config),
    );

    expect(inHero(find.text('Evening Jazz Mix · Quiet Trio')), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-playback')));
    await tester.pumpAndSettle();
    final row = tester.widget<AppListRow>(
      find.byKey(const ValueKey('media-sheet-track')),
    );
    expect(row.subtitle, 'Quiet Trio · Late Hours');
  });

  testWidgets('a read-only source is shown but not switched', (tester) async {
    await mountTv(tester, _tv(readOnlySource: true));

    expect(find.byKey(const ValueKey('media-source-hdmi2')), findsOneWidget);
    expect(find.text('Playing'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('media-source-hdmi2')));
    await tester.pump();
    expect(writes, isEmpty);
  });

  testWidgets('a read-only command shows what plays and no buttons', (
    tester,
  ) async {
    await mountTv(tester, _tv(readOnlyCommand: true));

    expect(inHero(find.text('Evening Jazz Mix · Quiet Trio')), findsOneWidget);
    for (final key in ['media-previous', 'media-pause', 'media-next']) {
      expect(find.byKey(ValueKey(key)), findsNothing);
    }
    expect(find.byKey(const ValueKey('media-playback')), findsNothing);
    expect(find.byKey(const ValueKey('media-mute')), findsOneWidget);
  });

  testWidgets('a TV with read-only remote keys has no remote', (tester) async {
    await mountTv(tester, _tv(readOnlyRemote: true));

    expect(find.byKey(const ValueKey('media-remote')), findsNothing);
    expect(find.byKey(const ValueKey('media-power')), findsOneWidget);
  });

  testWidgets('a read-only projector has no remote and keeps its power', (
    tester,
  ) async {
    final device = _projector(readOnly: true);
    await mount(
      tester,
      device,
      (config) => ProjectorDeviceDetail(device: device, config: config),
    );

    expect(find.byKey(const ValueKey('media-remote')), findsNothing);
    await tester.tap(find.byKey(const ValueKey('media-power')));
    await tester.pump();
    expect(writes, isEmpty);
  });

  testWidgets('a read-only power is shown but not set', (tester) async {
    await mountTv(tester, _tv(readOnlyPower: true));

    await tester.tap(find.byKey(const ValueKey('media-power')));
    await tester.pump();
    expect(writes, isEmpty);

    await tester.tap(find.byKey(const ValueKey('media-remote')));
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Power off'));
    await tester.pump();
    expect(writes, isEmpty);

    await tester.tap(find.bySemanticsLabel('OK'));
    await tester.pump();
    expect(writes, [('tv-remote', 'select')]);
  });

  testWidgets('without the header a read-only power is shown but not set', (
    tester,
  ) async {
    await mountTv(
      tester,
      _tv(readOnlyPower: true),
      config: const DeviceDetailConfig(showHeader: false),
    );

    await tester.tap(inHero(find.byKey(const ValueKey('media-power'))));
    await tester.pump();
    expect(writes, isEmpty);
  });

  for (final MapEntry(key: name, value: (view, detail)) in _switched.entries) {
    testWidgets('$name turns off only when its switch can be set', (
      tester,
    ) async {
      final readOnly = view(_switcher(readOnly: true));
      await mount(tester, readOnly, (_) => detail(readOnly));
      await tester.tap(find.byKey(const ValueKey('media-power')));
      await tester.pump();
      expect(writes, isEmpty);

      current = view(_switcher());
      onDevicesChanged();
      await tester.pump();
      await tester.tap(find.byKey(const ValueKey('media-power')));
      await tester.pump();
      expect(writes, [('switcher-on', false)]);
    });
  }

  group('a seek', () {
    final progress = find.byKey(const ValueKey('media-progress'));
    double? shown(WidgetTester tester) =>
        tester.widget<MediaProgressRow>(progress).playing.position;

    Future<void> step(WidgetTester tester, double by) async {
      tester.widget<MediaProgressRow>(progress).onSeekBy(by);
      await tester.pump();
    }

    Future<void> report(WidgetTester tester, TelevisionDeviceView tv) async {
      current = tv;
      onDevicesChanged();
      await tester.pump();
    }

    testWidgets('adds up steps the TV has not reported', (tester) async {
      await mountTv(tester, _tv(duration: 240));

      await step(tester, 10);
      await step(tester, 10);
      expect(shown(tester), 80);

      // The first step arrives: the second is still on its way.
      await report(tester, _tv(duration: 240, position: 70));
      expect(shown(tester), 80);
      await step(tester, 10);
      expect(writes, [
        ('playback-position', 70),
        ('playback-position', 80),
        ('playback-position', 90),
      ]);
    });

    testWidgets('shows the reported position once it settles', (tester) async {
      await mountTv(tester, _tv(duration: 240));

      await step(tester, 10);
      await report(tester, _tv(duration: 240, position: 71));
      expect(shown(tester), 70);
      await tester.pump(const Duration(seconds: 3));
      expect(shown(tester), 71);
      await report(tester, _tv(duration: 240, position: 75));
      expect(shown(tester), 75);
    });

    testWidgets('waits as long after its last step', (tester) async {
      await mountTv(tester, _tv(duration: 240));

      await step(tester, 10);
      await tester.pump(const Duration(seconds: 2));
      await step(tester, 10);
      await report(tester, _tv(duration: 240, position: 72));
      await tester.pump(const Duration(seconds: 2));
      expect(shown(tester), 80);
      await tester.pump(const Duration(seconds: 1));
      expect(shown(tester), 72);
    });

    // The TV plays on from 60 while the seek is on its way, so what it
    // reports may be as near as the position asked for.
    for (final (name, asked, reported) in [
      ('forward', [62], 61),
      ('back', [58], 61),
      ('in small steps', [62, 64], 62),
      ('from the same position', [62], 60),
    ]) {
      testWidgets('close by, $name, outlasts an old position', (tester) async {
        await mountTv(tester, _tv(duration: 240));

        for (final position in asked) {
          tester.widget<MediaProgressRow>(progress).onSeek(position.toDouble());
          await tester.pump();
        }
        await report(
          tester,
          _tv(duration: 240, volume: 40, position: reported),
        );
        expect(shown(tester), asked.last);

        await step(tester, 10);
        expect(writes.last, ('playback-position', asked.last + 10));
      });
    }

    testWidgets('the TV never reports lets its position go', (tester) async {
      await mountTv(tester, _tv(duration: 240));

      await step(tester, 10);
      expect(shown(tester), 70);
      await tester.pump(const Duration(seconds: 3));
      expect(shown(tester), 60);
    });

    testWidgets('ends with its track', (tester) async {
      await mountTv(tester, _tv(duration: 240));

      await step(tester, 10);
      await report(tester, _tv(duration: 240, position: 0, track: 'Next up'));
      expect(shown(tester), 0);
    });

    testWidgets('from the sheet adds up and shows there', (tester) async {
      await mountTv(tester, _tv(duration: 240), size: const Size(320, 240));
      await tester.tap(find.byKey(const ValueKey('media-playback')));
      await tester.pumpAndSettle();

      final sheet = find.byKey(const ValueKey('media-sheet-progress'));
      for (final at in [70, 80]) {
        tester.widget<MediaProgressRow>(sheet).onSeekBy(10);
        await tester.pump();
        expect(tester.widget<MediaProgressRow>(sheet).playing.position, at);
      }
      expect(writes.last, ('playback-position', 80));
    });
  });

  testWidgets('without the header the remote sits in the list', (tester) async {
    await mountTv(
      tester,
      _tv(),
      size: const Size(360, 640),
      config: const DeviceDetailConfig(showHeader: false),
    );

    expect(find.byKey(const ValueKey('media-remote')), findsNothing);
    await tester.scrollUntilVisible(
      find.byKey(const ValueKey('media-remote-row')),
      100,
      scrollable: find.byType(Scrollable).last,
    );
    expect(find.byKey(const ValueKey('media-remote-row')), findsOneWidget);
  });

  testWidgets('the remote closes when its detail goes away', (tester) async {
    final device = _tv();
    current = device;
    final shown = ValueNotifier(true);
    addTearDown(shown.dispose);
    locator.registerSingleton<ScreenService>(
      ScreenService(screenWidth: 2560, screenHeight: 1600, pixelRatio: 2),
      dispose: (screen) => screen.dispose(),
    );
    tester.view.physicalSize = const Size(2560, 1600);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // The device page shows "not found" once the device is removed.
        home: ValueListenableBuilder<bool>(
          valueListenable: shown,
          builder: (_, isShown, _) => isShown
              ? TelevisionDeviceDetail(device: device)
              : const Text('Device not found'),
        ),
      ),
    );
    await tester.pump();

    await tester.tap(find.byKey(const ValueKey('media-remote')));
    await tester.pumpAndSettle();
    expect(find.byType(MediaRemoteView), findsOneWidget);

    shown.value = false;
    await tester.pumpAndSettle();

    expect(find.byType(MediaRemoteView), findsNothing);
    expect(find.text('Device not found'), findsOneWidget);
  });
}
