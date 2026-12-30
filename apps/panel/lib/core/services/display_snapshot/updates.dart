import 'dart:async';

import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot_master.dart';
import 'package:fastybird_smart_panel/api/models/weather_module_data_location_weather.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/stream.dart';
import 'package:fastybird_smart_panel/modules/automations/constants.dart';
import 'package:fastybird_smart_panel/modules/automations/models/automation.dart';
import 'package:fastybird_smart_panel/modules/automations/repositories/automations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/constants.dart';
import 'package:fastybird_smart_panel/modules/devices/models/devices/generic_device.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/devices.dart';
import 'package:fastybird_smart_panel/modules/devices/services/channel_input_occurrences.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/scenes/models/scenes/scene.dart';
import 'package:fastybird_smart_panel/modules/scenes/repositories/scenes.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/modules/weather/constants.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/current.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/forecast.dart';
import 'package:fastybird_smart_panel/modules/weather/repositories/hourly_forecast.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/constants.dart';
import 'package:fastybird_smart_panel/plugins/devices-virtual/models/device.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/module.dart';
import 'package:flutter/foundation.dart';

/// Project observations onto the admitted keys. Never feed projected data to
/// entity creation handlers, or trust a frame to choose its own membership.
class DisplayUpdates {
  DisplaysModuleDataSnapshot snapshot;
  DisplayUpdates(this.snapshot);

  late final _devices = {for (final d in snapshot.devices) d.id: d};
  late final _channels = {
    for (final d in snapshot.devices)
      for (final c in d.channels) c.id: c,
  };
  late final _properties = {
    for (final c in _channels.values)
      for (final p in c.properties) p.id: p,
  };

  final _hints = <String>{};
  Timer? _timer;
  void dispose() => _timer?.cancel();

