// The Energy view (docs/display-ui-design-spec.md §4, §6; design canvas
// "7 · Media, Sensors, Energy"): one presentational widget for the room's
// Energy domain view and the standalone whole-home Energy screen.
//
// - Header: the Energy icon tile, the title and a state line ("4.82 kWh
//   used", "1.28 kWh exported", "Loading this week", "No data for today").
// - Consumption card: "Used today", the numeral and, with production, the
//   Produced and Net rows; the comparison with the previous period last.
// - Chart card: the Today / Week / Month picker over the bars, so it stays
//   in place while a range reloads; used bars solid, produced outlined.
// - Top consumers: a row under the consumption card; a sheet in portrait,
//   a drawer in landscape.
// - Square: no picker or rows; the range moves to a header chip and the top
//   consumers to a header button, so the chart keeps its height.
//
// The callers own the data: this widget only draws it.

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_item_drawer.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_item_sheet.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_breakdown.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_timeseries.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_consumer_tile.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:fastybird_smart_panel/modules/energy/utils/energy_format.dart';

// =============================================================================
// METRICS
// =============================================================================

/// The Energy view's sizes per class, in design px (scale them with
/// `AppSpacings.scale`). Compact, Regular and Expanded follow the short side
/// (spec §4); the square is Compact with its own numeral and card padding.
class EnergyViewMetrics {
  EnergyViewMetrics._();

  static double _byClass(
    ScreenSizeClass sizeClass,
    double compact,
    double regular,
    double expanded,
  ) => switch (sizeClass) {
    ScreenSizeClass.compact => compact,
    ScreenSizeClass.regular => regular,
    ScreenSizeClass.expanded => expanded,
  };

  /// Page padding and the gap between the two columns: 6 / 8 / 12.
  static double padFor(ScreenSizeClass c) => _byClass(c, 6, 8, 12);

  /// The gap inside a column and a card: 4, 6 from Regular.
  static double gapFor(ScreenSizeClass c) => _byClass(c, 4, 6, 6);

  /// The Top consumers row: 36 / 44 / 52.
  static double rowHeightFor(ScreenSizeClass c) => _byClass(c, 36, 44, 52);

  /// The cards' padding: 6 on the square, then 8 / 12 / 16.
  static double cardPaddingFor(ScreenSizeClass c, {required bool square}) =>
      square ? 6 : _byClass(c, 8, 12, 16);

  /// The consumption numeral: 34 on the square, then 40 / 56 / 88.
  static double numeralFor(ScreenSizeClass c, {required bool square}) =>
      square ? 34 : _byClass(c, 40, 56, 88);

  /// A Produced, Net or comparison row: 22 / 28 / 36.
  static double statHeightFor(ScreenSizeClass c) => _byClass(c, 22, 28, 36);

  /// The gap between two bars: 2 / 4 / 6.
  static double barGapFor(ScreenSizeClass c) => _byClass(c, 2, 4, 6);

  /// The gap between a used and a produced bar of one slot.
  static const double barPairGap = 1;

  static const double barRadius = 2;

  /// The x labels' row and the legend's row.
  static const double axisHeight = 12;
  static const double legendHeight = 14;
  static const double legendSwatch = 10;
  static const double legendGap = 12;

  /// The no-data icon: 16 / 20 / 28.
  static double emptyIconFor(ScreenSizeClass c) => _byClass(c, 16, 20, 28);

  /// The no-data message's widest line.
  static const double emptyMessageMaxWidth = 240;

  /// The header range chip on the square.
  static const double chipHeight = 36;
  static const double chipChevron = 12;

  /// The Top consumers row's chevron.
  static const double rowChevron = 14;

  /// The skeleton's rows and the share of the width the last one takes.
  static const double skeletonRow = 36;
  static const double skeletonLastShare = 0.6;

  /// In landscape the consumption column takes two parts, the chart three.
  static const int usageFlex = 2;
  static const int chartFlex = 3;

  /// Top consumers fetched per range.
  static const int breakdownLimit = 10;
}

// =============================================================================
// DATA
// =============================================================================

/// One range's energy data, as fetched.
class EnergyViewData {
  const EnergyViewData({
    required this.range,
    this.summary,
    this.timeseries,
    this.breakdown,
  });

  /// The range these numbers belong to; while another range loads the view
  /// keeps showing them, labelled with this one.
  final EnergyRange range;
  final EnergySummary? summary;
  final EnergyTimeseries? timeseries;
  final EnergyBreakdown? breakdown;

  bool get hasProduction => summary?.hasProduction ?? false;

  bool get hasTopConsumers => breakdown?.isNotEmpty ?? false;

  bool get _hasReadings =>
      timeseries?.points.any(
        (p) =>
            p.consumption > 0 ||
            p.production > 0 ||
            p.gridImport > 0 ||
            p.gridExport > 0,
      ) ??
      false;

  /// The period before had readings, so a meter is there and a zero range is
  /// a real 0 kWh. The gateway drops zero deltas and zero-fills the
  /// timeseries, so this is the only sign of a meter in an all-zero range.
  bool get _hasMeterHistory =>
      summary?.previousConsumption != null ||
      summary?.previousProduction != null;

