import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:flutter/material.dart';

/// The sensor history chart's sizes, in design px (design canvas
/// "9 · Device details", the sensor boards).
class SensorHistoryChartMetrics {
  SensorHistoryChartMetrics._();

  static double barsHeightFor(ScreenSizeClass c) => switch (c) {
    ScreenSizeClass.compact => 40,
    ScreenSizeClass.regular => 72,
    ScreenSizeClass.expanded => 110,
  };

  /// The time labels under the bars; Compact has no room for them.
  static double axisHeightFor(ScreenSizeClass c) => switch (c) {
    ScreenSizeClass.compact => 0,
    _ => 16,
  };

  static double heightFor(ScreenSizeClass c) =>
      barsHeightFor(c) + axisHeightFor(c);

  static const double barGap = 2;
  static const double barRadius = 2;
}

/// A sensor's history as bars, the last one, its value now, in the full
/// colour.
class SensorHistoryChart extends StatelessWidget {
  const SensorHistoryChart({
    super.key,
    required this.bars,
    required this.axis,
    required this.sizeClass,
    required this.semanticLabel,
    this.muted = false,
  });

  /// Each bar's share of the height; null leaves its place empty.
  final List<double?> bars;

  /// The time labels, spread from the first bar to the last.
  final List<String> axis;
  final ScreenSizeClass sizeClass;
  final String semanticLabel;

  /// Grey bars while the history loads.
  final bool muted;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final family = theme.tone(AppTone.sensors);
    final axisHeight = SensorHistoryChartMetrics.axisHeightFor(sizeClass);
    final radius = BorderRadius.vertical(
      top: Radius.circular(
        AppSpacings.scale(SensorHistoryChartMetrics.barRadius),
      ),
    );

    Color colorOf(int index) => muted
        ? neutrals.fillBase
        : index == bars.length - 1
        ? family.text
        // Earlier bars: the Sensors colour faded toward the card.
        : Color.lerp(family.text, neutrals.surfaceCard, 0.7)!;

    return Semantics(
      container: true,
      label: semanticLabel,
      child: ExcludeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              height: AppSpacings.scale(
                SensorHistoryChartMetrics.barsHeightFor(sizeClass),
              ),
              decoration: BoxDecoration(
                border: Border(
                  bottom: BorderSide(
                    color: neutrals.borderBase,
                    width: AppSpacings.scale(1),
                  ),
                ),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: AppSpacings.scale(SensorHistoryChartMetrics.barGap),
                children: [
                  for (final (index, share) in bars.indexed)
                    Expanded(
                      child: share == null
                          ? const SizedBox.shrink()
                          : Align(
                              alignment: Alignment.bottomCenter,
                              child: FractionallySizedBox(
                                heightFactor: share,
                                widthFactor: 1,
                                child: DecoratedBox(
                                  decoration: BoxDecoration(
                                    color: colorOf(index),
                                    borderRadius: radius,
                                  ),
                                ),
                              ),
                            ),
                    ),
                ],
              ),
            ),
            if (axisHeight > 0)
              SizedBox(
                height: AppSpacings.scale(axisHeight),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    for (final label in axis)
                      Flexible(
                        child: Text(
                          label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: AppFontSize.extraSmall,
                            height: 1.2,
                            color: neutrals.textSecondary,
                          ),
                        ),
                      ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}
