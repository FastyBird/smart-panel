import 'dart:async';
import 'dart:math' as math;

import 'package:event_bus/event_bus.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/display_snapshot/service.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/icon.dart';
import 'package:fastybird_smart_panel/core/utils/number.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/bottom_sheet_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/scenes/export.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/spaces/repositories/spaces.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/export.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/room_overview_pills.dart';

double _s(double value) => AppSpacings.scale(value);

/// The Master overview's sizes per class (design canvas "10 · Master and
/// dashboards", Master overview). Design px.
class MasterOverviewMetrics {
  MasterOverviewMetrics._();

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

  /// Page padding and the gap between the page's parts: 6 / 8 / 12.
  static double padFor(ScreenSizeClass c) => _byClass(c, 6, 8, 12);

  /// Between the cards of one part: 4 / 8 / 12.
  static double gapFor(ScreenSizeClass c) => _byClass(c, 4, 8, 12);

  /// Beside each other, the rooms take two parts to the summary's one.
  static const int summaryFlex = 1;
  static const int roomsFlex = 2;

  /// A summary card (not on Compact): 52 / 72 high, the value 20 / 28.
  static double statHeightFor(ScreenSizeClass c) => _byClass(c, 52, 52, 72);
  static double statValueFor(ScreenSizeClass c) => _byClass(c, 20, 20, 28);
  static const double statLabel = 10;
  static const double statPadding = 10;

  static const double sceneGap = 6;

  /// A room's row: 40 / 48 / 60 high, more where its text needs it.
  static double roomHeightFor(ScreenSizeClass c) => _byClass(c, 40, 48, 60);

  /// Rooms stand beside each other while each keeps this width. The canvas
  /// says 165, where the temperature leaves "Living room" no space.
  static double roomMinWidthFor(ScreenSizeClass c) =>
      _byClass(c, 188, 188, 240);
  static double roomIconTileFor(ScreenSizeClass c) => _byClass(c, 28, 32, 40);
  static double roomIconFor(ScreenSizeClass c) => _byClass(c, 16, 18, 22);
  static double roomNameFor(ScreenSizeClass c) => _byClass(c, 12, 12, 14);
  static double roomTemperatureFor(ScreenSizeClass c) =>
      _byClass(c, 18, 18, 22);
  static double roomPaddingFor(ScreenSizeClass c) => _byClass(c, 6, 8, 8);
  static const double roomPaddingEnd = 6;
  static const double roomGap = 8;
  static const double roomState = 10;
  static const double roomStateIcon = 11;
  static const double roomStateGap = 3;
  static const double roomChevron = 14;

  /// The alerts badge in the header.
  static const double badgeHeight = 28;
  static const double badgePadding = 8;
  static const double badgeIcon = 14;
  static const double badgeFont = 12;
}

/// What the Master overview shows of one room.
@immutable
class RoomSummary {
  const RoomSummary({
    required this.id,
    required this.name,
    required this.icon,
    required this.onlineDevices,
    required this.totalDevices,
    this.temperature,
  });

  final String id;
  final String name;
  final IconData icon;
  final int onlineDevices;
  final int totalDevices;

  /// In °C, as reported.
  final double? temperature;

  bool get allOnline => onlineDevices == totalDevices;
}

/// The room's temperature: what its climate says, as on the room's own page,
/// else the first reading of a device that is online.
///
/// Heaters and coolers have a `temperature` too, but that is the one they are
/// set to, so only temperature channels count.
double? masterRoomTemperature(
  ClimateStateModel? climate,
  Iterable<DeviceView> devices,
) {
  final contribution = climate?.temperatureContribution;
  if (contribution?.isUnavailable == true) return null;
  final current = climate?.currentTemperature;
  if (current != null || contribution != null) return current;

  for (final device in devices) {
    if (!device.isOnline) continue;
    for (final channel in device.channels) {
      if (channel.category != DevicesModuleChannelCategory.temperature) {
        continue;
      }
      for (final property in channel.properties) {
        if (property.category != DevicesModulePropertyCategory.temperature) {
          continue;
        }
        final value = property.value?.value;
        if (value is num) return value.toDouble();
      }
    }
  }

  return null;
}

