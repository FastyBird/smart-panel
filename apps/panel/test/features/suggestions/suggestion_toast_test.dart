import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/suggestions/presentation/suggestion_toast.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_notification_service.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_provider.dart';
import 'package:fastybird_smart_panel/features/suggestions/types/suggestion.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_nav_tab.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

class _Suggestion implements AppSuggestion {
  _Suggestion({
    this.isWarning = false,
    this.id = 'evening',
    this.title = 'It is getting dark',
    this.applyFailed = false,
  });

  @override
  final String id;

  @override
  final String title;

  @override
  String get reason => 'Turn on the evening lights?';

  @override
  IconData get icon => MdiIcons.creation;

  @override
  final bool isWarning;

  @override
  bool get isExpired => false;

  @override
  String get actionLabel => 'Turn on';

  @override
  final bool applyFailed;
}

class _Provider implements SuggestionProvider {
  final tapped = <String>[];
  final dismissed = <String>[];

  @override
  String get providerId => 'test';

  @override
  void onSuggestionTapped(AppSuggestion suggestion) =>
      tapped.add(suggestion.id);

  @override
  void onSuggestionDismissed(AppSuggestion suggestion) =>
      dismissed.add(suggestion.id);
}

void main() {
  late SuggestionNotificationService service;
  late _Provider provider;

  setUpAll(() async {
    await locator.reset();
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

  setUp(() {
    service = SuggestionNotificationService();
    provider = _Provider();
    service.registerProvider(provider);

    if (locator.isRegistered<SuggestionNotificationService>()) {
      locator.unregister<SuggestionNotificationService>();
    }
    locator.registerSingleton<SuggestionNotificationService>(service);
  });

  tearDown(() {
    service.dispose();
  });

  Future<void> pump(
    WidgetTester tester, {
    Locale locale = const Locale('en'),
    Size size = const Size(640, 400),
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        themeAnimationDuration: Duration.zero,
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppLocalizations.supportedLocales,
        locale: locale,
        home: const Scaffold(body: Stack(children: [SuggestionToast()])),
      ),
    );
  }

  testWidgets('Dismiss is localised and dismisses with feedback', (
    tester,
  ) async {
    await pump(tester, locale: const Locale('de'));
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    expect(find.text('Dismiss'), findsNothing);
    expect(find.text('Verwerfen'), findsOneWidget);

    await tester.tap(find.text('Verwerfen'));
    await tester.pumpAndSettle();

    expect(provider.dismissed, ['evening']);
    expect(service.hasNotification, isFalse);
  });

  testWidgets('the action accepts the suggestion', (tester) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    await tester.tap(find.text('Turn on'));
    await tester.pumpAndSettle();

    expect(provider.tapped, ['evening']);
  });

  testWidgets('a horizontal swipe dismisses it', (tester) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    await tester.fling(
      find.byType(SuggestionCard),
      const Offset(-400, 0),
      1000,
    );
    await tester.pumpAndSettle();

    expect(provider.dismissed, ['evening']);
  });

  testWidgets('sits at the bottom start, clear of the dock and the Buddy '
      'button', (tester) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    final card = tester.getRect(find.byType(SuggestionCard));
    // The screen service follows the test window.
    final sizeClass = locator<ScreenService>().sizeClass;
    final pad = SuggestionCardMetrics.pagePaddingFor(sizeClass);

    // Landscape: no deck bar under it, and it starts past the dock so it
    // does not cover the dock's lower controls.
    final dockEnd =
        DeckNavMetrics.dockInsetFor(sizeClass) +
        DeckNavMetrics.dockWidthFor(sizeClass);
    expect(card.bottom, closeTo(400 - 2 * pad, 0.5));
    expect(card.left, closeTo(dockEnd + 2 * pad, 0.5));
    expect(
      card.right,
      lessThanOrEqualTo(640 - 2 * pad - SuggestionCardMetrics.buddyClearance),
    );
    expect(card.width, lessThanOrEqualTo(SuggestionCardMetrics.maxWidth));

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('in portrait it starts at the page edge, above the bar', (
    tester,
  ) async {
    await pump(tester, size: const Size(400, 640));
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    final card = tester.getRect(find.byType(SuggestionCard));
    final screen = locator<ScreenService>();
    final sizeClass = screen.sizeClass;
    final pad = SuggestionCardMetrics.pagePaddingFor(sizeClass);
    final bar = DeckNavMetrics.barHeightFor(sizeClass, square: screen.isSquare);

    expect(card.left, closeTo(2 * pad, 0.5));
    expect(card.bottom, closeTo(640 - bar - 2 * pad, 0.5));

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('on a wide landscape screen the actions sit beside the text', (
    tester,
  ) async {
    await pump(tester, size: const Size(1280, 800));
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    final title = tester.getRect(find.text('It is getting dark'));
    final accept = tester.getRect(find.text('Turn on'));

    expect(accept.left, greaterThan(title.right));
    expect(accept.top, lessThan(title.bottom));

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('with large system text the actions go under the text instead '
      'of overflowing the card', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    await pump(tester, size: const Size(1280, 800));
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);

    final card = tester.getRect(find.byType(SuggestionCard));
    final title = tester.getRect(find.text('It is getting dark'));
    final dismiss = tester.getRect(find.text('Dismiss'));
    final accept = tester.getRect(find.text('Turn on'));

    // Stacked: the suggestion keeps the card's width, both actions under it.
    expect(dismiss.top, greaterThanOrEqualTo(title.bottom));
    expect(accept.top, greaterThanOrEqualTo(title.bottom));
    expect(accept.right, lessThanOrEqualTo(card.right));

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('a card on its way out does not act on the next suggestion', (
    tester,
  ) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    // It times out, and the next suggestion arrives while it slides away.
    service.dismissCurrent(sendFeedback: false);
    await tester.pump(const Duration(milliseconds: 100));
    service.enqueue(
      _Suggestion(id: 'garage', title: 'The garage door is open'),
      providerId: 'test',
    );
    await tester.pump();

    expect(find.text('It is getting dark'), findsOneWidget);
    await tester.tap(find.text('Turn on'), warnIfMissed: false);
    await tester.tap(find.text('Dismiss'), warnIfMissed: false);
    await tester.pump();

    expect(provider.tapped, isEmpty);
    expect(provider.dismissed, isEmpty);
    expect(service.current?.id, 'garage');

    await tester.pumpAndSettle();
    expect(find.text('The garage door is open'), findsOneWidget);

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('with very large text the buttons grow and take the full '
      'width instead of cutting their labels', (tester) async {
    const scale = 3.5;
    tester.platformDispatcher.textScaleFactorTestValue = scale;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    await pump(tester, size: const Size(400, 640));
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);

    for (final label in ['Dismiss', 'Turn on']) {
      final text = find.text(label);
      final paragraph = tester.renderObject<RenderParagraph>(text);
      final button = tester.getRect(
        find.ancestor(of: text, matching: find.byType(InkWell)),
      );

      // Not cut short, and as tall as the scaled text.
      expect(paragraph.didExceedMaxLines, isFalse, reason: label);
      expect(
        tester.getSize(text).height,
        greaterThanOrEqualTo(
          AppSpacings.scale(SuggestionCardMetrics.text) * scale,
        ),
        reason: label,
      );
      expect(button.contains(tester.getRect(text).center), isTrue);
    }

    // One above the other.
    expect(
      tester.getRect(find.text('Turn on')).top,
      greaterThan(tester.getRect(find.text('Dismiss')).bottom),
    );

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('a card whose suggestion the service already moved past '
      'does not act on the next one', (tester) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();
    service.enqueue(
      _Suggestion(id: 'garage', title: 'The garage door is open'),
      providerId: 'test',
    );

    // The callbacks of the card that rendered "evening".
    final card = tester.widget<SuggestionCard>(find.byType(SuggestionCard));

    // It times out; the queued one becomes current before a rebuild.
    service.dismissCurrent(sendFeedback: false);
    expect(service.current?.id, 'garage');

    card.onAccept();
    card.onDismiss();

    expect(provider.tapped, isEmpty);
    expect(provider.dismissed, isEmpty);
    expect(service.current?.id, 'garage');

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('a swipe that completes after the toast moved on keeps the '
      'next suggestion shown', (tester) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();
    service.enqueue(
      _Suggestion(id: 'garage', title: 'The garage door is open'),
      providerId: 'test',
    );

    final swiped = tester.widget<Dismissible>(find.byType(Dismissible));

    // It times out and the queued one is stored before the rebuild; then
    // the old card's swipe completes.
    service.dismissCurrent(sendFeedback: false);
    swiped.onDismissed!(DismissDirection.endToStart);
    await tester.pumpAndSettle();

    expect(provider.dismissed, isEmpty);
    expect(service.current?.id, 'garage');
    expect(find.text('The garage door is open'), findsOneWidget);

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('a leaving card lets taps through to the page under it', (
    tester,
  ) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    service.dismissCurrent(sendFeedback: false);
    await tester.pump();

    final guard = tester.widget<IgnorePointer>(
      find
          .ancestor(
            of: find.byType(Dismissible),
            matching: find.byType(IgnorePointer),
          )
          .first,
    );
    expect(guard.ignoring, isTrue);

    await tester.pumpAndSettle();
  });

  testWidgets('a swiped card leaves the tree at once, so a rebuild during '
      'the exit does not keep a dismissed Dismissible', (tester) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    await tester.fling(
      find.byType(SuggestionCard),
      const Offset(-400, 0),
      1000,
    );
    // Until the swipe and its resize finish; the toast would now slide out.
    for (var i = 0; i < 40 && provider.dismissed.isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 20));
    }
    expect(provider.dismissed, ['evening']);

    // The screen changes while it would still be leaving.
    tester.view.physicalSize = const Size(660, 400);
    await tester.pump();

    expect(tester.takeException(), isNull);
    expect(find.byType(Dismissible), findsNothing);

    await tester.pumpAndSettle();
  });

  testWidgets('on the 240 square with very large text the card stays on '
      'screen and scrolls', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 3.5;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);

    await pump(tester, size: const Size(240, 240));
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);

    final card = tester.getRect(find.byType(SuggestionCard));
    final title = tester.getRect(find.text('It is getting dark'));

    expect(card.top, greaterThanOrEqualTo(0));
    expect(card.bottom, lessThanOrEqualTo(240));
    expect(title.top, greaterThanOrEqualTo(card.top));
    expect(
      find.descendant(
        of: find.byType(SuggestionCard),
        matching: find.byType(SingleChildScrollView),
      ),
      findsOneWidget,
    );

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('the card takes the theme text style outside a Scaffold', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: const [
          AppLocalizations.delegate,
          GlobalMaterialLocalizations.delegate,
          GlobalWidgetsLocalizations.delegate,
          GlobalCupertinoLocalizations.delegate,
        ],
        supportedLocales: AppLocalizations.supportedLocales,
        locale: const Locale('en'),
        home: Center(
          child: SuggestionCard(
            suggestion: _Suggestion(),
            onAccept: () {},
            onDismiss: () {},
          ),
        ),
      ),
    );

    // Without a Material the text falls back to the debug style with a
    // yellow double underline.
    final style = DefaultTextStyle.of(
      tester.element(find.text('It is getting dark')),
    ).style;

    expect(style.decoration, isNot(TextDecoration.underline));
    expect(
      find.ancestor(
        of: find.text('It is getting dark'),
        matching: find.descendant(
          of: find.byType(SuggestionCard),
          matching: find.byType(Material),
        ),
      ),
      findsWidgets,
    );
  });

  testWidgets('a warning suggestion keeps the shape with a warning outline', (
    tester,
  ) async {
    await pump(tester);
    service.enqueue(_Suggestion(isWarning: true), providerId: 'test');
    await tester.pumpAndSettle();

    final decoration = tester
        .widgetList<Container>(
          find.descendant(
            of: find.byType(SuggestionCard),
            matching: find.byType(Container),
          ),
        )
        .map((c) => c.decoration)
        .whereType<BoxDecoration>()
        .first;

    expect(
      (decoration.border! as Border).top.color,
      AppStatusPalette.of(Brightness.light, AppStatus.warning).border,
    );
    expect(
      tester.widget<Icon>(find.byIcon(MdiIcons.creation)).color,
      AppStatusPalette.of(Brightness.light, AppStatus.warning).text,
    );

    service.dismissCurrent(sendFeedback: false);
    await tester.pumpAndSettle();
  });

  testWidgets('a suggestion that could not be applied comes back, says so '
      'and tries again', (tester) async {
    await pump(tester);
    service.enqueue(_Suggestion(), providerId: 'test');
    await tester.pumpAndSettle();

    await tester.tap(find.text('Turn on'));
    // The provider learns it failed while the card slides out.
    service.enqueue(_Suggestion(applyFailed: true), providerId: 'test');
    await tester.pumpAndSettle();

    expect(find.text('It is getting dark'), findsOneWidget);
    expect(find.text('Turn on the evening lights?'), findsNothing);
    expect(find.text('Couldn’t apply it'), findsOneWidget);
    expect(find.text('Dismiss'), findsOneWidget);

    final decoration = tester
        .widgetList<Container>(
          find.descendant(
            of: find.byType(SuggestionCard),
            matching: find.byType(Container),
          ),
        )
        .map((c) => c.decoration)
        .whereType<BoxDecoration>()
        .first;

    expect(
      (decoration.border! as Border).top.color,
      AppStatusPalette.of(Brightness.light, AppStatus.warning).border,
    );

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();

    expect(provider.tapped, ['evening', 'evening']);
  });
}
