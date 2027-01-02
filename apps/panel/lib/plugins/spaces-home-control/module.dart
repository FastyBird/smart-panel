import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/api_client.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/command_dispatch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/features/suggestions/services/suggestion_notification_service.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/modules/spaces/constants.dart';
import 'package:fastybird_smart_panel/modules/spaces/repositories/spaces.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/suggestion/suggestion.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/climate_targets.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/activity_modes.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/mode_schedule.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/occupancy.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/covers_targets.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/light_targets.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/space_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/media_activity_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/space_suggestion_provider.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:flutter/foundation.dart';

/// DI wiring + socket-event fan-out for the spaces-home-control plugin.
///
/// Despite the generic-sounding name, this plugin owns the home-control
/// aggregator ([SpacesService]) and all of its home-control-specific
/// repositories (light/climate/covers targets, space state, media
/// activity). Pure-CRUD access to [SpacesRepository] lives in the core
/// spaces module and is used directly by other callers — this service
/// only manages the *aggregated* home-control view.
class SpacesHomeControlPluginService {
  final SocketService _socketService;

  late SpacesRepository _spacesRepository;
  late LightTargetsRepository _lightTargetsRepository;
  late ClimateTargetsRepository _climateTargetsRepository;
  late CoversTargetsRepository _coversTargetsRepository;
  late SpaceStateRepository _spaceStateRepository;
  late MediaActivityRepository _mediaActivityRepository;
  late ActivityModesRegistry _activityModesRegistry;
  late ModeScheduleRegistry _modeScheduleRegistry;
  late OccupancyRegistry _occupancyRegistry;
  late MediaActivityService _mediaActivityService;
  late SpacesService _spacesService;
  late SpaceSuggestionProvider _suggestionProvider;

  bool _isLoading = true;
  DisplaySnapshotService? _snapshots;
  int? _published;
  DisplayRepository? _activityDisplay;
  String? _activityDisplaySpace;

  /// Tail of the target-refresh queue. See [_refreshSpaceTargets].
  Future<void> _targetsRefresh = Future<void>.value();

  SpacesHomeControlPluginService({
    required ApiClient apiClient,
    required SocketService socketService,
    required Dio dio,
  }) : _socketService = socketService {
    _spacesRepository = SpacesRepository(apiClient: apiClient.spacesModule);

    _lightTargetsRepository = LightTargetsRepository(
      apiClient: apiClient.spacesHomeControlPlugin,
    );

    _climateTargetsRepository = ClimateTargetsRepository(
      apiClient: apiClient.spacesHomeControlPlugin,
    );

    _coversTargetsRepository = CoversTargetsRepository(
      apiClient: apiClient.spacesHomeControlPlugin,
    );

    _spaceStateRepository = SpaceStateRepository(
      apiClient: apiClient.spacesHomeControlPlugin,
      intentsRepository: locator<IntentsRepository>(),
      commandDispatch: CommandDispatchService(socketService: socketService),
    );

    _activityModesRegistry = ActivityModesRegistry(dio: dio, admits: _admits);
    _modeScheduleRegistry = ModeScheduleRegistry(dio: dio, admits: _admits);
    _occupancyRegistry = OccupancyRegistry(dio: dio, admits: _admits);

    _mediaActivityRepository = MediaActivityRepository(
      dio: dio,
      admits: _admits,
    );

    _mediaActivityService = MediaActivityService(
      repository: _mediaActivityRepository,
    );

    _spacesService = SpacesService(
      spacesRepository: _spacesRepository,
      lightTargetsRepository: _lightTargetsRepository,
      climateTargetsRepository: _climateTargetsRepository,
      coversTargetsRepository: _coversTargetsRepository,
      spaceStateRepository: _spaceStateRepository,
    );

    locator.registerSingleton(_spacesRepository);
    locator.registerSingleton(_lightTargetsRepository);
    locator.registerSingleton(_climateTargetsRepository);
    locator.registerSingleton(_coversTargetsRepository);
    locator.registerSingleton(_spaceStateRepository);
    locator.registerSingleton(_mediaActivityRepository);
    locator.registerSingleton(_activityModesRegistry);
    locator.registerSingleton(_modeScheduleRegistry);
    locator.registerSingleton(_occupancyRegistry);
    locator.registerSingleton(_mediaActivityService);
    locator.registerSingleton(_spacesService);
  }