/// Master system view, for a panel that stands for the whole home
/// (docs/display-ui-design-spec.md §6 "Master and dashboards"; design canvas
/// "10 · Master and dashboards").
///
/// - The header says how many rooms there are and how many devices are
///   online, with a badge for active alerts and the home's energy. Compact
///   has no room for the badge, so there the alerts take the header's line.
/// - Rooms, devices online and scenes as cards, from Regular up.
/// - A pill per scene that can be run: beside the rooms in landscape from
///   Regular up, else one scrolling row above them. On the square they are
///   behind a header button.
/// - A row per room; it opens the room's overview.
class MasterOverviewPage extends StatefulWidget {
  final SystemViewItem viewItem;

  const MasterOverviewPage({super.key, required this.viewItem});

  @override
  State<MasterOverviewPage> createState() => _MasterOverviewPageState();
}

class _MasterOverviewPageState extends State<MasterOverviewPage> {
  final IntentsService _intentsService = locator<IntentsService>();

  final DisplaySnapshotService? _snapshots = _find();
  bool _openingRoom = false;
  final SpacesRepository? _spacesRepository = _find();
  final SpacesService? _spacesService = _find();
  final DevicesService? _devicesService = _find();
  final ScenesService? _scenesService = _find();
  final SecurityOverlayController? _securityController = _find();
  final EnergyRepository? _energyRepository = _find();

  /// The temperatures' unit: the display's own, else the system's.
  final DisplayRepository? _displayRepository = _find();
  final Listenable? _systemConfig = _findSystemConfig();

  String? _triggeringSceneId;

  static T? _find<T extends Object>() =>
      locator.isRegistered<T>() ? locator<T>() : null;

  static Listenable? _findSystemConfig() {
    try {
      return locator<ConfigModuleService>()
          .getModuleRepository<SystemConfigModel>('system-module');
    } catch (_) {
      // The system configuration is not loaded yet.
      return null;
    }
  }

  /// The page's own space is one of the spaces, so with none at all they are
  /// not there yet, or did not load.
  AppScreenState? get _error => _spacesService?.spacesList.isNotEmpty == true
      ? null
      : AppScreenState.error;

  bool get _isLoading {
    final repository = _spacesRepository;
    if (_error == null || repository == null) return false;

    // The service takes over what was loaded a moment later.
    return repository.isLoading || repository.spaces.isNotEmpty;
  }

  List<RoomSummary> _roomSummaries() {
    final spaces = _spacesService;
    if (spaces == null) return const [];
    final master = _snapshots?.current?.master;
    if (master != null) {
      final rows = {for (final row in master.rooms) row.spaceId: row};
      return [
        for (final room in spaces.rooms)
          if (rows[room.id] case final summary?)
            RoomSummary(
              id: room.id,
              name: room.name,
              icon: resolveSpaceIcon(room.icon, room.category),
              onlineDevices: summary.onlineDevices,
              totalDevices: summary.totalDevices,
              temperature: summary.temperature?.toDouble(),
            ),
      ];
    }

    return [
      for (final room in spaces.rooms)
        if (_devicesService?.getDevicesForRoom(room.id) ?? const <DeviceView>[]
            case final devices)
          RoomSummary(
            id: room.id,
            name: room.name,
            icon: resolveSpaceIcon(room.icon, room.category),
            onlineDevices: devices.where((device) => device.isOnline).length,
            totalDevices: devices.length,
            temperature: masterRoomTemperature(
              spaces.getClimateState(room.id),
              devices,
            ),
          ),
    ];
  }

  void _retry() {
    if (_snapshots != null) {
      unawaited(_snapshots.refresh());
    } else {
      unawaited(_spacesRepository?.fetchAll());
    }
  }

  Future<void> _triggerScene(SceneView scene) async {
    if (_triggeringSceneId != null) return;

    final localizations = AppLocalizations.of(context)!;

    setState(() => _triggeringSceneId = scene.id);

    IntentResult? result;
    try {
      result = await _intentsService.activateScene(
        scene.id,
        localizations: localizations,
      );
    } catch (_) {
      // Said below, like any other failure.
    }

    if (!mounted) return;

    setState(() => _triggeringSceneId = null);

    if (result?.isSuccess == true) {
      Toast.showSuccess(context, message: localizations.space_scene_triggered);
    } else if (result?.isPartialSuccess == true) {
      Toast.showInfo(
        context,
        message: result?.message ?? localizations.space_scene_partial_success,
      );
    } else if (result?.isUnconfirmed == true) {
      Toast.showWarning(
        context,
        message: result?.message ?? localizations.space_scene_unconfirmed,
      );
    } else {
      Toast.showError(
        context,
        message: result?.message ?? localizations.action_failed,
      );
    }
  }

