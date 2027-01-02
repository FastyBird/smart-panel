import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_notification_service.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/service.dart';
import 'package:fastybird_smart_panel/modules/dashboard/service.dart';
import 'package:fastybird_smart_panel/modules/deck/mappers/system_view.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/deck.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_side_dock.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/services/deck_service.dart';
import 'package:fastybird_smart_panel/modules/deck/types/navigate_event.dart';
import 'package:fastybird_smart_panel/modules/deck/types/system_view_type.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';

/// A deck that turns into a signage board and back.
class _Deck extends ChangeNotifier implements DeckService {
  _Deck(this.items);

  @override
  List<DeckItem> items;

  @override
  bool isSignage = false;

  void become(List<DeckItem> next, {required bool signage}) {
    items = next;
    isSignage = signage;
    notifyListeners();
  }

  @override
  bool get isInitialized => true;

  @override
  int startIndex = 0;

  @override
  int indexOfItem(String id) => items.indexWhere((item) => item.id == id);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Dashboard extends ChangeNotifier implements DashboardService {
  /// The page the deck says is shown.
  String? pageId;

  @override
  void setCurrentPageId(String? pageId) => this.pageId = pageId;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Buddy extends ChangeNotifier implements BuddyService {
  @override
  bool get isModuleEnabled => false;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Remembers what the deck last said about the Security page.
class _Security extends SecurityOverlayController {
  bool? onScreen;

  @override
  void setOnSecurityScreen(bool onScreen) {
    this.onScreen = onScreen;
    super.setOnSecurityScreen(onScreen);
  }
}

const _views = [
  SystemViewItem(id: 'room', viewType: SystemViewType.room, title: 'Room'),
  SystemViewItem(id: 'master', viewType: SystemViewType.master, title: 'Home'),
  SystemViewItem(id: 'entry', viewType: SystemViewType.entry, title: 'Door'),
];

const _board = [
  SystemViewItem(
    id: 'board',
    viewType: SystemViewType.signageInfoPanel,
    title: 'Board',
  ),
];

void main() {
  late _Deck deck;
  late _Security security;
  late EventBus events;
  late _Dashboard dashboard;

  setUp(() async {
    await locator.reset();
    locator
      ..registerSingleton<ScreenService>(
        ScreenService(screenWidth: 1280, screenHeight: 800, pixelRatio: 2),
      )
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      )
      ..registerSingleton<EventBus>(events = EventBus())
      ..registerSingleton<DashboardService>(dashboard = _Dashboard())
      ..registerSingleton<SuggestionNotificationService>(
        SuggestionNotificationService(),
      )
      ..registerSingleton<BottomNavModeNotifier>(BottomNavModeNotifier())
      ..registerSingleton<SecurityOverlayController>(security = _Security());

    for (final view in [..._views, ..._board]) {
      systemViewWidgetMappers[view.viewType] = (item) =>
          Center(child: Text('page ${item.title}'));
    }
    deck = _Deck(List.of(_views));
  });

  tearDown(() => locator.reset());

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1280, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<DeckService>.value(value: deck),
          ChangeNotifierProvider<BottomNavModeNotifier>.value(
            value: locator<BottomNavModeNotifier>(),
          ),
          ChangeNotifierProvider<BuddyService>.value(value: _Buddy()),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: const Locale('en'),
          home: const DeckDashboardScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('only the selected page runs during a swipe', (tester) async {
    await pump(tester);
    final pages = find.byType(PageView);
    final swipe = await tester.startGesture(tester.getCenter(pages));
    final width = tester.getSize(pages).width;
    bool running(String title) => TickerMode.getValuesNotifier(
      tester.element(find.text('page $title')),
    ).value.enabled;
    await swipe.moveBy(const Offset(-30, 0));
    await swipe.moveBy(Offset(-width * 0.25, 0));
    await tester.pump();
    expect(running('Room'), isTrue);
    expect(running('Home'), isFalse);
    await swipe.moveBy(Offset(-width * 0.5, 0));
    await tester.pump();
    expect(running('Room'), isFalse);
    expect(running('Home'), isTrue);
    await swipe.up();
    await tester.pumpAndSettle();
  });

  testWidgets('the board is announced, so a Security page that went away '
      'no longer holds back alerts', (tester) async {
    await pump(tester);

    // The Security page was open.
    security.setOnSecurityScreen(true);

    deck.become(List.of(_board), signage: true);
    await tester.pumpAndSettle();

    expect(find.text('page Board'), findsOneWidget);
    expect(security.onScreen, isFalse);
  });

  testWidgets('a jump under way when the board comes leaves the deck working', (
    tester,
  ) async {
    await pump(tester);

    // A distant page: the deck fades out, jumps, fades in.
    events.fire(NavigateToDeckItemEvent('entry'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    deck.become(List.of(_board), signage: true);
    await tester.pumpAndSettle();
    expect(find.text('page Board'), findsOneWidget);

    deck.become(List.of(_views), signage: false);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);

    events.fire(NavigateToDeckItemEvent('entry'));
    await tester.pumpAndSettle();
    expect(find.text('page Door'), findsOneWidget);
    final fade = tester.widget<FadeTransition>(
      find
          .ancestor(
            of: find.byType(PageView),
            matching: find.byType(FadeTransition),
          )
          .first,
    );
    expect(fade.opacity.value, 1);
  });

  testWidgets('a jump under way is dropped when the deck changes and back', (
    tester,
  ) async {
    await pump(tester);

    events.fire(NavigateToDeckItemEvent('entry'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    // A board for a moment, then the deck again, all within the fade.
    deck.become(List.of(_board), signage: true);
    await tester.pump();
    deck.become(List.of(_views), signage: false);
    await tester.pumpAndSettle();

    expect(find.text('page Room'), findsOneWidget);
    expect(find.text('page Door'), findsNothing);
    expect(dashboard.pageId, 'room');

    // Swiping works again.
    final swipe = await tester.startGesture(
      tester.getCenter(find.byType(PageView)),
    );
    for (var step = 0; step < 20; step++) {
      await swipe.moveBy(const Offset(-40, 0));
      await tester.pump(const Duration(milliseconds: 16));
    }
    await swipe.up();
    await tester.pumpAndSettle();
    expect(find.text('page Home'), findsOneWidget);
  });

  testWidgets('the deck back from a quick board navigates at once', (
    tester,
  ) async {
    await pump(tester);

    events.fire(NavigateToDeckItemEvent('entry'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));

    deck.become(List.of(_board), signage: true);
    await tester.pump();
    deck.become(List.of(_views), signage: false);
    await tester.pump();

    // Open Security, say, while the old fade would still run.
    events.fire(NavigateToDeckItemEvent('entry'));
    await tester.pumpAndSettle();

    expect(find.text('page Door'), findsOneWidget);
  });

  testWidgets('back from signage, the deck starts at its start page and the '
      'dock marks it', (tester) async {
    // A home page set on the display: the deck starts at its second page.
    deck.startIndex = 1;
    await pump(tester);

    events.fire(NavigateToDeckItemEvent('entry'));
    await tester.pumpAndSettle();
    expect(find.text('page Door'), findsOneWidget);

    deck
      ..startIndex = 0
      ..become(List.of(_board), signage: true);
    await tester.pumpAndSettle();
    expect(find.text('page Board'), findsOneWidget);
    expect(dashboard.pageId, 'board');

    deck
      ..startIndex = 1
      ..become(List.of(_views), signage: false);
    await tester.pumpAndSettle();
    expect(find.text('page Home'), findsOneWidget);
    expect(find.text('page Door'), findsNothing);
    expect(dashboard.pageId, 'master');
    expect(
      tester.widget<DeckSideDock>(find.byType(DeckSideDock)).currentIndex,
      1,
    );
  });
}
