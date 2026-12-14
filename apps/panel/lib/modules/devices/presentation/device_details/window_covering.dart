import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/controllers/channels/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/controllers/devices/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_channels_section.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_detail_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_landscape_layout.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/window_covering.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/window_covering.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/widgets/domain_view.dart'
    show HeroButtonData, HeroButtonRow;
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Window covering device detail page.
///
/// Shows a window covering control interface with position slider,
/// tilt control (if supported), and quick action buttons.
class WindowCoveringDeviceDetail extends StatefulWidget {
  final WindowCoveringDeviceView _device;
  final String? initialChannelId;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const WindowCoveringDeviceDetail({
    super.key,
    required WindowCoveringDeviceView device,
    this.initialChannelId,
    this.onBack,
    this.config,
  }) : _device = device;

  @override
  State<WindowCoveringDeviceDetail> createState() =>
      _WindowCoveringDeviceDetailState();
}

class _WindowCoveringDeviceDetailState extends State<WindowCoveringDeviceDetail> {
  final ScreenService _screenService = locator<ScreenService>();
  final DevicesService _devicesService = locator<DevicesService>();
  DeviceControlStateService? _deviceControlStateService;

  // Device controller for multi-channel support
  WindowCoveringDeviceController? _deviceController;

  // Selected channel index for multi-channel devices
  int _selectedChannelIndex = 0;

  // Debounce timers for sliders
  Timer? _positionDebounceTimer;
  Timer? _tiltDebounceTimer;

  // Local position/tilt for immediate slider feedback
  int? _localPosition;
  int? _localTilt;

  /// Per-slider dragging flags to suppress full-screen rebuilds from external
  /// state updates while the user is actively dragging any slider.
  bool _isDraggingPosition = false;
  bool _isDraggingTilt = false;

  // Selected preset index (null = no preset selected)
  int? _selectedPresetIndex;

  static const _debounceDuration = Duration(milliseconds: 150);

  /// Whether the hero shows the tilt instead of the position.
  bool _tiltMode = false;

  /// Notified on every change, so the square's list sheet follows.
  final ValueNotifier<int> _sheetVersion = ValueNotifier(0);

  // Presets configuration
  static final _presets = [
    _Preset(type: _PresetType.morning, icon: MdiIcons.weatherSunsetUp, position: 100, tiltAngle: 0),
    _Preset(type: _PresetType.day, icon: MdiIcons.whiteBalanceSunny, position: 75, tiltAngle: 30),
    _Preset(type: _PresetType.evening, icon: MdiIcons.weatherSunsetDown, position: 30, tiltAngle: 60),
    _Preset(type: _PresetType.night, icon: MdiIcons.moonWaningCrescent, position: 0, tiltAngle: 90),
    _Preset(type: _PresetType.privacy, icon: MdiIcons.lock, position: 0, tiltAngle: 45),
    _Preset(type: _PresetType.away, icon: MdiIcons.home, position: 0, tiltAngle: 90),
  ];

  @override
  void initState() {
    super.initState();

    // Initialize selected channel index from initialChannelId if provided
    if (widget.initialChannelId != null) {
      final index = widget._device.windowCoveringChannels
          .indexWhere((c) => c.id == widget.initialChannelId);
      if (index >= 0) {
        _selectedChannelIndex = index;
      }
    }

    _devicesService.addListener(_onDeviceChanged);

    _deviceControlStateService = _tryLocator<DeviceControlStateService>(
      'DeviceControlStateService',
      onSuccess: (s) => s.addListener(_onControlStateChanged),
    );

    _initController();
  }

  void _initController() {
    final controlState = _deviceControlStateService;
    if (controlState != null) {
      _deviceController = WindowCoveringDeviceController(
        device: _device,
        controlState: controlState,
        devicesService: _devicesService,
        onError: _onControllerError,
      );

      // Ensure selected index is valid
      final controllers = _deviceController?.windowCoverings ?? [];
      if (_selectedChannelIndex >= controllers.length) {
        _selectedChannelIndex = 0;
      }
    }
  }

  /// Get all channel controllers from device controller
  List<WindowCoveringChannelController> get _channelControllers =>
      _deviceController?.windowCoverings ?? [];

  /// Whether the device has multiple window covering channels
  bool get _isMultiChannel => _device.windowCoveringChannels.length > 1;

  /// Currently selected channel controller
  WindowCoveringChannelController? get _controller {
    final controllers = _channelControllers;
    if (controllers.isEmpty) return null;
    if (_selectedChannelIndex < 0 || _selectedChannelIndex >= controllers.length) {
      return null;
    }
    return controllers[_selectedChannelIndex];
  }