  /// Only production or grid meters reported in the range: the gateway sends
  /// 0 for consumption, but no meter measured it, and neither can stand in
  /// for it (a battery or the grid sits between the two). A consumption meter
  /// that read in the period before is there, so its 0 is a real 0 kWh.
  bool get consumptionUnknown {
    final s = summary;

    return s != null &&
        s.consumption == 0 &&
        s.previousConsumption == null &&
        (s.hasProduction ||
            (s.hasGridMetrics && (s.gridImport > 0 || s.gridExport > 0)));
  }

  /// No meter has reported for the range: the calm resting state.
  bool get isEmpty =>
      summary == null ||
      (summary!.consumption == 0 &&
          !summary!.hasProduction &&
          !summary!.hasGridMetrics &&
          !_hasReadings &&
          !_hasMeterHistory);
}

/// What the view shows under its header.
enum EnergyViewStatus {
  /// The first load: the skeleton.
  loading,

  /// The data, or the no-data resting state.
  ready,

  /// The load failed: the error card with Try again.
  failed,
}

// =============================================================================
// COPY
// =============================================================================

String energyRangeLabel(AppLocalizations l, EnergyRange range) =>
    switch (range) {
      EnergyRange.today => l.energy_range_today,
      EnergyRange.week => l.energy_range_week,
      EnergyRange.month => l.energy_range_month,
    };

String _usedLabel(AppLocalizations l, EnergyRange range) => switch (range) {
  EnergyRange.today => l.energy_used_today,
  EnergyRange.week => l.energy_used_week,
  EnergyRange.month => l.energy_used_month,
};

String _loadingLabel(AppLocalizations l, EnergyRange range) => switch (range) {
  EnergyRange.today => l.energy_loading_today,
  EnergyRange.week => l.energy_loading_week,
  EnergyRange.month => l.energy_loading_month,
};

String _noDataLabel(AppLocalizations l, EnergyRange range) => switch (range) {
  EnergyRange.today => l.energy_no_data_today,
  EnergyRange.week => l.energy_no_data_week,
  EnergyRange.month => l.energy_no_data_month,
};

String _comparisonLabel(AppLocalizations l, EnergyRange range) =>
    switch (range) {
      EnergyRange.today => l.energy_comparison_vs_yesterday,
      EnergyRange.week => l.energy_comparison_vs_last_week,
      EnergyRange.month => l.energy_comparison_vs_last_month,
    };

String _energy(double kWh) {
  final scaled = formatEnergyScaled(kWh);
  return '${scaled.value} ${scaled.unit}';
}

/// What crossed the grid when grid meters report ("1.28 kWh exported",
/// "0.90 kWh imported"); otherwise the production balance ("1.28 kWh
/// surplus", "0.90 kWh deficit"), since used minus produced is not the grid
/// exchange once a battery is in the loop. The grid line shows whenever the
/// grid meters report, production or not; the balance needs production and
/// a measured use.
String? _netLine(AppLocalizations l, EnergyViewData data) {
  final summary = data.summary!;
  if (summary.hasGridMetrics) {
    final grid = summary.netGrid;
    if (grid == 0) return _energy(0);

    return grid < 0
        ? l.energy_net_exported(_energy(grid.abs()))
        : l.energy_net_imported(_energy(grid));
  }

  final net = summary.net;
  if (!summary.hasProduction || net == null || data.consumptionUnknown) {
    return null;
  }
  if (net == 0) return _energy(0);

  return net < 0
      ? l.energy_net_surplus(_energy(net.abs()))
      : l.energy_net_deficit(_energy(net));
}

/// The header's state line for [status], with [data] when there is some.
String energyStateLine(
  AppLocalizations l, {
  required EnergyViewStatus status,
  required EnergyRange selectedRange,
  required bool reloading,
  EnergyViewData? data,
}) {
  if (status == EnergyViewStatus.loading) return l.state_loading;
  if (status == EnergyViewStatus.failed) return l.energy_state_failed;
  if (reloading || data == null) return _loadingLabel(l, selectedRange);
  if (data.isEmpty) return _noDataLabel(l, data.range);

  return _netLine(l, data) ??
      l.energy_state_used(
        data.consumptionUnknown
            ? '– ${l.energy_unit_kwh}'
            : _energy(data.summary!.consumption),
      );
}

// =============================================================================
// ENERGY VIEW
// =============================================================================

/// The Energy page: header and body for [status].
class EnergyView extends StatelessWidget {
  const EnergyView({
    super.key,
    required this.title,
    required this.status,
    required this.selectedRange,
    required this.onRangeChanged,
    required this.onRetry,
    this.data,
    this.reloading = false,
    this.onBack,
    this.sizeClass,
    this.orientation,
    this.square,
  });

  final String title;
  final EnergyViewStatus status;

  /// The range the picker shows; the data may still be another one's.
  final EnergyRange selectedRange;
  final ValueChanged<EnergyRange> onRangeChanged;
  final VoidCallback onRetry;

  /// The last data; with [reloading] it greys out until the new range lands.
  final EnergyViewData? data;
  final bool reloading;

  /// Shows the back button (a pushed page).
  final VoidCallback? onBack;

  /// Overrides for tests and the gallery; default to the screen's.
  final ScreenSizeClass? sizeClass;
  final Orientation? orientation;
  final bool? square;

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final resolvedClass = sizeClass ?? screen.sizeClass;
    final landscape =
        (orientation ?? screen.orientation) == Orientation.landscape;
    final isSquare = square ?? screen.isSquare;
    final pad = AppSpacings.scale(EnergyViewMetrics.padFor(resolvedClass));
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;

