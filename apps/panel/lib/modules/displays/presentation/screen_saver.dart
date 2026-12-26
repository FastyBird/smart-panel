import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/burn_in_drift.dart';
import 'package:fastybird_smart_panel/core/widgets/flip_clock.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// The screen saver's sizes (design canvas "Ambient").
class ScreenSaverMetrics {
  ScreenSaverMetrics._();

  /// The page padding the clock keeps clear of: 6 / 8 / 12.
  static double paddingFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 6,
    ScreenSizeClass.regular => 8,
    ScreenSizeClass.expanded => 12,
  };

  /// The clock takes the width of 5.2 cards and at most 42 % of the height.
  static const double cardsAcross = 5.2;
  static const double heightShare = 0.42;

  /// Between the clock and the date: 20 % of a card's height.
  static const double dateGapShare = 0.2;

  /// The date: 12 / 16 / 22.
  static double dateFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 12,
    ScreenSizeClass.regular => 16,
    ScreenSizeClass.expanded => 22,
  };

  /// A card's width on a screen of [size], inside [padding].
  static double digitWidthFor(Size size, double padding) => math.min(
    ((size.width - 2 * padding) / cardsAcross).floorToDouble(),
    (size.height * heightShare / FlipClockMetrics.heightShare).floorToDouble(),
  );
}

/// The screen saver (spec §14): the flip clock on black, the digits in the
/// accent so a panel glows in its own colour, the date below. The block
/// moves a few px every minute against burn-in.
class ScreenSaverScreen extends StatelessWidget {
  const ScreenSaverScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final sizeClass = locator<ScreenService>().sizeClass;
    final accent =
        Theme.of(context).extension<AppAccentTheme>()?.accent ??
        AppAccents.current;
    // Always on black: the dark theme's colours, whatever the theme.
    final digitColor = AppAccentPalette.of(accent, Brightness.dark).text;
    final dateColor = AppNeutralPalette.of(Brightness.dark).textMuted;
    final amplitude = BurnInDriftMetrics.amplitudeFor(sizeClass);

    return Material(
      color: AppColors.black,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final digitWidth = ScreenSaverMetrics.digitWidthFor(
            constraints.biggest,
            AppSpacings.scale(ScreenSaverMetrics.paddingFor(sizeClass)),
          );

          return Center(
            child: BurnInDrift(
              amplitude: Offset(
                AppSpacings.scale(amplitude.dx),
                AppSpacings.scale(amplitude.dy),
              ),
              child: StreamBuilder<DateTime>(
                stream: DatetimeUtils.getTimeStream(),
                builder: (context, snapshot) {
                  final now = snapshot.data ?? DateTime.now();
                  final locale = localizations.localeName;

                  return Column(
                    mainAxisSize: MainAxisSize.min,
                    spacing:
                        digitWidth *
                        FlipClockMetrics.heightShare *
                        ScreenSaverMetrics.dateGapShare,
                    children: [
                      Semantics(
                        label: DateFormat('HH:mm', locale).format(now),
                        child: ExcludeSemantics(
                          child: FlipClock(
                            startTime: now,
                            digitWidth: digitWidth,
                            digitColor: digitColor,
                          ),
                        ),
                      ),
                      Text(
                        DateFormat('EEEE d MMMM', locale).format(now),
                        style: TextStyle(
                          fontSize: AppSpacings.scale(
                            ScreenSaverMetrics.dateFor(sizeClass),
                          ),
                          fontWeight: FontWeight.w500,
                          color: dateColor,
                        ),
                      ),
                    ],
                  );
                },
              ),
            ),
          );
        },
      ),
    );
  }
}
