import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_home.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/room_domain_classifier.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/pages/view.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_result.dart';
import 'package:fastybird_smart_panel/modules/deck/services/system_views_builder.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/spaces/views/spaces/view.dart';

/// Input parameters for deck building.
class DeckBuildInput {
  /// The display configuration.
  final DisplayModel display;
  final DisplaysModuleDataSnapshotHome? scopedHome;

  /// The space the display is assigned to (or null if unassigned). The
  /// space's type decides which system-view builder runs.
  final SpaceView? space;

  /// Available dashboard pages (already filtered for this display).
  final List<DashboardPageView> pages;

  /// Device categories for the room (only needed for ROOM space type).
  /// Used to determine which domain views to create.
  final List<DevicesModuleDeviceCategory> deviceCategories;
  final DomainCounts? scopedCounts;

  /// Number of devices with energy-related channels in the room.
  /// Determined from channel categories (electrical_energy, etc.).
  final int energyDeviceCount;

  /// Number of sensor readings reported by the backend for this room.
  /// When 0 (no sensor roles assigned), the sensors domain is hidden.
  final int sensorReadingsCount;

  /// Configuration counts (null = not yet loaded).
  final int? lightTargetsCount;
  final int? climateTargetsCount;
  final int? coversTargetsCount;
  final int? mediaBindingsCount;

  /// Localized title for room system view.
  final String roomViewTitle;

  /// Localized title for master system view.
  final String masterViewTitle;

  /// Localized title for entry system view.
  final String entryViewTitle;

  /// Localized title for lights domain view.
  final String lightsViewTitle;

  /// Localized title for climate domain view.
  final String climateViewTitle;

  /// Localized title for media domain view.
  final String mediaViewTitle;

  /// Localized title for sensors domain view.
  final String sensorsViewTitle;

  /// Localized title for energy domain view.
  final String energyViewTitle;

  /// Localized title for security view.
  final String securityViewTitle;

  /// Localized title for standalone energy view.
  final String energyScreenTitle;

  /// Whether energy is supported (determined by [EnergyRepository.checkSupport]).
  final bool energySupported;

  const DeckBuildInput({
    required this.display,
    this.scopedCounts,
    this.scopedHome,
    this.space,
    required this.pages,
    this.deviceCategories = const [],
    this.energyDeviceCount = 0,
    this.sensorReadingsCount = 0,
    this.lightTargetsCount,
    this.climateTargetsCount,
    this.coversTargetsCount,
    this.mediaBindingsCount,
    this.roomViewTitle = 'Room',
    this.masterViewTitle = 'Home',
    this.entryViewTitle = 'Entry',
    this.lightsViewTitle = 'Lights',
    this.climateViewTitle = 'Climate',
    this.mediaViewTitle = 'Media',
    this.sensorsViewTitle = 'Sensors',
    this.energyViewTitle = 'Energy',
    this.securityViewTitle = 'Security',
    this.energyScreenTitle = 'Energy',
    this.energySupported = false,
  });
}

