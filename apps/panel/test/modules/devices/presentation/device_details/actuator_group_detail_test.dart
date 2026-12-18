// The device groups' detail: what it shows for each kind, the commands it
// sends to every member, and how it tells what became of them.
import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_details_sheet.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/composite_command.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/actuator_group.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/actuator_group_state.dart';
import 'package:fastybird_smart_panel/modules/devices/services/composite_command_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'actuator_group_fixtures.dart';

class _MockDevicesService extends Mock implements DevicesService {}

class _MockCommands extends Mock implements CompositeCommandService {}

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

CompositeCommandOutcome _outcome(
  String status, {
  Map<String, String> members = const {},
  Map<String, String> reasons = const {},
  Object? commanded,
  String requestId = 'request',
  bool terminal = true,
}) => CompositeCommandOutcome(
  id: 'parent',
  requestId: requestId,
  status: status,
  terminal: terminal,
  children: [
    for (final MapEntry(:key, :value) in members.entries)
      CompositeChildOutcome(
        memberId: 'member-$key',
        memberIdentity: key,
        status: value,
        reason: reasons[key],
        value: commanded,
      ),
  ],
);

void main() {
  late _MockDevicesService devices;
  late GroupSample sample;
  ActuatorGroupState? state;

  /// Makes the next read of the group fail.
  late bool fails;

  /// What was sent: the property and the value, per command.
  late List<Map<String, Object?>> sent;

  /// What each command is answered with; confirmed right away without one.
  late List<Completer<CompositeCommandOutcome>> answers;

  setUp(() {
    devices = _MockDevicesService();
    fails = false;
    sent = [];
    answers = [];
    when(() => devices.addListener(any())).thenReturn(null);
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => devices.compositeCommands).thenReturn(null);
    when(() => devices.latestCompositeFor(any())).thenReturn(null);
    when(
      () => devices.getDevice(any()),
    ).thenAnswer((i) => sample.devices[i.positionalArguments.first]);
    when(
      () => devices.getChannel(any()),
    ).thenAnswer((i) => sample.channels[i.positionalArguments.first]);
    locator
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<EventBus>(EventBus());
  });

  tearDown(() async {
    state?.dispose();
    state = null;
    await locator.reset();
  });

  Future<void> pump(
    WidgetTester tester,
    GroupSample group, {
    Size size = const Size(640, 400),
    bool dark = false,
    String language = 'en',
    DeviceDetailConfig? config,
    bool settle = true,
  }) async {
    sample = group;
    if (locator.isRegistered<ScreenService>()) {
      locator.unregister<ScreenService>();
      locator.unregister<VisualDensityService>();
    }
    locator
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      )
      ..registerSingleton<ScreenService>(
        ScreenService(
          screenWidth: size.width * 2,
          screenHeight: size.height * 2,
          pixelRatio: 2,
        ),
      );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final old = state;
    state = ActuatorGroupState(
      channelId: 'group-channel',
      loader: () async =>
          fails ? throw StateError('gone') : sample.configuration,
    );

    await tester.pumpWidget(
      MaterialApp(
        key: UniqueKey(),
        locale: Locale(language),
        theme: dark
            ? AppTheme.darkThemeFor(AppAccent.blue)
            : AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: ActuatorGroupDeviceDetail(
          device: group.view,
          config: config,
          state: state,
          sender: (targets) {
            sent.add({
              for (final PropertyCommandItem target in targets)
                target.propertyId.replaceFirst('output-', ''): target.value,
            });
            final answer = answers.length >= sent.length
                ? answers[sent.length - 1].future
                : Future.value(_outcome('confirmed'));

            return answer;
          },
        ),
      ),
    );
    if (settle) {
      await tester.pump();
      await tester.pump();
    }
    old?.dispose();
  }

  /// The gateway reports [group] from now on.
  Future<void> report(WidgetTester tester, GroupSample group) async {
    sample = group;
    await state!.refresh();
    await tester.pump();
  }

  Completer<CompositeCommandOutcome> answerLater() {
    final answer = Completer<CompositeCommandOutcome>();
    answers.add(answer);

    return answer;
  }

  Future<void> close(WidgetTester tester) =>
      tester.pumpWidget(const SizedBox.shrink());

  Finder key(String id) => find.byKey(ValueKey('device-state-$id'));

  Finder inHero(String text) => find.descendant(
    of: key('hero'),
    matching: find.textContaining(text, findRichText: true),
  );

  String? valueOf(WidgetTester tester, String row) => tester
      .widgetList<Text>(
        find.descendant(of: key('row-$row'), matching: find.byType(Text)),
      )
      .last
      .data;

  String? line(WidgetTester tester) =>
      tester.widget<PageHeader>(find.byType(PageHeader)).subtitle;

  AppSlider slider(WidgetTester tester) =>
      tester.widget<AppSlider>(key('slider'));

  OutcomeIndicator pill(WidgetTester tester) =>
      tester.widget<OutcomeIndicator>(key('outcome'));

  bool isEnabled(WidgetTester tester, String button) =>
      tester
          .widget<InkWell>(
            find.descendant(of: key(button), matching: find.byType(InkWell)),
          )
          .onTap !=
      null;

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.tap(finder);
    await tester.pump();
  }

  /// Slides to [share] of the range and lets go.
  Future<void> slide(WidgetTester tester, double share) async {
    slider(tester).onChanged!(share);
    await tester.pump();
    slider(tester).onChangeEnd!(share);
    await tester.pump();
  }

  Future<void> segment(WidgetTester tester, String label) async {
    await tap(
      tester,
      find.descendant(of: key('segments'), matching: find.text(label)),
    );
  }

  group('every kind', () {
    for (final MapEntry(key: name, value: size) in _sizes.entries) {
      for (final MapEntry(key: kind, value: group) in groupSamples.entries) {
        testWidgets('$kind fits $name in every language', (tester) async {
          for (final language in ['en', 'cs', 'de', 'es', 'pl', 'sk']) {
            await pump(
              tester,
              group,
              size: size,
              language: language,
              dark: language == 'cs',
            );
            expect(tester.takeException(), isNull, reason: language);
            expect(key('hero'), findsOneWidget);
          }
          await close(tester);
        });
      }
    }

    testWidgets('the square opens the members from the header', (tester) async {
      await pump(tester, lightGroup, size: const Size(240, 240));
      expect(key('row-member-ceiling'), findsNothing);
      await tap(tester, key('list'));
      await tester.pumpAndSettle();
      expect(valueOf(tester, 'member-ceiling'), 'On · 80 %');
      await close(tester);
      await tester.pumpAndSettle();
    });

    testWidgets('a page without a header keeps Refresh in the hero', (
      tester,
    ) async {
      await pump(
        tester,
        coverGroup,
        config: const DeviceDetailConfig(showHeader: false),
      );
      expect(find.byType(PageHeader), findsNothing);
      expect(
        find.descendant(of: key('hero'), matching: key('refresh')),
        findsOneWidget,
      );
      await close(tester);
    });

    testWidgets('a group that did not load can be tried again', (tester) async {
      fails = true;
      await pump(tester, lightGroup);
      expect(find.byKey(const ValueKey('group-error')), findsOneWidget);
      expect(find.text('The group could not be loaded'), findsOneWidget);

      fails = false;
      await tap(tester, find.text('Retry'));
      await tester.pump();
      expect(key('hero'), findsOneWidget);
      await close(tester);
    });

    testWidgets('while it loads it draws the shape of the page', (
      tester,
    ) async {
      await pump(tester, lightGroup, settle: false);
      expect(find.byKey(const ValueKey('group-loading')), findsOneWidget);
      await close(tester);
    });
  });

  group('light', () {
    testWidgets('it shows what the lights share, as the canvas draws it', (
      tester,
    ) async {
      await pump(tester, lightGroup);
      expect(line(tester), 'Group of 4 · on');
      expect(inHero('80 %'), findsOneWidget);
      expect(slider(tester).value, closeTo(0.8, 0.001));
      expect(slider(tester).semanticLabel, 'Brightness for all');
      expect(find.byType(TextField), findsNothing);
      expect(valueOf(tester, 'member-floor-lamp'), 'On · 80 %');
      expect(key('refresh'), findsNothing);
      await close(tester);
    });

    testWidgets('Turn off goes to all, and the hero waits for the answer', (
      tester,
    ) async {
      final answer = answerLater();
      await pump(tester, lightGroup);
      await tap(tester, key('off'));
      expect(sent, [
        {'on': false},
      ]);
      expect(inHero('Setting'), findsOneWidget);
      expect(isEnabled(tester, 'off'), isFalse);
      // The members still say what they report.
      expect(valueOf(tester, 'member-ceiling'), 'On · 80 %');

      answer.complete(_outcome('confirmed'));
      await tester.pump();
      expect(pill(tester).outcome, AppOutcome.completed);
      expect(isEnabled(tester, 'on'), isTrue);
      await close(tester);
    });

    testWidgets('the brightness is sent once on release and kept until the '
        'group reports it', (tester) async {
      await pump(tester, lightGroup);
      await slide(tester, 0.35);
      expect(sent, [
        {'brightness': 35},
      ]);
      await tester.pump();
      // The group is evaluated once a second: its old value is not shown in
      // between.
      expect(slider(tester).value, closeTo(0.35, 0.001));

      await report(
        tester,
        lightGroup.copyWith(
          reported: {'brightness': (value: 35, mixed: false)},
        ),
      );
      await report(
        tester,
        lightGroup.copyWith(
          reported: {'brightness': (value: 50, mixed: false)},
        ),
      );
      expect(inHero('50 %'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a value that only some lights report does not end the wait', (
      tester,
    ) async {
      GroupSample at(int value, {bool all = false}) => lightGroup.copyWith(
        members: [
          for (final (index, member) in lightGroup.members.indexed)
            index == 3
                // Off, so nothing to wait for.
                ? Member(member.name, on: false)
                : Member(
                    member.name,
                    on: true,
                    values: {if (index == 0 || all) 'brightness': value},
                  ),
        ],
        reported: {'brightness': (value: value, mixed: false)},
      );
      await pump(tester, lightGroup);
      await slide(tester, 0.6);
      await tester.pump();
      await report(tester, at(60));
      await report(tester, at(70));
      expect(inHero('60 %'), findsOneWidget);

      await report(tester, at(60, all: true));
      await report(tester, at(70, all: true));
      expect(inHero('70 %'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a changed group does not keep what the old one was asked', (
      tester,
    ) async {
      final changed = lightGroup.copyWith(revision: 2);
      await pump(tester, lightGroup);
      await slide(tester, 0.35);
      await tester.pump();
      expect(slider(tester).value, closeTo(0.35, 0.001));
      await report(tester, lightGroup);
      expect(slider(tester).value, closeTo(0.35, 0.001));
      await report(tester, changed);
      expect(slider(tester).value, closeTo(0.8, 0.001));
      await close(tester);

      // Nor when the answer comes after the change.
      final answer = Completer<CompositeCommandOutcome>();
      answers
        ..clear()
        ..add(answer);
      sent.clear();
      await pump(tester, lightGroup);
      await slide(tester, 0.35);
      await report(tester, changed);
      expect(slider(tester).value, closeTo(0.8, 0.001));
      answer.complete(_outcome('confirmed'));
      await tester.pump();
      await tester.pump();
      expect(slider(tester).value, closeTo(0.8, 0.001));
      await close(tester);
    });

    testWidgets('a range that changed without a new revision ends the wait', (
      tester,
    ) async {
      final changed = lightGroup.copyWith(
        caps: {
          ...lightGroup.caps,
          'brightness': const Cap('uchar', format: [0, 200], step: 1),
        },
      );
      expect(changed.revision, lightGroup.revision);
      final answer = answerLater();
      await pump(tester, lightGroup);
      await slide(tester, 0.35);
      await report(tester, lightGroup);
      expect(slider(tester).value, closeTo(0.35, 0.001));
      await report(tester, changed);
      expect(slider(tester).value, closeTo(0.4, 0.001));
      answer.complete(_outcome('confirmed'));
      await tester.pump();
      await tester.pump();
      expect(slider(tester).value, closeTo(0.4, 0.001));
      await close(tester);
    });

    testWidgets('a light that reports after it timed out shows its state', (
      tester,
    ) async {
      GroupSample with_(bool on) => lightGroup.copyWith(
        members: [
          ...lightGroup.members.take(3),
          Member('Desk lamp', on: on, values: const {'brightness': 80}),
        ],
      );
      final answer = answerLater();
      await pump(tester, with_(false));
      await tap(tester, key('on'));
      answer.complete(_outcome('partial', members: {'desk-lamp': 'timed_out'}));
      await tester.pump();
      await tester.pump();
      expect(valueOf(tester, 'member-desk-lamp'), 'No answer');

      await report(tester, with_(true));
      expect(valueOf(tester, 'member-desk-lamp'), 'On · 80 %');

      // One that falls silent has no news.
      await report(
        tester,
        lightGroup.copyWith(
          members: [
            ...lightGroup.members.take(3),
            const Member('Desk lamp', reasons: ['no_fresh_provider_feedback']),
          ],
        ),
      );
      expect(valueOf(tester, 'member-desk-lamp'), 'No answer');
      // What came of the command stays behind the pill.
      expect(pill(tester).label, 'Partial · 1 light did not answer');
      await close(tester);
    });

    testWidgets('a level that grew too old is neither shown nor news', (
      tester,
    ) async {
      GroupSample with_(List<String> old) => lightGroup.copyWith(
        members: [
          ...lightGroup.members.take(3),
          Member(
            'Desk lamp',
            on: true,
            values: const {'brightness': 80},
            old: old,
          ),
        ],
      );
      final answer = answerLater();
      await pump(tester, with_(const []));
      expect(valueOf(tester, 'member-desk-lamp'), 'On · 80 %');
      await report(tester, with_(const ['brightness']));
      expect(valueOf(tester, 'member-desk-lamp'), 'On');
      expect(valueOf(tester, 'member-ceiling'), 'On · 80 %');

      await report(tester, with_(const []));
      await tap(tester, key('on'));
      answer.complete(_outcome('partial', members: {'desk-lamp': 'timed_out'}));
      await tester.pump();
      await tester.pump();
      expect(valueOf(tester, 'member-desk-lamp'), 'No answer');
      await report(tester, with_(const ['brightness']));
      expect(valueOf(tester, 'member-desk-lamp'), 'No answer');
      await close(tester);
    });

    for (final name in ['XS', '208', 'square', 'S']) {
      testWidgets('on $name Setting is seen while the command is on its way', (
        tester,
      ) async {
        answerLater();
        await pump(tester, lightGroup, size: _sizes[name]!);
        await tester.tap(key('off'));
        await tester.pump();
        expect(find.textContaining('Setting').hitTestable(), findsOneWidget);
        final card = tester.getRect(key('hero'));
        expect(
          tester.getRect(key('on')).bottom,
          lessThanOrEqualTo(card.bottom),
        );
        await close(tester);
      });
    }

    testWidgets('lights of one name can be told apart', (tester) async {
      await pump(
        tester,
        lightGroup.copyWith(
          members: const [
            Member('Aaaaaaaa-1', device: 'Lamp', on: true),
            Member('Bbbbbbbb-1', device: 'Lamp', on: true),
          ],
        ),
      );
      expect(find.text('Lamp · Aaaaaaaa-1'), findsOneWidget);
      expect(find.text('Lamp · Bbbbbbbb-1'), findsOneWidget);
      await close(tester);
    });

    testWidgets('an old report one step away does not end the wait', (
      tester,
    ) async {
      await pump(tester, lightGroup);
      await slide(tester, 0.79);
      expect(sent.single, {'brightness': 79});
      await tester.pump();
      await report(tester, lightGroup);
      expect(inHero('79 %'), findsOneWidget);
      await close(tester);
    });

    testWidgets('lights with fractions show and keep them', (tester) async {
      GroupSample at(double value) => lightGroup.copyWith(
        caps: const {
          'on': Cap('bool'),
          'brightness': Cap(
            'float',
            format: [0.125, 1.125],
            unit: '%',
            step: 0.25,
          ),
        },
        members: [
          for (final member in lightGroup.members)
            Member(member.name, on: true, values: {'brightness': value}),
        ],
        reported: {'brightness': (value: value, mixed: false)},
      );
      await pump(tester, at(0.625));
      expect(inHero('0.625 %'), findsOneWidget);
      expect(valueOf(tester, 'member-ceiling'), 'On · 0.625 %');

      slider(tester).onChanged!(0.75);
      await tester.pump();
      expect(inHero('0.875 %'), findsOneWidget);
      slider(tester).onChangeEnd!(0.75);
      await tester.pump();
      expect(sent.single, {'brightness': 0.875});
      await tester.pump();

      // The old value is less than 1 away from the one asked for.
      await report(tester, at(0.625));
      expect(inHero('0.875 %'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a report that is too old says nothing of the lights', (
      tester,
    ) async {
      final group = lightGroup.copyWith(
        reported: {...lightGroup.reported, 'on': (value: true, mixed: false)},
      );
      await pump(tester, group);
      expect(line(tester), 'Group of 4 · on');
      expect(valueOf(tester, 'member-ceiling'), 'On · 80 %');

      await pump(tester, group.copyWith(expired: true));
      expect(inHero('Unknown'), findsOneWidget);
      expect(line(tester), 'Group · 0 of 4 reporting');
      expect(valueOf(tester, 'member-ceiling'), 'No data');
      await close(tester);
    });

    testWidgets('members without a device can be told apart', (tester) async {
      String name(String member) => tester
          .widgetList<Text>(
            find.descendant(
              of: key('row-member-$member'),
              matching: find.byType(Text),
            ),
          )
          .first
          .data!;

      when(() => devices.getChannel('led-strip')).thenReturn(null);
      await pump(tester, lightGroup);
      // The gateway still knows it, only this panel does not.
      expect(name('led-strip'), 'Unknown device');

      when(() => devices.getChannel('floor-lamp')).thenReturn(null);

      await pump(
        tester,
        lightGroup.copyWith(
          members: [
            ...lightGroup.members.take(3),
            const Member('Desk lamp', exists: false),
          ],
        ),
      );
      expect(name('led-strip'), 'Unknown device · led-stri');
      expect(name('floor-lamp'), 'Unknown device · floor-la');
      expect(name('desk-lamp'), 'Removed device');
      expect(name('ceiling'), 'Ceiling');
      await close(tester);
    });

    testWidgets('a confirmed value the group never reports is let go', (
      tester,
    ) async {
      await pump(tester, lightGroup);
      await slide(tester, 0.35);
      await tester.pump();
      expect(slider(tester).value, closeTo(0.35, 0.001));
      await tester.pump(const Duration(seconds: 4));
      expect(slider(tester).value, closeTo(0.8, 0.001));
      await close(tester);
    });

    testWidgets('a value that was not set is not shown as set', (tester) async {
      final answer = answerLater();
      await pump(tester, lightGroup);
      await slide(tester, 0.35);
      expect(slider(tester).value, closeTo(0.35, 0.001));
      answer.complete(_outcome('failed', members: {'ceiling': 'failed'}));
      await tester.pump();
      expect(slider(tester).value, closeTo(0.8, 0.001));
      expect(pill(tester).outcome, AppOutcome.failed);
      await close(tester);
    });

    for (final name in ['XS', '208', 'square', 'S', 'portrait']) {
      testWidgets('on $name every control stays on the card with a result', (
        tester,
      ) async {
        for (final language in ['en', 'de']) {
          final answer = answerLater();
          sent.clear();
          answers
            ..clear()
            ..add(answer);
          await pump(
            tester,
            lightGroup,
            size: _sizes[name]!,
            language: language,
          );

          void expectOnCard() {
            expect(tester.takeException(), isNull, reason: language);
            final card = tester.getRect(key('hero'));
            for (final id in ['segments', 'slider', 'off', 'on']) {
              final rect = tester.getRect(key(id));
              expect(rect.bottom, lessThanOrEqualTo(card.bottom), reason: id);
              expect(rect.top, greaterThanOrEqualTo(card.top), reason: id);
            }
          }

          expectOnCard();
          await tester.tap(key('on'));
          await tester.pump();
          answer.complete(
            _outcome(
              'partial',
              members: {'ceiling': 'confirmed', 'desk-lamp': 'timed_out'},
            ),
          );
          await tester.pump();
          await tester.pump();
          expectOnCard();

          // Where the hero has no room for it, the header says it.
          final inHeader = _sizes[name]!.height <= 240;
          if (language == 'en') {
            const text = 'Partial · 1 light did not answer';
            expect(line(tester), inHeader ? text : 'Group of 4 · on');
            expect(
              find.descendant(of: key('hero'), matching: key('outcome')),
              inHeader ? findsNothing : findsOneWidget,
            );
          }
          await tester.tap(key('outcome'));
          await tester.pumpAndSettle();
          expect(find.byType(OutcomeDetailsList), findsOneWidget);
          expect(tester.takeException(), isNull, reason: language);
          await close(tester);
          await tester.pumpAndSettle();
        }
      });
    }

    testWidgets('one light that did not answer makes it Partial, with the '
        'members behind the pill', (tester) async {
      final answer = answerLater();
      await pump(tester, lightGroup);
      await tap(tester, key('on'));
      answer.complete(
        _outcome(
          'partial',
          members: {
            'ceiling': 'confirmed',
            'floor-lamp': 'confirmed',
            'led-strip': 'confirmed',
            'desk-lamp': 'timed_out',
          },
        ),
      );
      await tester.pump();
      expect(pill(tester).label, 'Partial · 1 light did not answer');
      expect(valueOf(tester, 'member-desk-lamp'), 'No answer');
      expect(valueOf(tester, 'member-ceiling'), 'On · 80 %');

      await tap(tester, key('outcome'));
      await tester.pumpAndSettle();
      expect(find.text('Turn on'), findsWidgets);
      expect(find.bySemanticsLabel('Desk lamp, No answer'), findsOneWidget);
      expect(find.bySemanticsLabel('Ceiling, Completed'), findsOneWidget);
      expect(
        find.text(
          'Results of the commands sent, not what the devices are doing now.',
        ),
        findsOneWidget,
      );
      await close(tester);
      await tester.pumpAndSettle();
    });

    testWidgets('a silent light whose device is offline says Offline', (
      tester,
    ) async {
      await pump(
        tester,
        lightGroup.copyWith(
          members: [
            ...lightGroup.members.take(3),
            const Member(
              'Desk lamp',
              reasons: ['no_fresh_provider_feedback'],
              online: false,
            ),
          ],
        ),
      );
      expect(valueOf(tester, 'member-desk-lamp'), 'Offline');
      await close(tester);
    });

    testWidgets('a light that neither answered nor reports says No answer', (
      tester,
    ) async {
      final answer = answerLater();
      final silent = lightGroup.copyWith(
        members: [
          ...lightGroup.members.take(3),
          const Member('Desk lamp', reasons: ['no_fresh_provider_feedback']),
        ],
      );
      await pump(tester, silent);
      expect(valueOf(tester, 'member-desk-lamp'), 'No data');
      expect(line(tester), 'Group · 3 of 4 reporting');
      await tap(tester, key('on'));
      answer.complete(
        _outcome(
          'partial',
          members: {'ceiling': 'confirmed', 'desk-lamp': 'timed_out'},
        ),
      );
      await tester.pump();
      expect(valueOf(tester, 'member-desk-lamp'), 'No answer');
      await close(tester);
    });

    testWidgets('lights that differ in brightness show their average', (
      tester,
    ) async {
      await pump(
        tester,
        lightGroup.copyWith(
          reported: {'brightness': (value: 62.5, mixed: true)},
        ),
      );
      expect(inHero('63 %'), findsOneWidget);
      expect(inHero('Average of the lights that are on'), findsOneWidget);
      await close(tester);
    });

    testWidgets('some on and some off: neither button is the state', (
      tester,
    ) async {
      await pump(
        tester,
        lightGroup.copyWith(
          members: const [
            Member('Ceiling', on: true, values: {'brightness': 80}),
            Member('Desk lamp', on: false, values: {'brightness': 80}),
          ],
        ),
      );
      expect(line(tester), 'Group · 1 of 2 on');
      expect(valueOf(tester, 'member-desk-lamp'), 'Off');
      expect(isEnabled(tester, 'on'), isTrue);
      expect(isEnabled(tester, 'off'), isTrue);
      await close(tester);
    });

    testWidgets('lights that are off have a slider that does not move', (
      tester,
    ) async {
      await pump(
        tester,
        lightGroup.copyWith(
          members: const [
            Member('Ceiling', on: false),
            Member('Desk lamp', on: false),
          ],
          reported: {},
        ),
      );
      expect(inHero('Off'), findsOneWidget);
      expect(line(tester), 'Group of 2 · off');
      expect(slider(tester).onChanged, isNull);
      await close(tester);
    });

    testWidgets('a colour goes out whole: hue and saturation', (tester) async {
      await pump(tester, lightGroup, size: const Size(960, 540));
      await segment(tester, 'Color');
      expect(inHero('120°'), findsOneWidget);
      await slide(tester, 0.5);
      expect(sent, [
        {'hue': 180, 'saturation': 60},
      ]);
      await close(tester);
    });

    testWidgets('lights of different colours take the new one in full', (
      tester,
    ) async {
      await pump(
        tester,
        lightGroup.copyWith(
          reported: {
            'brightness': (value: 80, mixed: false),
            'hue': (value: null, mixed: true),
            'saturation': (value: null, mixed: true),
          },
        ),
        size: const Size(960, 540),
      );
      await segment(tester, 'Color');
      expect(inHero('Mixed'), findsOneWidget);
      await slide(tester, 0.5);
      expect(sent, [
        {'hue': 180, 'saturation': 100},
      ]);
      await close(tester);

      // A saturation has no colour to go with.
      await pump(tester, sample, size: const Size(960, 540));
      await segment(tester, 'Saturation');
      expect(slider(tester).onChanged, isNull);
      await close(tester);
    });

    testWidgets('lights that mix red, green and blue get all three', (
      tester,
    ) async {
      const channel = Cap('uchar', format: [0, 255], step: 1);
      await pump(
        tester,
        lightGroup.copyWith(
          caps: {
            'on': const Cap('bool'),
            'color_red': channel,
            'color_green': channel,
            'color_blue': channel,
          },
          reported: {
            'color_red': (value: 255, mixed: false),
            'color_green': (value: 0, mixed: false),
            'color_blue': (value: 0, mixed: false),
          },
        ),
      );
      expect(inHero('0°'), findsOneWidget);
      await slide(tester, 1 / 3);
      expect(sent, [
        {'color_red': 0, 'color_green': 255, 'color_blue': 0},
      ]);
      await close(tester);
    });

    testWidgets('a colour missing one of its parts is not offered', (
      tester,
    ) async {
      const channel = Cap('uchar', format: [0, 255], step: 1);
      await pump(
        tester,
        lightGroup.copyWith(
          caps: {
            'on': const Cap('bool'),
            'color_red': channel,
            'color_green': channel,
          },
        ),
      );
      expect(inHero('On'), findsOneWidget);
      expect(key('slider'), findsNothing);
      expect(key('segments'), findsNothing);
      await close(tester);
    });

    testWidgets('two channels of one device carry the channel name', (
      tester,
    ) async {
      await pump(
        tester,
        lightGroup.copyWith(
          members: const [
            Member('Left', on: true, device: 'Dimmer'),
            Member('Right', on: true, device: 'Dimmer'),
            Member('Ceiling', on: true),
          ],
        ),
      );
      expect(find.text('Dimmer · Left'), findsOneWidget);
      expect(find.text('Dimmer · Right'), findsOneWidget);
      expect(find.text('Ceiling'), findsOneWidget);
      await close(tester);
    });
  });

  group('cover', () {
    testWidgets('covers that stand differently read Mixed, each with its '
        'position', (tester) async {
      await pump(tester, coverGroup);
      expect(line(tester), 'Group · 3 of 4 reporting');
      expect(inHero('Mixed'), findsOneWidget);
      // Not every cover can be set to a position.
      expect(key('slider'), findsNothing);
      expect(valueOf(tester, 'member-left'), '40 %');
      expect(valueOf(tester, 'member-right'), '75 %');
      expect(valueOf(tester, 'member-kitchen'), 'Moving');
      expect(valueOf(tester, 'member-bedroom'), 'Missing');
      expect(key('refresh'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a cover says only what is not too old', (tester) async {
      const values = {'position': 20, 'status': 'opening'};
      for (final (old, text) in const [
        (<String>[], 'Moving'),
        (['status'], '20 %'),
        (['position'], 'Moving'),
        (['position', 'status'], 'No data'),
      ]) {
        await pump(
          tester,
          coverGroup.copyWith(
            members: [
              ...coverGroup.members.take(2),
              Member('Kitchen', values: values, old: old),
            ],
          ),
        );
        expect(valueOf(tester, 'member-kitchen'), text);
        await close(tester);
      }
      await pump(
        tester,
        coverGroup.copyWith(
          members: const [
            Member(
              'Kitchen',
              values: {'position': 20, 'status': 'stopped'},
              old: ['position'],
            ),
          ],
        ),
      );
      expect(valueOf(tester, 'member-kitchen'), 'Stopped');
      await close(tester);
    });

    testWidgets('Stop goes out while the covers still open', (tester) async {
      final open = answerLater();
      final stop = answerLater();
      await pump(tester, coverGroup);
      await tap(tester, key('open'));
      expect(isEnabled(tester, 'open'), isFalse);
      expect(isEnabled(tester, 'close'), isFalse);
      expect(isEnabled(tester, 'stop'), isTrue);

      await tap(tester, key('stop'));
      expect(sent, [
        {'command': 'open'},
        {'command': 'stop'},
      ]);
      expect(isEnabled(tester, 'stop'), isFalse);

      // The replaced command's answer ends nothing.
      open.complete(_outcome('unknown'));
      await tester.pump();
      expect(inHero('Setting'), findsOneWidget);
      stop.complete(_outcome('confirmed'));
      await tester.pump();
      expect(pill(tester).outcome, AppOutcome.completed);
      await close(tester);
    });

    testWidgets('covers that did not answer ask for a refresh first', (
      tester,
    ) async {
      final answer = answerLater();
      await pump(tester, coverGroup);
      await tap(tester, key('close'));
      answer.complete(
        _outcome(
          'failed',
          members: {'left': 'timed_out', 'right': 'timed_out'},
        ),
      );
      await tester.pump();
      expect(pill(tester).outcome, AppOutcome.notConfirmed);
      expect(pill(tester).label, 'Timed out · refresh before retrying');

      await tap(tester, key('refresh'));
      await tester.pump();
      expect(key('outcome'), findsNothing);
      await close(tester);
    });

    testWidgets('a command that cannot be sent says which cover and why', (
      tester,
    ) async {
      await pump(
        tester,
        coverGroup.copyWith(
          blocked: {
            'stop': {'left': 'qualified_cover_adapter_unavailable'},
          },
        ),
      );
      expect(isEnabled(tester, 'stop'), isFalse);
      expect(isEnabled(tester, 'open'), isTrue);
      expect(pill(tester).label, 'Some commands are not available');
      await tap(tester, key('outcome'));
      await tester.pumpAndSettle();
      expect(
        find.bySemanticsLabel('Left · Stop, Not supported'),
        findsOneWidget,
      );
      await close(tester);
      await tester.pumpAndSettle();
    });

    testWidgets('covers that all take one have a position and a tilt', (
      tester,
    ) async {
      await pump(
        tester,
        coverGroup.copyWith(
          blocked: {},
          reported: {
            'position': (value: 40, mixed: false),
            'tilt': (value: 10, mixed: false),
            'status': (value: 'stopped', mixed: false),
          },
        ),
      );
      expect(inHero('40 %'), findsOneWidget);
      await segment(tester, 'Tilt');
      expect(inHero('10 %'), findsOneWidget);
      await slide(tester, 0.7);
      expect(sent, [
        {'tilt': 70},
      ]);
      await close(tester);
    });

    testWidgets('a cover set to a position says itself where it is', (
      tester,
    ) async {
      await pump(
        tester,
        coverGroup.copyWith(
          blocked: {},
          reported: {'position': (value: 40, mixed: false)},
        ),
      );
      await slide(tester, 0.9);
      await tester.pump();
      expect(sent, [
        {'position': 90},
      ]);
      expect(inHero('40 %'), findsOneWidget);
      await close(tester);
    });

    testWidgets('an obstruction warns in the header', (tester) async {
      await pump(
        tester,
        coverGroup.copyWith(
          reported: {
            'position': (value: null, mixed: true),
            'obstruction': (value: null, mixed: true),
          },
        ),
      );
      expect(line(tester), 'Obstruction detected');
      await close(tester);
    });
  });

  testWidgets('a confirmed Open says what it confirms, a Stop needs no word', (
    tester,
  ) async {
    const members = {'left': 'confirmed', 'right': 'confirmed'};
    answers
      ..add(Completer()..complete(_outcome('confirmed', members: members)))
      ..add(Completer()..complete(_outcome('confirmed', members: members)));
    await pump(tester, coverGroup);
    await tap(tester, key('open'));
    await tester.pump();
    expect(pill(tester).outcome, AppOutcome.completed);
    await tap(tester, key('outcome'));
    await tester.pumpAndSettle();
    expect(find.textContaining('not full travel'), findsOneWidget);
    await tester.tapAt(const Offset(5, 5));
    await tester.pumpAndSettle();

    await tap(tester, key('stop'));
    await tester.pump();
    expect(pill(tester).outcome, AppOutcome.completed);
    expect(pill(tester).onDetails, isNull);
    await close(tester);
  });

  testWidgets('a cover group does not repeat the state the hero says', (
    tester,
  ) async {
    await pump(tester, coverGroup);
    expect(inHero('Mixed'), findsOneWidget);
    expect(key('row-status'), findsNothing);
    await close(tester);
  });

  group('switch, outlet and fan', () {
    testWidgets('switches that differ read Mixed', (tester) async {
      await pump(tester, switchGroup);
      expect(inHero('Mixed'), findsOneWidget);
      expect(line(tester), 'Group · 1 of 2 on');
      await tap(tester, key('on'));
      expect(sent, [
        {'on': true},
      ]);
      await close(tester);
    });

    testWidgets('outlets say whether something uses them', (tester) async {
      await pump(tester, outletGroup);
      expect(inHero('On'), findsOneWidget);
      expect(valueOf(tester, 'in_use'), 'Yes');
      await close(tester);
    });

    testWidgets('fans choose a speed, swing and turn', (tester) async {
      await pump(tester, fanGroup, size: const Size(960, 540));
      expect(inHero('Low'), findsWidgets);
      await segment(tester, 'High');
      expect(sent.last, {'speed': 'high'});
      await tester.pump();

      await tap(tester, key('row-swing'));
      expect(sent.last, {'swing': true});
      await tester.pump();

      await tap(tester, key('row-direction'));
      await tester.pumpAndSettle();
      await tap(tester, find.text('Counter-Clockwise'));
      await tester.pumpAndSettle();
      expect(sent.last, {'direction': 'counter_clockwise'});
      await close(tester);
    });

    testWidgets('a fan does not say a speed that is too old', (tester) async {
      await pump(
        tester,
        fanGroup.copyWith(
          members: const [
            Member('Window', on: true, values: {'speed': 'low'}),
            Member('Door', on: true, values: {'speed': 'low'}, old: ['speed']),
          ],
        ),
      );
      expect(valueOf(tester, 'member-window'), 'On · Low');
      expect(valueOf(tester, 'member-door'), 'On');
      await close(tester);
    });

    testWidgets('fans with a numeric speed have a slider', (tester) async {
      await pump(
        tester,
        fanGroup.copyWith(
          caps: {
            'on': const Cap('bool', access: 'rw'),
            'speed': const Cap.percent(access: 'rw'),
          },
          reported: {'speed': (value: 60, mixed: false)},
        ),
      );
      expect(inHero('60 %'), findsOneWidget);
      await slide(tester, 0.2);
      expect(sent, [
        {'speed': 20},
      ]);
      await close(tester);
    });

    testWidgets('a property the fans only report is not set', (tester) async {
      await pump(
        tester,
        fanGroup.copyWith(
          caps: {
            ...fanGroup.caps,
            'swing': const Cap('bool', access: 'ro'),
          },
        ),
      );
      await tap(tester, key('row-swing'));
      expect(sent, isEmpty);
      await close(tester);
    });

    testWidgets('old reports are unknown, not the last value', (tester) async {
      await pump(tester, fanGroup.copyWith(expired: true));
      expect(inHero('Unknown'), findsOneWidget);
      expect(valueOf(tester, 'swing'), 'Unknown');
      await close(tester);
    });
  });

  group('members', () {
    testWidgets('each says why it does not take part', (tester) async {
      await pump(
        tester,
        switchGroup.copyWith(
          members: const [
            Member('Off line', reasons: ['offline'], online: false),
            Member('Disabled one', reasons: ['disabled']),
            Member('Other kind', reasons: ['metadata_incompatible']),
            Member('Quiet', reasons: ['no_fresh_provider_feedback']),
            Member('Gone', exists: false, reasons: ['missing_channel']),
            Member('Fine', on: true),
          ],
        ),
        size: const Size(960, 540),
      );
      expect(valueOf(tester, 'member-off-line'), 'Offline');
      expect(valueOf(tester, 'member-disabled-one'), 'Disabled');
      expect(valueOf(tester, 'member-other-kind'), 'Does not fit the group');
      expect(valueOf(tester, 'member-quiet'), 'No data');
      expect(valueOf(tester, 'member-gone'), 'Missing');
      expect(find.text('Removed device'), findsOneWidget);
      expect(valueOf(tester, 'member-fine'), 'On');
      await close(tester);
    });
  });

  group('the gateway', () {
    testWidgets('a read on its way does not take the controls away', (
      tester,
    ) async {
      await pump(tester, lightGroup);
      unawaited(state!.refresh());
      await tester.pump(Duration.zero);
      expect(state!.commandable, isTrue);
      expect(isEnabled(tester, 'off'), isTrue);
      await tester.pump();
      await close(tester);
    });

    testWidgets('a changed group takes no commands until it is refreshed', (
      tester,
    ) async {
      await pump(tester, lightGroup);
      await report(tester, lightGroup.copyWith(revision: 2));
      expect(pill(tester).outcome, AppOutcome.conflict);
      expect(isEnabled(tester, 'off'), isFalse);
      expect(slider(tester).onChanged, isNull);

      await tap(tester, key('outcome'));
      await tester.pumpAndSettle();
      await tap(tester, find.text('Refresh'));
      await tester.pumpAndSettle();
      expect(key('outcome'), findsNothing);
      expect(isEnabled(tester, 'off'), isTrue);
      await close(tester);
    });

    testWidgets('a read that failed leaves no old values behind', (
      tester,
    ) async {
      await pump(tester, lightGroup);
      fails = true;
      await state!.refresh();
      await tester.pump();
      expect(inHero('Unknown'), findsOneWidget);
      expect(pill(tester).outcome, AppOutcome.unavailable);
      expect(isEnabled(tester, 'off'), isFalse);
      expect(valueOf(tester, 'member-ceiling'), 'Unknown');
      expect(key('refresh'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a command from before the page opened shows its result', (
      tester,
    ) async {
      final commands = _MockCommands();
      VoidCallback? changed;
      when(() => commands.addListener(any())).thenAnswer((i) {
        changed = i.positionalArguments.first as VoidCallback;
      });
      when(() => commands.removeListener(any())).thenReturn(null);
      when(() => devices.compositeCommands).thenReturn(commands);
      when(
        () => devices.latestCompositeFor(any()),
      ).thenReturn(_outcome('pending', terminal: false));
      await pump(tester, lightGroup);
      expect(inHero('Setting'), findsOneWidget);
      expect(isEnabled(tester, 'off'), isFalse);

      when(
        () => devices.latestCompositeFor(any()),
      ).thenReturn(_outcome('partial', members: {'desk-lamp': 'timed_out'}));
      changed!();
      await tester.pump();
      expect(pill(tester).label, 'Partial · 1 light did not answer');
      await close(tester);
    });

    for (final MapEntry(key: command, value: isTravel) in const {
      'open': true,
      'close': true,
      'stop': false,
    }.entries) {
      testWidgets('a running $command from before the page opened says what it '
          'confirms', (tester) async {
        final commands = _MockCommands();
        VoidCallback? changed;
        when(() => commands.addListener(any())).thenAnswer((i) {
          changed = i.positionalArguments.first as VoidCallback;
        });
        when(() => commands.removeListener(any())).thenReturn(null);
        when(() => devices.compositeCommands).thenReturn(commands);
        when(
          () => devices.latestCompositeFor(any()),
        ).thenReturn(_outcome('pending', terminal: false));
        await pump(tester, coverGroup);

        when(() => devices.latestCompositeFor(any())).thenReturn(
          _outcome(
            'confirmed',
            members: {'left': 'confirmed', 'right': 'confirmed'},
            commanded: command,
          ),
        );
        changed!();
        await tester.pump();
        expect(pill(tester).outcome, AppOutcome.completed);
        if (isTravel) {
          await tap(tester, key('outcome'));
          await tester.pumpAndSettle();
          expect(find.textContaining('not full travel'), findsOneWidget);
        } else {
          expect(pill(tester).onDetails, isNull);
        }
        await close(tester);
      });
    }

    testWidgets('the result of a later command from elsewhere is not shown', (
      tester,
    ) async {
      final commands = _MockCommands();
      VoidCallback? changed;
      when(() => commands.addListener(any())).thenAnswer((i) {
        changed = i.positionalArguments.first as VoidCallback;
      });
      when(() => commands.removeListener(any())).thenReturn(null);
      when(() => devices.compositeCommands).thenReturn(commands);
      when(
        () => devices.latestCompositeFor(any()),
      ).thenReturn(_outcome('pending', terminal: false));
      await pump(tester, lightGroup);
      expect(inHero('Setting'), findsOneWidget);

      when(() => devices.latestCompositeFor(any())).thenReturn(
        _outcome(
          'partial',
          requestId: 'later',
          members: {'desk-lamp': 'timed_out'},
        ),
      );
      changed!();
      await tester.pump();
      expect(key('outcome'), findsNothing);
      expect(valueOf(tester, 'member-desk-lamp'), 'On · 80 %');
      expect(isEnabled(tester, 'off'), isTrue);
      await close(tester);
    });

    testWidgets('an old result is not shown again', (tester) async {
      when(
        () => devices.latestCompositeFor(any()),
      ).thenReturn(_outcome('failed', members: {'desk-lamp': 'failed'}));
      await pump(tester, lightGroup);
      expect(key('outcome'), findsNothing);
      await close(tester);
    });
  });
}
