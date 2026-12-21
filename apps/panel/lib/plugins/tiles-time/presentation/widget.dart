import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/tiles/tile.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/plugins/tiles-time/views/view.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// The clock on a dashboard (design canvas, "Dashboard tiles"): the time as
/// large as the tile allows, with the date under it from two rows up. It
/// follows the system's 12 or 24 hour setting.
class TimeTileWidget extends TileWidget<TimeTileView> {
  const TimeTileWidget(super.tile, {super.key});

  static double _s(double value) => AppSpacings.scale(value);

  @override
  Widget build(BuildContext context) => TileSurface(
    child: StreamBuilder<DateTime>(
      stream: DatetimeUtils.getTimeStream(),
      builder: (context, snapshot) =>
          _clock(context, snapshot.data ?? DateTime.now()),
    ),
  );

  Widget _clock(BuildContext context, DateTime now) {
    final neutrals = Theme.of(context).neutrals;
    final locale = Localizations.localeOf(context).toString();
    final twelveHour =
        locator<ConfigModuleService>()
            .getModuleRepository<SystemConfigModel>('system-module')
            .data
            ?.timeFormat ==
        TimeFormat.twelveHour;

    return LayoutBuilder(
      builder: (context, constraints) {
        final geometry = TileGeometry.of(
          constraints,
          rowSpan: tile.rowSpan,
          colSpan: tile.colSpan,
        );
        final big = geometry.kind == TileKind.big;
        final size = math.min(
          geometry.height * (big ? 0.5 : (twelveHour ? 0.46 : 0.62)),
          geometry.width * 0.34,
        );
        // Beside the hours only; "PM" of the panel's language.
        final half = twelveHour ? DateFormat('a', locale).format(now) : null;
        final date = !big
            ? null
            : (geometry.width > 200
                      ? DateFormat.MMMMEEEEd(locale)
                      : DateFormat.MMMEd(locale))
                  .format(now);
        final line = [?half, ?date].join(' · ');
        final lineSize = !big
            ? AppFontSize.extraSmall
            : geometry.height > 200
            ? AppFontSize.large
            : AppFontSize.small;

        return Padding(
          padding: EdgeInsets.all(_s(geometry.padding)),
          child: Center(
            // The room a longer date or a wider numeral needs, never more.
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                spacing: AppSpacings.pXs,
                children: [
                  Text(
                    DateFormat(
                      twelveHour ? 'h:mm' : 'HH:mm',
                      locale,
                    ).format(now),
                    style: TextStyle(
                      color: neutrals.textPrimary,
                      fontFamily: AppNumeralFont.family,
                      fontSize: _s(size),
                      fontWeight: AppNumeralFont.display,
                      fontFeatures: const [FontFeature.tabularFigures()],
                      height: 0.95,
                    ),
                  ),
                  if (line.isNotEmpty)
                    Text(
                      line,
                      style: TextStyle(
                        color: neutrals.textPrimary,
                        fontSize: lineSize,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
