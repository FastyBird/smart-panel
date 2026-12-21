import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:flutter/material.dart';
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
