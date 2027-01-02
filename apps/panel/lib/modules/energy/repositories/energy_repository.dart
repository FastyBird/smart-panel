import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_breakdown.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_timeseries.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';

/// Fetch state for energy data.
enum EnergyDataState {
	initial,
	loading,
	loaded,
	error,
}

/// Repository that manages energy state for the standalone energy screen.
///
/// Wraps [EnergyService] and adds reactive state management via [ChangeNotifier].
/// Also handles support detection: if the backend returns 404/501 for the
/// summary endpoint, energy is considered unsupported.
class EnergyRepository extends ChangeNotifier {
	final EnergyService _service;

	EnergyDataState _state = EnergyDataState.initial;
	bool _isSupported = false;
	bool _scoped = false;
	bool _supportChecked = false;
	Future<bool>? _supportProbe;

	EnergySummary? _summary;
	EnergyTimeseries? _timeseries;
	EnergyBreakdown? _breakdown;
	EnergyRange _selectedRange = EnergyRange.today;
	EnergyRange? _dataRange;
	int _fetchGeneration = 0;
	String? _detailSpace;

	EnergyRepository({required EnergyService service}) : _service = service;

	// ---------------------------------------------------------------------------
	// GETTERS
	// ---------------------------------------------------------------------------

	void stageSnapshot(SnapshotBatch batch, Map<(String, EnergyRange), EnergySummary> next) {
		batch.replace(() {
			_scoped = true;
			_headerGenerations.clear();
			_headerSummaries..clear()..addAll(next);
			_isSupported = next.isNotEmpty;
			_supportChecked = true;
			// The range, charts and any outstanding detail GET belong to the
			// open screen. Only a scope exit invalidates that separate request.
			if (_detailSpace != null && next.keys.any((key) => key.$1 == _detailSpace)) return;
			_detailSpace = null;
			_fetchGeneration++;
			_state = EnergyDataState.initial;
			_summary = next[('home', EnergyRange.today)];
			_dataRange = null;
			_timeseries = null;
			_breakdown = null;
		}, notifyListeners);
	}

	EnergyDataState get state => _state;
	bool get isSupported => _isSupported;
	bool get supportChecked => _supportChecked;
	EnergySummary? get summary => _summary;
	EnergyTimeseries? get timeseries => _timeseries;
	EnergyBreakdown? get breakdown => _breakdown;
	EnergyRange get selectedRange => _selectedRange;

	/// The range [summary], [timeseries] and [breakdown] belong to; null
	/// before the first load lands and after a failed one. While another
	/// range loads it stays on the previous one, so the screen keeps the
	/// numbers and labels them correctly.
	EnergyRange? get dataRange => _dataRange;

	/// Summaries for the header widgets, one per space and range: the home's
	/// and a room's can be asked for at the same time.
	final Map<(String, EnergyRange), EnergySummary?> _headerSummaries = {};
	/// The request each header summary came from.
	final Map<(String, EnergyRange), int> _headerGenerations = {};
	int _headerGeneration = 0;

	/// The header summary of [spaceId] over [range]; null until it has loaded.
	EnergySummary? headerSummaryFor(String spaceId, EnergyRange range) => _headerSummaries[(spaceId, range)];

	// ---------------------------------------------------------------------------
	// SUPPORT DETECTION
	// ---------------------------------------------------------------------------

	/// Probes the summary endpoint to determine if energy is supported.
	///
	/// Returns true if the backend returns a valid response (even with zeros).
	/// Returns false on 404, 501, or clear "not available" errors.
	/// Caches the result to avoid repeated probing. Calls made while a probe is
	/// running share it, so a late answer can not undo a newer one.
	Future<bool> checkSupport(String spaceId, {EnergyRange range = EnergyRange.today}) async {
		if (_supportChecked) return _isSupported;

		return _supportProbe ??= _probeSupport(spaceId, range).whenComplete(() => _supportProbe = null);
	}

	Future<bool> _probeSupport(String spaceId, EnergyRange range) async {
		try {
			final summary = await _service.fetchSummary(spaceId, range);
			_isSupported = summary != null;
			_headerSummaries[(spaceId, range)] = summary;
		} on DioException {
			_isSupported = false;
		} catch (e) {
			_isSupported = false;
			if (kDebugMode) {
				debugPrint('[ENERGY REPOSITORY] Support check failed: $e');
			}
		}

		_supportChecked = true;
		notifyListeners();
		return _isSupported;
	}

	/// Re-fetches the header summary for a specific range.
	///
	/// Unlike [checkSupport], this always fetches fresh data regardless of
	/// whether support has already been checked. An answer is dropped only when
	/// a later call for the same space and range has already been answered, so
	/// one that failed or brought no data does not cost the answer of the one
	/// before it, nor the summary that is there.
	Future<void> refreshHeaderSummary(String spaceId, EnergyRange range) async {
		if (_scoped || !_isSupported) return;

		final key = (spaceId, range);
		final generation = ++_headerGeneration;

		try {
			final summary = await _service.fetchSummary(spaceId, range);

			if (summary == null || generation < (_headerGenerations[key] ?? 0)) return;

			_headerGenerations[key] = generation;
			_headerSummaries[key] = summary;
			notifyListeners();
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[ENERGY REPOSITORY] Header summary refresh failed: $e');
			}
		}
	}

	// ---------------------------------------------------------------------------
	// DATA FETCHING
	// ---------------------------------------------------------------------------

	/// Fetches all energy data for the given space and current range.
	///
	/// The latest call wins: a response that lands after a newer fetch
	/// started (rapid range taps, a retry) is discarded, so the screen
	/// always shows the last selection. The previous data stays while the
	/// fetch runs; a failed fetch clears it.
	Future<void> fetchData(String spaceId) async {
		_detailSpace = spaceId;
		final rangeAtStart = _selectedRange;
		final generation = ++_fetchGeneration;

		_state = EnergyDataState.loading;
		notifyListeners();

		try {
			final results = await Future.wait([
				_service.fetchSummary(spaceId, rangeAtStart),
				_service.fetchTimeseries(spaceId, rangeAtStart),
				_service.fetchBreakdown(spaceId, rangeAtStart, limit: 10),
			]);

			if (generation != _fetchGeneration) return;

			_summary = results[0] as EnergySummary?;
			_timeseries = results[1] as EnergyTimeseries?;
			_breakdown = results[2] as EnergyBreakdown?;
			_dataRange = rangeAtStart;
			_state = EnergyDataState.loaded;
		} catch (e) {
			if (generation != _fetchGeneration) return;

			if (kDebugMode) {
				debugPrint('[ENERGY REPOSITORY] Error fetching data: $e');
			}
			_summary = null;
			_timeseries = null;
			_breakdown = null;
			_dataRange = null;
			_state = EnergyDataState.error;
		}

		notifyListeners();
	}

	/// Changes the selected range and re-fetches data; the previous range's
	/// data stays until the new one lands.
	Future<void> setRange(String spaceId, EnergyRange range) async {
		if (range == _selectedRange) return;

		_selectedRange = range;

		await fetchData(spaceId);
	}
}
