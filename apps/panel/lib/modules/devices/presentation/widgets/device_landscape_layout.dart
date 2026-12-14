import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:flutter/material.dart';

/// The device detail shells' sizes per size class, in design px
/// (docs/display-ui-design-spec.md §4, design canvas "9 · Device details").
class DeviceLayoutMetrics {
  DeviceLayoutMetrics._();

  /// Page padding and the gap between the columns or blocks: 6 / 8 / 12.
  static double padFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 6,
    ScreenSizeClass.regular => 8,
    ScreenSizeClass.expanded => 12,
  };

  /// The page padding of the screen's class, in logical px.
  static double pad([ScreenSizeClass? sizeClass]) => AppSpacings.scale(
    padFor(sizeClass ?? locator<ScreenService>().sizeClass),
  );
}

/// The landscape shell of a device detail (spec §5, "Layout shells"): the
/// main content and an optional secondary column beside it, both on the page
/// surface, padded and spaced by the size class (6 / 8 / 12).
///
/// - **1 column**: the main content only (no [secondaryContent]).
/// - **2 columns**: main and secondary, 2 : 1 by default, 1 : 1 with
///   [secondaryColumnLarge], or [mainFlex] : [secondaryFlex] when given.
///
/// ```dart
/// DeviceLandscapeLayout(
///   mainContent: hero,
///   secondaryContent: sideList,
///   mainFlex: 3,
///   secondaryFlex: 2,
/// )
/// ```
class DeviceLandscapeLayout extends StatelessWidget {
  /// The main control content (left column).
  final Widget mainContent;

  /// Optional secondary content (right column): status, settings, presets,
  /// channels. Without it only the main column is shown.
  final Widget? secondaryContent;

  /// Equal columns (1 : 1) instead of the default 2 : 1.
  final bool secondaryColumnLarge;

  /// The main column's flex; wins over [secondaryColumnLarge].
  final int? mainFlex;

  /// The secondary column's flex; wins over [secondaryColumnLarge].
  final int? secondaryFlex;

  /// Whether the main content scrolls. Default: false.
  final bool mainContentScrollable;

  /// Padding of the main content; defaults to the page padding at the start
  /// and bottom (and the end when there is no secondary column).
  final EdgeInsetsGeometry? mainContentPadding;

  /// Whether the secondary content scrolls. Default: true.
  final bool secondaryScrollable;

  /// Padding of the secondary content; defaults to the page padding at the
  /// end and bottom.
  final EdgeInsetsGeometry? secondaryContentPadding;

  /// The class to lay out for; defaults to the screen's.
  final ScreenSizeClass? sizeClass;

  const DeviceLandscapeLayout({
    super.key,
    required this.mainContent,
    this.mainContentScrollable = false,
    this.mainContentPadding,
    this.secondaryContent,
    this.secondaryScrollable = true,
    this.secondaryContentPadding,
    this.secondaryColumnLarge = false,
    this.mainFlex,
    this.secondaryFlex,
    this.sizeClass,
  });

  @override
  Widget build(BuildContext context) {
    final pad = DeviceLayoutMetrics.pad(sizeClass);
    final secondary = secondaryContent;

    final resolvedMainPadding =
        mainContentPadding ??
        EdgeInsets.only(
          left: pad,
          right: secondary != null ? 0 : pad,
          bottom: pad,
        );
    final resolvedSecondaryPadding =
        secondaryContentPadding ?? EdgeInsets.only(right: pad, bottom: pad);

    final resolvedMainFlex = mainFlex ?? (secondaryColumnLarge ? 1 : 2);
    final resolvedSecondaryFlex = secondaryFlex ?? 1;

    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: pad,
      children: [
        Expanded(
          flex: resolvedMainFlex,
          child: ClipRect(
            child: mainContentScrollable
                ? VerticalScrollWithGradient(
                    padding: resolvedMainPadding,
                    itemCount: 1,
                    separatorHeight: 0,
                    itemBuilder: (context, index) => mainContent,
                  )
                : Padding(padding: resolvedMainPadding, child: mainContent),
          ),
        ),
        if (secondary != null)
          Expanded(
            flex: resolvedSecondaryFlex,
            child: ClipRect(
              child: secondaryScrollable
                  ? VerticalScrollWithGradient(
                      padding: resolvedSecondaryPadding,
                      backgroundColor: Theme.of(context).neutrals.surfacePage,
                      itemCount: 1,
                      separatorHeight: 0,
                      itemBuilder: (context, index) => secondary,
                    )
                  : Padding(padding: resolvedSecondaryPadding, child: secondary),
            ),
          ),
      ],
    );
  }
}
