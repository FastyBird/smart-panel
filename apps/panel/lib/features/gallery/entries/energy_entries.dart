import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_scope.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_breakdown.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_timeseries.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_consumer_tile.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_view.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:flutter/material.dart';

/// DR-16: the Energy view's consumption card, chart card, square range chip
/// and top consumers.
const List<GalleryEntry> energyEntries = [
  GalleryEntry(
    title:
        'Consumption card: used, exported, imported, balance, no data, '
        'reloading',
    builder: _usageCards,
  ),
  GalleryEntry(
    title: 'Chart card: used, with production, reloading, no data',
    builder: _chartCards,
  ),
  GalleryEntry(
    title: 'Square: consumption card and range chip',
    builder: _square,
  ),
  GalleryEntry(
    title: 'Top consumers: the row and the list',
    builder: _topConsumers,
  ),
];

ScreenSizeClass _class(BuildContext context) =>
    GalleryScope.of(context).sizeClass;

Widget _narrow(Widget child, {double width = 360}) => Align(
  alignment: AlignmentDirectional.topStart,
  child: ConstrainedBox(
    constraints: BoxConstraints(maxWidth: AppSpacings.scale(width)),
    child: child,
  ),
);

Widget _column(List<Widget> children) => Column(
  crossAxisAlignment: CrossAxisAlignment.stretch,
  spacing: AppSpacings.pMd,
  children: children,
);

// The canvas's day: twelve two-hour slots, in kWh.
const List<double> _used = [
  0.18,
  0.12,
  0.10,
  0.34,
  0.52,
  0.38,
  0.30,
  0.44,
  0.61,
  0.88,
  0.72,
  0.40,
];
const List<double> _produced = [
  0,
  0,
  0,
  0.08,
  0.36,
  0.74,
  0.96,
  0.82,
  0.40,
  0.06,
  0,
  0,
];

EnergyTimeseries _day({required bool production}) => EnergyTimeseries(
  range: 'today',
  interval: '2h',
  points: [
    for (var i = 0; i < _used.length; i++)
      EnergyTimeseriesPoint(
        timestamp: DateTime(2026, 12, 9, i * 2),
        consumption: _used[i],
        production: production ? _produced[i] : 0,
      ),
  ],
);

const EnergyBreakdown _breakdown = EnergyBreakdown(
  range: 'today',
  devices: [
    EnergyBreakdownDevice(
      deviceId: 'oven',
      deviceName: 'Kitchen Oven',
      roomName: 'Kitchen',
      consumption: 1.42,
    ),
    EnergyBreakdownDevice(
      deviceId: 'heat-pump',
      deviceName: 'Heat pump',
      roomName: 'Utility room',
      consumption: 1.10,
    ),
    EnergyBreakdownDevice(
      deviceId: 'tv',
      deviceName: 'TV',
      roomName: 'Living room',
      consumption: 0.36,
    ),
  ],
);

EnergyViewData _used0() => EnergyViewData(
  range: EnergyRange.today,
  summary: const EnergySummary(
    consumption: 4.82,
    range: 'today',
    consumptionChangePercent: -4.1,
  ),
  timeseries: _day(production: false),
  breakdown: _breakdown,
);

EnergyViewData _exported() => EnergyViewData(
  range: EnergyRange.today,
  summary: const EnergySummary(
    consumption: 4.82,
    production: 6.10,
    net: -1.28,
    netGrid: -1.28,
    hasGridMetrics: true,
    range: 'today',
  ),
  timeseries: _day(production: true),
  breakdown: _breakdown,
);

EnergyViewData _imported() => EnergyViewData(
  range: EnergyRange.today,
  summary: const EnergySummary(
    consumption: 4.82,
    production: 3.92,
    net: 0.90,
    netGrid: 0.90,
    hasGridMetrics: true,
    range: 'today',
  ),
  timeseries: _day(production: true),
  breakdown: _breakdown,
);

/// No grid meters: the production balance, not an import or export.
EnergyViewData _balance() => EnergyViewData(
  range: EnergyRange.today,
  summary: const EnergySummary(
    consumption: 4.82,
    production: 6.10,
    net: -1.28,
    range: 'today',
  ),
  timeseries: _day(production: true),
  breakdown: _breakdown,
);

const EnergyViewData _noData = EnergyViewData(
  range: EnergyRange.today,
  summary: EnergySummary(consumption: 0, range: 'today'),
);

Widget _usageCards(BuildContext context) {
  final sizeClass = _class(context);

  return _narrow(
    _column([
      EnergyUsageCard(data: _used0(), sizeClass: sizeClass),
      EnergyUsageCard(data: _exported(), sizeClass: sizeClass),
      EnergyUsageCard(data: _imported(), sizeClass: sizeClass),
      EnergyUsageCard(data: _balance(), sizeClass: sizeClass),
      EnergyUsageCard(data: _noData, sizeClass: sizeClass),
      EnergyUsageCard(data: _used0(), sizeClass: sizeClass, reloading: true),
    ]),
  );
}

Widget _chartCards(BuildContext context) {
  final sizeClass = _class(context);

  Widget card(EnergyViewData data, {bool reloading = false}) => SizedBox(
    height: AppSpacings.scale(200),
    child: EnergyChartCard(
      data: data,
      selectedRange: reloading ? EnergyRange.week : data.range,
      reloading: reloading,
      onRangeChanged: (_) {},
      sizeClass: sizeClass,
    ),
  );

  return _narrow(
    _column([
      card(_used0()),
      card(_exported()),
      card(_exported(), reloading: true),
      card(_noData),
    ]),
    width: 480,
  );
}

Widget _square(BuildContext context) => _narrow(
  _column([
    Align(
      alignment: AlignmentDirectional.centerStart,
      child: EnergyRangeChip(range: EnergyRange.today, onChanged: (_) {}),
    ),
    EnergyUsageCard(
      data: _exported(),
      sizeClass: ScreenSizeClass.compact,
      square: true,
    ),
    EnergyUsageCard(
      data: _used0(),
      sizeClass: ScreenSizeClass.compact,
      square: true,
    ),
  ]),
  width: 228,
);

Widget _topConsumers(BuildContext context) {
  final sizeClass = _class(context);
  final devices = _breakdown.devices;

  return _narrow(
    _column([
      EnergyTopConsumersRow(onTap: () {}, sizeClass: sizeClass),
      for (final device in devices)
        EnergyConsumerTile(
          device: device,
          maxConsumption: devices.first.consumption,
        ),
    ]),
  );
}
