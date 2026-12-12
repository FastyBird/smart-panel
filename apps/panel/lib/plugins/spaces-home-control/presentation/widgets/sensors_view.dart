// The Sensors view (docs/display-ui-design-spec.md §4, §6; design canvas
// "7 · Media, Sensors, Energy"): the presentational widget of the room's
// Sensors page.
//
// - Header: the Sensors icon tile and a state line ("8 sensors · all
//   reporting", "1 alert · Leak detected", "8 sensors · 1 not reporting").
// - Alert banner: opens the alerting sensor.
// - Environment summary: the room's averages, up to three cards.
// - Section row: "Sensors" and the category filter.
// - Grid: one card per sensor, value first, name second, trend last. An
//   alert turns the card red; a sensor that stopped reporting turns amber
//   and says since when.
// - Square: no summary and no section row; the filter moves to the header.
//
// The page owns the data (see sensors_view_builder.dart): this widget only
// draws it.

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/section_heading.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';

// =============================================================================
// METRICS
// =============================================================================

/// The Sensors view's sizes per class, in design px (scale them with
/// `AppSpacings.scale`).
class SensorsViewMetrics {
  SensorsViewMetrics._();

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

  /// Page padding: 6 / 8 / 12.
  static double padFor(ScreenSizeClass c) => _byClass(c, 6, 8, 12);

  /// The gap between rows and cards: 4, 6 from Regular.
  static double gapFor(ScreenSizeClass c) => _byClass(c, 4, 6, 6);

  /// A summary card: 40 / 56 / 72.
  static double summaryHeightFor(ScreenSizeClass c) => _byClass(c, 40, 56, 72);
  static double summaryPaddingFor(ScreenSizeClass c) => _byClass(c, 6, 10, 10);
  static double summaryIconFor(ScreenSizeClass c) => _byClass(c, 14, 18, 18);
  static double summaryValueFor(ScreenSizeClass c) => _byClass(c, 16, 22, 28);

  /// A sensor card: 44 / 52 / 64, at least 100 / 150 / 190 wide.
  static double cardHeightFor(ScreenSizeClass c) => _byClass(c, 44, 52, 64);
  static double cardMinWidthFor(ScreenSizeClass c) =>
      _byClass(c, 100, 150, 190);
  static double cardValueFor(ScreenSizeClass c) => _byClass(c, 16, 20, 24);

  static const double cardPadding = 8;
  static const double cardIcon = 16;
  static const double trendIcon = 14;

  /// Between a card's icon, text and trend.
  static const double cardGap = 8;

  /// Between a value and the line under it.
  static const double textGap = 1;

  /// The most of a caption its "3 h ago" may take; the name ellipsizes first.
  static const double noteShare = 0.8;

  /// Narrower than this, a caption is one line that ellipsizes at its end:
  /// the name matters more than the age.
  static const double splitCaptionMinWidth = 64;

  /// The alert banner, the section row and the filter button.
  static const double rowHeight = 36;
  static const double bannerChevron = 14;
  static const double chipChevron = 12;

  static const double skeletonLastShare = 0.6;

  /// Columns of the grid in [width] design px: at least two.
  static int columnsFor(ScreenSizeClass c, double width) =>
      math.max(2, (width / cardMinWidthFor(c)).floor());
}

// =============================================================================
// DATA
// =============================================================================

/// What the view shows under its header.
enum SensorsViewStatus {
  /// The first load: the skeleton.
  loading,

  /// The sensors.
  ready,

  /// The room has no sensors with a role.
  notConfigured,

  /// The load failed: the error card with Try again.
  failed,
}

/// The category filter. [all] is the default.
enum SensorFilter { all, climate, airQuality, safety, presence, energy }

/// What a sensor card says about its sensor.
enum SensorCardState {
  normal,

  /// Offline, without a value, or silent for too long.
  notReporting,

  /// A safety alert; wins over [notReporting].
  alert,
}

enum SensorTrend { rising, falling, stable }

/// One sensor, ready to draw.
@immutable
class SensorCardData {
  const SensorCardData({
    required this.id,
    required this.deviceId,
    required this.filter,
    required this.icon,
    required this.value,
    required this.name,
    this.note,
    this.shortNote,
    this.state = SensorCardState.normal,
    this.offline = false,
    this.alertText,
    this.deviceName = '',
    this.trend,
  });

  /// The channel and the device the card opens.
  final String id;
  final String deviceId;

  /// The category the card belongs to; never [SensorFilter.all].
  final SensorFilter filter;

