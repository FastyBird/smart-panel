import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/repository.dart';
import 'package:flutter/foundation.dart';

typedef PrimaryLocationIdProvider = String? Function();

class LocationsRepository extends Repository<List<WeatherLocationModel>> {
  String? _selectedLocationId;
  PrimaryLocationIdProvider? _primaryLocationIdProvider;
  bool _isLoaded = false;
  List<WeatherLocationModel>? _selection;
  bool get hasSelection => _selection != null;
  bool _loadFailed = false;

  LocationsRepository({required super.apiClient}) {
    data = [];
  }

  void stageSnapshot(
    SnapshotBatch batch,
    List<WeatherLocationModel> next,
    String? primary,
  ) {
    batch.replace(() {
      // Settings owns the complete list. A snapshot provides only the
      // locations used by this display, even when that set is empty.
      _selection = next;
      if (!next.any((location) => location.id == _selectedLocationId)) {
        _selectedLocationId = primary;
      }
    }, notifyListeners);
  }

  /// Set a function to provide the primary location ID from config
  void setPrimaryLocationIdProvider(PrimaryLocationIdProvider provider) {
    _primaryLocationIdProvider = provider;
  }

  /// Get the primary location ID from config
  String? get primaryLocationId => _primaryLocationIdProvider?.call();

  /// Get all locations
  List<WeatherLocationModel> get locations =>
      _isLoaded ? data ?? [] : _selection ?? [];

  /// Whether the backend has sent its list, which may be empty
  bool get isLoaded => _isLoaded;

  /// Whether the last fetch of the list failed. Cleared by the next list.
  bool get hasLoadFailed => _loadFailed;

  /// Get selected location ID
  String? get selectedLocationId => _selectedLocationId;

  /// Get selected location
  WeatherLocationModel? get selectedLocation {
    if (_selectedLocationId == null) return null;
    try {
      return locations.firstWhere((loc) => loc.id == _selectedLocationId);
    } catch (_) {
      return locations.firstOrNull;
    }
  }

  /// Select a location by ID
  void selectLocation(String? locationId) {
    if (_selectedLocationId != locationId) {
      _selectedLocationId = locationId;
      notifyListeners();
    }
  }

  /// Fetch all locations from the backend
  Future<void> fetchLocations() async {
    try {
      await _fetchLocations();
    } catch (_) {
      if (!_loadFailed) {
        _loadFailed = true;
        notifyListeners();
      }

      rethrow;
    }
  }

  Future<void> _fetchLocations() async {
    return handleApiCall(() async {
      final response = await apiClient.getWeatherModuleLocations();

      final locations = response.data.data;
      final jsonList = locations.map((loc) => loc.toJson()).toList();

      insertLocations(jsonList);

      if (kDebugMode) {
        debugPrint(
          '[WEATHER MODULE][LOCATIONS] Fetched ${locations.length} locations from API',
        );
      }
    }, 'fetch locations');
  }

  /// Insert locations from raw JSON list
  void insertLocations(List<Map<String, dynamic>> jsonList) {
    try {
      final newData = jsonList
          .map((json) => WeatherLocationModel.fromJson(json))
          .toList();
      final isFirst = !_isLoaded;
      final hadFailed = _loadFailed;
      _isLoaded = true;
      _loadFailed = false;

      if (isFirst || hadFailed || !listEquals(data, newData)) {
        if (kDebugMode) {
          debugPrint(
            '[WEATHER MODULE][LOCATIONS] Locations updated: ${newData.length} locations',
          );
        }

        data = newData;

        // Auto-select location if none selected
        if (_selectedLocationId == null && newData.isNotEmpty) {
          // Prefer primary location from config, fall back to first location
          final primaryId = primaryLocationId;
          if (primaryId != null && newData.any((loc) => loc.id == primaryId)) {
            _selectedLocationId = primaryId;
            if (kDebugMode) {
              debugPrint(
                '[WEATHER MODULE][LOCATIONS] Auto-selected primary location: $primaryId',
              );
            }
          } else {
            _selectedLocationId = newData.first.id;
            if (kDebugMode) {
              debugPrint(
                '[WEATHER MODULE][LOCATIONS] Auto-selected first location: ${newData.first.id}',
              );
            }
          }
        }

        notifyListeners();
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[WEATHER MODULE][LOCATIONS] Failed to parse locations: ${e.toString()}',
        );
      }

      // A first list that cannot be read failed as much as one not sent.
      if (!_isLoaded && !_loadFailed) {
        _loadFailed = true;
        notifyListeners();
      }
    }
  }

  /// Insert or update a single location
  void insertLocation(Map<String, dynamic> json) {
    try {
      final location = WeatherLocationModel.fromJson(json);
      final currentList = List<WeatherLocationModel>.from(data ?? []);

      final existingIndex = currentList.indexWhere((l) => l.id == location.id);

      if (existingIndex >= 0) {
        currentList[existingIndex] = location;
      } else {
        currentList.add(location);
      }

      if (!listEquals(data, currentList)) {
        data = currentList;

        if (kDebugMode) {
          debugPrint(
            '[WEATHER MODULE][LOCATIONS] Location ${existingIndex >= 0 ? "updated" : "added"}: ${location.id}',
          );
        }

        notifyListeners();
      }
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
          '[WEATHER MODULE][LOCATIONS] Failed to insert location: ${e.toString()}',
        );
      }
    }
  }

  /// Remove a location by ID
  void removeLocation(String locationId) {
    final currentList = List<WeatherLocationModel>.from(data ?? []);
    final initialLength = currentList.length;

    currentList.removeWhere((l) => l.id == locationId);

    if (currentList.length != initialLength) {
      data = currentList;

      // If removed location was selected, select another
      if (_selectedLocationId == locationId) {
        _selectedLocationId = currentList.isNotEmpty
            ? currentList.first.id
            : null;
      }

      if (kDebugMode) {
        debugPrint('[WEATHER MODULE][LOCATIONS] Location removed: $locationId');
      }

      notifyListeners();
    }
  }

  /// Refresh locations from backend
  Future<bool> refresh() async {
    try {
      await fetchLocations();
      return true;
    } catch (e) {
      return false;
    }
  }
}
