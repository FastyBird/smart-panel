import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/section_heading.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_portrait_layout.dart';
import 'package:flutter/material.dart';

/// The hero-and-list layout's sizes, in design px (design canvas
/// "9 · Device details").
class DeviceDetailLayoutMetrics {
  DeviceDetailLayoutMetrics._();

  /// In landscape the hero takes three parts and the list two.
  static const int heroFlex = 3;
  static const int sideFlex = 2;

  /// A portrait hero keeps at least this height; the list scrolls under it.
  static const double minHeroHeight = 150;

  /// Between the rows of the list: 4 on Compact, else 6.
  static double rowGapFor(ScreenSizeClass c) =>
      c == ScreenSizeClass.compact ? 4 : 6;

  /// A portrait list puts its rows two to a line when each is at least this
  /// wide.
  static const double twoColumnMinWidth = 140;
}

/// One labelled block of a device detail's list ("Channels", "Presets").
@immutable
class DeviceSideSection {
  const DeviceSideSection({required this.label, required this.rows});

  /// The section label, shown uppercase.
  final String label;

  /// Usually [AppListRow]s.
  final List<Widget> rows;
}

/// A device detail body (spec §6, "Device details"): the hero card and the
/// list of [sections] beside or under it.
///
/// - **Landscape:** the hero takes three parts, the list two, and scrolls.
/// - **Portrait:** the list sits under the hero, two rows to a line when they
///   fit; the hero keeps at least [DeviceDetailLayoutMetrics.minHeroHeight]
///   and the list scrolls in what is left.
/// - **Square:** the hero alone. The caller opens the list from a header
///   button ([DeviceSideSections] in a sheet).
class DeviceDetailLayout extends StatelessWidget {
  const DeviceDetailLayout({
    super.key,
    required this.hero,
    this.sections = const [],
    this.minHeroHeight = DeviceDetailLayoutMetrics.minHeroHeight,
    this.sizeClass,
    this.orientation,
    this.square,
  });

  final Widget hero;

  /// The least height of a portrait hero, in design px.
  final double minHeroHeight;
  final List<DeviceSideSection> sections;

  /// Overrides for tests and the gallery; default to the screen's.
  final ScreenSizeClass? sizeClass;
  final Orientation? orientation;
  final bool? square;

  /// Whether the list has a place on this screen: not on the square.
  static bool showsSections({bool? square}) =>
      !(square ?? locator<ScreenService>().isSquare);

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final resolvedClass = sizeClass ?? screen.sizeClass;
    final isSquare = square ?? screen.isSquare;
    final isLandscape =
        (orientation ?? screen.orientation) == Orientation.landscape;
    final pad = DeviceLayoutMetrics.pad(resolvedClass);
    final visible = sections.where((s) => s.rows.isNotEmpty).toList();

    if (isSquare || visible.isEmpty) {
      return Padding(
        padding: EdgeInsets.only(left: pad, right: pad, bottom: pad),
        child: hero,
      );
    }

    if (isLandscape) {
      return DeviceLandscapeLayout(
        sizeClass: resolvedClass,
        mainFlex: DeviceDetailLayoutMetrics.heroFlex,
        secondaryFlex: DeviceDetailLayoutMetrics.sideFlex,
        mainContent: hero,
        secondaryContent: DeviceSideSections(
          sections: visible,
          sizeClass: resolvedClass,
        ),
      );
    }

    return DevicePortraitLayout(
      sizeClass: resolvedClass,
      scrollable: false,
      content: LayoutBuilder(
        builder: (context, constraints) {
          final sideMax = math.max(
            0.0,
            constraints.maxHeight -
                AppSpacings.scale(minHeroHeight) -
                pad,
          );

          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: pad,
            children: [
              Expanded(child: hero),
              ConstrainedBox(
                constraints: BoxConstraints(maxHeight: sideMax),
                child: SingleChildScrollView(
                  child: DeviceSideSections(
                    sections: visible,
                    sizeClass: resolvedClass,
                    columns: constraints.maxWidth / 2 >=
                            AppSpacings.scale(
                              DeviceDetailLayoutMetrics.twoColumnMinWidth,
                            )
                        ? 2
                        : 1,
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

/// The sections of a device detail's list: each a [SectionLabel] and its
/// rows, in one or two columns.
class DeviceSideSections extends StatelessWidget {
  const DeviceSideSections({
    super.key,
    required this.sections,
    this.columns = 1,
    this.sizeClass,
  });

  final List<DeviceSideSection> sections;
  final int columns;
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final gap = AppSpacings.scale(
      DeviceDetailLayoutMetrics.rowGapFor(resolvedClass),
    );

    Widget grid(List<Widget> rows) {
      if (columns < 2) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: gap,
          children: rows,
        );
      }

      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: gap,
        children: [
          for (var i = 0; i < rows.length; i += columns)
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: gap,
              children: [
                for (var j = i; j < i + columns; j++)
                  Expanded(
                    child: j < rows.length ? rows[j] : const SizedBox.shrink(),
                  ),
              ],
            ),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.scale(DeviceLayoutMetrics.padFor(resolvedClass)),
      children: [
        for (final section in sections)
          if (section.rows.isNotEmpty)
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              spacing: gap,
              children: [
                SectionLabel(label: section.label),
                grid(section.rows),
              ],
            ),
      ],
    );
  }
}
