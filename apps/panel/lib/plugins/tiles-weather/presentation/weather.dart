import 'dart:math' as math;

import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/tiles/tile.dart';
import 'package:fastybird_smart_panel/modules/weather/presentation/weather_detail.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:fastybird_smart_panel/modules/weather/utils/openweather.dart';
import 'package:fastybird_smart_panel/modules/weather/views/current_day.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/presentation/glyph.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/views/weather.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

/// The weather now on a dashboard (design canvas, "Dashboard tiles"): the
/// condition's icon and the temperature, with the condition where it fits.
/// A tap opens the weather page.
class WeatherTileWidget extends TileWidget<DayWeatherTileView> {
  const WeatherTileWidget(super.tile, {super.key});

  static double _s(double value) => AppSpacings.scale(value);

  @override
  Widget build(BuildContext context) => Consumer<WeatherService>(
    builder: (context, weatherService, _) {
      final weather = weatherService.getCurrentDayByLocation(tile.locationId);

      if (weather == null) {
        return WeatherNotice(
          isConfigured: weatherService.isConfigured,
          rowSpan: tile.rowSpan,
          colSpan: tile.colSpan,
        );
      }

      return _tile(context, weather);
    },
  );

  Widget _tile(BuildContext context, CurrentDayView weather) {
    final localizations = AppLocalizations.of(context)!;
    final neutrals = Theme.of(context).neutrals;
    final units = DisplayUnits.fromLocator();
    final condition = WeatherConditionMapper.getDescription(
      weather.weatherCode,
      context,
    );
    final now = DateTime.now();
    final icon = WeatherConditionMapper.getIcon(
      weather.weatherCode,
      now.isBefore(weather.sunrise) || now.isAfter(weather.sunset),
    );

    String degrees(double value, int decimals) => NumberUtils.formatNumber(
      UnitConverter.convertTemperature(
        weather.toCelsius(value),
        units.temperature,
      ),
      decimals,
    );

    final reading = degrees(weather.temperature, 1);
    final low = weather.temperatureMin;
    final high = weather.temperatureMax;

    Widget glyph(double size) => WeatherGlyph(icon, size: size);

    Widget temperature(double size) => ExcludeSemantics(
      child: Text(
        '$reading°',
        maxLines: 1,
        style: TextStyle(
          color: neutrals.textPrimary,
          fontFamily: AppNumeralFont.family,
          fontSize: _s(size),
          fontWeight: AppNumeralFont.value,
          fontFeatures: const [FontFeature.tabularFigures()],
          height: 0.95,
        ),
      ),
    );

    Widget label(double size) => ExcludeSemantics(
      child: Text(
        condition,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          color: neutrals.textPrimary,
          fontSize: _s(size),
          fontWeight: FontWeight.w500,
        ),
      ),
    );

    return TileSurface(
      semanticLabel: localizations.tile_weather_open(
        condition,
        '$reading ${UnitConverter.temperatureSymbol(units.temperature)}',
      ),
      onTap: () => Navigator.push(
        context,
        MaterialPageRoute<void>(
          builder: (_) => WeatherDetailPage(locationId: tile.locationId),
        ),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final geometry = TileGeometry.of(
            constraints,
            rowSpan: tile.rowSpan,
            colSpan: tile.colSpan,
          );
          final short = geometry.shortSide;
          final height = geometry.height;
          final labelSize = short < 60 ? 10.0 : 12.0;
          final withLabel = geometry.width > 150;
          // The temperature first; the condition gets what is left after it
          // and the gap before it.
          final readingWidth =
              geometry.width -
              2 * geometry.padding -
              2 -
              (withLabel ? AppSpacings.unscale(AppSpacings.pMd) : 0);

          return Padding(
            padding: EdgeInsets.all(_s(geometry.padding)),
            child: switch (geometry.kind) {
              TileKind.mini => Center(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    spacing: AppSpacings.pXs,
                    children: [glyph(short * 0.34), temperature(short * 0.3)],
                  ),
                ),
              ),
              TileKind.row => Row(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: AppSpacings.pMd,
                children: [
                  Flexible(
                    flex: 0,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        maxWidth: _s(math.max(0, readingWidth)),
                      ),
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Row(
                          spacing: AppSpacings.pXs,
                          children: [
                            glyph(height * 0.36),
                            temperature(height * 0.46),
                          ],
                        ),
                      ),
                    ),
                  ),
                  if (withLabel) Flexible(child: label(labelSize)),
                ],
              ),
              TileKind.big => Center(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      maxWidth: _s(geometry.width - 2 * geometry.padding - 2),
                    ),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      spacing: AppSpacings.pSm,
                      children: [
                        glyph(short * 0.28),
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          child: temperature(short * 0.3),
                        ),
                        label(labelSize),
                        if (height > 130 && high != null && low != null)
                          Text(
                            localizations.tile_weather_range(
                              '${degrees(high, 0)}°',
                              '${degrees(low, 0)}°',
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: neutrals.textSecondary,
                              fontSize: AppFontSize.extraSmall,
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            },
          );
        },
      ),
    );
  }
}