  void stage(SnapshotBatch batch, ScopedEvent event) {
    final p = event.payload;
    switch (event.name) {
      case DevicesModuleConstants.channelPropertyValueSetEvent:
      case DevicesModuleConstants.channelPropertyValueStateChangedEvent:
        final property = _properties[p['id']]!;
        final value = p['value'];
        requireSnapshot(
          property.channel == p['channel'] &&
              property.permissions.any(
                (it) => it.json == 'ro' || it.json == 'rw',
              ) &&
              p.containsKey('value') &&
              (value == null ||
                  (value is Map<String, dynamic> &&
                      (value.containsKey('value') ||
                          value.containsKey('producer')) &&
                      (value['producer'] == null ||
                          value['producer'] is Map<String, dynamic>) &&
                      (value['last_updated'] == null ||
                          DateTime.tryParse(value['last_updated'] as String) !=
                              null))),
          'property report',
        );
        locator<ChannelPropertiesRepository>().stageReport(
          batch,
          property.id,
          PropertyValueState.fromRaw(value),
        );
      case DevicesModuleConstants.deviceConnectionChangedEvent:
        final device = _devices[p['device']['id']]!;
        final status = p['device']['status'] as Map<String, dynamic>;
        requireSnapshot(status['online'] is bool, 'connectivity');
        final data = {...device.toJson(), 'status': status};
        locator<DevicesRepository>().stageConnection(
          batch,
          device.type == virtualDeviceType
              ? VirtualDeviceModel.fromJson(data)
              : GenericDeviceModel.fromJson(data),
        );
      case DevicesModuleConstants.channelInputOccurrenceEvent:
        final input = ChannelInputOccurrence.tryParse(p)!;
        final channel = _channels[input.channelId]!;
        requireSnapshot(
          channel.device == input.deviceId &&
              channel.category.json == p['channelCategory'] &&
              p['channelCategory'] != 'doorbell' &&
              (p['propertyId'] == null ||
                  _properties[p['propertyId']]?.channel == channel.id),
          'input',
        );
        final occurrences = locator<ChannelInputOccurrencesService>();
        batch.replace(() {}, () => occurrences.add(p));
      case AutomationsModuleConstants.automationUpdatedEvent:
        final row = snapshot.automations.singleWhere((a) => a.id == p['id']);
        requireSnapshot(row.spaceId == p['space_id'], 'automation');
        locator<AutomationsRepository>().stageUpdate(
          batch,
          AutomationModel.fromJson(p),
        );
      case 'ScenesModule.Scene.Triggered':
      case 'ScenesModule.Scene.ExecutionStarted':
      case 'ScenesModule.Scene.ExecutionCompleted':
      case 'ScenesModule.Scene.ExecutionFailed':
        final scene = snapshot.scenes.singleWhere((s) => s.id == p['sceneId']);
        // Execution summaries never stand in for the caller's action results.
        if (p['triggeredAt'] != null) {
          locator<ScenesRepository>().stageTrigger(
            batch,
            SceneModel.fromJson({
              ...scene.toJson(),
              'editable': false,
              'last_triggered_at': p['triggeredAt'],
            }),
          );
        }
      case WeatherModuleConstants.weatherInfoEvent:
        final weather = snapshot.weather.toList();
        final index = weather.indexWhere(
          (w) => w.locationId == p['location_id'],
        );
        requireSnapshot(
          index >= 0 &&
              (p['current'] is Map ||
                  p['forecast'] is List ||
                  p['hourly_forecast'] is List),
          'weather',
        );
        weather[index] = WeatherModuleDataLocationWeather.fromJson({
          ...weather[index].toJson(),
          ...p,
        });
        snapshot = snapshot.copyWith(weather: weather);
        final primary =
            snapshot.defaultWeatherLocationId ??
            (snapshot.board?.showWeather == true
                ? weather.single.locationId
                : null);
        locator<CurrentWeatherRepository>().stageSnapshot(
          batch,
          weather,
          primary,
        );
        locator<ForecastWeatherRepository>().stageSnapshot(
          batch,
          weather,
          primary,
        );
        locator<HourlyForecastWeatherRepository>().stageSnapshot(
          batch,
          weather,
          primary,
        );
      case 'DisplayScope.Master':
        final old = snapshot.master!;
        final next = DisplaysModuleDataSnapshotMaster.fromJson({
          ...p,
          'open_room_id': old.openRoomId,
        });
        requireSnapshot(
          next.rooms.length == old.rooms.length &&
              setEquals(
                next.rooms.map((r) => r.spaceId).toSet(),
                old.rooms.map((r) => r.spaceId).toSet(),
              ),
          'master rooms',
        );
        snapshot = snapshot.copyWith(master: next);
      case 'SystemModule.HouseMode.Changed':
        requireSnapshot(
          snapshot.master != null || snapshot.views.contains('entry'),
          'house mode',
        );
        final mode = HouseMode.fromValue(p['newMode'] as String)!;
        final config = locator<ConfigModuleService>()
            .getModuleRepository<SystemConfigModel>('system-module');
        batch.replace(
          () {},
          () => config.applyChange(
            (current) => current.copyWith(houseMode: mode),
          ),
        );
      default:
        final space = snapshot.domains?.spaceId;
        requireSnapshot(
          space != null &&
              p['space_id'] == space &&
              _domain.hasMatch(event.name),
          'domain hint',
        );
        batch.replace(() {}, () => _schedule(space!, event.name));
    }
  }

  static final _domain = RegExp(
    r'^SpacesModule\.(Space\.(Lighting|Climate|Covers|Sensor)StateChanged|MediaActivity\.\w+|ActivityMode\.\w+|ActivitySchedule\.Changed|Occupancy\.Changed)$',
  );

  void _schedule(String space, String event) {
    // At most one fetch per affected domain per burst.
    _hints.add(
      event.split('.')[1] == 'Space'
          ? event.split('.')[2]
          : event.split('.')[1],
    );
    _timer ??= Timer(const Duration(milliseconds: 50), () {
      _timer = null;
      final hints = Set.of(_hints);
      _hints.clear();
      locator<SpacesHomeControlPluginService>().refreshObservations(
        space,
        hints,
      );
    });
  }
}
