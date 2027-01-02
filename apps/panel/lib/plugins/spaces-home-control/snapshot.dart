import 'package:fastybird_smart_panel/api/models/displays_module_data_snapshot.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/batch.dart';
import 'package:fastybird_smart_panel/modules/spaces/models/spaces/space.dart';
import 'package:fastybird_smart_panel/modules/spaces/repositories/spaces.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/climate_targets/climate_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/covers_targets/covers_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/light_targets/light_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/climate_targets.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/covers_targets.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/light_targets.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/media_activity.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/repositories/space_state.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';

void stageSpaces(SnapshotBatch batch, DisplaysModuleDataSnapshot snapshot) {
  final spaces = <String, SpaceModel>{};
  for (final row in snapshot.spaces) {
    addUnique(
      spaces,
      row.id,
      SpaceModel.fromJson({
        ...row.toJson(),
        if (row.id == snapshot.domains?.spaceId &&
            snapshot.domains?.energyWidgetRange != null)
          'status_widgets': [
            {
              'type': 'energy',
              'settings': {'range': snapshot.domains!.energyWidgetRange},
            },
          ],
        'children': [
          for (final child in snapshot.spaces)
            if (child.parentId == row.id) child.id,
        ],
      }),
    );
  }
  final assignment = spaces[snapshot.spaceId];
  if (snapshot.spaceId == null) {
    final choices = snapshot.setupRoomIds;
    requireSnapshot(
      choices != null &&
          choices.length == spaces.length &&
          choices.toSet().length == spaces.length &&
          choices.every((id) => spaces[id]?.isRoom == true) &&
          snapshot.views.isEmpty,
      'setup rooms',
    );
  } else {
    requireSnapshot(
      assignment != null && snapshot.setupRoomIds == null,
      'assignment',
    );
  }
  final board = snapshot.board;
  requireSnapshot((board != null) == (assignment?.isSignage ?? false), 'board');
  if (board != null) {
    requireSnapshot(
      board.id == snapshot.spaceId &&
          snapshot.pages.isEmpty &&
          snapshot.views.length == 1 &&
          snapshot.views.single == 'signage',
      'signage',
    );
  }
  final master = snapshot.master;
  requireSnapshot(
    (master != null) == (assignment?.type.json == 'master'),
    'master',
  );
  if (master != null) {
    final ids = master.rooms.map((r) => r.spaceId).toSet();
    requireSnapshot(
      ids.length == master.rooms.length &&
          ids.every((id) => spaces[id]?.isRoom == true) &&
          (master.openRoomId == null || ids.contains(master.openRoomId)),
      'master rooms',
    );
  }

  final domains = snapshot.domains;
  final spaceId = domains?.spaceId;
  final lights = <String, LightTargetModel>{};
  final covers = <String, CoversTargetModel>{};
  final climate = <String, ClimateTargetModel>{};
  requireSnapshot(
    spaceId ==
        (master?.openRoomId ??
            ((assignment?.isRoom == true || assignment?.isZone == true)
                ? snapshot.spaceId
                : null)),
    'domain space',
  );
  if (domains != null) {
    final devices = {for (final device in snapshot.devices) device.id: device};
    requireSnapshot(
      domains.memberDeviceIds.toSet().length ==
              domains.memberDeviceIds.length &&
          domains.memberDeviceIds.every(devices.containsKey),
      'members',
    );
    for (final target in domains.targets) {
      final device = devices[target.deviceId]!;
      final channel = target.channelId == null
          ? null
          : device.channels.singleWhere((c) => c.id == target.channelId);
      final properties = (channel == null ? device.channels : [channel])
          .expand((c) => c.properties)
          .map((p) => p.category.json)
          .toSet();
      final json = {
        'device_id': device.id,
        'device_name': device.name,
        'device_category': device.category.json,
        'channel_id': channel?.id,
        'channel_name': channel?.name,
        'priority': target.role?.priority.toInt(),
        'role': target.role?.value,
        for (final key in [
          'brightness',
          'position',
          'command',
          'tilt',
          'temperature',
          'humidity',
          'air_quality',
          'air_particulate',
          'carbon_dioxide',
          'volatile_organic_compounds',
          'pressure',
          'mode',
        ])
          'has_$key': properties.contains(key),
        'has_color_temp': properties.contains('color_temperature'),
        'has_color':
            properties.contains('hue') || properties.contains('color_red'),
      };
      switch (target.domain) {
        case 'lighting':
          final item = LightTargetModel.fromJson(
            json,
            spaceId: domains.spaceId,
          );
          addUnique(lights, item.id, item);
        case 'climate':
          final item = ClimateTargetModel.fromJson(
            json,
            spaceId: domains.spaceId,
          );
          addUnique(climate, item.id, item);
        case 'covers':
          final type = channel?.properties
              .where((p) => p.category.json == 'type')
              .firstOrNull
              ?.value
              ?.value;
          if (type is String) json['cover_type'] = type;
          final item = CoversTargetModel.fromJson(
            json,
            spaceId: domains.spaceId,
          );
          addUnique(covers, item.id, item);
        case 'sensor':
          requireSnapshot(channel != null, 'sensor');
        default:
          throw const FormatException('Unknown snapshot target');
      }
    }
  }
  locator<SpacesRepository>().stageSnapshot(batch, spaces);
  locator<LightTargetsRepository>().stageSnapshot(batch, spaceId, lights);
  locator<ClimateTargetsRepository>().stageSnapshot(batch, spaceId, climate);
  locator<CoversTargetsRepository>().stageSnapshot(batch, spaceId, covers);
  locator<SpaceStateRepository>().stageSelection(batch, spaceId);
  locator<MediaActivityRepository>().stageSnapshot(batch, domains);
  locator<SpacesService>().stageSnapshotViews(batch);
}