  final IconData icon;

  /// The reading with its unit ("21.4°", "46 %", "Closed").
  final String value;
  final String name;

  /// Why it does not report: "3 h ago", "Offline", "No data".
  final String? note;

  /// Stands in for [note] on a card that cannot show it and the name whole.
  final String? shortNote;

  final SensorCardState state;

  /// The device is not connected.
  final bool offline;

  /// What the alert is ("Leak detected") and which device raised it.
  final String? alertText;
  final String deviceName;

  /// Null for a state and while the trend is not known.
  final SensorTrend? trend;

  bool get isAlert => state == SensorCardState.alert;
  bool get isNotReporting => state == SensorCardState.notReporting;
}

/// One average of the room.
@immutable
class SensorSummaryData {
  const SensorSummaryData({
    required this.icon,
    required this.value,
    required this.label,
  });

  final IconData icon;
  final String value;
  final String label;
}

// =============================================================================
// COPY
// =============================================================================

String sensorFilterLabel(AppLocalizations l, SensorFilter filter) =>
    switch (filter) {
      SensorFilter.all => l.sensors_domain_all_sensors,
      SensorFilter.climate => l.domain_climate,
      SensorFilter.airQuality => l.sensors_filter_air_quality,
      SensorFilter.safety => l.sensor_category_safety,
      SensorFilter.presence => l.sensors_filter_presence,
      SensorFilter.energy => l.sensor_category_energy,
    };

/// The header's state line for [status] and [sensors].
String sensorsStateLine(
  AppLocalizations l, {
  required SensorsViewStatus status,
  required List<SensorCardData> sensors,
}) {
  switch (status) {
    case SensorsViewStatus.loading:
      return l.state_loading;
    case SensorsViewStatus.failed:
      return l.energy_state_failed;
    case SensorsViewStatus.notConfigured:
      return l.domain_not_configured_subtitle;
    case SensorsViewStatus.ready:
      break;
  }

  final alerts = sensors.where((s) => s.isAlert).toList();
  if (alerts.isNotEmpty) {
    final count = l.sensors_state_alerts(alerts.length);
    final text = alerts.first.alertText;

    return alerts.length == 1 && text != null ? '$count · $text' : count;
  }

  final silent = sensors.where((s) => s.isNotReporting).length;

  return silent > 0
      ? l.sensors_state_not_reporting(sensors.length, silent)
      : l.sensors_state_all_reporting(sensors.length);
}

TextStyle _numeralStyle(double size, Color color) => TextStyle(
  fontFamily: AppNumeralFont.family,
  fontSize: AppSpacings.scale(size),
  fontWeight: AppNumeralFont.value,
  fontFeatures: const [FontFeature.tabularFigures()],
  height: 1,
  color: color,
);

TextStyle _captionStyle(Color color) =>
    TextStyle(fontSize: AppFontSize.extraSmall, height: 1.2, color: color);

ShapeBorder _cardShape(Color line) => RoundedRectangleBorder(
  borderRadius: BorderRadius.circular(AppBorderRadius.base),
  side: BorderSide(color: line, width: AppSpacings.scale(1)),
);

// =============================================================================
// SENSORS VIEW
// =============================================================================

/// The Sensors page: header and body for [status].
class SensorsView extends StatelessWidget {
  const SensorsView({
    super.key,
    required this.status,
    required this.filter,
    required this.onFilterChanged,
    required this.onOpenSensor,
    required this.onRetry,
    this.sensors = const [],
    this.summary = const [],
    this.sizeClass,
    this.square,
  });

  final SensorsViewStatus status;

  /// Every sensor of the room; the view filters them.
  final List<SensorCardData> sensors;

  /// The room's averages, up to three.
  final List<SensorSummaryData> summary;

  /// The picked category. One without sensors shows them all.
  final SensorFilter filter;
  final ValueChanged<SensorFilter> onFilterChanged;
  final ValueChanged<SensorCardData> onOpenSensor;
  final VoidCallback onRetry;

  /// Overrides for tests and the gallery; default to the screen's.
  final ScreenSizeClass? sizeClass;
  final bool? square;

  /// "All" and each category with a sensor, in the filter's order.
  List<SensorFilter> get _filters => [
    for (final option in SensorFilter.values)
      if (option == SensorFilter.all || sensors.any((s) => s.filter == option))
        option,
  ];

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final resolvedClass = sizeClass ?? screen.sizeClass;
    final isSquare = square ?? screen.isSquare;
    final pad = AppSpacings.scale(SensorsViewMetrics.padFor(resolvedClass));
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;

