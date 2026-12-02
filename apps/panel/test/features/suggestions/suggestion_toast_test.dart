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
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

class _Suggestion implements AppSuggestion {
  _Suggestion({this.isWarning = false});

  @override
  String get id => 'evening';

  @override
  String get title => 'It is getting dark';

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
}

class _Provider implements SuggestionProvider {
  final tapped = <String>[];
  final dismissed = <String>[];

  @override
  String get providerId => 'test';

  @override
  void onSuggestionTapped(AppSuggestion suggestion) => tapped.add(suggestion.id);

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
}
