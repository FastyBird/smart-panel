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
        locale: const Locale('en'),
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
