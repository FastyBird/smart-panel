import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/app_switch.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/media_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_remote_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';

class _Dio extends Mock implements Dio {}

class _Devices extends Mock with ChangeNotifier implements DevicesService {
  void changed() => notifyListeners();
}

class _Device extends Mock implements DeviceView {}

class _Property extends Mock implements ChannelPropertyView {}

class _Spaces extends Mock implements SpacesService {}

class _Socket extends Mock implements SocketService {}

const _resolved = MediaActivityResolvedModel(
  displayDeviceId: 'tv',
  audioDeviceId: 'bar',
  remoteDeviceId: 'tv',
);

const _watching = MediaActiveStateModel(
  spaceId: 'room',
  activityKey: MediaActivityKey.watch,
  state: MediaActivationState.active,
  resolved: _resolved,
);

/// Listening on the TV alone.
const _tvOnly = MediaActiveStateModel(
  spaceId: 'room',
  activityKey: MediaActivityKey.listen,
  state: MediaActivationState.active,
  resolved: MediaActivityResolvedModel(displayDeviceId: 'tv'),
);

const _off = MediaActiveStateModel(
  spaceId: 'room',
  state: MediaActivationState.deactivated,
);

/// The room's media, set by the test.
class _Repository extends MediaActivityRepository {
  _Repository() : super(dio: _Dio());

  bool loaded = true;
  bool hasEndpoints = true;

  /// The TV has a volume of its own.
  bool tvVolume = false;

  /// The TV plays on its own.
  bool tvPlayback = false;

  /// The TV reports what it plays.
  bool tvReportsState = true;

  /// The soundbar is in the room.
  bool hasBar = true;

  /// The TV property the remote keys go to.
  String remoteProperty = 'remote';
  MediaActiveStateModel state = _watching;

  /// What the page asked for: an activity, or 'off', or 'fetch'.
  final List<Object> calls = [];

  void push(MediaActiveStateModel value) {
    state = value;
    notifyListeners();
  }

  @override
  bool isLoaded(String spaceId) => loaded;

  @override
  Future<void> fetchAllForSpace(String spaceId) async => calls.add('fetch');

  @override
  Future<MediaActivationResultModel?> activateActivity(
    String spaceId,
    MediaActivityKey activityKey, {
    required AppLocalizations localizations,
  }) async {
    calls.add(activityKey);
    return null;
  }

  @override
  Future<MediaActivationResultModel?> deactivateActivity(String spaceId) async {
    calls.add('off');
    return null;
  }

  @override
  MediaActiveStateModel? getActiveState(String spaceId) => state;

  @override
  List<MediaActivityBindingModel> getBindings(String spaceId) => const [
    MediaActivityBindingModel(
      id: 'watch',
      spaceId: 'room',
      activityKey: MediaActivityKey.watch,
    ),
    MediaActivityBindingModel(
      id: 'listen',
      spaceId: 'room',
      activityKey: MediaActivityKey.listen,
    ),
  ];

  @override
  List<MediaEndpointModel> getEndpoints(String spaceId) => !hasEndpoints
      ? const []
      : [
          MediaEndpointModel(
            endpointId: 'tv',
            spaceId: 'room',
            deviceId: 'tv',
            type: MediaEndpointType.display,
            name: 'TV',
            capabilities: MediaCapabilitiesModel(
              power: true,
              volume: tvVolume,
              playback: tvPlayback,
            ),
            links: MediaLinksModel(
              raw: {
                'volume': const {'property_id': 'tv-volume'},
                if (tvPlayback) ...const {
                  'playback': {'property_id': 'tv-command'},
                  'position': {'property_id': 'tv-position'},
                  'duration': {'property_id': 'tv-duration'},
                },
                if (tvPlayback && tvReportsState)
                  'playback_state': const {'property_id': 'tv-state'},
              },
            ),
          ),
          if (hasBar)
            const MediaEndpointModel(
              endpointId: 'bar',
              spaceId: 'room',
              deviceId: 'bar',
              type: MediaEndpointType.audioOutput,
              name: 'Soundbar',
              capabilities: MediaCapabilitiesModel(
                volume: true,
                mute: true,
                playback: true,
              ),
              links: MediaLinksModel(
                raw: {
                  'volume': {'property_id': 'volume'},
                  'mute': {'property_id': 'mute'},
                  'playback': {'property_id': 'command'},
                  'playback_state': {'property_id': 'state'},
                  'position': {'property_id': 'position'},
                  'duration': {'property_id': 'duration'},
                },
              ),
            ),
          MediaEndpointModel(
            endpointId: 'remote',
            spaceId: 'room',
            deviceId: 'tv',
            type: MediaEndpointType.remoteTarget,
            name: 'TV',
            capabilities: const MediaCapabilitiesModel(remote: true),
            links: MediaLinksModel(
              raw: {
                'remote': {'property_id': remoteProperty},
              },
            ),
          ),
        ];
}

