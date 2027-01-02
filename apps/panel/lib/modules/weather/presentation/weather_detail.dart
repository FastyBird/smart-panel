import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_backdrop.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_look.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/sky/sky_panel.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:fastybird_smart_panel/modules/weather/utils/openweather.dart';
import 'package:fastybird_smart_panel/modules/weather/views/current_day.dart';
import 'package:fastybird_smart_panel/modules/weather/views/forecast_day.dart';
import 'package:fastybird_smart_panel/modules/weather/views/forecast_hour.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

/// The weather detail's sizes (design canvas, "Settings and weather", the
/// weather detail board), in design px by size class.
class WeatherDetailMetrics {
  WeatherDetailMetrics._();

  /// In landscape (not square) the sky is a column on the left, 40 % of the
  /// width; otherwise a band on top, 36 % of the height (40 % on a square).
  static const double skyRowShare = 0.4;
  static const double skyBandShare = 0.36;
  static const double skySquareShare = 0.4;

  /// The sky's padding: 8 / 12 / 20.
  static double skyPaddingFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 8,
    ScreenSizeClass.regular => 12,
    ScreenSizeClass.expanded => 20,
  };

  /// The page padding and gap: 6 / 8 / 12 and 4 / 6 / 8.
  static double paddingFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 6,
    ScreenSizeClass.regular => 8,
    ScreenSizeClass.expanded => 12,
  };

  static double gapFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 4,
    ScreenSizeClass.regular => 6,
    ScreenSizeClass.expanded => 8,
  };

  /// The back button on the sky and the location name beside it.
  static const double backButton = 36;
  static const double backIcon = 18;
  static const double headGap = 8;

  static double locationFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 14,
    ScreenSizeClass.regular => 16,
    ScreenSizeClass.expanded => 18,
  };

  /// The temperature: 40 on a square, else 56 / 88 / 120; its icon 24, else
  /// 32 / 44 / 64.
  static double numeralFor(ScreenSizeClass sizeClass, {required bool square}) =>
      square
      ? 40
      : switch (sizeClass) {
          ScreenSizeClass.compact => 56,
          ScreenSizeClass.regular => 88,
          ScreenSizeClass.expanded => 120,
        };

  static double iconFor(ScreenSizeClass sizeClass, {required bool square}) =>
      square
      ? 24
      : switch (sizeClass) {
          ScreenSizeClass.compact => 32,
          ScreenSizeClass.regular => 44,
          ScreenSizeClass.expanded => 64,
        };

  static const double numeralLineHeight = 0.9;
  static const double numeralGap = 8;

  /// The condition: 12 / 14 / 18; the high and low under it: 10, 12 on
  /// Expanded.
  static double descriptionFor(ScreenSizeClass sizeClass) =>
      switch (sizeClass) {
        ScreenSizeClass.compact => 12,
        ScreenSizeClass.regular => 14,
        ScreenSizeClass.expanded => 18,
      };

  static double rangeFor(ScreenSizeClass sizeClass) =>
      sizeClass == ScreenSizeClass.expanded ? 12 : 10;

  /// The temperature and the condition stack when the sky is a column or a
  /// band taller than this; otherwise they sit side by side.
  static const double stackedMinSkyHeight = 200;
  static const double stackedGap = 6;
  static const double sideBySideGap = 12;

  /// The glass tiles (feels like, wind, humidity): never on a square; in a
  /// column from a panel this wide, in a band from a sky this tall.
  static const double glassMinPanelWidth = 560;
  static const double glassMinSkyHeight = 170;
  static const double glassGap = 6;
  static const double glassPaddingVertical = 6;
  static const double glassPaddingHorizontal = 8;
  static const double glassLabel = 10;

  /// A glass tile's value: 14 / 18 / 22.
  static double glassValueFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 14,
    ScreenSizeClass.regular => 18,
    ScreenSizeClass.expanded => 22,
  };

  /// The hourly strip: 56 / 68 / 84 high, an hour at least 40 / 52 wide.
  static double hourlyHeightFor(ScreenSizeClass sizeClass) =>
      switch (sizeClass) {
        ScreenSizeClass.compact => 56,
        ScreenSizeClass.regular => 68,
        ScreenSizeClass.expanded => 84,
      };

  static double hourWidthFor(ScreenSizeClass sizeClass) =>
      sizeClass == ScreenSizeClass.compact ? 40 : 52;

  static double hourIconFor(ScreenSizeClass sizeClass) =>
      sizeClass == ScreenSizeClass.compact ? 16 : 20;

  static const double hourlyPadding = 4;
  static const double hourGap = 2;
  static const double hourTime = 10;
  static const double hourTemperature = 12;

  /// A day's row: 32 / 40 / 48 high.
  static double dayHeightFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 32,
    ScreenSizeClass.regular => 40,
    ScreenSizeClass.expanded => 48,
  };

  static const double dayGap = 4;
  static const double dayPadding = 10;
  static const double dayInnerGap = 8;
  static const double dayFont = 12;
  static const double dayIcon = 16;

  /// The day's name, and the low and the high; wide enough for "Today" and
  /// "−12°".
  static const double dayName = 36;
  static const double dayValue = 28;
  static const double rangeBar = 6;

  /// Sunrise and sunset: one 36 row, never on a square.
  static const double sunHeight = 36;
  static const double sunIcon = 14;
  static const double sunIconGap = 5;
}

