import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_space_type.dart';
import 'package:fastybird_smart_panel/api/spaces_module/spaces_module_client.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/spaces/models/spaces/space.dart';
import 'package:flutter/foundation.dart';

class SpacesRepository extends ChangeNotifier {
  final SpacesModuleClient _apiClient;

  Map<String, SpaceModel> _spaces = {};
  bool _isLoading = false;

  /// Live changes by space ID, numbered in order, kept while a fetch runs.
  /// A fetch answer was read before the changes numbered after its start,
  /// so it must not undo them.
  final Map<String, int> _liveChanges = {};
  int _liveChangeCount = 0;
  int _fetchesRunning = 0;

  /// Fetches numbered in the order they started. An answer from a fetch that
  /// started before the one last applied is older, so it is dropped.
  int _fetchesStarted = 0;
  int _fetchApplied = 0;

  SpacesRepository({
    required SpacesModuleClient apiClient,
  }) : _apiClient = apiClient;

  void stageSnapshot(SnapshotBatch batch, Map<String, SpaceModel> next) {
    batch.replace(() {
      _fetchApplied = ++_fetchesStarted;
      _spaces = next;
    }, notifyListeners);
  }

  bool get isLoading => _isLoading;

  /// Get all spaces
  List<SpaceModel> get spaces => _spaces.values.toList();

  /// Get all rooms (spaces with type=room)
  List<SpaceModel> get rooms => _spaces.values
      .where((s) => s.type == SpacesModuleDataSpaceType.room)
      .toList()
    ..sort((a, b) => a.displayOrder.compareTo(b.displayOrder));

  /// Get all zones (spaces with type=zone)
  List<SpaceModel> get zones => _spaces.values
      .where((s) => s.type == SpacesModuleDataSpaceType.zone)
      .toList()
    ..sort((a, b) => a.displayOrder.compareTo(b.displayOrder));

  /// Get a specific space by ID
  SpaceModel? getSpace(String id) => _spaces[id];

  /// Get spaces by list of IDs
  List<SpaceModel> getSpaces(List<String> ids) {
    return _spaces.entries
        .where((entry) => ids.contains(entry.key))
        .map((entry) => entry.value)
        .toList();
  }

  /// Get child rooms of a zone
  List<SpaceModel> getChildRooms(String zoneId) {
    return _spaces.values.where((s) => s.parentId == zoneId).toList()
      ..sort((a, b) => a.displayOrder.compareTo(b.displayOrder));
  }

  /// Insert spaces from raw JSON data
  void insert(List<Map<String, dynamic>> jsonList) {
    _merge(jsonList, live: true);
  }

  void _noteLiveChange(String id) {
    if (_fetchesRunning > 0) _liveChanges[id] = ++_liveChangeCount;
  }

  bool _changedSince(String id, int since) => (_liveChanges[id] ?? 0) > since;

  void _merge(
    List<Map<String, dynamic>> jsonList, {
    bool live = false,
    int? fullListSince,
  }) {
    Map<String, SpaceModel> newData = {..._spaces};
    final listed = <String>{};
    var everyEntryNamed = true;

    for (var json in jsonList) {
      final rawId = json['id'];
      if (rawId is String) {
        listed.add(rawId);
      } else {
        everyEntryNamed = false;
      }

      try {
        final space = SpaceModel.fromJson(json);
        if (live) _noteLiveChange(space.id);
        if (fullListSince != null && _changedSince(space.id, fullListSince)) {
          continue;
        }
        newData[space.id] = space;
      } catch (e) {
        if (kDebugMode) {
          debugPrint(
            '[SPACES MODULE][SPACES] Failed to parse space: $e',
          );
        }
      }
    }

    // A full list drops the spaces the server no longer has, unless a live
    // event added them after the list was read. An entry without an ID
    // could be any space, so then nothing is dropped.
    if (fullListSince != null && everyEntryNamed) {
      newData.removeWhere(
        (id, _) => !listed.contains(id) && !_changedSince(id, fullListSince),
      );
    }

    if (!mapEquals(_spaces, newData)) {
      _spaces = newData;
      notifyListeners();
    }
  }

  /// Delete a space by ID
  void delete(String id) {
    _noteLiveChange(id);

    if (_spaces.containsKey(id) && _spaces.remove(id) != null) {
      if (kDebugMode) {
        debugPrint('[SPACES MODULE][SPACES] Removed space: $id');
      }
      notifyListeners();
    }
  }

  /// Fetch all spaces from the API. Returns whether the spaces were loaded.
  Future<bool> fetchAll() async {
    _isLoading = true;
    notifyListeners();

    var loaded = false;
    final since = _liveChangeCount;
    final fetch = ++_fetchesStarted;
    _fetchesRunning++;

    try {
      final response = await _apiClient.getSpacesModuleSpaces();

      if (response.response.statusCode == 200) {
        final raw = List<Map<String, dynamic>>.from(
          response.response.data['data'] as List,
        );

        if (fetch > _fetchApplied) {
          _merge(raw, fullListSince: since);
          _fetchApplied = fetch;
        }
        loaded = true;
      }
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SPACES MODULE][SPACES] API error: ${e.response?.statusCode} - ${e.message}',
        );
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SPACES MODULE][SPACES] Unexpected error: $e',
        );
      }
    } finally {
      if (--_fetchesRunning == 0) _liveChanges.clear();
    }

    // Still loading while another fetch runs
    _isLoading = _fetchesRunning > 0;
    notifyListeners();

    return loaded;
  }

  /// Fetch a single space by ID
  Future<void> fetchOne(String id) async {
    try {
      final response = await _apiClient.getSpacesModuleSpace(id: id);

      if (response.response.statusCode == 200) {
        final raw = response.response.data['data'] as Map<String, dynamic>;
        insert([raw]);
      }
    } on DioException catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SPACES MODULE][SPACES] API error fetching space $id: ${e.response?.statusCode} - ${e.message}',
        );
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[SPACES MODULE][SPACES] Unexpected error fetching space $id: $e',
        );
      }
    }
  }

  /// Clear all cached spaces
  void clearAll() {
    if (_spaces.isNotEmpty) {
      _spaces.clear();
      notifyListeners();
    }
  }
}
