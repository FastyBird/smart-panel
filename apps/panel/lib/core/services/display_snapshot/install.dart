import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/automations/models/automation.dart';
import 'package:fastybird_smart_panel/modules/automations/repositories/automations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/snapshot.dart';
import 'package:fastybird_smart_panel/modules/devices/snapshot.dart';
import 'package:fastybird_smart_panel/modules/energy/models/energy_summary.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/energy/services/energy_service.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/actions.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/scenes.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_status.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/current.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/forecast.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/hourly_forecast.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/locations.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/snapshot.dart';

/// A named widget may already include the configured primary. Never expand
/// the requested set or choose an arbitrary location from a multi-city board.
String? snapshotWeatherPrimary(DisplaysModuleDataSnapshot snapshot) {
  final id = snapshot.defaultWeatherLocationId;
  if (id != null) return id;
  final rows = snapshot.weather;
  if (snapshot.board?.showWeather == true && rows.length == 1) {
    return rows.single.locationId;
  }
  if (!locator.isRegistered<LocationsRepository>()) return null;
  final configured = locator<LocationsRepository>().primaryLocationId;
  return rows.any((row) => row.locationId == configured) ? configured : null;
}

SnapshotBatch stageDisplaySnapshot(DisplaysModuleDataSnapshot snapshot) {
  final batch = SnapshotBatch();
  stageDevices(batch, snapshot);
  stageDashboard(batch, snapshot);
  stageSpaces(batch, snapshot);

  final scenes = <String, SceneModel>{};
  for (final scene in snapshot.scenes) {
    addUnique(
      scenes,
      scene.id,
      SceneModel.fromJson({...scene.toJson(), 'editable': false}),
    );
  }
  locator<ActionsRepository>().stageSnapshot(batch, {});
  locator<ScenesRepository>().stageSnapshot(batch, scenes);
  locator<ScenesService>().stageSnapshotViews(batch);
  final automations = <String, AutomationModel>{};
  for (final item in snapshot.automations) {
    addUnique(automations, item.id, AutomationModel.fromJson(item.toJson()));
  }
  locator<AutomationsRepository>().stageSnapshot(batch, automations);

  final security = snapshot.security;
  locator<SecurityStatusRepository>().stageSnapshot(
    batch,
    security == null
        ? SecurityStatusModel.empty
        : SecurityStatusModel.fromJson({
            ...security.toJson(),
            // Protocol 1 has no alert IDs. These keys are local to the overlay.
            'active_alerts': [
              for (final (index, alert) in security.activeAlerts.indexed)
                {...alert.toJson(), 'id': 'snapshot:${alert.timestamp}:$index'},
            ],
          }),
  );
  final summaries = <(String, EnergyRange), EnergySummary>{};
  for (final row in snapshot.energy) {
    final range = EnergyRange.values.singleWhere(
      (r) => r.value == row.range.json,
    );
    final key = (row.spaceId ?? 'home', range);
    requireSnapshot(!summaries.containsKey(key), 'duplicate energy summary');
    summaries[key] = EnergySummary.fromJson(row.toJson());
  }
  locator<EnergyRepository>().stageSnapshot(batch, summaries);

  final weather = snapshot.weather;
  final primary = snapshotWeatherPrimary(snapshot);
  final locations = <String, WeatherLocationModel>{};
  for (final row in weather) {
    final id = row.locationId!;
    addUnique(
      locations,
      id,
      WeatherLocationModel(id: id, name: row.location.name, type: 'weather'),
    );
  }
  requireSnapshot(
    primary == null || locations.containsKey(primary),
    'default weather',
  );
  locator<LocationsRepository>().stageSnapshot(
    batch,
    locations.values.toList(),
    primary,
  );
  locator<CurrentWeatherRepository>().stageSnapshot(batch, weather, primary);
  locator<ForecastWeatherRepository>().stageSnapshot(batch, weather, primary);
  locator<HourlyForecastWeatherRepository>().stageSnapshot(
    batch,
    weather,
    primary,
  );
  locator<WeatherService>().stageSnapshotViews(batch);
  return batch;
}