  /// Currently selected channel view
  WindowCoveringChannelView get _selectedChannel {
    final channels = _device.windowCoveringChannels;
    if (_selectedChannelIndex < 0 || _selectedChannelIndex >= channels.length) {
      return channels.first;
    }
    return channels[_selectedChannelIndex];
  }

  T? _tryLocator<T extends Object>(String debugLabel, {void Function(T)? onSuccess}) {
    try {
      final s = locator<T>();
      onSuccess?.call(s);
      return s;
    } catch (e) {
      if (kDebugMode) {
        debugPrint(
            '[WindowCoveringDeviceDetail] Failed to get $debugLabel: $e');
      }
      return null;
    }
  }

  void _showActionFailed() {
    if (mounted) {
      final localizations = AppLocalizations.of(context)!;
      Toast.showError(context, message: localizations.action_failed);
    }
  }

  void _onControllerError(String propertyId, Object error) {
    if (kDebugMode) {
      debugPrint(
          '[WindowCoveringDeviceDetail] Controller error for $propertyId: $error');
    }

    _showActionFailed();

    // Clear local values on error
    _localPosition = null;
    _localTilt = null;

    if (mounted) {
      setState(() {});
    }
  }

  @override
  void dispose() {
    _positionDebounceTimer?.cancel();
    _tiltDebounceTimer?.cancel();
    _devicesService.removeListener(_onDeviceChanged);
    _deviceControlStateService?.removeListener(_onControlStateChanged);
    _sheetVersion.dispose();
    super.dispose();
  }

  @override
  void setState(VoidCallback fn) {
    super.setState(fn);
    _sheetVersion.value++;
  }

