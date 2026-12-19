import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart'
    show buildDeviceIcon;
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/material.dart';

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

/// One property and the value it is to take.
typedef DeviceStateCommand = ({
  ChannelView channel,
  ChannelPropertyView property,
  Object value,
});

/// Reads a device's values as the detail shows them, and sets them.
abstract class DeviceStateControl {
  /// Whether [property] is on: the state asked for while the command is on
  /// its way, else the reported one; null without either.
  bool? isOn(ChannelView channel, ChannelPropertyView? property);

  /// The number [property] has, asked for or reported.
  double? number(ChannelView channel, ChannelPropertyView? property);

  /// The name [property] has, asked for or reported, such as a mode.
  String? text(ChannelView channel, ChannelPropertyView? property);

  /// The feedback of the last command to [property].
  ControlState stateOf(ChannelView channel, ChannelPropertyView? property);

  /// Sets [property] to [value]. A value it already has is sent again only
  /// with [resend], for a property that acts more than it holds a state.
  void set(
    ChannelView channel,
    ChannelPropertyView property,
    Object value, {
    bool resend = false,
  });

  /// Sets several properties at once, as one command to the gateway. Those
  /// that cannot be set, or have their value already, are left out. One such
  /// command goes at a time: the next waits for its answer, and one that was
  /// taken over while it waited is not sent.
  void setAll(List<DeviceStateCommand> commands);

  /// Whether the detail still shows its device, for work that waited on a
  /// question.
  bool get isActive;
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
  final ThemeColors? color;
  final DeviceDetailConfig? config;
  final VoidCallback? onBack;

  /// Whether it says how long ago something was: it is drawn again as that
  /// changes.
  final bool tellsTime;

  static const Duration _clockStep = Duration(seconds: 30);

  @override
  State<DeviceStateDetail<T>> createState() => _DeviceStateDetailState<T>();
}

/// What a property had reported when a command was sent to it.
typedef _Report = ({Object? value, DateTime? at});