/// What the sky shows now.
@immutable
class WeatherNow {
  const WeatherNow({
    required this.temperature,
    required this.icon,
    required this.description,
    this.range,
    required this.feelsLike,
    required this.wind,
    required this.humidity,
  });

  /// "6°", "−2°".
  final String temperature;
  final IconData icon;

  /// "Partly cloudy".
  final String description;

  /// "High 8° · low 1°", when the provider sends them.
  final String? range;

  /// The glass tiles' values: "4°", "12 km/h", "71 %".
  final String feelsLike;
  final String wind;
  final String humidity;
}

/// One hour of the hourly strip.
@immutable
class WeatherHour {
  const WeatherHour({
    required this.time,
    required this.icon,
    required this.temperature,
  });

  /// "13:00".
  final String time;
  final IconData icon;
  final String temperature;
}

/// One day of the daily list. [start] and [end] place its range on the
/// scale all days share, as shares of the bar; null without both values.
@immutable
class WeatherDay {
  const WeatherDay({
    required this.name,
    required this.icon,
    required this.low,
    required this.high,
    this.start,
    this.end,
  });

  /// "Today", "Mon".
  final String name;
  final IconData icon;

  /// "1°", or "–" when the provider did not send it.
  final String low;
  final String high;

  final double? start;
  final double? end;
}

/// Everything the weather detail shows.
@immutable
class WeatherDetailData {
  const WeatherDetailData({
    required this.location,
    this.look,
    this.now,
    this.hours = const [],
    this.days = const [],
    this.sunrise,
    this.sunset,
  });

  /// The location's name, on the sky.
  final String location;

  /// The sky; null draws the grey sky with no sun (no weather report).
  final SkyLook? look;

  /// Null shows "No weather data" on the sky.
  final WeatherNow? now;

  final List<WeatherHour> hours;
  final List<WeatherDay> days;

  /// "07:21".
  final String? sunrise;
  final String? sunset;
}

/// Where each day's range sits on the scale all days share: (start, end) as
/// shares of the bar, or null for a day without both values. A scale with no
/// width puts every range across the whole bar.
List<(double, double)?> weatherDayRanges(List<(double?, double?)> days) {
  final values = [
    for (final (low, high) in days) ...[?low, ?high],
  ];

  if (values.isEmpty) return [for (final _ in days) null];

  final lowest = values.reduce(math.min);
  final highest = values.reduce(math.max);
  final span = highest - lowest;

  return [
    for (final (low, high) in days)
      if (low == null || high == null)
        null
      else if (span <= 0)
        (0.0, 1.0)
      else
        (
          ((math.min(low, high) - lowest) / span).clamp(0.0, 1.0),
          ((math.max(low, high) - lowest) / span).clamp(0.0, 1.0),
        ),
  ];
}

/// Whether [time] falls outside the daylight between [sunrise] and [sunset],
/// by the time of day, so it also holds for tomorrow's hours. Daylight that
/// crosses midnight on the panel's clock (sunrise 15:00, sunset 03:00) puts
/// the night between sunset and sunrise.
bool weatherIsNight(DateTime time, DateTime sunrise, DateTime sunset) {
  int minutes(DateTime t) {
    final local = t.toLocal();

    return local.hour * 60 + local.minute;
  }

  final now = minutes(time);
  final rise = minutes(sunrise);
  final set = minutes(sunset);

  if (rise <= set) return now < rise || now >= set;

  return now >= set && now < rise;
}