    final ready = status == EnergyViewStatus.ready && data != null;
    final greyed = ready && reloading;

    final Widget body = switch (status) {
      EnergyViewStatus.loading => _EnergySkeleton(sizeClass: resolvedClass),
      EnergyViewStatus.failed => _EnergyErrorCard(
        onRetry: onRetry,
        sizeClass: resolvedClass,
      ),
      EnergyViewStatus.ready when data == null => _EnergySkeleton(
        sizeClass: resolvedClass,
      ),
      EnergyViewStatus.ready => _EnergyBody(
        data: data!,
        selectedRange: selectedRange,
        reloading: greyed,
        onRangeChanged: onRangeChanged,
        sizeClass: resolvedClass,
        landscape: landscape && !isSquare,
        square: isSquare,
      ),
    };

    final trailing = isSquare
        ? Row(
            mainAxisSize: MainAxisSize.min,
            spacing: AppSpacings.scale(PageHeaderMetrics.gap),
            children: [
              EnergyRangeChip(range: selectedRange, onChanged: onRangeChanged),
              if (ready && data!.hasTopConsumers)
                HeaderIconButton(
                  icon: MdiIcons.podium,
                  semanticLabel: localizations.energy_top_consumers,
                  onTap: () => showEnergyTopConsumers(
                    context,
                    data!.breakdown!,
                    range: data!.range,
                    landscape: landscape,
                  ),
                ),
            ],
          )
        : null;

    return Scaffold(
      backgroundColor: theme.neutrals.surfacePage,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            PageHeader(
              title: title,
              subtitle: energyStateLine(
                localizations,
                status: status,
                selectedRange: selectedRange,
                reloading: reloading,
                data: data,
              ),
              subtitleColor: status == EnergyViewStatus.failed
                  ? theme.status(AppStatus.warning).text
                  : null,
              leading: HeaderMainIcon(
                icon: MdiIcons.flashOutline,
                color: ThemeColors.energy,
              ),
              onBack: onBack,
              trailing: trailing,
              sizeClass: resolvedClass,
            ),
            Expanded(
              child: Padding(
                padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
                child: body,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// =============================================================================
// BODY
// =============================================================================

class _EnergyBody extends StatelessWidget {
  const _EnergyBody({
    required this.data,
    required this.selectedRange,
    required this.reloading,
    required this.onRangeChanged,
    required this.sizeClass,
    required this.landscape,
    required this.square,
  });

  final EnergyViewData data;
  final EnergyRange selectedRange;
  final bool reloading;
  final ValueChanged<EnergyRange> onRangeChanged;
  final ScreenSizeClass sizeClass;
  final bool landscape;
  final bool square;

  @override
  Widget build(BuildContext context) {
    final pad = AppSpacings.scale(EnergyViewMetrics.padFor(sizeClass));
    final gap = AppSpacings.scale(EnergyViewMetrics.gapFor(sizeClass));
    final showTopConsumers = !square && !data.isEmpty && data.hasTopConsumers;

    final usage = EnergyUsageCard(
      data: data,
      reloading: reloading,
      sizeClass: sizeClass,
      square: square,
      fill: landscape,
    );
    final topConsumers = showTopConsumers
        ? EnergyTopConsumersRow(
            onTap: () => showEnergyTopConsumers(
              context,
              data.breakdown!,
              range: data.range,
              landscape: landscape,
            ),
            sizeClass: sizeClass,
          )
        : null;
    final chart = EnergyChartCard(
      data: data,
      selectedRange: selectedRange,
      reloading: reloading,
      onRangeChanged: onRangeChanged,
      sizeClass: sizeClass,
      square: square,
    );

    if (landscape) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: pad,
        children: [
          Expanded(
            flex: EnergyViewMetrics.usageFlex,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: gap,
              children: [
                Expanded(child: usage),
                ?topConsumers,
              ],
            ),
          ),
          Expanded(flex: EnergyViewMetrics.chartFlex, child: chart),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: pad,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: gap,
          children: [usage, ?topConsumers],
        ),
        Expanded(child: chart),
      ],
    );
  }
}

// =============================================================================
// CONSUMPTION CARD
// =============================================================================

/// "Used today", the numeral and the Produced, Net and comparison rows. The
/// rows that do not fit the card's height drop, the comparison first.
class EnergyUsageCard extends StatelessWidget {
  const EnergyUsageCard({
    super.key,
    required this.data,
    required this.sizeClass,
    this.reloading = false,
    this.square = false,
    this.fill = false,
  });

  final EnergyViewData data;
  final ScreenSizeClass sizeClass;

  /// Greys the numeral while another range loads.
  final bool reloading;
  final bool square;

  /// Takes the height it is given (landscape) instead of its own.
  final bool fill;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final localizations = AppLocalizations.of(context)!;
    final summary = data.isEmpty ? null : data.summary;
    final padding = AppSpacings.scale(
      EnergyViewMetrics.cardPaddingFor(sizeClass, square: square),
    );
    final used = _usedLabel(localizations, data.range);
    // "–" when nothing measured the use, rather than a made-up 0 kWh.
    final scaled = summary == null || data.consumptionUnknown
        ? null
        : formatEnergyScaled(summary.consumption);
    final numeralSize = AppSpacings.scale(
      EnergyViewMetrics.numeralFor(sizeClass, square: square),
    );
    // Sized from the card, not the type scale (spec §3); the unit is 0.4.
    final unitSize = numeralSize * 0.4;

