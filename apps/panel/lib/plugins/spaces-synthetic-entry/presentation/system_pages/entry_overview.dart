import 'dart:math' as math;

import 'package:event_bus/event_bus.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/api/models/scenes_module_data_scene_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/bottom_sheet_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/utils/camera_devices.dart';
import 'package:fastybird_smart_panel/modules/deck/export.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/lock_control.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_commands.dart';
import 'package:fastybird_smart_panel/modules/energy/presentation/widgets/energy_summary_pill.dart';
import 'package:fastybird_smart_panel/modules/energy/repositories/energy_repository.dart';
import 'package:fastybird_smart_panel/modules/scenes/export.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/security_screen.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_lists.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/utils/entry_points.dart';

double _s(double value) => AppSpacings.scale(value);

/// What a lock on the Entry overview reports.
enum EntryLockStatus {
  locked,
  unlocked,
  offline,
  noData;

  AppStatus get tone => switch (this) {
        EntryLockStatus.locked => AppStatus.ok,
        EntryLockStatus.unlocked => AppStatus.warning,
        EntryLockStatus.offline || EntryLockStatus.noData => AppStatus.info,
      };

  IconData get icon => switch (this) {
        EntryLockStatus.locked => MdiIcons.lock,
        EntryLockStatus.unlocked => MdiIcons.lockOpenVariant,
        EntryLockStatus.offline => MdiIcons.wifiOff,
        EntryLockStatus.noData => MdiIcons.lockQuestion,
      };

  String label(AppLocalizations localizations) => switch (this) {
        EntryLockStatus.locked => localizations.security_point_locked,
        EntryLockStatus.unlocked => localizations.security_point_unlocked,
        EntryLockStatus.offline => localizations.security_point_offline,
        EntryLockStatus.noData => localizations.security_point_no_data,
      };

  static EntryLockStatus of(DeviceView device) {
    if (!device.isOnline) return EntryLockStatus.offline;

    return switch (LockControl.of(device)?.isLocked) {
      true => EntryLockStatus.locked,
      false => EntryLockStatus.unlocked,
      null => EntryLockStatus.noData,
    };
  }
}

/// The house modes shown on the Entry overview: the house-mode scenes, or
/// placeholders for an installation that has none.
const List<ScenesModuleDataSceneCategory> entryHouseModeCategories = [
  ScenesModuleDataSceneCategory.away,
  ScenesModuleDataSceneCategory.home,
  ScenesModuleDataSceneCategory.night,
  ScenesModuleDataSceneCategory.movie,
  ScenesModuleDataSceneCategory.party,
];

/// Entry system view, for a door-side panel (docs/display-ui-design-spec.md
/// §6 "Security, Entry"; design canvas "5 · Security, Entry, cameras", Entry
/// overview).
///
/// - The alarm card with the status ring (read-only; the arm control of the
///   alarm keypad epic goes into its slot, see [SecurityAlarmCard]).
/// - House modes under the alarm card on Regular and larger panels, behind
///   the header's home button on Compact ones. They run the house-mode
///   scenes; with none set up they show the four defaults as placeholders.
/// - The locks and cameras: beside the alarm card in landscape, under it in
///   portrait, behind the header's lock button on the square. A lock can be
///   unlocked from its row, after a question.
/// - Header badges in landscape: how many locks are locked and house modes
///   not set up; and the whole-home energy pill.
class EntryOverviewPage extends StatefulWidget {
  final SystemViewItem viewItem;

  const EntryOverviewPage({super.key, required this.viewItem});

  @override
  State<EntryOverviewPage> createState() => _EntryOverviewPageState();
}

class _EntryOverviewPageState extends State<EntryOverviewPage> {
  late final IntentsService _intentsService;
  ScenesService? _scenesService;

  String? _triggeringSceneId;

  /// The house-mode scene last run from this panel; none until one runs.
  String? _activeSceneId;

  @override
  void initState() {
    super.initState();
    _intentsService = locator<IntentsService>();

    try {
      _scenesService = locator<ScenesService>();
    } catch (_) {}
  }

