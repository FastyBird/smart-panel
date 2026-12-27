import 'dart:async';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/app/routes.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/core/widgets/icon_container.dart';
import 'package:fastybird_smart_panel/modules/dashboard/export.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:fastybird_smart_panel/features/suggestions/presentation/suggestion_toast.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/buddy_chat_page.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/buddy_parts.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/voice_activation_indicator.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/deck/types/swipe_event.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

/// Dashboard screen that uses the new Deck navigation system.
///
/// The deck consists of:
/// - One system view at index 0 (Room/Master/Entry based on display role)
/// - Dashboard pages at index 1+ (user-configured pages)
///
/// Navigation starts at the deck's startIndex which is determined by:
/// - homeMode=auto → system view (index 0)
/// - homeMode=explicit → the specified homePageId
class DeckDashboardScreen extends StatefulWidget {
  const DeckDashboardScreen({super.key});

  @override
  State<DeckDashboardScreen> createState() => _DeckDashboardScreenState();
}

class _DeckDashboardScreenState extends State<DeckDashboardScreen>
    with SingleTickerProviderStateMixin {
  final DashboardService _dashboardService = locator<DashboardService>();
  final EventBus _eventBus = locator<EventBus>();

  PageController? _pageController;
  int _currentIndex = 0;
  bool _initialized = false;

  /// Whether the deck shown is a signage board (no PageView).
  bool _isSignage = false;
  bool _swipeBlocked = false;
  bool _isCrossfading = false;
  bool _openingSettings = false;
  /// Preserves the PageView element when it is re-parented between
  /// Column (portrait) and Row (landscape) on orientation change.
  final _pageViewKey = GlobalKey();

  late final AnimationController _fadeController;

  StreamSubscription<NavigateToDeckItemEvent>? _deckNavigateSubscription;
  StreamSubscription<PageSwipeBlockEvent>? _swipeBlockSubscription;

  @override
  void initState() {
    super.initState();
    _fadeController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 150),
      value: 1.0,
    );
    // Listen for deck navigation events
    _deckNavigateSubscription =
        _eventBus.on<NavigateToDeckItemEvent>().listen(_onNavigateToDeckItem);
    // Listen for swipe block events (from interactive widgets like dials)
    _swipeBlockSubscription =
        _eventBus.on<PageSwipeBlockEvent>().listen(_onSwipeBlockEvent);

  }

  void _onSwipeBlockEvent(PageSwipeBlockEvent event) {
    if (!mounted) return;
    setState(() {
      _swipeBlocked = event.blocked;
    });
  }

  @override
  void dispose() {
    _deckNavigateSubscription?.cancel();
    _swipeBlockSubscription?.cancel();
    _fadeController.dispose();
    _pageController?.dispose();
    super.dispose();
  }

  void _onNavigateToDeckItem(NavigateToDeckItemEvent event) {
    if (!mounted) return;

    final deckService = context.read<DeckService>();
    final index = deckService.indexOfItem(event.itemId);

    if (index >= 0 && _pageController?.hasClients == true) {
      _navigateToIndex(index);
    }
  }

  void _updateTrackedItem(DeckService deckService, int index) {
    final items = deckService.items;
    if (index >= 0 && index < items.length) {
      final item = items[index];
      _dashboardService.setCurrentPageId(item.id);
    }
  }

  /// Navigates to [index] using crossfade for distant jumps (> 1 page)
  /// and slide animation for adjacent pages.
  void _navigateToIndex(int index) {
    if (_pageController?.hasClients != true || _isCrossfading) return;

    final distance = (index - _currentIndex).abs();

    if (distance <= 1) {
      // Adjacent page: use normal slide animation
      _pageController?.animateToPage(
        index,
        duration: const Duration(milliseconds: DeckConstants.pageAnimationMs),
        curve: Curves.easeInOut,
      );
    } else {
      // Distant jump: crossfade (fade out → jump → fade in)
      _crossfadeToPage(index);
    }
  }

  Future<void> _crossfadeToPage(int index) async {
    if (_isCrossfading) return;
    _isCrossfading = true;
    final controller = _pageController;

    // Fade out
    await _fadeController.reverse();

    // The deck may have changed meanwhile (the display became a signage
    // board, and maybe stopped being one): give up, and leave the page view
    // visible.
    if (!mounted) {
      _isCrossfading = false;
      return;
    }
    if (_pageController != controller || _pageController?.hasClients != true) {
      // A page view built meanwhile has swiping off: turn it back on.
      setState(() {
        _isCrossfading = false;
      });
      _fadeController.value = 1.0;
      return;
    }

    // Jump instantly (no intermediate onPageChanged events)
    _pageController?.jumpToPage(index);

    // Explicitly update state — jumpToPage may not trigger onPageChanged
    // when the PageView is invisible (opacity 0 during crossfade).
    if (mounted && _currentIndex != index) {
      final deckService = context.read<DeckService>();
      setState(() {
        _currentIndex = index;
      });
      _updateTrackedItem(deckService, index);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          _fireDeckPageActivatedEvent(deckService, index);
        }
      });
    }

    // Fade in
    await _fadeController.forward();

    // Must use setState so the PageView rebuilds with normal physics
    // (replacing NeverScrollableScrollPhysics that blocks swipe).
    if (mounted) {
      setState(() {
        _isCrossfading = false;
      });
    } else {
      _isCrossfading = false;
    }
  }

  /// Opens Settings from the gear, "All pages" or the pull handle (spec §6).
  /// A second tap while it opens does nothing.
  Future<void> _openSettings() async {
    if (_openingSettings) return;
    _openingSettings = true;

    try {
      await Navigator.of(context).pushNamed(AppRouteNames.settings);
    } finally {
      _openingSettings = false;
    }
  }

  void _showAllPages(BuildContext context) => showMoreSheet(
    context,
    currentIndex: _currentIndex,
    onNavigateToIndex: _navigateToIndex,
    onOpenSettings: _openSettings,
  );

  void _fireDeckPageActivatedEvent(DeckService deckService, int index) {
    final items = deckService.items;
    if (index >= 0 && index < items.length) {
      final item = items[index];

      // Clear mode notifier before firing event so stale config from the
      // previous domain is never visible while the new domain is loading.
      try {
        locator<BottomNavModeNotifier>().clear();
      } catch (e) {
        if (kDebugMode) {
          debugPrint('[Deck] Failed to clear BottomNavModeNotifier: $e');
        }
      }

      // Update security overlay: suppress when viewing the security page
      try {
        locator<SecurityOverlayController>()
            .setOnSecurityScreen(item is SecurityViewItem);
      } catch (e) {
        if (kDebugMode) {
          debugPrint('[Deck] Failed to update SecurityOverlayController: $e');
        }
      }

      _eventBus.fire(DeckPageActivatedEvent(itemId: item.id, item: item));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<DeckService>(
      builder: (context, deckService, _) {
        // Show loading while deck is being built
        if (!deckService.isInitialized) {
          return Scaffold(
            body: Center(
              child: CircularProgressIndicator(
                color: Theme.of(context).accent.text,
              ),
            ),
          );
        }

        // Show empty state if no items
        if (deckService.items.isEmpty) {
          return _buildEmptyState(context);
        }

        // Initialize PageController on first build
        if (!_initialized) {
          final startIndex = deckService.startIndex;
          _pageController = PageController(initialPage: startIndex);
          _currentIndex = startIndex;
          _isSignage = deckService.isSignage;
          _initialized = true;
          _updateTrackedItem(deckService, startIndex);
          // Fire initial page activation event after first frame
          WidgetsBinding.instance.addPostFrameCallback((_) {
            _fireDeckPageActivatedEvent(deckService, startIndex);
          });
        }

        // Entering or leaving signage swaps the whole deck: it starts afresh
        // at its start page with a new page controller, and that page is
        // announced (a Security page that went away no longer holds back
        // security alerts).
        if (deckService.isSignage != _isSignage) {
          final startIndex = deckService.startIndex;
          final previous = _pageController;
          _pageController = PageController(initialPage: startIndex);
          _currentIndex = startIndex;
          _isSignage = deckService.isSignage;
          _updateTrackedItem(deckService, startIndex);
          // A crossfade under way belongs to the old deck: cancel it (its
          // fade-out never completes), so the new deck navigates at once.
          _isCrossfading = false;
          _fadeController.value = 1.0;
          WidgetsBinding.instance.addPostFrameCallback((_) {
            previous?.dispose();
            if (mounted) {
              _fireDeckPageActivatedEvent(deckService, _currentIndex);
            }
          });
        }

        // Build widgets for each deck item
        final widgets = deckService.items
            .map((item) => buildDeckItemWidget(item))
            .toList();

        // Clamp current index to valid range (handles both negative and overflow)
        final maxIndex = widgets.length - 1;
        final clampedIndex = _currentIndex.clamp(0, maxIndex);
        if (_currentIndex != clampedIndex) {
          _currentIndex = clampedIndex;
          _updateTrackedItem(deckService, _currentIndex);
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (_pageController?.hasClients == true) {
              _pageController?.jumpToPage(_currentIndex);
            }
          });
        }

        // A signage board stands alone: no bar or dock, no pull handle, no
        // Buddy or suggestions. Settings stay a swipe down away.
        if (deckService.isSignage) {
          return Scaffold(body: widgets[_currentIndex]);
        }

        return Scaffold(
          body: Stack(
            children: [
              OrientationBuilder(
                builder: (context, orientation) {
                  final isPortrait = orientation == Orientation.portrait;

                  // GlobalKey on the FadeTransition preserves the PageView element
                  // when it is re-parented between Column ↔ Row on orientation
                  // change, so the ScrollPosition (and current page) is kept.
                  final pageView = FadeTransition(
                    key: _pageViewKey,
                    opacity: _fadeController,
                    child: PageView.builder(
                      controller: _pageController,
                      physics: _swipeBlocked || _isCrossfading
                          ? const NeverScrollableScrollPhysics()
                          : null,
                      onPageChanged: (index) {
                        setState(() {
                          _currentIndex = index;
                        });
                        _updateTrackedItem(deckService, index);
                        // Delay event firing to after the frame is rendered,
                        // so domain view listeners are fully ready to receive it
                        WidgetsBinding.instance.addPostFrameCallback((_) {
                          if (mounted) {
                            _fireDeckPageActivatedEvent(deckService, index);
                          }
                        });
                      },
                      itemCount: widgets.length,
                      itemBuilder: (context, index) => widgets[index % widgets.length],
                    ),
                  );

                  if (isPortrait) {
                    // Portrait: Column with PageView + Bottom Nav Bar
                    return Column(
                      children: [
                        Expanded(child: pageView),
                        DeckBottomNavBar(
                          currentIndex: _currentIndex,
                          onNavigateToIndex: _navigateToIndex,
                          onMoreTapped: () => _showAllPages(context),
                          onSettingsTapped: _openSettings,
                          onModeTapped: () {
                            final notifier = context.read<BottomNavModeNotifier>();
                            if (notifier.hasConfig) {
                              showModePopup(context, notifier.config!);
                            }
                          },
                        ),
                      ],
                    );
                  } else {
                    // Landscape: Side dock + PageView + mode chip overlay
                    return Row(
                      children: [
                        DeckSideDock(
                          currentIndex: _currentIndex,
                          onNavigateToIndex: _navigateToIndex,
                          onMoreTapped: () => _showAllPages(context),
                          onSettingsTapped: _openSettings,
                        ),
                        Expanded(child: pageView),
                      ],
                    );
                  }
                },
              ),

              // The pull handle at the top edge opens Settings when pulled; a
              // swipe down anywhere still does too. It takes no taps, so the
              // header under it keeps working.
              Positioned(
                top: 0,
                left: 0,
                right: 0,
                child: Center(
                  child: DeckPullHandle(
                    label: AppLocalizations.of(context)!.deck_open_settings,
                    onOpen: _openSettings,
                  ),
                ),
              ),

              // Suggestion toast notification
              const SuggestionToast(),

              // Wake word indicator
              Positioned(
                left: 0,
                right: 0,
                top: AppSpacings.scale(
                  SuggestionCardMetrics.pagePaddingFor(
                    locator<ScreenService>().sizeClass,
                  ),
                ),
                child: Center(
                  child: Builder(
                    builder: (context) {
                      try {
                        final voiceActivationService = locator<VoiceActivationService>();

                        return VoiceActivationIndicator(
                          voiceActivationService: voiceActivationService,
                        );
                      } catch (_) {
                        return const SizedBox.shrink();
                      }
                    },
                  ),
                ),
              ),

              // The Buddy button, at the bottom end beside the suggestion
              // card, above the bar in portrait.
              Positioned(
                right: AppSpacings.scale(
                  2 * SuggestionCardMetrics.pagePaddingFor(
                    locator<ScreenService>().sizeClass,
                  ),
                ),
                bottom: AppSpacings.scale(
                  (MediaQuery.orientationOf(context) == Orientation.portrait
                          ? DeckNavMetrics.barHeightFor(
                              locator<ScreenService>().sizeClass,
                              square: locator<ScreenService>().isSquare,
                            )
                          : 0) +
                      2 *
                          SuggestionCardMetrics.pagePaddingFor(
                            locator<ScreenService>().sizeClass,
                          ),
                ),
                child: BuddyButton(
                  onTap: () {
                    Navigator.of(context).push(
                      MaterialPageRoute(builder: (_) => const BuddyChatPage()),
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildEmptyState(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final warningColor = isDark ? AppColorsDark.warning : AppColorsLight.warning;

    return Scaffold(
      body: Center(
        child: Padding(
          padding: AppSpacings.paddingXl,
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            spacing: AppSpacings.pMd,
            children: [
              IconContainer(
                screenService: locator<ScreenService>(),
                icon: MdiIcons.alertCircleOutline,
                color: warningColor,
                isLandscape: locator<ScreenService>().isLandscape,
              ),
              Text(
                AppLocalizations.of(context)!.deck_empty_title,
                style: TextStyle(
                  fontSize: AppFontSize.large,
                  fontWeight: FontWeight.w600,
                  color:
                      isDark ? AppTextColorDark.primary : AppTextColorLight.primary,
                ),
                textAlign: TextAlign.center,
              ),
              Text(
                AppLocalizations.of(context)!.deck_empty_description,
                style: TextStyle(
                  fontSize: AppFontSize.base,
                  color: isDark
                      ? AppTextColorDark.secondary
                      : AppTextColorLight.secondary,
                ),
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