/// The weather detail (spec §2, design canvas "Settings and weather"): the
/// sky with the temperature now, and beside or under it the hourly strip,
/// the days with their ranges on one shared scale, and sunrise and sunset.
///
/// Opened from the room overview's weather card and the weather tiles, for
/// their location ([locationId]), or the display's when null.
class WeatherDetailPage extends StatelessWidget {
  const WeatherDetailPage({super.key, this.locationId});

  /// The weather location; null for the display's.
  final String? locationId;

  @override
  Widget build(BuildContext context) => Consumer<WeatherService>(
    builder: (context, weatherService, _) {
      final localizations = AppLocalizations.of(context)!;
      final shown = weatherService.weatherShownFor(locationId);
      final currentDay = shown.currentDay;
      final forecast = shown.forecast;
      final hourly = shown.hourly;

      if (currentDay == null && forecast.isEmpty && hourly.isEmpty) {
        if (weatherService.hasLocationsLoadFailed) {
          return WeatherStatePage(
            child: StateTemplate(
              state: AppScreenState.error,
              title: localizations.weather_detail_error_title,
              message: localizations.weather_detail_error_message,
              onAction: weatherService.reloadLocations,
            ),
          );
        }

        if (!weatherService.hasLoadedLocations && !weatherService.hasWeatherSelection) {
          return const WeatherStatePage(loading: true);
        }

        if (!weatherService.isConfigured) {
          return WeatherStatePage(
            child: StateTemplate(
              state: AppScreenState.notConfigured,
              title: localizations.weather_detail_not_configured,
              message: localizations.weather_detail_not_configured_message,
            ),
          );
        }

        return WeatherStatePage(
          child: StateTemplate(
            state: AppScreenState.empty,
            icon: MdiIcons.weatherCloudyAlert,
            title: localizations.tile_weather_no_data,
            message: localizations.weather_detail_no_data_message,
          ),
        );
      }

      return WeatherDetailView(
        data: _data(
          context,
          shown.location,
          currentDay,
          forecast,
          hourly,
          DisplayUnits.fromLocator(),
        ),
      );
    },
  );

  WeatherDetailData _data(
    BuildContext context,
    WeatherLocationModel? location,
    CurrentDayView? currentDay,
    List<ForecastDayView> forecast,
    List<ForecastHourView> hourly,
    DisplayUnits units,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final now = DateTime.now();

    String temperature(double value, double Function(double) toCelsius) =>
        skyTemperature(
          UnitConverter.convertTemperature(toCelsius(value), units.temperature),
        );

    bool isToday(DateTime day) {
      final local = day.toLocal();

      return local.year == now.year &&
          local.month == now.month &&
          local.day == now.day;
    }

    final today = forecast.where((day) => isToday(day.dayTime)).firstOrNull;

    WeatherNow? weatherNow;
    SkyLook? look;

    if (currentDay != null) {
      final weather = skyWeatherForCode(currentDay.weatherCode);
      final part = skyDayPartAt(
        now,
        sunrise: currentDay.sunrise,
        sunset: currentDay.sunset,
      );
      final high = currentDay.temperatureMax ?? today?.temperatureMax;
      final low = currentDay.temperatureMin ?? today?.temperatureMin;
      final windSymbol = UnitConverter.windSpeedSymbol(units.windSpeed);
      final wind = NumberUtils.formatNumber(
        UnitConverter.convertWindSpeed(
          currentDay.toMetersPerSecond(currentDay.windSpeed),
          units.windSpeed,
        ),
        units.windSpeed == WindSpeedUnit.metersPerSecond ? 1 : 0,
      );

      look = SkyLook.of(part, weather);
      weatherNow = WeatherNow(
        temperature: temperature(currentDay.temperature, currentDay.toCelsius),
        icon: skyWeatherIcon(weather, part),
        description: WeatherConditionMapper.getDescription(
          currentDay.weatherCode,
          context,
        ),
        range: high == null || low == null
            ? null
            : localizations.tile_weather_range(
                temperature(high, currentDay.toCelsius),
                temperature(low, currentDay.toCelsius),
              ),
        feelsLike: temperature(currentDay.feelsLike, currentDay.toCelsius),
        wind: '$wind $windSymbol',
        humidity: '${currentDay.humidity} %',
      );
    }

    final ranges = weatherDayRanges([
      for (final day in forecast)
        (
          day.temperatureMin == null
              ? null
              : UnitConverter.convertTemperature(
                  day.toCelsius(day.temperatureMin!),
                  units.temperature,
                ),
          day.temperatureMax == null
              ? null
              : UnitConverter.convertTemperature(
                  day.toCelsius(day.temperatureMax!),
                  units.temperature,
                ),
        ),
    ]);

    return WeatherDetailData(
      location: location?.name ?? localizations.weather_detail_title,
      look: look,
      now: weatherNow,
      hours: [
        for (final hour in hourly)
          WeatherHour(
            time:
                '${hour.dateTime.toLocal().hour.toString().padLeft(2, '0')}:00',
            icon: skyWeatherIcon(
              skyWeatherForCode(hour.weatherCode),
              currentDay != null &&
                      weatherIsNight(
                        hour.dateTime,
                        currentDay.sunrise,
                        currentDay.sunset,
                      )
                  ? SkyDayPart.night
                  : SkyDayPart.day,
            ),
            temperature: temperature(hour.temperature, hour.toCelsius),
          ),
      ],
      days: [
        for (final (index, day) in forecast.indexed)
          WeatherDay(
            name: isToday(day.dayTime)
                ? localizations.weather_detail_today
                : DatetimeUtils.getShortDayName(day.dayTime.toLocal()),
            icon: skyWeatherIcon(
              skyWeatherForCode(day.weatherCode),
              SkyDayPart.day,
            ),
            low: day.temperatureMin == null
                ? '–'
                : temperature(day.temperatureMin!, day.toCelsius),
            high: day.temperatureMax == null
                ? '–'
                : temperature(day.temperatureMax!, day.toCelsius),
            start: ranges[index]?.$1,
            end: ranges[index]?.$2,
          ),
      ],
      sunrise: currentDay == null
          ? null
          : DatetimeUtils.getFormattedTime(currentDay.sunrise.toLocal()),
      sunset: currentDay == null
          ? null
          : DatetimeUtils.getFormattedTime(currentDay.sunset.toLocal()),
    );
  }
}