  Future<void> initialize({bool scoped = false}) async {
    _isLoading = true;

    // Register space suggestion provider with global notification service
    _suggestionProvider = SpaceSuggestionProvider();
    try {
      locator<SuggestionNotificationService>().registerProvider(
        _suggestionProvider,
      );
    } catch (_) {
      // Global notification service not yet available
    }

    await _spacesService.initialize(scoped: scoped);

    _isLoading = false;
    // These registries refresh only open room sessions, independently of
    // the catalogue. They still need connection and assignment changes.
    if (scoped && locator.isRegistered<DisplaySnapshotService>()) {
      _snapshots = locator<DisplaySnapshotService>()..addListener(_onSnapshot);
      _onSnapshot();
      return;
    }
    _socketService.addConnectionListener(_onActivityConnectionChanged);
    await _modeScheduleRegistry.connectionChanged(_socketService.isConnected);
    await _occupancyRegistry.connectionChanged(_socketService.isConnected);
    if (locator.isRegistered<DisplayRepository>()) {
      _activityDisplay = locator<DisplayRepository>();
      _activityDisplaySpace = _activityDisplay?.display?.spaceId;
      _activityDisplay?.addListener(_onActivityDisplayChanged);
    }

    if (scoped) return;
    _socketService.registerEventHandler(
      SpacesModuleConstants.moduleWildcardEvent,
      _socketEventHandler,
    );

    // Listen for devices module events to sync channel/device names
    // and refresh media endpoints when device assignments change
    _socketService.registerEventHandler(
      DevicesModuleConstants.channelUpdatedEvent,
      _deviceSocketEventHandler,
    );
    _socketService.registerEventHandler(
      DevicesModuleConstants.deviceCreatedEvent,
      _deviceSocketEventHandler,
    );
    _socketService.registerEventHandler(
      DevicesModuleConstants.deviceUpdatedEvent,
      _deviceSocketEventHandler,
    );
    _socketService.registerEventHandler(
      DevicesModuleConstants.deviceDeletedEvent,
      _deviceSocketEventHandler,
    );

    if (kDebugMode) {
      debugPrint('[SPACES MODULE] Module was successfully initialized');
    }
  }

  bool get isLoading => _isLoading;

  // Consult the snapshot on every session read, including timer ticks, binds
  // and deferred refreshes after a pending action. Retained pages may belong
  // to a previous selection even while the connection itself is healthy.
  bool _admits(String space) {
    final snapshots = _snapshots;
    return snapshots == null ||
        (snapshots.isCurrent && snapshots.current?.domains?.spaceId == space);
  }

  // Refresh only requested observations in the admitted room, once per
  // successful handover. The very first read may have been interrupted.
  void _onSnapshot() {
    final snapshots = _snapshots!;
    if (!snapshots.isCurrent) {
      _published = null;
      _spaceStateRepository.invalidateReads();
      _mediaActivityRepository.invalidateReads();
      _onActivityConnectionChanged(false);
      return;
    }
    if (_published == snapshots.generation) return;
    final reconnecting = _published == null;
    _published = snapshots.generation;
    final space = snapshots.current?.domains?.spaceId;
    if (reconnecting) _onActivityConnectionChanged(space != null);
    if (space == null) return;
    if (_mediaActivityRepository.hasRequestedEndpoints(space)) {
      unawaited(_mediaActivityRepository.fetchEndpoints(space));
    }
    if (_mediaActivityRepository.hasRequestedBindings(space)) {
      unawaited(_mediaActivityRepository.fetchBindings(space));
    }
    refreshObservations(space, {
      if (!reconnecting) 'ActivityMode',
      ..._spaceStateRepository.requestedObservations(space),
      if (_mediaActivityRepository.hasRequestedActiveState(space))
        'MediaActivity',
    });
  }

