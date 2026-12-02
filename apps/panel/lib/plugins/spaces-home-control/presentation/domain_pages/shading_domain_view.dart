// Shading domain view: room-level control for window coverings in a single space.
//
// **Purpose:** One screen per room showing a hero card for the selected cover role
// (primary, blackout, sheer, outdoor) with position %, slider, and quick actions
// (open / stop / close). A role selector below lets the user switch between roles.
// Mode selector (open, daylight, privacy, closed) and a devices bottom sheet are
// available from the header.
//
// **AI / Tooling:** When editing this file, preserve the rendered UI. Do not
// change widget trees, layout parameters, or visual behavior. Section headers
// (e.g. "// DATA MODELS", "// LIFECYCLE") are stable anchors for navigation.
//
// **Data flow:**
// - [SpacesService] provides covers targets and [CoversStateModel] for the room.
// - [DevicesService] provides [WindowCoveringDeviceView] / [WindowCoveringChannelView]
//   used to build [_CoverRoleData], [_CoverDeviceData], and to open device detail.
// - Optimistic UI: [DomainControlStateService] for mode and hero position;
//   [IntentsRepository] notifies when intents complete so pending state can settle.
//
// **Key concepts:**
// - [_CoverRoleData] = one role's targets and position (role target from backend);
//   [_CoverDeviceData] = one device/channel row for the devices sheet.
// - Role position uses [RoleCoversState] from backend (like lights) — the role
//   target stored by backend. When devices are mixed, we show the role target
//   (e.g. 50%), not the device average (e.g. 62.5%).
// - Hero card shows the selected role's position, slider, and quick actions.
//   Role selector below allows switching roles via [_selectedRole].
// - Portrait: hero card + horizontal role selector. Landscape: hero card on right,
//   vertical role selector on left in [LandscapeViewLayout].
//
// **File structure (for humans and AI):**
// Search for the exact section header (e.g. "// DATA MODELS", "// LIFECYCLE")
// to jump to that part of the file. Sections appear in this order:
//
// - **DATA MODELS** — [_CoverRoleData], [_CoverDeviceData].
// - **SHADING DOMAIN VIEW PAGE** — [ShadingDomainViewPage] and state class:
//   - STATE & DEPENDENCIES: _roomId, [_tryLocator], optional services.
//   - CONVERGENCE CHECKERS: [_checkModeConvergence], [_checkHeroPositionConvergence], [_isSpaceIntentLocked].
//   - ROLE & STATE RESOLUTION: [_getEffectiveRoleFromTargets], [_groupTargetsByRole], [_getRolePosition].
//   - LIFECYCLE: initState (services, listeners, fetch), dispose, [_onDataChanged].
//   - DATA BUILDING: [_buildRoleDataList], [_buildDeviceDataList], role/cover type helpers.
//   - INTENT METHODS: [_setRolePosition], [_stopCovers], [_setCoversMode], [_showActionFailed].
//   - HEADER: [_buildHeader].
//   - LANDSCAPE / PORTRAIT LAYOUT: [_buildLandscapeLayout], [_buildPortraitLayout].
//   - ROLE SELECTOR: [_buildRoleSelector].
//   - MODE SELECTOR: [_getCoversModeOptions], popup content builders.
//   - DEVICES BOTTOM SHEET: [_showShadingDevicesSheet], device tile builders.
//   - NAVIGATION: [_openDeviceDetail].
//   - HELPERS: [_getPositionThemeColor], [_getPositionColorFamily], [_computeTargetsHealth], [_getRoleStatusIcon].
//   - EMPTY STATE: [_buildEmptyState].
// - **PRIVATE WIDGETS** — [_ShadingHeroCard].

import 'dart:async';

import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/intent_result/intent_result.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/grouped_covers_room_controls.dart';

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/bottom_sheet_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/right_drawer.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/universal_tile.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_item_drawer.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_item_sheet.dart';
import 'package:fastybird_smart_panel/modules/deck/services/domain_control_state_service.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/window_covering.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/covers_state/covers_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/utils/intent_result_handler.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/views/covers_targets/view.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

// =============================================================================
// DATA MODELS
// =============================================================================

// View models for the shading domain. [_CoverRoleData] groups targets by role;
// [_CoverDeviceData] is one device/channel row for the devices bottom sheet.

/// A target sent to [role] and cached for it: [written] is the cache entry.
typedef _PositionCacheWrite = ({
  CoversTargetRole role,
  RoleCacheEntry? written,
  double position,
});

/// A role's cached targets: those sent and not refused, oldest first
/// ([live]), the entry the first of them replaced ([base]), and every
/// entry this view wrote for them ([owned]). A newer report replaces the
/// cache with an entry not [owned], which a late refusal leaves alone.
class _RoleCacheLedger {
  final List<_PositionCacheWrite> live = [];
  RoleCacheEntry? base;
  final Set<RoleCacheEntry> owned = Set.identity();
}

/// Aggregated data for a group of covers with the same role (primary, blackout, etc.).
class _CoverRoleData {
  final CoversTargetRole role;
  final String name;
  final IconData icon;
  final int deviceCount;
  final int averagePosition;
  final List<CoversTargetView> targets;

  const _CoverRoleData({
    required this.role,
    required this.name,
    required this.icon,
    required this.deviceCount,
    required this.averagePosition,
    required this.targets,
  });
}

/// Represents individual cover device data for UI display.
class _CoverDeviceData {
  final String deviceId;
  final String channelId;
  final String name;
  final String typeName;
  final IconData typeIcon;
  final int position;
  final bool isOnline;

  const _CoverDeviceData({
    required this.deviceId,
    required this.channelId,
    required this.name,
    required this.typeName,
    required this.typeIcon,
    required this.position,
    this.isOnline = true,
  });

  bool get isActive => isOnline && position > 0;
}

// =============================================================================
// SHADING DOMAIN VIEW PAGE
// =============================================================================
// Stateful page for one room's shading. State class: holds [DomainControlStateService]
// for mode and hero, optional services, [_selectedRole]; listens to Spaces, Devices,
// Intents.

class ShadingDomainViewPage extends StatefulWidget {
  final DomainViewItem viewItem;

  const ShadingDomainViewPage({super.key, required this.viewItem});

  @override
  State<ShadingDomainViewPage> createState() => _ShadingDomainViewPageState();
}

class _ShadingDomainViewPageState extends State<ShadingDomainViewPage> {
  final ScreenService _screenService = locator<ScreenService>();

  SpacesService? _spacesService;
  DevicesService? _devicesService;
  EventBus? _eventBus;
  IntentsRepository? _intentsRepository;
  RoleControlStateRepository? _roleControlStateRepository;
  BottomNavModeNotifier? _bottomNavModeNotifier;
  StreamSubscription<DeckPageActivatedEvent>? _pageActivatedSubscription;
  bool _isActivePage = false;
  bool _isLoading = true;
  bool _hasError = false;

  CoversTargetRole? _selectedRole;

  Timer? _heroPositionDebounceTimer;

  /// True while the user is dragging a slider; suppresses listener-driven
  /// [setState] calls so that the optimistic UI value is not overwritten by
  /// stale backend data arriving mid-drag.
  bool _isDragging = false;

  /// Bumped by every hero position change (Open, Close, the slider, a
  /// re-send) and by a role switch: only the latest command's failure
  /// clears the hero's pending position.
  int _heroCommand = 0;

  /// Sends the hero's slider change still waiting in its debounce: a role
  /// switch sends it at once instead of dropping it.
  VoidCallback? _flushHeroPosition;

  /// Per-role pending position for landscape tile icon tap optimistic UI.
  final Map<CoversTargetRole, int> _roleTilePendingPositions = {};
  final Map<CoversTargetRole, Timer> _roleTilePendingTimers = {};

  /// Bumped by every tile toggle of a role: only the latest toggle's
  /// failure clears that role's pending tile position.
  final Map<CoversTargetRole, int> _roleTileCommands = {};

  /// Roles whose tile toggle outlasted its settling window while the
  /// space's intent was still in flight: they keep their target until the
  /// intent ends, then settle.
  final Set<CoversTargetRole> _roleTilesAwaitingIntent = {};

  /// A tile toggle the hero took over when its role was selected: the
  /// toggle's failure clears the hero's position while that hero command
  /// is still the latest.
  final Map<CoversTargetRole, ({int? tileCommand, int heroCommand})>
  _tileHeroHandovers = {};

  /// Each role's cached targets: a refusal or Stop takes theirs back.
  final Map<CoversTargetRole, _RoleCacheLedger> _cacheLedgers = {};

  /// Roles whose tile target settled without their covers reaching it,
  /// with the position they reported then: selecting the role shows the
  /// target as not confirmed in the hero, again after a switch away and
  /// back. A report that reaches it or moves the role elsewhere, or a newer
  /// command for the role, ends it; an update that leaves the role's
  /// position as it was does not.
  final Map<CoversTargetRole, ({int target, int? reported})>
  _roleTileUnconfirmed = {};

  late DomainControlStateService<CoversStateModel> _modeControlStateService;
  late DomainControlStateService<RoleCoversState> _heroControlStateService;

  bool _heroWasSpaceLocked = false;
  bool _modeWasLocked = false;

  /// Whether a read of the intent lock waits for the repository's change.
  bool _intentCheckScheduled = false;

  /// Tracks whether the user has changed a role position since the last mode
  /// intent. When true, the mode is considered overridden even if the backend
  /// still reports [isModeFromIntent] = true.
  bool _modeOverriddenByManualChange = false;

  /// The [lastAppliedAt] timestamp at the moment [_modeOverriddenByManualChange]
  /// was set. Used to distinguish stale backend state from a genuinely new intent.
  DateTime? _lastAppliedAtWhenOverridden;

  Map<CoversTargetRole, List<CoversTargetView>>? _cachedRoleGroups;
  int _cachedTargetsHash = 0;

  static const List<String> _heroControlChannelIds = [
    ShadingConstants.positionChannelId,
  ];

  final ValueNotifier<int> _sheetNotifier = ValueNotifier<int>(0);

  String get _roomId => widget.viewItem.roomId;

  CoversStateModel? get _coversState => _spacesService?.getCoversState(_roomId);