/// The weather detail drawn from [data]: the sky and the forecast, laid out
/// for the panel's size.
class WeatherDetailView extends StatelessWidget {
  const WeatherDetailView({
    super.key,
    required this.data,
    this.sizeClass,
    this.square,
    this.landscape,
  });

  final WeatherDetailData data;

  /// The class, square and orientation to lay out for; the screen's by
  /// default.
  final ScreenSizeClass? sizeClass;
  final bool? square;
  final bool? landscape;

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final resolvedClass = sizeClass ?? screen.sizeClass;
    final isSquare = square ?? screen.isSquare;
    final isLandscape = landscape ?? screen.isLandscape;
    final skyBeside = isLandscape && !isSquare;

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: LayoutBuilder(
        builder: (context, constraints) {
          final width = AppSpacings.unscale(constraints.maxWidth);
          final height = AppSpacings.unscale(constraints.maxHeight);
          final skyBasis = skyBeside
              ? width * WeatherDetailMetrics.skyRowShare
              : height *
                    (isSquare
                        ? WeatherDetailMetrics.skySquareShare
                        : WeatherDetailMetrics.skyBandShare);
          final skyHeight = skyBeside ? height : skyBasis;

          final sky = _Sky(
            data: data,
            sizeClass: resolvedClass,
            square: isSquare,
            stacked:
                skyBeside ||
                skyHeight > WeatherDetailMetrics.stackedMinSkyHeight,
            glass:
                !isSquare &&
                (skyBeside
                    ? width >= WeatherDetailMetrics.glassMinPanelWidth
                    : skyHeight >= WeatherDetailMetrics.glassMinSkyHeight),
          );

          final forecast = _Forecast(
            data: data,
            sizeClass: resolvedClass,
            sun: !isSquare,
          );

          return Flex(
            direction: skyBeside ? Axis.horizontal : Axis.vertical,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SizedBox(
                width: skyBeside ? AppSpacings.scale(skyBasis) : null,
                height: skyBeside ? null : AppSpacings.scale(skyBasis),
                child: sky,
              ),
              Expanded(child: forecast),
            ],
          );
        },
      ),
    );
  }
}

/// The sky part: the back button and the location, the temperature now, and
/// the glass tiles.
class _Sky extends StatelessWidget {
  const _Sky({
    required this.data,
    required this.sizeClass,
    required this.square,
    required this.stacked,
    required this.glass,
  });

