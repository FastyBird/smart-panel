import 'dart:async';

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_domains.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/media_activity/media_activity.dart';
import 'package:flutter/foundation.dart';

/// Repository for media activity domain API calls.
///
/// Uses Dio directly since the generated API client does not yet include
/// the new media activity endpoints.
class MediaActivityRepository extends ChangeNotifier {
	final Dio _dio;
	final bool Function(String)? _admits;

	/// Cached endpoints by space ID
	final Map<String, List<MediaEndpointModel>> _endpoints = {};

	/// Cached bindings by space ID
	final Map<String, List<MediaActivityBindingModel>> _bindings = {};

	/// Cached active state by space ID
	final Map<String, MediaActiveStateModel> _activeStates = {};

	/// The spaces whose active state has been fetched. An event or a request
	/// of the panel's own can fill [_activeStates] without it.
	final Set<String> _fetchedStates = {};

	/// The start or turn-off under way by space. An answer to an older one is
	/// out of date, and so is one to a request the gateway's events overtook.
	final Map<String, _Request> _requests = {};

	int _lastRequest = 0;

	/// The latest fetch of each kind by room. An answer to an older one is out
	/// of date, and so is one to a fetch from before the room was cleared.
	final Map<String, int> _fetches = {};

	int _lastFetch = 0;

	bool _isLoading = false;
	DisplaysModuleDataSnapshotDomains? _selection;
	bool _disposed = false;

	@override
	void dispose() {
		_disposed = true;
		_fetches.clear();
		_requests.clear();
		super.dispose();
	}

	MediaActivityRepository({
		required Dio dio,
		bool Function(String)? admits,
	}) : _dio = dio, _admits = admits;

	bool get isLoading => _isLoading;

	/// Only the binding keys are public in protocol 1. The endpoint IDs do
	/// not carry the display/audio/source roles needed by an activity detail.
	void stageSnapshot(SnapshotBatch batch, DisplaysModuleDataSnapshotDomains? domains) {
		final space = domains?.spaceId;
		final bindings = <String, MediaActivityBindingModel>{};
		if (domains != null) {
			for (final item in domains.mediaBindings) {
				final key = mediaActivityKeyFromString(item.activityKey);
				requireSnapshot(key != null, 'media activity');
				addUnique(bindings, item.id, MediaActivityBindingModel(
					id: item.id,
					spaceId: domains.spaceId,
					activityKey: key!,
				));
			}
		}
		batch.replace(() {
			final previous = _selection;
			_selection = domains;
			if (domains != null && previous != null &&
					space == previous.spaceId &&
					listEquals(domains.memberDeviceIds, previous.memberDeviceIds) &&
					listEquals(domains.mediaBindings, previous.mediaBindings) &&
					_bindings.containsKey(space)) {
				// Unchanged summary. Keep hydrated bindings and pending detail reads.
				return;
			}
			invalidateReads();
			_fetches.removeWhere((key, _) => space == null || !key.endsWith(':$space'));
			_endpoints.clear();
			_bindings.clear();
			if (space != null) _bindings[space] = bindings.values.toList();
			_activeStates.removeWhere((id, _) => id != space);
			_fetchedStates.removeWhere((id) => id != space);
			_requests.removeWhere((id, _) => id != space);
		}, notifyListeners);
	}

	/// Retain demand for state and endpoints even if the first GET never completed.
	void invalidateReads() => _fetches.updateAll((_, _) => 0);

	bool hasRequestedEndpoints(String spaceId) => _fetches.containsKey('endpoints:$spaceId');

	bool hasRequestedActiveState(String spaceId) =>
			_activeStates.containsKey(spaceId) || _fetches.containsKey('state:$spaceId');

	bool hasRequestedBindings(String spaceId) => _fetches.containsKey('bindings:$spaceId');

	int? _beginFetch(String kind, String spaceId) {
		if (_disposed) return null;
		final key = '$kind:$spaceId';
		if (_admits?.call(spaceId) == false) {
			// During recovery keep demand only for the last selected room.
			if (_selection?.spaceId == spaceId) _fetches[key] = 0;
			return null;
		}
		return _fetches[key] = ++_lastFetch;
	}

	bool _isLatestFetch(String kind, String spaceId, int fetch) => _fetches['$kind:$spaceId'] == fetch;

