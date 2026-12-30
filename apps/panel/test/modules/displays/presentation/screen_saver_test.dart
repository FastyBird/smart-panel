import 'package:fake_async/fake_async.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:fastybird_smart_panel/core/widgets/flip_clock.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/lock.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/screen_saver.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';

/// Timer delays use the test binding's elapsed time. Only the local wall
/// clock jumps when the system changes time or time zone.
class _WallClock {
  _WallClock(this.tester, this.start) : origin = tester.binding.clock.now();

  final WidgetTester tester;
  final DateTime start;
  final DateTime origin;
  Duration adjustment = Duration.zero;
  int reads = 0;

  Duration get elapsed => tester.binding.clock.now().difference(origin);

  DateTime now() {
    reads++;
    return start.add(elapsed + adjustment);
  }
}

void main() {
  setUp(() async {
    await locator.reset();
    locator.registerSingleton(VisualDensityService(pixelRatio: 2));
  });

  tearDown(() => locator.reset());

  Future<void> pump(
    WidgetTester tester,
    Widget child, {
    Size canvas = const Size(640, 400),
    bool dark = false,
    AppAccent accent = AppAccent.rose,
    Locale locale = const Locale('en'),
  }) async {
    if (locator.isRegistered<ScreenService>()) {
      locator.unregister<ScreenService>();
    }
    locator.registerSingleton(
      ScreenService(
        screenWidth: canvas.width * 2,
        screenHeight: canvas.height * 2,
        pixelRatio: 2,
      ),
    );

    tester.view.physicalSize = canvas * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: dark
            ? AppTheme.darkThemeFor(accent)
            : AppTheme.lightThemeFor(accent),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        locale: locale,
        home: child,
      ),
    );
    await tester.pump();
  }

  Iterable<Text> digits(WidgetTester tester) => tester
      .widgetList<Text>(
        find.descendant(
          of: find.byType(FlipClock),
          matching: find.byType(Text),
        ),
      )
      .where((text) => RegExp(r'^\d$').hasMatch(text.data ?? ''));

  void expectClock(WidgetTester tester, String label) {
    expect(find.bySemanticsLabel(RegExp(label)), findsOneWidget);
    // Both halves of each settled card must match the accessible time.
    final values = label.replaceAll(':', '').split('');
    expect(digits(tester).map((text) => text.data), [
      for (final digit in values) ...[digit, digit],
    ]);
  }

  Future<void> expectNoFrame(WidgetTester tester, Duration duration) async {
    // A pump consumes a scheduled frame. Observe whether one ran as well
    // as whether another is pending after the interval.
    var rendered = false;
    tester.binding.addPostFrameCallback((_) => rendered = true);
    await tester.pump(duration);
    expect(rendered, isFalse);
    expect(tester.binding.hasScheduledFrame, isFalse);
  }

  group('Screen saver', () {
    for (final dark in [false, true]) {
      testWidgets('shows the digits in Barlow in the accent on black '
          '(${dark ? 'dark' : 'light'} theme)', (tester) async {
        await pump(tester, const ScreenSaverScreen(), dark: dark);

        final material = tester.widget<Material>(
          find
              .descendant(
                of: find.byType(ScreenSaverScreen),
                matching: find.byType(Material),
              )
              .first,
        );
        expect(material.color, AppColors.black);

        final shown = digits(tester).toList();
        // Four cards, each digit drawn in the upper and the lower half.
        expect(shown, hasLength(8));
        for (final digit in shown) {
          expect(digit.style?.fontFamily, AppNumeralFont.family);
          expect(digit.style?.fontWeight, AppNumeralFont.value);
          // The accent's dark text colour, whatever the theme.
          expect(
            digit.style?.color,
            AppAccentPalette.of(AppAccent.rose, Brightness.dark).text,
          );
        }
      });
    }

    for (final (canvas, amplitude) in const [
      (Size(240, 240), Offset(3, 2)),
      (Size(960, 540), Offset(7, 5)),
    ]) {
      testWidgets('follows the burn-in path at each minute on $canvas', (
        tester,
      ) async {
        final clock = _WallClock(tester, DateTime(2026, 1, 1, 12, 34, 59));
        await pump(tester, ScreenSaverScreen(now: clock.now), canvas: canvas);
        Offset clockAt() => tester.getTopLeft(find.byType(FlipClock));
        final center = clockAt() - BurnInDrift.offsetAt(0, amplitude);
        for (var step = 1; step <= BurnInDrift.path.length; step++) {
          await tester.pump(Duration(seconds: step == 1 ? 1 : 60));
          await tester.pumpAndSettle();
          expect(clockAt() - center, BurnInDrift.offsetAt(step, amplitude));
        }
      });
    }

    testWidgets('reads once on entry, then flips just the changed digit', (
      tester,
    ) async {
      final clock = _WallClock(tester, DateTime(2026, 1, 1, 12, 34, 59));
      await pump(tester, ScreenSaverScreen(now: clock.now));
      expectClock(tester, '12:34');
      await tester.pump(const Duration(milliseconds: 999));
      expect(clock.reads, 1);
      expectClock(tester, '12:34');

      await tester.pump(const Duration(milliseconds: 1));
      expect(clock.reads, 2);
      expect(find.bySemanticsLabel(RegExp('12:35')), findsOneWidget);
      expect(tester.binding.transientCallbackCount, 1);
      expect(digits(tester).map((t) => t.data).take(6).join(), '112233');
      expect(
        digits(tester).map((t) => t.data).skip(6),
        unorderedEquals(['4', '4', '5', '5']),
      );
      await tester.pumpAndSettle();
      expectClock(tester, '12:35');
    });

    testWidgets('parent rebuilds leave one timer and no work for 59 seconds', (
      tester,
    ) async {
      final clock = _WallClock(tester, DateTime(2026, 1, 1, 12, 34));
      final parent = ValueNotifier(0);
      addTearDown(parent.dispose);
      await pump(
        tester,
        ValueListenableBuilder<int>(
          valueListenable: parent,
          builder: (_, value, child) => ScreenSaverScreen(now: clock.now),
        ),
      );
      for (var i = 0; i < 5; i++) {
        parent.value++;
        await tester.pump();
      }

      final cards = digits(tester).toList();
      await expectNoFrame(tester, const Duration(seconds: 59));
      expect(digits(tester), cards);
      expect(clock.reads, 1);
      await tester.pump(const Duration(seconds: 1));
      expect(clock.reads, 2);
      await tester.pumpAndSettle();
      expectClock(tester, '12:35');
    });

    testWidgets('changes the localized date and hour together at midnight', (
      tester,
    ) async {
      await initializeDateFormatting('cs');
      final clock = _WallClock(
        tester,
        DateTime(2026, 12, 31, 23, 59, 59, 999, 500),
      );
      final date = DateFormat.MMMMEEEEd('cs');
      await pump(
        tester,
        ScreenSaverScreen(now: clock.now),
        locale: const Locale('cs'),
      );
      expectClock(tester, '23:59');
      expect(find.text(date.format(clock.start)), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 1));
      expect(find.bySemanticsLabel(RegExp('00:00')), findsOneWidget);
      expect(find.text(date.format(DateTime(2027))), findsOneWidget);
      expect(tester.binding.transientCallbackCount, 4);
      await tester.pumpAndSettle();
      expectClock(tester, '00:00');
    });

    testWidgets('skips missed minutes, then realigns to the new wall clock', (
      tester,
    ) async {
      final clock = _WallClock(tester, DateTime(2026, 1, 1, 12, 34, 59));
      await pump(tester, ScreenSaverScreen(now: clock.now));
      clock.adjustment = const Duration(minutes: 8, seconds: 27);
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
      expectClock(tester, '12:43');
      // The first timer fired at +1s, with 33s left in the new minute.
      await tester.pump(const Duration(milliseconds: 33999) - clock.elapsed);
      expect(clock.reads, 2);
      await tester.pump(const Duration(milliseconds: 1));
      expect(clock.reads, 3);
      await tester.pumpAndSettle();
      expectClock(tester, '12:44');
    });

    testWidgets('handles a repeated hour and a callback in the same minute', (
      tester,
    ) async {
      final clock = _WallClock(tester, DateTime.utc(2026, 10, 25, 2, 59, 59));
      await pump(tester, ScreenSaverScreen(now: clock.now));
      clock.adjustment = const Duration(hours: -1);
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
      expectClock(tester, '02:00');
      final cards = digits(tester).toList();
      clock.adjustment -= const Duration(seconds: 2);
      await expectNoFrame(tester, const Duration(seconds: 61) - clock.elapsed);
      expect(clock.reads, 3);
      expect(tester.binding.transientCallbackCount, 0);
      expect(digits(tester), cards);
      await tester.pump(const Duration(seconds: 2));
      await tester.pumpAndSettle();
      expectClock(tester, '02:01');
    });

    testWidgets('keeps time while unfocused and sleeps only when hidden', (
      tester,
    ) async {
      final clock = _WallClock(tester, DateTime(2026, 1, 1, 12, 34, 59));
      final lifecycle = tester.binding.handleAppLifecycleStateChanged;
      addTearDown(() => lifecycle(AppLifecycleState.resumed));
      await pump(tester, ScreenSaverScreen(now: clock.now));
      lifecycle(AppLifecycleState.inactive);
      await tester.pump();
      expectClock(tester, '12:34');
      await tester.pump(const Duration(seconds: 1));
      await tester.pumpAndSettle();
      expectClock(tester, '12:35');
      expect(clock.reads, 2);

      lifecycle(AppLifecycleState.hidden);
      await tester.pump(const Duration(minutes: 2));
      expect(clock.reads, 2);
      lifecycle(AppLifecycleState.inactive);
      await tester.pump();
      expectClock(tester, '12:37');
      lifecycle(AppLifecycleState.resumed);
      await tester.pump();
      expect(clock.reads, 3);
    });

    testWidgets(
      'a banner leaves the clock running until it covers the screen',
      (tester) async {
        final clock = _WallClock(tester, DateTime(2026, 1, 1, 12, 34, 59));
        final overlays = OverlayManager();
        addTearDown(overlays.dispose);
        overlays.register(
          AppOverlayEntry(
            id: 'saver',
            priority: 50,
            isActive: true,
            displayType: OverlayDisplayType.fullScreen,
            customBuilder: (_) => ScreenSaverScreen(now: clock.now),
          ),
        );
        overlays.register(
          AppOverlayEntry(
            id: 'connection',
            priority: 200,
            isActive: true,
            displayType: OverlayDisplayType.banner,
            customBuilder: (_) => const SizedBox(height: 32),
          ),
        );
        await pump(
          tester,
          ChangeNotifierProvider.value(
            value: overlays,
            child: const OverlayRenderer(),
          ),
        );
        await tester.pump(const Duration(seconds: 1));
        await tester.pumpAndSettle();
        expectClock(tester, '12:35');
        expect(clock.reads, 2);
        overlays.show('connection', displayType: OverlayDisplayType.fullScreen);
        await tester.pump();
        await expectNoFrame(tester, const Duration(seconds: 61));
        expect(clock.reads, 2);
        overlays.hide('connection');
        await tester.pump();
        expectClock(tester, '12:36');
        expect(clock.reads, 3);
        expect(tester.binding.transientCallbackCount, 0);
      },
    );

    testWidgets('stops when covered and resumes once even across app sleep', (
      tester,
    ) async {
      final clock = _WallClock(tester, DateTime(2026, 1, 1, 8, 59, 59));
      final visible = ValueNotifier(false);
      addTearDown(visible.dispose);
      await pump(
        tester,
        ValueListenableBuilder<bool>(
          valueListenable: visible,
          child: ScreenSaverScreen(now: clock.now),
          builder: (_, enabled, child) =>
              TickerMode(enabled: enabled, child: child!),
        ),
      );

      expect(clock.reads, 0);
      for (final hour in ['08', '09', '10']) {
        visible.value = true;
        await tester.pump();
        expectClock(tester, '$hour:59');
        final reads = clock.reads;
        expect(tester.binding.transientCallbackCount, 0);
        visible.value = false;
        await tester.pump();
        await expectNoFrame(tester, const Duration(minutes: 1));
        expect(clock.reads, reads);
        tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
        await tester.pump(const Duration(minutes: 59));
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await tester.pump();
        expect(clock.reads, reads);
        expect(tester.binding.hasScheduledFrame, isFalse);
      }

      visible.value = true;
      await tester.pump();
      expectClock(tester, '11:59');
      await tester.pump(const Duration(seconds: 1));
      expect(clock.reads, 5);
      await tester.pumpAndSettle();
      expectClock(tester, '12:00');
    });

    testWidgets('pauses mid-flip, wakes at current local time and disposes', (
      tester,
    ) async {
      final clock = _WallClock(tester, DateTime(2026, 1, 1, 23, 58, 59));
      await pump(tester, ScreenSaverScreen(now: clock.now));
      await tester.pump(const Duration(seconds: 1));
      expect(tester.binding.transientCallbackCount, 1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      clock.adjustment = const Duration(hours: -5);
      await tester.pump(const Duration(hours: 6, seconds: 59));
      expect(clock.reads, 2);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      expect(clock.reads, 3);
      expectClock(tester, '00:59');
      expect(
        find.text(DateFormat.MMMMEEEEd('en').format(DateTime(2026, 1, 2))),
        findsOneWidget,
      );
      expect(tester.binding.transientCallbackCount, 0);
      await tester.pump(const Duration(seconds: 1));
      expect(clock.reads, 4);
      expect(find.bySemanticsLabel(RegExp('01:00')), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(minutes: 5));
      expect(clock.reads, 4);
      expect(tester.binding.transientCallbackCount, 0);
      expect(tester.takeException(), isNull);
    });

    for (final canvas in const [
      Size(208, 400),
      Size(240, 240),
      Size(240, 400),
      Size(400, 240),
      Size(640, 400),
      Size(960, 540),
      Size(540, 960),
    ]) {
      testWidgets('fits at ${canvas.width.toInt()}×${canvas.height.toInt()}', (
        tester,
      ) async {
        await pump(tester, const ScreenSaverScreen(), canvas: canvas);

        expect(tester.takeException(), isNull);

        final clock = tester.getRect(find.byType(FlipClock));
        expect(clock.left, greaterThanOrEqualTo(0));
        expect(clock.right, lessThanOrEqualTo(canvas.width));
      });
    }
  });

  testWidgets('updates the date language without animating the same time', (
    tester,
  ) async {
    await initializeDateFormatting('cs');
    final clock = _WallClock(tester, DateTime(2026, 12, 26, 13, 30));
    final saver = ScreenSaverScreen(now: clock.now);
    await pump(tester, saver);
    final cards = digits(tester).toList();
    expect(
      find.text(DateFormat.MMMMEEEEd('en').format(clock.start)),
      findsOneWidget,
    );
    await pump(tester, saver, locale: const Locale('cs'));

    // Czech: "sobota 26. prosince", the day with its dot.
    final date = DateFormat.MMMMEEEEd('cs').format(clock.start);
    expect(date, contains('. '));
    expect(find.text(date), findsOneWidget);
    expectClock(tester, '13:30');
    expect(digits(tester), cards);
  });

  test('the existing time stream still delivers seconds', () {
    fakeAsync((async) {
      var ticks = 0;
      final subscription = DatetimeUtils.getTimeStream().listen((_) => ticks++);
      async.elapse(const Duration(seconds: 3));
      expect(ticks, 3);
      subscription.cancel();
      expect(async.periodicTimerCount, 0);
    });
  });

  testWidgets('flipped cards take a new width, keeping their digits', (
    tester,
  ) async {
    final clock = ValueNotifier((DateTime(2026, 1, 1, 9, 59, 59), 180.0));
    addTearDown(clock.dispose);

    await pump(
      tester,
      Center(
        child: ValueListenableBuilder<(DateTime, double)>(
          valueListenable: clock,
          builder: (context, value, _) => FlipClock(
            time: value.$1,
            digitWidth: value.$2,
            digitColor: AppColors.black,
          ),
        ),
      ),
      canvas: const Size(960, 540),
    );

    // 09:59 flips to 10:00: every panel keeps the cards it flipped to.
    clock.value = (DateTime(2026, 1, 1, 10), 180);
    await tester.pumpAndSettle();
    expect(digits(tester).map((text) => text.data).toSet(), {'1', '0'});

    // Rotated: the cards are built at the new width.
    clock.value = (clock.value.$1, 99);
    await tester.pump();

    final boxes = tester
        .widgetList<Container>(
          find.descendant(
            of: find.byType(FlipPanel),
            matching: find.byType(Container),
          ),
        )
        .where((box) => box.constraints?.maxWidth.isFinite ?? false);
    expect(boxes, isNotEmpty);
    expect(boxes.map((box) => box.constraints!.maxWidth).toSet(), {99});
    expect(digits(tester).map((text) => text.data).toSet(), {'1', '0'});
  });

  testWidgets('the lock screen is plain black', (tester) async {
    await pump(tester, const LockScreen());

    final box = tester.widget<Container>(
      find
          .descendant(
            of: find.byType(LockScreen),
            matching: find.byType(Container),
          )
          .first,
    );
    expect(box.color, AppColors.black);
    expect(
      find.descendant(of: find.byType(LockScreen), matching: find.byType(Text)),
      findsNothing,
    );
  });
}
