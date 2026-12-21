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
import 'package:fastybird_smart_panel/modules/weather/views/forecast_day.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/presentation/glyph.dart';
import 'package:fastybird_smart_panel/plugins/tiles-weather/views/forecast.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

/// The next days on a dashboard (design canvas, "Dashboard tiles"): one equal
/// column a day with its name, icon, day and night temperature. A tap opens
/// the weather page, which has every day.
class ForecastTileWidget extends TileWidget<ForecastWeatherTileView> {
  const ForecastTileWidget(super.tile, {super.key});

  /// The canvas shows four days; a tile of more columns shows one a column.
  static const int _days = 4;

  /// The narrowest a day gets, in design px.
  static const double _dayMinWidth = 40;

  static double _s(double value) => AppSpacings.scale(value);

  @override
  Widget build(BuildContext context) {
    final units = DisplayUnits.fromLocator();
    final localizations = AppLocalizations.of(context)!;

    return Consumer<WeatherService>(
      builder: (context, weatherService, _) {
        final forecast = weatherService.getForecastByLocation(tile.locationId);

        if (forecast.isEmpty) {
          return TileNotice(
            icon: MdiIcons.weatherCloudyAlert,
            title: localizations.weather_tile_not_configured,
            message: localizations.tile_check_admin,
            rowSpan: tile.rowSpan,
            colSpan: tile.colSpan,
          );
        }

        return TileSurface(
          semanticLabel: localizations.tile_forecast_open,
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
              final padding = geometry.height < 50 ? 2.0 : geometry.padding;
              final fits = ((geometry.width - 2 * padding) / _dayMinWidth)
                  .floor();
              final count = math.max(
                1,
                [
                  forecast.length,
                  fits,
                  math.max(_days, tile.colSpan),
                ].reduce(math.min),
              );

              return Padding(
                padding: EdgeInsets.all(_s(padding)),
                child: Row(
                  children: [
                    for (final day in forecast.take(count))
                      Expanded(child: _day(context, day, units, geometry)),
                  ],
                ),
              );
            },
          ),
        );
      },
    );
  }

  Widget _day(
    BuildContext context,
    ForecastDayView day,
    DisplayUnits units,
    TileGeometry geometry,
  ) {
    final neutrals = Theme.of(context).neutrals;
    final big = geometry.kind == TileKind.big;
    final dense = geometry.height < 56;

    final textSize = big
        ? AppFontSize.base
        : dense
        ? AppFontSize.extraSmall
        : AppFontSize.small;

    // Whole degrees: two of them stand in one narrow column.
    String degrees(double? value) => value == null
        ? '–'
        : '${NumberUtils.formatNumber(UnitConverter.convertTemperature(day.toCelsius(value), units.temperature), 0)}°';

    return Center(
      child: FittedBox(
        fit: BoxFit.scaleDown,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          spacing: _s(dense ? 0 : 2),
          children: [
            Text(
              DateFormat.E(
                Localizations.localeOf(context).toString(),
              ).format(day.dayTime),
              style: TextStyle(
                color: neutrals.textSecondary,
                fontSize: AppFontSize.extraSmall,
                height: 1.1,
              ),
            ),
            WeatherGlyph(
              WeatherConditionMapper.getIcon(day.weatherCode),
              size: big ? 26 : (dense ? 14 : 18),
            ),
            Text.rich(
              TextSpan(
                text: degrees(day.temperatureDay ?? day.temperatureMorn),
                children: [
                  TextSpan(
                    text:
                        ' ${degrees(day.temperatureNight ?? day.temperatureEve)}',
                    style: TextStyle(
                      color: neutrals.textSecondary,
                      fontWeight: FontWeight.w400,
                    ),
                  ),
                ],
              ),
              maxLines: 1,
              style: TextStyle(
                color: neutrals.textPrimary,
                fontSize: textSize,
                fontWeight: FontWeight.w500,
                height: 1.15,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