  final WeatherDetailData data;
  final ScreenSizeClass sizeClass;
  final bool square;
  final bool stacked;
  final bool glass;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final look = data.look;
    final text = look?.text ?? AppSkyColors.day.text;
    final fill = look?.glass ?? AppSkyColors.day.glass;
    final line = look?.glassLine ?? AppSkyColors.day.glassLine;
    final now = data.now;
    final padding = AppSpacings.scale(
      WeatherDetailMetrics.skyPaddingFor(sizeClass),
    );
    final gap = AppSpacings.scale(WeatherDetailMetrics.gapFor(sizeClass));
    final radius = BorderRadius.circular(AppBorderRadius.base);

    final head = Row(
      spacing: AppSpacings.scale(WeatherDetailMetrics.headGap),
      children: [
        Semantics(
          button: true,
          label: MaterialLocalizations.of(context).backButtonTooltip,
          excludeSemantics: true,
          child: SizedBox.square(
            dimension: AppSpacings.scale(WeatherDetailMetrics.backButton),
            child: Material(
              color: fill,
              shape: RoundedRectangleBorder(
                borderRadius: radius,
                side: BorderSide(color: line, width: AppSpacings.scale(1)),
              ),
              child: InkWell(
                borderRadius: radius,
                onTap: () => Navigator.maybePop(context),
                child: Icon(
                  MdiIcons.chevronLeft,
                  size: AppSpacings.scale(WeatherDetailMetrics.backIcon),
                  color: text,
                ),
              ),
            ),
          ),
        ),
        Expanded(
          child: Semantics(
            header: true,
            child: Text(
              data.location,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: text,
                fontSize: AppSpacings.scale(
                  WeatherDetailMetrics.locationFor(sizeClass),
                ),
                fontWeight: FontWeight.w500,
              ),
            ),
          ),
        ),
      ],
    );

    final Widget current;

    if (now == null) {
      current = Align(
        alignment: AlignmentDirectional.centerStart,
        child: Text(
          localizations.tile_weather_no_data,
          style: TextStyle(
            color: text,
            fontSize: AppSpacings.scale(
              WeatherDetailMetrics.descriptionFor(sizeClass),
            ),
            fontWeight: FontWeight.w500,
          ),
        ),
      );
    } else {
      final numeral = Row(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.scale(WeatherDetailMetrics.numeralGap),
        children: [
          Icon(
            now.icon,
            size: AppSpacings.scale(
              WeatherDetailMetrics.iconFor(sizeClass, square: square),
            ),
            color: text,
          ),
          Text(
            now.temperature,
            maxLines: 1,
            softWrap: false,
            style: TextStyle(
              color: text,
              fontFamily: AppNumeralFont.family,
              fontSize: AppSpacings.scale(
                WeatherDetailMetrics.numeralFor(sizeClass, square: square),
              ),
              fontWeight: AppNumeralFont.display,
              height: WeatherDetailMetrics.numeralLineHeight,
            ),
          ),
        ],
      );

      final description = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: AppSpacings.scale(1),
        children: [
          Text(
            now.description,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              color: text,
              fontSize: AppSpacings.scale(
                WeatherDetailMetrics.descriptionFor(sizeClass),
              ),
              fontWeight: FontWeight.w500,
            ),
          ),
          if (now.range != null)
            Text(
              now.range!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: text,
                fontSize: AppSpacings.scale(
                  WeatherDetailMetrics.rangeFor(sizeClass),
                ),
              ),
            ),
        ],
      );

      // The temperature shrinks rather than overflow a small sky.
      final scaledNumeral = FittedBox(
        fit: BoxFit.scaleDown,
        alignment: AlignmentDirectional.centerStart,
        child: numeral,
      );

      current = stacked
          ? Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: AppSpacings.scale(WeatherDetailMetrics.stackedGap),
              children: [
                Flexible(child: scaledNumeral),
                description,
              ],
            )
          : Row(
              spacing: AppSpacings.scale(WeatherDetailMetrics.sideBySideGap),
              children: [
                Flexible(child: scaledNumeral),
                Flexible(child: description),
              ],
            );
    }

    return ClipRect(
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (look != null)
            SkyBackdrop(look: look)
          else
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  colors: AppSkyColors.unknown,
                  stops: SkyLook.stopPositions,
                ),
              ),
            ),
          Padding(
            padding: EdgeInsets.all(padding),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: gap,
              children: [
                head,
                Expanded(child: Semantics(container: true, child: current)),
                if (glass && now != null)
                  _GlassTiles(
                    now: now,
                    sizeClass: sizeClass,
                    text: text,
                    fill: fill,
                    line: line,
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Feels like, wind and humidity: three equal flat glass tiles.
class _GlassTiles extends StatelessWidget {
  const _GlassTiles({
    required this.now,
    required this.sizeClass,
    required this.text,
    required this.fill,
    required this.line,
  });

  final WeatherNow now;
  final ScreenSizeClass sizeClass;
  final Color text;
  final Color fill;
  final Color line;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final valueSize = WeatherDetailMetrics.glassValueFor(sizeClass);
    // Numerals under 18 are Roboto (spec §3).
    final numeral = valueSize >= 18;

    Widget tile(String value, String label) => Expanded(
      child: MergeSemantics(
        child: Container(
          padding: EdgeInsets.symmetric(
            vertical: AppSpacings.scale(
              WeatherDetailMetrics.glassPaddingVertical,
            ),
            horizontal: AppSpacings.scale(
              WeatherDetailMetrics.glassPaddingHorizontal,
            ),
          ),
          decoration: BoxDecoration(
            color: fill,
            border: Border.all(color: line, width: AppSpacings.scale(1)),
            borderRadius: BorderRadius.circular(AppBorderRadius.base),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            spacing: AppSpacings.scale(1),
            children: [
              // A long value ("12 km/h") shrinks to the tile rather than
              // lose its unit.
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Text(
                  value,
                  maxLines: 1,
                  softWrap: false,
                  style: TextStyle(
                    color: text,
                    fontFamily: numeral ? AppNumeralFont.family : null,
                    fontSize: AppSpacings.scale(valueSize),
                    fontWeight: numeral
                        ? AppNumeralFont.value
                        : FontWeight.w500,
                    height: 1,
                  ),
                ),
              ),
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: text,
                  fontSize: AppSpacings.scale(WeatherDetailMetrics.glassLabel),
                ),
              ),
            ],
          ),
        ),
      ),
    );

    return Row(
      spacing: AppSpacings.scale(WeatherDetailMetrics.glassGap),
      children: [
        tile(now.feelsLike, localizations.weather_detail_feels_like),
        tile(now.wind, localizations.weather_detail_wind),
        tile(now.humidity, localizations.weather_detail_humidity),
      ],
    );
  }
}