  /// Protocol 1 sends hints only for the open domain. Registry refreshes
  /// below are restricted to sessions with a current subscriber.
  void refreshObservations(String space, Set<String> hints) {
    if (!_admits(space)) return;
    if (hints.contains('LightingStateChanged')) {
      unawaited(_spaceStateRepository.fetchLightingState(space));
    }
    if (hints.contains('ClimateStateChanged')) {
      unawaited(_spaceStateRepository.fetchClimateState(space));
    }
    if (hints.contains('CoversStateChanged')) {
      unawaited(_spaceStateRepository.fetchCoversState(space));
    }
    if (hints.contains('SensorStateChanged')) {
      unawaited(_spaceStateRepository.fetchSensorState(space));
    }
    if (hints.contains('MediaActivity')) {
      unawaited(_mediaActivityRepository.fetchActiveState(space));
    }
    if (hints.contains('ActivityMode')) {
      unawaited(_activityModesRegistry.refresh(space));
    }
    if (hints.contains('ActivityMode') || hints.contains('ActivitySchedule')) {
      unawaited(_modeScheduleRegistry.refresh(space));
    }
    if (hints.contains('ActivityMode') || hints.contains('Occupancy')) {
      unawaited(_occupancyRegistry.refresh(space));
    }
  }

  /// Re-fetch all spaces, targets, and media data.
  Future<void> refresh() async {
    await _spacesRepository.fetchAll();
    await _activityModesRegistry.refresh();
    await _modeScheduleRegistry.refresh();
    await _occupancyRegistry.refresh();

    // Refresh media activity data for the display's space
    try {
      final displaySpaceId = locator<DisplayRepository>().display?.spaceId;
      if (displaySpaceId != null) {
        await _mediaActivityRepository.fetchAllForSpace(displaySpaceId);
      }
    } catch (_) {
      // DisplayRepository not available
    }
  }

  void _onActivityDisplayChanged() {
    final next = _activityDisplay?.display?.spaceId;
    if (next != _activityDisplaySpace) {
      _activityDisplaySpace = next;
      _activityModesRegistry.refresh();
    }
  }

  void _onActivityConnectionChanged(bool connected) {
    _modeScheduleRegistry.connectionChanged(connected);
    _occupancyRegistry.connectionChanged(connected);
    if (connected) {
      _activityModesRegistry.refresh();
    } else {
      _activityModesRegistry.markStale();
    }
  }

  void dispose() {
    _snapshots?.removeListener(_onSnapshot);
    _socketService.removeConnectionListener(_onActivityConnectionChanged);
    _activityDisplay?.removeListener(_onActivityDisplayChanged);
    _occupancyRegistry.dispose();
    if (locator.isRegistered<OccupancyRegistry>()) {
      locator.unregister<OccupancyRegistry>();
    }
    _modeScheduleRegistry.dispose();
    if (locator.isRegistered<ModeScheduleRegistry>()) {
      locator.unregister<ModeScheduleRegistry>();
    }
    _activityModesRegistry.dispose();
    if (locator.isRegistered<ActivityModesRegistry>()) {
      locator.unregister<ActivityModesRegistry>();
    }
    // Unregister space suggestion provider from global service
    try {
      locator<SuggestionNotificationService>().unregisterProvider(
        _suggestionProvider.providerId,
      );
    } catch (_) {
      // Global notification service already disposed
    }

    _socketService.unregisterEventHandler(
      SpacesModuleConstants.moduleWildcardEvent,
      _socketEventHandler,
    );
    _socketService.unregisterEventHandler(
      DevicesModuleConstants.channelUpdatedEvent,
      _deviceSocketEventHandler,
    );
    _socketService.unregisterEventHandler(
      DevicesModuleConstants.deviceCreatedEvent,
      _deviceSocketEventHandler,
    );
    _socketService.unregisterEventHandler(
      DevicesModuleConstants.deviceUpdatedEvent,
      _deviceSocketEventHandler,
    );
    _socketService.unregisterEventHandler(
      DevicesModuleConstants.deviceDeletedEvent,
      _deviceSocketEventHandler,
    );

    if (locator.isRegistered<SpacesService>()) {
      _spacesService.dispose();
      locator.unregister<SpacesService>();
    }
    if (locator.isRegistered<MediaActivityService>()) {
      _mediaActivityService.dispose();
      locator.unregister<MediaActivityService>();
    }
    if (locator.isRegistered<MediaActivityRepository>()) {
      _mediaActivityRepository.dispose();
      locator.unregister<MediaActivityRepository>();
    }
    if (locator.isRegistered<SpaceStateRepository>()) {
      _spaceStateRepository.dispose();
      locator.unregister<SpaceStateRepository>();
    }
    if (locator.isRegistered<CoversTargetsRepository>()) {
      locator.unregister<CoversTargetsRepository>();
    }
    if (locator.isRegistered<ClimateTargetsRepository>()) {
      locator.unregister<ClimateTargetsRepository>();
    }
    if (locator.isRegistered<LightTargetsRepository>()) {
      locator.unregister<LightTargetsRepository>();
    }
    if (locator.isRegistered<SpacesRepository>()) {
      locator.unregister<SpacesRepository>();
    }
  }