class _DeviceStateDetailState<T extends DeviceView>
    extends State<DeviceStateDetail<T>>
    implements DeviceStateControl {
  final DevicesService _devicesService = locator<DevicesService>();
  DeviceControlStateService? _controlState;
  Timer? _clock;

  /// By property: what it had reported before the command on its way.
  final Map<String, _Report> _before = {};

  /// The last command for several properties; done once it was answered.
  Future<void> _lastBatch = Future.value();

  /// Letting a command go tells the listeners, this one too.
  bool _checking = false;

  @override
  void initState() {
    super.initState();
    _devicesService.addListener(_onChanged);
    try {
      _controlState = locator<DeviceControlStateService>()
        ..addListener(_onChanged);
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DEVICE STATE DETAIL] No control state service: $e');
      }
    }
    if (widget.tellsTime) {
      _clock = Timer.periodic(DeviceStateDetail._clockStep, (_) {
        if (mounted) setState(() {});
      });
    }
  }

  @override
  void dispose() {
    _clock?.cancel();
    _devicesService.removeListener(_onChanged);
    _controlState?.removeListener(_onChanged);
    super.dispose();
  }

  T get _device => switch (_devicesService.getDevice(widget.device.id)) {
    final T device => device,
    _ => widget.device,
  };

  void _onChanged() {
    if (!mounted || _checking) return;
    _checkCommands();
    setState(() {});
  }

  // --------------------------------------------------------------------------
  // COMMANDS
  // --------------------------------------------------------------------------

  @override
  bool get isActive =>
      mounted && _devicesService.getDevice(widget.device.id) != null;

  Object? _askedFor(ChannelView channel, ChannelPropertyView? property) {
    final service = _controlState;
    if (service == null || property == null) return null;
    if (!service.isLocked(widget.device.id, channel.id, property.id)) {
      return null;
    }

    return service.getDesiredValue(widget.device.id, channel.id, property.id);
  }

  @override
  bool? isOn(ChannelView channel, ChannelPropertyView? property) =>
      switch (_askedFor(channel, property)) {
        final bool asked => asked,
        _ => boolValueOf(property),
      };

  @override
  double? number(ChannelView channel, ChannelPropertyView? property) =>
      switch (_askedFor(channel, property)) {
        final num asked => asked.toDouble(),
        _ => numberValueOf(property)?.toDouble(),
      };

  @override
  String? text(ChannelView channel, ChannelPropertyView? property) =>
      switch (_askedFor(channel, property)) {
        final String asked => asked,
        _ => textValueOf(property),
      };

  @override
  ControlState stateOf(ChannelView channel, ChannelPropertyView? property) {
    if (property == null) return ControlState.idle;

    final state = _controlState?.getState(
      widget.device.id,
      channel.id,
      property.id,
    );
    if (state == null) return ControlState.idle;
    if (state.isMixed) return ControlState.unconfirmed;
    if (state.isPending || state.isSettling) return ControlState.pending;

    return ControlState.idle;
  }

  @override
  void set(
    ChannelView channel,
    ChannelPropertyView property,
    Object value, {
    bool resend = false,
  }) {
    if (!isActive || !property.isWritable) return;
    final command = (channel: channel, property: property, value: value);
    if (!resend && _has(command)) return;

    unawaited(
      _send([
        command,
      ], (_) => _devicesService.setPropertyValue(property.id, value)),
    );
  }

  @override
  void setAll(List<DeviceStateCommand> commands) {
    if (commands case [final command]) {
      set(command.channel, command.property, command.value);

      return;
    }
    final due = [
      for (final command in commands)
        if (command.property.isWritable && !_has(command)) command,
    ];
    if (!isActive || due.isEmpty) return;

    // One left over goes this way too: a single write waits for a moment, and
    // the next command for both would overtake it.
    _lastBatch = _send(
      due,
      (current) => _devicesService
          .setMultiplePropertyValues(
            properties: [
              for (final command in current)
                PropertyCommandItem(
                  deviceId: widget.device.id,
                  channelId: command.channel.id,
                  propertyId: command.property.id,
                  value: command.value,
                ),
            ],
          )
          // An answer lost with the connection must not hold up the next.
          .timeout(ChannelPropertiesRepository.writeTimeout),
      after: _lastBatch,
    );
  }

  /// Whether the property reports the value already, with no command to it on
  /// its way.
  bool _has(DeviceStateCommand command) =>
      stateOf(command.channel, command.property) == ControlState.idle &&
      _isValue(_reported(command.property), command.value);

  Future<void> _send(
    List<DeviceStateCommand> commands,
    Future<bool> Function(List<DeviceStateCommand> commands) send, {
    Future<void>? after,
  }) async {
    final deviceId = widget.device.id;
    final service = _controlState;
    Object? generationOf(DeviceStateCommand command) => service
        ?.getState(deviceId, command.channel.id, command.property.id)
        ?.generation;

    for (final (:channel, :property, :value) in commands) {
      _before[property.id] = (
        value: _reported(property),
        at: property.lastUpdated,
      );
      service?.setPending(deviceId, channel.id, property.id, value);
    }
    final generations = [for (final command in commands) generationOf(command)];

    // What a newer command to the same property has not taken over.
    List<DeviceStateCommand> untaken() => [
      for (final (index, command) in commands.indexed)
        if (service == null || generationOf(command) == generations[index])
          command,
    ];

    if (after != null) {
      await after;
      if (untaken().isEmpty) return;
    }

    bool sent;
    try {
      sent = await send(untaken());
    } catch (e) {
      if (kDebugMode) {
        debugPrint('[DEVICE STATE DETAIL] Command failed: $e');
      }
      sent = false;
    }

    final current = untaken();
    if (current.isEmpty) return;

    for (final (:channel, :property, value: _) in current) {
      if (sent) {
        // This tells the listeners: a report that came before the answer
        // ends the command right here.
        service?.setSettling(deviceId, channel.id, property.id);
      } else {
        service?.clear(deviceId, channel.id, property.id);
      }
    }
    if (sent || !mounted) return;
    Toast.showError(
      context,
      message: AppLocalizations.of(context)!.action_failed,
    );
  }

  /// Lets a command go once the device reports the value asked for, or
  /// another one than it had: that is what it made of the command. A report
  /// of another device, or of the same old value, says nothing while the
  /// command settles; once the wait is over, a new report does.
  void _checkCommands() {
    final service = _controlState;
    if (service == null) return;

    _checking = true;
    try {
      final deviceId = widget.device.id;
      for (final channel in _device.channels) {
        for (final property in channel.properties) {
          final state = service.getState(deviceId, channel.id, property.id);
          if (state == null || !(state.isSettling || state.isMixed)) continue;

          final reported = _reported(property);
          if (reported == null) continue;
          final before = _before.putIfAbsent(
            property.id,
            () => (value: reported, at: property.lastUpdated),
          );
          final confirmed = _isValue(
            reported,
            service.getDesiredValue(deviceId, channel.id, property.id),
          );
          final changed = !_isValue(reported, before.value);
          final reportedAgain =
              state.isMixed && property.lastUpdated != before.at;
          if (!confirmed && !changed && !reportedAgain) {
            // The old value, told again in the meantime, is not the report
            // that comes after the wait.
            if (state.isSettling) {
              _before[property.id] = (
                value: before.value,
                at: property.lastUpdated,
              );
            }
            continue;
          }

          service.checkPropertyConvergence(
            deviceId,
            channel.id,
            property.id,
            reported,
          );
          _before.remove(property.id);
        }
      }
    } finally {
      _checking = false;
    }
  }

  static Object? _reported(ChannelPropertyView property) =>
      switch (property.dataType) {
        // A name that looks like a number or a yes or no is still a name.
        DevicesModuleDataType.valueEnum ||
        DevicesModuleDataType.string => textValueOf(property),
        _ => boolValueOf(property) ?? numberValueOf(property),
      };

  static bool _isValue(Object? a, Object? b) =>
      a is num && b is num ? (a - b).abs() < 0.05 : a == b;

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
        color: widget.color ?? ThemeColors.primary,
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
