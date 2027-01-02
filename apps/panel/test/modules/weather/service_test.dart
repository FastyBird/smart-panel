import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/weather_module/weather_module_client.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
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
  _Config([this._data]);

  WeatherConfigModel? _data;

  @override
  WeatherConfigModel? get data => _data;

  set data(WeatherConfigModel? value) {
    _data = value;
    notifyListeners();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  const settle = Duration(milliseconds: 60);

  test('snapshot locations never replace the settings catalogue or the display preference', () {
    final repo = LocationsRepository(apiClient: WeatherModuleClient(Dio()))
      ..setPrimaryLocationIdProvider(() => 'home');
    void snapshot() {
      final batch = SnapshotBatch();
      repo.stageSnapshot(batch, [WeatherLocationModel(id: 'city', name: 'City', type: 'weather')], 'city');
      batch.commit();
    }
    snapshot();
    expect(repo.isLoaded, isFalse);
    expect(repo.primaryLocationId, 'home');
    repo.insertLocations([
      for (final id in ['city','home'])
        {'id': id, 'name': id, 'type': 'weather', 'created_at': '2026-01-01T12:00:00Z'},
    ]);
    snapshot();
    expect(repo.isLoaded, isTrue);
    expect(repo.locations.map((l) => l.id), ['city','home']);
    repo.dispose();
  });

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

  Map<String, dynamic> location(String id, String name) => {
    'id': id,
    'name': name,
    'type': 'test',
    'created_at': '2026-12-21T12:00:00Z',
  };

  testWidgets('says when the first list failed, until a list arrives', (
    tester,
  ) async {
    // The gateway refuses every request.
    final dio = Dio()
      ..interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) =>
              handler.reject(DioException(requestOptions: options)),
        ),
      );
    final client = WeatherModuleClient(dio);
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

    // Dio answers on the real clock, and the service's debounce starts there.
    Future<bool?> reload() => tester.runAsync(() async {
      final loaded = await service.reloadLocations();
      await Future<void>.delayed(settle);

      return loaded;
    });

    expect(service.hasLocationsLoadFailed, isFalse);

    expect(await reload(), isFalse);
    expect(service.hasLocationsLoadFailed, isTrue);
    expect(service.hasLoadedLocations, isFalse);
    expect(changes, 1);

    locations.insertLocations([location('home', 'Home')]);
    await tester.pump(settle);
    expect(service.hasLocationsLoadFailed, isFalse);
    expect(service.hasLoadedLocations, isTrue);
    expect(changes, 2);

    // A later failure keeps the list it has.
    expect(await reload(), isFalse);
    expect(service.hasLocationsLoadFailed, isFalse);
    expect(service.locations.map((l) => l.name), ['Home']);
  });

  testWidgets('names the primary location of the weather settings', (
    tester,
  ) async {
    final client = WeatherModuleClient(Dio());
    final locations = LocationsRepository(apiClient: client)
      // The display's own choice, which the repository resolves first.
      ..setPrimaryLocationIdProvider(() => 'cottage');
    final config = _Config(WeatherConfigModel(primaryLocationId: 'home'));
    final service = WeatherService(
      currentDayRepository: CurrentWeatherRepository(apiClient: client),
      forecastRepository: ForecastWeatherRepository(apiClient: client),
      hourlyForecastRepository: HourlyForecastWeatherRepository(
        apiClient: client,
      ),
      locationsRepository: locations,
      configurationRepository: config,
    );
    addTearDown(service.dispose);
    await service.initialize();
    locations.insertLocations([
      location('home', 'Home'),
      location('cottage', 'Cottage'),
    ]);
    await tester.pump(settle);
    var changes = 0;
    service.addListener(() => changes++);

    expect(service.primaryLocation?.name, 'Home');

    // Only the primary location changes: no weather, no new list.
    config.data = WeatherConfigModel(primaryLocationId: 'cottage');
    await tester.pump(settle);
    expect(service.primaryLocation?.name, 'Cottage');
    expect(changes, 1);
  });

  testWidgets('names the location its shown report came from', (tester) async {
    final client = WeatherModuleClient(Dio());
    final current = CurrentWeatherRepository(apiClient: client);
    final locations = LocationsRepository(apiClient: client);
    var shown = 'a';
    current.setPrimaryLocationIdProvider(() => shown);
    locations.setPrimaryLocationIdProvider(() => shown);
    final service = WeatherService(
      currentDayRepository: current,
      forecastRepository: ForecastWeatherRepository(apiClient: client),
      hourlyForecastRepository: HourlyForecastWeatherRepository(
        apiClient: client,
      ),
      locationsRepository: locations,
      configurationRepository: _Config(WeatherConfigModel()),
    );
    addTearDown(service.dispose);
    await service.initialize();

    locations.insertLocations([
      for (final (id, name) in [('a', 'Prague'), ('b', 'Brno')])
        {
          'id': id,
          'name': name,
          'type': 'test',
          'created_at': '2026-12-21T12:00:00Z',
        },
    ]);
    await current.insertWeather(_report, locationId: 'a');
    await tester.pump(settle);
    expect(service.weatherShownFor(null).location?.name, 'Prague');

    // The display moves to Brno, which has no report yet: Prague's stays.
    shown = 'b';
    current.reresolvePrimary();
    await tester.pump(settle);
    expect(service.getCurrentDayByLocation(null), isNotNull);
    expect(service.weatherShownFor(null).location?.name, 'Prague');
    expect(service.weatherShownFor(null).currentDay, isNotNull);
    expect(service.weatherShownFor('b').location?.name, 'Prague');

    // A newer report for Prague updates the kept one, which still came from
    // Prague.
    await current.insertWeather({
      ..._report,
      'temperature': 7.1,
    }, locationId: 'a');
    await tester.pump(settle);
    expect(current.data?.temperature, 7.1);
    expect(current.dataLocationId, 'a');
    expect(service.weatherShownFor(null).location?.name, 'Prague');
    expect(service.weatherShownFor(null).currentDay?.temperature, 7.1);
  });

  testWidgets('shows the weather of one location only', (tester) async {
    final client = WeatherModuleClient(Dio());
    final current = CurrentWeatherRepository(apiClient: client);
    final forecast = ForecastWeatherRepository(apiClient: client);
    final hourly = HourlyForecastWeatherRepository(apiClient: client);
    final locations = LocationsRepository(apiClient: client);
    current.setPrimaryLocationIdProvider(() => 'a');
    forecast.setPrimaryLocationIdProvider(() => 'a');
    hourly.setPrimaryLocationIdProvider(() => 'a');
    locations.setPrimaryLocationIdProvider(() => 'a');
    final service = WeatherService(
      currentDayRepository: current,
      forecastRepository: forecast,
      hourlyForecastRepository: hourly,
      locationsRepository: locations,
      configurationRepository: _Config(WeatherConfigModel()),
    );
    addTearDown(service.dispose);
    await service.initialize();

    locations.insertLocations([
      for (final (id, name) in [('a', 'Prague'), ('b', 'Brno'), ('c', 'Zlín')])
        {
          'id': id,
          'name': name,
          'type': 'test',
          'created_at': '2026-12-21T12:00:00Z',
        },
    ]);
    // The display's Prague has a report and a forecast; Brno only a forecast.
    await current.insertWeather(_report, locationId: 'a');
    await forecast.insertForecast([_forecastDay(-2, 3)], locationId: 'a');
    await forecast.insertForecast([_forecastDay(10, 18)], locationId: 'b');
    await tester.pump(settle);

    // The old lookups mix them: Prague's report with Brno's forecast.
    expect(service.getCurrentDayByLocation('b'), isNotNull);
    expect(service.getForecastByLocation('b').single.temperatureMax, 18);

    final brno = service.weatherShownFor('b');
    expect(brno.location?.name, 'Brno');
    expect(brno.currentDay, isNull);
    expect(brno.forecast.single.temperatureMax, 18);
    expect(brno.hourly, isEmpty);

    // Zlín has nothing, and an empty forecast is nothing too: all of it is
    // the display's Prague.
    await forecast.insertForecast([], locationId: 'c');
    await hourly.insertHourlyForecast([], locationId: 'c');
    await tester.pump(settle);
    final zlin = service.weatherShownFor('c');
    expect(zlin.location?.name, 'Prague');
    expect(zlin.currentDay?.temperature, 6.4);
    expect(zlin.forecast.single.temperatureMax, 3);
  });

  testWidgets('a kept report has no name once its location is gone', (
    tester,
  ) async {
    final client = WeatherModuleClient(Dio());
    final current = CurrentWeatherRepository(apiClient: client);
    final locations = LocationsRepository(apiClient: client);
    var shown = 'a';
    current.setPrimaryLocationIdProvider(() => shown);
    locations.setPrimaryLocationIdProvider(() => shown);
    final service = WeatherService(
      currentDayRepository: current,
      forecastRepository: ForecastWeatherRepository(apiClient: client),
      hourlyForecastRepository: HourlyForecastWeatherRepository(
        apiClient: client,
      ),
      locationsRepository: locations,
      configurationRepository: _Config(WeatherConfigModel()),
    );
    addTearDown(service.dispose);
    await service.initialize();

    locations.insertLocations([
      for (final (id, name) in [('a', 'Prague'), ('b', 'Brno')])
        {
          'id': id,
          'name': name,
          'type': 'test',
          'created_at': '2026-12-21T12:00:00Z',
        },
    ]);
    await current.insertWeather(_report, locationId: 'a');
    shown = 'b';
    current.reresolvePrimary();
    await tester.pump(settle);

    // Prague is deleted; its report stays but is not Brno's.
    locations.removeLocation('a');
    current.removeLocation('a');
    await tester.pump(settle);
    final display = service.weatherShownFor(null);
    expect(display.currentDay?.temperature, 6.4);
    expect(display.location, isNull);
  });

  group('the weather of one location', () {
    late CurrentWeatherRepository current;
    late ForecastWeatherRepository forecast;
    late HourlyForecastWeatherRepository hourly;
    late LocationsRepository locations;
    late WeatherService service;
    late String shown;

    Future<void> start(WidgetTester tester) async {
      final client = WeatherModuleClient(Dio());
      current = CurrentWeatherRepository(apiClient: client);
      forecast = ForecastWeatherRepository(apiClient: client);
      hourly = HourlyForecastWeatherRepository(apiClient: client);
      locations = LocationsRepository(apiClient: client);
      shown = 'a';
      current.setPrimaryLocationIdProvider(() => shown);
      forecast.setPrimaryLocationIdProvider(() => shown);
      hourly.setPrimaryLocationIdProvider(() => shown);
      locations.setPrimaryLocationIdProvider(() => shown);
      service = WeatherService(
        currentDayRepository: current,
        forecastRepository: forecast,
        hourlyForecastRepository: hourly,
        locationsRepository: locations,
        configurationRepository: _Config(WeatherConfigModel()),
      );
      addTearDown(service.dispose);
      await service.initialize();

      locations.insertLocations([
        for (final (id, name) in [('a', 'Prague'), ('b', 'Brno')])
          {
            'id': id,
            'name': name,
            'type': 'test',
            'created_at': '2026-12-21T12:00:00Z',
          },
      ]);
      await tester.pump(settle);
    }

    testWidgets('kept weather of two deleted locations is not mixed', (
      tester,
    ) async {
      await start(tester);
      await current.insertWeather(_report, locationId: 'a');
      // The display moves to Brno, which has only a forecast.
      shown = 'b';
      current.reresolvePrimary();
      forecast.reresolvePrimary();
      await forecast.insertForecast([_forecastDay(10, 18)], locationId: 'b');
      // Both are deleted; Prague's report and Brno's forecast stay kept.
      for (final id in ['a', 'b']) {
        locations.removeLocation(id);
        current.removeLocation(id);
        forecast.removeLocation(id);
      }
      await tester.pump(settle);
      expect(current.data?.temperature, 6.4);
      expect(forecast.data, hasLength(1));

      final display = service.weatherShownFor(null);
      expect(display.forecast.single.temperatureMax, 18);
      expect(display.currentDay, isNull);
      expect(display.location, isNull);
    });

    testWidgets("a report sent without a location is the display's", (
      tester,
    ) async {
      await start(tester);
      await current.insertWeather(_report);
      await forecast.insertForecast([_forecastDay(-2, 3)], locationId: 'a');
      await tester.pump(settle);

      final display = service.weatherShownFor(null);
      expect(display.location?.name, 'Prague');
      expect(display.currentDay?.temperature, 6.4);
      expect(display.forecast.single.temperatureMax, 3);
    });

    testWidgets('a report sent without a location stays where it arrived', (
      tester,
    ) async {
      await start(tester);
      await current.insertWeather(_report);
      // The display moves to Brno, which has only a forecast.
      shown = 'b';
      current.reresolvePrimary();
      await forecast.insertForecast([_forecastDay(10, 18)], locationId: 'b');
      await tester.pump(settle);
      expect(current.data?.temperature, 6.4);

      final display = service.weatherShownFor(null);
      expect(display.location?.name, 'Brno');
      expect(display.forecast.single.temperatureMax, 18);
      expect(display.currentDay, isNull);
      expect(service.weatherShownFor('a').currentDay?.temperature, 6.4);
    });

    testWidgets('an empty forecast withdraws the kept one', (tester) async {
      await start(tester);
      await forecast.insertForecast([_forecastDay(-2, 3)], locationId: 'a');
      await hourly.insertHourlyForecast([_forecastHour()], locationId: 'a');
      // The display moves to Brno, which has nothing: Prague's stay kept.
      shown = 'b';
      forecast.reresolvePrimary();
      hourly.reresolvePrimary();
      await tester.pump(settle);
      expect(service.weatherShownFor('a').forecast, hasLength(1));
      expect(service.weatherShownFor('a').hourly, hasLength(1));

      // Prague then has no forecast any more: the kept copies follow.
      await forecast.insertForecast([], locationId: 'a');
      await hourly.insertHourlyForecast([], locationId: 'a');
      await tester.pump(settle);
      expect(forecast.data, isEmpty);
      expect(hourly.data, isEmpty);

      final prague = service.weatherShownFor('a');
      expect(prague.forecast, isEmpty);
      expect(prague.hourly, isEmpty);

      // Nor does it come back once Prague is deleted.
      locations.removeLocation('a');
      forecast.removeLocation('a');
      hourly.removeLocation('a');
      await tester.pump(settle);
      expect(service.weatherShownFor(null).forecast, isEmpty);
      expect(service.weatherShownFor(null).hourly, isEmpty);
    });

    testWidgets('weather without a location updates the display location', (
      tester,
    ) async {
      await start(tester);
      await current.insertWeather(_report, locationId: 'a');
      await forecast.insertForecast([_forecastDay(-2, 3)], locationId: 'a');
      await hourly.insertHourlyForecast([_forecastHour()], locationId: 'a');
      await tester.pump(settle);

      // Newer weather for the display arrives without a location.
      await current.insertWeather({..._report, 'temperature': 10.0});
      await forecast.insertForecast([]);
      await hourly.insertHourlyForecast([]);
      await tester.pump(settle);

      expect(current.getByLocation('a')?.temperature, 10);
      final display = service.weatherShownFor(null);
      expect(display.location?.name, 'Prague');
      expect(display.currentDay?.temperature, 10);
      expect(display.forecast, isEmpty);
      expect(display.hourly, isEmpty);
    });

    testWidgets('moving to a location with the same report renames it', (
      tester,
    ) async {
      await start(tester);
      await current.insertWeather(_report, locationId: 'a');
      await current.insertWeather(_report, locationId: 'b');
      await tester.pump(settle);
      var changes = 0;
      service.addListener(() => changes++);

      shown = 'b';
      current.reresolvePrimary();
      await tester.pump(settle);
      expect(current.dataLocationId, 'b');
      expect(changes, 1);
      expect(service.weatherShownFor(null).location?.name, 'Brno');
    });

    testWidgets("tells its listeners about another location's weather", (
      tester,
    ) async {
      await start(tester);
      var changes = 0;
      service.addListener(() => changes++);

      // Brno is not the display's: its report changes no display weather.
      await current.insertWeather(_report, locationId: 'b');
      await tester.pump(settle);
      expect(current.data, isNull);
      expect(changes, 1);
      expect(service.weatherShownFor('b').currentDay?.temperature, 6.4);
    });
  });

  testWidgets('a first list it cannot read counts as failed', (tester) async {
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

    locations.insertLocations([
      {'id': 'home'},
    ]);
    await tester.pump(settle);
    expect(service.hasLoadedLocations, isFalse);
    expect(service.hasLocationsLoadFailed, isTrue);
    expect(changes, 1);

    locations.insertLocations([location('home', 'Home')]);
    await tester.pump(settle);
    expect(changes, 2);
    expect(service.hasLocationsLoadFailed, isFalse);
    expect(service.locations.map((l) => l.name), ['Home']);
  });
}

