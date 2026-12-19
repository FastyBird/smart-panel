import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_layout.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_renderer.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

const _classes = [
  ScreenSizeClass.compact,
  ScreenSizeClass.regular,
  ScreenSizeClass.expanded,
];

ThemeData _theme(Brightness brightness, {AppAccent accent = AppAccent.blue}) =>
    brightness == Brightness.dark
    ? AppTheme.darkThemeFor(accent)
    : AppTheme.lightThemeFor(accent);

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Size size = const Size(640, 360),
  Brightness brightness = Brightness.light,
  AppAccent accent = AppAccent.blue,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);

  await tester.pumpWidget(
    MaterialApp(
      theme: _theme(brightness, accent: accent),
      themeAnimationDuration: Duration.zero,
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      supportedLocales: AppLocalizations.supportedLocales,
      locale: const Locale('en'),
      home: Scaffold(body: child),
    ),
  );
}

OverlayAction _action(
  String label, {
  VoidCallback? onPressed,
  bool primary = true,
  bool busy = false,
}) => OverlayAction(
  label: (_) => label,
  onPressed: onPressed ?? () {},
  style: primary ? OverlayActionStyle.filled : OverlayActionStyle.outlined,
  loading: busy,
);

List<OverlayRow> _rows(int count) => [
  for (var i = 1; i <= count; i++)
    OverlayRow(
      icon: MdiIcons.alert,
      label: (_) => 'Row $i',
      detail: (_) => 'Room $i · 21:4$i',
    ),
];

BoxDecoration _circleDecoration(WidgetTester tester) {
  final container = tester.widget<Container>(
    find.descendant(
      of: find.byType(OverlayIconCircle),
      matching: find.byType(Container),
    ),
  );

  return container.decoration! as BoxDecoration;
}

ShapeBorder _buttonShape(WidgetTester tester, String label) => tester
    .widget<Material>(
      find
          .ancestor(of: find.text(label), matching: find.byType(Material))
          .first,
    )
    .shape!;

