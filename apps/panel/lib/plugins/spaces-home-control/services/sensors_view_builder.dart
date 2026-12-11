// Turns a room's sensor state into what the Sensors view draws.

import 'package:flutter/widgets.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/types/sensor_category.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_freshness.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/sensor_state/sensor_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/sensors_view.dart';

/// Shown for a reading that has no value.
const String _noValue = '–';

/// The cards and the summary of one room.
@immutable
class SensorsViewData {
  const SensorsViewData({this.sensors = const [], this.summary = const []});

  final List<SensorCardData> sensors;
  final List<SensorSummaryData> summary;
}

/// Builds the cards and the summary from [state].
///
/// - [isOnline] says whether a device is connected.
/// - [unitOf] is a property's own unit, when the panel knows the property.
/// - [roomName] is dropped from the front of device names: the page is
///   already the room's.
SensorsViewData buildSensorsViewData(
  SensorStateModel state, {
  required AppLocalizations localizations,
  required DisplayUnits units,
  required bool Function(String deviceId) isOnline,
  String? Function(String propertyId)? unitOf,
  String? roomName,
  DateTime? now,
}) {
  final at = now ?? DateTime.now();
  final readings = [for (final role in state.readings) ...role.readings];

  // Sensors often share the name of what they measure; those also say which
  // device they are on.
  final names = <String, int>{};
  for (final reading in readings) {
    names.update(reading.channelName, (n) => n + 1, ifAbsent: () => 1);
  }

  final sensors = [
    for (final reading in readings)
      _buildCard(
        reading,
        state: state,
        l: localizations,
        units: units,
        online: isOnline(reading.deviceId),
        unitOf: unitOf,
        roomName: roomName,
        ambiguous: names[reading.channelName]! > 1,
        at: at,
      ),
  ];

  return SensorsViewData(
    sensors: sensors,
    summary: _buildSummary(
      state.environment,
      readings,
      localizations,
      units,
      unitOf,
    ),
  );
}

SensorCardData _buildCard(
  SensorReadingModel reading, {
  required SensorStateModel state,
  required AppLocalizations l,
  required DisplayUnits units,
  required bool online,
  required String? Function(String propertyId)? unitOf,
  required String? roomName,
  required bool ambiguous,
  required DateTime at,
}) {
  final category = DevicesModuleChannelCategory.fromJson(
    reading.channelCategory,
  );
  final alert = state.safetyAlerts.any(
    (a) => a.channelId == reading.channelId && a.triggered,
  );
  final device = sensorDeviceLabel(reading.deviceName, roomName);
  final note = _noteFor(reading, category, l, online: online, at: at);

  return SensorCardData(
    id: reading.channelId,
    deviceId: reading.deviceId,
    filter: sensorFilterFor(category),
    icon: buildChannelIcon(category),
    value: sensorValueText(
      l,
      reading.value,
      category: category,
      unit: reading.unit,
      units: units,
      sourceUnit: _sourceUnit(reading.propertyId, unitOf),
    ),
    name: ambiguous && device.isNotEmpty && device != reading.channelName
        ? '$device · ${reading.channelName}'
        : reading.channelName,
    deviceName: device,
    note: note,
    offline: !online,
    state: alert
        ? SensorCardState.alert
        : note != null
        ? SensorCardState.notReporting
        : SensorCardState.normal,
    // "Leak detected", also when the alert is a measured level.
    alertText: alert
        ? SensorUtils.translateBinaryState(l, category, true, short: false)
        : null,
    trend: reading.value is num
        ? switch (reading.trend) {
            'rising' => SensorTrend.rising,
            'falling' => SensorTrend.falling,
            'stable' => SensorTrend.stable,
            _ => null,
          }
        : null,
  );
}

/// Why the sensor does not report, or null while it does.
///
/// Only a measured value ages: a door that stays shut, or a room nobody
/// enters, has nothing new to say, so those are silent only when offline.
String? _noteFor(
  SensorReadingModel reading,
  DevicesModuleChannelCategory category,
  AppLocalizations l, {
  required bool online,
  required DateTime at,
}) {
  if (!online) return l.device_status_offline;
  if (reading.value == null) return l.outcome_no_data;

  final updated = reading.updatedAt;
  if (updated == null || reading.value is! num) return null;

  final freshness = SensorFreshnessUtils.evaluate(
    updated,
    _freshnessCategory(category),
    now: at,
  );

  return freshness == SensorFreshness.stale
      ? SensorFreshnessUtils.formatAge(at.difference(updated), l)
      : null;
}