/// The forecast part: the hourly strip, the days and sunrise and sunset.
class _Forecast extends StatelessWidget {
  const _Forecast({
    required this.data,
    required this.sizeClass,
    required this.sun,
  });

  final WeatherDetailData data;
  final ScreenSizeClass sizeClass;
  final bool sun;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final padding = AppSpacings.scale(
      WeatherDetailMetrics.paddingFor(sizeClass),
    );
    final showSun = sun && data.sunrise != null && data.sunset != null;

    return Padding(
      padding: EdgeInsets.all(padding),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpacings.scale(WeatherDetailMetrics.gapFor(sizeClass)),
        children: [
          if (data.hours.isNotEmpty)
            _HourlyStrip(hours: data.hours, sizeClass: sizeClass),
          Expanded(
            child: Semantics(
              label: localizations.weather_detail_forecast,
              container: true,
              child: ListView.separated(
                padding: EdgeInsets.zero,
                itemCount: data.days.length,
                separatorBuilder: (_, _) => SizedBox(
                  height: AppSpacings.scale(WeatherDetailMetrics.dayGap),
                ),
                itemBuilder: (_, index) =>
                    _DayRow(day: data.days[index], sizeClass: sizeClass),
              ),
            ),
          ),
          if (showSun) _SunRow(sunrise: data.sunrise!, sunset: data.sunset!),
        ],
      ),
    );
  }
}

/// The card around the hourly strip, a day's row and the sun row.
BoxDecoration _cardDecoration(BuildContext context) {
  final neutrals = Theme.of(context).neutrals;

  return BoxDecoration(
    color: neutrals.surfaceCard,
    border: Border.all(
      color: neutrals.borderLight,
      width: AppSpacings.scale(1),
    ),
    borderRadius: BorderRadius.circular(AppBorderRadius.base),
  );
}

/// The hours side by side in one card; they fill its width and scroll
/// sideways when they do not fit.
class _HourlyStrip extends StatelessWidget {
  const _HourlyStrip({required this.hours, required this.sizeClass});

  final List<WeatherHour> hours;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final neutrals = Theme.of(context).neutrals;
    final inset = AppSpacings.scale(WeatherDetailMetrics.hourlyPadding);