  void _onDeviceChanged() {
    if (!mounted || _isDraggingPosition || _isDraggingTilt) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !_isDraggingPosition && !_isDraggingTilt) {
        _checkConvergence();
        setState(() {});
      }
    });
  }

  @override
  void didUpdateWidget(covariant WindowCoveringDeviceDetail oldWidget) {
    super.didUpdateWidget(oldWidget);
    _initController();
  }

  void _checkConvergence() {
    final controlState = _deviceControlStateService;
    if (controlState == null) return;

    final deviceId = _device.id;

    // Check convergence for all channels
    for (final channel in _device.windowCoveringChannels) {
      final channelId = channel.id;

      // Check position property
      controlState.checkPropertyConvergence(
        deviceId,
        channelId,
        channel.positionProp.id,
        channel.position,
        tolerance: 1.0,
      );

      // Check tilt property (if available)
      final tiltProp = channel.tiltProp;
      if (tiltProp != null) {
        controlState.checkPropertyConvergence(
          deviceId,
          channelId,
          tiltProp.id,
          channel.tilt,
          tolerance: 1.0,
        );
      }
    }

    // Note: Don't clear local values here - they should only be cleared when:
    // 1. The debounce timer fires and command is sent (optimistic state takes over)
    // 2. An error occurs (in _onControllerError)
    // Clearing here during the debounce period causes visual glitches.
  }

  void _onControlStateChanged() {
    if (mounted && !_isDraggingPosition && !_isDraggingTilt) setState(() {});
  }

  WindowCoveringDeviceView get _device {
    final updated = _devicesService.getDevice(widget._device.id);
    if (updated is WindowCoveringDeviceView) {
      return updated;
    }
    return widget._device;
  }

  // --------------------------------------------------------------------------
  // STATE HELPERS
  // --------------------------------------------------------------------------

  // Get current position (local value takes precedence for smooth slider)
  int get _position => _localPosition ?? _controller?.position ?? _selectedChannel.position;

  // Get current tilt (local value takes precedence for smooth slider)
  int get _tiltAngle => _localTilt ?? _controller?.tilt ?? _selectedChannel.tilt;

  // --------------------------------------------------------------------------
  // CONTROL HANDLERS
  // --------------------------------------------------------------------------

  void _handleOpen() {
    final controller = _controller;
    if (controller == null) return;

    controller.open();
    setState(() {});
  }

  void _handleClose() {
    final controller = _controller;
    if (controller == null) return;

    controller.close();
    setState(() {});
  }

  void _handleStop() {
    final controller = _controller;
    if (controller == null) return;

    controller.stop();
    setState(() {});
  }
  // --------------------------------------------------------------------------
  // CONTROL FEEDBACK
  // --------------------------------------------------------------------------

  /// The feedback state of the position (or the tilt): Setting while a
  /// change is pending or settling, Not confirmed once the settling window
  /// passed without the cover confirming it.
  ControlState _controlStateOf({required bool tilt}) {
    final service = _deviceControlStateService;
    if (service == null) return ControlState.idle;
    final channel = _selectedChannel;
    final propertyId = tilt ? channel.tiltProp?.id : channel.positionProp.id;
    if (propertyId == null) return ControlState.idle;

    final state = service.getState(_device.id, channel.id, propertyId);
    if (state == null) return ControlState.idle;
    if (state.isMixed) return ControlState.unconfirmed;
    if (state.isPending || state.isSettling) return ControlState.pending;

    return ControlState.idle;
  }

  /// Whether the hero shows and sets the tilt instead of the position.
  bool get _showsTilt => _tiltMode && _selectedChannel.hasTilt;

  bool get _showsHeader => widget.config?.showHeader ?? true;

  /// Without the header on the square, the hero opens the list (channels,
  /// presets, status) that the header button opens otherwise.
  HeroButtonData? _listButton(
    BuildContext context,
    AppLocalizations localizations,
    ScreenSizeClass sizeClass,
  ) {
    if (_showsHeader ||
        DeviceDetailLayout.showsSections() ||
        _buildSections(context, sizeClass).isEmpty) {
      return null;
    }

    return HeroButtonData(
      key: const ValueKey('cover-list'),
      label: localizations.window_covering_presets_label,
      icon: MdiIcons.dotsHorizontal,
      onTap: _showSectionsSheet,
    );
  }

  // --------------------------------------------------------------------------
  // BUILD METHODS
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final localizations = AppLocalizations.of(context)!;
    final showHeader = widget.config?.showHeader ?? true;

    final lastSeenText = _device.lastStateChange != null
        ? DatetimeUtils.formatTimeAgo(_device.lastStateChange!, localizations)
        : null;

    return ListenableBuilder(
      listenable: _screenService,
      builder: (context, _) {
        final sizeClass = _screenService.sizeClass;
        final pad = DeviceLayoutMetrics.pad(sizeClass);

        final body = Stack(
          children: [
            Padding(
              padding: EdgeInsets.only(top: showHeader ? 0 : pad),
              child: DeviceDetailLayout(
                sizeClass: sizeClass,
                hero: _buildHero(context, sizeClass),
                sections: _buildSections(context, sizeClass),
              ),
            ),
            if (!_device.isOnline)
              DeviceOfflineState(
                isDark: theme.brightness == Brightness.dark,
                lastSeenText: lastSeenText,
              ),
          ],
        );

        if (!showHeader) return body;

        return Scaffold(
          backgroundColor: theme.neutrals.surfacePage,
          body: SafeArea(
            child: Column(
              children: [
                _buildHeader(context, localizations, lastSeenText, sizeClass),
                Expanded(child: body),
              ],
            ),
          ),
        );
      },
    );
  }

  // --------------------------------------------------------------------------
  // HEADER
  // --------------------------------------------------------------------------

  Widget _buildHeader(
    BuildContext context,
    AppLocalizations localizations,
    String? lastSeenText,
    ScreenSizeClass sizeClass,
  ) {
    final theme = Theme.of(context);
    final isOnline = _device.isOnline;
    final iconData =
        widget.config?.iconOverride ?? buildDeviceIcon(_device.category, _device.icon);
    final showBack = widget.config?.showBackButton ?? true;
    final controlState = _controlStateOf(tilt: false);

    final String subtitle;
    var warning = true;
    if (!isOnline) {
      subtitle = lastSeenText == null
          ? localizations.device_status_offline
          : localizations.device_offline_line(lastSeenText);
    } else if (_selectedChannel.obstruction) {
      subtitle = localizations.window_covering_obstruction_warning;
    } else if (controlState == ControlState.unconfirmed) {
      subtitle = localizations.outcome_not_confirmed;
    } else {
      warning = false;
      subtitle = outcomeLine([_getStatusLabel(context), '$_position %']);
    }

    return PageHeader(
      title: widget.config?.titleOverride ?? _device.name,
      subtitle: subtitle,
      subtitleIcon: warning ? MdiIcons.alert : null,
      subtitleColor: warning ? theme.status(AppStatus.warning).text : null,
      onBack: showBack
          ? (widget.onBack ?? () => Navigator.of(context).pop())
          : null,
      icon: iconData,
      iconColor: isOnline ? ThemeColors.shading : ThemeColors.neutral,
      trailing: buildCombinedTrailing(
        config: widget.config,
        deviceTrailing: _buildHeaderTrailing(context, localizations, sizeClass),
      ),
    );
  }

  Widget? _buildHeaderTrailing(
    BuildContext context,
    AppLocalizations localizations,
    ScreenSizeClass sizeClass,
  ) {
    // On Compact the property selector leaves the hero (design canvas):
    // a header button switches between the position and the tilt.
    final tiltButton =
        _selectedChannel.hasTilt && sizeClass == ScreenSizeClass.compact;
    // On the square the list leaves the body: a header button opens it.
    final listButton = !DeviceDetailLayout.showsSections() &&
        _buildSections(context, sizeClass).isNotEmpty;
    if (!tiltButton && !listButton) return null;

    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.pMd,
      children: [
        if (tiltButton)
          HeaderIconButton(
            key: const ValueKey('cover-tilt-toggle'),
            icon: MdiIcons.angleAcute,
            color: _showsTilt ? ThemeColors.shading : ThemeColors.neutral,
            semanticLabel: _showsTilt
                ? localizations.window_covering_position_label
                : localizations.window_covering_tilt_label,
            onTap: () => setState(() => _tiltMode = !_tiltMode),
          ),
        if (listButton)
          HeaderIconButton(
            key: const ValueKey('cover-list'),
            icon: MdiIcons.dotsHorizontal,
            semanticLabel: localizations.window_covering_presets_label,
            onTap: _showSectionsSheet,
          ),
      ],
    );
  }

  /// On the square the list (channels, presets, status) sits in a sheet.
  void _showSectionsSheet() {
    DeviceChannelsSection.showChannelsSheet(
      context,
      title: _device.name,
      icon: MdiIcons.blindsHorizontal,
      itemCount: 1,
      tileBuilder: (c, _) => DeviceSideSections(
        sections: _buildSections(c, _screenService.sizeClass, sheet: true),
      ),
      listenable: _sheetVersion,
    );
  }

  String _getStatusLabel(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    switch (_selectedChannel.status) {
      case WindowCoveringStatusValue.opened:
        return localizations.window_covering_status_open;
      case WindowCoveringStatusValue.closed:
        return localizations.window_covering_status_closed;
      case WindowCoveringStatusValue.opening:
        return localizations.window_covering_status_opening;
      case WindowCoveringStatusValue.closing:
        return localizations.window_covering_status_closing;
      case WindowCoveringStatusValue.stopped:
        return localizations.window_covering_status_stopped;
    }
  }

  // --------------------------------------------------------------------------
  // HERO
  // --------------------------------------------------------------------------
  // [HeroCard.slots]: the cover's picture and its position (or tilt), its
  // state line, the position or tilt selector (not on Compact, where it is
  // a header button), the slider and Open, Stop and Close (or the tilt's
  // angles).

  Widget _buildHero(BuildContext context, ScreenSizeClass sizeClass) {
    final localizations = AppLocalizations.of(context)!;
    final channel = _selectedChannel;
    final tilt = _showsTilt;
    final controlState = _controlStateOf(tilt: tilt);
    final minTilt = channel.minTilt;
    final maxTilt = channel.maxTilt;
    final tiltRange = maxTilt - minTilt;

    final Widget feedback = switch (controlState) {
      ControlState.unconfirmed => const OutcomeIndicator(
          key: ValueKey('cover-hero-outcome'),
          outcome: AppOutcome.notConfirmed,
        ),
      ControlState.pending => HeroFeedback(
          key: const ValueKey('cover-hero-outcome'),
          text: localizations.outcome_setting,
          icon: MdiIcons.refresh,
        ),
      _ => HeroFeedback(
          key: const ValueKey('cover-hero-state'),
          text: tilt
              ? localizations.window_covering_tilt_label
              : _getStatusLabel(context),
        ),
    };

    // On Compact the selector is a header button; without the header it
    // stays in the hero.
    final showSelector = channel.hasTilt &&
        (sizeClass != ScreenSizeClass.compact || !_showsHeader);

    final slider = tilt
        ? AppSlider(
            key: const ValueKey('cover-hero-slider'),
            value: tiltRange > 0
                ? ((_tiltAngle - minTilt) / tiltRange).clamp(0.0, 1.0)
                : 0.5,
            hero: true,
            sizeClass: sizeClass,
            color: ThemeColors.shading,
            state: controlState,
            semanticLabel: localizations.window_covering_tilt_label,
            semanticFormatter: (v) => '${(minTilt + v * tiltRange).round()}°',
            onChanged: (v) =>
                _handleTiltChanged((minTilt + v * tiltRange).roundToDouble()),
          )
        : AppSlider(
            key: const ValueKey('cover-hero-slider'),
            value: (_position / 100).clamp(0.0, 1.0),
            hero: true,
            sizeClass: sizeClass,
            color: ThemeColors.shading,
            state: controlState,
            semanticLabel: localizations.window_covering_position_label,
            semanticFormatter: (v) => '${(v * 100).round()} %',
            onChanged: (v) => _handlePositionChanged((v * 100).roundToDouble()),
          );

    return HeroCard.slots(
      key: const ValueKey('cover-hero'),
      fill: true,
      sizeClass: sizeClass,
      value: tilt ? '$_tiltAngle' : '$_position',
      unit: tilt ? '°' : ' %',
      dimmed: controlState == ControlState.pending,
      illustration: CoverIllustration(
        position: _position,
        tilt: channel.hasTilt && tiltRange > 0
            ? (_tiltAngle - minTilt) / tiltRange
            : null,
        sideways: _coversSideways(_device.windowCoveringType),
        semanticLabel: localizations.window_covering_position_open_percent(
          _position,
        ),
      ),
      feedback: feedback,
      rows: [
        if (showSelector)
          ModeSelector<bool>(
            key: const ValueKey('cover-property'),
            modes: [
              ModeOption(
                value: false,
                icon: MdiIcons.blindsHorizontal,
                label: localizations.window_covering_position_label,
              ),
              ModeOption(
                value: true,
                icon: MdiIcons.angleAcute,
                label: localizations.window_covering_tilt_label,
              ),
            ],
            selectedValue: tilt,
            color: ThemeColors.shading,
            minButtonWidth: AppSpacings.scale(
              CoverDetailMetrics.propertyLabelMinWidth,
            ),
            segmentMinHeight: CoverDetailMetrics.propertyHeight,
            onChanged: (value) {
              HapticFeedback.selectionClick();
              setState(() => _tiltMode = value);
            },
          ),
      ],
      rowsHeight: showSelector ? CoverDetailMetrics.propertyHeight : 0,
      slider: slider,
      buttons: tilt
          ? _buildTiltButtons(localizations, minTilt, maxTilt, sizeClass,
              listButton: _listButton(context, localizations, sizeClass))
          : _buildCommandButtons(localizations, sizeClass,
              listButton: _listButton(context, localizations, sizeClass)),
    );
  }

  Widget? _buildCommandButtons(
    AppLocalizations localizations,
    ScreenSizeClass sizeClass, {
    HeroButtonData? listButton,
  }) {
    final controller = _controller;
    if (controller == null) return null;

    final buttons = [
      if (controller.hasOpenCommand)
        HeroButtonData(
          key: const ValueKey('cover-open'),
          label: localizations.window_covering_command_open,
          icon: MdiIcons.chevronUp,
          selected: _selectedChannel.isOpening,
          onTap: () {
            HapticFeedback.lightImpact();
            _handleOpen();
          },
        ),
      if (controller.hasStopCommand)
        HeroButtonData(
          key: const ValueKey('cover-stop'),
          label: localizations.window_covering_command_stop,
          icon: MdiIcons.stop,
          onTap: () {
            HapticFeedback.lightImpact();
            _handleStop();
          },
        ),
      if (controller.hasCloseCommand)
        HeroButtonData(
          key: const ValueKey('cover-close'),
          label: localizations.window_covering_command_close,
          icon: MdiIcons.chevronDown,
          selected: _selectedChannel.isClosing,
          onTap: () {
            HapticFeedback.lightImpact();
            _handleClose();
          },
        ),
      ?listButton,
    ];
    if (buttons.isEmpty) return null;

    return HeroButtonRow(
      color: ThemeColors.shading,
      sizeClass: sizeClass,
      buttons: buttons,
    );
  }

  /// The tilt's angles: the ends and the middle of its range; Stop too
  /// while the cover moves, which it can be asked from here as well.
  Widget _buildTiltButtons(
    AppLocalizations localizations,
    int minTilt,
    int maxTilt,
    ScreenSizeClass sizeClass, {
    HeroButtonData? listButton,
  }) {
    final angles = {minTilt, ((minTilt + maxTilt) / 2).round(), maxTilt};
    final isMoving = _selectedChannel.isOpening || _selectedChannel.isClosing;
    final canStop = (_controller?.hasStopCommand ?? false) && isMoving;

    return HeroButtonRow(
      color: ThemeColors.shading,
      sizeClass: sizeClass,
      buttons: [
        for (final angle in angles)
          HeroButtonData(
            key: ValueKey('cover-tilt-$angle'),
            label: '$angle°',
            selected: _tiltAngle == angle,
            onTap: () {
              HapticFeedback.selectionClick();
              _handleTiltChanged(angle.toDouble());
            },
          ),
        if (canStop)
          HeroButtonData(
            key: const ValueKey('cover-stop'),
            label: localizations.window_covering_command_stop,
            icon: MdiIcons.stop,
            onTap: () {
              HapticFeedback.lightImpact();
              _handleStop();
            },
          ),
        ?listButton,
      ],
    );
  }

  /// Curtains and vertical blinds draw from the sides.
  static bool _coversSideways(WindowCoveringTypeValue? type) =>
      type == WindowCoveringTypeValue.curtain ||
      type == WindowCoveringTypeValue.verticalBlind;

  // --------------------------------------------------------------------------
  // LIST: CHANNELS, PRESETS, STATUS
  // --------------------------------------------------------------------------

  List<DeviceSideSection> _buildSections(
    BuildContext context,
    ScreenSizeClass sizeClass, {
    bool sheet = false,
  }) {
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final online = _device.isOnline;

    Widget value(String text, {Color? color}) => Text(
          text,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: AppFontSize.small,
            fontWeight: FontWeight.w500,
            color: color ?? theme.neutrals.textSecondary,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        );

    void closeSheet() {
      if (sheet && Navigator.of(context).canPop()) Navigator.of(context).pop();
    }

    return [
      if (_isMultiChannel)
        DeviceSideSection(
          label: localizations.window_covering_channels_label,
          rows: [
            for (var i = 0; i < _device.windowCoveringChannels.length; i++)
              () {
                final ch = _channelAt(i);
                return AppListRow(
                  key: ValueKey('cover-channel-${ch.channel.id}'),
                  title: ch.channel.name,
                  selected: ch.isSelected,
                  enabled: online,
                  sizeClass: sizeClass,
                  trailing: value('${ch.position} %'),
                  onTap: () {
                    _handleChannelSelect(i);
                    closeSheet();
                  },
                );
              }(),
          ],
        ),
      DeviceSideSection(
        label: localizations.window_covering_presets_label,
        rows: [
          for (var i = 0; i < _presets.length; i++)
            AppListRow(
              key: ValueKey('cover-preset-${_presets[i].type.name}'),
              title: _presets[i].getName(localizations),
              icon: _presets[i].icon,
              selected: _isPresetActive(i),
              enabled: online,
              sizeClass: sizeClass,
              trailing: value('${_presets[i].position} %'),
              onTap: () {
                HapticFeedback.selectionClick();
                _applyPreset(i);
                closeSheet();
              },
            ),
        ],
      ),
      if (_selectedChannel.hasObstruction)
        DeviceSideSection(
          label: localizations.window_covering_info_status,
          rows: [
            AppListRow(
              key: const ValueKey('cover-obstruction'),
              title: localizations.window_covering_info_obstruction,
              icon: _selectedChannel.obstruction ? MdiIcons.alert : null,
              warning: _selectedChannel.obstruction,
              sizeClass: sizeClass,
              trailing: value(
                _selectedChannel.obstruction
                    ? localizations.window_covering_obstruction_detected
                    : localizations.window_covering_obstruction_clear,
                color: _selectedChannel.obstruction
                    ? theme.status(AppStatus.warning).text
                    : theme.status(AppStatus.ok).text,
              ),
            ),
          ],
        ),
    ];
  }

  /// Channel data for the list row at [index].
  ({WindowCoveringChannelView channel, int position, bool isSelected}) _channelAt(int index) {
    final channel = _device.windowCoveringChannels[index];
    final controller = _channelControllers.length > index ? _channelControllers[index] : null;
    return (
      channel: channel,
      position: controller?.position ?? channel.position,
      isSelected: index == _selectedChannelIndex,
    );
  }

  void _handleChannelSelect(int index) {
    if (index != _selectedChannelIndex) {
      _flushPendingWrites();
      setState(() {
        _selectedChannelIndex = index;
        // Clear local values when changing channel
        _localPosition = null;
        _localTilt = null;
        _selectedPresetIndex = null;
      });
    }
  }

  /// A slider value still waiting for its debounce goes out now, to the
  /// channel it was set on, before another channel is selected.
  void _flushPendingWrites() {
    if (_positionDebounceTimer?.isActive ?? false) {
      _positionDebounceTimer!.cancel();
      _isDraggingPosition = false;
      final value = _localPosition;
      if (value != null) _controller?.setPosition(value);
    }
    if (_tiltDebounceTimer?.isActive ?? false) {
      _tiltDebounceTimer!.cancel();
      _isDraggingTilt = false;
      final value = _localTilt;
      if (value != null) _controller?.setTilt(value);
    }
  }

  // --------------------------------------------------------------------------
  // VALUE HANDLERS
  // --------------------------------------------------------------------------

  void _handlePositionChanged(double value) {
    final intValue = value.round();

    _isDraggingPosition = true;

    // Update local value immediately for smooth slider feedback
    // Clear selected preset when user manually changes position
    setState(() {
      _localPosition = intValue;
      _selectedPresetIndex = null;
    });

    // Debounce the actual command
    _positionDebounceTimer?.cancel();
    _positionDebounceTimer = Timer(
      _debounceDuration,
      () {
        if (!mounted) return;

        _isDraggingPosition = false;

        _controller?.setPosition(intValue);
        // Clear local value so controller's optimistic state takes over
        _localPosition = null;
        setState(() {});
      },
    );
  }

  void _handleTiltChanged(double value) {
    final intValue = value.round();

    _isDraggingTilt = true;

    // Update local value immediately for smooth slider feedback
    // Clear selected preset when user manually changes tilt
    setState(() {
      _localTilt = intValue;
      _selectedPresetIndex = null;
    });

    // Debounce the actual command
    _tiltDebounceTimer?.cancel();
    _tiltDebounceTimer = Timer(
      _debounceDuration,
      () {
        if (!mounted) return;

        _isDraggingTilt = false;

        _controller?.setTilt(intValue);
        // Clear local value so controller's optimistic state takes over
        _localTilt = null;
        setState(() {});
      },
    );
  }

  // --------------------------------------------------------------------------
  // PRESETS
  // --------------------------------------------------------------------------

  void _applyPreset(int index) {
    final controller = _controller;
    if (controller == null) return;

    final preset = _presets[index];

    // Cancel any pending debounce timers to prevent them from overwriting preset values
    _positionDebounceTimer?.cancel();
    _tiltDebounceTimer?.cancel();

    // Clear local values since we're applying preset values
    _localPosition = null;
    _localTilt = null;

    // Store selected preset index and apply preset
    setState(() {
      _selectedPresetIndex = index;
    });

    controller.setPosition(preset.position);
    if (preset.tiltAngle != null && _selectedChannel.hasTilt) {
      controller.setTilt(preset.tiltAngle!);
    }
    setState(() {});
  }

  /// Check if a preset is active (selected AND values match)
  bool _isPresetActive(int index) {
    if (_selectedPresetIndex != index) return false;

    final preset = _presets[index];

    // Check position matches
    if (_position != preset.position) return false;

    // Check tilt matches if device supports it and preset has tilt
    if (_selectedChannel.hasTilt && preset.tiltAngle != null) {
      if (_tiltAngle != preset.tiltAngle) return false;
    }

    return true;
  }
}

