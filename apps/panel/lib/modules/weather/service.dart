import 'dart:async';

import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/weather/models/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/models/forecast_day.dart';
import 'package:fastybird_smart_panel/modules/weather/models/forecast_hour.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/models/weather.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/current.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/forecast.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/hourly_forecast.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/locations.dart';
import 'package:fastybird_smart_panel/modules/weather/views/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/views/forecast_day.dart';
import 'package:fastybird_smart_panel/modules/weather/views/forecast_hour.dart';
import 'package:flutter/foundation.dart';

class WeatherService extends ChangeNotifier with SnapshotViews {
  final CurrentWeatherRepository _currentDayRepository;
  final ForecastWeatherRepository _forecastRepository;
  final HourlyForecastWeatherRepository _hourlyForecastRepository;
  final LocationsRepository _locationsRepository;
  final ModuleConfigRepository<WeatherConfigModel> _configurationRepository;

  CurrentDayView? _currentDay;

  List<ForecastDayView> _forecast = [];
  List<ForecastHourView> _hourlyForecast = [];

  bool _isConfigured = true;

  /// The locations as last told to listeners, and whether they had loaded.
  List<WeatherLocationModel> _locations = const [];
  bool _locationsLoaded = false;
  bool _locationsFailed = false;
  String? _primaryLocationId;

  Timer? _updateDebounce;

  /// Whether a weather repository changed since the last update.
  bool _weatherChanged = false;

  WeatherService({
    required CurrentWeatherRepository currentDayRepository,
    required ForecastWeatherRepository forecastRepository,
    required HourlyForecastWeatherRepository hourlyForecastRepository,
    required LocationsRepository locationsRepository,
    required ModuleConfigRepository<WeatherConfigModel> configurationRepository,
  })  : _currentDayRepository = currentDayRepository,
        _forecastRepository = forecastRepository,
        _hourlyForecastRepository = hourlyForecastRepository,
        _locationsRepository = locationsRepository,
        _configurationRepository = configurationRepository;

  Future<void> initialize() async {
    _currentDayRepository.addListener(_scheduleWeatherUpdate);
    _forecastRepository.addListener(_scheduleWeatherUpdate);
    _hourlyForecastRepository.addListener(_scheduleWeatherUpdate);
    _locationsRepository.addListener(_scheduleUpdate);
    _configurationRepository.addListener(_scheduleUpdate);

    _updateData();
  }

  /// Get current weather for the primary/selected location (backward compatible)
  CurrentDayView? get currentDay => _currentDay;

  /// Get forecast for the primary/selected location (backward compatible)
  List<ForecastDayView> get forecast => _forecast;

  /// Get hourly forecast for the primary/selected location
  List<ForecastHourView> get hourlyForecast => _hourlyForecast;

  /// Whether there is a location to have weather for. True until the backend
  /// has sent its list of locations.
  bool get isConfigured => _isConfigured;

  /// Get current weather for a specific location
  /// Falls back to primary location weather if locationId is null or not found
  CurrentDayView? getCurrentDayByLocation(String? locationId) {
    final configuration = _configurationRepository.data;
    if (configuration == null) return null;

    // If no locationId specified, return primary/global weather
    if (locationId == null) {
      return _currentDay;
    }

    // Try to get location-specific weather
    final locationWeather = _currentDayRepository.getByLocation(locationId);
    if (locationWeather != null) {
      return CurrentDayView(
        weatherModel: locationWeather,
        configModel: configuration,
      );
    }

    // Fall back to primary weather if location-specific not available
    return _currentDay;
  }

  /// Get forecast for a specific location
  /// Falls back to primary location forecast if locationId is null or not found
  List<ForecastDayView> getForecastByLocation(String? locationId) {
    final configuration = _configurationRepository.data;
    if (configuration == null) return [];

    // If no locationId specified, return primary/global forecast
    if (locationId == null) {
      return _forecast;
    }

    // Try to get location-specific forecast
    final locationForecast = _forecastRepository.getByLocation(locationId);
    if (locationForecast != null) {
      return locationForecast.map((day) => ForecastDayView(
        weatherModel: day,
        configModel: configuration,
      )).toList();
    }

    // Fall back to primary forecast if location-specific not available
    return _forecast;
  }

  /// Get hourly forecast for a specific location
  /// Falls back to primary location hourly forecast if locationId is null or not found
  List<ForecastHourView> getHourlyForecastByLocation(String? locationId) {
    final configuration = _configurationRepository.data;
    if (configuration == null) return [];

    if (locationId == null) {
      return _hourlyForecast;
    }

    final locationHourly = _hourlyForecastRepository.getByLocation(locationId);
    if (locationHourly != null) {
      return locationHourly.map((hour) => ForecastHourView(
        weatherModel: hour,
        configModel: configuration,
      )).toList();
    }

    return _hourlyForecast;
  }