/// Builds a navigation deck from display settings and dashboard pages.
///
/// This is a pure function with no side effects.
/// Given the same input, it always produces the same output.
///
/// The deck structure is:
/// - System views: RoomOverview + domain views (for ROOM role) or single view (MASTER/ENTRY)
/// - Dashboard pages (sorted by order)
///
/// Start index determination:
/// - homeMode=auto → start on first system view (index 0)
/// - homeMode=explicit → start on homePageId if found, else fallback to 0
DeckResult buildDeck(DeckBuildInput input) {
  final display = input.display;
  final pages = input.pages;

  // Build system views (includes domain views for ROOM role)
  final systemViewsInput = SystemViewsBuildInput(
    display: display,
    space: input.space,
    scopedCounts: input.scopedCounts,
    deviceCategories: input.deviceCategories,
    energyDeviceCount: input.energyDeviceCount,
    sensorReadingsCount: input.sensorReadingsCount,
    lightTargetsCount: input.lightTargetsCount,
    climateTargetsCount: input.climateTargetsCount,
    coversTargetsCount: input.coversTargetsCount,
    mediaBindingsCount: input.mediaBindingsCount,
    roomViewTitle: input.roomViewTitle,
    masterViewTitle: input.masterViewTitle,
    entryViewTitle: input.entryViewTitle,
    lightsViewTitle: input.lightsViewTitle,
    climateViewTitle: input.climateViewTitle,
    mediaViewTitle: input.mediaViewTitle,
    sensorsViewTitle: input.sensorsViewTitle,
    energyViewTitle: input.energyViewTitle,
  );

  final systemViewsResult = buildSystemViews(systemViewsInput);

  // Build the deck items list
  final List<DeckItem> items = [...systemViewsResult.items];
  final Map<String, int> indexByViewKey = {...systemViewsResult.indexByViewKey};

  // A signage display shows its board alone: no security, energy or
  // dashboard pages to swipe to (docs/display-ui-design-spec.md §9).
  if (input.space?.isSignage ?? false) {
    return DeckResult(
      items: items,
      startIndex: 0,
      indexByViewKey: indexByViewKey,
      domainCounts: systemViewsResult.domainCounts,
    );
  }

  // Add security view (after domain views, before dashboard pages)
  final securityView = SecurityViewItem(
    id: SecurityViewItem.generateId(),
    title: input.securityViewTitle,
  );
  indexByViewKey['security-view'] = items.length;
  items.add(securityView);

  // Add standalone energy view (after security, before dashboard pages) if
  // energy is supported. For ROOM-space displays that already have an energy
  // domain view (energyDeviceCount > 0), skip it to avoid duplication.
  final isRoomSpace = input.space?.isRoom ?? false;
  final hasEnergyDomainView = isRoomSpace && input.energyDeviceCount > 0;

  if (input.energySupported && !hasEnergyDomainView) {
    final energyView = EnergyViewItem(
      id: EnergyViewItem.generateId(),
      title: input.energyScreenTitle,
    );
    indexByViewKey['energy-view'] = items.length;
    items.add(energyView);
  }

  // Add dashboard pages sorted by order
  final sortedPages = List<DashboardPageView>.from(pages);
  if (input.scopedHome == null) {
    sortedPages.sort((a, b) => a.order.compareTo(b.order));
  }

  for (final page in sortedPages) {
    indexByViewKey['page:${page.id}'] = items.length;
    items.add(DashboardPageItem(id: page.id, pageView: page));
  }

  // Determine start index based on homeMode
  int startIndex = 0;
  bool didFallback = false;
  String? warningMessage;

  if (input.scopedHome case final home?) {
    if (display.homeMode == HomeMode.explicit) {
      final index = home.resolutionMode == 'explicit'
          ? indexByViewKey['page:${home.pageId}']
          : null;
      startIndex = index ?? 0;
      didFallback = index == null;
    }
  } else if (display.homeMode == HomeMode.explicit) {
    final homePageId = display.homePageId ?? display.resolvedHomePageId;
    if (homePageId != null) {
      // Find the page index in the deck
      final pageIndex = items.indexWhere((item) => item.id == homePageId);
      if (pageIndex >= 0) {
        startIndex = pageIndex;
      } else {
        // Page not found, fallback to system view
        didFallback = true;
        warningMessage =
            'Home page "$homePageId" not found in deck. Falling back to system view.';
      }
    } else {
      // No homePageId specified in explicit mode, fallback to system view
      didFallback = true;
      warningMessage =
          'Explicit home mode but no home page specified. Falling back to system view.';
    }
  }
  // For homeMode=auto, startIndex stays at 0 (system view)

  return DeckResult(
    items: items,
    startIndex: startIndex,
    didFallback: didFallback,
    warningMessage: warningMessage,
    indexByViewKey: indexByViewKey,
    domainCounts: systemViewsResult.domainCounts,
  );
}