// --------------------------------------------------------------------------
// METRICS
// --------------------------------------------------------------------------

/// The window covering detail's sizes, in design px (design canvas
/// "9 · Device details").
class CoverDetailMetrics {
  CoverDetailMetrics._();

  /// The position and tilt selector's row.
  static const double propertyHeight = 36;

  /// A selector segment narrower than this shows its icon alone.
  static const double propertyLabelMinWidth = 96;
}

// --------------------------------------------------------------------------
// PRESET DATA MODEL
// --------------------------------------------------------------------------

enum _PresetType { morning, day, evening, night, privacy, away }

class _Preset {
  final _PresetType type;
  final IconData icon;
  final int position;
  final int? tiltAngle;

  const _Preset({
    required this.type,
    required this.icon,
    required this.position,
    this.tiltAngle,
  });

  String getName(AppLocalizations localizations) {
    switch (type) {
      case _PresetType.morning:
        return localizations.window_covering_preset_morning;
      case _PresetType.day:
        return localizations.window_covering_preset_day;
      case _PresetType.evening:
        return localizations.window_covering_preset_evening;
      case _PresetType.night:
        return localizations.window_covering_preset_night;
      case _PresetType.privacy:
        return localizations.window_covering_preset_privacy;
      case _PresetType.away:
        return localizations.window_covering_preset_away;
    }
  }
}