	/// Whether the room's endpoints, bindings and state have all been fetched.
	/// A failed fetch leaves the room not loaded, so an empty list means "none"
	/// only once this is true.
	bool isLoaded(String spaceId) =>
			_endpoints.containsKey(spaceId) &&
			_bindings.containsKey(spaceId) &&
			_fetchedStates.contains(spaceId);

	// ============================================
	// ENDPOINTS
	// ============================================

	List<MediaEndpointModel> getEndpoints(String spaceId) {
		return _endpoints[spaceId] ?? [];
	}

	Future<List<MediaEndpointModel>> fetchEndpoints(String spaceId) async {
		final fetch = _beginFetch('endpoints', spaceId);
		if (fetch == null) return [];
		try {
			final response = await _dio.get('/modules/spaces/spaces/$spaceId/media/endpoints');
			if (!_isLatestFetch('endpoints', spaceId, fetch)) return _endpoints[spaceId] ?? [];

			if (response.statusCode == 200) {
				final data = response.data['data'] as Map<String, dynamic>;
				final endpointsList = data['endpoints'] as List<dynamic>? ?? [];
				final endpoints = endpointsList
						.map((e) => MediaEndpointModel.fromJson(e as Map<String, dynamic>))
						.toList();
				_endpoints[spaceId] = endpoints;
				notifyListeners();
				return endpoints;
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] API error fetching endpoints for $spaceId: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Error fetching endpoints for $spaceId: $e',
				);
			}
		}
		return _endpoints[spaceId] ?? [];
	}

	// ============================================
	// BINDINGS
	// ============================================

	List<MediaActivityBindingModel> getBindings(String spaceId) {
		return _bindings[spaceId] ?? [];
	}

	MediaActivityBindingModel? getBindingForActivity(String spaceId, MediaActivityKey activityKey) {
		return getBindings(spaceId).cast<MediaActivityBindingModel?>().firstWhere(
			(b) => b!.activityKey == activityKey,
			orElse: () => null,
		);
	}

	Future<List<MediaActivityBindingModel>> fetchBindings(String spaceId) async {
		final fetch = _beginFetch('bindings', spaceId);
		if (fetch == null) return [];
		try {
			final response = await _dio.get('/modules/spaces/spaces/$spaceId/media/bindings');
			if (!_isLatestFetch('bindings', spaceId, fetch)) return _bindings[spaceId] ?? [];

			if (response.statusCode == 200) {
				final data = response.data['data'] as List<dynamic>;
				final bindings = data
						.map((e) => MediaActivityBindingModel.fromJson(e as Map<String, dynamic>))
						.toList();
				_bindings[spaceId] = bindings;
				notifyListeners();
				return bindings;
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] API error fetching bindings for $spaceId: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Error fetching bindings for $spaceId: $e',
				);
			}
		}
		return _bindings[spaceId] ?? [];
	}

	// ============================================
	// ACTIVE STATE
	// ============================================

	MediaActiveStateModel? getActiveState(String spaceId) {
		return _activeStates[spaceId];
	}

	Future<MediaActiveStateModel?> fetchActiveState(String spaceId) async {
		final fetch = _beginFetch('state', spaceId);
		if (fetch == null) return null;
		final before = _activeStates[spaceId];
		final wasOpen = _requests[spaceId]?.isOpen ?? false;
		try {
			final response = await _dio.get('/modules/spaces/spaces/$spaceId/media/activities/active');
			if (!_isLatestFetch('state', spaceId, fetch)) return _activeStates[spaceId];

			if (response.statusCode == 200) {
				final data = response.data['data'];
				final state = data != null && data is Map<String, dynamic>
						? MediaActiveStateModel.fromJson(data, spaceId: spaceId)
						// No active activity
						: MediaActiveStateModel.empty(spaceId);
				// The answer may be from before a start or turn-off under way, or
				// before what an event or a request of the panel's own said since:
				// those say what is going on.
				final isOutOfDate = wasOpen || !identical(_activeStates[spaceId], before);
				if (!isOutOfDate) _activeStates[spaceId] = state;
				// The request may end without an answer, and its events may be missed:
				// the room is asked again once it is over.
				if (wasOpen || (_requests[spaceId]?.isOpen ?? false)) _fetchAgainAfterRequest(spaceId);
				_fetchedStates.add(spaceId);
				notifyListeners();
				return _activeStates[spaceId];
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] API error fetching active state for $spaceId: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Error fetching active state for $spaceId: $e',
				);
			}
		}
		return _activeStates[spaceId];
	}

	/// Update active state from WebSocket event data.
	void updateActiveState(String spaceId, Map<String, dynamic> json) {
		try {
			final newState = MediaActiveStateModel.fromJson(json, spaceId: spaceId);

			_requests[spaceId]?.see(newState);
			// An activating event starts a run of its own, with its own plan: the
			// gateway leaves out a plan without steps.
			_activeStates[spaceId] = newState.isActivating ? newState : newState.continuing(_activeStates[spaceId]);

			notifyListeners();
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Failed to parse active state update: $e',
				);
			}
		}
	}

	/// Update a single step's progress from a STEP_PROGRESS WebSocket event.
	void updateStepProgress(String spaceId, Map<String, dynamic> json) {
		try {
			final current = _activeStates[spaceId];

			// Only while it runs: a request that got no answer may run on.
			if (current == null || !(current.isActivating || current.isUnconfirmed)) return;
			// The gateway builds its plan again: the preview does not say which step
			// an index is.
			if (current.isPreviewPlan) return;
			// A step of another activity, which may run alongside.
			if (json['activity_key'] != null &&
					mediaActivityKeyFromString(json['activity_key'] as String?) != current.activityKey) {
				return;
			}

			final stepIndex = json['step_index'] as int?;
			final statusStr = json['status'] as String?;

			if (stepIndex == null || statusStr == null) return;

			final newStatus = mediaStepStatusFromString(statusStr);

			_activeStates[spaceId] = current.copyWithStepStatus(stepIndex, newStatus);
			notifyListeners();
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Failed to parse step progress update: $e',
				);
			}
		}
	}

	// ============================================
	// ACTIVATION / DEACTIVATION
	// ============================================

	Future<MediaActivationResultModel?> activateActivity(
		String spaceId,
		MediaActivityKey activityKey, {
		required AppLocalizations localizations,
	}) async {
		final request = _begin(spaceId, activityKey);
		// Optimistic update: the panel shows the activity starting at once; the
		// preview below fills in its steps.
		_activeStates[spaceId] = MediaActiveStateModel(
			spaceId: spaceId,
			activityKey: activityKey,
			state: MediaActivationState.activating,
		);
		notifyListeners();

		List<MediaActivationPlanStepModel> previewSteps = [];
		try {
			final preview = await previewActivity(spaceId, activityKey);
			if (preview != null) {
				previewSteps = preview.plan.asMap().entries.map((e) =>
					MediaActivationPlanStepModel(
						index: e.key,
						label: e.value.label ?? localizations.media_activation_step_fallback(e.key + 1),
						critical: e.value.critical,
					),
				).toList();
			}
		} catch (_) {
			// Preview failure is non-critical — proceed without steps
		}

		// Another run's event may have come in the meantime.
		final starting = _activeStates[spaceId];
		if (previewSteps.isNotEmpty &&
				_isLatest(spaceId, request) &&
				starting != null &&
				starting.isActivating &&
				starting.activityKey == activityKey &&
				starting.planSteps.isEmpty) {
			_activeStates[spaceId] = starting.copyWithSteps(previewSteps, isPreviewPlan: true);
			notifyListeners();
		}

		// A newer request, or a change of the gateway's, took over while the
		// preview loaded.
		if (!_isLatest(spaceId, request)) {
			_close(spaceId, request);
			return null;
		}

		_requests[spaceId]!.isSent = true;
		try {
			final keyStr = mediaActivityKeyToString(activityKey);
			final response = await _dio.post('/modules/spaces/spaces/$spaceId/media/activities/$keyStr/activate', data: {});

			final statusCode = response.statusCode ?? 0;
			if (statusCode >= 200 && statusCode < 300) {
				final data = response.data['data'] as Map<String, dynamic>;
				final result = MediaActivationResultModel.fromJson(data);
				// A later request, or an event of another run, has said what is going
				// on.
				if (!_isLatest(spaceId, request)) return result;

				// Update state from result
				_activeStates[spaceId] = MediaActiveStateModel(
					spaceId: spaceId,
					activityKey: result.activityKey,
					state: result.state,
					resolved: result.resolved,
					lastResult: result.summary,
					warnings: result.warnings,
				).continuing(_activeStates[spaceId]);
				notifyListeners();
				return result;
			} else {
				_fail(spaceId, request, activityKey: activityKey, statusCode: statusCode);
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] API error activating $activityKey for $spaceId: ${e.response?.statusCode}',
				);
			}
			_fail(spaceId, request, activityKey: activityKey, statusCode: e.response?.statusCode);
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Error activating $activityKey for $spaceId: $e',
				);
			}
			_fail(spaceId, request, activityKey: activityKey);
		} finally {
			_close(spaceId, request);
		}
		return null;
	}

	Future<MediaDryRunPreviewModel?> previewActivity(
		String spaceId,
		MediaActivityKey activityKey,
	) async {
		try {
			final keyStr = mediaActivityKeyToString(activityKey);
			final response = await _dio.post(
				'/modules/spaces/spaces/$spaceId/media/activities/$keyStr/preview', data: {},
			);

			final statusCode = response.statusCode ?? 0;
			if (statusCode >= 200 && statusCode < 300) {
				final data = response.data['data'] as Map<String, dynamic>;
				return MediaDryRunPreviewModel.fromJson(data);
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] API error previewing $activityKey for $spaceId: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Error previewing $activityKey for $spaceId: $e',
				);
			}
		}
		return null;
	}

	Future<MediaActivationResultModel?> deactivateActivity(String spaceId) async {
		final request = _begin(spaceId, null);
		_requests[spaceId]!.isSent = true;
		// Optimistic update
		_activeStates[spaceId] = MediaActiveStateModel(
			spaceId: spaceId,
			activityKey: MediaActivityKey.off,
			state: MediaActivationState.deactivating,
		);
		notifyListeners();

		try {
			final response = await _dio.post('/modules/spaces/spaces/$spaceId/media/activities/deactivate', data: {});

			final statusCode = response.statusCode ?? 0;
			if (statusCode >= 200 && statusCode < 300) {
				final data = response.data['data'] as Map<String, dynamic>;
				final result = MediaActivationResultModel.fromJson(data);
				// A later request, or an event of an activity started since, has said
				// what is going on.
				if (!_isLatest(spaceId, request)) return result;

				_activeStates[spaceId] = MediaActiveStateModel(
					spaceId: spaceId,
					activityKey: null,
					state: result.state,
					resolved: result.resolved,
					lastResult: result.summary,
					warnings: result.warnings,
				);
				notifyListeners();
				return result;
			} else {
				_fail(spaceId, request, statusCode: statusCode);
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] API error deactivating for $spaceId: ${e.response?.statusCode}',
				);
			}
			_fail(spaceId, request, statusCode: e.response?.statusCode);
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[MEDIA ACTIVITY] Error deactivating for $spaceId: $e',
				);
			}
			_fail(spaceId, request);
		} finally {
			_close(spaceId, request);
		}
		return null;
	}

	int _begin(String spaceId, MediaActivityKey? activityKey) {
		final request = ++_lastRequest;
		// A refresh left out for the request before is still owed: the new one
		// asks it once it is over.
		final isOwed = _requests[spaceId]?.fetchAgain ?? false;
		_requests[spaceId] = _Request(request, activityKey)..fetchAgain = isOwed;
		return request;
	}

	/// [request] has its answer, or will not be sent.
	void _close(String spaceId, int request) {
		final latest = _requests[spaceId];
		if (latest == null || latest.id != request) return;
		latest.isOpen = false;
		if (latest.fetchAgain) {
			latest.fetchAgain = false;
			unawaited(fetchActiveState(spaceId));
		}
	}

	/// Fetches the room's state once the request under way is over; now when
	/// it is already.
	void _fetchAgainAfterRequest(String spaceId) {
		final request = _requests[spaceId];
		if (request != null && request.isOpen) {
			request.fetchAgain = true;
		} else {
			unawaited(fetchActiveState(spaceId));
		}
	}

	/// Whether [request] is the room's latest, and no event of another run
	/// came in since it began.
	bool _isLatest(String spaceId, int request) {
		final latest = _requests[spaceId];
		return latest != null && latest.id == request && !latest.isOvertaken;
	}

	/// Fails [request], to start [activityKey] or to turn everything off.
	///
	/// Only a client error is the gateway's refusal. After anything else (no
	/// answer, a server error) the request may have gone through.
	void _fail(String spaceId, int request, {MediaActivityKey? activityKey, int? statusCode}) {
		final isRefused = statusCode != null && statusCode >= 400 && statusCode < 500 && statusCode != 408;
		final current = _activeStates[spaceId];
		final isWaiting = current == null ||
				(activityKey == null
						? current.isDeactivating
						: current.isActivating && current.activityKey == activityKey);

		// A later request, or an event of the gateway, has said what is going on.
		if (!_isLatest(spaceId, request) || !isWaiting) return;

		_activeStates[spaceId] = MediaActiveStateModel(
			spaceId: spaceId,
			activityKey: activityKey,
			state: MediaActivationState.failed,
			isUnconfirmed: !isRefused,
		).continuing(current);
		notifyListeners();
	}

	// ============================================
	// BATCH & LIFECYCLE
	// ============================================

	/// Fetch all media activity data for a space.
	Future<void> fetchAllForSpace(String spaceId) async {
		if (_disposed) return;
		_isLoading = true;
		notifyListeners();

		try {
			await Future.wait([
				fetchEndpoints(spaceId),
				fetchBindings(spaceId),
				fetchActiveState(spaceId),
			]);
		} finally {
			_isLoading = false;
			if (!_disposed) notifyListeners();
		}
	}

	/// Clear all cached data.
	void clearAll() {
		_selection = null;
		_endpoints.clear();
		_bindings.clear();
		_activeStates.clear();
		_fetchedStates.clear();
		// Nothing under way may fill the cache again.
		_requests.clear();
		_fetches.clear();
		_isLoading = false;
		notifyListeners();
	}

	/// Re-fetch bindings for a space (called on WebSocket binding events).
	///
	/// Also refreshes endpoints because a binding change may reference
	/// endpoints from newly assigned devices that are not yet cached.
	Future<void> refreshBindings(String spaceId) async {
		await Future.wait([
			fetchBindings(spaceId),
			fetchEndpoints(spaceId),
		]);
	}

	/// Re-fetch endpoints for a space (called when device assignments change).
	Future<void> refreshEndpoints(String spaceId) async {
		await fetchEndpoints(spaceId);
	}

	/// Clear data for a specific space.
	void clearForSpace(String spaceId) {
		_endpoints.remove(spaceId);
		_bindings.remove(spaceId);
		_activeStates.remove(spaceId);
		_fetchedStates.remove(spaceId);
		_requests.remove(spaceId);
		_fetches.removeWhere((key, _) => key.endsWith(':$spaceId'));
		notifyListeners();
	}
}