  /// ////////////////
  /// SOCKET HANDLERS
  /// ////////////////

  void _socketEventHandler(String event, Map<String, dynamic> payload) {
    if (event == 'SpacesModule.Occupancy.Changed' ||
        event == 'SpacesModule.ActivityMode.StateChanged') {
      final spaceId = payload['space_id'] as String?;
      if (spaceId != null) _occupancyRegistry.refresh(spaceId);
      if (event == 'SpacesModule.Occupancy.Changed') return;
    }
    if (event == 'SpacesModule.ActivitySchedule.Changed' ||
        event == 'SpacesModule.ActivityMode.StateChanged') {
      final spaceId = payload['space_id'] as String?;
      if (spaceId != null) _modeScheduleRegistry.refresh(spaceId);
      if (event == 'SpacesModule.ActivitySchedule.Changed') return;
    }
    if (event == 'SpacesModule.ActivityMode.ConfigChanged' ||
        event == 'SpacesModule.ActivityMode.StateChanged') {
      final spaceId = payload['space_id'] as String?;
      if (spaceId != null) _activityModesRegistry.refresh(spaceId);
      return;
    }

    /// Space CREATE/UPDATE
    if (event == SpacesModuleConstants.spaceCreatedEvent ||
        event == SpacesModuleConstants.spaceUpdatedEvent) {
      _spacesRepository.insert([payload]);
      _activityModesRegistry.refresh(payload['id'] as String?);
      _modeScheduleRegistry.refresh(payload['id'] as String?);
      _occupancyRegistry.refresh(payload['id'] as String?);

      /// Space DELETE
    } else if (event == SpacesModuleConstants.spaceDeletedEvent &&
        payload.containsKey('id')) {
      _spacesRepository.delete(payload['id']);
      _activityModesRegistry.clearSpace(payload['id'] as String);
      _modeScheduleRegistry.clearSpace(payload['id'] as String);
      _occupancyRegistry.clearSpace(payload['id'] as String);
      _lightTargetsRepository.deleteForSpace(payload['id']);
      _climateTargetsRepository.deleteForSpace(payload['id']);
      _coversTargetsRepository.deleteForSpace(payload['id']);
      _spaceStateRepository.clearForSpace(payload['id']);
      _mediaActivityRepository.clearForSpace(payload['id']);

      /// Light Target CREATE/UPDATE
    } else if (event == SpacesModuleConstants.lightTargetCreatedEvent ||
        event == SpacesModuleConstants.lightTargetUpdatedEvent) {
      _lightTargetsRepository.insertOne(payload);

      /// Light Target DELETE
    } else if (event == SpacesModuleConstants.lightTargetDeletedEvent &&
        payload.containsKey('id')) {
      _lightTargetsRepository.delete(payload['id']);

      /// Climate Target CREATE/UPDATE
    } else if (event == SpacesModuleConstants.climateTargetCreatedEvent ||
        event == SpacesModuleConstants.climateTargetUpdatedEvent) {
      _climateTargetsRepository.insertOne(payload);

      /// Climate Target DELETE
    } else if (event == SpacesModuleConstants.climateTargetDeletedEvent &&
        payload.containsKey('id')) {
      _climateTargetsRepository.delete(payload['id']);

      /// Covers Target CREATE/UPDATE
    } else if (event == SpacesModuleConstants.coversTargetCreatedEvent ||
        event == SpacesModuleConstants.coversTargetUpdatedEvent) {
      _coversTargetsRepository.insertOne(payload);

      /// Covers Target DELETE
    } else if (event == SpacesModuleConstants.coversTargetDeletedEvent &&
        payload.containsKey('id')) {
      _coversTargetsRepository.delete(payload['id']);

      /// Lighting State CHANGED
    } else if (event == SpacesModuleConstants.lightingStateChangedEvent) {
      final spaceId = payload['space_id'] as String?;
      final stateData = payload['state'] as Map<String, dynamic>?;
      if (spaceId != null && stateData != null) {
        _spaceStateRepository.updateLightingState(spaceId, stateData);
      }

      /// Climate State CHANGED
    } else if (event == SpacesModuleConstants.climateStateChangedEvent) {
      final spaceId = payload['space_id'] as String?;
      final stateData = payload['state'] as Map<String, dynamic>?;
      if (spaceId != null && stateData != null) {
        _spaceStateRepository.updateClimateState(spaceId, stateData);
      }

      /// Covers State CHANGED
    } else if (event == SpacesModuleConstants.coversStateChangedEvent) {
      final spaceId = payload['space_id'] as String?;
      final stateData = payload['state'] as Map<String, dynamic>?;
      if (spaceId != null && stateData != null) {
        _spaceStateRepository.updateCoversState(spaceId, stateData);
      }

      /// Sensor State CHANGED
    } else if (event == SpacesModuleConstants.sensorStateChangedEvent) {
      final spaceId = payload['space_id'] as String?;
      final stateData = payload['state'] as Map<String, dynamic>?;
      if (spaceId != null && stateData != null) {
        _spaceStateRepository.updateSensorState(spaceId, stateData);
      }

      /// Media Activity step progress event
    } else if (event == SpacesModuleConstants.mediaActivityStepProgressEvent) {
      final spaceId = payload['space_id'] as String?;
      if (spaceId != null) {
        _mediaActivityRepository.updateStepProgress(spaceId, payload);
      }

      /// Media Activity lifecycle events
    } else if (event == SpacesModuleConstants.mediaActivityActivatingEvent ||
        event == SpacesModuleConstants.mediaActivityActivatedEvent ||
        event == SpacesModuleConstants.mediaActivityFailedEvent ||
        event == SpacesModuleConstants.mediaActivityDeactivatedEvent) {
      final spaceId = payload['space_id'] as String?;
      if (spaceId != null) {
        _mediaActivityRepository.updateActiveState(spaceId, payload);
      }

      /// Media Binding CREATE/UPDATE/DELETE — re-fetch bindings
    } else if (event == SpacesModuleConstants.mediaBindingCreatedEvent ||
        event == SpacesModuleConstants.mediaBindingUpdatedEvent ||
        event == SpacesModuleConstants.mediaBindingDeletedEvent) {
      final spaceId = payload['space_id'] as String?;
      if (spaceId != null) {
        _mediaActivityRepository.refreshBindings(spaceId);
      }

      /// Suggestion CREATED
    } else if (event == SpacesModuleConstants.suggestionCreatedEvent) {
      _handleSuggestionCreated(payload);
    }
  }