// --------------------------------------------------------------------------
// ILLUSTRATION
// --------------------------------------------------------------------------

/// The cover's picture beside its position (design canvas, the cover
/// boards): a window frame with the cover drawn in the Shading colour,
/// from the top, or from both sides for curtains and vertical blinds.
class CoverIllustration extends StatelessWidget {
  const CoverIllustration({
    super.key,
    required this.position,
    this.tilt,
    this.sideways = false,
    this.semanticLabel,
  });

  /// How far open, 0–100.
  final int position;

  /// The slats' angle across their range, 0–1; slats close as it nears 0.
  final double? tilt;

  /// Drawn from both sides (curtains) instead of from the top.
  final bool sideways;

  final String? semanticLabel;

  /// The frame's width to its height.
  static const double aspectRatio = 0.8;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final shading = ThemeColorFamily.get(theme.brightness, ThemeColors.shading);

    return Semantics(
      image: true,
      label: semanticLabel,
      child: AspectRatio(
        aspectRatio: aspectRatio,
        child: CustomPaint(
          painter: _CoverPainter(
            closed: (100 - position).clamp(0, 100) / 100,
            tilt: tilt,
            sideways: sideways,
            frame: theme.neutrals.textSecondary,
            glass: theme.neutrals.fillLight,
            slat: shading.base,
            gap: shading.soft,
            line: AppSpacings.scale(2),
          ),
        ),
      ),
    );
  }
}

