import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_remote_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/media_view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

const _activities = [
  MediaActivityKey.watch,
  MediaActivityKey.listen,
  MediaActivityKey.gaming,
  MediaActivityKey.background,
];

const _steps = [
  MediaStepData(label: 'Turn on TV', state: MediaStepState.done),
  MediaStepData(label: 'Turn on Soundbar', state: MediaStepState.noAnswer),
  MediaStepData(label: 'Set the volume', state: MediaStepState.skipped),
];

const _playing = MediaNowPlaying(
  title: 'Planet Earth III',
  line: 'BBC',
  position: 60,
  duration: 240,
  canSeek: true,
);

MediaViewData _data(
  MediaViewStatus status, {
  MediaActivityKey? activity = MediaActivityKey.watch,
  List<MediaStepData> steps = _steps,
  MediaNowPlaying playing = _playing,
  List<String> devices = const ['TV', 'Soundbar'],
  int noAnswer = 0,
  int offline = 0,
  bool hasDetails = true,
  bool muted = false,
  bool started = true,
  String? remoteName = 'TV',
}) => MediaViewData(
  status: status,
  activity: activity,
  activities: _activities,
  started: started,
  steps: steps,
  nowPlaying: playing,
  transport: const [
    MediaTransport.previous,
    MediaTransport.pause,
    MediaTransport.next,
  ],
  volume: MediaVolumeData(value: 34, canMute: true, muted: muted),
  devices: devices,
  source: 'HDMI 1',
  noAnswer: noAnswer,
  offline: offline,
  remoteName: remoteName,
  hasDevices: true,
  hasDetails: hasDetails,
);

/// Canvas sizes (design px) and the view's own box on them, beside the dock
/// or above the bar.
const _boards = {
  'square': (Size(240, 240), Size(240, 200)),
  'compact 208': (Size(208, 400), Size(208, 356)),
  'XS portrait': (Size(240, 400), Size(240, 356)),
  'XS landscape': (Size(400, 240), Size(356, 240)),
  'M portrait': (Size(360, 640), Size(360, 588)),
  'M+ landscape': (Size(640, 400), Size(584, 400)),
  'L landscape': (Size(960, 540), Size(876, 540)),
};