  void _handleSuggestionCreated(Map<String, dynamic> payload) {
    try {
      final spaceId = payload['space_id'] as String?;
      final typeStr = payload['type'] as String?;
      final title = payload['title'] as String? ?? '';
      final reason = payload['reason'] as String?;

      if (spaceId == null || typeStr == null) return;

      // Only process suggestions for the space this display is assigned to
      try {
        final displaySpaceId = locator<DisplayRepository>().display?.spaceId;
        if (displaySpaceId != null && displaySpaceId != spaceId) {
          if (kDebugMode) {
            debugPrint(
              '[SPACES MODULE] Ignoring suggestion for space $spaceId '
              '(display is assigned to $displaySpaceId)',
            );
          }
          return;
        }
      } catch (_) {
        // DisplayRepository not available — allow suggestion through
      }

      final type = parseSuggestionType(typeStr);
      if (type == null) return;

      final expiresAtStr = payload['expires_at'] as String?;

      final suggestion = SuggestionModel(
        type: type,
        title: title,
        reason: reason,
        intentType: payload['intent_type'] as String?,
        intentMode: payload['intent_mode'] as String?,
        expiresAt: expiresAtStr != null
            ? DateTime.tryParse(expiresAtStr)
            : null,
      );

      final appSuggestion = SpaceAppSuggestion(
        model: suggestion,
        spaceId: spaceId,
      );

      try {
        locator<SuggestionNotificationService>().enqueue(
          appSuggestion,
          providerId: _suggestionProvider.providerId,
        );
      } catch (_) {
        // Global notification service not available
      }

      if (kDebugMode) {
        debugPrint(
          '[SPACES MODULE] Suggestion created via WebSocket: ${appSuggestion.id}',
        );
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[SPACES MODULE] Error handling suggestion event: $e');
      }
    }
  }

