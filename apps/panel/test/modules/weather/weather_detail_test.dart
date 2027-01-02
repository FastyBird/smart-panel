import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_backdrop.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_look.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/weather/models/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/models/forecast_day.dart';
import 'package:fastybird_smart_panel/modules/weather/models/forecast_hour.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/models/weather.dart';
import 'package:fastybird_smart_panel/modules/weather/presentation/weather_detail.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:fastybird_smart_panel/modules/weather/views/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/views/forecast_day.dart';
import 'package:fastybird_smart_panel/modules/weather/views/forecast_hour.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

/// A weather service with no weather yet, in the state a test gives it.
class _Weather extends ChangeNotifier implements WeatherService {
  _Weather({
    this.hasLoadedLocations = true,
    this.hasLocationsLoadFailed = false,
    this.isConfigured = true,
    this.current,
    this.days = const [],
    this.hours = const [],
  });

  final CurrentDayView? current;
  final List<ForecastDayView> days;
  final List<ForecastHourView> hours;

  /// The location each call asked for.
  final List<String?> asked = [];

  @override
  WeatherShown weatherShownFor(String? locationId) {
    asked.add(locationId);

    return WeatherShown(
      location: WeatherLocationModel(
        id: 'cottage',
        name: 'Mountain cottage',
        type: 'weather',
        createdAt: DateTime(2026),
      ),
      currentDay: current,
      forecast: days,
      hourly: hours,
    );
  }

  @override
  final bool hasLoadedLocations;

  @override
  bool get hasWeatherSelection => false;

  @override
  final bool hasLocationsLoadFailed;

  @override
  final bool isConfigured;

  int reloads = 0;