  List<CoversTargetView> get _coversTargets =>
      _spacesService?.getCoversTargetsForSpace(_roomId) ?? [];

  /// Resolved position for a role: locked/optimistic value or backend average.
  int _getRolePosition(
    _CoverRoleData roleData,
    CoversTargetRole? effectiveRole,
  ) {
    if (_heroControlStateService.isLocked(ShadingConstants.positionChannelId)) {
      final desired = _heroControlStateService.getDesiredValue(
        ShadingConstants.positionChannelId,
      );
      if (desired != null && roleData.role == effectiveRole) {
        return desired.round();
      }
    }
    // A tile toggle still settling: the role reads its target everywhere,
    // in the hero too once the role is selected, until it settles or fails.
    final tilePosition = _roleTilePendingPositions[roleData.role];
    if (tilePosition != null) return tilePosition;
    return roleData.averagePosition;
  }

  /// Intent lock checker for [DomainControlStateService]. Targets param unused (space-level lock).
  bool _isSpaceIntentLocked<T>(List<T> _) =>
      _intentsRepository?.isSpaceLocked(_roomId) ?? false;

  // --------------------------------------------------------------------------
  // CONVERGENCE CHECKERS (for DomainControlStateService)
  // --------------------------------------------------------------------------

  bool _checkModeConvergence(
    List<CoversStateModel> targets,
    double desiredValue,
    double tolerance,
  ) {
    if (targets.isEmpty) return true;
    final state = targets.first;
    final desiredModeIndex = desiredValue.toInt();
    if (desiredModeIndex < 0 || desiredModeIndex >= CoversMode.values.length) {
      return true;
    }
    final desiredMode = CoversMode.values[desiredModeIndex];
    final backendMode = state.detectedMode;
    if (backendMode == null) return false;
    return backendMode == desiredMode && state.isModeFromIntent;
  }

  bool _checkHeroPositionConvergence(
    List<RoleCoversState> targets,
    double desiredValue,
    double tolerance,
  ) {
    if (targets.isEmpty) return true;
    final state = targets.first;
    if (state.position == null) return false;
    return (state.position! - desiredValue).abs() <= tolerance;
  }

  // --------------------------------------------------------------------------
  // ROLE & STATE RESOLUTION
  // --------------------------------------------------------------------------

  CoversTargetRole? _getEffectiveRoleFromTargets() {
    if (_selectedRole != null) return _selectedRole;
    final targets = _coversTargets;
    if (targets.isEmpty) return null;
    final groups = _groupTargetsByRole(targets);
    for (final r in CoversTargetRole.values) {
      if (r != CoversTargetRole.hidden && groups.containsKey(r)) return r;
    }
    return null;
  }

  RoleCoversState? _getHeroRoleState() {
    final role = _getEffectiveRoleFromTargets();
    if (role == null) return null;
    final stateRole = _toStateRole(role);
    if (stateRole == null) return null;
    return _coversState?.getRoleState(stateRole);
  }

  String _heroCacheKey(CoversTargetRole role) =>
      RoleControlStateRepository.generateKey(_roomId, 'shading', role.name);

  Map<CoversTargetRole, List<CoversTargetView>> _groupTargetsByRole(
    List<CoversTargetView> targets,
  ) {
    final currentHash = _computeTargetsHash(targets);
    if (_cachedRoleGroups != null && currentHash == _cachedTargetsHash) {
      return _cachedRoleGroups!;
    }
    final result = <CoversTargetRole, List<CoversTargetView>>{};
    for (final target in targets) {
      final role = target.role;
      // Skip targets without a role (not configured) or hidden
      if (role == null || role == CoversTargetRole.hidden) continue;
      result.putIfAbsent(role, () => []).add(target);
    }
    _cachedRoleGroups = result;
    _cachedTargetsHash = currentHash;
    return result;
  }

  int _computeTargetsHash(List<CoversTargetView> targets) {
    int hash = targets.length;
    for (final target in targets) {
      hash =
          hash ^
          target.id.hashCode ^
          target.deviceId.hashCode ^
          (target.role?.hashCode ?? 0);
    }
    return hash;
  }

  void _onControlStateChanged() {
    if (!mounted) return;
    _keepHeroTileOutcome();
    if (_isDragging) return;
    setState(() {});
  }

  /// The tile toggle the hero took over settled without its covers
  /// reaching the target: its role keeps that outcome, as a tile that
  /// settles on its own does, so an update that leaves the role where it
  /// was does not end it.
  void _keepHeroTileOutcome() {
    final role = _getEffectiveRoleFromTargets();
    if (role == null || _roleTileUnconfirmed.containsKey(role)) return;
    final handover = _tileHeroHandovers[role];
    if (handover == null ||
        handover.heroCommand != _heroCommand ||
        handover.tileCommand != _roleTileCommands[role]) {
      return;
    }
    const channelId = ShadingConstants.positionChannelId;
    if (!_heroControlStateService.isMixed(channelId)) return;
    final target = _heroControlStateService
        .getDesiredValue(channelId)
        ?.round();
    if (target == null) return;
    _roleTileUnconfirmed[role] = (
      target: target,
      reported: _roleReportedPosition(role),
    );
  }

  void _onIntentChanged() {
    if (!mounted || _intentCheckScheduled) return;
    // A new command replaces the space's previous local intent: the
    // repository removes that one and notifies before it indexes the new
    // one. Read the lock once the change is done, so that gap does not read
    // as the new command's completion.
    _intentCheckScheduled = true;
    scheduleMicrotask(() {
      _intentCheckScheduled = false;
      _checkIntentUnlock();
    });
  }

  /// A space intent ended: the pending mode and hero position settle.
  void _checkIntentUnlock() {
    if (!mounted) return;
    final intentsRepo = _intentsRepository;
    if (intentsRepo == null) return;

    final isNowLocked = intentsRepo.isSpaceLocked(_roomId);
    final coversState = _coversState;
    final modeTargets = coversState != null
        ? [coversState]
        : <CoversStateModel>[];

    if (_modeWasLocked && !isNowLocked) {
      _modeControlStateService.onIntentCompleted(
        ShadingConstants.modeChannelId,
        modeTargets,
      );
    }

    if (_heroWasSpaceLocked && !isNowLocked) {
      final heroRoleState = _getHeroRoleState();
      final heroTargets = heroRoleState != null
          ? [heroRoleState]
          : <RoleCoversState>[];
      for (final channelId in _heroControlChannelIds) {
        _heroControlStateService.onIntentCompleted(channelId, heroTargets);
      }
    }

    if (_modeWasLocked) _modeWasLocked = isNowLocked;
    if (_heroWasSpaceLocked) _heroWasSpaceLocked = isNowLocked;

    // Tile targets that waited for the intent settle from now.
    if (!isNowLocked && _roleTilesAwaitingIntent.isNotEmpty) {
      final roles = List.of(_roleTilesAwaitingIntent);
      _roleTilesAwaitingIntent.clear();
      roles.forEach(_startTileSettleTimer);
    }
  }

  /// Maps [CoversTargetRole] to [CoversStateRole] for SpacesService API calls.
  CoversStateRole? _toStateRole(CoversTargetRole role) {
    switch (role) {
      case CoversTargetRole.primary:
        return CoversStateRole.primary;
      case CoversTargetRole.blackout:
        return CoversStateRole.blackout;
      case CoversTargetRole.sheer:
        return CoversStateRole.sheer;
      case CoversTargetRole.outdoor:
        return CoversStateRole.outdoor;
      case CoversTargetRole.hidden:
        return CoversStateRole.hidden;
    }
  }

  // --------------------------------------------------------------------------
  // LIFECYCLE
  // --------------------------------------------------------------------------
  // initState: resolve services, add listeners (Spaces, Devices), fetch covers
  // data. dispose: remove listeners.