/// A report as the gateway sends it, 6.4 °C.
const _report = <String, dynamic>{
  'temperature': 6.4,
  'feels_like': 4.0,
  'pressure': 1013,
  'humidity': 71,
  'weather': {
    'code': 801,
    'main': 'Clouds',
    'description': 'few clouds',
    'icon': '02d',
  },
  'wind': {'speed': 3.4, 'deg': 120, 'gust': null},
  'clouds': 20,
  'sunrise': '2026-12-23T06:21:00Z',
  'sunset': '2026-12-23T15:08:00Z',
  'day_time': '2026-12-23T12:00:00Z',
};

/// A forecast day from [min] to [max] °C.
Map<String, dynamic> _forecastDay(double min, double max) => {
  'temperature': {'min': min, 'max': max, 'day': max},
  'feels_like': {'day': max},
  'pressure': 1013,
  'humidity': 71,
  'weather': {
    'code': 801,
    'main': 'Clouds',
    'description': 'few clouds',
    'icon': '02d',
  },
  'wind': {'speed': 3.4, 'deg': 120, 'gust': null},
  'clouds': 20,
  'day_time': '2026-12-24T12:00:00Z',
};

/// An hour of the forecast as the gateway sends it.
Map<String, dynamic> _forecastHour() => {
  'temperature': 4.0,
  'feels_like': 2.0,
  'pressure': 1013,
  'humidity': 71,
  'weather': {
    'code': 801,
    'main': 'Clouds',
    'description': 'few clouds',
    'icon': '02d',
  },
  'wind': {'speed': 3.4, 'deg': 120, 'gust': null},
  'clouds': 20,
  'date_time': '2026-12-23T13:00:00Z',
};