/// A start, or a turn-off when [activityKey] is null, and what the gateway
/// said since it began.
class _Request {
	final int id;
	final MediaActivityKey? activityKey;

	bool _hasStarted = false;
	bool _hasEnded = false;

	/// Not answered yet.
	bool isOpen = true;

	/// Gone out to the gateway: before, any event is another run's.
	bool isSent = false;

	/// A fetch of the room's state was left out while this was under way.
	bool fetchAgain = false;

	/// An event of another run came in: another client, or the gateway on its
	/// own, changed the room meanwhile.
	bool isOvertaken = false;

	_Request(this.id, this.activityKey);

	/// Takes in an event of the gateway. A start runs once and ends once (the
	/// panel may miss either); a turn-off only ends.
	void see(MediaActiveStateModel event) {
		if (_hasEnded || !isSent) {
			isOvertaken = true;
		} else if (activityKey == null) {
			if (event.isDeactivated) {
				_hasEnded = true;
			} else {
				isOvertaken = true;
			}
		} else if (event.activityKey != activityKey) {
			isOvertaken = true;
		} else if (event.isActivating) {
			if (_hasStarted) isOvertaken = true;
			_hasStarted = true;
		} else if (event.isActive || event.isFailed) {
			_hasEnded = true;
		} else {
			isOvertaken = true;
		}
	}
}