  /// Whether a device event could change what this display's space renders.
  ///
  /// A display is bound to a room *or* to a zone, and a device event carries
  /// both: `room_id` names the room, `zone_ids` the zones it belongs to. The
  /// room comparison alone therefore never fires for a zone-bound display, and
  /// its target lists would keep a hidden source and miss the virtual device
  /// that replaced it.
  ///
  /// A hide and a create are treated as affecting every space, because they are
  /// the events that change what a space *contains* and the payload cannot rule
  /// this display out: a device leaving the space in the same write no longer
  /// names it, and a `null` room means it may have just left.
  bool _couldAffectSpace(
    String displaySpaceId,
    String event,
    Map<String, dynamic> payload,
  ) {
    if (event == DevicesModuleConstants.deviceCreatedEvent ||
        payload['hidden'] == true) {
      return true;
    }

    final roomId = payload['room_id'] as String?;

    if (roomId == null || roomId == displaySpaceId) {
      return true;
    }

    final zoneIds = payload['zone_ids'];

    return zoneIds is List && zoneIds.contains(displaySpaceId);
  }

  /// Re-read this space's light, climate and cover targets.
  ///
  /// The target lists are derived from the space's devices, and they live in
  /// repositories of their own — dropping a row from [DevicesRepository]
  /// leaves them holding it. A source device is hidden the moment a virtual
  /// device replaces it, so without this a running panel keeps rendering and
  /// commanding the physical source, and never picks up the replacement,
  /// until it restarts. Deleting a device leaves the same residue.
  ///
  /// Re-read rather than pruned locally, because the backend already answers
  /// these endpoints from the *visible* devices in the space: one request
  /// settles both halves — what left the list and what took its place.
  void _refreshSpaceTargets(String spaceId) {
    // Queued behind whatever refresh is already running, so the last one asked
    // for is the last one applied. The wizard fires two in a row — the virtual
    // device's own create, then the source's hide — and `fetchForSpace()` ends
    // in an unconditional `replace()`. Left to race, a slower first response
    // carrying the pre-hide list can land after the correct post-hide one and
    // make the physical source commandable again until something else
    // refreshes.
    _targetsRefresh = _targetsRefresh
        .then((_) async {
          await _lightTargetsRepository.fetchForSpace(spaceId);
          await _climateTargetsRepository.fetchForSpace(spaceId);
          await _coversTargetsRepository.fetchForSpace(spaceId);
        })
        .catchError((Object _) {
          // A failed refresh is already logged by the repository it came from, and
          // must not close the queue behind it.
        });
  }