  /// Resolves optional service from locator; registers listener on success.
  /// Returns null and logs in debug mode if resolution fails.
  T? _tryLocator<T extends Object>(
    String debugLabel, {
    void Function(T)? onSuccess,
  }) {
    try {
      final service = locator<T>();
      onSuccess?.call(service);
      return service;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[ShadingDomainView] Failed to get $debugLabel: $e');
      }
      return null;
    }
  }

  @override
  void initState() {
    super.initState();

    _modeControlStateService = DomainControlStateService<CoversStateModel>(
      channelConfigs: {
        ShadingConstants.modeChannelId: ControlChannelConfig(
          id: ShadingConstants.modeChannelId,
          convergenceChecker: _checkModeConvergence,
          intentLockChecker: _isSpaceIntentLocked,
          settlingWindowMs: ShadingConstants.modeSettlingWindowMs,
          tolerance: 0.0,
        ),
      },
    );
    _modeControlStateService.addListener(_onControlStateChanged);

    _heroControlStateService = DomainControlStateService<RoleCoversState>(
      channelConfigs: {
        ShadingConstants.positionChannelId: ControlChannelConfig(
          id: ShadingConstants.positionChannelId,
          convergenceChecker: _checkHeroPositionConvergence,
          intentLockChecker: _isSpaceIntentLocked,
          settlingWindowMs: ShadingConstants.settlingWindowMs,
          tolerance: ShadingConstants.positionTolerance,
        ),
      },
    );
    _heroControlStateService.addListener(_onControlStateChanged);

    _spacesService = _tryLocator<SpacesService>(
      'SpacesService',
      onSuccess: (s) => s.addListener(_onDataChanged),
    );
    _devicesService = _tryLocator<DevicesService>(
      'DevicesService',
      onSuccess: (s) => s.addListener(_onDataChanged),
    );
    _intentsRepository = _tryLocator<IntentsRepository>(
      'IntentsRepository',
      onSuccess: (s) => s.addListener(_onIntentChanged),
    );
    _eventBus = _tryLocator<EventBus>('EventBus');
    _bottomNavModeNotifier = _tryLocator<BottomNavModeNotifier>(
      'BottomNavModeNotifier',
    );
    _roleControlStateRepository = _tryLocator<RoleControlStateRepository>(
      'RoleControlStateRepository',
    );

    _pageActivatedSubscription = _eventBus?.on<DeckPageActivatedEvent>().listen(
      _onPageActivated,
    );

    // Defer fetch to after initState so inherited widgets (AppLocalizations,
    // Theme) are accessible when data is already cached and the method runs
    // synchronously through _registerModeConfig.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _fetchCoversData();
    });
  }

  Future<void> _fetchCoversData() async {
    try {
      // Check if data is already available (cached) before fetching
      final existingTargets = _coversTargets;
      final existingState = _coversState;

      // Only fetch if data is not already available
      if (existingTargets.isEmpty || existingState == null) {
        // Fetch covers targets and state in parallel
        await Future.wait([
          _spacesService?.fetchCoversTargetsForSpace(_roomId) ?? Future.value(),
          _spacesService?.fetchCoversState(_roomId) ?? Future.value(),
        ]);
      }

      if (mounted) {
        setState(() {
          _isLoading = false;
          _hasError = false;
        });
        _registerModeConfig();
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[ShadingDomainView] Failed to fetch covers data: $e');
      }
      if (mounted) {
        setState(() {
          _isLoading = false;
          _hasError = true;
        });
      }
    }
  }

  /// Retry loading data after an error.
  Future<void> _retryLoad() async {
    setState(() {
      _isLoading = true;
      _hasError = false;
    });
    await _fetchCoversData();
  }

  @override
  void dispose() {
    _heroPositionDebounceTimer?.cancel();
    for (final timer in _roleTilePendingTimers.values) {
      timer.cancel();
    }
    _pageActivatedSubscription?.cancel();
    _spacesService?.removeListener(_onDataChanged);
    _devicesService?.removeListener(_onDataChanged);
    _intentsRepository?.removeListener(_onIntentChanged);
    _modeControlStateService.removeListener(_onControlStateChanged);
    _modeControlStateService.dispose();
    _heroControlStateService.removeListener(_onControlStateChanged);
    _heroControlStateService.dispose();
    _sheetNotifier.dispose();
    super.dispose();
  }

  // --------------------------------------------------------------------------
  // BOTTOM NAV MODE REGISTRATION
  // --------------------------------------------------------------------------

  void _onPageActivated(DeckPageActivatedEvent event) {
    if (!mounted) return;
    _isActivePage = event.itemId == widget.viewItem.id;

    if (_isActivePage) {
      _registerModeConfig();
      // Refresh covers state so we have latest role targets (e.g. after returning
      // from device detail or when another panel changed covers).
      _spacesService?.fetchCoversState(_roomId);
    }
  }

  void _registerModeConfig({CoversMode? modeOverride}) {
    if (!_isActivePage) return;
    if (_coversState?.groupOperations != null) {
      _bottomNavModeNotifier?.clear();
      return;
    }
    if (_isLoading) return;

    final targets = _coversTargets;
    final hasConfiguredCovers = targets.any(
      (t) => t.role != null && t.role != CoversTargetRole.hidden,
    );
    if (!ShadingConstants.useBackendIntents || !hasConfiguredCovers) {
      _bottomNavModeNotifier?.clear();
      return;
    }

    final localizations = AppLocalizations.of(context)!;
    final modeOptions = _getCoversModeOptions(localizations);
    final (activeValue, matchedValue, lastIntentValue) =
        _getCoverModeSelectorValues();
    final currentMode =
        modeOverride ??
        activeValue ??
        matchedValue ??
        lastIntentValue ??
        CoversMode.open;

    final currentOption = modeOptions.firstWhere(
      (o) => o.value == currentMode,
      orElse: () => modeOptions.first,
    );

    _bottomNavModeNotifier?.setConfig(
      BottomNavModeConfig(
        icon: currentOption.icon,
        label: currentOption.label,
        title: AppLocalizations.of(context)!.mode_title_shading,
        color: ThemeColors.shading,
        popupBuilder: _buildModePopupContent,
      ),
    );
  }

  Widget _buildModePopupContent(BuildContext context, VoidCallback dismiss) {
    final localizations = AppLocalizations.of(context)!;
    final modes = _getCoversModeOptions(localizations);
    final (activeValue, matchedValue, lastIntentValue) =
        _getCoverModeSelectorValues();
    final isModeLocked = _modeControlStateService.isLocked(
      ShadingConstants.modeChannelId,
    );

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.scale(DeckModePopupMetrics.gap),
      children: [
        for (final mode in modes)
          DeckModePopupOption(
            icon: mode.icon,
            label: mode.label,
            color: ThemeColors.shading,
            isSelected: activeValue == mode.value,
            // The room matches this mode without it being applied, or it was
            // the last one applied before a change by hand.
            statusIcon: matchedValue == mode.value
                ? MdiIcons.syncIcon
                : lastIntentValue == mode.value
                ? MdiIcons.history
                : null,
            statusLabel: matchedValue == mode.value
                ? AppLocalizations.of(context)!.deck_mode_status_matches
                : lastIntentValue == mode.value
                ? AppLocalizations.of(context)!.deck_mode_status_last_applied
                : null,
            onTap: isModeLocked
                ? null
                : () async {
                    dismiss();
                    await _setCoversMode(mode.value);
                    if (mounted) _registerModeConfig();
                  },
          ),
      ],
    );
  }

  void _onDataChanged() {
    if (!mounted || _isDragging) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _isDragging) return;

      // If backend confirms a new mode intent (lastAppliedAt changed),
      // clear the local manual override flag. We compare timestamps to
      // avoid clearing the flag when the backend still reflects the old
      // intent before manual-change invalidation has propagated.
      if (_modeOverriddenByManualChange &&
          _coversState?.isModeFromIntent == true) {
        final backendAt = _coversState?.lastAppliedAt;
        if (backendAt != null && backendAt != _lastAppliedAtWhenOverridden) {
          _modeOverriddenByManualChange = false;
          _lastAppliedAtWhenOverridden = null;
        }
      }

      final coversState = _coversState;
      if (coversState != null) {
        _modeControlStateService.checkConvergence(
          ShadingConstants.modeChannelId,
          [coversState],
        );
      }

      // A role that reports its tile target after all is confirmed; one
      // that reports another position reads it. Any other update (this
      // also runs on every device update) leaves the outcome standing.
      _roleTileUnconfirmed.removeWhere(
        (role, outcome) =>
            _roleReached(role, outcome.target) ||
            _roleReportedPosition(role) != outcome.reported,
      );
      final heroRole = _getEffectiveRoleFromTargets();
      final heroHoldsOutcome =
          heroRole != null && _roleTileUnconfirmed.containsKey(heroRole);

      final heroRoleState = _getHeroRoleState();
      if (heroRoleState != null) {
        final heroTargets = [heroRoleState];
        for (final channelId in _heroControlChannelIds) {
          // The hero's mixed state would take any update as a report.
          if (heroHoldsOutcome &&
              channelId == ShadingConstants.positionChannelId) {
            continue;
          }
          _heroControlStateService.checkConvergence(channelId, heroTargets);
        }
        _loadHeroCachedValuesIfNeeded(heroRoleState);
        _updateHeroCacheIfSynced(heroRoleState);
      }

      setState(() {});
      _sheetNotifier.value++;
      _registerModeConfig();
    });
    // Ensure a frame is scheduled so the post-frame callback runs promptly
    // (addPostFrameCallback alone does not schedule a frame).
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  void _loadHeroCachedValuesIfNeeded(RoleCoversState roleState) {
    final effectiveRole = _getEffectiveRoleFromTargets();
    if (effectiveRole == null) return;
    if (!roleState.isPositionMixed) return;

    final cached = _roleControlStateRepository?.get(
      _heroCacheKey(effectiveRole),
    );
    final position = cached?.position;
    if (position != null &&
        _heroControlStateService.getDesiredValue(
              ShadingConstants.positionChannelId,
            ) ==
            null) {
      _heroControlStateService.setMixed(
        ShadingConstants.positionChannelId,
        position,
      );
    }
  }

  void _updateHeroCacheIfSynced(RoleCoversState roleState) {
    final effectiveRole = _getEffectiveRoleFromTargets();
    if (effectiveRole == null) return;
    if (roleState.isPositionMixed) return;

    final pos = roleState.position;
    if (pos != null) {
      _roleControlStateRepository?.updateFromSync(
        _heroCacheKey(effectiveRole),
        position: pos.toDouble(),
      );
    }
  }

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------
  // [DomainViewLayout]: the header, the hero for the selected role and the
  // role tiles (docs/display-ui-design-spec.md §4, §6; design canvas "3 ·
  // Domain views"). A room with grouped covers gets
  // [GroupedCoversRoomControls] on the same layout.

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    if (_isLoading || _hasError) {
      return DomainViewLayout(
        header: _buildHeader(
          context,
          subtitle: _isLoading ? localizations.state_loading : null,
        ),
        hero: _isLoading
            ? const DomainHeroState.loading()
            : DomainHeroState(
                state: AppScreenState.error,
                title: localizations.domain_data_load_failed(
                  localizations.domain_shading,
                ),
                message: localizations.domain_data_load_failed_description,
                onAction: _retryLoad,
              ),
      );
    }

    if (_coversState?.groupOperations != null) {
      return GroupedCoversRoomControls(
        state: _coversState!,
        send: (operation) async => switch (operation) {
          'open' => await _spacesService?.openCovers(_roomId),
          'close' => await _spacesService?.closeCovers(_roomId),
          _ => await _spacesService?.stopCovers(_roomId),
        },
        reload: () async => _spacesService?.fetchCoversState(_roomId),
        showDevices: _showGroupCoverDevices,
        members: [
          for (final device in _groupCoverDevices())
            GroupedCoverMember(
              name: device.name,
              position: _reportedPosition(device),
              online: device.isOnline,
            ),
        ],
      );
    }

    return Consumer<DevicesService>(
      builder: (context, devicesService, _) {
        final targets = _coversTargets;
        final roleDataList = targets.isNotEmpty
            ? _buildRoleDataList(targets)
            : <_CoverRoleData>[];

        if (roleDataList.isEmpty) {
          return DomainViewLayout(
            header: _buildHeader(
              context,
              subtitle: localizations.domain_not_configured_subtitle,
            ),
            hero: DomainHeroState(
              state: AppScreenState.notConfigured,
              title: localizations.domain_shading_empty_title,
              message: localizations.domain_shading_empty_description,
              icon: MdiIcons.blindsHorizontal,
              domain: ThemeColors.shading,
            ),
          );
        }

        // Clear stale selection if the role no longer exists in data
        if (_selectedRole != null &&
            !roleDataList.any((r) => r.role == _selectedRole)) {
          _selectedRole = null;
        }

        final effectiveRole = _selectedRole ?? roleDataList.first.role;
        final roleData = roleDataList.firstWhere(
          (r) => r.role == effectiveRole,
          orElse: () => roleDataList.first,
        );

        return DomainViewLayout(
          header: _buildHeader(
            context,
            roles: roleDataList,
            effectiveRole: effectiveRole,
          ),
          hero: _buildHero(context, roleDataList, roleData),
          tiles: roleDataList.length > 1
              ? [
                  for (final role in roleDataList)
                    _buildRoleTile(context, role, effectiveRole),
                ]
              : const [],
        );
      },
    );
  }

  // --------------------------------------------------------------------------
  // HEADER
  // --------------------------------------------------------------------------

  /// The header: the Shading icon tile, the live-state line, on the square
  /// a role button, the covers button, and the mode chip in landscape.
  Widget _buildHeader(
    BuildContext context, {
    String? subtitle,
    List<_CoverRoleData> roles = const [],
    CoversTargetRole? effectiveRole,
  }) {
    final localizations = AppLocalizations.of(context)!;
    final loaded = subtitle == null && roles.isNotEmpty;
    final totalDevices = roles.fold<int>(0, (sum, r) => sum + r.deviceCount);

    int position = 0;
    if (loaded) {
      final roleData = roles.firstWhere(
        (r) => r.role == effectiveRole,
        orElse: () => roles.first,
      );
      position = _getRolePosition(roleData, effectiveRole);
    }

    final actions = <Widget>[
      // The square has no room for the role tiles, and its hero may be too
      // short for the badge: the role chooser sits in the header.
      if (loaded &&
          _screenService.isSquare &&
          roles.length > 1 &&
          effectiveRole != null)
        HeaderIconButton(
          key: const ValueKey('shading-roles-button'),
          icon: MdiIcons.viewGridOutline,
          semanticLabel: localizations.shading_roles_title,
          onTap: () => _showRolesChooser(roles, effectiveRole),
        ),
      if (loaded && totalDevices > 0)
        HeaderIconButton(
          key: const ValueKey('shading-devices-button'),
          icon: MdiIcons.windowShutterSettings,
          semanticLabel: localizations.shading_devices_title,
          onTap: _showShadingDevicesSheet,
        ),
    ];

    return PageHeader(
      title: localizations.domain_shading,
      subtitle:
          subtitle ??
          (loaded
              ? _headerStateLine(localizations, position, totalDevices)
              : null),
      leading: HeaderMainIcon(
        icon: position > 0
            ? MdiIcons.blindsHorizontal
            : MdiIcons.blindsHorizontalClosed,
        color: ThemeColors.shading,
      ),
      landscapeAction: loaded ? const DeckModeChip() : null,
      trailing: actions.isEmpty
          ? null
          : Row(
              mainAxisSize: MainAxisSize.min,
              spacing: AppSpacings.pMd,
              children: actions,
            ),
    );
  }

  /// The mode name or "Custom" with the device count while a mode applies,
  /// else the position.
  String _headerStateLine(
    AppLocalizations localizations,
    int position,
    int totalDevices,
  ) {
    final isModeLocked = _modeControlStateService.isLocked(
      ShadingConstants.modeChannelId,
    );
    final state = _coversState;

    if (isModeLocked) {
      final desiredIndex = _modeControlStateService
          .getDesiredValue(ShadingConstants.modeChannelId)
          ?.toInt();
      if (desiredIndex != null &&
          desiredIndex >= 0 &&
          desiredIndex < CoversMode.values.length) {
        final lockedMode = CoversMode.values[desiredIndex];
        return '${_getCoversModeName(lockedMode, localizations)} · $totalDevices';
      }

      return '$totalDevices';
    }
    if (state != null &&
        state.isModeFromIntent &&
        !_modeOverriddenByManualChange &&
        state.detectedMode != null) {
      return '${_getCoversModeName(state.detectedMode!, localizations)} · $totalDevices';
    }
    if (state?.lastAppliedMode != null) {
      return '${localizations.domain_mode_custom} · $totalDevices';
    }

    return '${_positionLabel(localizations, position)} · $totalDevices';
  }

  /// "Open", "Closed" or the position.
  String _positionLabel(AppLocalizations localizations, int position) =>
      position == 100
      ? localizations.shading_state_open
      : position == 0
      ? localizations.shading_state_closed
      : '$position %';

  // --------------------------------------------------------------------------
  // ROLE TILES
  // --------------------------------------------------------------------------

  Widget _buildRoleTile(
    BuildContext context,
    _CoverRoleData roleData,
    CoversTargetRole effectiveRole,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final basePosition = _getRolePosition(roleData, effectiveRole);
    final position = _roleTilePendingPositions[roleData.role] ?? basePosition;
    final open = position > 0;

    return DomainTile(
      key: ValueKey('shading-role-${roleData.role.name}'),
      name: roleData.name,
      value: _positionLabel(localizations, position),
      color: ThemeColors.shading,
      selected: roleData.role == effectiveRole,
      valueMuted: position == 0,
      onTap: () => _selectRole(roleData.role, effectiveRole),
      // Landscape role tiles open or close their role at once and never
      // lock (spec §7, "Control feedback").
      leading: _screenService.isLandscape
          ? DomainTileToggle(
              icon: roleData.icon,
              on: open,
              color: ThemeColors.shading,
              semanticLabel: position >= 50
                  ? localizations.shading_role_close(roleData.name)
                  : localizations.shading_role_open(roleData.name),
              onTap: () =>
                  _toggleRoleFromTile(roleData, position, effectiveRole),
            )
          : null,
    );
  }

  /// Hands the hero to [role]. Choosing the role it already shows keeps
  /// its pending or unconfirmed position.
  void _selectRole(CoversTargetRole role, CoversTargetRole effectiveRole) {
    if (role == effectiveRole) return;
    _handTilePositionBackFromHero(effectiveRole);
    _heroCommand++;
    // The previous role's slider change still goes out, under the command
    // it started with: the bump above keeps its failure off the new hero.
    final flush = _flushHeroPosition;
    _heroPositionDebounceTimer?.cancel();
    _heroPositionDebounceTimer = null;
    _flushHeroPosition = null;
    _isDragging = false;
    _heroControlStateService.clear(ShadingConstants.positionChannelId);
    setState(() {
      _selectedRole = role;
    });
    flush?.call();
    _handTilePositionToHero(role);
  }

  /// The hero takes over [role]'s tile toggle still settling: it shows the
  /// target as setting while the space's intent runs, then settles on the
  /// covers' reports, or reads not confirmed when they never reach it. A
  /// tile target that already settled unreached reads not confirmed, each
  /// time the role is selected, until a report or newer command ends it.
  void _handTilePositionToHero(CoversTargetRole role) {
    final unconfirmed = _roleTileUnconfirmed[role];
    if (unconfirmed != null) {
      _heroControlStateService.setMixed(
        ShadingConstants.positionChannelId,
        unconfirmed.target.toDouble(),
      );
      return;
    }
    final target = _roleTilePendingPositions[role];
    if (target == null) return;
    final tileCommand = _roleTileCommands[role];
    _dropTilePosition(role);
    _tileHeroHandovers[role] = (
      tileCommand: tileCommand,
      heroCommand: _heroCommand,
    );
    _heroControlStateService.setPending(
      ShadingConstants.positionChannelId,
      target.toDouble(),
    );
    if (_intentsRepository?.isSpaceLocked(_roomId) ?? false) {
      _heroWasSpaceLocked = true;
    } else {
      final heroRoleState = _getHeroRoleState();
      _heroControlStateService.onIntentCompleted(
        ShadingConstants.positionChannelId,
        heroRoleState != null ? [heroRoleState] : <RoleCoversState>[],
      );
    }
  }

  /// The hero leaves [role] while still showing the tile toggle it took
  /// over, with no hero command since: the role keeps it. A target still
  /// setting goes back to the tile, which settles it again (or waits for
  /// the space's intent first); one that settled unreached stays not
  /// confirmed. Selecting the role again hands either back to the hero.
  void _handTilePositionBackFromHero(CoversTargetRole role) {
    final handover = _tileHeroHandovers.remove(role);
    if (handover == null ||
        handover.heroCommand != _heroCommand ||
        handover.tileCommand != _roleTileCommands[role]) {
      return;
    }
    const channelId = ShadingConstants.positionChannelId;
    final target = _heroControlStateService
        .getDesiredValue(channelId)
        ?.round();
    if (target == null) return;
    if (_heroControlStateService.isMixed(channelId)) {
      _roleTileUnconfirmed.putIfAbsent(
        role,
        () => (target: target, reported: _roleReportedPosition(role)),
      );
    } else if (_heroControlStateService.isLocked(channelId)) {
      _roleTilePendingPositions[role] = target;
      if (_intentsRepository?.isSpaceLocked(_roomId) ?? false) {
        _roleTilesAwaitingIntent.add(role);
      } else {
        _startTileSettleTimer(role);
      }
    }
  }

  /// Opens a role under half open, closes it otherwise.
  void _toggleRoleFromTile(
    _CoverRoleData roleData,
    int position,
    CoversTargetRole effectiveRole,
  ) {
    final targetPosition = position >= 50 ? 0 : 100;
    final tileCommand = (_roleTileCommands[roleData.role] ?? 0) + 1;
    _roleTileCommands[roleData.role] = tileCommand;
    _roleTilesAwaitingIntent.remove(roleData.role);
    _roleTileUnconfirmed.remove(roleData.role);
    setState(() {
      _roleTilePendingPositions[roleData.role] = targetPosition;
    });
    _startTileSettleTimer(roleData.role);
    if (roleData.role == effectiveRole) {
      _setRolePositionImmediate(
        roleData.role,
        targetPosition,
        tileCommand: tileCommand,
      );
    } else {
      // Non-selected role: skip the hero state so it does not leak, and
      // its failure leaves the hero's pending position alone.
      _modeOverriddenByManualChange = true;
      _lastAppliedAtWhenOverridden = _coversState?.lastAppliedAt;
      _setRolePosition(
        roleData.role,
        targetPosition,
        tileCommand: tileCommand,
      );
    }
  }

  /// Ends [role]'s tile target after its settling window, unless the
  /// space's intent is still in flight: the covers are still moving, so the
  /// tile (and the hero, once the role is selected) keeps the target until
  /// the intent ends.
  void _startTileSettleTimer(CoversTargetRole role) {
    _roleTilePendingTimers[role]?.cancel();
    _roleTilePendingTimers[role] = Timer(
      const Duration(milliseconds: ShadingConstants.settlingWindowMs),
      () {
        _roleTilePendingTimers.remove(role);
        if (!mounted) return;
        if (_intentsRepository?.isSpaceLocked(_roomId) ?? false) {
          _roleTilesAwaitingIntent.add(role);
          return;
        }
        // Covers that never reached the target leave it not confirmed,
        // for the hero to show once the role is selected.
        setState(() {
          final target = _roleTilePendingPositions.remove(role);
          if (target != null && !_roleReached(role, target)) {
            _roleTileUnconfirmed[role] = (
              target: target,
              reported: _roleReportedPosition(role),
            );
          }
        });
      },
    );
  }

  /// [role]'s tile reads the reported position again.
  void _dropTilePosition(CoversTargetRole role) {
    _roleTilePendingTimers.remove(role)?.cancel();
    _roleTilesAwaitingIntent.remove(role);
    _roleTilePendingPositions.remove(role);
    _roleTileUnconfirmed.remove(role);
  }

  /// The position [role]'s covers report, when they report one.
  int? _roleReportedPosition(CoversTargetRole role) {
    final stateRole = _toStateRole(role);
    return stateRole == null
        ? null
        : _coversState?.getRoleState(stateRole)?.position;
  }

  /// Whether [role]'s covers report [target], within the hero's tolerance.
  bool _roleReached(CoversTargetRole role, int target) {
    final position = _roleReportedPosition(role);
    return position != null &&
        (position - target).abs() <= ShadingConstants.positionTolerance;
  }

  /// A tile toggle failed: its role shows the reported position again,
  /// unless a newer toggle of that role ([tileCommand] is not the latest)
  /// owns the tile now. A hero that took the toggle over clears its
  /// position too, while no newer hero command came.
  void _clearTilePosition(CoversTargetRole role, int? tileCommand) {
    if (tileCommand == null || _roleTileCommands[role] != tileCommand) {
      return;
    }
    final handover = _tileHeroHandovers.remove(role);
    if (handover != null &&
        handover.tileCommand == tileCommand &&
        handover.heroCommand == _heroCommand) {
      _heroControlStateService.setIdle(ShadingConstants.positionChannelId);
    }
    setState(() => _dropTilePosition(role));
  }

  /// The role chooser on the square, where the role tiles do not fit.
  Future<void> _showRolesChooser(
    List<_CoverRoleData> roles,
    CoversTargetRole effectiveRole,
  ) async {
    final localizations = AppLocalizations.of(context)!;
    final role = await showAppSelectionDialog<CoversTargetRole>(
      context: context,
      title: localizations.shading_roles_title,
      currentValue: effectiveRole,
      options: [
        for (final roleData in roles)
          SelectionOption(
            value: roleData.role,
            label:
                '${roleData.name} · ${_positionLabel(localizations, _getRolePosition(roleData, effectiveRole))}',
          ),
      ],
    );
    if (role != null && mounted) _selectRole(role, effectiveRole);
  }

  // --------------------------------------------------------------------------
  // HERO
  // --------------------------------------------------------------------------
  // [HeroCard.slots]: the role badge (opens the role's covers), the position,
  // its state line, the position slider and Open, Stop and Close.

  /// The hero position's feedback state for [role]. A tile toggle of [role]
  /// still settling reads as setting too: the hero shows its target.
  ControlState _positionControlState(CoversTargetRole role) {
    if (_heroControlStateService.isMixed(ShadingConstants.positionChannelId)) {
      return ControlState.unconfirmed;
    }
    if (_heroControlStateService.isLocked(ShadingConstants.positionChannelId) ||
        _roleTilePendingPositions.containsKey(role)) {
      return ControlState.pending;
    }

    return ControlState.idle;
  }

  Widget _buildHero(
    BuildContext context,
    List<_CoverRoleData> roles,
    _CoverRoleData roleData,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final position = _getRolePosition(roleData, roleData.role);
    final controlState = _positionControlState(roleData.role);
    void showDevices() => _showShadingDevicesSheet(
      role: roleData.role,
      roleTargets: roleData.targets,
    );

    // An offline cover stays in view while the command is idle: the line
    // says so in the warning colour and opens the covers; the covers that
    // still answer stay controllable.
    final offlineCount = roleData.targets
        .where((t) => _devicesService?.getDevice(t.deviceId)?.isOnline == false)
        .length;
    final stateLine = position == 100
        ? localizations.shading_state_open
        : position == 0
        ? localizations.shading_state_closed
        : localizations.shading_state_partial(position);

    final Widget feedback = switch (controlState) {
      ControlState.unconfirmed => OutcomeIndicator(
        outcome: AppOutcome.notConfirmed,
        onDetails: showDevices,
      ),
      ControlState.pending => HeroFeedback(
        text: localizations.outcome_setting,
        icon: MdiIcons.refresh,
      ),
      _ when offlineCount > 0 => HeroFeedback(
        key: const ValueKey('shading-hero-offline'),
        text:
            '$stateLine · ${localizations.domain_offline_count(offlineCount)}',
        warning: true,
        onTap: showDevices,
      ),
      _ => HeroFeedback(text: stateLine),
    };

    return HeroCard.slots(
      key: const ValueKey('shading-hero'),
      fill: true,
      value: '$position',
      unit: ' %',
      dimmed: controlState == ControlState.pending,
      badge: HeroBadge(
        key: const ValueKey('shading-hero-badge'),
        icon: roleData.icon,
        label: roleData.name,
        color: ThemeColors.shading,
        // On the square the role tiles do not fit and the badge chooses the
        // role; elsewhere it opens the role's covers.
        onTap: _screenService.isSquare && roles.length > 1
            ? () => _showRolesChooser(roles, roleData.role)
            : showDevices,
      ),
      feedback: feedback,
      slider: AppSlider(
        key: const ValueKey('shading-hero-slider'),
        value: (position / 100).clamp(0.0, 1.0),
        hero: true,
        color: ThemeColors.shading,
        state: controlState,
        semanticLabel: localizations.shading_position,
        semanticFormatter: (v) => '${(v * 100).round()} %',
        onChanged: (v) =>
            _onHeroPositionChanged(roleData.role, (v * 100).round()),
      ),
      buttons: HeroButtonRow(
        color: ThemeColors.shading,
        buttons: [
          HeroButtonData(
            key: const ValueKey('shading-open'),
            label: localizations.shading_action_open,
            icon: MdiIcons.arrowUp,
            selected: position == 100,
            onTap: () {
              HapticFeedback.lightImpact();
              _setRolePositionImmediate(roleData.role, 100);
            },
          ),
          HeroButtonData(
            key: const ValueKey('shading-stop'),
            label: localizations.shading_action_stop,
            icon: MdiIcons.stop,
            onTap: () {
              HapticFeedback.lightImpact();
              _cancelHeroSliderChange();
              _stopCovers();
            },
          ),
          HeroButtonData(
            key: const ValueKey('shading-close'),
            label: localizations.shading_action_close,
            icon: MdiIcons.arrowDown,
            selected: position == 0,
            onTap: () {
              HapticFeedback.lightImpact();
              _setRolePositionImmediate(roleData.role, 0);
            },
          ),
        ],
      ),
    );
  }

  /// Get localized name for covers mode
  String _getCoversModeName(CoversMode mode, AppLocalizations localizations) {
    switch (mode) {
      case CoversMode.open:
        return localizations.covers_mode_open;
      case CoversMode.closed:
        return localizations.covers_mode_closed;
      case CoversMode.privacy:
        return localizations.covers_mode_privacy;
      case CoversMode.daylight:
        return localizations.covers_mode_daylight;
    }
  }

  // --------------------------------------------------------------------------
  // DATA BUILDING
  // --------------------------------------------------------------------------
  // [_buildRoleDataList] groups targets by role and computes average position
  // from DevicesService. [_buildDeviceDataList] builds rows for the devices sheet.

  /// Builds role data list from covers targets (grouped by role).
  ///
  /// Uses [RoleCoversState] from backend for position (role target) when
  /// available — matching lights domain. The backend stores role state (e.g. in
  /// Influx) and propagates via API/WebSocket. When devices are mixed (e.g.
  /// one manually set to 75% while role target is 50%), we show the role target
  /// (50%), not the device average. Fallback to device average when backend
  /// position is null.
  List<_CoverRoleData> _buildRoleDataList(List<CoversTargetView> targets) {
    final grouped = _groupTargetsByRole(targets);
    final coversState = _coversState;
    final List<_CoverRoleData> roles = [];

    for (final role in CoversTargetRole.values) {
      if (role == CoversTargetRole.hidden) continue;
      final roleTargets = grouped[role] ?? [];
      if (roleTargets.isEmpty) continue;

      // Prefer backend role target (position) — correct when devices are mixed.
      final stateRole = _toStateRole(role);
      final roleState = stateRole != null
          ? coversState?.getRoleState(stateRole)
          : null;

      int position;
      if (roleState?.position != null) {
        position = roleState!.position!;
      } else {
        // Fallback: device average when backend has no position yet
        int totalPosition = 0;
        int deviceCount = 0;
        for (final target in roleTargets) {
          final device = _devicesService?.getDevice(target.deviceId);
          if (device is WindowCoveringDeviceView) {
            totalPosition += device.isWindowCoveringPercentage;
            deviceCount++;
          }
        }
        position = deviceCount > 0 ? (totalPosition / deviceCount).round() : 0;
      }

      roles.add(
        _CoverRoleData(
          role: role,
          name: _getRoleName(role),
          icon: _getRoleIcon(role),
          deviceCount: roleTargets.length,
          averagePosition: position,
          targets: roleTargets,
        ),
      );
    }

    return roles;
  }

  /// Device/channel rows for the devices sheet; multi-channel devices use channel name.
  List<_CoverDeviceData> _buildDeviceDataList(List<CoversTargetView> targets) {
    final List<_CoverDeviceData> devices = [];
    final roomName = _spacesService?.getSpace(_roomId)?.name ?? '';

    // Filter out targets without a role (not configured) or hidden
    final visibleTargets = targets
        .where((t) => t.role != null && t.role != CoversTargetRole.hidden)
        .toList();

    for (final target in visibleTargets) {
      final device = _devicesService?.getDevice(target.deviceId);
      if (device is! WindowCoveringDeviceView) continue;

      final channel = device.channels
          .whereType<WindowCoveringChannelView>()
          .where((c) => c.id == target.channelId)
          .firstOrNull;
      if (channel == null) continue;

      final name = getCoverTargetDisplayName(target, visibleTargets, roomName);

      devices.add(
        _CoverDeviceData(
          deviceId: target.deviceId,
          channelId: target.channelId,
          name: name,
          typeName: _getCoverTypeName(target.coverType),
          typeIcon: _getCoverTypeIcon(target.coverType),
          position: channel.position,
          isOnline: device.isOnline,
        ),
      );
    }

    return devices;
  }

  /// Localized label for a covers role (primary, blackout, sheer, outdoor).
  String _getRoleName(CoversTargetRole role) {
    final localizations = AppLocalizations.of(context)!;
    switch (role) {
      case CoversTargetRole.primary:
        return localizations.covers_role_primary;
      case CoversTargetRole.blackout:
        return localizations.covers_role_blackout;
      case CoversTargetRole.sheer:
        return localizations.covers_role_sheer;
      case CoversTargetRole.outdoor:
        return localizations.covers_role_outdoor;
      case CoversTargetRole.hidden:
        return localizations.covers_role_hidden;
    }
  }

  /// Icon for a covers role.
  IconData _getRoleIcon(CoversTargetRole role) {
    switch (role) {
      case CoversTargetRole.primary:
        return MdiIcons.blindsHorizontal;
      case CoversTargetRole.blackout:
        return MdiIcons.blindsHorizontalClosed;
      case CoversTargetRole.sheer:
        return MdiIcons.curtains;
      case CoversTargetRole.outdoor:
        return MdiIcons.blindsVerticalClosed;
      case CoversTargetRole.hidden:
        return MdiIcons.eyeOff;
    }
  }

  /// Localized cover type name (curtain, blind, roller, etc.).
  String _getCoverTypeName(String? coverType) {
    final localizations = AppLocalizations.of(context)!;
    switch (coverType) {
      case 'curtain':
        return localizations.cover_type_curtain;
      case 'blind':
        return localizations.cover_type_blind;
      case 'roller':
        return localizations.cover_type_roller;
      case 'outdoorBlind':
        return localizations.cover_type_outdoor_blind;
      default:
        return localizations.cover_type_cover;
    }
  }

  /// Icon for cover type.
  IconData _getCoverTypeIcon(String? coverType) {
    switch (coverType) {
      case 'curtain':
        return MdiIcons.curtains;
      case 'blind':
        return MdiIcons.blindsHorizontal;
      case 'roller':
        return MdiIcons.rollerShade;
      case 'outdoorBlind':
        return MdiIcons.blindsVerticalClosed;
      default:
        return MdiIcons.blindsHorizontal;
    }
  }

  // --------------------------------------------------------------------------
  // INTENT METHODS
  // --------------------------------------------------------------------------
  // [_setRolePosition], [_stopCovers], [_setCoversMode] call SpacesService;
  // [_showActionFailed] shows toast and optionally clears pending position.

  void _showActionFailed({
    bool clearHeroPosition = false,
    bool toast = true,
  }) {
    if (!mounted) return;
    final localizations = AppLocalizations.of(context)!;
    if (toast) Toast.showError(context, message: localizations.action_failed);
    if (clearHeroPosition) {
      _heroControlStateService.setIdle(ShadingConstants.positionChannelId);
      setState(() {});
    }
  }

  void _onHeroPositionChanged(CoversTargetRole role, int position) {
    _isDragging = true;
    _heroControlStateService.setPending(
      ShadingConstants.positionChannelId,
      position.toDouble(),
    );
    // The change owns the hero, and the role's tile, from now, through its
    // debounce.
    _supersedeTilePosition(role);
    final command = ++_heroCommand;
    // Only a sent change is cached and overrides the mode: Stop can still
    // drop it, and a mixed role must not restore it.
    void send() {
      _heroPositionDebounceTimer = null;
      _flushHeroPosition = null;
      _isDragging = false;
      final cacheWrite = _cacheRolePosition(role, position);
      _modeOverriddenByManualChange = true;
      _lastAppliedAtWhenOverridden = _coversState?.lastAppliedAt;
      _setRolePosition(
        role,
        position,
        heroCommand: command,
        cacheWrite: cacheWrite,
      );
    }

    _heroPositionDebounceTimer?.cancel();
    _flushHeroPosition = send;
    _heroPositionDebounceTimer = Timer(
      const Duration(milliseconds: ShadingConstants.sliderDebounceMs),
      send,
    );
    setState(() {});
  }

  void _setRolePositionImmediate(
    CoversTargetRole role,
    int position, {
    int? tileCommand,
  }) {
    _heroControlStateService.setPending(
      ShadingConstants.positionChannelId,
      position.toDouble(),
    );
    final cacheWrite = _cacheRolePosition(role, position);
    _modeOverriddenByManualChange = true;
    _lastAppliedAtWhenOverridden = _coversState?.lastAppliedAt;
    // This command replaces a slider change still in its debounce; the
    // cancelled timer can no longer end the drag.
    _heroPositionDebounceTimer?.cancel();
    _heroPositionDebounceTimer = null;
    _flushHeroPosition = null;
    _isDragging = false;
    // A hero command (not the tile's own toggle) owns the role's tile too.
    if (tileCommand == null) _supersedeTilePosition(role);
    _setRolePosition(
      role,
      position,
      heroCommand: ++_heroCommand,
      tileCommand: tileCommand,
      cacheWrite: cacheWrite,
    );
  }

  /// Caches [position] as [role]'s sent target, for a mixed role to show.
  _PositionCacheWrite? _cacheRolePosition(
    CoversTargetRole role,
    int position,
  ) {
    final repository = _roleControlStateRepository;
    if (repository == null) return null;
    final key = _heroCacheKey(role);
    final ledger = _cacheLedgers.putIfAbsent(role, _RoleCacheLedger.new);
    if (ledger.live.isEmpty) {
      ledger.base = repository.get(key);
      ledger.owned.clear();
    }
    repository.set(key, position: position.toDouble());
    final written = repository.get(key);
    if (written != null) ledger.owned.add(written);
    final _PositionCacheWrite write = (
      role: role,
      written: written,
      position: position.toDouble(),
    );
    ledger.live.add(write);
    return write;
  }

  /// [write]'s command was accepted: the targets sent before it are no
  /// longer what a refusal falls back to.
  void _acceptCacheWrite(_PositionCacheWrite write) {
    final live = _cacheLedgers[write.role]?.live;
    if (live == null) return;
    final index = live.indexWhere((w) => identical(w, write));
    if (index > 0) live.removeRange(0, index);
  }

  /// [write]'s command was refused: the cache falls back to the newest
  /// target still standing, else to what the first one replaced.
  void _refuseCacheWrite(_PositionCacheWrite write) {
    final ledger = _cacheLedgers[write.role];
    if (ledger == null) return;
    ledger.live.removeWhere((w) => identical(w, write));
    _settleRoleCache(write.role, ledger, toBase: true);
  }

  /// Puts [role]'s cache on its newest standing target, else on [ledger]'s
  /// base ([toBase]) or nothing, while the cached entry is still one this
  /// view wrote.
  void _settleRoleCache(
    CoversTargetRole role,
    _RoleCacheLedger ledger, {
    required bool toBase,
  }) {
    final repository = _roleControlStateRepository;
    if (repository != null) {
      final key = _heroCacheKey(role);
      final current = repository.get(key);
      if (current != null && ledger.owned.contains(current)) {
        final position = ledger.live.isNotEmpty
            ? ledger.live.last.position
            : toBase
            ? ledger.base?.position
            : null;
        if (position == null) {
          repository.clear(key);
        } else {
          repository.updateFromSync(key, position: position);
          final restored = repository.get(key);
          if (restored != null) ledger.owned.add(restored);
        }
      }
    }
    if (ledger.live.isEmpty) _cacheLedgers.remove(role);
  }

  /// The roles whose covers all stopped. Every role when the stop
  /// reports no failed or skipped cover. With some, only the roles none of
  /// whose covers is among the failed or offline ones, and none when the
  /// result does not name every cover that did not stop.
  Set<CoversTargetRole> _stoppedRoles(CoversIntentResult result) {
    final groups = _groupTargetsByRole(_coversTargets);
    final skipped = result.skippedOfflineDevices ?? 0;
    if (result.success && result.failedDevices == 0 && skipped == 0) {
      return groups.keys.toSet();
    }
    if (result.affectedDevices == 0) return const {};
    final notStopped = <String>{
      ...?result.failedTargets,
      ...?result.offlineDeviceIds,
    };
    if (notStopped.length < result.failedDevices + skipped) return const {};
    return {
      for (final MapEntry(key: role, value: targets) in groups.entries)
        if (targets.every((t) => !notStopped.contains(t.deviceId))) role,
    };
  }

  /// The covers of [stopped] roles stopped: the hero's position (when its
  /// role at the tap, [hero], stopped and no hero command came since) and
  /// each of their tile targets and unconfirmed tile outcomes still owned
  /// by the toggle in [tileCommands] read the covers' reports again.
  void _clearStoppedPositions(
    Set<CoversTargetRole> stopped,
    ({CoversTargetRole role, int command})? hero,
    Map<CoversTargetRole, int> tileCommands,
  ) {
    if (hero != null &&
        stopped.contains(hero.role) &&
        _heroCommand == hero.command) {
      _heroCommand++;
      _heroControlStateService.setIdle(ShadingConstants.positionChannelId);
    }
    setState(() {
      for (final role in stopped) {
        // A tile toggle made after the tap owns its own outcome.
        if (_roleTileCommands[role] == tileCommands[role]) {
          _roleTileUnconfirmed.remove(role);
        }
      }
      for (final MapEntry(key: role, value: command) in tileCommands.entries) {
        if (!stopped.contains(role) ||
            _roleTileCommands[role] != command ||
            !_roleTilePendingPositions.containsKey(role)) {
          continue;
        }
        _roleTileCommands[role] = command + 1;
        _dropTilePosition(role);
      }
    });
  }

  /// Stop drops the slider change still in its debounce, which would
  /// otherwise start the covers again, and its pending position.
  void _cancelHeroSliderChange() {
    if (_heroPositionDebounceTimer == null) return;
    _heroCommand++;
    _heroPositionDebounceTimer?.cancel();
    _heroPositionDebounceTimer = null;
    _flushHeroPosition = null;
    _isDragging = false;
    _heroControlStateService.setIdle(ShadingConstants.positionChannelId);
    setState(() {});
  }

  /// A newer hero command for [role] replaces its tile toggle: the tile
  /// reads the hero's position again, and the toggle's late failure leaves
  /// it alone.
  void _supersedeTilePosition(CoversTargetRole role) {
    _roleTileUnconfirmed.remove(role);
    if (!_roleTilePendingPositions.containsKey(role)) return;
    _roleTileCommands[role] = (_roleTileCommands[role] ?? 0) + 1;
    _dropTilePosition(role);
  }

  /// Sends [position] to [role]. A failure clears the hero's pending
  /// position only for a hero command ([heroCommand], from [_heroCommand])
  /// that is still the latest; a non-selected role's command passes none.
  /// A tile toggle's failure ([tileCommand]) clears that tile's position.
  /// A failure takes back the command's cached target ([cacheWrite]).
  Future<void> _setRolePosition(
    CoversTargetRole role,
    int position, {
    int? heroCommand,
    int? tileCommand,
    _PositionCacheWrite? cacheWrite,
  }) async {
    if (!mounted) return;
    final stateRole = _toStateRole(role);
    if (stateRole == null) return;
    bool heroStillOurs() =>
        heroCommand != null && heroCommand == _heroCommand;

    try {
      _heroWasSpaceLocked = true;
      final result = await _spacesService?.setRolePosition(
        _roomId,
        stateRole,
        position,
      );

      final alerted =
          mounted &&
          IntentResultHandler.showOfflineAlertIfNeededForCovers(
            context,
            result,
          );
      // A result can report that no cover took the command. A partial
      // success still moves the covers that answered.
      final refused =
          result == null || (!result.success && result.affectedDevices == 0);

      if (cacheWrite != null) {
        refused
            ? _refuseCacheWrite(cacheWrite)
            : _acceptCacheWrite(cacheWrite);
      }
      if (refused && mounted) {
        _clearTilePosition(role, tileCommand);
        // The offline alert already explains a command nobody answered.
        _showActionFailed(
          clearHeroPosition: heroStillOurs(),
          toast: !alerted,
        );
      }

      _sheetNotifier.value++;
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[ShadingDomainView] Failed to set role position: $e');
      }
      if (cacheWrite != null) _refuseCacheWrite(cacheWrite);
      if (mounted) {
        _clearTilePosition(role, tileCommand);
        _showActionFailed(clearHeroPosition: heroStillOurs());
      }
    }
  }

  /// Stop all covers movement in the space. Once a role's covers stop, the
  /// targets sent to it before (the hero's, its tile toggle's, their cached
  /// ones) will not be reached: they clear, unless a newer command came
  /// since. A role whose covers did not all stop keeps its feedback.
  Future<void> _stopCovers() async {
    final heroCommand = _heroCommand;
    final heroRole = _getEffectiveRoleFromTargets();
    final tileCommands = Map.of(_roleTileCommands);
    final cacheWrites = {
      for (final MapEntry(key: role, value: ledger) in _cacheLedgers.entries)
        role: List.of(ledger.live),
    };
    try {
      final result = await _spacesService?.stopCovers(_roomId);

      if (mounted) {
        IntentResultHandler.showOfflineAlertIfNeededForCovers(context, result);
      }

      final stopped = result != null
          ? _stoppedRoles(result)
          : const <CoversTargetRole>{};
      if (stopped.isNotEmpty) {
        // The targets sent before the tap will not be reached; one sent
        // since stays cached. Nor will what the cache held before them:
        // a refusal of a target sent since falls back to nothing.
        for (final role in stopped) {
          final ledger = _cacheLedgers[role];
          if (ledger == null) continue;
          final writes = cacheWrites[role] ?? const <_PositionCacheWrite>[];
          ledger.live.removeWhere((w) => writes.any((s) => identical(s, w)));
          ledger.base = null;
          _settleRoleCache(role, ledger, toBase: false);
        }
        if (mounted) {
          _clearStoppedPositions(
            stopped,
            heroRole == null ? null : (role: heroRole, command: heroCommand),
            tileCommands,
          );
        }
      }

      if (result == null && mounted) _showActionFailed();
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[ShadingDomainView] Failed to stop covers: $e');
      }
      if (mounted) _showActionFailed();
    }
  }

  Future<void> _setCoversMode(CoversMode mode) async {
    // A retained popup callback is not authority after a room changes to grouped controls.
    if (_coversState?.groupOperations != null) {
      _bottomNavModeNotifier?.clear();
      return;
    }
    // Guard against concurrent execution
    if (_modeControlStateService.isLocked(ShadingConstants.modeChannelId)) {
      return;
    }

    _modeControlStateService.setPending(
      ShadingConstants.modeChannelId,
      mode.index.toDouble(),
    );
    _modeWasLocked = true;
    _modeOverriddenByManualChange = false;
    _lastAppliedAtWhenOverridden = null;
    setState(() {});

    try {
      final result = await _spacesService?.setCoversMode(_roomId, mode);
      final success = result?.success == true;

      if (mounted) {
        IntentResultHandler.showOfflineAlertIfNeededForCovers(context, result);
      }

      if (success && mounted) {
        // If intents repository is not available, manually trigger completion
        // to start the settling process. Otherwise, rely on _onIntentChanged.
        if (_intentsRepository == null) {
          if (kDebugMode) {
            debugPrint(
              '[ShadingDomainView] IntentsRepository unavailable, manually triggering completion for mode',
            );
          }
          final coversState = _coversState;
          final modeTargets = coversState != null
              ? [coversState]
              : <CoversStateModel>[];
          _modeControlStateService.onIntentCompleted(
            ShadingConstants.modeChannelId,
            modeTargets,
          );
          _modeWasLocked = false;
        }
      } else if (!success && mounted) {
        _showActionFailed();
        _modeControlStateService.setIdle(ShadingConstants.modeChannelId);
        _modeWasLocked = false;
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[ShadingDomainView] Failed to set covers mode: $e');
      }
      if (mounted) {
        _showActionFailed();
        _modeControlStateService.setIdle(ShadingConstants.modeChannelId);
        _modeWasLocked = false;
      }
    }
  }

  // --------------------------------------------------------------------------
  // MODE SELECTOR
  // --------------------------------------------------------------------------

  (CoversMode?, CoversMode?, CoversMode?) _getCoverModeSelectorValues() {
    final isLocked = _modeControlStateService.isLocked(
      ShadingConstants.modeChannelId,
    );
    CoversMode? lockedValue;
    if (isLocked) {
      final desiredIndex = _modeControlStateService
          .getDesiredValue(ShadingConstants.modeChannelId)
          ?.toInt();
      if (desiredIndex != null &&
          desiredIndex >= 0 &&
          desiredIndex < CoversMode.values.length) {
        lockedValue = CoversMode.values[desiredIndex];
      }
    }

    final state = _coversState;

    return computeIntentModeStatus<CoversMode>(
      selectedIntent: state?.lastAppliedMode,
      currentState: state?.detectedMode,
      isCurrentStateFromIntent:
          (state?.isModeFromIntent ?? false) && !_modeOverriddenByManualChange,
      isLocked: isLocked,
      lockedValue: lockedValue,
    ).toTuple();
  }

  /// Mode options for [ModeSelector] (open, daylight, privacy, closed).
  List<ModeOption<CoversMode>> _getCoversModeOptions(
    AppLocalizations localizations,
  ) {
    return [
      ModeOption(
        value: CoversMode.open,
        icon: MdiIcons.blindsHorizontal,
        label: localizations.covers_mode_open,
        color: ThemeColors.primary,
      ),
      ModeOption(
        value: CoversMode.daylight,
        icon: MdiIcons.weatherSunny,
        label: localizations.covers_mode_daylight,
        color: ThemeColors.warning,
      ),
      ModeOption(
        value: CoversMode.privacy,
        icon: MdiIcons.eyeOff,
        label: localizations.covers_mode_privacy,
        color: ThemeColors.info,
      ),
      ModeOption(
        value: CoversMode.closed,
        icon: MdiIcons.blindsHorizontalClosed,
        label: localizations.covers_mode_closed,
        color: ThemeColors.neutral,
      ),
    ];
  }

  // --------------------------------------------------------------------------
  // DEVICES BOTTOM SHEET
  // --------------------------------------------------------------------------
  // [_showShadingDevicesSheet] opens bottom sheet (portrait) / right drawer
  // (landscape) with device tiles; tap opens detail.

  /// Localized status text for a device (offline / open / closed / %).
  String _getDeviceStatus(
    _CoverDeviceData device,
    AppLocalizations localizations,
  ) {
    if (!device.isOnline) return localizations.device_status_offline;
    if (device.position == 100) return localizations.shading_state_open;
    if (device.position == 0) return localizations.shading_state_closed;
    return '${device.position}%';
  }

  void _showShadingDevicesSheet({
    CoversTargetRole? role,
    List<CoversTargetView>? roleTargets,
  }) {
    final targets = roleTargets ?? _coversTargets;
    final initialDeviceDataList = _buildDeviceDataList(targets);
    if (initialDeviceDataList.isEmpty) return;

    final localizations = AppLocalizations.of(context)!;
    final isLandscape = locator<ScreenService>().isLandscape;
    final sheetTitle = role != null
        ? _getRoleName(role)
        : localizations.shading_devices_title;

    if (isLandscape) {
      final isDark = Theme.of(context).brightness == Brightness.dark;
      final drawerBgColor = isDark
          ? AppFillColorDark.base
          : AppFillColorLight.blank;

      showRightDrawer(
        context,
        title: sheetTitle,
        titleIcon: MdiIcons.windowShutterSettings,
        scrollable: false,
        content: ListenableBuilder(
          listenable: _sheetNotifier,
          builder: (ctx, _) {
            final deviceDataList = _buildDeviceDataList(targets);
            return Column(
              children: [
                Expanded(
                  child: VerticalScrollWithGradient(
                    itemCount: deviceDataList.length,
                    separatorHeight: AppSpacings.pSm,
                    backgroundColor: drawerBgColor,
                    padding: EdgeInsets.symmetric(
                      horizontal: AppSpacings.pMd,
                      vertical: AppSpacings.pMd,
                    ),
                    itemBuilder: (c, i) =>
                        _buildShadingDeviceTile(c, deviceDataList[i]),
                  ),
                ),
                if (role != null) _buildDevicesSheetFooter(ctx, role),
              ],
            );
          },
        ),
      );
    } else {
      showBottomSheetDialog(
        context,
        title: sheetTitle,
        titleIcon: MdiIcons.windowShutterSettings,
        scrollable: false,
        content: ListenableBuilder(
          listenable: _sheetNotifier,
          builder: (ctx, _) {
            final deviceDataList = _buildDeviceDataList(targets);
            final isDark = Theme.of(ctx).brightness == Brightness.dark;
            final bgColor = isDark
                ? AppFillColorDark.base
                : AppFillColorLight.blank;
            return Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Flexible(
                  child: VerticalScrollWithGradient(
                    itemCount: deviceDataList.length,
                    separatorHeight: AppSpacings.pSm,
                    backgroundColor: bgColor,
                    shrinkWrap: true,
                    padding: EdgeInsets.symmetric(
                      horizontal: AppSpacings.pMd,
                      vertical: AppSpacings.pMd,
                    ),
                    itemBuilder: (c, i) =>
                        _buildShadingDeviceTile(c, deviceDataList[i]),
                  ),
                ),
                if (role != null) _buildDevicesSheetFooter(ctx, role),
              ],
            );
          },
        ),
      );
    }
  }

  /// Footer for the devices sheet: shows "Retry" (offline) or "Sync All"
  /// (mixed positions) button, matching the lighting domain's sheet footer.
  ///
  /// Checks device-level state for offline / position-mixed within this role.
  /// Includes its own top-border so it collapses to [SizedBox.shrink] cleanly.
  Widget _buildDevicesSheetFooter(BuildContext context, CoversTargetRole role) {
    // Null-role targets treated as primary (matching _buildRoleDataList).
    final targets = _coversTargets
        .where((t) => (t.role ?? CoversTargetRole.primary) == role)
        .toList();
    final health = _computeTargetsHealth(targets);
    if (!health.isPositionMixed && !health.hasOffline) {
      return const SizedBox.shrink();
    }

    final isDark = Theme.of(context).brightness == Brightness.dark;
    final localizations = AppLocalizations.of(context)!;
    final borderColor = isDark
        ? AppBorderColorDark.darker
        : AppBorderColorLight.darker;
    final filledTheme = health.hasOffline
        ? (isDark
              ? AppFilledButtonsDarkThemes.warning
              : AppFilledButtonsLightThemes.warning)
        : (isDark
              ? AppFilledButtonsDarkThemes.info
              : AppFilledButtonsLightThemes.info);
    final label = health.hasOffline
        ? localizations.button_retry
        : localizations.button_sync_all;

    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        border: Border(
          top: BorderSide(color: borderColor, width: AppSpacings.scale(1)),
        ),
      ),
      child: Padding(
        padding: EdgeInsets.symmetric(
          horizontal: AppSpacings.pMd,
          vertical: AppSpacings.pMd,
        ),
        child: Theme(
          data: Theme.of(context).copyWith(filledButtonTheme: filledTheme),
          child: SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: () {
                HapticFeedback.lightImpact();
                // Re-send the current position for this role
                final roleDataList = _buildRoleDataList(_coversTargets);
                final roleData = roleDataList
                    .where((r) => r.role == role)
                    .firstOrNull;
                if (roleData != null) {
                  final position = _getRolePosition(roleData, role);
                  _setRolePositionImmediate(role, position);
                }
                Navigator.of(context).pop();
              },
              child: Text(label),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildShadingDeviceTile(
    BuildContext context,
    _CoverDeviceData device,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final tileHeight = AppSpacings.scale(AppTileHeight.horizontal * 0.85);

    return SizedBox(
      height: tileHeight,
      child: UniversalTile(
        layout: TileLayout.horizontal,
        icon: device.typeIcon,
        activeIcon: device.typeIcon,
        name: device.name,
        status: _getDeviceStatus(device, localizations),
        isActive: device.isActive,
        isOffline: !device.isOnline,
        showWarningBadge: true,
        showGlow: false,
        showDoubleBorder: false,
        showInactiveBorder: false,
        activeColor: device.isActive
            ? _getPositionThemeColor(device.position)
            : null,
        onTileTap: () {
          Navigator.of(context).pop();
          _openDeviceDetail(context, device);
        },
      ),
    );
  }

  // --------------------------------------------------------------------------
  // NAVIGATION
  // --------------------------------------------------------------------------

  /// The room's covers when they form a group.
  /// A cover's reported position: null while it is offline, has no
  /// covering channel or has not reported one, so a missing reading never
  /// reads as a closed 0 %.
  static int? _reportedPosition(WindowCoveringDeviceView device) =>
      device.isOnline
          ? device.windowCoveringChannels.firstOrNull?.reportedPosition
          : null;

  List<WindowCoveringDeviceView> _groupCoverDevices() =>
      _devicesService?.devicesList
          .whereType<WindowCoveringDeviceView>()
          .where(
            (device) =>
                device.roomId == _roomId || device.zoneIds.contains(_roomId),
          )
          .toList() ??
      const <WindowCoveringDeviceView>[];

  /// The room's group covers, in a drawer or sheet that follows the
  /// covers' position and online updates while it is open.
  void _showGroupCoverDevices() {
    final devicesService = _devicesService;
    if (devicesService == null || _groupCoverDevices().isEmpty) return;
    final localizations = AppLocalizations.of(context)!;

    Widget row(BuildContext sheetContext, int index) {
      final device = _groupCoverDevices()[index];

      final position = _reportedPosition(device);

      // An offline cover takes the warning treatment of its tile.
      return AppListRow(
        key: ValueKey('shading-group-device-${device.id}'),
        icon: device.isOnline
            ? MdiIcons.blindsHorizontal
            : MdiIcons.alertOutline,
        warning: !device.isOnline,
        title: device.name,
        subtitle: !device.isOnline
            ? localizations.device_status_offline
            : position == null
            ? localizations.groupUnknown
            : '$position %',
        trailing: Icon(MdiIcons.chevronRight),
        onTap: () {
          Navigator.pop(sheetContext);
          Navigator.push(
            context,
            MaterialPageRoute<void>(
              builder: (_) => DeviceDetailPage(device.id),
            ),
          );
        },
      );
    }

    int count() => _groupCoverDevices().length;
    if (_screenService.isLandscape) {
      DeckItemDrawer.showItemDrawerWithUpdates(
        context,
        title: localizations.shading_devices_title,
        icon: MdiIcons.windowShutterSettings,
        rebuildWhen: devicesService,
        getItemCount: count,
        itemBuilder: row,
      );
    } else {
      DeckItemSheet.showItemSheetWithUpdates(
        context,
        title: localizations.shading_devices_title,
        icon: MdiIcons.windowShutterSettings,
        rebuildWhen: devicesService,
        getItemCount: count,
        itemBuilder: row,
      );
    }
  }

  void _openDeviceDetail(BuildContext context, _CoverDeviceData device) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) => DeviceDetailPage(
          device.deviceId,
          initialChannelId: device.channelId,
        ),
      ),
    );
  }

  // --------------------------------------------------------------------------
  // HELPERS (THEME, POSITION, ROLE HEALTH)
  // --------------------------------------------------------------------------
  // [_getPositionThemeColor], [_getPositionColorFamily]: position-based theming.
  // [_computeTargetsHealth]: offline/mixed check for footer and status icon.

  /// Theme color for position (success=open, info=closed, warning=partial).
  ThemeColors _getPositionThemeColor(int position) {
    if (position == 100) return ThemeColors.success;
    if (position == 0) return ThemeColors.info;
    return ThemeColors.warning;
  }

  /// Computes offline and position-mixed state for a list of targets.
  /// Used by [_getRoleStatusIcon] and [_buildDevicesSheetFooter].
  ({bool hasOffline, bool isPositionMixed}) _computeTargetsHealth(
    List<CoversTargetView> targets,
  ) {
    final devicesService = _devicesService;
    if (devicesService == null) {
      return (hasOffline: false, isPositionMixed: false);
    }

    bool hasOffline = false;
    int? firstPosition;
    bool isPositionMixed = false;

    for (final target in targets) {
      final device = devicesService.getDevice(target.deviceId);
      if (device is! WindowCoveringDeviceView) continue;

      if (!device.isOnline) {
        hasOffline = true;
        continue;
      }

      final pos = device.isWindowCoveringPercentage;
      if (firstPosition == null) {
        firstPosition = pos;
      } else if ((pos - firstPosition).abs() > 5) {
        isPositionMixed = true;
      }
    }

    return (hasOffline: hasOffline, isPositionMixed: isPositionMixed);
  }

  // --------------------------------------------------------------------------
}
