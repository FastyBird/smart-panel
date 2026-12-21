import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/scenes/views/scenes/view.dart';
import 'package:fastybird_smart_panel/plugins/scenes-local/views/local_action.dart';

/// Whether [scene] is active: everything it sets holds the value it sets.
///
/// The gateway keeps no "active" flag, only when a scene last ran, and that
/// says nothing once a light was changed by hand. So it is read from the
/// devices, the same on every panel. A scene with nothing to compare (no
/// actions, or actions of a kind this panel does not know) is never active.
bool isSceneActive(SceneView scene, DevicesService devicesService) {
  // A later action wins over an earlier one for the same property.
  final targets = <String, LocalActionView>{};

  for (final action in scene.enabledActions) {
    if (action is! LocalActionView) return false;

    targets[action.propertyId] = action;
  }

  if (targets.isEmpty) return false;

  return targets.values.every((action) {
    final property = devicesService
        .getDevice(action.deviceId)
        ?.channels
        .expand((channel) => channel.properties)
        .where((property) => property.id == action.propertyId)
        .firstOrNull;
    final reported = property?.value?.value;
    final target = action.value;

    if (reported == null || target == null) return false;

    final wanted = ValueType.fromJson(target).value;

    if (reported is num && wanted is num) {
      // Within half a step a device means the value it was given.
      return (reported - wanted).abs() <=
          (property?.step ?? 0).abs() / 2 + 0.001;
    }

    return reported == wanted;
  });
}