  List<SceneView> get _houseModeScenes {
    try {
      return (_scenesService?.triggerableScenes ?? const [])
          .where((scene) => entryHouseModeCategories.contains(scene.category))
          .toList();
    } catch (_) {
      return const [];
    }
  }

  Future<void> _triggerHouseMode(SceneView scene) async {
    if (_triggeringSceneId != null) return;

    final localizations = AppLocalizations.of(context)!;

    setState(() => _triggeringSceneId = scene.id);

    try {
      final result = await _intentsService.activateScene(
        scene.id,
        localizations: localizations,
      );

      if (!mounted) return;

      setState(() {
        _triggeringSceneId = null;
        if (result.isSuccess) _activeSceneId = scene.id;
      });

      if (result.isSuccess) {
        Toast.showSuccess(context, message: localizations.entry_mode_activated);
      } else if (result.isPartialSuccess) {
        Toast.showInfo(
          context,
          message: result.message ?? localizations.space_scene_partial_success,
        );
      } else if (result.isUnconfirmed) {
        Toast.showWarning(
          context,
          message: result.message ?? localizations.space_scene_unconfirmed,
        );
      } else {
        Toast.showError(
          context,
          message: result.message ?? localizations.action_failed,
        );
      }
    } catch (_) {
      if (!mounted) return;

      setState(() => _triggeringSceneId = null);

      Toast.showError(context, message: localizations.action_failed);
    }
  }

  void _openDevice(String deviceId) {
    Navigator.push(
      context,
      MaterialPageRoute(builder: (context) => DeviceDetailPage(deviceId)),
    );
  }

  void _openCameras() {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (context) =>
            const SecurityScreen(initialTab: SecurityTab.cameras),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final screenService = locator<ScreenService>();
    final listenables = <Listenable>[
      screenService,
      ?_scenesService,
    ];

    return ListenableBuilder(
      listenable: Listenable.merge(listenables),
      builder: (context, _) =>
          Consumer2<SecurityOverlayController, DevicesService>(
        builder: (context, controller, devicesService, _) => _build(
          context,
          screenService: screenService,
          controller: controller,
          devicesService: devicesService,
        ),
      ),
    );
  }

  Widget _build(
    BuildContext context, {
    required ScreenService screenService,
    required SecurityOverlayController controller,
    required DevicesService devicesService,
  }) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final sizeClass = screenService.sizeClass;
    final compact = sizeClass == ScreenSizeClass.compact;
    final square = screenService.isSquare;
    // The header has room for the badges in landscape only; in portrait the
    // lock rows and the house modes are on the page under the alarm card.
    final badges = !compact &&
        MediaQuery.orientationOf(context) == Orientation.landscape;
    final pad = _s(SecurityMetrics.padFor(sizeClass));

    final look = SecurityAlarmLook.of(
      controller.status,
      localizations,
      entryPoints: buildEntryPointsSummary(devicesService),
    );
    final locks =
        devicesService.getDevicesByCategory(DevicesModuleDeviceCategory.lock);
    final cameras = cameraDevicesOf(devicesService);
    final scenes = _houseModeScenes;
    final lockedCount = locks
        .where((lock) => EntryLockStatus.of(lock) == EntryLockStatus.locked)
        .length;

    final alarmCard = SecurityAlarmCard(look: look, sizeClass: sizeClass);

    Widget houseModes({required bool landscape}) => _HouseModeGrid(
          scenes: scenes,
          activeSceneId: _activeSceneId,
          triggeringSceneId: _triggeringSceneId,
          columns: landscape ? 2 : 4,
          stretch: landscape,
          vertical: landscape,
          sizeClass: sizeClass,
          onRun: _triggerHouseMode,
        );

    Widget devices() => _EntryDevices(
          locks: locks,
          camerasCount: cameras.length,
          camerasOnline: cameras.where((camera) => camera.isOnline).length,
          sizeClass: sizeClass,
          onOpen: _openDevice,
          onOpenCameras: _openCameras,
        );

