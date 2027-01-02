import 'dart:async';

import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart'
    show buildDeviceIcon;
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_commands.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter/material.dart';

export 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_commands.dart'
    show DeviceStateCommand, DeviceStateControl;

/// What a kind of device shows, built from its live [device]. [control]
/// reads the values with the commands on their way and sends new ones.
typedef DeviceStateDetailBuilder<T extends DeviceView> =
    DeviceStateDetailContent Function(
      BuildContext context,
      T device,
      DeviceStateControl control,
    );

/// What a kind adds to the name and connection every device has; see
/// [DeviceStateDetailData].
@immutable
class DeviceStateDetailContent {
  const DeviceStateDetailContent({
    this.line,
    this.warnings = const [],
    this.isActive = false,
    this.hero,
    this.power,
    this.sections = const [],
  });

  final String? line;
  final List<String> warnings;
  final bool isActive;
  final DeviceStateHero? hero;
  final DeviceStatePower? power;
  final List<DeviceStateSection> sections;
}

/// A device detail drawn by [DeviceStateDetailView]: it follows the device,
/// keeps the commands' feedback and leaves what to show to [builder].
class DeviceStateDetail<T extends DeviceView> extends StatefulWidget {
  const DeviceStateDetail({
    super.key,
    required this.device,
    required this.builder,
    this.color,
    this.config,
    this.onBack,
    this.tellsTime = false,
  });

  final T device;
  final DeviceStateDetailBuilder<T> builder;

  /// The domain colour; the accent without one.
  final AppTone? color;
  final DeviceDetailConfig? config;
  final VoidCallback? onBack;

  /// Whether it says how long ago something was: it is drawn again as that
  /// changes.
  final bool tellsTime;

  static const Duration _clockStep = Duration(seconds: 30);

  @override
  State<DeviceStateDetail<T>> createState() => _DeviceStateDetailState<T>();
}

class _DeviceStateDetailState<T extends DeviceView>
    extends State<DeviceStateDetail<T>>
    with
        DeviceStateCommands<DeviceStateDetail<T>>,
        PanelVisibility<DeviceStateDetail<T>> {
  Timer? _clock;

  @override
  void initState() {
    super.initState();
    devicesService.addListener(_onChanged);
    controlStateService?.addListener(_onChanged);
    // What the device reported while no page was there to see it.
    WidgetsBinding.instance.addPostFrameCallback((_) => _onChanged());
  }

  @override
  void onPanelVisibilityChanged(bool visible) {
    _clock?.cancel();
    if (visible && widget.tellsTime) {
      _clock = Timer.periodic(DeviceStateDetail._clockStep, (_) {
        if (mounted) setState(() {});
      });
    }
  }

  @override
  void dispose() {
    _clock?.cancel();
    devicesService.removeListener(_onChanged);
    controlStateService?.removeListener(_onChanged);
    super.dispose();
  }

  T get _device => switch (devicesService.getDevice(widget.device.id)) {
    final T device => device,
    _ => widget.device,
  };

  @override
  String get commandDeviceId => widget.device.id;

  @override
  Iterable<ChannelView> get commandChannels => _device.channels;

  void _onChanged() {
    if (!mounted || isCheckingCommands) return;
    checkCommands();
    if (panelVisible) setState(() {});
  }

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final device = _device;
    final lastStateChange = device.lastStateChange;
    final content = widget.builder(context, device, this);

    return DeviceStateDetailView(
      data: DeviceStateDetailData(
        name: device.name,
        isOnline: device.isOnline,
        lastSeenText: lastStateChange == null
            ? null
            : DatetimeUtils.formatTimeAgo(lastStateChange, localizations),
        line: content.line,
        warnings: content.warnings,
        color: widget.color ?? AppTone.accent,
        isActive: content.isActive,
        hero: content.hero,
        power: content.power,
        sections: content.sections,
      ),
      icon: buildDeviceIcon(device.category, device.icon),
      config: widget.config,
      onBack: widget.onBack,
    );
  }
}
