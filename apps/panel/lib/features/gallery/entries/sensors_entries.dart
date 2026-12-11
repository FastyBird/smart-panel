import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_scope.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/sensors_view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// DR-16: the Sensors view's cards, summary, alert banner and filter.
const List<GalleryEntry> sensorsEntries = [
  GalleryEntry(
    title: 'Sensor card: measured, state, alert, silent, offline, no value',
    builder: _cards,
  ),
  GalleryEntry(
    title: 'Environment summary: three averages, one',
    builder: _summaries,
  ),
  GalleryEntry(
    title: 'Alert banner and category filter: row and square header',
    builder: _bannerAndFilter,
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

SensorCardData _leak() => SensorCardData(
  id: 'leak',
  deviceId: 'leak',
  filter: SensorFilter.safety,
  icon: MdiIcons.pipeLeak,
  value: 'Detected',
  name: 'Leak',
  state: SensorCardState.alert,
  alertText: 'Leak detected',
  deviceName: 'Bathroom sensor',
);

List<SensorCardData> _sensors() => [
  SensorCardData(
    id: 'temperature',
    deviceId: 'climate',
    filter: SensorFilter.climate,
    icon: MdiIcons.thermometer,
    value: '21.4°',
    name: 'Temperature',
    trend: SensorTrend.rising,
  ),
  SensorCardData(
    id: 'humidity',
    deviceId: 'climate',
    filter: SensorFilter.climate,
    icon: MdiIcons.waterPercent,
    value: '46 %',
    name: 'Humidity',
    trend: SensorTrend.stable,
  ),
  SensorCardData(
    id: 'illuminance',
    deviceId: 'climate',
    filter: SensorFilter.climate,
    icon: MdiIcons.brightness6,
    value: '320 lx',
    name: 'Illuminance',
    trend: SensorTrend.falling,
  ),
  SensorCardData(
    id: 'contact',
    deviceId: 'contact',
    filter: SensorFilter.presence,
    icon: MdiIcons.doorOpen,
    value: 'Closed',
    name: 'Window contact',
  ),
  _leak(),
  SensorCardData(
    id: 'pressure',
    deviceId: 'pressure',
    filter: SensorFilter.climate,
    icon: MdiIcons.gauge,
    value: '1013 hPa',
    name: 'Pressure',
    note: '3 h ago',
    state: SensorCardState.notReporting,
  ),
  SensorCardData(
    id: 'co',
    deviceId: 'co',
    filter: SensorFilter.safety,
    icon: MdiIcons.moleculeCo,
    value: '2.0 ppm',
    name: 'Carbon monoxide',
    note: 'Offline',
    offline: true,
    state: SensorCardState.notReporting,
  ),
  SensorCardData(
    id: 'power',
    deviceId: 'power',
    filter: SensorFilter.energy,
    icon: MdiIcons.flash,
    value: '–',
    name: 'Power',
    note: 'No data',
    state: SensorCardState.notReporting,
  ),
];

List<SensorSummaryData> _averages() => [
  SensorSummaryData(
    icon: MdiIcons.thermometer,
    value: '21.4°',
    label: 'Temperature',
  ),
  SensorSummaryData(
    icon: MdiIcons.waterPercent,
    value: '46 %',
    label: 'Humidity',
  ),
  SensorSummaryData(
    icon: MdiIcons.weatherSunny,
    value: '320 lx',
    label: 'Light',
  ),
];

Widget _cards(BuildContext context) {
  final sizeClass = _class(context);

  return _narrow(
    _column([
      for (final sensor in _sensors())
        SensorCard(sensor: sensor, onTap: () {}, sizeClass: sizeClass),
    ]),
    width: SensorsViewMetrics.cardMinWidthFor(sizeClass),
  );
}

Widget _summaries(BuildContext context) {
  final sizeClass = _class(context);

  return _narrow(
    _column([
      SensorsSummaryRow(summary: _averages(), sizeClass: sizeClass),
      SensorsSummaryRow(
        summary: _averages().sublist(0, 1),
        sizeClass: sizeClass,
      ),
    ]),
    width: 480,
  );
}

Widget _bannerAndFilter(BuildContext context) => _narrow(
  _column([
    SensorsAlertBanner(sensor: _leak(), onTap: () {}),
    Row(
      spacing: AppSpacings.pMd,
      children: [
        for (final iconOnly in [false, true])
          for (final filter in [SensorFilter.all, SensorFilter.safety])
            Flexible(
              child: SensorsFilterButton(
                filter: filter,
                filters: SensorFilter.values,
                onChanged: (_) {},
                iconOnly: iconOnly,
              ),
            ),
      ],
    ),
  ]),
);