  Future<void> _openRoom(RoomSummary room) async {
    if (_openingRoom) return;
    _openingRoom = true;
    var entered = false;
    try {
      if (_snapshots != null) {
        final loaded = await _snapshots.selectMasterRoom(room.id);
        if (!mounted) return;
        if (loaded != DisplaySnapshotResult.ready ||
            _snapshots.current?.master?.openRoomId != room.id) {
          Toast.showError(
            context,
            message: AppLocalizations.of(context)!.room_overview_load_failed,
          );
          return;
        }
      }
      _intentsService.setRoomContextIntent(room.id);
      entered = true;
      await Navigator.push(
        context,
        MaterialPageRoute<void>(builder: (_) => _MasterRoomPage(room: room)),
      );
    } finally {
      // The room GET can complete after this widget leaves the tree.
      // Release only this selection, never a newer room or another pairing.
      if (_snapshots != null && entered && mounted) {
        _intentsService.setRoomContext(null);
      }
      await _snapshots?.releaseMasterRoom(room.id);
      _openingRoom = false;
    }
  }

  void _openEnergy() => locator<EventBus>().fire(
    NavigateToDeckItemEvent(EnergyViewItem.generateId()),
  );

  void _openScenes(List<SceneView> scenes) {
    showBottomSheetDialog(
      context,
      title: AppLocalizations.of(context)!.master_scenes,
      titleIcon: MdiIcons.movieOpenPlay,
      contentPadding: EdgeInsets.symmetric(
        horizontal: _s(
          SheetMetrics.paddingFor(locator<ScreenService>().sizeClass),
        ),
      ),
      content: _MasterScenes(
        scenes: scenes,
        triggeringSceneId: _triggeringSceneId,
        wrap: true,
        onRun: (scene) {
          Navigator.of(context).pop();
          _triggerScene(scene);
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final screenService = locator<ScreenService>();

    return ListenableBuilder(
      listenable: Listenable.merge([
        screenService,
        _snapshots,
        _spacesRepository,
        _spacesService,
        _devicesService,
        _scenesService,
        _securityController,
        _energyRepository,
        _displayRepository,
        _systemConfig,
      ]),
      builder: (context, _) => _build(context, screenService),
    );
  }

  Widget _build(BuildContext context, ScreenService screenService) {
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final sizeClass = screenService.sizeClass;
    final compact = sizeClass == ScreenSizeClass.compact;
    final square = screenService.isSquare;
    final pad = _s(MasterOverviewMetrics.padFor(sizeClass));

    final loading = _isLoading;
    final ready = !loading && _error == null;
    final rooms = ready ? _roomSummaries() : const <RoomSummary>[];
    final scenes = ready
        ? _scenesService?.triggerableScenes ?? const <SceneView>[]
        : const <SceneView>[];
    final devices = _devicesService?.devicesList ?? const <DeviceView>[];
    final master = _snapshots?.current?.master;
    final online =
        master?.onlineDevices ??
        devices.where((device) => device.isOnline).length;
    final total = master?.totalDevices ?? devices.length;
    final alerts = _securityController?.status.activeAlertsCount ?? 0;
    final alertsText = localizations.sensors_state_alerts(alerts);
    final roomsText = localizations.master_rooms_count(rooms.length);
    final alertsInLine = compact && alerts > 0;

    final header = PageHeader(
      title: widget.viewItem.title,
      icon: MdiIcons.home,
      subtitle: alertsInLine
          ? alertsText
          : !ready
          ? null
          : compact
          ? roomsText
          : '$roomsText · ${localizations.master_devices_online_of(online, total)}',
      subtitleIcon: alertsInLine ? MdiIcons.alertOutline : null,
      subtitleColor: alertsInLine ? theme.status(AppStatus.danger).text : null,
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.pMd,
        children: [
          if (square && scenes.isNotEmpty)
            HeaderIconButton(
              icon: MdiIcons.movieOpenPlay,
              semanticLabel: localizations.master_scenes,
              onTap: () => _openScenes(scenes),
            ),
          if (!compact && alerts > 0) _AlertsBadge(label: alertsText),
          // The square has no room for it beside the title and the scenes;
          // Energy has its own page there.
          if (!square && _energyRepository?.isSupported == true)
            RoomEnergyPill(
              spaceId: 'home',
              showProduction: !compact && screenService.isLandscape,
              onTap: _openEnergy,
            ),
        ],
      ),
    );

    return Scaffold(
      backgroundColor: theme.neutrals.surfacePage,
      body: SafeArea(
        child: loading
            ? PageSkeleton(header: header)
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  header,
                  Expanded(
                    child: Padding(
                      padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
                      child: !ready
                          ? _MasterState(
                              state: AppScreenState.error,
                              title: localizations.master_error_title,
                              message: localizations.master_error_message,
                              onAction: _spacesRepository == null
                                  ? null
                                  : _retry,
                            )
                          : LayoutBuilder(
                              builder: (context, constraints) => _body(
                                context,
                                rooms: rooms,
                                scenes: scenes,
                                devices: '$online/$total',
                                sizeClass: sizeClass,
                                square: square,
                                landscape:
                                    constraints.maxWidth >
                                    constraints.maxHeight,
                              ),
                            ),
                    ),
                  ),
                ],
              ),
      ),
    );
  }

