import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/models/intent_result.dart';
import 'package:fastybird_smart_panel/modules/deck/services/intents_service.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/service.dart';
import 'package:fastybird_smart_panel/modules/scenes/types/scene_extensions.dart';
import 'package:fastybird_smart_panel/modules/scenes/utils/scene_state.dart';
import 'package:fastybird_smart_panel/plugins/tiles-scene/views/view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A scene on a dashboard (design canvas, "Dashboard tiles"): a tap runs it,
/// and it takes the accent while it is active.
class SceneTileWidget extends StatefulWidget {
  const SceneTileWidget(this.tile, {super.key});

  final SceneTileView tile;

  @override
  State<SceneTileWidget> createState() => _SceneTileWidgetState();
}

class _SceneTileWidgetState extends State<SceneTileWidget> {
  final _scenes = locator<ScenesService>();
  final _devices = locator<DevicesService>();

  bool _running = false;

  Future<void> _run() async {
    if (_running) return;

    final localizations = AppLocalizations.of(context)!;

    setState(() => _running = true);

    IntentResult? result;
    try {
      result = await locator<IntentsService>().activateScene(
        widget.tile.scene,
        localizations: localizations,
      );
    } catch (_) {
      // Said below, like any other failure.
    }

    if (!mounted) return;

    setState(() => _running = false);

    if (result?.isSuccess == true) {
      Toast.showSuccess(context, message: localizations.space_scene_triggered);
    } else if (result?.isPartialSuccess == true) {
      Toast.showInfo(
        context,
        message: result?.message ?? localizations.space_scene_partial_success,
      );
    } else {
      Toast.showError(
        context,
        message: result?.message ?? localizations.action_failed,
      );
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_scenes, _devices]),
    builder: _build,
  );

  Widget _build(BuildContext context, Widget? _) {
    final localizations = AppLocalizations.of(context)!;
    final tile = widget.tile;
    final scene = _scenes.getScene(tile.scene);

    if (scene == null) {
      return TileNotice(
        icon: MdiIcons.helpCircleOutline,
        title: localizations.tile_scene_missing,
        message: localizations.tile_check_admin,
        rowSpan: tile.rowSpan,
        colSpan: tile.colSpan,
      );
    }

    final runnable = scene.enabled && scene.triggerable;
    final active = runnable && isSceneActive(scene, _devices);
    final state = !runnable
        ? localizations.tile_scene_off
        : _running
        ? localizations.tile_scene_running
        : active
        ? localizations.tile_scene_active
        : localizations.tile_scene_run;

    return ButtonTileWidget(
      rowSpan: tile.rowSpan,
      colSpan: tile.colSpan,
      icon: tile.icon ?? scene.iconData,
      title: scene.name,
      status: state,
      semanticLabel: !runnable
          ? null
          : active || _running
          ? '${localizations.room_scene_run(scene.name)}, $state'
          : localizations.room_scene_run(scene.name),
      isOn: active,
      isSelected: active,
      isDisabled: !runnable,
      iconColor: Theme.of(context).neutrals.textPrimary,
      onTap: _run,
    );
  }
}