    final label = Text(
      used,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(
        fontSize: sizeClass == ScreenSizeClass.expanded
            ? AppFontSize.small
            : AppFontSize.extraSmall,
        fontWeight: FontWeight.w500,
        color: neutrals.textSecondary,
      ),
    );

    final numeral = FittedBox(
      fit: BoxFit.scaleDown,
      alignment: AlignmentDirectional.centerStart,
      child: Text.rich(
        TextSpan(
          text: scaled?.value ?? '–',
          style: TextStyle(
            fontFamily: AppNumeralFont.family,
            fontSize: numeralSize,
            fontWeight: AppNumeralFont.display,
            height: 0.95,
            color: reloading ? neutrals.textSecondary : neutrals.textPrimary,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
          children: [
            TextSpan(
              text: ' ${scaled?.unit ?? localizations.energy_unit_kwh}',
              style: TextStyle(
                fontSize: unitSize,
                fontWeight: FontWeight.w400,
                color: neutrals.textSecondary,
              ),
            ),
          ],
        ),
        maxLines: 1,
      ),
    );

    // The square: one line under the numeral instead of the rows.
    if (square) {
      final net = summary == null ? null : _netLine(localizations, data);
      final line = net == null ? used : '$used · $net';

      return BaseCard(
        padding: EdgeInsets.all(padding),
        sizeClass: sizeClass,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          spacing: AppSpacings.scale(2),
          children: [
            numeral,
            if (summary != null)
              Text(
                line,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: AppFontSize.extraSmall,
                  color: neutrals.textSecondary,
                ),
              ),
          ],
        ),
      );
    }

    final rows = <(String, String)>[
      if (summary != null && summary.hasProduction)
        (localizations.energy_produced, _energy(summary.production!)),
      if (summary != null)
        if (_netLine(localizations, data) case final net?)
          (localizations.energy_net, net),
      if (summary?.consumptionChangePercent case final change?)
        (
          _comparisonLabel(localizations, data.range),
          change.abs() < 0.5
              ? localizations.energy_comparison_same_short
              : '${change > 0 ? '+' : '−'}${NumberUtils.formatDecimal(change.abs(), decimalPlaces: 1)} %',
        ),
    ];

    final rowHeight = AppSpacings.scale(
      EnergyViewMetrics.statHeightFor(sizeClass),
    );
    final rowGap = AppSpacings.scale(2);

    Widget content(int rowCount) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisAlignment: MainAxisAlignment.center,
      mainAxisSize: MainAxisSize.min,
      spacing: rowGap,
      children: [
        label,
        numeral,
        for (final row in rows.take(rowCount))
          _EnergyStatRow(
            label: row.$1,
            value: row.$2,
            height: rowHeight,
            sizeClass: sizeClass,
          ),
      ],
    );

    return BaseCard(
      padding: EdgeInsets.all(padding),
      sizeClass: sizeClass,
      child: fill
          ? LayoutBuilder(
              builder: (context, constraints) {
                // Keep the rows that fit; the label and the numeral always
                // stay (the numeral scales down when even they do not).
                final labelHeight = AppFontSize.small * 1.4;
                final base = labelHeight + numeralSize * 0.95 + rowGap;
                final spare = constraints.maxHeight - base;
                final fits = spare <= 0
                    ? 0
                    : math.min(
                        rows.length,
                        (spare / (rowHeight + rowGap)).floor(),
                      );

                return ClipRect(child: Center(child: content(fits)));
              },
            )
          : content(rows.length),
    );
  }
}

class _EnergyStatRow extends StatelessWidget {
  const _EnergyStatRow({
    required this.label,
    required this.value,
    required this.height,
    required this.sizeClass,
  });

  final String label;
  final String value;
  final double height;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final fontSize = switch (sizeClass) {
      ScreenSizeClass.compact => AppFontSize.extraSmall,
      ScreenSizeClass.regular => AppFontSize.small,
      ScreenSizeClass.expanded => AppFontSize.base,
    };