    return Scaffold(
      backgroundColor: theme.neutrals.surfacePage,
      body: SafeArea(
        child: Column(
          children: [
            PageHeader(
              title: widget.viewItem.title,
              subtitle: look.label,
              subtitleColor: look.calm ? null : theme.status(look.tone).text,
              leading: HeaderMainIcon(
                icon: MdiIcons.shieldHome,
                color: securityToneColor(look.tone),
              ),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                spacing: AppSpacings.pMd,
                children: [
                  if (badges && locks.isNotEmpty)
                    _EntryBadge(
                      icon: lockedCount == locks.length
                          ? MdiIcons.lock
                          : MdiIcons.lockOpenVariant,
                      label: localizations.entry_locks_count(
                        lockedCount,
                        locks.length,
                      ),
                      tone: lockedCount == locks.length
                          ? AppStatus.ok
                          : AppStatus.warning,
                    ),
                  if (badges && scenes.isEmpty)
                    _EntryBadge(
                      icon: MdiIcons.informationOutline,
                      label: localizations.entry_house_modes_not_set,
                      tone: AppStatus.info,
                    ),
                  if (!square &&
                      locator.isRegistered<EnergyRepository>() &&
                      locator<EnergyRepository>().isSupported)
                    EnergySummaryPill(
                      spaceId: 'home',
                      onTap: () => locator<EventBus>().fire(
                        NavigateToDeckItemEvent(EnergyViewItem.generateId()),
                      ),
                    ),
                  if (compact)
                    HeaderIconButton(
                      icon: MdiIcons.homeSwitch,
                      semanticLabel: localizations.entry_house_modes,
                      onTap: () => showBottomSheetDialog(
                        context,
                        title: localizations.entry_house_modes,
                        titleIcon: MdiIcons.homeSwitch,
                        content: _HouseModeGrid(
                          scenes: scenes,
                          activeSceneId: _activeSceneId,
                          triggeringSceneId: _triggeringSceneId,
                          columns: 2,
                          stretch: false,
                          vertical: false,
                          sizeClass: sizeClass,
                          onRun: (scene) {
                            Navigator.of(context).pop();
                            _triggerHouseMode(scene);
                          },
                        ),
                      ),
                    ),
                  if (square && (locks.isNotEmpty || cameras.isNotEmpty))
                    HeaderIconButton(
                      icon: lockedCount == locks.length
                          ? MdiIcons.lock
                          : MdiIcons.lockOpenVariant,
                      color: lockedCount == locks.length
                          ? ThemeColors.neutral
                          : ThemeColors.warning,
                      semanticLabel: localizations.entry_locks,
                      onTap: () => showBottomSheetDialog(
                        context,
                        title: localizations.entry_locks,
                        titleIcon: MdiIcons.lock,
                        content: Consumer<DevicesService>(
                          builder: (context, service, _) {
                            final sheetCameras = cameraDevicesOf(service);

                            return _EntryDevices(
                              locks: service.getDevicesByCategory(
                                DevicesModuleDeviceCategory.lock,
                              ),
                              camerasCount: sheetCameras.length,
                              camerasOnline: sheetCameras
                                  .where((camera) => camera.isOnline)
                                  .length,
                              sizeClass: sizeClass,
                              scroll: false,
                              onOpen: (deviceId) {
                                Navigator.of(context).pop();
                                _openDevice(deviceId);
                              },
                              onOpenCameras: () {
                                Navigator.of(context).pop();
                                _openCameras();
                              },
                            );
                          },
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Expanded(
              child: Padding(
                padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    if (square) return alarmCard;

                    if (constraints.maxWidth > constraints.maxHeight) {
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        spacing: pad,
                        children: [
                          Expanded(child: devices()),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              spacing: pad,
                              children: compact
                                  ? [Expanded(child: alarmCard)]
                                  : [
                                      alarmCard,
                                      Expanded(
                                        child: houseModes(landscape: true),
                                      ),
                                    ],
                            ),
                          ),
                        ],
                      );
                    }

                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: pad,
                      children: [
                        alarmCard,
                        if (!compact)
                          // Many house modes scroll instead of pushing the
                          // locks off the page.
                          ConstrainedBox(
                            constraints: BoxConstraints(
                              maxHeight: constraints.maxHeight * 0.4,
                            ),
                            child: houseModes(landscape: false),
                          ),
                        Expanded(child: devices()),
                      ],
                    );
                  },
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A header badge of the Entry overview (locks, house modes not set up).
class _EntryBadge extends StatelessWidget {
  const _EntryBadge({
    required this.icon,
    required this.label,
    required this.tone,
  });

  final IconData icon;
  final String label;
  final AppStatus tone;

  @override
  Widget build(BuildContext context) {
    final palette = Theme.of(context).status(tone);

    return Container(
      constraints: BoxConstraints(minHeight: _s(SecurityMetrics.badgeHeight)),
      padding: EdgeInsets.symmetric(
        horizontal: _s(SecurityMetrics.badgePadding),
        vertical: _s(2),
      ),
      decoration: BoxDecoration(
        color: palette.soft,
        border: Border.all(color: palette.border),
        borderRadius: BorderRadius.circular(_s(SecurityMetrics.badgeHeight)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: _s(4),
        children: [
          Icon(icon, size: _s(SecurityMetrics.badgeIcon), color: palette.text),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: _s(SecurityMetrics.badgeFont),
                fontWeight: FontWeight.w500,
                color: palette.text,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The locks and the cameras of the entry space.
class _EntryDevices extends StatelessWidget {
  const _EntryDevices({
    required this.locks,
    required this.camerasCount,
    required this.camerasOnline,
    required this.sizeClass,
    required this.onOpen,
    required this.onOpenCameras,
    this.scroll = true,
  });

  final List<DeviceView> locks;
  final int camerasCount;

  /// Only cameras that report count as active.
  final int camerasOnline;
  final ScreenSizeClass sizeClass;
  final ValueChanged<String> onOpen;

  /// Opens the Security view on its cameras.
  final VoidCallback onOpenCameras;

  /// Scrolls in its own area; in a sheet the sheet scrolls.
  final bool scroll;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;

    if (locks.isEmpty && camerasCount == 0) {
      return SecurityListState(
        state: AppScreenState.empty,
        icon: MdiIcons.lockOutline,
        title: localizations.entry_no_security_devices,
        sizeClass: sizeClass,
      );
    }

    final sorted = [...locks]..sort((a, b) => a.name.compareTo(b.name));

    final rows = <Widget>[
      for (final lock in sorted)
        _EntryLockRow(
          key: ValueKey('lock-${lock.id}'),
          device: lock,
          sizeClass: sizeClass,
          onOpen: () => onOpen(lock.id),
        ),
      if (camerasCount > 0)
        SecurityListRow(
          icon: MdiIcons.cctv,
          iconColor: theme.neutrals.textSecondary,
          label: localizations.entry_cameras,
          detail: localizations.entry_cameras_status_active(camerasOnline),
          minHeight: SecurityMetrics.lockRowFor(sizeClass),
          onTap: onOpenCameras,
        ),
    ];

    final gap = _s(SecurityMetrics.itemGap);

    if (!scroll) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: gap,
        children: rows,
      );
    }

    return ListView.separated(
      padding: EdgeInsets.zero,
      itemCount: rows.length,
      separatorBuilder: (context, index) => SizedBox(height: gap),
      itemBuilder: (context, index) => rows[index],
    );
  }
}

/// A lock: what it reports, and Unlock while it is locked. The rest of the row
/// opens the device.
class _EntryLockRow extends StatefulWidget {
  const _EntryLockRow({
    super.key,
    required this.device,
    required this.sizeClass,
    required this.onOpen,
  });

  final DeviceView device;
  final ScreenSizeClass sizeClass;
  final VoidCallback onOpen;

  @override
  State<_EntryLockRow> createState() => _EntryLockRowState();
}

class _EntryLockRowState extends State<_EntryLockRow>
    with DeviceStateCommands<_EntryLockRow> {
  @override
  void initState() {
    super.initState();
    devicesService.addListener(_onChanged);
    controlStateService?.addListener(_onChanged);
    // What the lock reported while the row was not there to see it.
    WidgetsBinding.instance.addPostFrameCallback((_) => _onChanged());
  }

  @override
  void dispose() {
    devicesService.removeListener(_onChanged);
    controlStateService?.removeListener(_onChanged);
    super.dispose();
  }

  DeviceView get _device =>
      devicesService.getDevice(widget.device.id) ?? widget.device;

  @override
  String get commandDeviceId => widget.device.id;

  @override
  Iterable<ChannelView> get commandChannels => _device.channels;

  void _onChanged() {
    if (!mounted || isCheckingCommands) return;
    checkCommands();
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final device = _device;
    final lock = LockControl.of(device);
    final status = EntryLockStatus.of(device);
    final state = status == EntryLockStatus.offline
        ? ControlState.idle
        : lock?.stateIn(this) ?? ControlState.idle;
    // What the lock reports stays beside what became of the command.
    final label = [
      status.label(localizations),
      ...switch (state) {
        ControlState.pending => [localizations.outcome_setting],
        ControlState.unconfirmed => [localizations.outcome_not_confirmed],
        _ => const <String>[],
      },
    ].join(' · ');

    return SecurityListRow(
      icon: status.icon,
      iconColor: theme.status(status.tone).text,
      label: device.name,
      detail: label,
      // What became of the command is never cut off beside a long button.
      detailLines: 3,
      detailColor: state == ControlState.unconfirmed
          ? theme.status(AppStatus.warning).text
          : null,
      semanticLabel: '${device.name}, $label',
      minHeight: SecurityMetrics.lockRowFor(widget.sizeClass),
      onTap: widget.onOpen,
      trailing: lock == null || !lock.canUnlock
          ? null
          : SecurityListButton(
              key: ValueKey('unlock-${device.id}'),
              label: localizations.lock_unlock_action,
              semanticLabel: localizations.lock_unlock_named(device.name),
              touchSize: SecurityMetrics.primaryTouch,
              onTap: !device.isOnline || state == ControlState.pending
                  ? null
                  : () => LockControl.confirmUnlock(context, device, this),
            ),
    );
  }
}

/// The house modes as a grid of buttons. With no house-mode scenes the four
/// defaults show as placeholders: dashed, and they do nothing.
class _HouseModeGrid extends StatelessWidget {
  const _HouseModeGrid({
    required this.scenes,
    required this.activeSceneId,
    required this.triggeringSceneId,
    required this.columns,
    required this.stretch,
    required this.vertical,
    required this.sizeClass,
    required this.onRun,
  });

  final List<SceneView> scenes;
  final String? activeSceneId;
  final String? triggeringSceneId;
  final int columns;

  /// Rows share the height given when each keeps its minimum; otherwise
  /// each row is the minimum high, and the grid scrolls when it is bounded.
  final bool stretch;

  /// The icon over the label (landscape); beside it otherwise.
  final bool vertical;

  final ScreenSizeClass sizeClass;
  final ValueChanged<SceneView> onRun;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final busy = triggeringSceneId != null;

    final buttons = scenes.isEmpty
        ? [
            for (final (icon, label) in [
              (MdiIcons.home, localizations.entry_mode_home),
              (MdiIcons.exitRun, localizations.entry_mode_away),
              (MdiIcons.weatherNight, localizations.entry_mode_night),
              (MdiIcons.movieOpen, localizations.entry_mode_movie),
            ])
              _HouseModeButton(
                icon: icon,
                label: label,
                selected: false,
                busy: false,
                placeholder: true,
                vertical: vertical,
                sizeClass: sizeClass,
              ),
          ]
        : [
            for (final scene in scenes)
              _HouseModeButton(
                icon: scene.iconData,
                label: scene.name,
                selected: activeSceneId == scene.id,
                busy: triggeringSceneId == scene.id,
                placeholder: false,
                vertical: vertical,
                sizeClass: sizeClass,
                onTap: busy ? null : () => onRun(scene),
              ),
          ];

    final columns = math.min(this.columns, buttons.length);
    final gap = _s(SecurityMetrics.listGapFor(sizeClass));
    final minHeight = _s(SecurityMetrics.houseModeMinFor(sizeClass));

    final rowCells = <Widget>[];

    for (var i = 0; i < buttons.length; i += columns) {
      final row = buttons.sublist(i, math.min(buttons.length, i + columns));

      rowCells.add(
        Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: gap,
          children: [
            for (final button in row) Expanded(child: button),
            for (var j = row.length; j < columns; j++)
              const Expanded(child: SizedBox.shrink()),
          ],
        ),
      );
    }

    // Every row at its minimum height, scrolling when they do not fit.
    Widget fixedRows({required bool scroll}) {
      final column = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: gap,
        children: [
          for (final cells in rowCells)
            ConstrainedBox(
              constraints: BoxConstraints(minHeight: minHeight),
              child: IntrinsicHeight(child: cells),
            ),
        ],
      );

      return scroll
          ? SingleChildScrollView(padding: EdgeInsets.zero, child: column)
          : column;
    }

    final needed = rowCells.length * minHeight + (rowCells.length - 1) * gap;

    return Semantics(
      container: true,
      label: localizations.entry_house_modes,
      child: LayoutBuilder(
        builder: (context, constraints) {
          final bounded = constraints.hasBoundedHeight;

          // The rows share the height given while each keeps its minimum.
          if (stretch && bounded && needed <= constraints.maxHeight) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: gap,
              children: [
                for (final cells in rowCells) Expanded(child: cells),
              ],
            );
          }

          return fixedRows(scroll: bounded);
        },
      ),
    );
  }
}

class _HouseModeButton extends StatelessWidget {
  const _HouseModeButton({
    required this.icon,
    required this.label,
    required this.selected,
    required this.busy,
    required this.placeholder,
    required this.vertical,
    required this.sizeClass,
    this.onTap,
  });

  final IconData icon;
  final String label;
  final bool selected;

  /// Its scene is being run.
  final bool busy;

  /// A default shown when no house-mode scene exists; it does nothing.
  final bool placeholder;

  final bool vertical;
  final ScreenSizeClass sizeClass;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final accent = theme.accent;
    final radius = BorderRadius.circular(_s(SecurityMetrics.controlRadius));
    final foreground = placeholder
        ? neutrals.textDisabled
        : busy
            ? neutrals.textSecondary
            : selected
                ? accent.text
                : neutrals.textPrimary;
    final iconSize = _s(SecurityMetrics.houseModeIconFor(sizeClass));

    final children = [
      Icon(busy ? MdiIcons.refresh : icon, size: iconSize, color: foreground),
      Flexible(
        child: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          textAlign: TextAlign.center,
          style: TextStyle(
            fontSize: _s(SecurityMetrics.houseModeFontFor(sizeClass)),
            fontWeight: FontWeight.w500,
            color: foreground,
          ),
        ),
      ),
    ];

    final content = Padding(
      padding: EdgeInsets.symmetric(horizontal: _s(6), vertical: _s(4)),
      child: vertical
          ? Column(
              mainAxisAlignment: MainAxisAlignment.center,
              spacing: _s(6),
              children: children,
            )
          : Row(
              mainAxisAlignment: MainAxisAlignment.center,
              spacing: _s(6),
              children: children,
            ),
    );

    final decorated = placeholder
        ? CustomPaint(
            painter: _DashedBorderPainter(
              color: neutrals.borderBase,
              radius: _s(SecurityMetrics.controlRadius),
            ),
            child: content,
          )
        : Ink(
            decoration: BoxDecoration(
              color: selected ? accent.soft : neutrals.surfaceCard,
              border: Border.all(
                color: selected ? accent.text : neutrals.borderLight,
              ),
              borderRadius: radius,
            ),
            child: content,
          );

    return Semantics(
      button: !placeholder,
      selected: selected,
      enabled: onTap != null,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          borderRadius: radius,
          child: decorated,
        ),
      ),
    );
  }
}

class _DashedBorderPainter extends CustomPainter {
  _DashedBorderPainter({required this.color, required this.radius});

  final Color color;
  final double radius;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    final path = Path()
      ..addRRect(
        RRect.fromRectAndRadius(
          (Offset.zero & size).deflate(0.5),
          Radius.circular(radius),
        ),
      );

    const dash = 4.0;
    const gap = 3.0;

    for (final metric in path.computeMetrics()) {
      var distance = 0.0;

      while (distance < metric.length) {
        canvas.drawPath(
          metric.extractPath(distance, distance + dash),
          paint,
        );
        distance += dash + gap;
      }
    }
  }

  @override
  bool shouldRepaint(_DashedBorderPainter old) =>
      old.color != color || old.radius != radius;
}
