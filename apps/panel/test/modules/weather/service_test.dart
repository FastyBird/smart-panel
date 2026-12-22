import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/weather_module/weather_module_client.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/weather/models/weather.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/current.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/forecast.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/hourly_forecast.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/locations.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';

class _Config extends ChangeNotifier
    implements ModuleConfigRepository<WeatherConfigModel> {
  @override
  WeatherConfigModel? get data => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  const settle = Duration(milliseconds: 60);

  testWidgets('is configured while there is a location, or none is known yet', (
    tester,
  ) async {
    final client = WeatherModuleClient(Dio());
    final locations = LocationsRepository(apiClient: client);
    final service = WeatherService(
      currentDayRepository: CurrentWeatherRepository(apiClient: client),
      forecastRepository: ForecastWeatherRepository(apiClient: client),
      hourlyForecastRepository: HourlyForecastWeatherRepository(
        apiClient: client,
      ),
      locationsRepository: locations,
      configurationRepository: _Config(),
    );
    addTearDown(service.dispose);
    await service.initialize();
    var changes = 0;
    service.addListener(() => changes++);

    // The list could not be read: nothing to blame the settings for.
    expect(locations.isLoaded, isFalse);
    expect(service.isConfigured, isTrue);

    locations.insertLocations([]);
    await tester.pump(settle);
    expect(service.isConfigured, isFalse);
    expect(changes, 1);

    locations.insertLocation({
      'id': 'home',
      'name': 'Home',
      'type': 'test',
      'created_at': '2026-12-21T12:00:00Z',
    });
    await tester.pump(settle);
    expect(locations.locations, hasLength(1));
    expect(service.isConfigured, isTrue);
    expect(changes, 2);

    locations.removeLocation('home');
    await tester.pump(settle);
    expect(service.isConfigured, isFalse);
  });

  testWidgets('tells its listeners when the list of locations changes', (
    tester,
  ) async {
    final client = WeatherModuleClient(Dio());
    final locations = LocationsRepository(apiClient: client);
    final service = WeatherService(
      currentDayRepository: CurrentWeatherRepository(apiClient: client),
      forecastRepository: ForecastWeatherRepository(apiClient: client),
      hourlyForecastRepository: HourlyForecastWeatherRepository(
        apiClient: client,
      ),
      locationsRepository: locations,
      configurationRepository: _Config(),
    );
    addTearDown(service.dispose);
    await service.initialize();
    var changes = 0;
    service.addListener(() => changes++);

    Map<String, dynamic> location(String id, String name) => {
      'id': id,
      'name': name,
      'type': 'test',
      'created_at': '2026-12-21T12:00:00Z',
    };

    expect(service.hasLoadedLocations, isFalse);

    locations.insertLocations([location('home', 'Home')]);
    await tester.pump(settle);
    expect(service.hasLoadedLocations, isTrue);
    expect(changes, 1);

    // Still configured, so only the list itself says Settings › Weather is
    // out of date.
    locations.insertLocations([
      location('home', 'Home'),
      location('cottage', 'Cottage'),
    ]);
    await tester.pump(settle);
    expect(service.isConfigured, isTrue);
    expect(changes, 2);
    expect(service.locations.map((l) => l.name), ['Home', 'Cottage']);
  });
}