    return Semantics(
      label: localizations.weather_detail_hourly_forecast,
      container: true,
      child: Container(
        height: AppSpacings.scale(
          WeatherDetailMetrics.hourlyHeightFor(sizeClass),
        ),
        decoration: _cardDecoration(context),
        clipBehavior: Clip.antiAlias,
        child: LayoutBuilder(
          builder: (context, constraints) {
            final extent = math.max(
              AppSpacings.scale(WeatherDetailMetrics.hourWidthFor(sizeClass)),
              (constraints.maxWidth - 2 * inset) / hours.length,
            );

            return ListView.builder(
              scrollDirection: Axis.horizontal,
              padding: EdgeInsets.symmetric(horizontal: inset),
              itemExtent: extent,
              itemCount: hours.length,
              itemBuilder: (context, index) {
                final hour = hours[index];

                return MergeSemantics(
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    spacing: AppSpacings.scale(WeatherDetailMetrics.hourGap),
                    children: [
                      Text(
                        hour.time,
                        maxLines: 1,
                        style: TextStyle(
                          color: neutrals.textSecondary,
                          fontSize: AppSpacings.scale(
                            WeatherDetailMetrics.hourTime,
                          ),
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                      Icon(
                        hour.icon,
                        size: AppSpacings.scale(
                          WeatherDetailMetrics.hourIconFor(sizeClass),
                        ),
                        color: neutrals.textPrimary,
                      ),
                      Text(
                        hour.temperature,
                        maxLines: 1,
                        style: TextStyle(
                          color: neutrals.textPrimary,
                          fontSize: AppSpacings.scale(
                            WeatherDetailMetrics.hourTemperature,
                          ),
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ],
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}

/// One day: its name, the condition, the low, the range bar and the high.
class _DayRow extends StatelessWidget {
  const _DayRow({required this.day, required this.sizeClass});

  final WeatherDay day;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final font = AppSpacings.scale(WeatherDetailMetrics.dayFont);
    const tabular = [FontFeature.tabularFigures()];
    final barHeight = AppSpacings.scale(WeatherDetailMetrics.rangeBar);
    final pill = BorderRadius.circular(barHeight / 2);
    final start = day.start;
    final end = day.end;

    return MergeSemantics(
      child: Container(
        height: AppSpacings.scale(WeatherDetailMetrics.dayHeightFor(sizeClass)),
        padding: EdgeInsets.symmetric(
          horizontal: AppSpacings.scale(WeatherDetailMetrics.dayPadding),
        ),
        decoration: _cardDecoration(context),
        child: Row(
          spacing: AppSpacings.scale(WeatherDetailMetrics.dayInnerGap),
          children: [
            SizedBox(
              width: AppSpacings.scale(WeatherDetailMetrics.dayName),
              child: Text(
                day.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: neutrals.textPrimary,
                  fontSize: font,
                  fontWeight: FontWeight.w500,
                ),
              ),
            ),
            Icon(
              day.icon,
              size: AppSpacings.scale(WeatherDetailMetrics.dayIcon),
              color: neutrals.textPrimary,
            ),
            SizedBox(
              width: AppSpacings.scale(WeatherDetailMetrics.dayValue),
              child: Text(
                day.low,
                maxLines: 1,
                textAlign: TextAlign.end,
                style: TextStyle(
                  color: neutrals.textSecondary,
                  fontSize: font,
                  fontFeatures: tabular,
                ),
              ),
            ),
            Expanded(
              child: ExcludeSemantics(
                child: Container(
                  height: barHeight,
                  decoration: BoxDecoration(
                    color: neutrals.fillBase,
                    borderRadius: pill,
                  ),
                  child: start == null || end == null
                      ? null
                      : LayoutBuilder(
                          builder: (context, constraints) {
                            final width = constraints.maxWidth;
                            // At least a dot wide, moved back from the end
                            // so a day at the top of the scale still shows.
                            final length = math.min(
                              math.max(width * (end - start), barHeight),
                              width,
                            );

                            return Stack(
                              children: [
                                PositionedDirectional(
                                  start: math.min(
                                    width * start,
                                    width - length,
                                  ),
                                  top: 0,
                                  bottom: 0,
                                  width: length,
                                  child: DecoratedBox(
                                    decoration: BoxDecoration(
                                      borderRadius: pill,
                                      gradient: const LinearGradient(
                                        colors: AppHeroTracks.weatherRange,
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            );
                          },
                        ),
                ),
              ),
            ),
            SizedBox(
              width: AppSpacings.scale(WeatherDetailMetrics.dayValue),
              child: Text(
                day.high,
                maxLines: 1,
                style: TextStyle(
                  color: neutrals.textPrimary,
                  fontSize: font,
                  fontWeight: FontWeight.w500,
                  fontFeatures: tabular,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Sunrise on the left, sunset on the right.
class _SunRow extends StatelessWidget {
  const _SunRow({required this.sunrise, required this.sunset});

  final String sunrise;
  final String sunset;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final neutrals = Theme.of(context).neutrals;
    final style = TextStyle(
      color: neutrals.textPrimary,
      fontSize: AppSpacings.scale(WeatherDetailMetrics.dayFont),
    );
    final scaler = MediaQuery.textScalerOf(context);
    final icon = AppSpacings.scale(WeatherDetailMetrics.sunIcon);
    final iconGap = AppSpacings.scale(WeatherDetailMetrics.sunIconGap);
    final gap = AppSpacings.scale(WeatherDetailMetrics.dayInnerGap);
    final padding = AppSpacings.scale(WeatherDetailMetrics.dayPadding);
    final sunriseLabel = localizations.weather_detail_sunrise_at(sunrise);
    final sunsetLabel = localizations.weather_detail_sunset_at(sunset);

    double widthOf(String text) {
      final painter = TextPainter(
        text: TextSpan(text: text, style: style),
        textDirection: Directionality.of(context),
        textScaler: scaler,
        maxLines: 1,
      )..layout();
      final width = painter.width;
      painter.dispose();

      return width;
    }

    Widget part(IconData glyph, String label, String semantics) => Flexible(
      child: Semantics(
        label: semantics,
        excludeSemantics: true,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          spacing: iconGap,
          children: [
            Icon(glyph, size: icon, color: neutrals.textPrimary),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: style,
              ),
            ),
          ],
        ),
      ),
    );

    return Container(
      height: AppSpacings.scale(WeatherDetailMetrics.sunHeight),
      padding: EdgeInsets.symmetric(horizontal: padding),
      decoration: _cardDecoration(context),
      child: LayoutBuilder(
        builder: (context, constraints) {
          // On a narrow panel the words give way and the times stay.
          final words =
              widthOf(sunriseLabel) +
                  widthOf(sunsetLabel) +
                  2 * (icon + iconGap) +
                  gap <=
              constraints.maxWidth;

          return Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            spacing: gap,
            children: [
              part(
                MdiIcons.arrowUp,
                words ? sunriseLabel : sunrise,
                sunriseLabel,
              ),
              part(
                MdiIcons.arrowDown,
                words ? sunsetLabel : sunset,
                sunsetLabel,
              ),
            ],
          );
        },
      ),
    );
  }
}

/// The weather detail before it has weather: the page header with a back
/// button, and the loading skeleton or [child], a state template.
class WeatherStatePage extends StatelessWidget {
  const WeatherStatePage({
    super.key,
    this.loading = false,
    this.child,
    this.sizeClass,
  });

  /// Shows the skeleton of the hourly strip and the days.
  final bool loading;

  final Widget? child;

  final ScreenSizeClass? sizeClass;

  /// The days the skeleton draws.
  static const int skeletonDays = 5;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final padding = AppSpacings.scale(
      WeatherDetailMetrics.paddingFor(resolvedClass),
    );
    final gap = AppSpacings.scale(WeatherDetailMetrics.gapFor(resolvedClass));

    final Widget body = loading
        ? Semantics(
            container: true,
            liveRegion: true,
            label: localizations.state_loading,
            // As many rows as fit; the rest are cut off.
            child: SingleChildScrollView(
              physics: const NeverScrollableScrollPhysics(),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: gap,
                children: [
                  SkeletonBlock(
                    height: AppSpacings.scale(
                      WeatherDetailMetrics.hourlyHeightFor(resolvedClass),
                    ),
                  ),
                  for (var i = 0; i < skeletonDays; i++)
                    SkeletonBlock(
                      height: AppSpacings.scale(
                        WeatherDetailMetrics.dayHeightFor(resolvedClass),
                      ),
                    ),
                ],
              ),
            ),
          )
        : Center(child: SingleChildScrollView(child: child));

    return Scaffold(
      backgroundColor: Theme.of(context).neutrals.surfacePage,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PageHeader(
            title: localizations.weather_detail_title,
            sizeClass: resolvedClass,
            leading: const HeaderBackButton(),
          ),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(
                left: padding,
                right: padding,
                bottom: padding,
              ),
              child: body,
            ),
          ),
        ],
      ),
    );
  }
}