  @override
  Future<bool> reloadLocations() async {
    reloads++;

    return true;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A display that shows Fahrenheit and km/h.
class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  TemperatureUnit? get temperatureUnit => TemperatureUnit.fahrenheit;

  @override
  WindSpeedUnit? get windSpeedUnit => WindSpeedUnit.kilometersPerHour;

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      invocation.isGetter ? null : super.noSuchMethod(invocation);
}

class _Config extends Mock implements ConfigModuleService {}

final _config = WeatherConfigModel(primaryLocationId: 'prague');

DateTime _at(int hour, [int minute = 0, int day = 0]) {
  final now = DateTime.now();

  return DateTime(now.year, now.month, now.day + day, hour, minute);
}

Map<String, dynamic> _condition(int code) => {
  'code': code,
  'main': 'Clouds',
  'description': 'few clouds',
  'icon': '02d',
};

const _calm = {'speed': 3.4, 'deg': 120, 'gust': null};

CurrentDayView _current() => CurrentDayView(
  weatherModel: CurrentDayModel.fromJson({
    'temperature': 6.4,
    'temperature_min': 1.2,
    'temperature_max': 8.1,
    'feels_like': 4.0,
    'pressure': 1013,
    'humidity': 71,
    'weather': _condition(801),
    'wind': _calm,
    'clouds': 20,
    'sunrise': _at(7, 21).toUtc().toIso8601String(),
    'sunset': _at(16, 8).toUtc().toIso8601String(),
    'day_time': _at(12).toUtc().toIso8601String(),
  }),
  configModel: _config,
);

ForecastDayView _day(int offset, double? low, double? high) => ForecastDayView(
  weatherModel: ForecastDayModel.fromJson({
    'temperature': {'min': low, 'max': high},
    'feels_like': <String, dynamic>{},
    'pressure': 1013,
    'humidity': 60,
    'weather': _condition(500),
    'wind': _calm,
    'clouds': 20,
    'day_time': _at(12, 0, offset).toIso8601String(),
  }),
  configModel: _config,
);

ForecastHourView _hour(int hour, double temperature, int code) =>
    ForecastHourView(
      weatherModel: ForecastHourModel.fromJson({
        'temperature': temperature,
        'feels_like': temperature,
        'pressure': 1013,
        'humidity': 60,
        'weather': _condition(code),
        'wind': _calm,
        'clouds': 20,
        'date_time': _at(hour).toUtc().toIso8601String(),
      }),
      configModel: _config,
    );

WeatherDetailData _data({bool report = true}) => WeatherDetailData(
  location: 'Prague',
  look: report ? SkyLook.of(SkyDayPart.day, SkyWeather.partlyCloudy) : null,
  now: report
      ? WeatherNow(
          temperature: '6°',
          icon: MdiIcons.weatherPartlyCloudy,
          description: 'Partly cloudy',
          range: 'High 8° · low 1°',
          feelsLike: '4°',
          wind: '12 km/h',
          humidity: '71 %',
        )
      : null,
  hours: [
    for (var hour = 13; hour <= 20; hour++)
      WeatherHour(
        time: '$hour:00',
        icon: MdiIcons.weatherCloudy,
        temperature: '$hour°',
      ),
  ],
  days: [
    for (final (name, low, high, start, end) in [
      ('Today', '1°', '8°', 0.25, 0.83),
      ('Mon', '3°', '4°', 0.42, 0.5),
      ('Tue', '0°', '5°', 0.17, 0.58),
      ('Wed', '−1°', '7°', 0.08, 0.75),
      ('Thu', '2°', '9°', 0.33, 0.92),
    ])
      WeatherDay(
        name: name,
        icon: MdiIcons.weatherSunny,
        low: low,
        high: high,
        start: start,
        end: end,
      ),
  ],
  sunrise: '07:21',
  sunset: '16:08',
);

void main() {
  tearDown(() async => locator.reset());

  /// Shows [home] on a [size] screen; one design px is one logical px.
  Future<void> mount(
    WidgetTester tester,
    Widget home, {
    Size size = const Size(640, 400),
    bool dark = false,
  }) async {
    if (locator.isRegistered<ScreenService>()) {
      await locator.unregister<ScreenService>();
    }
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
    );
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        key: UniqueKey(),
        theme: dark ? AppTheme.darkTheme : AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: home,
      ),
    );
    await tester.pump();
  }

  group('day ranges', () {
    test('share one scale across the days', () {
      final ranges = weatherDayRanges([(1, 8), (3, 6), (-1, 9)]);

      expect(ranges[0]!.$1, closeTo(0.2, 1e-9));
      expect(ranges[0]!.$2, closeTo(0.9, 1e-9));
      expect(ranges[1]!.$1, closeTo(0.4, 1e-9));
      expect(ranges[1]!.$2, closeTo(0.7, 1e-9));
      expect(ranges[2], (0.0, 1.0));
    });

    test('a day without both values has no range', () {
      final ranges = weatherDayRanges([(null, 8), (2, 6), (4, null)]);

      expect(ranges[0], isNull);
      expect(ranges[2], isNull);
      // The lone values still widen the scale.
      expect(ranges[1]!.$1, closeTo(0, 1e-9));
      expect(ranges[1]!.$2, closeTo(4 / 6, 1e-9));
    });

    test('days all at one temperature fill the bar', () {
      expect(weatherDayRanges([(5, 5), (5, 5)]), [(0.0, 1.0), (0.0, 1.0)]);
      expect(weatherDayRanges([(null, null)]), [null]);
    });
  });

  test('night is outside the daylight, by the time of day', () {
    final sunrise = DateTime(2026, 12, 23, 7, 21);
    final sunset = DateTime(2026, 12, 23, 16, 8);

    expect(weatherIsNight(DateTime(2026, 12, 23, 12), sunrise, sunset), false);
    expect(weatherIsNight(DateTime(2026, 12, 23, 17), sunrise, sunset), true);
    expect(weatherIsNight(DateTime(2026, 12, 23, 6), sunrise, sunset), true);
    // Tomorrow's noon is still day.
    expect(weatherIsNight(DateTime(2026, 12, 24, 12), sunrise, sunset), false);

    // Daylight across midnight on the panel's clock: night is between.
    final lateRise = DateTime(2026, 12, 23, 15);
    final earlySet = DateTime(2026, 12, 24, 3);
    expect(
      weatherIsNight(DateTime(2026, 12, 23, 20), lateRise, earlySet),
      false,
    );
    expect(
      weatherIsNight(DateTime(2026, 12, 24, 1), lateRise, earlySet),
      false,
    );
    expect(weatherIsNight(DateTime(2026, 12, 24, 9), lateRise, earlySet), true);
  });

  group('layout', () {
    testWidgets('a wide landscape panel puts the sky beside the forecast', (
      tester,
    ) async {
      await mount(tester, WeatherDetailView(data: _data()));

      final sky = tester.getRect(find.byType(SkyBackdrop));
      expect(sky.width, closeTo(640 * 0.4, 0.5));
      expect(sky.height, 400);

      expect(find.text('Prague'), findsOneWidget);
      expect(find.text('6°'), findsOneWidget);
      expect(find.text('Partly cloudy'), findsOneWidget);
      expect(find.text('High 8° · low 1°'), findsOneWidget);
      expect(find.text('Feels like'), findsOneWidget);
      expect(find.text('12 km/h'), findsOneWidget);
      expect(find.text('71 %'), findsOneWidget);
      expect(find.text('13:00'), findsOneWidget);
      expect(find.text('Today'), findsOneWidget);
      expect(find.text('Sunrise 07:21'), findsOneWidget);
      expect(find.text('Sunset 16:08'), findsOneWidget);
    });

    testWidgets('a day at either end of the scale keeps a visible range', (
      tester,
    ) async {
      await mount(
        tester,
        WeatherDetailView(
          data: WeatherDetailData(
            location: 'Prague',
            days: [
              WeatherDay(
                name: 'Fri',
                icon: MdiIcons.weatherSunny,
                low: '9°',
                high: '9°',
                start: 1,
                end: 1,
              ),
              WeatherDay(
                name: 'Sat',
                icon: MdiIcons.weatherSunny,
                low: '1°',
                high: '1°',
                start: 0,
                end: 0,
              ),
            ],
          ),
        ),
      );

      final ranges = find.byWidgetPredicate(
        (widget) =>
            widget is DecoratedBox &&
            widget.decoration is BoxDecoration &&
            listEquals(
              (widget.decoration as BoxDecoration).gradient?.colors,
              AppHeroTracks.weatherRange,
            ),
      );
      expect(ranges, findsNWidgets(2));
      for (final range in ranges.evaluate()) {
        final box = range.renderObject! as RenderBox;
        final track = range.findAncestorRenderObjectOfType<RenderStack>()!;
        final left = box.localToGlobal(Offset.zero).dx;
        final trackLeft = track.localToGlobal(Offset.zero).dx;

        expect(box.size.width, greaterThan(0));
        expect(left, greaterThanOrEqualTo(trackLeft - 0.01));
        expect(
          left + box.size.width,
          lessThanOrEqualTo(trackLeft + track.size.width + 0.01),
        );
      }
    });

    testWidgets('a glass value shrinks to its tile and keeps its unit', (
      tester,
    ) async {
      await mount(tester, WeatherDetailView(data: _data()));

      final wind = tester.renderObject<RenderParagraph>(find.text('12 km/h'));
      expect(wind.didExceedMaxLines, isFalse);
      final tile = tester.getRect(
        find
            .ancestor(
              of: find.text('12 km/h'),
              matching: find.byType(Container),
            )
            .first,
      );
      expect(
        tester.getRect(find.text('12 km/h')).right,
        lessThanOrEqualTo(tile.right),
      );
    });

    testWidgets('a narrow panel keeps the sun times without the words', (
      tester,
    ) async {
      await mount(
        tester,
        WeatherDetailView(data: _data()),
        size: const Size(208, 400),
      );

      expect(find.text('07:21'), findsOneWidget);
      expect(find.text('16:08'), findsOneWidget);
      expect(find.text('Sunrise 07:21'), findsNothing);
      // Screen readers still hear what the times are.
      expect(find.bySemanticsLabel('Sunrise 07:21'), findsOneWidget);
      expect(find.bySemanticsLabel('Sunset 16:08'), findsOneWidget);

      await mount(tester, WeatherDetailView(data: _data()));
      expect(find.text('Sunrise 07:21'), findsOneWidget);
    });

    testWidgets('glass tiles from a 560 wide landscape panel', (tester) async {
      await mount(
        tester,
        WeatherDetailView(data: _data()),
        size: const Size(560, 340),
      );
      expect(find.text('Feels like'), findsOneWidget);

      await mount(
        tester,
        WeatherDetailView(data: _data()),
        size: const Size(556, 340),
      );
      expect(find.text('Feels like'), findsNothing);
      expect(find.text('6°'), findsOneWidget);
    });

    testWidgets('portrait puts the sky on top, with glass from 170 high', (
      tester,
    ) async {
      await mount(
        tester,
        WeatherDetailView(data: _data()),
        size: const Size(360, 640),
      );

      final sky = tester.getRect(find.byType(SkyBackdrop));
      expect(sky.width, 360);
      expect(sky.height, closeTo(640 * 0.36, 0.5));
      expect(find.text('Feels like'), findsOneWidget);

      // 400 × 0.36 = 144: too low for the tiles.
      await mount(
        tester,
        WeatherDetailView(data: _data()),
        size: const Size(208, 400),
      );
      expect(find.text('Feels like'), findsNothing);
      expect(find.text('6°'), findsOneWidget);
    });

    testWidgets('a square keeps the sky small, with no tiles and no sun', (
      tester,
    ) async {
      await mount(
        tester,
        WeatherDetailView(data: _data()),
        size: const Size(240, 240),
      );

      final sky = tester.getRect(find.byType(SkyBackdrop));
      expect(sky.height, closeTo(240 * 0.4, 0.5));
      expect(find.text('Feels like'), findsNothing);
      expect(find.text('Sunrise 07:21'), findsNothing);
      expect(
        tester.widget<Text>(find.text('6°')).style!.fontSize,
        WeatherDetailMetrics.numeralFor(ScreenSizeClass.compact, square: true),
      );
    });

    testWidgets('fits every board, light and dark', (tester) async {
      for (final size in const [
        Size(240, 240),
        Size(400, 240),
        Size(480, 320),
        Size(640, 400),
        Size(960, 540),
        Size(360, 640),
        Size(240, 400),
        Size(208, 400),
        Size(540, 960),
      ]) {
        for (final dark in [false, true]) {
          for (final report in [true, false]) {
            await mount(
              tester,
              WeatherDetailView(data: _data(report: report)),
              size: size,
              dark: dark,
            );
            expect(tester.takeException(), isNull, reason: '$size');
          }
        }
      }
    });

    testWidgets('without a report the sky is grey and says so', (tester) async {
      await mount(tester, WeatherDetailView(data: _data(report: false)));

      expect(find.byType(SkyBackdrop), findsNothing);
      final grey = tester.widget<DecoratedBox>(
        find
            .descendant(
              of: find.byType(ClipRect),
              matching: find.byType(DecoratedBox),
            )
            .first,
      );
      expect(
        (grey.decoration as BoxDecoration).gradient,
        isA<LinearGradient>().having(
          (gradient) => gradient.colors,
          'colors',
          AppSkyColors.unknown,
        ),
      );
      expect(find.text('No weather data'), findsOneWidget);
      expect(find.text('Feels like'), findsNothing);
      // The forecast still shows.
      expect(find.text('Today'), findsOneWidget);
    });

    testWidgets('the back button on the sky goes back', (tester) async {
      await mount(
        tester,
        Builder(
          builder: (context) => TextButton(
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => WeatherDetailView(data: _data()),
              ),
            ),
            child: const Text('Open'),
          ),
        ),
      );

      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      expect(find.text('Prague'), findsOneWidget);

      await tester.tap(find.bySemanticsLabel('Back'));
      await tester.pumpAndSettle();
      expect(find.text('Prague'), findsNothing);
      expect(find.text('Open'), findsOneWidget);
    });
  });

  group('states', () {
    Widget page(_Weather weather) =>
        ChangeNotifierProvider<WeatherService>.value(
          value: weather,
          child: const WeatherDetailPage(),
        );

    StateTemplate template(WidgetTester tester) =>
        tester.widget<StateTemplate>(find.byType(StateTemplate));

    testWidgets("shows the weather in the display's units", (tester) async {
      final config = _Config();
      when(
        () => config.getModuleRepository<SystemConfigModel>('system-module'),
      ).thenThrow(StateError('not loaded'));
      locator
        ..registerSingleton<DisplayRepository>(_Display())
        ..registerSingleton<ConfigModuleService>(config);
      final weather = _Weather(
        current: _current(),
        days: [_day(0, 1.2, 8.1), _day(1, -3, null)],
        hours: [_hour(13, 6, 801), _hour(22, 2, 800)],
      );

      await mount(
        tester,
        ChangeNotifierProvider<WeatherService>.value(
          value: weather,
          child: const WeatherDetailPage(locationId: 'cottage'),
        ),
      );

      expect(weather.asked, contains('cottage'));
      expect(find.text('Mountain cottage'), findsOneWidget);
      // 6.4, 4, 8.1 and 1.2 °C in Fahrenheit; 3.4 m/s in km/h.
      expect(find.text('44°'), findsOneWidget);
      expect(find.text('39°'), findsOneWidget);
      expect(find.text('High 47° · low 34°'), findsOneWidget);
      expect(find.text('12 km/h'), findsOneWidget);
      expect(find.text('71 %'), findsOneWidget);
      expect(find.text('Few clouds'), findsOneWidget);
      expect(find.text('Sunrise 07:21'), findsOneWidget);
      expect(find.text('Sunset 16:08'), findsOneWidget);

      // Today first; a day without its high has no range.
      expect(find.text('Today'), findsOneWidget);
      expect(find.text('–'), findsOneWidget);
      expect(find.text('27°'), findsOneWidget);

      // The hour after sunset shows the night sky's icon.
      expect(find.text('13:00'), findsOneWidget);
      expect(find.text('22:00'), findsOneWidget);
      expect(
        find.byIcon(skyWeatherIcon(SkyWeather.clear, SkyDayPart.night)),
        findsOneWidget,
      );
    });

    testWidgets("names a day by the panel's date", (tester) async {
      final config = _Config();
      when(
        () => config.getModuleRepository<SystemConfigModel>('system-module'),
      ).thenThrow(StateError('not loaded'));
      locator
        ..registerSingleton<DisplayRepository>(_Display())
        ..registerSingleton<ConfigModuleService>(config);
      // A day the gateway sends in UTC that falls on another date on the
      // panel's clock: just after midnight east of UTC, just before it west.
      // On a UTC machine both dates are the same, so only the first check
      // runs there; the zone can't be set from inside the test.
      final east = !DateTime.now().timeZoneOffset.isNegative;
      final local = _at(east ? 0 : 23, 30, 3);
      final weather = _Weather(
        current: _current(),
        days: [
          ForecastDayView(
            weatherModel: ForecastDayModel.fromJson({
              'temperature': {'min': 1.0, 'max': 5.0},
              'feels_like': <String, dynamic>{},
              'pressure': 1013,
              'humidity': 60,
              'weather': _condition(500),
              'wind': _calm,
              'clouds': 20,
              'day_time': local.toUtc().toIso8601String(),
            }),
            configModel: _config,
          ),
        ],
      );

      await mount(
        tester,
        ChangeNotifierProvider<WeatherService>.value(
          value: weather,
          child: const WeatherDetailPage(),
        ),
      );

      expect(find.text(DatetimeUtils.getShortDayName(local)), findsOneWidget);
      if (DateTime.now().timeZoneOffset != Duration.zero) {
        expect(
          find.text(DatetimeUtils.getShortDayName(local.toUtc())),
          findsNothing,
        );
      }
    });

    testWidgets('loads with a skeleton under the header', (tester) async {
      await mount(tester, page(_Weather(hasLoadedLocations: false)));

      expect(find.text('Weather'), findsOneWidget);
      expect(find.byType(SkeletonBlock), findsNWidgets(6));
      expect(find.byType(StateTemplate), findsNothing);
    });

    testWidgets('a failed load offers Retry', (tester) async {
      final weather = _Weather(
        hasLoadedLocations: false,
        hasLocationsLoadFailed: true,
      );
      await mount(tester, page(weather));

      expect(template(tester).state, AppScreenState.error);
      expect(find.text('Weather did not load'), findsOneWidget);

      await tester.tap(find.text('Retry'));
      await tester.pump();
      expect(weather.reloads, 1);
    });

    testWidgets('without a location it is not set up', (tester) async {
      await mount(tester, page(_Weather(isConfigured: false)));

      expect(template(tester).state, AppScreenState.notConfigured);
      expect(find.text('Weather is not set up'), findsOneWidget);
      expect(
        find.text('Add a weather location in the admin app.'),
        findsOneWidget,
      );
    });

    testWidgets('a location with no weather yet is empty', (tester) async {
      await mount(tester, page(_Weather()));

      expect(template(tester).state, AppScreenState.empty);
      expect(find.text('No weather data'), findsOneWidget);
    });

    testWidgets('the states fit the narrow and square panels', (tester) async {
      for (final size in const [Size(208, 400), Size(240, 240)]) {
        for (final weather in [
          _Weather(hasLoadedLocations: false),
          _Weather(hasLoadedLocations: false, hasLocationsLoadFailed: true),
          _Weather(isConfigured: false),
        ]) {
          await mount(tester, page(weather), size: size);
          expect(tester.takeException(), isNull, reason: '$size');
        }
      }
    });
  });
}