  /// Get all weather locations
  List<WeatherLocationModel> get locations => _locationsRepository.locations;

  /// Whether the locations have been loaded once, empty or not.
  bool get hasLoadedLocations => _locationsRepository.isLoaded;

  /// Weather views can finish loading without the settings catalogue.
  bool get hasWeatherSelection => _locationsRepository.hasSelection;

  /// Whether the list of locations has never loaded because its fetch failed.
  bool get hasLocationsLoadFailed =>
      !_locationsRepository.isLoaded && _locationsRepository.hasLoadFailed;

  /// Fetches the list of locations again. False when the gateway did not answer.
  Future<bool> reloadLocations() => _locationsRepository.refresh();

  /// The primary location from the weather configuration, which a display
  /// without its own choice follows. Not the display's own choice: the
  /// locations repository resolves that one first.
  WeatherLocationModel? get primaryLocation {
    final id = _configurationRepository.data?.primaryLocationId;

    return id == null ? null : getLocation(id);
  }

  /// The weather the detail page shows for [locationId], all of it from one
  /// location, so the header names the place the report and the forecasts
  /// are for: that location while it has any weather of its own, else the
  /// display's (its own choice, then the primary), else the one the
  /// display's kept weather came from (still the previous choice while the
  /// new one has none). A location's weather is what was last sent for it,
  /// or the kept display weather when that came from it; weather sent
  /// without a location belongs to the display's location at the time it
  /// arrived. An empty forecast is no weather, and withdraws a kept one.
  WeatherShown weatherShownFor(String? locationId) {
    final configuration = _configurationRepository.data;

    if (configuration == null) return const WeatherShown();

    List<T>? nonEmpty<T>(List<T>? list) =>
        list == null || list.isEmpty ? null : list;

    // A location's own weather, as last sent for it even when empty (an
    // empty forecast withdraws the old one); else the kept display weather
    // when it came from there.
    T? partFor<T>(String id, T? own, T? kept, String? keptFrom) =>
        own ?? (keptFrom == id ? kept : null);

    CurrentDayModel? currentFor(String id) => partFor(
          id,
          _currentDayRepository.getByLocation(id),
          _currentDayRepository.data,
          _currentDayRepository.dataLocationId,
        );

    List<ForecastDayModel>? forecastFor(String id) => nonEmpty(partFor(
          id,
          _forecastRepository.getByLocation(id),
          _forecastRepository.data,
          _forecastRepository.dataLocationId,
        ));

    List<ForecastHourModel>? hourlyFor(String id) => nonEmpty(partFor(
          id,
          _hourlyForecastRepository.getByLocation(id),
          _hourlyForecastRepository.data,
          _hourlyForecastRepository.dataLocationId,
        ));

    WeatherShown shown(
      WeatherLocationModel? location,
      CurrentDayModel? current,
      List<ForecastDayModel>? forecast,
      List<ForecastHourModel>? hourly,
    ) =>
        WeatherShown(
          location: location,
          currentDay: current == null
              ? null
              : CurrentDayView(weatherModel: current, configModel: configuration),
          forecast: [
            for (final day in forecast ?? const <ForecastDayModel>[])
              ForecastDayView(weatherModel: day, configModel: configuration),
          ],
          hourly: [
            for (final hour in hourly ?? const <ForecastHourModel>[])
              ForecastHourView(weatherModel: hour, configModel: configuration),
          ],
        );

    for (final id in [
      locationId,
      _locationsRepository.primaryLocationId,
      _currentDayRepository.dataLocationId,
      _forecastRepository.dataLocationId,
      _hourlyForecastRepository.dataLocationId,
    ]) {
      if (id == null) continue;

      final current = currentFor(id);
      final forecast = forecastFor(id);
      final hourly = hourlyFor(id);

      if (current != null || forecast != null || hourly != null) {
        return shown(getLocation(id), current, forecast, hourly);
      }
    }

    // No location at all: only weather sent while the display had none.
    return shown(
      null,
      _currentDayRepository.dataLocationId == null
          ? _currentDayRepository.data
          : null,
      _forecastRepository.dataLocationId == null
          ? nonEmpty(_forecastRepository.data)
          : null,
      _hourlyForecastRepository.dataLocationId == null
          ? nonEmpty(_hourlyForecastRepository.data)
          : null,
    );
  }

  /// Get location by ID
  WeatherLocationModel? getLocation(String locationId) {
    return _locationsRepository.locations.where((l) => l.id == locationId).firstOrNull;
  }