  Widget _body(
    BuildContext context, {
    required List<RoomSummary> rooms,
    required List<SceneView> scenes,
    required String devices,
    required ScreenSizeClass sizeClass,
    required bool square,
    required bool landscape,
  }) {
    final localizations = AppLocalizations.of(context)!;
    final compact = sizeClass == ScreenSizeClass.compact;
    final pad = _s(MasterOverviewMetrics.padFor(sizeClass));
    final gap = _s(MasterOverviewMetrics.gapFor(sizeClass));
    final beside = landscape && !compact;

    final roomsPart = rooms.isEmpty
        ? _MasterState(
            state: AppScreenState.notConfigured,
            title: localizations.master_no_rooms_title,
            message: localizations.master_no_rooms_message,
          )
        : _MasterRooms(rooms: rooms, sizeClass: sizeClass, onOpen: _openRoom);

    if (square) return roomsPart;

    final summary = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: gap,
      children: [
        if (!compact)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: gap,
              children: [
                for (final (value, label) in [
                  ('${rooms.length}', localizations.master_rooms),
                  (devices, localizations.master_devices_online),
                  ('${scenes.length}', localizations.master_scenes),
                ])
                  Expanded(
                    child: _StatCard(
                      value: value,
                      label: label,
                      sizeClass: sizeClass,
                    ),
                  ),
              ],
            ),
          ),
        if (scenes.isNotEmpty)
          _MasterScenes(
            scenes: scenes,
            triggeringSceneId: _triggeringSceneId,
            wrap: beside,
            onRun: _triggerScene,
          ),
      ],
    );

    if (beside) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: pad,
        children: [
          Expanded(
            flex: MasterOverviewMetrics.summaryFlex,
            child: SingleChildScrollView(child: summary),
          ),
          Expanded(flex: MasterOverviewMetrics.roomsFlex, child: roomsPart),
        ],
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: pad,
      children: [
        if (!compact || scenes.isNotEmpty) summary,
        Expanded(child: roomsPart),
      ],
    );
  }
}

/// The active alerts in the header.
class _AlertsBadge extends StatelessWidget {
  const _AlertsBadge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final danger = theme.status(AppStatus.danger);