  /// Handle devices module events to sync names to targets and refresh
  /// media endpoints when device assignments change.
  ///
  /// Exposed for tests: the handler is registered with the socket service,
  /// which a test would otherwise have to drive through a live connection.
  @visibleForTesting
  void handleDeviceSocketEvent(String event, Map<String, dynamic> payload) =>
      _deviceSocketEventHandler(event, payload);

  void _deviceSocketEventHandler(String event, Map<String, dynamic> payload) {
    if (!payload.containsKey('id')) return;
    _activityModesRegistry.refreshAffected((spaceId) {
      // Device updates/deletes may omit the previous membership; keep those conservative.
      if (event == DevicesModuleConstants.deviceUpdatedEvent ||
          event == DevicesModuleConstants.deviceDeletedEvent) {
        return true;
      }
      // Missing membership is unknown, including the space a device just left.
      if (payload['room_id'] is! String || payload['zone_ids'] is! List) {
        return true;
      }
      if (_couldAffectSpace(spaceId, event, payload)) return true;
      final id = payload['id'];
      final channel = event == DevicesModuleConstants.channelUpdatedEvent;
      return _lightTargetsRepository
              .getLightTargetsForSpace(spaceId)
              .any(
                (target) =>
                    channel ? target.channelId == id : target.deviceId == id,
              ) ||
          _climateTargetsRepository
              .getClimateTargetsForSpace(spaceId)
              .any(
                (target) =>
                    channel ? target.channelId == id : target.deviceId == id,
              ) ||
          _coversTargetsRepository
              .getCoversTargetsForSpace(spaceId)
              .any(
                (target) =>
                    channel ? target.channelId == id : target.deviceId == id,
              );
    });

    final id = payload['id'] as String;

    if (event == DevicesModuleConstants.channelUpdatedEvent) {
      // Sync channel name to targets
      final name = payload['name'] as String?;
      if (name != null) {
        _lightTargetsRepository.updateChannelName(id, name);
        _coversTargetsRepository.updateChannelName(id, name);
      }
    } else if (event == DevicesModuleConstants.deviceCreatedEvent ||
        event == DevicesModuleConstants.deviceUpdatedEvent) {
      // Sync device name to targets
      if (event == DevicesModuleConstants.deviceUpdatedEvent) {
        final name = payload['name'] as String?;
        if (name != null) {
          _lightTargetsRepository.updateDeviceName(id, name);
          _coversTargetsRepository.updateDeviceName(id, name);
        }
      }

      // Refresh media endpoints when a device is created/updated
      // (e.g. assigned to this space via bulkAssign) — the derived
      // endpoint list may have changed.
      //
      // When room_id matches the display's room the device was added to
      // our space.  When room_id is null the device was unassigned and
      // may have just LEFT our space, so we must also refresh.
      try {
        final displaySpaceId = locator<DisplayRepository>().display?.spaceId;
        if (displaySpaceId != null) {
          final roomId = payload['room_id'] as String?;
          if (roomId == null || roomId == displaySpaceId) {
            _mediaActivityRepository.refreshEndpoints(displaySpaceId);
          }

          if (_couldAffectSpace(displaySpaceId, event, payload)) {
            _refreshSpaceTargets(displaySpaceId);
          }
        }
      } catch (_) {
        // DisplayRepository not available
      }
    } else if (event == DevicesModuleConstants.deviceDeletedEvent) {
      // A device was removed — refresh endpoints for the display's space
      // since we don't know which space the device belonged to.
      try {
        final displaySpaceId = locator<DisplayRepository>().display?.spaceId;
        if (displaySpaceId != null) {
          _mediaActivityRepository.refreshEndpoints(displaySpaceId);
          _refreshSpaceTargets(displaySpaceId);
        }
      } catch (_) {
        // DisplayRepository not available
      }
    }
  }
}