    final ready = status == SensorsViewStatus.ready;
    final filters = _filters;
    // The last sensor of the picked category may have gone.
    final shown = filters.contains(filter) ? filter : SensorFilter.all;
    final hasAlert = ready && sensors.any((s) => s.isAlert);
    final hasSilent = ready && sensors.any((s) => s.isNotReporting);

    final Color? stateColor = hasAlert
        ? theme.status(AppStatus.danger).text
        : hasSilent || status == SensorsViewStatus.failed
        ? theme.status(AppStatus.warning).text
        : null;

    final Widget body = switch (status) {
      SensorsViewStatus.loading => _SensorsSkeleton(sizeClass: resolvedClass),
      SensorsViewStatus.failed => _SensorsStateCard(
        sizeClass: resolvedClass,
        child: StateTemplate(
          state: AppScreenState.error,
          title: localizations.sensors_load_failed_title,
          message: localizations.energy_load_failed_message,
          actionLabel: localizations.room_overview_try_again,
          onAction: onRetry,
          sizeClass: resolvedClass,
        ),
      ),
      SensorsViewStatus.notConfigured => _SensorsStateCard(
        sizeClass: resolvedClass,
        child: StateTemplate(
          state: AppScreenState.notConfigured,
          domain: ThemeColors.sensors,
          icon: MdiIcons.accessPointOff,
          title: localizations.sensors_domain_empty_title,
          message: localizations.sensors_domain_empty_description,
          sizeClass: resolvedClass,
        ),
      ),
      SensorsViewStatus.ready => _SensorsBody(
        sensors: sensors,
        summary: summary,
        filter: shown,
        filters: filters,
        onFilterChanged: onFilterChanged,
        onOpenSensor: onOpenSensor,
        sizeClass: resolvedClass,
        square: isSquare,
      ),
    };

    return Scaffold(
      backgroundColor: theme.neutrals.surfacePage,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            PageHeader(
              title: localizations.domain_sensors,
              subtitle: sensorsStateLine(
                localizations,
                status: status,
                sensors: sensors,
              ),
              subtitleColor: stateColor,
              leading: HeaderMainIcon(
                icon: DomainType.sensors.icon,
                color: hasAlert ? ThemeColors.danger : ThemeColors.sensors,
              ),
              trailing: isSquare && ready
                  ? SensorsFilterButton(
                      filter: shown,
                      filters: filters,
                      onChanged: onFilterChanged,
                      iconOnly: true,
                    )
                  : null,
              sizeClass: resolvedClass,
            ),
            Expanded(
              child: Padding(
                // The list scrolls to the edge of the page.
                padding: EdgeInsets.fromLTRB(pad, 0, pad, ready ? 0 : pad),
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

/// The banner, the summary, the section row and the grid, in one scroll.
class _SensorsBody extends StatelessWidget {
  const _SensorsBody({
    required this.sensors,
    required this.summary,
    required this.filter,
    required this.filters,
    required this.onFilterChanged,
    required this.onOpenSensor,
    required this.sizeClass,
    required this.square,
  });

  final List<SensorCardData> sensors;
  final List<SensorSummaryData> summary;
  final SensorFilter filter;
  final List<SensorFilter> filters;
  final ValueChanged<SensorFilter> onFilterChanged;
  final ValueChanged<SensorCardData> onOpenSensor;
  final ScreenSizeClass sizeClass;
  final bool square;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final gap = AppSpacings.scale(SensorsViewMetrics.gapFor(sizeClass));
    final alert = sensors.where((s) => s.isAlert).firstOrNull;
    final shown = filter == SensorFilter.all
        ? sensors
        : sensors.where((s) => s.filter == filter).toList();

    return LayoutBuilder(
      builder: (context, constraints) {
        final width = AppSpacings.unscale(constraints.maxWidth);
        final columns = SensorsViewMetrics.columnsFor(sizeClass, width);
        // Two columns on a 208 wide page are narrower than a card wants.
        final showTrend =
            (width - SensorsViewMetrics.gapFor(sizeClass) * (columns - 1)) /
                columns >=
            SensorsViewMetrics.cardMinWidthFor(sizeClass);

        final rows = <Widget>[
          if (alert != null)
            SensorsAlertBanner(sensor: alert, onTap: () => onOpenSensor(alert)),
          if (!square && summary.isNotEmpty)
            SensorsSummaryRow(summary: summary, sizeClass: sizeClass),
          if (!square)
            SizedBox(
              height: AppSpacings.scale(SensorsViewMetrics.rowHeight),
              child: Row(
                spacing: AppSpacings.scale(SensorsViewMetrics.cardGap),
                children: [
                  Expanded(
                    child: SectionLabel(label: localizations.domain_sensors),
                  ),
                  // The label keeps at least a third of the row.
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxWidth: constraints.maxWidth * 2 / 3,
                    ),
                    child: SensorsFilterButton(
                      filter: filter,
                      filters: filters,
                      onChanged: onFilterChanged,
                    ),
                  ),
                ],
              ),
            ),
          for (var start = 0; start < shown.length; start += columns)
            Row(
              spacing: gap,
              children: [
                for (var i = start; i < start + columns; i++)
                  Expanded(
                    child: i < shown.length
                        ? SensorCard(
                            sensor: shown[i],
                            onTap: () => onOpenSensor(shown[i]),
                            sizeClass: sizeClass,
                            showTrend: showTrend,
                          )
                        : const SizedBox.shrink(),
                  ),
              ],
            ),
        ];

        return VerticalScrollWithGradient(
          backgroundColor: Theme.of(context).neutrals.surfacePage,
          itemCount: rows.length,
          separatorHeight: gap,
          padding: EdgeInsets.only(
            bottom: AppSpacings.scale(SensorsViewMetrics.padFor(sizeClass)),
          ),
          itemBuilder: (context, index) => rows[index],
        );
      },
    );
  }
}

/// The alert: what it is, which device, and a chevron; opens the sensor.
class SensorsAlertBanner extends StatelessWidget {
  const SensorsAlertBanner({
    super.key,
    required this.sensor,
    required this.onTap,
  });