    return Container(
      constraints: BoxConstraints(
        minHeight: _s(MasterOverviewMetrics.badgeHeight),
      ),
      padding: EdgeInsets.symmetric(
        horizontal: _s(MasterOverviewMetrics.badgePadding),
      ),
      decoration: ShapeDecoration(
        color: danger.soft,
        shape: StadiumBorder(
          side: BorderSide(color: danger.border, width: _s(1)),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.pSm,
        children: [
          Icon(
            MdiIcons.alertOutline,
            size: _s(MasterOverviewMetrics.badgeIcon),
            color: danger.text,
          ),
          Text(
            label,
            maxLines: 1,
            style: TextStyle(
              color: theme.neutrals.textPrimary,
              fontSize: _s(MasterOverviewMetrics.badgeFont),
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }
}

/// One number of the home and what it counts.
class _StatCard extends StatelessWidget {
  const _StatCard({
    required this.value,
    required this.label,
    required this.sizeClass,
  });

  final String value;
  final String label;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;

    return MergeSemantics(
      child: BaseCard(
        padding: EdgeInsets.symmetric(
          horizontal: _s(MasterOverviewMetrics.statPadding),
          vertical: AppSpacings.pSm,
        ),
        child: ConstrainedBox(
          constraints: BoxConstraints(
            // The card's outline and its padding are part of the height.
            minHeight:
                _s(MasterOverviewMetrics.statHeightFor(sizeClass)) -
                2 * AppSpacings.pSm -
                _s(2),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: _s(2),
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  value,
                  maxLines: 1,
                  style: TextStyle(
                    color: neutrals.textPrimary,
                    fontFamily: AppNumeralFont.family,
                    fontSize: _s(MasterOverviewMetrics.statValueFor(sizeClass)),
                    fontWeight: AppNumeralFont.value,
                    height: 1,
                  ),
                ),
              ),
              Text(
                label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: neutrals.textSecondary,
                  fontSize: _s(MasterOverviewMetrics.statLabel),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The scenes as pills: wrapped, or one row that scrolls sideways.
class _MasterScenes extends StatelessWidget {
  const _MasterScenes({
    required this.scenes,
    required this.triggeringSceneId,
    required this.wrap,
    required this.onRun,
  });

  final List<SceneView> scenes;
  final String? triggeringSceneId;
  final bool wrap;
  final ValueChanged<SceneView> onRun;

  @override
  Widget build(BuildContext context) {
    final gap = _s(MasterOverviewMetrics.sceneGap);
    final pills = [
      for (final scene in scenes)
        RoomScenePill(
          key: ValueKey('scene-${scene.id}'),
          name: scene.name,
          icon: scene.iconData,
          running: scene.id == triggeringSceneId,
          onTap: triggeringSceneId == null ? () => onRun(scene) : null,
        ),
    ];

    return wrap
        ? Wrap(spacing: gap, runSpacing: gap, children: pills)
        : SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(spacing: gap, children: pills),
          );
  }
}

/// The rooms, as many beside each other as fit.
class _MasterRooms extends StatelessWidget {
  const _MasterRooms({
    required this.rooms,
    required this.sizeClass,
    required this.onOpen,
  });

  final List<RoomSummary> rooms;
  final ScreenSizeClass sizeClass;
  final ValueChanged<RoomSummary> onOpen;

  @override
  Widget build(BuildContext context) {
    final gap = _s(MasterOverviewMetrics.gapFor(sizeClass));

    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = math.max(
          1,
          (constraints.maxWidth + gap) ~/
              (_s(MasterOverviewMetrics.roomMinWidthFor(sizeClass)) + gap),
        );

        return ListView.separated(
          padding: EdgeInsets.zero,
          itemCount: (rooms.length / columns).ceil(),
          separatorBuilder: (context, _) => SizedBox(height: gap),
          itemBuilder: (context, row) => IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: gap,
              children: [
                for (var i = row * columns; i < (row + 1) * columns; i++)
                  Expanded(
                    child: i < rooms.length
                        ? _RoomRow(
                            key: ValueKey('room-${rooms[i].id}'),
                            room: rooms[i],
                            sizeClass: sizeClass,
                            onTap: () => onOpen(rooms[i]),
                          )
                        : const SizedBox.shrink(),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// A room: its name, how many of its devices are online and its temperature.
class _RoomRow extends StatelessWidget {
  const _RoomRow({
    super.key,
    required this.room,
    required this.sizeClass,
    required this.onTap,
  });

  final RoomSummary room;
  final ScreenSizeClass sizeClass;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final accent = theme.accent;
    final stateColor = room.allOnline
        ? neutrals.textSecondary
        : theme.status(AppStatus.warning).text;
    final tile = _s(MasterOverviewMetrics.roomIconTileFor(sizeClass));
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppBorderRadius.base),
      side: BorderSide(color: neutrals.borderLight, width: _s(1)),
    );

    final reported = room.temperature;
    final temperature = reported == null
        ? null
        : '${NumberUtils.formatDecimal(UnitConverter.convertTemperature(reported, DisplayUnits.fromLocator().temperature), decimalPlaces: 1)}°';
    final state = room.totalDevices == 0
        ? localizations.room_overview_device_count(0)
        : localizations.master_room_online(
            room.onlineDevices,
            room.totalDevices,
          );
    final spokenState = room.totalDevices == 0
        ? state
        : localizations.master_devices_online_of(
            room.onlineDevices,
            room.totalDevices,
          );

    return Semantics(
      container: true,
      button: true,
      label: [room.name, spokenState, ?temperature].join(', '),
      onTap: onTap,
      excludeSemantics: true,
      child: Material(
        color: neutrals.surfaceCard,
        shape: shape,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          customBorder: shape,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minHeight: _s(MasterOverviewMetrics.roomHeightFor(sizeClass)),
            ),
            child: Padding(
              padding: EdgeInsetsDirectional.only(
                start: _s(MasterOverviewMetrics.roomPaddingFor(sizeClass)),
                end: _s(MasterOverviewMetrics.roomPaddingEnd),
                top: AppSpacings.pXs,
                bottom: AppSpacings.pXs,
              ),
              child: Row(
                spacing: _s(MasterOverviewMetrics.roomGap),
                children: [
                  Container(
                    width: tile,
                    height: tile,
                    decoration: BoxDecoration(
                      color: accent.soft,
                      borderRadius: BorderRadius.circular(AppBorderRadius.base),
                    ),
                    child: Icon(
                      room.icon,
                      size: _s(MasterOverviewMetrics.roomIconFor(sizeClass)),
                      color: accent.text,
                    ),
                  ),
                  Expanded(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      spacing: _s(1),
                      children: [
                        Text(
                          room.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: neutrals.textPrimary,
                            fontSize: _s(
                              MasterOverviewMetrics.roomNameFor(sizeClass),
                            ),
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                        Row(
                          spacing: _s(MasterOverviewMetrics.roomStateGap),
                          children: [
                            if (!room.allOnline)
                              Icon(
                                MdiIcons.alertOutline,
                                size: _s(MasterOverviewMetrics.roomStateIcon),
                                color: stateColor,
                              ),
                            Flexible(
                              child: Text(
                                state,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  color: stateColor,
                                  fontSize: _s(MasterOverviewMetrics.roomState),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  if (temperature != null)
                    Text(
                      temperature,
                      maxLines: 1,
                      style: TextStyle(
                        color: neutrals.textPrimary,
                        fontFamily: AppNumeralFont.family,
                        fontSize: _s(
                          MasterOverviewMetrics.roomTemperatureFor(sizeClass),
                        ),
                        fontWeight: AppNumeralFont.value,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  Icon(
                    MdiIcons.chevronRight,
                    size: _s(MasterOverviewMetrics.roomChevron),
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

/// A state template in the place of the content it stands for.
class _MasterState extends StatelessWidget {
  const _MasterState({
    required this.state,
    required this.title,
    required this.message,
    this.onAction,
  });

  final AppScreenState state;
  final String title;
  final String message;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => BaseCard(
    width: double.infinity,
    child: Center(
      child: SingleChildScrollView(
        child: StateTemplate(
          state: state,
          title: title,
          message: message,
          icon: state == AppScreenState.notConfigured ? MdiIcons.home : null,
          onAction: onAction,
        ),
      ),
    ),
  );
}

/// A room's overview opened from the Master overview: it is not a page of
/// this panel's deck, so it says which room it is and leads back. Its domain
/// cards push the room's domain view the same way.
class _MasterRoomPage extends StatelessWidget {
  const _MasterRoomPage({required this.room});

  final RoomSummary room;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Theme.of(context).neutrals.surfacePage,
    body: SafeArea(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          PageHeader(
            title: room.name,
            icon: room.icon,
            onBack: () => Navigator.of(context).pop(),
          ),
          Expanded(
            child: RoomOverviewPage(
              viewItem: SystemViewItem(
                id: SystemViewItem.generateId(SystemViewType.room, room.id),
                viewType: SystemViewType.room,
                roomId: room.id,
                title: room.name,
              ),
              onOpenDomain: (domain) => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => _MasterDomainPage(room: room, domain: domain),
                ),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

/// A room's domain view opened from a room on the Master overview. The view
/// keeps its own header, which leads back to the room.
class _MasterDomainPage extends StatelessWidget {
  const _MasterDomainPage({required this.room, required this.domain});

  final RoomSummary room;
  final DomainType domain;

  @override
  Widget build(BuildContext context) => PageBackScope(
    onBack: () => Navigator.of(context).pop(),
    child: buildDeckItemWidget(
      DomainViewItem(
        id: DomainViewItem.generateId(domain, room.id),
        domainType: domain,
        roomId: room.id,
        title: room.name,
        deviceCount: 0,
      ),
    ),
  );
}