class _CoverPainter extends CustomPainter {
  _CoverPainter({
    required this.closed,
    required this.tilt,
    required this.sideways,
    required this.frame,
    required this.glass,
    required this.slat,
    required this.gap,
    required this.line,
  });

  /// How much of the window the cover takes, 0–1.
  final double closed;
  final double? tilt;
  final bool sideways;
  final Color frame;
  final Color glass;
  final Color slat;
  final Color gap;
  final double line;

  @override
  void paint(Canvas canvas, Size size) {
    final outer = RRect.fromRectAndRadius(
      Offset.zero & size,
      Radius.circular(line * 2),
    );
    canvas.save();
    canvas.clipRRect(outer);
    canvas.drawRect(Offset.zero & size, Paint()..color = glass);

    // Slats 5 units deep with 2-unit gaps; a tilt towards 0 narrows the
    // gaps until the slats close.
    final pitch = line * 3.5;
    final slatShare = tilt == null ? 5 / 7 : (5 / 7 + (1 - tilt!) * 2 / 7);
    final slatPaint = Paint()..color = slat;
    final gapPaint = Paint()..color = gap;

    if (sideways) {
      final each = size.width * closed / 2;
      for (final left in [0.0, size.width - each]) {
        final panel = Rect.fromLTWH(left, 0, each, size.height);
        canvas.drawRect(panel, gapPaint);
        for (var x = left; x < left + each; x += pitch) {
          canvas.drawRect(
            Rect.fromLTWH(
              x,
              0,
              (pitch * slatShare).clamp(0, left + each - x),
              size.height,
            ),
            slatPaint,
          );
        }
      }
      // The meeting edges.
      final edge = Paint()
        ..color = slat
        ..strokeWidth = line;
      if (each > 0) {
        canvas.drawLine(Offset(each, 0), Offset(each, size.height), edge);
        canvas.drawLine(
          Offset(size.width - each, 0),
          Offset(size.width - each, size.height),
          edge,
        );
      }
    } else {
      final depth = size.height * closed;
      canvas.drawRect(Rect.fromLTWH(0, 0, size.width, depth), gapPaint);
      for (var y = 0.0; y < depth; y += pitch) {
        canvas.drawRect(
          Rect.fromLTWH(
            0,
            y,
            size.width,
            (pitch * slatShare).clamp(0, depth - y),
          ),
          slatPaint,
        );
      }
      if (depth > 0) {
        canvas.drawLine(
          Offset(0, depth),
          Offset(size.width, depth),
          Paint()
            ..color = slat
            ..strokeWidth = line,
        );
      }
    }
    canvas.restore();

    canvas.drawRRect(
      outer.deflate(line / 2),
      Paint()
        ..color = frame
        ..style = PaintingStyle.stroke
        ..strokeWidth = line,
    );
  }

  @override
  bool shouldRepaint(covariant _CoverPainter old) =>
      old.closed != closed ||
      old.tilt != tilt ||
      old.sideways != sideways ||
      old.frame != frame ||
      old.glass != glass ||
      old.slat != slat ||
      old.gap != gap ||
      old.line != line;
}
