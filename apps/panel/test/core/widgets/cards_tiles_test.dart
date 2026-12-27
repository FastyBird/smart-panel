import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/offline_note.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/universal_tile.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

const _classes = [
  ScreenSizeClass.compact,
  ScreenSizeClass.regular,
  ScreenSizeClass.expanded,
];

const _brightnesses = [Brightness.light, Brightness.dark];

// Design values from docs/display-ui-design-spec.md §3, §4 and the canvas.
const _cardPadding = {
  ScreenSizeClass.compact: 6.0,
  ScreenSizeClass.regular: 8.0,
  ScreenSizeClass.expanded: 12.0,
};

ThemeData _theme(Brightness brightness) => brightness == Brightness.dark
    ? AppTheme.darkThemeFor(AppAccent.blue)
    : AppTheme.lightThemeFor(AppAccent.blue);

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Brightness brightness = Brightness.light,
  double textScale = 1,
}) async {
  tester.view.physicalSize = const Size(1280, 800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  await tester.pumpWidget(
    MaterialApp(
      theme: _theme(brightness),
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: AppLocalizations.supportedLocales,
      locale: const Locale('en'),
      home: Builder(
        builder: (context) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
          child: Scaffold(body: Align(alignment: Alignment.topLeft, child: child)),
        ),
      ),
    ),
  );
}

BoxDecoration _decoration(WidgetTester tester, Finder of) => tester
    .widget<Container>(find.descendant(of: of, matching: find.byType(Container)).first)
    .decoration! as BoxDecoration;

/// The decoration a [UniversalTile] draws its surface with.
BoxDecoration _tileDecoration(WidgetTester tester, Finder tile) => tester
    .widgetList<Container>(find.descendant(of: tile, matching: find.byType(Container)))
    .map((c) => c.decoration)
    .whereType<BoxDecoration>()
    .firstWhere((d) => d.border != null);

/// The hero numeral: the rich text whose plain text is [text].
TextStyle _richStyle(WidgetTester tester, String text) => (tester
        .widget<Text>(
          find.byWidgetPredicate(
            (w) => w is Text && w.textSpan?.toPlainText() == text,
          ),
        )
        .textSpan! as TextSpan)
    .style!;

Widget _hero(
  ScreenSizeClass sizeClass, {
  required double height,
  bool badge = true,
  bool offline = false,
  bool dimmed = false,
  Orientation orientation = Orientation.landscape,
  VoidCallback? onFeedbackTap,
  Widget? feedback,
  List<Widget> rows = const [],
  double rowsHeight = 0,
}) =>
    SizedBox(
      width: 600,
      height: height,
      child: HeroCard.slots(
        sizeClass: sizeClass,
        orientation: orientation,
        value: '50',
        unit: ' %',
        dimmed: dimmed,
        offline: offline,
        lastSeenText: '21:10',
        badge: badge
            ? HeroBadge(
                icon: MdiIcons.lightbulbOutline,
                label: 'Main',
                color: AppTone.lights,
                onTap: () {},
                sizeClass: sizeClass,
              )
            : null,
        feedback: feedback ?? HeroFeedback(text: 'Brightness · Main', onTap: onFeedbackTap, sizeClass: sizeClass),
        rows: rows,
        rowsHeight: rowsHeight,
        slider: const SizedBox.expand(key: ValueKey('slider')),
        buttons: const SizedBox.expand(key: ValueKey('buttons')),
      ),
    );