void main() {
  setUp(() {
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDown(() async => locator.reset());

  Future<void> mount(
    WidgetTester tester,
    Widget child, {
    String board = 'M+ landscape',
    bool dark = false,
    Size? size,
  }) async {
    final (canvas, boardView) = _boards[board]!;
    final view = size ?? boardView;
    // The service observes the binding until disposed: drop the last one.
    if (locator.isRegistered<ScreenService>()) {
      await locator.unregister<ScreenService>();
    }
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: canvas.width * 2,
        screenHeight: canvas.height * 2,
        pixelRatio: 2,
      ),
      dispose: (screen) => screen.dispose(),
    );
    tester.view.physicalSize = canvas * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        locale: const Locale('en'),
        home: Align(
          alignment: Alignment.topLeft,
          child: SizedBox.fromSize(size: view, child: child),
        ),
      ),
    );
    await tester.pump();
  }

  /// What the view called, in order.
  late List<Object> calls;
  setUp(() => calls = []);

  MediaView view(MediaViewData data, {bool busy = false}) => MediaView(
    data: data,
    onReload: () => calls.add('reload'),
    onActivity: busy ? null : calls.add,
    onTurnOff: busy ? null : () => calls.add('off'),
    onRemote: () => calls.add('remote'),
    onShowDevices: () => calls.add('devices'),
    onShowPlaying: () => calls.add('playing'),
    onTransport: calls.add,
    onSeek: calls.add,
    onSeekBy: (seconds) => calls.add('seek by $seconds'),
    onVolume: calls.add,
    onMute: () => calls.add('mute'),
    onDetails: () => calls.add('details'),
    onRetry: busy ? null : () => calls.add('retry'),
  );

  Color? colorOf(WidgetTester tester, String text) =>
      tester.widget<Text>(find.text(text)).style?.color;

  List<IconData> headerIcons(WidgetTester tester) => [
    for (final button in tester.widgetList<HeaderIconButton>(
      find.byType(HeaderIconButton),
    ))
      button.icon,
  ];

  group('MediaView', () {
    testWidgets('a running activity shows what plays and its controls', (
      tester,
    ) async {
      await mount(tester, view(_data(MediaViewStatus.active)));

      expect(find.text('Watch · TV and Soundbar'), findsOneWidget);
      expect(find.text('Planet Earth III'), findsOneWidget);
      expect(find.text('01:00'), findsOneWidget);
      expect(find.text('04:00'), findsOneWidget);
      expect(find.text('34'), findsOneWidget);
      expect(find.text('TV · Soundbar'), findsOneWidget);
      expect(find.text('Source HDMI 1'), findsOneWidget);
      expect(headerIcons(tester), [
        MdiIcons.speakerMultiple,
        MdiIcons.remote,
        MdiIcons.power,
      ]);

      await tester.tap(find.byIcon(MdiIcons.skipPrevious));
      await tester.tap(find.byIcon(MdiIcons.pause));
      await tester.tap(find.byIcon(MdiIcons.skipNext));
      await tester.tap(find.byIcon(MdiIcons.volumeHigh));
      await tester.tap(find.text('TV · Soundbar'));
      await tester.tap(find.text('Listen'));
      await tester.tap(find.byIcon(MdiIcons.speakerMultiple));
      await tester.tap(find.byIcon(MdiIcons.remote));
      await tester.tap(find.byIcon(MdiIcons.power));
      expect(calls, [
        MediaTransport.previous,
        MediaTransport.pause,
        MediaTransport.next,
        'mute',
        'playing',
        MediaActivityKey.listen,
        'devices',
        'remote',
        'off',
      ]);
    });

    testWidgets('without a track the activity and its devices show', (
      tester,
    ) async {
      await mount(
        tester,
        view(
          _data(
            MediaViewStatus.active,
            playing: const MediaNowPlaying(),
            devices: const ['Radio'],
          ),
        ),
      );

      // The tile and the title; the card and the line.
      expect(find.text('Watch'), findsNWidgets(2));
      expect(find.text('Radio'), findsNWidgets(2));
      expect(find.byType(MediaProgressRow), findsNothing);
    });

    testWidgets('a tap on the progress seeks where the device can', (
      tester,
    ) async {
      await mount(tester, view(_data(MediaViewStatus.active)));
      final bar = find.descendant(
        of: find.byType(MediaProgressRow),
        matching: find.byType(GestureDetector),
      );
      await tester.tapAt(tester.getCenter(bar));
      expect(calls, [120.0]);

      await mount(
        tester,
        view(
          _data(
            MediaViewStatus.active,
            playing: const MediaNowPlaying(position: 60, duration: 240),
          ),
        ),
      );
      expect(bar, findsNothing);
    });

    testWidgets('a device that did not answer opens the details', (
      tester,
    ) async {
      await mount(
        tester,
        view(_data(MediaViewStatus.active, noAnswer: 1, offline: 1)),
      );

      expect(
        colorOf(tester, 'Watch · 1 device did not answer'),
        AppTheme.lightTheme.status(AppStatus.warning).text,
      );
      await tester.tap(find.byType(OutcomeIndicator));
      expect(calls, ['details']);
    });

    testWidgets('a device that went offline opens the devices, not the steps '
        'that went well', (tester) async {
      await mount(tester, view(_data(MediaViewStatus.active, offline: 1)));

      await tester.tap(find.byType(OutcomeIndicator));
      expect(calls, ['playing']);
    });

    testWidgets('a short hero puts the problem in place of the artist', (
      tester,
    ) async {
      await mount(
        tester,
        view(_data(MediaViewStatus.active, noAnswer: 1)),
        board: 'XS landscape',
      );

      expect(find.byType(OutcomeIndicator), findsNothing);
      expect(find.text('BBC'), findsNothing);
      await tester.tap(find.text('1 device did not answer'));
      expect(calls, ['details']);
    });

    testWidgets('nothing plays: the activities, and no power button', (
      tester,
    ) async {
      await mount(tester, view(_data(MediaViewStatus.off)));

      expect(find.byType(MediaActivityPicker), findsOneWidget);
      expect(find.byType(MediaActivityTiles), findsNothing);
      expect(headerIcons(tester), [MdiIcons.speakerMultiple]);
      await tester.tap(find.text('Gaming'));
      expect(calls, [MediaActivityKey.gaming]);
    });

    testWidgets('turning off takes no activity', (tester) async {
      await mount(tester, view(_data(MediaViewStatus.turningOff)));

      expect(find.text('Turning off'), findsOneWidget);
      await tester.tap(find.text('Gaming'), warnIfMissed: false);
      expect(calls, isEmpty);
    });

    testWidgets('a starting activity lists its steps', (tester) async {
      await mount(tester, view(_data(MediaViewStatus.starting)));

      // In the header and over the steps.
      expect(find.text('Starting Watch'), findsNWidgets(2));
      for (final text in ['Done', 'No answer', 'Skipped']) {
        expect(find.text(text), findsOneWidget);
      }
      expect(find.text('Retry'), findsNothing);
    });

    testWidgets('a problem offers the details and Retry', (tester) async {
      await mount(tester, view(_data(MediaViewStatus.problem, noAnswer: 1)));

      expect(find.text('Watch started with a problem'), findsOneWidget);
      await tester.tap(find.text('Details'));
      await tester.tap(find.text('Retry'));
      expect(calls, ['details', 'retry']);

      await mount(
        tester,
        view(_data(MediaViewStatus.problem, hasDetails: false)),
      );
      expect(find.text('Details'), findsNothing);
    });

    testWidgets('an activity that never ran does not say it started', (
      tester,
    ) async {
      await mount(
        tester,
        view(_data(MediaViewStatus.problem, started: false, steps: const [])),
      );

      // In the header and over the steps.
      expect(find.text('Watch did not start'), findsNWidgets(2));
    });

    testWidgets('Retry is disabled while a request is under way', (
      tester,
    ) async {
      await mount(tester, view(_data(MediaViewStatus.problem), busy: true));

      expect(
        colorOf(tester, 'Retry'),
        AppTheme.lightTheme.neutrals.textDisabled,
      );
      await tester.tap(find.text('Retry'), warnIfMissed: false);
      expect(calls, isEmpty);
    });

    testWidgets('a screen reader seeks in steps', (tester) async {
      final semantics = tester.ensureSemantics();
      await mount(tester, view(_data(MediaViewStatus.active)));
      final row = find.byType(MediaProgressRow);
      expect(
        tester.getSemantics(row),
        isSemantics(
          isSlider: true,
          value: '01:00 of 04:00',
          increasedValue: '01:10 of 04:00',
          decreasedValue: '00:50 of 04:00',
          hasIncreaseAction: true,
          hasDecreaseAction: true,
        ),
      );
      final node = tester.getSemantics(row);
      node.owner!
        ..performAction(node.id, SemanticsAction.increase)
        ..performAction(node.id, SemanticsAction.decrease);
      // The page adds the steps up: the second may come before the first
      // shows.
      expect(calls, ['seek by 10.0', 'seek by -10.0']);

      await mount(
        tester,
        view(
          _data(
            MediaViewStatus.active,
            playing: const MediaNowPlaying(position: 60, duration: 240),
          ),
        ),
      );
      expect(
        tester
            .getSemantics(row)
            .getSemanticsData()
            .hasAction(SemanticsAction.increase),
        isFalse,
      );
      semantics.dispose();
    });

    testWidgets('a request under way locks the activities, not the controls', (
      tester,
    ) async {
      await mount(tester, view(_data(MediaViewStatus.active), busy: true));

      await tester.tap(find.text('Listen'), warnIfMissed: false);
      await tester.tap(find.byIcon(MdiIcons.power), warnIfMissed: false);
      expect(calls, isEmpty);
      await tester.tap(find.byIcon(MdiIcons.pause));
      await tester.tap(find.byIcon(MdiIcons.volumeHigh));
      expect(calls, [MediaTransport.pause, 'mute']);
    });

    testWidgets('a room that did not load tries again', (tester) async {
      await mount(tester, view(_data(MediaViewStatus.failed)));

      expect(headerIcons(tester), isEmpty);
      await tester.tap(find.text('Try again'));
      expect(calls, ['reload']);
    });

    testWidgets('a room without media devices checks again', (tester) async {
      await mount(tester, view(_data(MediaViewStatus.noDevices)));

      expect(find.text('No media devices in this room'), findsOneWidget);
      await tester.tap(find.text('Check again'));
      expect(calls, ['reload']);
    });

    testWidgets('not set up and reconnecting have nothing to press', (
      tester,
    ) async {
      for (final (status, title) in [
        (MediaViewStatus.notConfigured, 'Media is not set up'),
        (MediaViewStatus.blocked, 'Media needs a live connection'),
      ]) {
        await mount(tester, view(_data(status)));
        expect(find.text(title), findsOneWidget);
        expect(find.byType(InkWell), findsNothing);
      }
    });

    testWidgets('the square picks the activity from the header', (
      tester,
    ) async {
      await mount(tester, view(_data(MediaViewStatus.active)), board: 'square');

      expect(find.byType(MediaActivityTiles), findsNothing);
      expect(find.byType(MediaProgressRow), findsNothing);
      expect(headerIcons(tester), [
        MdiIcons.television,
        MdiIcons.remote,
        MdiIcons.power,
      ]);
      await tester.tap(find.byIcon(MdiIcons.television));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Listen'));
      await tester.pumpAndSettle();
      expect(calls, [MediaActivityKey.listen]);
    });

    testWidgets('the controls say what they do to a screen reader', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await mount(tester, view(_data(MediaViewStatus.active, muted: true)));

      for (final label in ['Previous', 'Pause', 'Next', 'Unmute', 'Watch']) {
        expect(find.bySemanticsLabel(label), findsWidgets, reason: label);
      }
      expect(
        tester.getSemantics(find.byType(MediaProgressRow)).value,
        '01:00 of 04:00',
      );
      expect(find.bySemanticsLabel('Turn everything off'), findsOneWidget);
      semantics.dispose();
    });

    for (final board in _boards.keys) {
      for (final dark in [false, true]) {
        testWidgets('fits $board${dark ? ' dark' : ''}', (tester) async {
          const long = 'A very long name of something that plays right now';
          for (final status in MediaViewStatus.values) {
            for (final problems in [0, 3]) {
              await mount(
                tester,
                view(
                  _data(
                    status,
                    noAnswer: problems,
                    playing: const MediaNowPlaying(
                      title: long,
                      line: long,
                      position: 4000,
                      duration: 9000,
                    ),
                    devices: const [long, long],
                    steps: [
                      for (final state in MediaStepState.values)
                        MediaStepData(label: long, state: state),
                    ],
                  ),
                ),
                board: board,
                dark: dark,
              );
              expect(
                tester.takeException(),
                isNull,
                reason: '$status with $problems problems',
              );
            }
          }
        });
      }
    }
  });

  group('MediaRemoteView', () {
    MediaRemoteView remote({
      Set<TelevisionRemoteKeyValue>? keys,
      VoidCallback? onPower,
      bool isOn = true,
      bool enabled = true,
    }) => MediaRemoteView(
      deviceName: 'TV',
      keys: keys ?? TelevisionRemoteKeyValue.values.toSet(),
      onKey: enabled ? calls.add : null,
      hasPower: onPower != null,
      onPower: enabled ? onPower : null,
      isOn: isOn,
    );

    testWidgets('sends its keys', (tester) async {
      await mount(tester, remote(onPower: () => calls.add('power')));

      await tester.tap(find.byIcon(MdiIcons.chevronUp));
      await tester.tap(find.text('OK'));
      await tester.tap(find.text('Back'));
      await tester.tap(find.byIcon(MdiIcons.power));
      expect(calls, [
        TelevisionRemoteKeyValue.arrowUp,
        TelevisionRemoteKeyValue.select,
        TelevisionRemoteKeyValue.back,
        'power',
      ]);
    });

    testWidgets('a lost connection pauses every key', (tester) async {
      await mount(
        tester,
        remote(onPower: () => calls.add('power'), enabled: false),
      );

      await tester.tap(find.byIcon(MdiIcons.chevronUp), warnIfMissed: false);
      await tester.tap(find.text('OK'), warnIfMissed: false);
      await tester.tap(find.text('Back'), warnIfMissed: false);
      await tester.tap(find.byIcon(MdiIcons.power), warnIfMissed: false);
      expect(calls, isEmpty);
      final disabled = AppTheme.lightTheme.neutrals.textDisabled;
      expect(colorOf(tester, 'OK'), disabled);
      expect(
        tester.widget<Icon>(find.byIcon(MdiIcons.chevronUp)).color,
        disabled,
      );
    });

    testWidgets('a dense small square has the side keys under the pad', (
      tester,
    ) async {
      await mount(
        tester,
        remote(),
        board: 'square',
        size: const Size(209, 169),
      );

      expect(tester.takeException(), isNull);
      for (final icon in [MdiIcons.arrowLeft, MdiIcons.play]) {
        final key = find.ancestor(
          of: find.byIcon(icon),
          matching: find.byType(MediaPressButton),
        );
        expect(
          tester.getSize(key).width,
          greaterThanOrEqualTo(AppSpacings.scale(36)),
        );
        expect(
          tester.getTopLeft(key).dy,
          greaterThan(tester.getCenter(find.byIcon(MdiIcons.chevronDown)).dy),
        );
      }
    });

    testWidgets('the side keys stay a touch target beside a big pad', (
      tester,
    ) async {
      var besides = 0;
      for (var width = 260.0; width <= 360; width += 10) {
        await mount(
          tester,
          remote(),
          board: 'XS landscape',
          size: Size(width, 400),
        );

        expect(tester.takeException(), isNull);
        final right = tester.getTopRight(find.byIcon(MdiIcons.chevronRight)).dx;
        final bottom = tester
            .getBottomLeft(find.byIcon(MdiIcons.chevronDown))
            .dy;
        for (final icon in [MdiIcons.arrowLeft, MdiIcons.play]) {
          final key = tester.getRect(
            find.ancestor(
              of: find.byIcon(icon),
              matching: find.byType(MediaPressButton),
            ),
          );
          expect(
            key.width,
            greaterThanOrEqualTo(AppSpacings.scale(36) - 0.01),
            reason: 'at $width',
          );
          expect(
            key.left > right || key.top > bottom,
            isTrue,
            reason: 'beside or under the pad at $width',
          );
          if (key.left > right && icon == MdiIcons.play) besides++;
        }
      }
      // The pad shrinks to leave room beside it.
      expect(besides, greaterThan(0));
    });

    testWidgets('shows only the keys the device takes', (tester) async {
      await mount(
        tester,
        remote(
          keys: {
            TelevisionRemoteKeyValue.arrowUp,
            TelevisionRemoteKeyValue.back,
          },
        ),
      );

      expect(find.byIcon(MdiIcons.chevronUp), findsOneWidget);
      expect(find.byIcon(MdiIcons.chevronDown), findsNothing);
      expect(find.text('OK'), findsNothing);
      expect(find.byType(MediaPressButton), findsNWidgets(2));
      expect(find.byIcon(MdiIcons.power), findsNothing);
    });

    testWidgets('the square shows the pad and six keys, and scrolls to the '
        'rest', (tester) async {
      await mount(tester, remote(), board: 'square');

      Rect keyOf(IconData icon) => tester.getRect(
        find.ancestor(
          of: find.byIcon(icon),
          matching: find.byType(MediaPressButton),
        ),
      );
      expect(find.byType(MediaPressButton), findsNWidgets(5 + 9));
      final page = tester.getRect(find.byType(SingleChildScrollView));
      for (final icon in [
        MdiIcons.chevronUp,
        MdiIcons.chevronDown,
        MdiIcons.arrowLeft,
        MdiIcons.exitToApp,
        MdiIcons.skipPrevious,
        MdiIcons.play,
        MdiIcons.skipNext,
        MdiIcons.pause,
      ]) {
        final key = keyOf(icon);
        expect(key.top, greaterThanOrEqualTo(page.top), reason: '$icon');
        expect(key.bottom, lessThanOrEqualTo(page.bottom), reason: '$icon');
      }

      for (final (icon, key) in [
        (MdiIcons.informationOutline, TelevisionRemoteKeyValue.info),
        (MdiIcons.rewind, TelevisionRemoteKeyValue.rewind),
        (MdiIcons.fastForward, TelevisionRemoteKeyValue.fastForward),
      ]) {
        await tester.ensureVisible(find.byIcon(icon));
        await tester.pumpAndSettle();
        await tester.tap(find.byIcon(icon));
        expect(calls.last, key);
      }
    });

    for (final board in _boards.keys) {
      testWidgets('fits $board without a scroll', (tester) async {
        await mount(
          tester,
          board == 'square'
              ? remote(
                  keys: {...TelevisionRemoteKeyValue.values}.difference({
                    TelevisionRemoteKeyValue.info,
                    TelevisionRemoteKeyValue.rewind,
                    TelevisionRemoteKeyValue.fastForward,
                  }),
                  onPower: () {},
                )
              : remote(onPower: () {}),
          board: board,
        );

        expect(tester.takeException(), isNull);
        expect(
          tester
              .state<ScrollableState>(find.byType(Scrollable))
              .position
              .maxScrollExtent,
          0,
        );
      });
    }
  });
}
