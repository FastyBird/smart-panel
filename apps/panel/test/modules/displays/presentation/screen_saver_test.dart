import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:fastybird_smart_panel/core/widgets/flip_clock.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/lock.dart';
import 'package:fastybird_smart_panel/modules/displays/presentation/screen_saver.dart';
import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:flutter_test/flutter_test.dart';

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

  group('Screen saver', () {
    for (final dark in [false, true]) {
      testWidgets(
        'shows the digits in Barlow in the accent on black '
        '(${dark ? 'dark' : 'light'} theme)',
        (tester) async {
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
        },
      );
    }

    testWidgets('moves the clock a few px every minute', (tester) async {
      await pump(tester, const ScreenSaverScreen());

      Offset clockAt() => tester.getTopLeft(find.byType(FlipClock));

      final before = clockAt();
      await tester.pump(const Duration(minutes: 1));
      final after = clockAt();

      expect(after, isNot(before));
      expect((after - before).dx.abs(), lessThanOrEqualTo(14));
      expect((after - before).dy.abs(), lessThanOrEqualTo(10));
      expect(find.byType(BurnInDrift), findsOneWidget);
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

  testWidgets('writes the date the way its language does', (tester) async {
    await initializeDateFormatting('cs');
    await pump(tester, const ScreenSaverScreen(), locale: const Locale('cs'));

    // Czech: "sobota 26. prosince", the day with its dot.
    final date = DateFormat.MMMMEEEEd('cs').format(DateTime.now());
    expect(date, contains('. '));
    expect(find.text(date), findsOneWidget);
  });

  testWidgets('flipped cards take a new width, keeping their digits', (
    tester,
  ) async {
    final width = ValueNotifier<double>(180);
    addTearDown(width.dispose);

    await pump(
      tester,
      Center(
        child: ValueListenableBuilder<double>(
          valueListenable: width,
          builder: (context, value, _) => FlipClock(
            startTime: DateTime(2026, 1, 1, 9, 59, 59),
            digitWidth: value,
            digitColor: AppColors.black,
          ),
        ),
      ),
      canvas: const Size(960, 540),
    );

    // 09:59 flips to 10:00: every panel keeps the cards it flipped to.
    await tester.pump(const Duration(seconds: 1));
    for (var frame = 0; frame < 4; frame++) {
      await tester.pump(const Duration(milliseconds: 300));
    }
    expect(digits(tester).map((text) => text.data).toSet(), {'1', '0'});

    // Rotated: the cards are built at the new width.
    width.value = 99;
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