Color _buttonColor(WidgetTester tester, String label) => tester
    .widget<Material>(
      find
          .ancestor(of: find.text(label), matching: find.byType(Material))
          .first,
    )
    .color!;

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
    locator.registerSingleton<EventBus>(EventBus());
  });

  tearDownAll(() async {
    await locator.reset();
  });

  group('OverlayCardLayout', () {
    testWidgets('puts the icon beside the title on Compact and above it on '
        'Regular and up', (tester) async {
      for (final sizeClass in _classes) {
        await _pump(
          tester,
          OverlayCardLayout(
            title: 'Reconnecting to the gateway',
            message: 'Controls are paused.',
            icon: MdiIcons.refresh,
            scheme: OverlayColorScheme.warning,
            sizeClass: sizeClass,
          ),
        );

        final circle = tester.getRect(find.byType(OverlayIconCircle));
        final title = tester.getRect(find.text('Reconnecting to the gateway'));

        if (sizeClass == ScreenSizeClass.compact) {
          expect(circle.right, lessThanOrEqualTo(title.left), reason: '$sizeClass');
          expect(
            (circle.center.dy - title.center.dy).abs(),
            lessThan(1),
            reason: '$sizeClass',
          );
        } else {
          expect(circle.bottom, lessThanOrEqualTo(title.top), reason: '$sizeClass');
          expect(
            (circle.center.dx - title.center.dx).abs(),
            lessThan(1),
            reason: '$sizeClass',
          );
        }

        expect(
          circle.width,
          OverlayMetrics.iconCircleFor(sizeClass),
          reason: '$sizeClass',
        );
      }
    });

    testWidgets('keeps the icon above the title on a Compact full screen', (
      tester,
    ) async {
      await _pump(
        tester,
        OverlayCardLayout(
          title: 'This panel is offline',
          icon: MdiIcons.wifiOff,
          scheme: OverlayColorScheme.error,
          fullScreen: true,
          sizeClass: ScreenSizeClass.compact,
        ),
        size: const Size(400, 240),
      );

      final circle = tester.getRect(find.byType(OverlayIconCircle));
      final title = tester.getRect(find.text('This panel is offline'));

      expect(circle.bottom, lessThanOrEqualTo(title.top));
    });

    testWidgets('lists two rows on Compact and three on Regular and up, then '
        '+N more', (tester) async {
      for (final sizeClass in _classes) {
        await _pump(
          tester,
          OverlayCardLayout(
            title: '4 security alerts',
            icon: MdiIcons.shieldAlert,
            scheme: OverlayColorScheme.error,
            rows: _rows(4),
            sizeClass: sizeClass,
          ),
        );

        final compact = sizeClass == ScreenSizeClass.compact;

        expect(find.text('Row 2'), findsOneWidget, reason: '$sizeClass');
        expect(
          find.text('Row 3'),
          compact ? findsNothing : findsOneWidget,
          reason: '$sizeClass',
        );
        expect(find.text('Row 4'), findsNothing, reason: '$sizeClass');
        expect(
          find.text(compact ? '+2 more' : '+1 more'),
          findsOneWidget,
          reason: '$sizeClass',
        );
      }
    });

    testWidgets('counts the rows the caller left out in +N more', (
      tester,
    ) async {
      await _pump(
        tester,
        OverlayCardLayout(
          title: '7 security alerts',
          rows: _rows(3),
          rowTotal: 7,
          sizeClass: ScreenSizeClass.regular,
        ),
      );

      expect(find.text('+4 more'), findsOneWidget);
    });

    testWidgets('shows no +N more when every row fits', (tester) async {
      await _pump(
        tester,
        OverlayCardLayout(
          title: '2 security alerts',
          rows: _rows(2),
          sizeClass: ScreenSizeClass.compact,
        ),
      );

      expect(find.textContaining('more'), findsNothing);
    });

    testWidgets('lays out zero, one or two actions at equal width', (
      tester,
    ) async {
      for (final count in [0, 1, 2]) {
        await _pump(
          tester,
          OverlayCardLayout(
            title: 'Title',
            actions: [
              if (count > 1) _action('Secondary', primary: false),
              if (count > 0) _action('Primary'),
            ],
            sizeClass: ScreenSizeClass.regular,
          ),
        );

        expect(find.byType(OverlayActionButton), findsNWidgets(count));
      }

      final secondary = tester.getRect(find.byType(OverlayActionButton).first);
      final primary = tester.getRect(find.byType(OverlayActionButton).last);

      expect(secondary.width, closeTo(primary.width, 0.5));
      expect(secondary.right, lessThan(primary.left));
      expect(primary.height, OverlayMetrics.actionFor(ScreenSizeClass.regular));
    });

    testWidgets('tints only the icon with the scheme; buttons keep the accent', (
      tester,
    ) async {
      for (final brightness in Brightness.values) {
        for (final scheme in OverlayColorScheme.values) {
          await _pump(
            tester,
            OverlayCardLayout(
              title: 'Title',
              icon: MdiIcons.information,
              scheme: scheme,
              actions: [_action('Secondary', primary: false), _action('Primary')],
              sizeClass: ScreenSizeClass.regular,
            ),
            brightness: brightness,
            accent: AppAccent.violet,
          );

          final accent = AppAccentPalette.of(AppAccent.violet, brightness);
          final neutrals = AppNeutralPalette.of(brightness);
          final expected = switch (scheme) {
            OverlayColorScheme.error =>
              AppStatusPalette.of(brightness, AppStatus.danger).soft,
            OverlayColorScheme.warning =>
              AppStatusPalette.of(brightness, AppStatus.warning).soft,
            OverlayColorScheme.info =>
              AppStatusPalette.of(brightness, AppStatus.info).soft,
            OverlayColorScheme.success =>
              AppStatusPalette.of(brightness, AppStatus.ok).soft,
            OverlayColorScheme.primary => accent.soft,
          };

          expect(
            _circleDecoration(tester).color,
            expected,
            reason: '$brightness $scheme',
          );
          expect(_buttonColor(tester, 'Primary'), accent.fill);
          expect(_buttonColor(tester, 'Secondary'), neutrals.surfaceCard);
          expect(
            (_buttonShape(tester, 'Secondary') as RoundedRectangleBorder)
                .side
                .color,
            neutrals.borderBase,
          );
        }
      }
    });

    testWidgets('a busy action is on the accent tint and takes no taps', (
      tester,
    ) async {
      var taps = 0;

      await _pump(
        tester,
        OverlayCardLayout(
          title: 'Still trying to reconnect',
          actions: [_action('Trying…', busy: true, onPressed: () => taps++)],
          sizeClass: ScreenSizeClass.regular,
        ),
      );

      await tester.tap(find.text('Trying…'));
      await tester.pump();

      expect(taps, 0);
      expect(
        _buttonColor(tester, 'Trying…'),
        AppAccentPalette.of(AppAccent.blue, Brightness.light).soft,
      );
    });

    testWidgets('the card is surface.raised with a border.light outline; the '
        'full screen is the page background', (tester) async {
      for (final brightness in Brightness.values) {
        final neutrals = AppNeutralPalette.of(brightness);

        await _pump(
          tester,
          const OverlayCardLayout(
            title: 'Card',
            sizeClass: ScreenSizeClass.regular,
          ),
          brightness: brightness,
        );

        final card = tester
            .widgetList<Container>(find.byType(Container))
            .map((c) => c.decoration)
            .whereType<BoxDecoration>()
            .firstWhere((d) => d.border != null);

        expect(card.color, neutrals.surfaceRaised);
        expect((card.border! as Border).top.color, neutrals.borderLight);
        expect(card.boxShadow == null, brightness == Brightness.dark);

        await _pump(
          tester,
          const OverlayCardLayout(
            title: 'Full screen',
            fullScreen: true,
            sizeClass: ScreenSizeClass.regular,
          ),
          brightness: brightness,
        );

        expect(
          tester
              .widgetList<ColoredBox>(find.byType(ColoredBox))
              .any((box) => box.color == neutrals.surfacePage),
          isTrue,
        );
      }
    });

    testWidgets('holds at 208 px wide and on the 240 square', (tester) async {
      const sizes = [Size(208, 348), Size(240, 240), Size(240, 400)];

      for (final size in sizes) {
        for (final fullScreen in [false, true]) {
          await _pump(
            tester,
            OverlayCardLayout(
              title: 'The gateway no longer accepts this panel',
              message: 'Its access was removed or the gateway was reset. Set '
                  'the panel up again to reconnect.',
              icon: MdiIcons.lockOutline,
              scheme: OverlayColorScheme.error,
              rows: _rows(4),
              actions: [
                _action('Open security', primary: false),
                _action('Acknowledge'),
              ],
              fullScreen: fullScreen,
              sizeClass: ScreenSizeClass.compact,
            ),
            size: size,
          );

          expect(tester.takeException(), isNull, reason: '$size $fullScreen');

          for (final button in find.byType(OverlayActionButton).evaluate()) {
            final rect = tester.getRect(find.byWidget(button.widget));

            expect(rect.left, greaterThanOrEqualTo(0), reason: '$size');
            expect(rect.right, lessThanOrEqualTo(size.width), reason: '$size');
            expect(rect.bottom, lessThanOrEqualTo(size.height), reason: '$size');
          }
        }
      }
    });
  });

  group('a picture in the card', () {
    const media = ColoredBox(key: ValueKey('media'), color: AppColors.black);
    final picture = find.byKey(const ValueKey('media'));

    Widget card(
      ScreenSizeClass sizeClass, {
      Widget? picture = media,
      String? message,
      String title = 'Intrusion detected',
      int rows = 4,
      (String, String) actions = ('Open', 'Okay'),
    }) => OverlayCardLayout(
      title: title,
      message: message,
      icon: MdiIcons.shieldAlert,
      scheme: OverlayColorScheme.error,
      rows: _rows(rows),
      media: picture,
      actions: [_action(actions.$1, primary: false), _action(actions.$2)],
      sizeClass: sizeClass,
    );

    testWidgets('is 16:9, between the head and the message', (tester) async {
      for (final sizeClass in _classes) {
        for (final size in const [Size(1280, 800), Size(400, 900)]) {
          await _pump(
            tester,
            card(sizeClass, message: 'A message', rows: 1),
            size: size,
          );
          final rect = tester.getRect(picture);
          final reason = '$sizeClass $size';
          expect(rect.width / rect.height, closeTo(16 / 9, 0.01));
          expect(
            rect.top,
            greaterThan(tester.getRect(find.text('Intrusion detected')).bottom),
            reason: reason,
          );
          expect(
            rect.bottom,
            lessThan(tester.getRect(find.text('A message')).top),
            reason: reason,
          );
        }
      }
    });

    testWidgets('leaves the first row and both buttons in view', (
      tester,
    ) async {
      for (final size in const [
        Size(240, 240),
        Size(208, 348),
        Size(400, 240),
        Size(480, 320),
        Size(640, 360),
        Size(960, 540),
      ]) {
        for (final actions in const [
          ('Open', 'Okay'),
          // These stack in a narrow card.
          ('Open security', 'Acknowledge'),
        ]) {
          final sizeClass = ScreenService.sizeClassFor(size.shortestSide);
          await _pump(
            tester,
            card(sizeClass, title: 'Intrusion', actions: actions),
            size: size,
          );
          final reason = '$size $actions';
          expect(tester.takeException(), isNull, reason: reason);

          final pagePadding = OverlayMetrics.pagePaddingFor(sizeClass);
          final height = tester.getSize(picture).height;
          expect(
            height,
            lessThanOrEqualTo((size.height - 4 * pagePadding) * 0.4 + 0.01),
            reason: reason,
          );
          expect(height, greaterThanOrEqualTo(40), reason: reason);

          final body = tester.getRect(find.byType(SingleChildScrollView).first);
          final row = tester.getRect(
            find
                .ancestor(
                  of: find.text('Row 1'),
                  matching: find.byType(Container),
                )
                .first,
          );
          expect(
            row.bottom,
            lessThanOrEqualTo(body.bottom + 0.01),
            reason: reason,
          );

          for (final button in find.byType(OverlayActionButton).evaluate()) {
            final rect = tester.getRect(find.byWidget(button.widget));
            final area = tester.getRect(
              find.byType(SingleChildScrollView).last,
            );
            expect(
              rect.bottom,
              lessThanOrEqualTo(area.bottom + 0.01),
              reason: reason,
            );
          }
        }
      }
    });

    testWidgets('a Compact card lists one row with it, then +N more', (
      tester,
    ) async {
      await _pump(tester, card(ScreenSizeClass.compact));
      expect(find.text('Row 1'), findsOneWidget);
      expect(find.text('Row 2'), findsNothing);
      expect(find.text('+3 more'), findsOneWidget);

      await _pump(tester, card(ScreenSizeClass.compact, picture: null));
      expect(find.text('Row 2'), findsOneWidget);
      expect(find.text('+2 more'), findsOneWidget);

      await _pump(tester, card(ScreenSizeClass.regular));
      expect(find.text('Row 3'), findsOneWidget);
    });

    testWidgets('holds with large system text and a long title', (
      tester,
    ) async {
      for (final size in const [Size(240, 240), Size(400, 240)]) {
        await _pump(
          tester,
          MediaQuery(
            data: MediaQueryData(
              size: size,
              textScaler: const TextScaler.linear(2),
            ),
            child: card(
              ScreenSizeClass.compact,
              title: 'A long title that needs more than one line',
            ),
          ),
          size: size,
        );
        expect(tester.takeException(), isNull, reason: '$size');
        expect(tester.getSize(picture).height, greaterThanOrEqualTo(40));
      }
    });
  });

  group('OverlayActionRow', () {
    testWidgets('stacks the actions at full width when a label does not fit '
        'its half, and keeps them side by side when both fit', (tester) async {
      Future<void> pumpRow(List<String> labels, {double textScale = 1}) async {
        tester.platformDispatcher.textScaleFactorTestValue = textScale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

        await _pump(
          tester,
          OverlayCardLayout(
            title: 'Gateway not reachable',
            actions: [
              _action(labels.first, primary: false),
              _action(labels.last),
            ],
            sizeClass: ScreenSizeClass.compact,
          ),
          size: const Size(208, 348),
        );
      }

      void expectWhole(String label) {
        final paragraph = tester.renderObject<RenderParagraph>(
          find.text(label),
        );
        final button = tester.getRect(
          find.ancestor(
            of: find.text(label),
            matching: find.byType(OverlayActionButton),
          ),
        );

        expect(paragraph.didExceedMaxLines, isFalse, reason: label);
        expect(
          button.contains(tester.getRect(find.text(label)).topLeft) &&
              button.contains(tester.getRect(find.text(label)).bottomRight),
          isTrue,
          reason: label,
        );
      }

      // Short labels share the row.
      await pumpRow(['Close', 'Retry']);
      expect(
        tester.getRect(find.text('Close')).top,
        closeTo(tester.getRect(find.text('Retry')).top, 0.5),
      );

      // German recovery labels do not fit 208 px side by side.
      await pumpRow(['Gateway-Einrichtung', 'Erneut versuchen']);
      expect(tester.takeException(), isNull);
      expect(
        tester.getRect(find.text('Erneut versuchen')).top,
        greaterThan(tester.getRect(find.text('Gateway-Einrichtung')).bottom),
      );
      expectWhole('Gateway-Einrichtung');
      expectWhole('Erneut versuchen');

      // Large system text: the buttons grow with their labels.
      await pumpRow(['Close', 'Retry'], textScale: 2.5);
      expect(tester.takeException(), isNull);
      expectWhole('Close');
      expectWhole('Retry');
    });
  });

  group('large system text', () {
    void scaleText(WidgetTester tester, double scale) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    }

    testWidgets('stacked actions on a short screen scroll and stay in reach', (
      tester,
    ) async {
      scaleText(tester, 2.5);
      var tapped = 0;

      await _pump(
        tester,
        OverlayCardLayout(
          title: 'Keine Verbindung zum Gateway möglich',
          message: 'Die Verbindung zum Gateway ist fehlgeschlagen.',
          icon: MdiIcons.lanDisconnect,
          scheme: OverlayColorScheme.error,
          actions: [
            _action('Gateway-Einrichtung', primary: false),
            _action('Erneut versuchen', onPressed: () => tapped++),
          ],
          fullScreen: true,
          sizeClass: ScreenSizeClass.compact,
        ),
        size: const Size(240, 240),
      );

      expect(tester.takeException(), isNull);

      final actions = find.ancestor(
        of: find.byType(OverlayActionRow),
        matching: find.byType(SingleChildScrollView),
      );
      expect(actions, findsOneWidget);
      expect(tester.getRect(actions).bottom, lessThanOrEqualTo(240));

      await tester.ensureVisible(find.text('Erneut versuchen'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Erneut versuchen'));
      expect(tapped, 1);
    });

    testWidgets('stacked actions keep their cap inside the safe area', (
      tester,
    ) async {
      scaleText(tester, 2.5);
      // A display with tall system bars: 100 px off the top and the bottom.
      tester.view.padding = const FakeViewPadding(top: 100, bottom: 100);
      addTearDown(tester.view.resetPadding);
      var tapped = 0;

      await _pump(
        tester,
        OverlayCardLayout(
          title: 'Keine Verbindung zum Gateway möglich',
          message: 'Die Verbindung zum Gateway ist fehlgeschlagen.',
          icon: MdiIcons.lanDisconnect,
          scheme: OverlayColorScheme.error,
          actions: [
            _action('Gateway-Einrichtung', primary: false),
            _action('Erneut versuchen', onPressed: () => tapped++),
          ],
          fullScreen: true,
          sizeClass: ScreenSizeClass.compact,
        ),
        size: const Size(240, 420),
      );

      expect(tester.takeException(), isNull);

      final actions = find.ancestor(
        of: find.byType(OverlayActionRow),
        matching: find.byType(SingleChildScrollView),
      );
      expect(tester.getRect(actions).bottom, lessThanOrEqualTo(420 - 100));

      await tester.ensureVisible(find.text('Erneut versuchen'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Erneut versuchen'));
      expect(tapped, 1);
    });

    testWidgets('the action area keeps one button when the safe area is '
        'tall', (tester) async {
      // 60 px bars top and bottom leave 120 px; half of what the card has
      // for its body and actions is less than one button.
      tester.view.padding = const FakeViewPadding(top: 60, bottom: 60);
      addTearDown(tester.view.resetPadding);

      await _pump(
        tester,
        OverlayCardLayout(
          title: 'Keine Verbindung',
          message: 'Die Verbindung zum Gateway ist fehlgeschlagen.',
          icon: MdiIcons.lanDisconnect,
          scheme: OverlayColorScheme.error,
          actions: [_action('Erneut versuchen')],
          fullScreen: true,
          sizeClass: ScreenSizeClass.compact,
        ),
        size: const Size(400, 240),
      );

      expect(tester.takeException(), isNull);

      final viewport = tester.getRect(
        find.ancestor(
          of: find.byType(OverlayActionRow),
          matching: find.byType(SingleChildScrollView),
        ),
      );
      expect(
        viewport.height,
        greaterThanOrEqualTo(
          OverlayMetrics.actionFor(ScreenSizeClass.compact),
        ),
      );
      expect(
        viewport.height,
        greaterThanOrEqualTo(OverlayMetrics.touchFloor),
      );
      expect(viewport.bottom, lessThanOrEqualTo(240 - 60));
    });

    testWidgets('the body and the actions scroll together when one button '
        'would leave the body no room', (tester) async {
      // 77 px bars leave the card 36 px for its body and actions: one
      // button would take all of it.
      tester.view.padding = const FakeViewPadding(top: 77, bottom: 77);
      addTearDown(tester.view.resetPadding);
      var tapped = 0;

      await _pump(
        tester,
        OverlayCardLayout(
          title: 'Keine Verbindung',
          message: 'Die Verbindung zum Gateway ist fehlgeschlagen.',
          icon: MdiIcons.lanDisconnect,
          scheme: OverlayColorScheme.error,
          actions: [_action('Erneut versuchen', onPressed: () => tapped++)],
          fullScreen: true,
          sizeClass: ScreenSizeClass.compact,
        ),
        size: const Size(400, 240),
      );

      expect(tester.takeException(), isNull);

      // One scroll view holds both, so the body is not squeezed to nothing.
      final body = find.ancestor(
        of: find.text('Keine Verbindung'),
        matching: find.byType(SingleChildScrollView),
      );
      expect(body, findsOneWidget);
      expect(
        tester.widget(
          find.ancestor(
            of: find.byType(OverlayActionRow),
            matching: find.byType(SingleChildScrollView),
          ),
        ),
        same(tester.widget(body)),
      );

      final viewport = tester.getRect(body);
      expect(
        viewport.height,
        greaterThanOrEqualTo(OverlayMetrics.titleFor(ScreenSizeClass.compact)),
      );
      expect(viewport.top, greaterThanOrEqualTo(77));
      expect(viewport.bottom, lessThanOrEqualTo(240 - 77));

      // The button keeps its height and is reached by scrolling.
      await tester.ensureVisible(find.text('Erneut versuchen'));
      await tester.pumpAndSettle();
      expect(
        tester
            .getSize(
              find.ancestor(
                of: find.text('Erneut versuchen'),
                matching: find.byType(OverlayActionButton),
              ),
            )
            .height,
        greaterThanOrEqualTo(OverlayMetrics.actionFor(ScreenSizeClass.compact)),
      );
      await tester.tap(find.text('Erneut versuchen'));
      expect(tapped, 1);
    });

    testWidgets('alert rows grow with their text', (tester) async {
      // 12 px labels at 4× are taller than the 36 px row.
      scaleText(tester, 4);

      await _pump(
        tester,
        OverlayCardLayout(
          title: 'Smoke detected',
          rows: _rows(2),
          sizeClass: ScreenSizeClass.regular,
        ),
        size: const Size(640, 800),
      );

      expect(tester.takeException(), isNull);

      final label = tester.getRect(find.text('Row 1'));
      final row = tester.getRect(
        find
            .ancestor(of: find.text('Row 1'), matching: find.byType(Container))
            .first,
      );

      // The label is laid out at its full scaled height, inside the row.
      expect(label.height, greaterThanOrEqualTo(OverlayMetrics.rowLabel * 4));
      expect(row.top, lessThanOrEqualTo(label.top));
      expect(row.bottom, greaterThanOrEqualTo(label.bottom));
    });

    testWidgets('the banner grows with its text', (tester) async {
      scaleText(tester, 3);

      await _pump(
        tester,
        Align(
          alignment: Alignment.topCenter,
          child: OverlayBannerLayout(
            title: 'Connection lost',
            icon: MdiIcons.refresh,
            sizeClass: ScreenSizeClass.compact,
          ),
        ),
      );

      expect(tester.takeException(), isNull);

      final text = tester.getSize(find.text('Connection lost')).height;
      expect(
        text,
        greaterThanOrEqualTo(
          OverlayMetrics.textFor(ScreenSizeClass.compact) * 3,
        ),
      );
      expect(
        tester.getSize(find.byType(OverlayBannerLayout)).height,
        greaterThanOrEqualTo(text),
      );
    });
  });

  testWidgets('a long banner title wraps instead of being cut', (
    tester,
  ) async {
    await _pump(
      tester,
      Align(
        alignment: Alignment.topCenter,
        child: OverlayBannerLayout(
          title: 'Connection lost. Reconnecting to the gateway',
          icon: MdiIcons.refresh,
          sizeClass: ScreenSizeClass.compact,
        ),
      ),
      size: const Size(240, 360),
    );

    expect(tester.takeException(), isNull);

    final title = tester.renderObject<RenderParagraph>(
      find.text('Connection lost. Reconnecting to the gateway'),
    );
    expect(title.didExceedMaxLines, isFalse);
    expect(
      tester.getSize(find.byType(OverlayBannerLayout)).height,
      greaterThan(OverlayMetrics.bannerHeightFor(ScreenSizeClass.compact)),
    );
    expect(
      tester.getSize(find.byType(OverlayBannerLayout)).height,
      greaterThanOrEqualTo(title.size.height),
    );
  });

  group('alert actions', () {
    Color fillOf(WidgetTester tester, String label) => tester
        .widget<Material>(
          find
              .ancestor(of: find.text(label), matching: find.byType(Material))
              .first,
        )
        .color!;

    testWidgets('take the scheme fill, not the room accent', (tester) async {
      for (final accent in [AppAccent.blue, AppAccent.values.last]) {
        await _pump(
          tester,
          OverlayCardLayout(
            title: '2 security alerts',
            icon: MdiIcons.shieldAlert,
            scheme: OverlayColorScheme.error,
            alert: true,
            actions: [_action('Acknowledge')],
            sizeClass: ScreenSizeClass.regular,
          ),
          accent: accent,
        );

        expect(
          fillOf(tester, 'Acknowledge'),
          AppStatusPalette.of(Brightness.light, AppStatus.danger).fill,
          reason: '$accent',
        );
      }
    });

    testWidgets('an ordinary card keeps the accent', (tester) async {
      await _pump(
        tester,
        OverlayCardLayout(
          title: 'Connection lost',
          scheme: OverlayColorScheme.error,
          actions: [_action('Try again')],
          sizeClass: ScreenSizeClass.regular,
        ),
        accent: AppAccent.values.last,
      );

      expect(
        fillOf(tester, 'Try again'),
        _theme(Brightness.light, accent: AppAccent.values.last).accent.fill,
      );
    });
  });

  group('OverlayBannerLayout actions', () {
    testWidgets('go under the title when they do not fit beside it', (
      tester,
    ) async {
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      var tapped = 0;

      await _pump(
        tester,
        Align(
          alignment: Alignment.topCenter,
          child: OverlayBannerLayout(
            title: 'Verbindung unterbrochen',
            icon: MdiIcons.lanDisconnect,
            actions: [_action('Erneut versuchen', onPressed: () => tapped++)],
            sizeClass: ScreenSizeClass.compact,
          ),
        ),
        size: const Size(208, 400),
      );

      expect(tester.takeException(), isNull);

      final title = tester.getRect(find.text('Verbindung unterbrochen'));
      final action = tester.getRect(find.text('Erneut versuchen'));

      expect(action.top, greaterThanOrEqualTo(title.bottom));
      expect(action.left, greaterThanOrEqualTo(0));
      expect(action.right, lessThanOrEqualTo(208));
      // The whole label is laid out, none of it cut.
      expect(
        tester
            .renderObject<RenderParagraph>(find.text('Erneut versuchen'))
            .didExceedMaxLines,
        isFalse,
      );
      expect(
        tester.getRect(find.byType(OverlayBannerLayout)).bottom,
        greaterThanOrEqualTo(action.bottom),
      );

      await tester.tap(find.text('Erneut versuchen'));
      expect(tapped, 1);
    });

    testWidgets('stay beside the title when they fit', (tester) async {
      await _pump(
        tester,
        Align(
          alignment: Alignment.topCenter,
          child: OverlayBannerLayout(
            title: 'Connection lost',
            icon: MdiIcons.lanDisconnect,
            actions: [_action('Retry')],
            sizeClass: ScreenSizeClass.regular,
          ),
        ),
        size: const Size(800, 480),
      );

      final title = tester.getRect(find.text('Connection lost'));
      final action = tester.getRect(find.text('Retry'));

      expect(action.left, greaterThan(title.right));
      expect(action.center.dy, closeTo(title.center.dy, 1));
      expect(
        tester.getSize(find.byType(OverlayBannerLayout)).height,
        OverlayMetrics.touchFloor,
      );
    });
  });

  group('OverlayBannerLayout', () {
    testWidgets('is 28, 32 and 40 high, white on the scheme fill', (
      tester,
    ) async {
      const heights = {
        ScreenSizeClass.compact: 28.0,
        ScreenSizeClass.regular: 32.0,
        ScreenSizeClass.expanded: 40.0,
      };

      for (final sizeClass in _classes) {
        await _pump(
          tester,
          Align(
            alignment: Alignment.topCenter,
            child: OverlayBannerLayout(
              title: 'Connection lost. Reconnecting',
              icon: MdiIcons.refresh,
              sizeClass: sizeClass,
            ),
          ),
        );

        expect(
          tester.getSize(find.byType(OverlayBannerLayout)).height,
          heights[sizeClass],
          reason: '$sizeClass',
        );
      }

      final material = tester.widget<Material>(
        find
            .descendant(
              of: find.byType(OverlayBannerLayout),
              matching: find.byType(Material),
            )
            .first,
      );
      final text = tester.widget<Text>(
        find.text('Connection lost. Reconnecting'),
      );

      expect(
        material.color,
        AppStatusPalette.of(Brightness.light, AppStatus.warning).fill,
      );
      expect(text.style!.color, AppColors.white);
    });

    testWidgets('grows to the touch floor with an action', (tester) async {
      var taps = 0;

      await _pump(
        tester,
        Align(
          alignment: Alignment.topCenter,
          child: OverlayBannerLayout(
            title: 'Banner',
            actions: [_action('Retry', onPressed: () => taps++)],
            sizeClass: ScreenSizeClass.compact,
          ),
        ),
      );

      expect(
        tester.getSize(find.byType(OverlayBannerLayout)).height,
        OverlayMetrics.touchFloor,
      );

      await tester.tap(find.text('Retry'));
      expect(taps, 1);
    });
  });

  group('OverlayRenderer', () {
    late OverlayManager manager;
    late int pageTaps;

    Future<void> pumpRenderer(WidgetTester tester) async {
      pageTaps = 0;

      await _pump(
        tester,
        ChangeNotifierProvider<OverlayManager>.value(
          value: manager,
          child: Stack(
            children: [
              Positioned.fill(
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => pageTaps++,
                  child: const SizedBox.expand(),
                ),
              ),
              const OverlayRenderer(),
            ],
          ),
        ),
      );
    }

    setUp(() {
      manager = OverlayManager();
    });

    testWidgets('a closable card hides on a tap on the scrim, not on the card', (
      tester,
    ) async {
      manager.register(
        AppOverlayEntry(
          id: 'card',
          displayType: OverlayDisplayType.overlay,
          priority: 100,
          closable: true,
          isActive: true,
          title: (_) => 'Reconnecting to the gateway',
          message: (_) => 'Controls are paused.',
        ),
      );

      await pumpRenderer(tester);

      await tester.tap(find.text('Controls are paused.'));
      await tester.pump();

      expect(manager.isActive('card'), isTrue);
      expect(pageTaps, 0);

      await tester.tapAt(const Offset(4, 4));
      await tester.pump();

      expect(manager.isActive('card'), isFalse);
      expect(pageTaps, 0);
    });

    testWidgets('draws the picture of an entry until it is cleared', (
      tester,
    ) async {
      const media = SizedBox.expand(key: ValueKey('media'));
      final picture = find.byKey(const ValueKey('media'));
      manager.register(
        AppOverlayEntry(
          id: 'card',
          displayType: OverlayDisplayType.overlay,
          priority: 1,
        ),
      );
      manager.show('card', title: (_) => 'Title', media: media);
      await pumpRenderer(tester);
      expect(picture, findsOneWidget);

      // Another change leaves it as it is.
      manager.show('card', title: (_) => 'Another title');
      await tester.pump();
      expect(picture, findsOneWidget);

      manager.show('card', media: null);
      await tester.pump();
      expect(picture, findsNothing);
    });

    testWidgets('a card that is not closable keeps the page blocked', (
      tester,
    ) async {
      manager.register(
        AppOverlayEntry(
          id: 'card',
          displayType: OverlayDisplayType.overlay,
          priority: 100,
          isActive: true,
          title: (_) => 'Panel reset',
        ),
      );

      await pumpRenderer(tester);

      await tester.tapAt(const Offset(4, 4));
      await tester.pump();

      expect(manager.isActive('card'), isTrue);
      expect(pageTaps, 0);
    });

    testWidgets('a banner leaves the page usable', (tester) async {
      manager.register(
        AppOverlayEntry(
          id: 'banner',
          displayType: OverlayDisplayType.banner,
          priority: 200,
          isActive: true,
          icon: MdiIcons.refresh,
          title: (_) => 'Connection lost. Reconnecting',
        ),
      );

      await pumpRenderer(tester);
      await tester.pump(const Duration(milliseconds: 400));

      expect(find.byType(OverlayBannerLayout), findsOneWidget);

      await tester.tapAt(const Offset(320, 300));
      await tester.pump();

      expect(pageTaps, 1);
    });

    testWidgets('a banner is in place at once when animations are off', (
      tester,
    ) async {
      tester.platformDispatcher.accessibilityFeaturesTestValue =
          const FakeAccessibilityFeatures(disableAnimations: true);
      addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);

      manager.register(
        AppOverlayEntry(
          id: 'banner',
          displayType: OverlayDisplayType.banner,
          priority: 200,
          isActive: true,
          icon: MdiIcons.refresh,
          title: (_) => 'Connection lost. Reconnecting',
        ),
      );

      await pumpRenderer(tester);

      expect(tester.getTopLeft(find.byType(OverlayBannerLayout)).dy, 0);
      expect(tester.hasRunningAnimations, isFalse);
    });

    testWidgets('draws a full screen entry with the full-screen layout', (
      tester,
    ) async {
      manager.register(
        AppOverlayEntry(
          id: 'full',
          displayType: OverlayDisplayType.fullScreen,
          priority: 300,
          isActive: true,
          title: (_) => 'Restarting the panel',
        ),
      );

      await pumpRenderer(tester);

      final layout = tester.widget<OverlayCardLayout>(
        find.byType(OverlayCardLayout),
      );

      expect(layout.fullScreen, isTrue);

      await tester.tapAt(const Offset(4, 4));
      expect(pageTaps, 0);
    });
  });

  testWidgets('a layout that stays up takes the new size class after a '
      'resize', (tester) async {
    final screen = locator<ScreenService>();

    // The screen service reads the window in physical px at DPR 2.
    await _pump(
      tester,
      OverlayCardLayout(
        title: 'Reconnecting to the gateway',
        message: 'Controls are paused.',
        icon: MdiIcons.refresh,
        scheme: OverlayColorScheme.warning,
        actions: [_action('Try again')],
      ),
      size: const Size(800, 480),
    );
    await tester.pump();

    final before = screen.sizeClass;
    expect(before, ScreenSizeClass.compact);
    expect(
      tester.getSize(find.byType(OverlayIconCircle)).width,
      OverlayMetrics.iconCircleFor(before),
    );

    tester.view.physicalSize = const Size(1920, 1080);
    await tester.pump();

    final after = screen.sizeClass;
    expect(after, isNot(before));
    expect(
      tester.getSize(find.byType(OverlayIconCircle)).width,
      OverlayMetrics.iconCircleFor(after),
    );
  });
}