void main() {
  setUpAll(() async {
    await locator.reset();
    // DPR 2 at density 1.0: one design px is one logical px.
    locator.registerSingleton<ScreenService>(
      ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
    );
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDownAll(() async {
    await locator.reset();
  });

  group('BaseCard', () {
    for (final sizeClass in _classes) {
      for (final brightness in _brightnesses) {
        testWidgets('is the card surface at ${sizeClass.name} in ${brightness.name}', (tester) async {
          await _pump(
            tester,
            BaseCard(sizeClass: sizeClass, child: const SizedBox(width: 40, height: 20)),
            brightness: brightness,
          );

          final neutrals = AppNeutralPalette.of(brightness);
          final container = tester.widget<Container>(
            find.descendant(of: find.byType(BaseCard), matching: find.byType(Container)).first,
          );
          final decoration = container.decoration! as BoxDecoration;

          expect(decoration.color, neutrals.surfaceCard);
          expect((decoration.border! as Border).top.color, neutrals.borderLight);
          expect((decoration.border! as Border).top.width, 1);
          expect(decoration.borderRadius, BorderRadius.circular(8));
          expect(decoration.boxShadow, isNull);
          expect(container.padding, EdgeInsets.all(_cardPadding[sizeClass]!));
          // 40 × 20 content, the padding and the 1 px outline on each side.
          expect(
            tester.getSize(find.byType(BaseCard)),
            Size(40 + 2 * (_cardPadding[sizeClass]! + 1), 20 + 2 * (_cardPadding[sizeClass]! + 1)),
          );
        });
      }
    }

    testWidgets('keeps a caller padding', (tester) async {
      await _pump(
        tester,
        const BaseCard(padding: EdgeInsets.all(3), child: SizedBox(width: 10, height: 10)),
      );

      expect(
        tester.widget<Container>(
          find.descendant(of: find.byType(BaseCard), matching: find.byType(Container)).first,
        ).padding,
        const EdgeInsets.all(3),
      );
    });
  });

  group('HeroCard', () {
    testWidgets('control rows sit between the value and the slider and take their height from the numeral',
        (tester) async {
      const sizeClass = ScreenSizeClass.regular;
      final metrics = HeroCardMetrics.of(sizeClass);
      await _pump(tester, _hero(sizeClass, height: 320, orientation: Orientation.portrait));
      final alone = _richStyle(tester, '50 %').fontSize!;

      await _pump(
        tester,
        _hero(
          sizeClass,
          height: 320,
          orientation: Orientation.portrait,
          rows: const [
            SizedBox(key: ValueKey('row-1'), height: 20),
            SizedBox(key: ValueKey('row-2'), height: 20),
          ],
          rowsHeight: 40,
        ),
      );
      // The numeral gives up the rows and their two gaps.
      expect(_richStyle(tester, '50 %').fontSize, alone - 40 - 2 * metrics.gap);
      final value = tester.getRect(
        find.byWidgetPredicate((w) => w is Text && w.textSpan?.toPlainText() == '50 %'),
      );
      final first = tester.getRect(find.byKey(const ValueKey('row-1')));
      final second = tester.getRect(find.byKey(const ValueKey('row-2')));
      final slider = tester.getRect(find.byKey(const ValueKey('slider')));
      expect(first.top, greaterThanOrEqualTo(value.bottom));
      expect(second.top, greaterThan(first.top));
      expect(slider.top, greaterThanOrEqualTo(second.bottom));
      expect(tester.takeException(), isNull);
    });

    // A row only sets its minimum height: wrapped text or a larger text size
    // makes it taller than the caller declared.
    Widget grownRow(double height) => ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 40),
          child: SizedBox(key: const ValueKey('grown-row'), height: height),
        );

    testWidgets('a row grown past its declared height takes its room from the numeral', (tester) async {
      const sizeClass = ScreenSizeClass.regular;
      await _pump(
        tester,
        _hero(
          sizeClass,
          height: 400,
          orientation: Orientation.portrait,
          rows: const [SizedBox(height: 60)],
          rowsHeight: 60,
        ),
      );
      final declared = _richStyle(tester, '50 %').fontSize!;

      await _pump(
        tester,
        _hero(
          sizeClass,
          height: 400,
          orientation: Orientation.portrait,
          rows: [grownRow(60)],
          rowsHeight: 40,
        ),
      );
      // The first frame places the row; the next counts its real height.
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(_richStyle(tester, '50 %').fontSize, declared);
      expect(tester.getSize(find.byKey(const ValueKey('grown-row'))).height, 60);
    });

    testWidgets('a row grown by less than a design px at a 2x scale still gets its room', (tester) async {
      final screen = locator<ScreenService>();
      final scaleFactor = screen.scaleFactor;
      screen.scaleFactor = 2;
      addTearDown(() => screen.scaleFactor = scaleFactor);
      Widget hero(double row) => _hero(
            ScreenSizeClass.regular,
            height: 800,
            orientation: Orientation.portrait,
            rows: [grownRow(row)],
            rowsHeight: 20,
          );
      final grown = find.byKey(const ValueKey('grown-row'));
      double box() => tester.getSize(find.ancestor(of: grown, matching: find.byType(ClipRect)).first).height;

      await _pump(tester, hero(60));
      await tester.pump();
      expect(box(), 60);
      // 0.75 logical px more is 0.375 design px: past the cut all the same.
      await _pump(tester, hero(60.75));
      await tester.pump();
      expect(tester.takeException(), isNull);
      expect(box(), 60.75);
    });

    testWidgets('a row grown past the room left scrolls rather than overflows', (tester) async {
      await _pump(
        tester,
        _hero(
          ScreenSizeClass.regular,
          height: 320,
          orientation: Orientation.portrait,
          rows: [grownRow(200)],
          rowsHeight: 40,
        ),
      );
      await tester.pump();

      expect(tester.takeException(), isNull);
      expect(find.byType(SingleChildScrollView), findsOneWidget);
      final row = tester.getRect(find.byKey(const ValueKey('grown-row')));
      expect(row.height, 200);
      // Every control is still there, under the whole row.
      expect(tester.getRect(find.byKey(const ValueKey('slider'))).top, greaterThanOrEqualTo(row.bottom));
      expect(find.byKey(const ValueKey('buttons')), findsOneWidget);
    });

    // Height left = card − 2 × (padding + 1 px outline) − badge, slider and
    // buttons with their gaps; the numeral takes it less the feedback line,
    // clamped to 48 … 88 (Compact) or 160.
    const cases = {
      ScreenSizeClass.compact: (height: 320.0, numeral: 88.0),
      ScreenSizeClass.regular: (height: 320.0, numeral: 122.0),
      ScreenSizeClass.expanded: (height: 400.0, numeral: 160.0),
    };

    for (final sizeClass in _classes) {
      for (final brightness in _brightnesses) {
        testWidgets('sizes the numeral from the height left at ${sizeClass.name} in ${brightness.name}',
            (tester) async {
          final c = cases[sizeClass]!;
          final metrics = HeroCardMetrics.of(sizeClass);

          // Portrait: Compact landscape drops the badge.
          await _pump(
            tester,
            _hero(sizeClass, height: c.height, orientation: Orientation.portrait),
            brightness: brightness,
          );

          final neutrals = AppNeutralPalette.of(brightness);
          final style = _richStyle(tester, '50 %');
          expect(style.fontSize, c.numeral);
          expect(style.fontFamily, AppNumeralFont.family);
          expect(style.fontWeight, FontWeight.w300);
          expect(style.color, neutrals.textPrimary);

          expect(tester.getSize(find.byKey(const ValueKey('slider'))).height, metrics.sliderHeight);
          expect(tester.getSize(find.byKey(const ValueKey('buttons'))).height, metrics.buttonsHeight);
          expect(tester.getSize(find.byType(HeroBadge)).height, metrics.badgeHeight);

          final card = _decoration(tester, find.byType(BaseCard));
          expect(card.color, neutrals.surfaceCard);
          expect(
            tester.widget<Container>(
              find.descendant(of: find.byType(BaseCard), matching: find.byType(Container)).first,
            ).padding,
            EdgeInsets.all(metrics.padding),
          );
          expect(tester.takeException(), isNull);
        });
      }
    }

    test('never takes the numeral under 48 or over the class cap', () {
      expect(HeroCardMetrics.compact.numeralFor(20), 48);
      expect(HeroCardMetrics.compact.numeralFor(500), 88);
      expect(HeroCardMetrics.regular.numeralFor(500), 160);
      expect(HeroCardMetrics.expanded.numeralFor(500), 160);
      expect(HeroCardMetrics.regular.numeralFor(100), 80);
      expect(HeroCardMetrics.regular.numeralFor(100, hasFeedback: false), 100);
    });

    testWidgets('moves the value beside the badge when under 50 px are left', (tester) async {
      await _pump(tester, _hero(ScreenSizeClass.regular, height: 200));

      final style = _richStyle(tester, '50 %');
      expect(style.fontSize, HeroCardMetrics.inlineValueSize);
      expect(style.fontWeight, AppNumeralFont.value);
      expect(
        find.descendant(of: find.byType(Row), matching: find.byWidgetPredicate(
          (w) => w is Text && w.textSpan?.toPlainText() == '50 %',
        )),
        findsOneWidget,
      );
      expect(find.text('Brightness · Main'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    for (final (sizeClass, orientation) in [
      (ScreenSizeClass.compact, Orientation.landscape),
      (ScreenSizeClass.regular, Orientation.landscape),
      (ScreenSizeClass.compact, Orientation.portrait),
    ]) {
      testWidgets('keeps a tappable feedback line reachable at every height at ${sizeClass.name} ${orientation.name}',
          (tester) async {
        // The light property chooser lives on this line: the inline, small
        // and scrolling layouts must not drop it like a plain caption.
        for (var height = 120.0; height <= 300; height += 6) {
          var taps = 0;
          await _pump(
            tester,
            _hero(sizeClass, height: height, orientation: orientation, onFeedbackTap: () => taps++),
          );
          expect(tester.takeException(), isNull, reason: 'at $height');
          final line = find.text('Brightness · Main');
          expect(line, findsOneWidget, reason: 'at $height');
          await tester.ensureVisible(line);
          await tester.pumpAndSettle();
          await tester.tap(line);
          expect(taps, 1, reason: 'at $height');
        }
      });
    }

    for (final (sizeClass, orientation) in [
      (ScreenSizeClass.compact, Orientation.landscape),
      (ScreenSizeClass.regular, Orientation.landscape),
      (ScreenSizeClass.compact, Orientation.portrait),
    ]) {
      testWidgets('keeps an unconfirmed outcome and its details at every height at ${sizeClass.name} ${orientation.name}',
          (tester) async {
        // A setpoint that never confirmed: the warning and its details must
        // survive the inline, small and scrolling layouts.
        for (var height = 120.0; height <= 300; height += 6) {
          var details = 0;
          await _pump(
            tester,
            _hero(
              sizeClass,
              height: height,
              orientation: orientation,
              feedback: OutcomeIndicator(
                outcome: AppOutcome.notConfirmed,
                onDetails: () => details++,
                sizeClass: sizeClass,
              ),
            ),
          );
          expect(tester.takeException(), isNull, reason: 'at $height');
          final outcome = find.byType(OutcomeIndicator);
          expect(outcome, findsOneWidget, reason: 'at $height');
          await tester.ensureVisible(outcome);
          await tester.pumpAndSettle();
          await tester.tap(outcome);
          expect(details, 1, reason: 'at $height');
        }
      });
    }

    for (final (sizeClass, orientation) in [
      (ScreenSizeClass.compact, Orientation.landscape),
      (ScreenSizeClass.regular, Orientation.landscape),
    ]) {
      testWidgets('budgets an outcome pill grown by 3× text at every height at ${sizeClass.name} ${orientation.name}',
          (tester) async {
        // 3× text makes the pill taller than the 36 px touch target: the
        // hero must budget its real height, scrolling rather than
        // overflowing.
        for (final outcome in [AppOutcome.notConfirmed, AppOutcome.failed]) {
          for (var height = 120.0; height <= 300; height += 6) {
            await _pump(
              tester,
              _hero(
                sizeClass,
                height: height,
                orientation: orientation,
                feedback: OutcomeIndicator(
                  outcome: outcome,
                  onDetails: outcome == AppOutcome.notConfirmed ? () {} : null,
                  sizeClass: sizeClass,
                ),
              ),
              textScale: 3,
            );
            expect(tester.takeException(), isNull, reason: '${outcome.name} at $height');
            expect(find.byType(OutcomeIndicator), findsOneWidget, reason: '${outcome.name} at $height');
          }
        }
      });
    }

    testWidgets('keeps a failed warning without details on a short hero', (tester) async {
      await _pump(
        tester,
        _hero(
          ScreenSizeClass.compact,
          height: 150,
          feedback: const OutcomeIndicator(outcome: AppOutcome.failed, sizeClass: ScreenSizeClass.compact),
        ),
      );
      expect(tester.takeException(), isNull);
      expect(find.byType(OutcomeIndicator), findsOneWidget);
    });

    testWidgets('a badge squeezed by an inline value drops its chevron rather than overflow', (tester) async {
      Widget badge(double width) => SizedBox(
            width: width,
            child: Row(
              children: [
                Flexible(
                  child: HeroBadge(
                    key: const ValueKey('badge'),
                    icon: MdiIcons.thermometer,
                    label: 'Thermostat',
                    color: AppTone.climate,
                    onTap: () {},
                    sizeClass: ScreenSizeClass.compact,
                  ),
                ),
              ],
            ),
          );
      Finder chevron() => find.descendant(
            of: find.byKey(const ValueKey('badge')),
            matching: find.byIcon(MdiIcons.chevronDown),
          );

      await _pump(tester, badge(51));
      expect(tester.takeException(), isNull);
      expect(chevron(), findsNothing);

      await _pump(tester, badge(200));
      expect(chevron(), findsOneWidget);
    });

    testWidgets('a tappable feedback line keeps its visible status for screen readers', (tester) async {
      final semantics = tester.ensureSemantics();
      Future<SemanticsNode> line(String? label) async {
        await _pump(
          tester,
          HeroFeedback(
            key: const ValueKey('line'),
            text: 'Main · 1 offline',
            semanticLabel: label,
            warning: true,
            onTap: () {},
            sizeClass: ScreenSizeClass.regular,
          ),
        );
        return tester.getSemantics(find.byKey(const ValueKey('line')));
      }

      // An action-only label keeps the line as its value.
      var node = await line('Show Main lights');
      expect(node.label, 'Show Main lights');
      expect(node.value, 'Main · 1 offline');

      // A label that already reads the line does not repeat it.
      node = await line('Main · 1 offline. Choose what to set');
      expect(node.label, 'Main · 1 offline. Choose what to set');
      expect(node.value, isEmpty);

      node = await line(null);
      expect(node.label, 'Main · 1 offline');
      expect(node.value, isEmpty);
      semantics.dispose();
    });

    testWidgets('drops the role badge in Compact landscape only', (tester) async {
      await _pump(tester, _hero(ScreenSizeClass.compact, height: 320));
      expect(find.byType(HeroBadge), findsNothing);

      await _pump(
        tester,
        _hero(ScreenSizeClass.compact, height: 320, orientation: Orientation.portrait),
      );
      expect(find.byType(HeroBadge), findsOneWidget);

      await _pump(tester, _hero(ScreenSizeClass.regular, height: 320));
      expect(find.byType(HeroBadge), findsOneWidget);
    });

    testWidgets('drops the badge first when even the controls do not fit', (tester) async {
      // Expanded: 209 − 2 × 17 = 175 inside; badge, slider and buttons need
      // 180, without the badge 120, leaving 55 for the numeral.
      await _pump(
        tester,
        _hero(ScreenSizeClass.expanded, height: 209, orientation: Orientation.portrait),
      );

      expect(tester.takeException(), isNull);
      expect(find.byType(HeroBadge), findsNothing);
      expect(_richStyle(tester, '50 %').fontSize, HeroCardMetrics.numeralMin);
      expect(find.byType(SingleChildScrollView), findsNothing);
    });

    testWidgets('scrolls rather than overflows when the numeral cannot fit', (tester) async {
      await _pump(
        tester,
        _hero(ScreenSizeClass.expanded, height: 170, orientation: Orientation.portrait),
      );

      expect(tester.takeException(), isNull);
      expect(find.byType(HeroBadge), findsNothing);
      expect(find.byType(SingleChildScrollView), findsOneWidget);
      expect(_richStyle(tester, '50 %').fontSize, HeroCardMetrics.numeralMin);
      // Every control is still there.
      expect(find.byKey(const ValueKey('slider')), findsOneWidget);
      expect(find.byKey(const ValueKey('buttons')), findsOneWidget);
    });

    group('the caption', () {
      const numeral = ValueKey('hero');
      // Compact: 8 + 8 of padding, the border, 36 of buttons and a gap of 4
      // leave the value [height] less about 58.
      Future<void> pump(WidgetTester tester, double height, {String? caption = 'Temperature', double textScale = 1}) =>
          _pump(
            tester,
            MediaQuery(
              data: MediaQueryData(textScaler: TextScaler.linear(textScale)),
              child: SizedBox(
                width: 300,
                height: height,
                child: HeroCard.slots(
                  key: numeral,
                  sizeClass: ScreenSizeClass.compact,
                  orientation: Orientation.landscape,
                  value: '21.4',
                  caption: caption,
                  buttons: const SizedBox.expand(key: ValueKey('buttons')),
                ),
              ),
            ),
          );
      double sizeOf(WidgetTester tester) =>
          (tester
                      .widget<Text>(find.byWidgetPredicate((w) => w is Text && w.textSpan?.toPlainText() == '21.4'))
                      .textSpan! as TextSpan)
              .style!
              .fontSize!;

      testWidgets('names the value while there is room', (tester) async {
        await pump(tester, 160);
        expect(find.text('Temperature'), findsOneWidget);
      });

      testWidgets('never takes a numeral down to the small value', (tester) async {
        var captioned = 0;
        for (var height = 90.0; height <= 160; height += 2) {
          await pump(tester, height, caption: null);
          final alone = sizeOf(tester);
          await pump(tester, height);
          if (alone >= AppSpacings.scale(48)) {
            expect(sizeOf(tester), greaterThanOrEqualTo(AppSpacings.scale(48)), reason: 'at $height');
          }
          if (find.text('Temperature').evaluate().isNotEmpty) captioned++;
          expect(tester.takeException(), isNull, reason: 'at $height');
        }
        expect(captioned, greaterThan(0));
      });

      testWidgets('is counted at its enlarged size', (tester) async {
        // Room for it as it is, but not at three times the size.
        await pump(tester, 130);
        expect(find.text('Temperature'), findsOneWidget);
        await pump(tester, 130, textScale: 3);
        expect(find.text('Temperature'), findsNothing);
        expect(tester.takeException(), isNull);
      });
    });

    testWidgets('sets a word in the text font, smaller than a numeral', (tester) async {
      Future<TextStyle> styleOf({required bool isWord}) async {
        await _pump(
          tester,
          SizedBox(
            width: 600,
            height: 400,
            child: HeroCard.slots(
              sizeClass: ScreenSizeClass.regular,
              orientation: Orientation.landscape,
              value: 'Open',
              isWord: isWord,
            ),
          ),
        );
        final text = tester.widget<Text>(find.byWidgetPredicate((w) => w is Text && w.textSpan?.toPlainText() == 'Open'));

        return (text.textSpan! as TextSpan).style!;
      }

      final numeral = await styleOf(isWord: false);
      final word = await styleOf(isWord: true);
      expect(word.fontFamily, isNot(numeral.fontFamily));
      expect(word.fontSize, AppSpacings.scale(60));
      expect(numeral.fontSize, greaterThan(word.fontSize!));
    });

    for (final sizeClass in _classes) {
      testWidgets('takes its content height inside a scroll view at ${sizeClass.name}', (tester) async {
        // Landscape, so the hero gets the scroll view's unbounded height.
        await _pump(
          tester,
          SizedBox(
            width: 600,
            height: 700,
            child: SingleChildScrollView(
              child: HeroCard.slots(
                sizeClass: sizeClass,
                orientation: Orientation.landscape,
                value: '50',
                unit: ' %',
                badge: HeroBadge(
                  icon: MdiIcons.lightbulbOutline,
                  label: 'Main',
                  color: AppTone.lights,
                  sizeClass: sizeClass,
                ),
                feedback: HeroFeedback(text: 'Brightness · Main', sizeClass: sizeClass),
                slider: const SizedBox.expand(key: ValueKey('slider')),
                buttons: const SizedBox.expand(key: ValueKey('buttons')),
              ),
            ),
          ),
        );

        expect(tester.takeException(), isNull);
        expect(_richStyle(tester, '50 %').fontSize, HeroCardMetrics.of(sizeClass).numeralMax);
        expect(find.byKey(const ValueKey('slider')), findsOneWidget);
        expect(find.byKey(const ValueKey('buttons')), findsOneWidget);
        expect(tester.getSize(find.byType(HeroCard)).height, lessThan(700));
      });
    }

    testWidgets('dims the numeral while pending', (tester) async {
      await _pump(tester, _hero(ScreenSizeClass.regular, height: 320, dimmed: true));

      expect(_richStyle(tester, '50 %').color, AppNeutralPalette.light.textSecondary);
    });

    testWidgets('offline: shows the note, dims the numeral and pauses the controls', (tester) async {
      await _pump(tester, _hero(ScreenSizeClass.regular, height: 360, offline: true));

      expect(find.byType(OfflineNote), findsOneWidget);
      expect(_richStyle(tester, '50 %').color, AppNeutralPalette.light.textSecondary);
      for (final key in ['slider', 'buttons']) {
        expect(
          find.ancestor(of: find.byKey(ValueKey(key)), matching: find.byType(IgnorePointer)),
          findsWidgets,
        );
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('the badge is the domain tint with the domain icon colour', (tester) async {
      var taps = 0;

      await _pump(
        tester,
        SizedBox(
          height: 36,
          child: HeroBadge(
            icon: MdiIcons.lightbulbOutline,
            label: 'Main',
            color: AppTone.lights,
            onTap: () => taps++,
            sizeClass: ScreenSizeClass.regular,
          ),
        ),
        brightness: Brightness.dark,
      );

      final lights = AppTonePalette.of(ThemeData(brightness: Brightness.dark), AppTone.lights);
      final material = tester.widget<Material>(
        find.descendant(of: find.byType(HeroBadge), matching: find.byType(Material)),
      );
      expect(material.color, lights.soft);
      expect(tester.widget<Icon>(find.byIcon(MdiIcons.lightbulbOutline)).color, lights.text);
      expect(tester.widget<Text>(find.text('Main')).style!.color, AppNeutralPalette.dark.textPrimary);

      await tester.tap(find.byType(HeroBadge));
      expect(taps, 1);
    });

    testWidgets('keeps wrapping caller content', (tester) async {
      await _pump(
        tester,
        const SizedBox(
          width: 300,
          height: 200,
          child: HeroCard(
            orientation: Orientation.landscape,
            sizeClass: ScreenSizeClass.expanded,
            child: Text('Custom'),
          ),
        ),
      );

      expect(find.text('Custom'), findsOneWidget);
      expect(
        tester.widget<Container>(
          find.descendant(of: find.byType(BaseCard), matching: find.byType(Container)).first,
        ).padding,
        const EdgeInsets.all(16),
      );
    });
  });

  group('UniversalTile', () {
    for (final brightness in _brightnesses) {
      test('colours each state in ${brightness.name}', () {
        final theme = _theme(brightness);
        final neutrals = AppNeutralPalette.of(brightness);
        final lights = AppTonePalette.of(ThemeData(brightness: brightness), AppTone.lights);
        final sensors = AppTonePalette.of(ThemeData(brightness: brightness), AppTone.sensors);
        final accent = AppAccentPalette.of(AppAccent.blue, brightness);
        final warning = AppStatusPalette.of(brightness, AppStatus.warning);

        final idle = UniversalTile.tileColors(theme, activeColor: AppTone.lights);
        expect(idle.background, neutrals.surfaceCard);
        expect(idle.border, neutrals.borderLight);
        expect(idle.icon, neutrals.textSecondary);
        expect(idle.text, neutrals.textPrimary);
        expect(idle.status, neutrals.textSecondary);

        final active = UniversalTile.tileColors(theme, activeColor: AppTone.lights, isActive: true);
        expect(active.background, lights.soft);
        expect(active.border, lights.soft);
        expect(active.icon, lights.text);
        expect(active.text, neutrals.textPrimary);

        final selected = UniversalTile.tileColors(
          theme,
          activeColor: AppTone.lights,
          isActive: true,
          isSelected: true,
        );
        expect(selected.background, lights.soft);
        expect(selected.border, lights.text);
        expect(selected.text, neutrals.textPrimary);

        final sensor = UniversalTile.tileColors(theme, iconAccentColor: AppTone.sensors);
        expect(sensor.background, neutrals.surfaceCard);
        expect(sensor.icon, sensors.text);
        expect(sensor.iconBackground, sensors.soft);

        final offline = UniversalTile.tileColors(
          theme,
          activeColor: AppTone.lights,
          isActive: true,
          isOffline: true,
        );
        expect(offline.background, neutrals.surfaceCard);
        expect(offline.border, neutrals.borderLight);
        expect(offline.icon, neutrals.textDisabled);
        expect(offline.text, neutrals.textPrimary);
        expect(offline.status, warning.text);
        expect(offline.badge, warning.text);

        // No domain: the panel accent.
        final accentActive = UniversalTile.tileColors(theme, isActive: true);
        expect(accentActive.background, accent.soft);
        expect(accentActive.icon, accent.text);
      });
    }

    for (final sizeClass in _classes) {
      for (final brightness in _brightnesses) {
        testWidgets('lays out horizontally at ${sizeClass.name} in ${brightness.name}', (tester) async {
          await _pump(
            tester,
            SizedBox(
              width: 200,
              height: 50,
              child: UniversalTile(
                layout: TileLayout.horizontal,
                sizeClass: sizeClass,
                icon: MdiIcons.lightbulbOutline,
                name: 'Main',
                status: '50 %',
                isActive: true,
                activeColor: AppTone.lights,
              ),
            ),
            brightness: brightness,
          );

          final lights = AppTonePalette.of(ThemeData(brightness: brightness), AppTone.lights);
          final surface = _tileDecoration(tester, find.byType(UniversalTile));
          expect(surface.color, lights.soft);
          expect(surface.borderRadius, BorderRadius.circular(8));
          expect(surface.boxShadow, isNull);

          // The icon tile is the 36 px on/off zone, radius 6.
          final iconTile = find.ancestor(
            of: find.byIcon(MdiIcons.lightbulbOutline),
            matching: find.byType(Container),
          ).first;
          expect(tester.getSize(iconTile), const Size.square(36));
          expect(
            (tester.widget<Container>(iconTile).decoration! as BoxDecoration).borderRadius,
            BorderRadius.circular(6),
          );

          final name = tester.widget<Text>(find.text('Main')).style!;
          expect(name.fontSize, sizeClass == ScreenSizeClass.expanded ? 14 : 12);
          expect(name.fontWeight, FontWeight.w500);
          expect(name.color, AppNeutralPalette.of(brightness).textPrimary);
          expect(
            tester.widget<Text>(find.text('50 %')).style!.fontSize,
            sizeClass == ScreenSizeClass.expanded ? 12 : 10,
          );
          expect(tester.takeException(), isNull);
        });
      }
    }

    testWidgets('vertical: icon over name and state', (tester) async {
      await _pump(
        tester,
        SizedBox.square(
          dimension: 96,
          child: UniversalTile(
            sizeClass: ScreenSizeClass.regular,
            icon: MdiIcons.lightbulbOutline,
            name: 'Main',
            status: '50 %',
          ),
        ),
      );

      final icon = tester.getCenter(find.byIcon(MdiIcons.lightbulbOutline));
      final name = tester.getCenter(find.text('Main'));
      final status = tester.getCenter(find.text('50 %'));
      expect(icon.dy, lessThan(name.dy));
      expect(name.dy, lessThan(status.dy));
      expect(tester.takeException(), isNull);
    });

    testWidgets('offline: warning badge in the corner, state in the warning colour', (tester) async {
      await _pump(
        tester,
        SizedBox(
          width: 200,
          height: 50,
          child: UniversalTile(
            layout: TileLayout.horizontal,
            sizeClass: ScreenSizeClass.regular,
            icon: MdiIcons.lightbulbOutline,
            name: 'Desk lamp',
            status: 'Offline · last seen 21:10',
            isOffline: true,
          ),
        ),
      );

      final warning = AppStatusPalette.of(Brightness.light, AppStatus.warning);
      final badge = find.byIcon(MdiIcons.alert);
      expect(badge, findsOneWidget);
      expect(tester.widget<Icon>(badge).color, warning.text);
      expect(tester.widget<Icon>(badge).size, UniversalTile.badgeSize);
      // Top-right corner, 4 px inside the 1 px outline.
      final tile = tester.getRect(find.byType(UniversalTile));
      final at = tester.getRect(badge);
      expect(at.top - tile.top, 5);
      expect(tile.right - at.right, 5);
      expect(
        tester.widget<Text>(find.text('Offline · last seen 21:10')).style!.color,
        warning.text,
      );
    });

    testWidgets('the icon and the body are separate tap zones', (tester) async {
      var icon = 0;
      var body = 0;

      await _pump(
        tester,
        SizedBox(
          width: 200,
          height: 50,
          child: UniversalTile(
            layout: TileLayout.horizontal,
            sizeClass: ScreenSizeClass.regular,
            icon: MdiIcons.lightbulbOutline,
            name: 'Main',
            onIconTap: () => icon++,
            onTileTap: () => body++,
          ),
        ),
      );

      await tester.tap(find.byIcon(MdiIcons.lightbulbOutline));
      await tester.tap(find.text('Main'));
      expect(icon, 1);
      expect(body, 1);
    });
  });

  group('ButtonTileWidget', () {
    Widget tile({
      double width = 88,
      double height = 88,
      int cols = 1,
      int rows = 1,
      bool on = false,
      bool selected = false,
      bool offline = false,
      bool disabled = false,
      List<Widget> values = const [],
      String? status = 'On',
      VoidCallback? onTap,
      VoidCallback? onIconTap,
      bool toggles = true,
    }) =>
        SizedBox(
          width: width,
          height: height,
          child: ButtonTileWidget(
            onTap: onTap ?? () {},
            onIconTap: toggles ? onIconTap ?? () {} : null,
            title: 'Floor lamp',
            status: status,
            values: values,
            icon: MdiIcons.lightbulbOutline,
            isOn: on,
            isSelected: selected,
            isOffline: offline,
            isDisabled: disabled,
            activeColor: AppTone.lights,
            longPressHint: 'open the details',
            colSpan: cols,
            rowSpan: rows,
          ),
        );

    Material surfaceOf(WidgetTester tester) => tester.widget<Material>(
          find.descendant(of: find.byType(TileSurface), matching: find.byType(Material)).first,
        );
    Color borderOf(WidgetTester tester) => (surfaceOf(tester).shape! as RoundedRectangleBorder).side.color;
    Icon iconOf(WidgetTester tester) => tester.widget<Icon>(find.byIcon(MdiIcons.lightbulbOutline));

    for (final brightness in _brightnesses) {
      testWidgets('draws off, on, active, offline and disabled in ${brightness.name}', (tester) async {
        final neutrals = AppNeutralPalette.of(brightness);
        final lights = AppTonePalette.of(ThemeData(brightness: brightness), AppTone.lights);
        final warning = AppStatusPalette.of(brightness, AppStatus.warning);

        await _pump(tester, tile(width: 200, cols: 2), brightness: brightness);
        expect(surfaceOf(tester).color, neutrals.surfaceCard);
        expect(borderOf(tester), neutrals.borderLight);
        expect(surfaceOf(tester).elevation, 0);
        expect(iconOf(tester).color, neutrals.textSecondary);

        await _pump(tester, tile(width: 200, cols: 2, on: true), brightness: brightness);
        expect(surfaceOf(tester).color, lights.soft);
        expect(borderOf(tester), lights.soft);
        expect(iconOf(tester).color, lights.text);
        expect(tester.widget<Text>(find.text('Floor lamp')).style!.color, neutrals.textPrimary);

        await _pump(tester, tile(width: 200, cols: 2, on: true, selected: true), brightness: brightness);
        expect(surfaceOf(tester).color, lights.soft);
        expect(borderOf(tester), lights.text);

        await _pump(tester, tile(width: 200, cols: 2, on: true, offline: true), brightness: brightness);
        expect(surfaceOf(tester).color, neutrals.surfaceCard);
        expect(iconOf(tester).color, neutrals.textDisabled);
        expect(tester.widget<Icon>(find.byIcon(MdiIcons.alert)).color, warning.text);
        expect(DefaultTextStyle.of(tester.element(find.text('On'))).style.color, warning.text);

        await _pump(tester, tile(width: 200, cols: 2, disabled: true), brightness: brightness);
        expect(surfaceOf(tester).color, neutrals.fillLight);
        expect(iconOf(tester).color, neutrals.textDisabled);

        // Inside a card a tile rests on `fill.light`; its states stay.
        await _pump(tester, TilesInCard(child: tile(width: 200, cols: 2)), brightness: brightness);
        expect(surfaceOf(tester).color, neutrals.fillLight);
        await _pump(tester, TilesInCard(child: tile(width: 200, cols: 2, offline: true)), brightness: brightness);
        expect(surfaceOf(tester).color, neutrals.fillLight);
        await _pump(tester, TilesInCard(child: tile(width: 200, cols: 2, on: true)), brightness: brightness);
        expect(surfaceOf(tester).color, lights.soft);
      });
    }

    testWidgets('the state line keeps the theme font', (tester) async {
      await _pump(tester, tile(width: 200, cols: 2));

      final family = _theme(Brightness.light).textTheme.bodyMedium!.fontFamily;
      expect(family, isNotNull);
      final style = DefaultTextStyle.of(tester.element(find.text('On'))).style;
      expect(style.fontFamily, family);
      expect(style.fontSize, 10);
      expect(style.color, AppNeutralPalette.light.textSecondary);
    });

    testWidgets('lays out by its spans and its cell', (tester) async {
      expect(TileGeometry.paddingFor(24), 1);
      expect(TileGeometry.paddingFor(56), 4);
      expect(TileGeometry.paddingFor(88), 8);
      expect(TileGeometry.paddingFor(112), 12);

      Offset icon() => tester.getCenter(find.byIcon(MdiIcons.lightbulbOutline));
      Offset title() => tester.getCenter(find.text('Floor lamp'));

      // 1 × 1: the icon over the name, no state.
      await _pump(tester, tile(width: 56, height: 56));
      expect(iconOf(tester).size, closeTo(56 * 0.34, 0.01));
      expect(icon().dx, closeTo(28, 0.5));
      expect(title().dy, greaterThan(icon().dy));
      expect(find.text('On'), findsNothing);

      // Too low for the name.
      await _pump(tester, tile(width: 56, height: 40));
      expect(find.text('Floor lamp'), findsNothing);

      // A grid of very many rows: what is left of a row still fits.
      await _pump(tester, tile(width: 100, height: 20, cols: 2));
      expect(find.text('Floor lamp'), findsOneWidget);
      expect(tester.takeException(), isNull);

      // Too narrow for anything beside the icon.
      await _pump(tester, tile(width: 48, height: 60, cols: 2));
      expect(title().dy, greaterThan(icon().dy));
      expect(tester.takeException(), isNull);

      // One row: the icon beside the name and the state, with the readings.
      await _pump(tester, tile(width: 200, height: 60, cols: 2, values: const [Text('60 %')]));
      expect(iconOf(tester).size, closeTo(60 * 0.42, 0.01));
      expect(title().dx, greaterThan(icon().dx));
      expect(tester.getCenter(find.text('60 %')).dy, closeTo(tester.getCenter(find.text('On')).dy, 1));

      // Two rows: the reading at the bottom, large.
      await _pump(tester, tile(width: 200, height: 180, cols: 2, rows: 2, values: const [Text('60 %')]));
      expect(title().dy, greaterThan(icon().dy));
      expect(DefaultTextStyle.of(tester.element(find.text('60 %'))).style.fontSize, 34);
      expect(tester.getBottomLeft(find.text('60 %')).dy, greaterThan(150));

      // Two rows of a dense grid are no higher than one: a row again.
      await _pump(tester, tile(width: 200, height: 70, cols: 2, rows: 2, values: const [Text('60 %')]));
      expect(title().dx, greaterThan(icon().dx));
      expect(tester.takeException(), isNull);
    });

    testWidgets('leaves out whole readings that do not fit', (tester) async {
      await _pump(
        tester,
        tile(
          width: 140,
          height: 60,
          cols: 2,
          values: const [Text('21°'), Text('1013 hPa')],
        ),
      );

      final box = tester.getRect(find.byType(ButtonTileWidget));
      final line = tester.getRect(find.text('On'));
      expect(tester.getRect(find.text('21°')).top, closeTo(line.top, 1));
      expect(tester.getRect(find.text('21°')).right, lessThan(box.right));
      // Not drawn at all.
      expect(find.text('21°').hitTestable(), findsOneWidget);
      expect(find.text('1013 hPa').hitTestable(), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('never cuts a reading short, first or at the bottom', (tester) async {
      const long = 'Light rain with thunder';
      for (final (height, rows) in [(60.0, 1), (160.0, 2)]) {
        await _pump(
          tester,
          tile(
            width: 140,
            height: height,
            cols: 2,
            rows: rows,
            status: null,
            values: const [Text(long), Text('21°')],
          ),
        );

        expect(find.text(long).hitTestable(), findsNothing, reason: '$rows rows');
        expect(find.text('21°').hitTestable(), findsOneWidget, reason: '$rows rows');
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('a reading left out leaves room for those after it', (tester) async {
      const long = 'Light rain with thunder and hail';
      for (final (status, height, rows) in [('On', 60.0, 1), (null, 60.0, 1), (null, 160.0, 2)]) {
        await _pump(
          tester,
          tile(
            width: 260,
            height: height,
            cols: 2,
            rows: rows,
            status: status,
            values: const [Text(long), Text('21°'), Text('46 %')],
          ),
        );
        final reason = '$status, $rows rows';

        expect(find.text(long).hitTestable(), findsNothing, reason: reason);
        // The short ones after it stay on the line, in order.
        final first = tester.getRect(find.text('21°'));
        expect(find.text('21°').hitTestable(), findsOneWidget, reason: reason);
        expect(find.text('46 %').hitTestable(), findsOneWidget, reason: reason);
        expect(tester.getRect(find.text('46 %')).top, closeTo(first.top, 1), reason: reason);
        expect(tester.getRect(find.text('46 %')).left, greaterThan(first.right), reason: reason);
        if (status == null && rows == 1) {
          // Nothing stands before the first reading shown.
          expect(find.text(' · ').hitTestable(), findsOneWidget, reason: reason);
          expect(tester.getRect(find.text(' · ').hitTestable()).left, greaterThan(first.right - 0.5), reason: reason);
        }
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('large values make room for larger text, or are left out', (tester) async {
      for (final scale in [1.0, 2.0]) {
        await _pump(
          tester,
          tile(width: 200, height: 180, cols: 2, rows: 2, values: const [Text('21.4')]),
          textScale: scale,
        );
        // At the bottom only on a line as high as the text.
        final bottom = find.ancestor(of: find.text('21.4'), matching: find.byType(TileValues));
        if (scale == 1) expect(bottom, findsOneWidget);
        if (bottom.evaluate().isNotEmpty) {
          expect(tester.getSize(bottom).height, greaterThanOrEqualTo(tester.getSize(find.text('21.4')).height - 0.5), reason: '$scale');
        }
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('the icon tap zone reaches the edge and is at least 36 px', (tester) async {
      for (final (width, height, cols, rows) in [(110.0, 44.0, 2, 1), (200.0, 90.0, 2, 1), (90.0, 90.0, 2, 2)]) {
        await _pump(tester, tile(width: width, height: height, cols: cols, rows: rows));

        final zone = tester.getRect(find.byKey(ButtonTileWidget.toggleKey));
        final box = tester.getRect(find.byType(ButtonTileWidget));
        final icon = tester.getRect(find.byIcon(MdiIcons.lightbulbOutline));
        expect(zone.shortestSide, greaterThanOrEqualTo(36));
        expect(zone.topLeft, box.topLeft);
        expect(zone.contains(icon.topLeft) && zone.contains(icon.bottomRight), isTrue);
      }
    });

    testWidgets('larger text never overflows a tile', (tester) async {
      for (final scale in [1.0, 1.5, 2.0]) {
        for (final (width, height, cols, rows) in [
          (44.0, 44.0, 1, 1),
          (60.0, 60.0, 1, 1),
          (88.0, 88.0, 1, 1),
          (52.0, 40.0, 2, 1),
          (110.0, 44.0, 2, 1),
          (200.0, 60.0, 2, 1),
          (84.0, 84.0, 2, 2),
          (160.0, 120.0, 2, 2),
        ]) {
          await _pump(
            tester,
            tile(width: width, height: height, cols: cols, rows: rows, values: const [Text('60 %')]),
            textScale: scale,
          );
          expect(tester.takeException(), isNull, reason: '$width × $height at $scale');
        }
      }

      // A 1 × 1 tile of 44 px has room for its name only at the usual size.
      for (final (scale, names) in [(1.0, 1), (2.0, 0)]) {
        await _pump(tester, tile(width: 44, height: 44), textScale: scale);
        expect(find.text('Floor lamp'), findsNWidgets(names));
      }
    });

    testWidgets('the icon tap zone ends before the title', (tester) async {
      for (final (width, height, cols, rows) in [
        (52.0, 40.0, 2, 1),
        (110.0, 44.0, 2, 1),
        (200.0, 90.0, 2, 1),
        (84.0, 84.0, 2, 2),
      ]) {
        await _pump(tester, tile(width: width, height: height, cols: cols, rows: rows));

        final zone = tester.getRect(find.byKey(ButtonTileWidget.toggleKey));
        final title = tester.getRect(find.text('Floor lamp'));
        expect(zone.overlaps(title), isFalse, reason: '$width × $height');
        expect(title.width, greaterThan(0));
      }
    });

    testWidgets('the icon toggle takes focus and Enter and Space', (tester) async {
      var toggles = 0;
      var opens = 0;

      await _pump(
        tester,
        tile(width: 200, cols: 2, onTap: () => opens++, onIconTap: () => toggles++),
      );

      // The tile first, then its icon toggle.
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pump();
      expect((toggles, opens), (0, 1));

      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await tester.pump();
      await tester.sendKeyEvent(LogicalKeyboardKey.space);
      await tester.pump();
      expect((toggles, opens), (2, 1));
    });

    testWidgets('icon toggles and body opens; offline, disabled and without a toggle it is one zone', (tester) async {
      var toggles = 0;
      var opens = 0;
      Widget wide({bool offline = false, bool disabled = false, bool canToggle = true}) => tile(
            width: 200,
            cols: 2,
            offline: offline,
            disabled: disabled,
            toggles: canToggle,
            onTap: () => opens++,
            onIconTap: () => toggles++,
          );

      await _pump(tester, wide());
      await tester.tapAt(tester.getCenter(find.byIcon(MdiIcons.lightbulbOutline)));
      await tester.tapAt(tester.getCenter(find.text('Floor lamp')));
      expect((toggles, opens), (1, 1));

      await _pump(tester, wide(offline: true));
      expect(find.byKey(ButtonTileWidget.toggleKey), findsNothing);
      await tester.tapAt(tester.getCenter(find.byIcon(MdiIcons.lightbulbOutline)));
      expect((toggles, opens), (1, 2));

      await _pump(tester, wide(canToggle: false));
      await tester.tapAt(tester.getCenter(find.byIcon(MdiIcons.lightbulbOutline)));
      expect((toggles, opens), (1, 3));

      await _pump(tester, wide(disabled: true));
      await tester.tapAt(tester.getCenter(find.byIcon(MdiIcons.lightbulbOutline)));
      await tester.tapAt(tester.getCenter(find.text('Floor lamp')));
      expect((toggles, opens), (1, 3));
    });

    testWidgets('a 1 × 1 tile toggles on tap and opens on press and hold', (tester) async {
      var toggles = 0;
      var opens = 0;
      Widget mini({bool offline = false}) => tile(
            width: 56,
            height: 56,
            offline: offline,
            onTap: () => opens++,
            onIconTap: () => toggles++,
          );

      await _pump(tester, mini());
      await tester.tap(find.byType(ButtonTileWidget));
      expect((toggles, opens), (1, 0));
      await tester.longPress(find.byType(ButtonTileWidget));
      expect((toggles, opens), (1, 1));

      // Offline there is nothing to toggle: a tap opens it.
      await _pump(tester, mini(offline: true));
      await tester.tap(find.byType(ButtonTileWidget));
      expect((toggles, opens), (1, 2));
    });

    testWidgets('reads as a tile and a toggle', (tester) async {
      final handle = tester.ensureSemantics();

      await _pump(tester, tile(width: 200, cols: 2, on: true, values: const [Text('60 %')]));
      expect(
        tester.getSemantics(find.byType(TileSurface)),
        matchesSemantics(
          label: 'Floor lamp, On\n60 %',
          isButton: true,
          hasTapAction: true,
          hasFocusAction: true,
          isFocusable: true,
          children: [
            matchesSemantics(
              label: 'Floor lamp',
              isButton: true,
              hasToggledState: true,
              isToggled: true,
              hasTapAction: true,
              hasFocusAction: true,
              isFocusable: true,
            ),
          ],
        ),
      );

      await _pump(tester, tile(on: true));
      expect(
        tester.getSemantics(find.byType(TileSurface)),
        matchesSemantics(
          label: 'Floor lamp, On',
          isButton: true,
          hasToggledState: true,
          isToggled: true,
          hasTapAction: true,
          hasLongPressAction: true,
          onLongPressHint: 'open the details',
          hasFocusAction: true,
          isFocusable: true,
        ),
      );
      handle.dispose();
    });
  });

  group('Offline treatment', () {
    for (final sizeClass in _classes) {
      for (final brightness in _brightnesses) {
        testWidgets('the note at ${sizeClass.name} in ${brightness.name}', (tester) async {
          await _pump(
            tester,
            SizedBox(
              width: 500,
              child: OfflineNote(lastSeenText: '5 min ago', sizeClass: sizeClass),
            ),
            brightness: brightness,
          );

          final warning = AppStatusPalette.of(brightness, AppStatus.warning);
          final decoration = _decoration(tester, find.byType(OfflineNote));
          expect(decoration.color, warning.soft);
          expect((decoration.border! as Border).top.color, warning.border);
          expect(decoration.borderRadius, BorderRadius.circular(8));
          expect(tester.getSize(find.byType(OfflineNote)).height, greaterThanOrEqualTo(36));
          expect(tester.widget<Icon>(find.byIcon(MdiIcons.wifiOff)).color, warning.text);

          final expected = sizeClass == ScreenSizeClass.compact
              ? 'Offline · last seen 5 min ago. Controls paused'
              : 'Offline · last seen 5 min ago. Controls are paused until the device is back';
          final text = tester.widget<Text>(find.text(expected));
          expect(text.style!.color, AppNeutralPalette.of(brightness).textPrimary);
          expect(text.style!.fontSize, sizeClass == ScreenSizeClass.expanded ? 12 : 10);
        });
      }
    }

    testWidgets('says just "Offline" without a last-seen time', (tester) async {
      await _pump(
        tester,
        const SizedBox(width: 500, child: OfflineNote(sizeClass: ScreenSizeClass.regular)),
      );

      expect(find.text('Offline. Controls are paused until the device is back'), findsOneWidget);
    });

    testWidgets('the device detail state pauses the controls under it', (tester) async {
      var taps = 0;

      await _pump(
        tester,
        SizedBox(
          width: 400,
          height: 300,
          child: Stack(
            children: [
              Positioned.fill(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => taps++,
                ),
              ),
              const DeviceOfflineState(
                isDark: false,
                lastSeenText: '21:10',
                sizeClass: ScreenSizeClass.regular,
              ),
            ],
          ),
        ),
      );

      await tester.tapAt(const Offset(200, 250));
      expect(taps, 0);

      // The note sits in the page padding.
      final note = tester.getRect(find.byType(OfflineNote));
      expect(note.left, 8);
      expect(note.top, 8);
      expect(find.text('Offline · last seen 21:10. Controls are paused until the device is back'), findsOneWidget);
    });
  });
}