  /// Get the currently selected location
  WeatherLocationModel? get selectedLocation => _locationsRepository.selectedLocation;

  /// Get the selected location ID
  String? get selectedLocationId => _locationsRepository.selectedLocationId;

  /// Select a location by ID
  void selectLocation(String? locationId) {
    _locationsRepository.selectLocation(locationId);
  }

  /// Check if there are multiple locations
  bool get hasMultipleLocations => _locationsRepository.locations.length > 1;

  /// Weather of any location changed, not only the display's: pages that
  /// show another location ([weatherShownFor]) rebuild too.
  void _scheduleWeatherUpdate() {
    _weatherChanged = true;

    _scheduleUpdate();
  }

  void _scheduleUpdate() {
    if (installingSnapshot) return;
    _updateDebounce?.cancel();
    _updateDebounce = Timer(const Duration(milliseconds: 50), _updateData);
  }

  void stageSnapshotViews(SnapshotBatch batch) {
    stageViews(batch, () {
      _updateDebounce?.cancel();
      _updateData();
    });
  }

  void _updateData() {
    final currentDay = _currentDayRepository.data;
    final forecast = _forecastRepository.getItem();
    final configuration = _configurationRepository.data;

    // Not late: it must read the flag before it is cleared.
    bool triggerNotifyListeners = _weatherChanged;

    _weatherChanged = false;

    CurrentDayView? newCurrentDay;

    if (currentDay != null && configuration != null) {
      newCurrentDay =
          CurrentDayView(weatherModel: currentDay, configModel: configuration);
    }

    if (_currentDay != newCurrentDay) {
      _currentDay = newCurrentDay;

      triggerNotifyListeners = true;
    }

    List<ForecastDayView> newForecast = [];

    if (configuration != null && forecast != null) {
      for (var day in forecast) {
        newForecast.add(
          ForecastDayView(
            weatherModel: day,
            configModel: configuration,
          ),
        );
      }
    }

    if (!listEquals(_forecast, newForecast)) {
      _forecast = newForecast;

      triggerNotifyListeners = true;
    }

    List<ForecastHourView> newHourlyForecast = [];

    if (configuration != null) {
      final hourlyData = _hourlyForecastRepository.getItem();
      if (hourlyData != null) {
        for (var hour in hourlyData) {
          newHourlyForecast.add(
            ForecastHourView(
              weatherModel: hour,
              configModel: configuration,
            ),
          );
        }
      }
    }

    if (!listEquals(_hourlyForecast, newHourlyForecast)) {
      _hourlyForecast = newHourlyForecast;

      triggerNotifyListeners = true;
    }

    final isConfigured =
        (!_locationsRepository.isLoaded && !_locationsRepository.hasSelection) ||
        _locationsRepository.locations.isNotEmpty;

    if (_isConfigured != isConfigured) {
      _isConfigured = isConfigured;

      triggerNotifyListeners = true;
    }

    // Settings › Weather lists the locations.
    final locations = _locationsRepository.locations;

    if (_locationsLoaded != _locationsRepository.isLoaded ||
        _locationsFailed != hasLocationsLoadFailed ||
        !listEquals(_locations, locations)) {
      _locationsLoaded = _locationsRepository.isLoaded;
      _locationsFailed = hasLocationsLoadFailed;
      _locations = List.unmodifiable(locations);

      triggerNotifyListeners = true;
    }

    // Its "System default" row names the primary location.
    final primaryLocationId = configuration?.primaryLocationId;

    if (_primaryLocationId != primaryLocationId) {
      _primaryLocationId = primaryLocationId;

      triggerNotifyListeners = true;
    }

    if (triggerNotifyListeners && !installingSnapshot) {
      notifyListeners();
    }
  }

  @override
  void dispose() {
    _updateDebounce?.cancel();

    _currentDayRepository.removeListener(_scheduleWeatherUpdate);
    _forecastRepository.removeListener(_scheduleWeatherUpdate);
    _hourlyForecastRepository.removeListener(_scheduleWeatherUpdate);
    _locationsRepository.removeListener(_scheduleUpdate);
    _configurationRepository.removeListener(_scheduleUpdate);

    super.dispose();
  }
}

/// The weather of one location, as [WeatherService.weatherShownFor] picks it.
class WeatherShown {
  const WeatherShown({
    this.location,
    this.currentDay,
    this.forecast = const [],
    this.hourly = const [],
  });

  /// The location it is for; null when it is not known.
  final WeatherLocationModel? location;

  final CurrentDayView? currentDay;
  final List<ForecastDayView> forecast;
  final List<ForecastHourView> hourly;
}
