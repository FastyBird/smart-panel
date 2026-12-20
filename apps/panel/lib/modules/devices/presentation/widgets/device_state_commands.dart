import 'dart:async';

import 'package:fastybird_smart_panel/api/models/devices_module_data_type.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/repositories/channel_properties.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:flutter/material.dart';

/// One property and the value it is to take.
typedef DeviceStateCommand = ({
  ChannelView channel,
  ChannelPropertyView property,
  Object value,
});

/// Where a device says that it did what was asked: a [property] other than
/// the one the command goes to, and the [value] it has then. A lock takes
/// its command in one property and reports its bolt in another.
typedef DeviceStateReport = ({ChannelPropertyView property, Object value});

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
  ///
  /// With [report] the feedback is that of the property that reports, and
  /// not of [property], which may never say anything. [wait] is how long the
  /// device has for it before the command counts as not confirmed.
  void set(
    ChannelView channel,
    ChannelPropertyView property,
    Object value, {
    bool resend = false,
    DeviceStateReport? report,
    Duration? wait,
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

/// What a property had reported when a command was sent to it.
typedef _Report = ({Object? value, DateTime? at});

/// Sends a page's commands and keeps their feedback. The page listens to
/// [devicesService] and [controlStateService] and calls [checkCommands] with
/// every change, unless [isCheckingCommands].
mixin DeviceStateCommands<W extends StatefulWidget> on State<W>
    implements DeviceStateControl {
  @protected
  final DevicesService devicesService = locator<DevicesService>();

  @protected
  final DeviceControlStateService? controlStateService =
      locator.isRegistered<DeviceControlStateService>()
      ? locator<DeviceControlStateService>()
      : null;

  /// By property: what it had reported before the command on its way.
  final Map<String, _Report> _before = {};

  /// The last command for several properties; done once it was answered.
  Future<void> _lastBatch = Future.value();

  bool _checking = false;

  /// Letting a command go tells the listeners, the page too.
  @protected
  bool get isCheckingCommands => _checking;

  /// The device the commands are for.
  @protected
  String get commandDeviceId;

  /// The channels, as the device has them now, whose commands [checkCommands]
  /// lets go.
  @protected
  Iterable<ChannelView> get commandChannels;

  @override
  bool get isActive =>
      mounted && devicesService.getDevice(commandDeviceId) != null;

  Object? _askedFor(ChannelView channel, ChannelPropertyView? property) {
    final service = controlStateService;
    if (service == null || property == null) return null;
    if (!service.isLocked(commandDeviceId, channel.id, property.id)) {
      return null;
    }

    return service.getDesiredValue(commandDeviceId, channel.id, property.id);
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

    final state = controlStateService?.getState(
      commandDeviceId,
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
    DeviceStateReport? report,
    Duration? wait,
  }) {
    if (!isActive || !property.isWritable) return;
    final command = (
      channel: channel,
      property: report?.property ?? property,
      value: report?.value ?? value,
    );
    if (!resend && _has(command)) return;

    unawaited(
      _send(
        [command],
        (_) => devicesService.setPropertyValue(property.id, value),
        wait: wait,
      ),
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
      (current) => devicesService
          .setMultiplePropertyValues(
            properties: [
              for (final command in current)
                PropertyCommandItem(
                  deviceId: commandDeviceId,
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
    Duration? wait,
  }) async {
    final deviceId = commandDeviceId;
    final service = controlStateService;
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
        debugPrint('[DEVICE STATE COMMANDS] Command failed: $e');
      }
      sent = false;
    }

    final current = untaken();
    if (current.isEmpty) return;

    for (final (:channel, :property, value: _) in current) {
      if (sent) {
        // This tells the listeners: a report that came before the answer
        // ends the command right here.
        service?.setSettling(
          deviceId,
          channel.id,
          property.id,
          duration: wait ?? DeviceControlStateService.defaultSettlingDuration,
        );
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
  @protected
  void checkCommands() {
    final service = controlStateService;
    if (service == null) return;

    _checking = true;
    try {
      final deviceId = commandDeviceId;
      for (final channel in commandChannels) {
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
}