void main() {
  late _Repository repository;
  late _Devices devices;
  late _Device tv;
  late _Device bar;
  late _Socket socket;
  late List<void Function(bool)> connectionListeners;

  void connectionChanged(bool isConnected) {
    when(() => socket.isConnected).thenReturn(isConnected);
    for (final listener in [...connectionListeners]) {
      listener(isConnected);
    }
  }

  _Property property(String id, {ValueType? value, FormatType? format}) {
    final property = _Property();
    when(() => property.value).thenReturn(value);
    when(() => property.format).thenReturn(format);
    when(() => property.isWritable).thenReturn(true);
    when(() => devices.getChannelProperty(id)).thenReturn(property);
    return property;
  }

  _Device device(String id, String name) {
    final device = _Device();
    when(() => device.id).thenReturn(id);
    when(() => device.name).thenReturn(name);
    when(() => device.isOnline).thenReturn(true);
    when(() => device.isOn).thenReturn(true);
    when(
      () => device.category,
    ).thenReturn(DevicesModuleDeviceCategory.television);
    when(() => device.icon).thenReturn(null);
    when(
      () => device.lastStateChange,
    ).thenReturn(DateTime.now().subtract(const Duration(minutes: 5)));
    when(() => devices.getDevice(id)).thenReturn(device);
    return device;
  }

  setUp(() {
    repository = _Repository();
    devices = _Devices();
    connectionListeners = [];
    socket = _Socket();
    final spaces = _Spaces();

    when(() => devices.getChannelProperty(any())).thenReturn(null);
    when(() => devices.deviceSupportsPowerOn(any())).thenReturn(true);
    when(
      () => devices.setPropertyValue(any(), any<dynamic>()),
    ).thenAnswer((_) async => true);
    when(
      () => devices.toggleDeviceOnState(any()),
    ).thenAnswer((_) async => true);
    tv = device('tv', 'TV');
    bar = device('bar', 'Soundbar');
    property('volume', value: NumberValueType(34));
    property('mute', value: BooleanValueType(false));
    property('state', value: StringValueType('playing'));
    property(
      'remote',
      format: StringListFormatType(['arrow_up', 'select', 'back']),
    );

    when(() => spaces.getSpace(any())).thenReturn(null);
    when(() => socket.isConnected).thenReturn(true);
    when(() => socket.addConnectionListener(any())).thenAnswer((invocation) {
      connectionListeners.add(
        invocation.positionalArguments.single as void Function(bool),
      );
    });

    locator
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      )
      ..registerSingleton<ScreenService>(
        ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
        dispose: (screen) => screen.dispose(),
      )
      ..registerSingleton<SpacesService>(spaces)
      ..registerSingleton<SocketService>(socket)
      ..registerSingleton<MediaActivityService>(
        MediaActivityService(repository: repository),
      )
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<EventBus>(EventBus());
  });

  tearDown(() async => locator.reset());

  Future<void> mount(
    WidgetTester tester, {
    Size size = const Size(1280, 800),
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        locale: const Locale('en'),
        home: const MediaDomainViewPage(
          viewItem: DomainViewItem(
            id: 'media',
            domainType: DomainType.media,
            roomId: 'room',
            title: 'Media',
            deviceCount: 2,
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
  }

  /// A change shows after the frame it is reported in.
  Future<void> settle(WidgetTester tester) async {
    await tester.pump();
    await tester.pump();
  }

  AppSlider slider(WidgetTester tester) =>
      tester.widget<AppSlider>(find.byType(AppSlider));

  void verifySent(String id, Object value) =>
      verify(() => devices.setPropertyValue(id, value)).called(1);

  void verifyNothingSent(String id) =>
      verifyNever(() => devices.setPropertyValue(id, any<dynamic>()));

  group('loading', () {
    testWidgets('a loaded room shows at once', (tester) async {
      await mount(tester);

      expect(find.text('Watch · TV and Soundbar'), findsOneWidget);
      expect(find.text('34'), findsOneWidget);
      expect(repository.calls, isEmpty);
    });

    testWidgets('a room that did not load tries again', (tester) async {
      repository.loaded = false;
      await mount(tester);
      expect(repository.calls, ['fetch']);
      expect(find.text('Media did not load'), findsOneWidget);

      repository.loaded = true;
      await tester.tap(find.text('Try again'));
      await settle(tester);
      expect(repository.calls, ['fetch', 'fetch']);
      expect(find.text('Watch · TV and Soundbar'), findsOneWidget);
    });

    testWidgets('a room without media devices checks again', (tester) async {
      repository.hasEndpoints = false;
      await mount(tester);
      expect(find.text('No media devices in this room'), findsOneWidget);

      repository.calls.clear();
      repository.hasEndpoints = true;
      await tester.tap(find.text('Check again'));
      await settle(tester);
      expect(repository.calls, ['fetch']);
      expect(find.text('Watch · TV and Soundbar'), findsOneWidget);
    });

    testWidgets('a lost connection blocks the page until it is back', (
      tester,
    ) async {
      await mount(tester);

      connectionChanged(false);
      await tester.pump();
      expect(find.text('Media needs a live connection'), findsOneWidget);

      connectionChanged(true);
      await tester.pump();
      expect(find.text('Watch · TV and Soundbar'), findsOneWidget);
    });
  });

  group('activities', () {
    testWidgets('starts one, and turns everything off', (tester) async {
      await mount(tester);

      await tester.tap(find.text('Listen'));
      await settle(tester);
      // The running one is not started again.
      await tester.tap(find.text('Watch').first);
      await settle(tester);
      await tester.tap(find.byIcon(MdiIcons.power));
      await settle(tester);
      expect(repository.calls, [MediaActivityKey.listen, 'off']);
    });

    testWidgets('a picker left open starts nothing without a connection', (
      tester,
    ) async {
      await locator.unregister<ScreenService>();
      locator.registerSingleton<ScreenService>(
        ScreenService(screenWidth: 480, screenHeight: 480, pixelRatio: 2),
        dispose: (screen) => screen.dispose(),
      );
      await mount(tester, size: const Size(480, 480));
      await tester.tap(find.byIcon(MdiIcons.television));
      await tester.pumpAndSettle();

      connectionChanged(false);
      await settle(tester);
      await tester.tap(find.text('Listen'));
      await tester.pumpAndSettle();
      expect(repository.calls, isEmpty);
    });

    testWidgets('Retry starts the failed activity again', (tester) async {
      repository.state = const MediaActiveStateModel(
        spaceId: 'room',
        activityKey: MediaActivityKey.watch,
        state: MediaActivationState.failed,
      );
      await mount(tester);

      await tester.tap(find.text('Retry'));
      await settle(tester);
      expect(repository.calls, [MediaActivityKey.watch]);
    });

    testWidgets('Retry in the details does nothing once the failure is over', (
      tester,
    ) async {
      const failed = MediaActiveStateModel(
        spaceId: 'room',
        activityKey: MediaActivityKey.watch,
        state: MediaActivationState.failed,
        lastResult: MediaActivityLastResultModel(
          failures: [
            MediaStepFailureModel(
              stepIndex: 0,
              critical: true,
              reason: 'x',
              targetDeviceId: 'bar',
              label: 'Power on Soundbar',
            ),
          ],
        ),
      );
      repository.state = failed;
      await mount(tester);

      Future<void> retryAfter(MediaActiveStateModel state) async {
        await tester.tap(find.text('Details'));
        await tester.pumpAndSettle();
        repository.push(state);
        await settle(tester);
        // The last one is over the page.
        await tester.tap(find.text('Retry').last);
        await tester.pumpAndSettle();
        repository.push(failed);
        await settle(tester);
      }

      await retryAfter(_off);
      await retryAfter(
        const MediaActiveStateModel(
          spaceId: 'room',
          state: MediaActivationState.failed,
        ),
      );
      expect(repository.calls, isEmpty);

      await retryAfter(failed);
      expect(repository.calls, [MediaActivityKey.watch]);
    });

    testWidgets('Retry after a failed turn-off turns off again', (
      tester,
    ) async {
      repository.state = const MediaActiveStateModel(
        spaceId: 'room',
        state: MediaActivationState.failed,
      );
      await mount(tester);

      await tester.tap(find.text('Retry'));
      await settle(tester);
      expect(repository.calls, ['off']);
    });

    testWidgets('the steps follow the activity as it starts', (tester) async {
      repository.state = _off;
      await mount(tester);
      expect(
        find.text('Nothing is playing. Pick an activity.'),
        findsOneWidget,
      );

      repository.push(
        const MediaActiveStateModel(
          spaceId: 'room',
          activityKey: MediaActivityKey.watch,
          state: MediaActivationState.activating,
          planSteps: [
            MediaActivationPlanStepModel(index: 0, label: 'Power on TV'),
          ],
        ),
      );
      await settle(tester);
      expect(find.text('Turn on TV'), findsOneWidget);
      expect(find.text('Waiting'), findsOneWidget);
    });

    testWidgets('a step that did not answer shows in the details', (
      tester,
    ) async {
      repository.state = const MediaActiveStateModel(
        spaceId: 'room',
        activityKey: MediaActivityKey.watch,
        state: MediaActivationState.active,
        resolved: _resolved,
        lastResult: MediaActivityLastResultModel(
          failures: [
            MediaStepFailureModel(
              stepIndex: 0,
              critical: false,
              reason: 'x',
              targetDeviceId: 'bar',
              label: 'Power on Soundbar',
            ),
          ],
        ),
      );
      await mount(tester);

      await tester.tap(find.byType(OutcomeIndicator));
      await tester.pumpAndSettle();
      expect(find.text('Turn on Soundbar'), findsOneWidget);
      // A running activity has nothing to start again.
      expect(find.text('Retry'), findsNothing);
    });
  });

  group('volume', () {
    testWidgets('is sent once the finger rests', (tester) async {
      await mount(tester);

      slider(tester).onChangeStart!(0.34);
      slider(tester).onChanged!(0.5);
      await tester.pump(const Duration(milliseconds: 100));
      slider(tester).onChanged!(0.6);
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.text('60'), findsOneWidget);
      verifyNothingSent('volume');

      await tester.pump(const Duration(milliseconds: 100));
      verifySent('volume', 60);
    });

    testWidgets('a value from the device does not move a held slider', (
      tester,
    ) async {
      await mount(tester);
      slider(tester).onChangeStart!(0.34);
      slider(tester).onChanged!(0.6);
      await tester.pump(const Duration(milliseconds: 200));

      devices.changed();
      await settle(tester);
      expect(find.text('60'), findsOneWidget);

      // Sent, and not yet taken: the device's value is the old one.
      slider(tester).onChangeEnd!(0.6);
      await settle(tester);
      expect(find.text('60'), findsOneWidget);

      // Once it had the time, the device's value counts again.
      await tester.pump(const Duration(seconds: 3));
      expect(find.text('34'), findsOneWidget);
    });

    testWidgets('changing the activity still sends it', (tester) async {
      await mount(tester);
      slider(tester).onChanged!(0.6);
      await tester.tap(find.text('Listen'));
      await settle(tester);

      verifySent('volume', 60);
      expect(repository.calls, [MediaActivityKey.listen]);
    });

    testWidgets('a slider that went away mid-drag follows the device again', (
      tester,
    ) async {
      await mount(tester);
      slider(tester).onChangeStart!(0.34);
      slider(tester).onChanged!(0.6);
      await tester.pump(const Duration(milliseconds: 200));

      connectionChanged(false);
      await tester.pump();
      connectionChanged(true);
      await settle(tester);
      // Once what was sent had the time to arrive.
      await tester.pump(const Duration(seconds: 3));
      expect(find.text('34'), findsOneWidget);
    });

    testWidgets('a volume still to be sent is dropped with the connection', (
      tester,
    ) async {
      await mount(tester);
      slider(tester).onChanged!(0.6);
      await tester.pump(const Duration(milliseconds: 100));

      connectionChanged(false);
      await tester.pump(const Duration(milliseconds: 200));
      verifyNothingSent('volume');

      // Back, the page shows what the device has.
      connectionChanged(true);
      await settle(tester);
      expect(find.text('34'), findsOneWidget);
    });

    testWidgets('controls left on screen send nothing without a connection', (
      tester,
    ) async {
      property('position', value: NumberValueType(60));
      property('duration', value: NumberValueType(240));
      await mount(tester);
      final before = tester.widget<MediaView>(find.byType(MediaView));

      // Used before the page shows it is blocked.
      connectionChanged(false);
      before
        ..onVolume(50)
        ..onMute()
        ..onTransport(MediaTransport.pause)
        ..onSeek(10);
      await tester.pump(const Duration(milliseconds: 200));
      for (final id in ['volume', 'mute', 'command', 'position']) {
        verifyNothingSent(id);
      }

      // Back, the page shows what the devices have.
      connectionChanged(true);
      await settle(tester);
      expect(find.text('34'), findsOneWidget);
      expect(find.byIcon(MdiIcons.volumeHigh), findsOneWidget);
      expect(find.byIcon(MdiIcons.pause), findsOneWidget);
      expect(
        tester
            .widget<MediaProgressRow>(find.byType(MediaProgressRow))
            .playing
            .position,
        60,
      );
    });

    testWidgets('nothing is sent once the connection is gone, even before the '
        'page hears of it', (tester) async {
      await mount(tester);
      slider(tester).onChanged!(0.6);

      when(() => socket.isConnected).thenReturn(false);
      await tester.pump(const Duration(milliseconds: 200));
      verifyNothingSent('volume');
    });

    testWidgets('a volume still to be sent does not hide another device\'s', (
      tester,
    ) async {
      property('tv-volume', value: NumberValueType(12));
      await mount(tester);
      slider(tester).onChanged!(0.6);

      repository
        ..tvVolume = true
        ..push(
          const MediaActiveStateModel(
            spaceId: 'room',
            activityKey: MediaActivityKey.listen,
            state: MediaActivationState.active,
            resolved: MediaActivityResolvedModel(displayDeviceId: 'tv'),
          ),
        );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 10));
      expect(find.text('12'), findsOneWidget);

      await tester.pump(const Duration(milliseconds: 200));
      verifySent('volume', 60);
      expect(find.text('12'), findsOneWidget);
    });

    testWidgets('one left for another device still goes out to it', (
      tester,
    ) async {
      property('tv-volume', value: NumberValueType(12));
      await mount(tester);
      slider(tester).onChanged!(0.6);

      // Another client moved the volume to the TV before the finger rested.
      repository
        ..tvVolume = true
        ..push(_tvOnly);
      await settle(tester);
      slider(tester).onChanged!(0.2);
      verifySent('volume', 60);

      await tester.pump(const Duration(milliseconds: 200));
      verifySent('tv-volume', 20);
      await tester.pump(const Duration(seconds: 3));
    });

    testWidgets('a device it comes back to shows what was sent to it', (
      tester,
    ) async {
      property('tv-volume', value: NumberValueType(12));
      await mount(tester);
      slider(tester).onChanged!(0.6);
      await tester.pump(const Duration(milliseconds: 200));
      verifySent('volume', 60);

      repository
        ..tvVolume = true
        ..push(_tvOnly);
      await settle(tester);
      expect(find.text('12'), findsOneWidget);

      // Another client switched back before the soundbar took it.
      repository.push(_watching);
      await settle(tester);
      expect(find.text('60'), findsOneWidget);

      await tester.pump(const Duration(seconds: 3));
      expect(find.text('34'), findsOneWidget);
    });

    testWidgets('leaving the page still sends it', (tester) async {
      await mount(tester);
      slider(tester).onChanged!(0.6);
      await tester.pumpWidget(const SizedBox.shrink());

      verifySent('volume', 60);
    });

    testWidgets('mutes', (tester) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.volumeHigh));
      await tester.pump();

      expect(find.byIcon(MdiIcons.volumeOff), findsOneWidget);
      verifySent('mute', true);
    });

    testWidgets('a second tap unmutes, whatever the device said meanwhile', (
      tester,
    ) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.volumeHigh));
      await tester.pump();

      // The device has not taken it yet.
      devices.changed();
      await settle(tester);
      await tester.tap(find.byIcon(MdiIcons.volumeOff));
      await tester.pump();
      verifySent('mute', true);
      verifySent('mute', false);
    });
  });

  group('playback', () {
    testWidgets('shows the state asked for, then the device\'s', (
      tester,
    ) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.pause));
      await tester.pump();
      verifySent('command', 'pause');
      expect(find.byIcon(MdiIcons.play), findsOneWidget);

      // The device still says what it did before.
      devices.changed();
      await settle(tester);
      expect(find.byIcon(MdiIcons.play), findsOneWidget);

      await tester.pump(const Duration(seconds: 3));
      expect(find.byIcon(MdiIcons.pause), findsOneWidget);
    });

    testWidgets('another device shows its own state', (tester) async {
      property('tv-state', value: StringValueType('playing'));
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.pause));
      await tester.pump();
      expect(find.byIcon(MdiIcons.play), findsOneWidget);

      // Another client moved playback to the TV, which plays.
      repository
        ..tvPlayback = true
        ..push(_tvOnly);
      await settle(tester);
      await tester.tap(find.byIcon(MdiIcons.pause));
      await tester.pump();
      verifySent('tv-command', 'pause');
    });

    testWidgets('a device that does not report its state shows the one asked '
        'for', (tester) async {
      repository
        ..tvPlayback = true
        ..tvReportsState = false
        ..state = _tvOnly;
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.play));
      await tester.pump();
      verifySent('tv-command', 'play');

      devices.changed();
      await settle(tester);
      expect(find.byIcon(MdiIcons.pause), findsOneWidget);
      await tester.pump(const Duration(seconds: 3));
    });

    testWidgets('a screen reader\'s step on another device starts from its '
        'position', (tester) async {
      final semantics = tester.ensureSemantics();
      property('position', value: NumberValueType(60));
      property('duration', value: NumberValueType(240));
      property('tv-position', value: NumberValueType(10));
      property('tv-duration', value: NumberValueType(60));
      await mount(tester);

      var node = tester.getSemantics(find.byType(MediaProgressRow));
      node.owner!.performAction(node.id, SemanticsAction.increase);
      verifySent('position', 70);

      repository
        ..tvPlayback = true
        ..push(_tvOnly);
      await settle(tester);
      node = tester.getSemantics(find.byType(MediaProgressRow));
      node.owner!.performAction(node.id, SemanticsAction.increase);
      verifySent('tv-position', 20);

      await tester.pump(const Duration(seconds: 3));
      semantics.dispose();
    });

    testWidgets('a screen reader\'s steps add up', (tester) async {
      final semantics = tester.ensureSemantics();
      property('position', value: NumberValueType(60));
      property('duration', value: NumberValueType(240));
      await mount(tester);

      final row = find.byType(MediaProgressRow);
      final node = tester.getSemantics(row);
      node.owner!.performAction(node.id, SemanticsAction.increase);
      verifySent('position', 70);

      // Both before the page shows the first.
      node.owner!
        ..performAction(node.id, SemanticsAction.increase)
        ..performAction(node.id, SemanticsAction.decrease);
      verifySent('position', 80);
      verifySent('position', 70);

      // The device's old position does not undo them.
      devices.changed();
      await settle(tester);
      node.owner!.performAction(node.id, SemanticsAction.increase);
      verifySent('position', 80);

      await tester.pump(const Duration(seconds: 3));
      semantics.dispose();
    });

    testWidgets('offers the commands the device lists', (tester) async {
      property('command', format: StringListFormatType(['play', 'stop']));
      await mount(tester);

      expect(find.byIcon(MdiIcons.stop), findsOneWidget);
      expect(find.byIcon(MdiIcons.skipNext), findsNothing);
      await tester.tap(find.byIcon(MdiIcons.stop));
      verifySent('command', 'stop');
      await tester.pump(const Duration(seconds: 3));
    });
  });

  group('remote', () {
    testWidgets('sends the keys the device lists', (tester) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();

      final remote = tester.widget<MediaRemoteView>(
        find.byType(MediaRemoteView),
      );
      expect(remote.deviceName, 'TV');
      expect(remote.keys, hasLength(3));
      await tester.tap(find.text('OK'));
      verifySent('remote', 'select');

      await tester.tap(find.byIcon(MdiIcons.power).last);
      verify(() => devices.toggleDeviceOnState('tv')).called(1);
    });

    testWidgets('closes when the activity no longer has its device', (
      tester,
    ) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();

      // Another client started an activity without the TV's remote.
      repository.push(_tvOnly);
      await tester.pumpAndSettle();
      expect(find.byType(MediaRemoteView), findsNothing);
      verifyNothingSent('remote');
    });

    testWidgets('a key pressed as its device leaves goes nowhere', (
      tester,
    ) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();
      final before = tester.widget<MediaRemoteView>(
        find.byType(MediaRemoteView),
      );

      // Another client changed the activity; the keys on screen are still
      // the old ones until the next frame.
      repository.push(_tvOnly);
      before.onKey!(TelevisionRemoteKeyValue.select);
      before.onPower!();
      verifyNothingSent('remote');
      verifyNever(() => devices.toggleDeviceOnState(any()));

      // Still on screen a frame later, the remote rebuilds first; the frame
      // that closes it has no keys to press either.
      await tester.pump();
      tester.widget<MediaRemoteView>(find.byType(MediaRemoteView)).onKey!(
        TelevisionRemoteKeyValue.select,
      );
      verifyNothingSent('remote');
      await tester.pump();
      final closing = tester.widget<MediaRemoteView>(
        find.byType(MediaRemoteView),
      );
      expect(closing.onKey, isNull);
      expect(closing.onPower, isNull);
      await tester.pumpAndSettle();
      expect(find.byType(MediaRemoteView), findsNothing);
    });

    testWidgets('a key the device stopped listing is not sent', (tester) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();
      final before = tester.widget<MediaRemoteView>(
        find.byType(MediaRemoteView),
      );

      property('remote', format: StringListFormatType(['arrow_up']));
      before.onKey!(TelevisionRemoteKeyValue.select);
      verifyNothingSent('remote');
      before.onKey!(TelevisionRemoteKeyValue.arrowUp);
      verifySent('remote', 'arrow_up');
    });

    testWidgets('a key pressed as the device moves its remote goes nowhere', (
      tester,
    ) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();
      final before = tester.widget<MediaRemoteView>(
        find.byType(MediaRemoteView),
      );

      // The TV now takes the same keys on another property.
      property(
        'remote-2',
        format: StringListFormatType(['arrow_up', 'select', 'back']),
      );
      repository
        ..remoteProperty = 'remote-2'
        ..notifyListeners();
      before.onKey!(TelevisionRemoteKeyValue.select);
      verifyNothingSent('remote');
      verifyNothingSent('remote-2');
      await tester.pumpAndSettle();
      expect(find.byType(MediaRemoteView), findsNothing);
    });

    testWidgets('the keys follow the format the device lists', (tester) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();

      // The device now takes another set of keys.
      property(
        'remote',
        format: StringListFormatType(['arrow_up', 'arrow_down', 'back']),
      );
      devices.changed();
      await settle(tester);
      final remote = tester.widget<MediaRemoteView>(
        find.byType(MediaRemoteView),
      );
      expect(remote.keys, {
        TelevisionRemoteKeyValue.arrowUp,
        TelevisionRemoteKeyValue.arrowDown,
        TelevisionRemoteKeyValue.back,
      });
      // The select key it no longer takes is gone.
      expect(find.text('OK'), findsNothing);

      // None left: there is no remote.
      property('remote', format: StringListFormatType(['unknown']));
      devices.changed();
      await tester.pumpAndSettle();
      expect(find.byType(MediaRemoteView), findsNothing);
    });

    testWidgets('pauses while the connection is lost', (tester) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();
      final before = tester.widget<MediaRemoteView>(
        find.byType(MediaRemoteView),
      );

      // Pressed before the remote rebuilds without its keys.
      connectionChanged(false);
      before.onKey!(TelevisionRemoteKeyValue.select);
      before.onPower!();
      verifyNothingSent('remote');
      verifyNever(() => devices.toggleDeviceOnState(any()));

      await settle(tester);
      await tester.tap(find.text('OK'), warnIfMissed: false);
      await tester.tap(find.byIcon(MdiIcons.power).last, warnIfMissed: false);
      verifyNothingSent('remote');
      verifyNever(() => devices.toggleDeviceOnState(any()));

      connectionChanged(true);
      await settle(tester);
      await tester.tap(find.text('OK'));
      verifySent('remote', 'select');
    });

    testWidgets('is not offered for a device that lists none', (tester) async {
      property('remote', format: StringListFormatType(['unknown']));
      await mount(tester);

      expect(find.byIcon(MdiIcons.remote), findsNothing);
    });

    testWidgets('an offline device has no power button', (tester) async {
      when(() => tv.isOnline).thenReturn(false);
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.pumpAndSettle();

      expect(
        tester.widget<MediaRemoteView>(find.byType(MediaRemoteView)).hasPower,
        isFalse,
      );
    });
  });

  group('devices', () {
    testWidgets('switches one, and an offline one says since when', (
      tester,
    ) async {
      when(() => bar.isOnline).thenReturn(false);
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.speakerMultiple));
      await tester.pumpAndSettle();

      expect(find.text('Media in this room'), findsOneWidget);
      expect(find.text('2 devices · 1 device offline'), findsOneWidget);
      expect(find.textContaining('Offline · last seen 5'), findsOneWidget);
      expect(find.byType(AppSwitch), findsOneWidget);

      await tester.tap(find.byType(AppSwitch));
      verify(() => devices.toggleDeviceOnState('tv')).called(1);
    });

    testWidgets('the rows follow the devices', (tester) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.speakerMultiple));
      await tester.pumpAndSettle();
      expect(find.text('On'), findsNWidgets(2));

      when(() => bar.isOn).thenReturn(false);
      devices.changed();
      await settle(tester);
      expect(find.text('On'), findsOneWidget);
      expect(find.text('Off'), findsOneWidget);

      // The header counts them again too.
      expect(find.text('2 devices'), findsOneWidget);
      when(() => bar.isOnline).thenReturn(false);
      devices.changed();
      await settle(tester);
      expect(find.text('2 devices · 1 device offline'), findsOneWidget);
    });

    testWidgets('the rows follow the media of the room', (tester) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.speakerMultiple));
      await tester.pumpAndSettle();
      expect(find.text('2 devices'), findsOneWidget);

      // The soundbar was taken out of the room.
      repository
        ..hasBar = false
        ..notifyListeners();
      await settle(tester);
      expect(find.text('1 device'), findsOneWidget);
      expect(find.byType(AppSwitch), findsOneWidget);
    });

    testWidgets('the switches pause while the connection is lost', (
      tester,
    ) async {
      await mount(tester);
      await tester.tap(find.byIcon(MdiIcons.speakerMultiple));
      await tester.pumpAndSettle();
      final before = tester.widget<AppSwitch>(find.byType(AppSwitch).first);

      // Switched before it rebuilds without the connection.
      connectionChanged(false);
      before.onChanged!(false);
      verifyNever(() => devices.toggleDeviceOnState(any()));
      await settle(tester);
      await tester.tap(find.byType(AppSwitch).first, warnIfMissed: false);
      verifyNever(() => devices.toggleDeviceOnState(any()));
    });

    testWidgets('the playing devices say what each does', (tester) async {
      await mount(tester);
      await tester.tap(find.text('TV · Soundbar').first);
      await tester.pumpAndSettle();

      final en = AppLocalizationsEn();
      for (final role in [
        en.media_role_display,
        en.media_role_audio,
        en.media_role_source,
      ]) {
        expect(find.text(role), findsOneWidget);
      }
      expect(find.byType(AppSwitch), findsNothing);
    });

    testWidgets('the playing devices follow the activity', (tester) async {
      final en = AppLocalizationsEn();
      await mount(tester);
      await tester.tap(find.text('TV · Soundbar').first);
      await tester.pumpAndSettle();

      // The same activity, now on the TV alone.
      repository.push(
        const MediaActiveStateModel(
          spaceId: 'room',
          activityKey: MediaActivityKey.watch,
          state: MediaActivationState.active,
          resolved: MediaActivityResolvedModel(displayDeviceId: 'tv'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text(en.media_role_display), findsOneWidget);
      expect(find.text(en.media_role_audio), findsNothing);

      // Another activity: the list is not of it.
      repository.push(_tvOnly);
      await tester.pumpAndSettle();
      expect(find.text(en.media_role_display), findsNothing);
    });
  });
}