List<SensorSummaryData> _buildSummary(
  SensorEnvironmentModel? environment,
  List<SensorReadingModel> readings,
  AppLocalizations l,
  DisplayUnits units,
  String? Function(String propertyId)? unitOf,
) {
  if (environment == null) return const [];

  SensorSummaryData item(
    double value,
    DevicesModuleChannelCategory category,
    IconData icon,
    String label, {
    String? sourceUnit,
  }) => SensorSummaryData(
    icon: icon,
    label: label,
    value: sensorValueText(
      l,
      value,
      category: category,
      unit: SensorUtils.unitForCategory(category),
      units: units,
      sourceUnit: sourceUnit,
    ),
  );

  final temperature = environment.averageTemperature;
  final humidity = environment.averageHumidity;
  final illuminance = environment.averageIlluminance;
  final pressure = environment.averagePressure;

  // An average of readings in different units means nothing.
  final pressureUnits = {
    for (final reading in readings)
      if (reading.channelCategory == 'pressure' && reading.value is num)
        _sourceUnit(reading.propertyId, unitOf),
  };

  return [
    if (temperature != null)
      item(
        temperature,
        DevicesModuleChannelCategory.temperature,
        MdiIcons.thermometer,
        l.sensor_label_temperature,
      ),
    if (humidity != null)
      item(
        humidity,
        DevicesModuleChannelCategory.humidity,
        MdiIcons.waterPercent,
        l.sensor_label_humidity,
      ),
    if (illuminance != null)
      item(
        illuminance,
        DevicesModuleChannelCategory.illuminance,
        MdiIcons.weatherSunny,
        l.sensor_label_light,
      )
    else if (pressure != null && pressureUnits.length <= 1)
      item(
        pressure,
        DevicesModuleChannelCategory.pressure,
        MdiIcons.gauge,
        l.sensor_label_pressure,
        sourceUnit: pressureUnits.firstOrNull,
      ),
  ];
}

// =============================================================================
// TEXT
// =============================================================================

/// A reading with its unit: "21.4°", "46 %", "1013 hPa", "Closed"; "–"
/// without a value.
///
/// Temperature and pressure follow the display's units. [unit] is the
/// reading's own; [sourceUnit] the property's, which says whether a pressure
/// is in hPa or kPa (integrations use both).
String sensorValueText(
  AppLocalizations l,
  Object? value, {
  required DevicesModuleChannelCategory category,
  required DisplayUnits units,
  String? unit,
  String? sourceUnit,
}) {
  if (value == null) return _noValue;

  if (value is! num) {
    return SensorUtils.translateSensorValue(
      l,
      SensorUtils.formatRawValue(value, category),
      category,
    );
  }
  if (!value.isFinite) return _noValue;

  switch (category) {
    case DevicesModuleChannelCategory.temperature:
      final converted = UnitConverter.convertTemperature(
        value.toDouble(),
        units.temperature,
      );

      return '${NumberUtils.formatDecimal(converted)}°';
    case DevicesModuleChannelCategory.pressure:
      final perUnit = switch (sourceUnit?.toLowerCase()) {
        'hpa' || 'mbar' => 1.0,
        'kpa' => 10.0,
        _ => null,
      };
      if (perUnit == null) break;

      final number = NumberUtils.formatNumber(
        UnitConverter.convertPressure(value * perUnit, units.pressure),
        UnitConverter.pressureDecimals(units.pressure),
      );

      return '$number ${UnitConverter.pressureSymbol(units.pressure)}';
    default:
      break;
  }

  final number = SensorUtils.formatNumericValue(value, category);
  final suffix = unit == 'lux' ? 'lx' : unit;

  return suffix == null || suffix.isEmpty ? number : '$number $suffix';
}

/// [deviceName] without the room's name in front ("Bathroom leak sensor" in
/// the Bathroom is "leak sensor").
String sensorDeviceLabel(String deviceName, String? roomName) {
  final room = roomName?.trim() ?? '';
  final name = deviceName.trim();
  if (room.isEmpty || !name.toLowerCase().startsWith(room.toLowerCase())) {
    return name;
  }

  final rest = name.substring(room.length);
  // "Bath" is not the front of "Bathroom sensor".
  final separator = RegExp(r'^[\s\-–—:·]+').firstMatch(rest);
  if (separator == null) return name;

  final label = rest.substring(separator.end).trim();

  return label.isEmpty ? name : label;
}

String? _sourceUnit(
  String? propertyId,
  String? Function(String propertyId)? unitOf,
) => propertyId == null ? null : unitOf?.call(propertyId);

// =============================================================================
// CATEGORIES
// =============================================================================

/// The filter category of a sensor channel.
SensorFilter sensorFilterFor(DevicesModuleChannelCategory category) =>
    switch (category) {
      DevicesModuleChannelCategory.smoke ||
      DevicesModuleChannelCategory.gas ||
      DevicesModuleChannelCategory.leak ||
      DevicesModuleChannelCategory.carbonMonoxide => SensorFilter.safety,
      DevicesModuleChannelCategory.motion ||
      DevicesModuleChannelCategory.occupancy ||
      DevicesModuleChannelCategory.contact => SensorFilter.presence,
      DevicesModuleChannelCategory.airQuality ||
      DevicesModuleChannelCategory.airParticulate ||
      DevicesModuleChannelCategory.carbonDioxide ||
      DevicesModuleChannelCategory.nitrogenDioxide ||
      DevicesModuleChannelCategory.ozone ||
      DevicesModuleChannelCategory.sulphurDioxide ||
      DevicesModuleChannelCategory.volatileOrganicCompounds =>
        SensorFilter.airQuality,
      DevicesModuleChannelCategory.electricalPower ||
      DevicesModuleChannelCategory.electricalEnergy ||
      DevicesModuleChannelCategory.electricalGeneration => SensorFilter.energy,
      _ => SensorFilter.climate,
    };

/// How fast a reading of [category] gets old.
SensorCategory _freshnessCategory(DevicesModuleChannelCategory category) =>
    switch (sensorFilterFor(category)) {
      SensorFilter.safety => SensorCategory.safety,
      SensorFilter.presence => SensorCategory.motion,
      SensorFilter.airQuality => SensorCategory.airQuality,
      SensorFilter.energy => SensorCategory.energy,
      SensorFilter.climate || SensorFilter.all => SensorCategory.temperature,
    };