  final SensorCardData sensor;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final danger = theme.status(AppStatus.danger);
    final shape = _cardShape(danger.border);
    final text = [
      sensor.alertText ?? sensor.value,
      sensor.deviceName.isEmpty ? sensor.name : sensor.deviceName,
    ].join(' · ');

    return Semantics(
      button: true,
      liveRegion: true,
      label: text,
      excludeSemantics: true,
      onTap: onTap,
      child: SizedBox(
        height: AppSpacings.scale(SensorsViewMetrics.rowHeight),
        child: Material(
          color: danger.soft,
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            customBorder: shape,
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: AppSpacings.scale(SensorsViewMetrics.cardPadding),
              ),
              child: Row(
                spacing: AppSpacings.scale(SensorsViewMetrics.cardGap),
                children: [
                  Icon(
                    MdiIcons.alertOutline,
                    size: AppSpacings.scale(SensorsViewMetrics.cardIcon),
                    color: danger.text,
                  ),
                  Expanded(
                    child: Text(
                      text,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: AppFontSize.small,
                        fontWeight: FontWeight.w500,
                        color: theme.neutrals.textPrimary,
                      ),
                    ),
                  ),
                  Icon(
                    MdiIcons.chevronRight,
                    size: AppSpacings.scale(SensorsViewMetrics.bannerChevron),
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

/// The room's averages in equal cards.
class SensorsSummaryRow extends StatelessWidget {
  const SensorsSummaryRow({super.key, required this.summary, this.sizeClass});

  final List<SensorSummaryData> summary;
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;

    return SizedBox(
      height: AppSpacings.scale(
        SensorsViewMetrics.summaryHeightFor(resolvedClass),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpacings.scale(SensorsViewMetrics.gapFor(resolvedClass)),
        children: [
          for (final item in summary)
            Expanded(
              child: _SummaryCard(item: item, sizeClass: resolvedClass),
            ),
        ],
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.item, required this.sizeClass});

  final SensorSummaryData item;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final compact = sizeClass == ScreenSizeClass.compact;

    return Semantics(
      container: true,
      label: '${item.label}, ${item.value}',
      excludeSemantics: true,
      child: BaseCard(
        sizeClass: sizeClass,
        padding: EdgeInsets.symmetric(
          horizontal: AppSpacings.scale(
            SensorsViewMetrics.summaryPaddingFor(sizeClass),
          ),
        ),
        child: Row(
          spacing: AppSpacings.scale(
            compact
                ? SensorsViewMetrics.cardGap / 2
                : SensorsViewMetrics.cardGap,
          ),
          children: [
            Icon(
              item.icon,
              size: AppSpacings.scale(
                SensorsViewMetrics.summaryIconFor(sizeClass),
              ),
              color: theme.domain(ThemeColors.sensors).base,
            ),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: AppSpacings.scale(SensorsViewMetrics.textGap),
                children: [
                  // Three cards share a 208 wide page: a long value shrinks
                  // rather than lose its unit.
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      item.value,
                      maxLines: 1,
                      style: _numeralStyle(
                        SensorsViewMetrics.summaryValueFor(sizeClass),
                        neutrals.textPrimary,
                      ),
                    ),
                  ),
                  if (!compact)
                    Text(
                      item.label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: _captionStyle(neutrals.textSecondary),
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

/// One sensor: value first, name second, trend last; opens the sensor.
class SensorCard extends StatelessWidget {
  const SensorCard({
    super.key,
    required this.sensor,
    required this.onTap,
    this.sizeClass,
    this.showTrend = true,
  });

  final SensorCardData sensor;
  final VoidCallback onTap;
  final ScreenSizeClass? sizeClass;

  /// Off on cards too narrow for a value and a trend.
  final bool showTrend;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final danger = theme.status(AppStatus.danger);
    final warning = theme.status(AppStatus.warning);

    final (
      Color soft,
      Color line,
      Color tint,
      IconData icon,
    ) = switch (sensor.state) {
      SensorCardState.alert => (
        danger.soft,
        danger.border,
        danger.text,
        MdiIcons.alertOutline,
      ),
      SensorCardState.notReporting => (
        warning.soft,
        warning.border,
        warning.text,
        sensor.offline ? MdiIcons.wifiOff : MdiIcons.clockOutline,
      ),
      SensorCardState.normal => (
        neutrals.surfaceCard,
        neutrals.borderLight,
        theme.domain(ThemeColors.sensors).base,
        sensor.icon,
      ),
    };
    final shape = _cardShape(line);
    final captionColor = sensor.isNotReporting
        ? warning.text
        : neutrals.textSecondary;
    // An old trend says nothing, and the caption needs the room for the age.
    final trend = showTrend && !sensor.isNotReporting ? sensor.trend : null;
    final note = sensor.note;

    return Semantics(
      button: true,
      label: [sensor.name, sensor.value, ?sensor.alertText, ?note].join(', '),
      excludeSemantics: true,
      onTap: onTap,
      child: SizedBox(
        height: AppSpacings.scale(
          SensorsViewMetrics.cardHeightFor(resolvedClass),
        ),
        child: Material(
          color: soft,
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            customBorder: shape,
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: AppSpacings.scale(SensorsViewMetrics.cardPadding),
              ),
              child: Row(
                spacing: AppSpacings.scale(SensorsViewMetrics.cardGap),
                children: [
                  Icon(
                    icon,
                    size: AppSpacings.scale(SensorsViewMetrics.cardIcon),
                    color: tint,
                  ),
                  Expanded(
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: AppSpacings.scale(SensorsViewMetrics.textGap),
                      children: [
                        // The value comes first: a long one shrinks rather
                        // than lose digits or its unit.
                        FittedBox(
                          fit: BoxFit.scaleDown,
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(
                            sensor.value,
                            maxLines: 1,
                            style: _numeralStyle(
                              SensorsViewMetrics.cardValueFor(resolvedClass),
                              sensor.isNotReporting
                                  ? neutrals.textSecondary
                                  : neutrals.textPrimary,
                            ),
                          ),
                        ),
                        _CardCaption(
                          name: sensor.name,
                          note: note,
                          shortNote: sensor.shortNote,
                          color: captionColor,
                        ),
                      ],
                    ),
                  ),
                  if (trend != null)
                    Icon(
                      switch (trend) {
                        SensorTrend.rising => MdiIcons.arrowUp,
                        SensorTrend.falling => MdiIcons.arrowDown,
                        SensorTrend.stable => MdiIcons.minus,
                      },
                      size: AppSpacings.scale(SensorsViewMetrics.trendIcon),
                      color: neutrals.textSecondary,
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

/// "Pressure · 3 h ago": the name ellipsizes before the note does.
class _CardCaption extends StatelessWidget {
  const _CardCaption({
    required this.name,
    required this.color,
    this.note,
    this.shortNote,
  });

  final String name;
  final String? note;
  final String? shortNote;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final style = _captionStyle(color);

    Widget text(String value) =>
        Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: style);

    final fullNote = note;
    final brief = shortNote;
    if (fullNote == null) return text(name);

    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth;
        final narrow =
            width < AppSpacings.scale(SensorsViewMetrics.splitCaptionMinWidth);
        final noteWidth = width * SensorsViewMetrics.noteShare;
        final showsFull =
            brief == null ||
            (_widthOf(context, '$name · $fullNote', style) <= width &&
                (narrow ||
                    _widthOf(context, ' · $fullNote', style) <= noteWidth));
        final note = showsFull ? fullNote : brief;
        if (narrow) return text('$name · $note');

        return Row(
          children: [
            Flexible(child: text(name)),
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: noteWidth),
              child: text(' · $note'),
            ),
          ],
        );
      },
    );
  }

  double _widthOf(BuildContext context, String value, TextStyle style) {
    final painter = TextPainter(
      text: TextSpan(
        text: value,
        style: DefaultTextStyle.of(context).style.merge(style),
      ),
      maxLines: 1,
      textDirection: Directionality.of(context),
      textScaler: MediaQuery.textScalerOf(context),
    )..layout();
    final width = painter.width;
    painter.dispose();

    return width;
  }
}

// =============================================================================
// FILTER
// =============================================================================

/// The category filter: "All ⌄" in the section row, an icon button in the
/// square's header; opens the category list.
class SensorsFilterButton extends StatelessWidget {
  const SensorsFilterButton({
    super.key,
    required this.filter,
    required this.filters,
    required this.onChanged,
    this.iconOnly = false,
  });

  final SensorFilter filter;

  /// The categories the list offers.
  final List<SensorFilter> filters;
  final ValueChanged<SensorFilter> onChanged;

  /// The square's header button.
  final bool iconOnly;

  Future<void> _pick(BuildContext context) async {
    final localizations = AppLocalizations.of(context)!;
    final picked = await showAppSelectionDialog<SensorFilter>(
      context: context,
      title: localizations.sensors_filter_title,
      options: [
        for (final option in filters)
          SelectionOption(
            value: option,
            label: sensorFilterLabel(localizations, option),
          ),
      ],
      currentValue: filter,
    );
    // The page may have gone while the dialog was open.
    if (!context.mounted) return;
    if (picked != null && picked != filter) onChanged(picked);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final all = filter == SensorFilter.all;
    final label = all
        ? localizations.filter_all
        : sensorFilterLabel(localizations, filter);
    final semanticLabel = localizations.sensors_filter_change(
      sensorFilterLabel(localizations, filter),
    );

    if (iconOnly) {
      return HeaderIconButton(
        icon: MdiIcons.tune,
        // Without a label on it, the colour says a filter is on.
        color: all ? ThemeColors.neutral : ThemeColors.sensors,
        semanticLabel: semanticLabel,
        onTap: () => _pick(context),
      );
    }

    final shape = _cardShape(theme.neutrals.borderLight);

    return Semantics(
      button: true,
      label: semanticLabel,
      excludeSemantics: true,
      onTap: () => _pick(context),
      child: SizedBox(
        height: AppSpacings.scale(SensorsViewMetrics.rowHeight),
        child: Material(
          color: theme.neutrals.surfaceCard,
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
                  Flexible(
                    child: Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: AppFontSize.small,
                        fontWeight: FontWeight.w500,
                        color: theme.neutrals.textPrimary,
                      ),
                    ),
                  ),
                  Icon(
                    MdiIcons.chevronDown,
                    size: AppSpacings.scale(SensorsViewMetrics.chipChevron),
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
// LOADING, ERROR AND NOT CONFIGURED
// =============================================================================

/// The first load: a card and three rows (spec §7).
class _SensorsSkeleton extends StatelessWidget {
  const _SensorsSkeleton({required this.sizeClass});

  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final row = AppSpacings.scale(SensorsViewMetrics.rowHeight);

    return Semantics(
      container: true,
      liveRegion: true,
      label: localizations.state_loading,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: AppSpacings.scale(SensorsViewMetrics.gapFor(sizeClass)),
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
            widthFactor: SensorsViewMetrics.skeletonLastShare,
            child: SkeletonBlock(height: row),
          ),
        ],
      ),
    );
  }
}

/// A state template in a card that fills the body, centred; scrolls when the
/// body is too short for it.
class _SensorsStateCard extends StatelessWidget {
  const _SensorsStateCard({required this.sizeClass, required this.child});

  final ScreenSizeClass sizeClass;
  final Widget child;

  @override
  Widget build(BuildContext context) => BaseCard(
    width: double.infinity,
    sizeClass: sizeClass,
    child: LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: constraints.maxHeight),
          child: Center(child: child),
        ),
      ),
    ),
  );
}
