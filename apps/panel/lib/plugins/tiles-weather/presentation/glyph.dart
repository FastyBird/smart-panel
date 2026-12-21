import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:weather_icons/weather_icons.dart';

/// A weather icon in a box of its own size. The font's own line is almost
/// twice as high as its icons, and they are wider than their size.
class WeatherGlyph extends StatelessWidget {
  const WeatherGlyph(this.icon, {super.key, required this.size});

  final IconData icon;
  final double size;

  @override
  Widget build(BuildContext context) {
    final side = AppSpacings.scale(size);

    return ExcludeSemantics(
      child: SizedBox(
        width: side * 1.35,
        height: side * 1.2,
        child: OverflowBox(
          maxWidth: side * 2,
          maxHeight: side * 2,
          child: BoxedIcon(
            icon,
            // Its icons are drawn smaller than their size.
            size: side * 0.95,
            color: Theme.of(context).neutrals.textPrimary,
          ),
        ),
      ),
    );
  }
}

/// A weather tile without weather: no location is set up in the admin app, or
/// there is one and its weather has not come yet.
class WeatherNotice extends StatelessWidget {
  const WeatherNotice({
    super.key,
    required this.isConfigured,
    required this.rowSpan,
    required this.colSpan,
  });

  final bool isConfigured;
  final int rowSpan;
  final int colSpan;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return TileNotice(
      icon: MdiIcons.weatherCloudyAlert,
      title: isConfigured
          ? localizations.tile_weather_no_data
          : localizations.weather_tile_not_configured,
      message: isConfigured ? null : localizations.tile_check_admin,
      rowSpan: rowSpan,
      colSpan: colSpan,
    );
  }
}