    return Container(
      height: height,
      decoration: BoxDecoration(
        border: Border(
          top: BorderSide(
            color: neutrals.borderLight,
            width: AppSpacings.scale(1),
          ),
        ),
      ),
      // The label keeps two parts of the width and the value three, so a
      // long net line ellipsizes instead of pushing the label out.
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        spacing: AppSpacings.scale(6),
        children: [
          Flexible(
            flex: 2,
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: fontSize,
                color: neutrals.textSecondary,
              ),
            ),
          ),
          Flexible(
            flex: 3,
            child: Text(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.end,
              style: TextStyle(
                fontSize: fontSize,
                fontWeight: FontWeight.w500,
                color: neutrals.textPrimary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

// =============================================================================
// TOP CONSUMERS
// =============================================================================

/// "Top consumers ›": opens the list.
class EnergyTopConsumersRow extends StatelessWidget {
  const EnergyTopConsumersRow({
    super.key,
    required this.onTap,
    required this.sizeClass,
  });

  final VoidCallback onTap;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final localizations = AppLocalizations.of(context)!;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppBorderRadius.base),
      side: BorderSide(
        color: neutrals.borderLight,
        width: AppSpacings.scale(1),
      ),
    );

    return Semantics(
      button: true,
      child: SizedBox(
        height: AppSpacings.scale(EnergyViewMetrics.rowHeightFor(sizeClass)),
        child: Material(
          color: neutrals.surfaceCard,
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            customBorder: shape,
            child: Padding(
              padding: EdgeInsetsDirectional.only(
                start: AppSpacings.scale(10),
                end: AppSpacings.scale(8),
              ),
              child: Row(
                spacing: AppSpacings.scale(6),
                children: [
                  Expanded(
                    child: Text(
                      localizations.energy_top_consumers,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: AppFontSize.small,
                        fontWeight: FontWeight.w500,
                        color: neutrals.textPrimary,
                      ),
                    ),
                  ),
                  Icon(
                    MdiIcons.chevronRight,
                    size: AppSpacings.scale(EnergyViewMetrics.rowChevron),
                    color: neutrals.textPrimary,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The top consumers: a sheet in portrait, a drawer in landscape.
/// The list names the [range] it belongs to: while another range loads, the
/// row still opens the old list, and an open list stays as it was.
void showEnergyTopConsumers(
  BuildContext context,
  EnergyBreakdown breakdown, {
  required EnergyRange range,
  required bool landscape,
}) {
  if (breakdown.isEmpty) return;

  final localizations = AppLocalizations.of(context)!;
  final rangeLabel = energyRangeLabel(localizations, range);
  final devices = breakdown.devices;
  final maxConsumption = devices
      .map((d) => d.consumption)
      .reduce((a, b) => a > b ? a : b);

  Widget item(BuildContext context, int index) => EnergyConsumerTile(
    device: devices[index],
    maxConsumption: maxConsumption,
  );

  if (landscape) {
    DeckItemDrawer.showItemDrawer(
      context,
      title: localizations.energy_top_consumers,
      subtitle: rangeLabel,
      icon: MdiIcons.podium,
      itemCount: devices.length,
      itemBuilder: item,
    );
  } else {
    DeckItemSheet.showItemSheet(
      context,
      title: localizations.energy_top_consumers,
      subtitle: rangeLabel,
      icon: MdiIcons.podium,
      itemCount: devices.length,
      itemBuilder: item,
    );
  }
}

// =============================================================================
// CHART CARD
// =============================================================================

/// The range picker over the chart, or over "No energy data yet".
class EnergyChartCard extends StatelessWidget {
  const EnergyChartCard({
    super.key,
    required this.data,
    required this.selectedRange,
    required this.onRangeChanged,
    required this.sizeClass,
    this.reloading = false,
    this.square = false,
  });

  final EnergyViewData data;
  final EnergyRange selectedRange;
  final ValueChanged<EnergyRange> onRangeChanged;
  final ScreenSizeClass sizeClass;
  final bool reloading;

  /// No picker: the range is a header chip.
  final bool square;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final padding = AppSpacings.scale(
      EnergyViewMetrics.cardPaddingFor(sizeClass, square: square),
    );
    final gap = AppSpacings.scale(EnergyViewMetrics.gapFor(sizeClass));
    final timeseries = data.timeseries;

    return BaseCard(
      padding: EdgeInsets.all(padding),
      sizeClass: sizeClass,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: gap,
        children: [
          if (!square)
            ModeSelector<EnergyRange>(
              modes: [
                for (final range in EnergyRange.values)
                  ModeOption(
                    value: range,
                    icon: MdiIcons.calendar,
                    label: energyRangeLabel(localizations, range),
                  ),
              ],
              selectedValue: selectedRange,
              onChanged: (range) {
                if (range != selectedRange) onRangeChanged(range);
              },
              color: ThemeColors.energy,
              showIcon: false,
              minButtonWidth: ModeSelector.minSegmentWidth,
              minButtonHeight: ModeSelector.segmentHeight,
              state: reloading ? ControlState.pending : ControlState.idle,
            ),
          Expanded(
            child: data.isEmpty || timeseries == null || timeseries.isEmpty
                ? _EnergyNoData(sizeClass: sizeClass)
                : EnergyBarChart(
                    timeseries: timeseries,
                    range: data.range,
                    reloading: reloading,
                    sizeClass: sizeClass,
                    legend: sizeClass != ScreenSizeClass.compact,
                    usedKnown: !data.consumptionUnknown,
                  ),
          ),
        ],
      ),
    );
  }
}

class _EnergyNoData extends StatelessWidget {
  const _EnergyNoData({required this.sizeClass});

  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final localizations = AppLocalizations.of(context)!;

    return LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: constraints.maxHeight),
          child: Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              spacing: AppSpacings.scale(4),
              children: [
                Icon(
                  MdiIcons.flashOutline,
                  size: AppSpacings.scale(
                    EnergyViewMetrics.emptyIconFor(sizeClass),
                  ),
                  color: neutrals.textSecondary,
                ),
                Text(
                  localizations.energy_no_data_title,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: sizeClass == ScreenSizeClass.expanded
                        ? AppFontSize.base
                        : AppFontSize.small,
                    fontWeight: FontWeight.w500,
                    color: neutrals.textPrimary,
                  ),
                ),
                ConstrainedBox(
                  constraints: BoxConstraints(
                    maxWidth: AppSpacings.scale(
                      EnergyViewMetrics.emptyMessageMaxWidth,
                    ),
                  ),
                  child: Text(
                    localizations.energy_no_data_message,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: AppFontSize.extraSmall,
                      height: 1.4,
                      color: neutrals.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// =============================================================================
// BAR CHART
// =============================================================================

/// Used energy as solid bars, produced energy as outlined lighter ones, on
/// dashed lines at the top value and half of it.
class EnergyBarChart extends StatelessWidget {
  const EnergyBarChart({
    super.key,
    required this.timeseries,
    required this.range,
    required this.sizeClass,
    this.reloading = false,
    this.legend = false,
    this.usedKnown = true,
  });

  final EnergyTimeseries timeseries;

  /// The range the points belong to; picks the x labels.
  final EnergyRange range;
  final ScreenSizeClass sizeClass;

  /// The bars turn grey while another range loads.
  final bool reloading;

  /// Room for a legend under the axis, shown with production. Grid bars
  /// standing in for usage are named whatever this says.
  final bool legend;

  /// Whether a meter measured the use; the legend names only bars that are.
  final bool usedKnown;

  /// The top of the scale: the largest value rounded up to 1, 2, 2.5 or 5
  /// times a power of ten.
  static double scaleMax(double value) {
    if (value <= 0) return 1;
    final magnitude = math
        .pow(10, (math.log(value) / math.ln10).floor())
        .toDouble();
    for (final step in const [1.0, 2.0, 2.5, 5.0, 10.0]) {
      if (value <= step * magnitude + 1e-9) return step * magnitude;
    }
    return 10 * magnitude;
  }

  /// The divisor and unit a scale value of [kWh] reads in.
  static (double, String) scaleUnit(double kWh) {
    for (final (factor, unit) in const [
      (1e9, 'TWh'),
      (1e6, 'GWh'),
      (1e3, 'MWh'),
    ]) {
      if (kWh.abs() >= factor) return (factor, unit);
    }
    return (1, 'kWh');
  }

  /// The decimals a scale value needs to read exactly: one at least under
  /// ten ("1.0", "0.5", "2.5"), up to three ("0.125").
  static int scaleDecimals(double value) {
    for (var d = value < 10 ? 1 : 0; d < 3; d++) {
      final shifted = value * math.pow(10, d);
      if ((shifted - shifted.round()).abs() < 1e-6) return d;
    }
    return 3;
  }

  /// The x label under the point at [timestamp], or null to leave the slot
  /// empty. The gateway sends UTC.
  ///
  /// Today's hour buckets read in the panel's own time, every sixth hour. A
  /// zone with a half-hour offset puts every bucket at :30, so the minutes
  /// show then ("6:30"); Today asks for 1 h buckets, one per hour.
  ///
  /// Day buckets start at the gateway's midnight. Read 12 h later in UTC,
  /// that is the gateway's own calendar day for any gateway zone from UTC−11
  /// to UTC+12, whatever the panel's zone.
  ///
  /// [utcOffset] is the panel's offset at [timestamp]; tests pass one so the
  /// conversion runs the same way on a runner set to UTC.
  static String? axisLabel(
    AppLocalizations l,
    EnergyRange range,
    DateTime timestamp, {
    Duration? utcOffset,
  }) {
    final utc = timestamp.toUtc();
    final local = utc.add(utcOffset ?? timestamp.toLocal().timeZoneOffset);
    final day = utc.add(const Duration(hours: 12));
    final minutes = local.minute.toString().padLeft(2, '0');

    return switch (range) {
      EnergyRange.today =>
        local.hour % 6 != 0
            ? null
            : local.minute == 0
            ? '${local.hour}'
            : '${local.hour}:$minutes',
      EnergyRange.week => getShortDayName(l, day.weekday),
      EnergyRange.month =>
        day.day == 1 || day.day % 5 == 0 ? '${day.day}' : null,
    };
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final family = theme.domain(ThemeColors.energy);
    final localizations = AppLocalizations.of(context)!;
    final points = timeseries.points;
    // With only grid meters, the grid import and export are the bars, so
    // the chart matches the "imported" header instead of lying flat.
    final gridOnly =
        !points.any((p) => p.consumption > 0 || p.production > 0) &&
        points.any((p) => p.gridImport > 0 || p.gridExport > 0);
    double first(EnergyTimeseriesPoint p) =>
        gridOnly ? p.gridImport : p.consumption;
    double second(EnergyTimeseriesPoint p) =>
        gridOnly ? p.gridExport : p.production;
    final hasSecond = points.any((p) => second(p) > 0);

    var peak = 0.0;
    for (final p in points) {
      peak = math.max(peak, first(p));
      if (hasSecond) peak = math.max(peak, second(p));
    }
    final top = scaleMax(peak);
    // Both labels in the top value's unit: "1.0 kWh" and "0.5".
    final (divisor, unit) = scaleUnit(top);
    final topLabel =
        '${NumberUtils.formatDecimal(top / divisor, decimalPlaces: scaleDecimals(top / divisor))} $unit';
    final halfLabel = NumberUtils.formatDecimal(
      top / 2 / divisor,
      decimalPlaces: scaleDecimals(top / 2 / divisor),
    );

    // While another range loads, both series grey out: they are equally old.
    final usedColor = reloading ? neutrals.fillBase : family.base;
    final producedColor = reloading ? neutrals.fillLight : family.soft;
    final producedOutline = reloading ? neutrals.borderBase : family.base;
    final radius = BorderRadius.vertical(
      top: Radius.circular(AppSpacings.scale(EnergyViewMetrics.barRadius)),
    );
    final line = AppSpacings.scale(1);

    Widget bar(double value, {required bool produced}) => Expanded(
      child: Align(
        alignment: Alignment.bottomCenter,
        child: FractionallySizedBox(
          heightFactor: (value / top).clamp(0.0, 1.0),
          widthFactor: 1,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: produced ? producedColor : usedColor,
              borderRadius: radius,
              border: produced
                  ? Border(
                      top: BorderSide(color: producedOutline, width: line),
                      left: BorderSide(color: producedOutline, width: line),
                      right: BorderSide(color: producedOutline, width: line),
                    )
                  : null,
            ),
          ),
        ),
      ),
    );

    final valueLabelStyle = TextStyle(
      fontSize: AppFontSize.extraSmall,
      color: neutrals.textSecondary,
      fontFeatures: const [FontFeature.tabularFigures()],
    );

    Widget valueLabel(String text) => DecoratedBox(
      decoration: BoxDecoration(
        color: neutrals.surfaceCard,
        borderRadius: BorderRadius.circular(AppSpacings.scale(3)),
      ),
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: AppSpacings.scale(3)),
        child: Text(text, style: valueLabelStyle),
      ),
    );

    final chart = Semantics(
      container: true,
      label: localizations.energy_chart_title,
      child: ExcludeSemantics(
        child: DecoratedBox(
          decoration: BoxDecoration(
            border: Border(
              bottom: BorderSide(color: neutrals.borderBase, width: line),
            ),
          ),
          child: CustomPaint(
            painter: _EnergyGridPainter(
              color: neutrals.borderBase,
              strokeWidth: line,
              dash: AppSpacings.scale(3),
            ),
            child: Stack(
              children: [
                Positioned.fill(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: AppSpacings.scale(
                      EnergyViewMetrics.barGapFor(sizeClass),
                    ),
                    children: [
                      for (final p in points)
                        Expanded(
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            spacing: hasSecond
                                ? AppSpacings.scale(
                                    EnergyViewMetrics.barPairGap,
                                  )
                                : 0,
                            children: [
                              bar(first(p), produced: false),
                              if (hasSecond) bar(second(p), produced: true),
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
                PositionedDirectional(
                  start: 0,
                  top: AppSpacings.scale(2),
                  child: valueLabel(topLabel),
                ),
                Positioned.fill(
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Padding(
                      padding: EdgeInsets.only(
                        top: AppSpacings.scale(2) + valueLabelStyle.fontSize!,
                      ),
                      child: valueLabel(halfLabel),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    final axis = ExcludeSemantics(
      child: SizedBox(
        height: AppSpacings.scale(EnergyViewMetrics.axisHeight),
        child: Row(
          spacing: AppSpacings.scale(EnergyViewMetrics.barGapFor(sizeClass)),
          children: [
            for (final p in points)
              Expanded(
                child: OverflowBox(
                  maxWidth: double.infinity,
                  child: Text(
                    axisLabel(localizations, range, p.timestamp) ?? '',
                    maxLines: 1,
                    softWrap: false,
                    style: valueLabelStyle.copyWith(height: 1.1),
                  ),
                ),
              ),
          ],
        ),
      ),
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.scale(EnergyViewMetrics.gapFor(sizeClass)),
      children: [
        Expanded(child: chart),
        axis,
        // Grid bars always carry their names, even where a legend is
        // otherwise left out: unnamed, they read as usage.
        if (gridOnly || (legend && hasSecond))
          _EnergyLegend(
            used: family.base,
            produced: family.soft,
            outline: family.base,
            firstLabel: gridOnly
                ? localizations.energy_legend_imported
                : usedKnown
                ? localizations.energy_legend_used
                : null,
            secondLabel: !hasSecond
                ? null
                : gridOnly
                ? localizations.energy_legend_exported
                : localizations.energy_produced,
          ),
      ],
    );
  }
}

/// The dashed lines at the top value and half of it.
class _EnergyGridPainter extends CustomPainter {
  _EnergyGridPainter({
    required this.color,
    required this.strokeWidth,
    required this.dash,
  });

  final Color color;
  final double strokeWidth;
  final double dash;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = strokeWidth;

    for (final y in [strokeWidth / 2, size.height / 2]) {
      for (var x = 0.0; x < size.width; x += dash * 2) {
        canvas.drawLine(
          Offset(x, y),
          Offset(math.min(x + dash, size.width), y),
          paint,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_EnergyGridPainter oldDelegate) =>
      oldDelegate.color != color ||
      oldDelegate.strokeWidth != strokeWidth ||
      oldDelegate.dash != dash;
}

class _EnergyLegend extends StatelessWidget {
  const _EnergyLegend({
    required this.used,
    required this.produced,
    required this.outline,
    this.firstLabel,
    this.secondLabel,
  });

  final Color used;
  final Color produced;
  final Color outline;

  /// The solid bars: used, or imported when only grid meters report; null
  /// when there are none.
  final String? firstLabel;

  /// The outlined bars: produced, or exported; null when there are none.
  final String? secondLabel;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final swatch = AppSpacings.scale(EnergyViewMetrics.legendSwatch);
    final style = TextStyle(
      fontSize: AppFontSize.extraSmall,
      color: neutrals.textSecondary,
    );

    Widget item(String label, BoxDecoration decoration) => Row(
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.scale(4),
      children: [
        Container(width: swatch, height: swatch, decoration: decoration),
        Flexible(
          child: Text(
            label,
            style: style,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );

    final radius = BorderRadius.circular(AppSpacings.scale(2));

    return SizedBox(
      height: AppSpacings.scale(EnergyViewMetrics.legendHeight),
      child: Row(
        spacing: AppSpacings.scale(EnergyViewMetrics.legendGap),
        children: [
          if (firstLabel case final label?)
            Flexible(
              child: item(
                label,
                BoxDecoration(color: used, borderRadius: radius),
              ),
            ),
          if (secondLabel case final label?)
            Flexible(
              child: item(
                label,
                BoxDecoration(
                  color: produced,
                  borderRadius: radius,
                  border: Border.all(
                    color: outline,
                    width: AppSpacings.scale(1),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

// =============================================================================
// RANGE CHIP (SQUARE)
// =============================================================================

/// The square's range button in the header: "Today ⌄" on the energy tint;
/// opens the range list.
class EnergyRangeChip extends StatelessWidget {
  const EnergyRangeChip({
    super.key,
    required this.range,
    required this.onChanged,
  });

  final EnergyRange range;
  final ValueChanged<EnergyRange> onChanged;

  Future<void> _pick(BuildContext context) async {
    final localizations = AppLocalizations.of(context)!;
    final picked = await showAppSelectionDialog<EnergyRange>(
      context: context,
      title: localizations.mode_title_energy,
      options: [
        for (final option in EnergyRange.values)
          SelectionOption(
            value: option,
            label: energyRangeLabel(localizations, option),
          ),
      ],
      currentValue: range,
    );
    // The page may have gone while the dialog was open.
    if (!context.mounted) return;
    if (picked != null && picked != range) onChanged(picked);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final family = theme.domain(ThemeColors.energy);
    final localizations = AppLocalizations.of(context)!;
    final label = energyRangeLabel(localizations, range);
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppBorderRadius.base),
      side: BorderSide(color: family.soft, width: AppSpacings.scale(1)),
    );

    return Semantics(
      button: true,
      label: localizations.energy_range_change(label.toLowerCase()),
      excludeSemantics: true,
      onTap: () => _pick(context),
      child: SizedBox(
        height: AppSpacings.scale(EnergyViewMetrics.chipHeight),
        child: Material(
          color: family.soft,
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => _pick(context),
            customBorder: shape,
            child: Padding(
              padding: EdgeInsetsDirectional.only(
                start: AppSpacings.scale(10),
                end: AppSpacings.scale(8),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                spacing: AppSpacings.scale(5),
                children: [
                  Text(
                    label,
                    maxLines: 1,
                    style: TextStyle(
                      fontSize: AppFontSize.small,
                      fontWeight: FontWeight.w500,
                      color: theme.neutrals.textPrimary,
                    ),
                  ),
                  Icon(
                    MdiIcons.chevronDown,
                    size: AppSpacings.scale(EnergyViewMetrics.chipChevron),
                    color: theme.neutrals.textPrimary,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// =============================================================================
// LOADING AND ERROR
// =============================================================================

/// The first load: the chart card's block and three rows (spec §7).
class _EnergySkeleton extends StatelessWidget {
  const _EnergySkeleton({required this.sizeClass});

  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final row = AppSpacings.scale(EnergyViewMetrics.skeletonRow);

    return Semantics(
      container: true,
      liveRegion: true,
      label: localizations.state_loading,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpacings.scale(6),
        children: [
          Expanded(
            child: ExcludeSemantics(
              child: BaseCard(sizeClass: sizeClass, child: const SizedBox()),
            ),
          ),
          SkeletonBlock(height: row),
          SkeletonBlock(height: row),
          FractionallySizedBox(
            alignment: AlignmentDirectional.centerStart,
            widthFactor: EnergyViewMetrics.skeletonLastShare,
            child: SkeletonBlock(height: row),
          ),
        ],
      ),
    );
  }
}

/// The load failed: the state card with Try again (spec §7).
class _EnergyErrorCard extends StatelessWidget {
  const _EnergyErrorCard({required this.onRetry, required this.sizeClass});

  final VoidCallback onRetry;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return BaseCard(
      width: double.infinity,
      sizeClass: sizeClass,
      child: LayoutBuilder(
        builder: (context, constraints) => SingleChildScrollView(
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: constraints.maxHeight),
            child: Center(
              child: StateTemplate(
                state: AppScreenState.error,
                title: localizations.energy_load_failed_title,
                message: localizations.energy_load_failed_message,
                actionLabel: localizations.room_overview_try_again,
                onAction: onRetry,
                sizeClass: sizeClass,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
