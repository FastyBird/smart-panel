import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_commands.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/widgets.dart';

/// A device's lock: what it reports, and how it is unlocked.
///
/// It shows what the lock reports and never what it was asked for: a door is
/// not open because someone pressed a button.
@immutable
class LockControl {
  const LockControl._(this.channel);

  /// The lock of [device]; null for a device without one.
  static LockControl? of(DeviceView? device) =>
      switch (device?.channels.whereType<LockChannelView>().firstOrNull) {
        final channel? => LockControl._(channel),
        null => null,
      };

  /// How long a lock has for its bolt: a motor turns for seconds, and one on
  /// a battery is slow to say so.
  static const Duration boltTime = Duration(seconds: 10);

  final LockChannelView channel;

  ChannelPropertyView? get _status =>
      channel.propertyOf(DevicesModulePropertyCategory.status);

  /// Whether it is locked; null while it says neither, such as when it is
  /// jammed.
  bool? get isLocked =>
      switch (LockStatusValue.fromValue(textValueOf(_status) ?? '')) {
        LockStatusValue.locked => true,
        LockStatusValue.unlocked => false,
        null => null,
      };

  /// What unlocks it. Integrations take the command in the switch, which is
  /// on while the lock is locked; others have only the status to set.
  ({ChannelPropertyView property, Object value})? get _command {
    for (final (category, value) in [
      (DevicesModulePropertyCategory.valueOn, false as Object),
      (DevicesModulePropertyCategory.locked, false),
      (DevicesModulePropertyCategory.status, LockStatusValue.unlocked.value),
    ]) {
      final property = channel.propertyOf(category);
      if (property != null && property.isWritable) {
        return (property: property, value: value);
      }
    }

    return null;
  }

  /// Whether the panel has something to unlock: not a lock that only
  /// reports, nor one that is unlocked.
  bool get canUnlock => _command != null && isLocked != false;

  /// The feedback of the last unlock.
  ControlState stateIn(DeviceStateControl control) =>
      control.stateOf(channel, _status ?? _command?.property);

  void _unlock(DeviceStateControl control) {
    final command = _command;
    if (command == null) return;
    control.set(
      channel,
      command.property,
      command.value,
      // Someone said yes to it: it goes also to a lock without a status whose
      // switch is off already.
      resend: true,
      // Where it says that it has unlocked.
      report: switch (_status) {
        final status? => (
          property: status,
          value: LockStatusValue.unlocked.value,
        ),
        null => (property: command.property, value: command.value),
      },
      wait: boltTime,
    );
  }

  /// Asks whether to unlock [device], and does so only on a yes. What the
  /// lock is by then decides: it may have been removed, gone offline or been
  /// unlocked while the question was open. The yes is for that lock alone, not
  /// for another one the device has by then.
  static Future<void> confirmUnlock(
    BuildContext context,
    DeviceView device,
    DeviceStateControl control,
  ) async {
    final l = AppLocalizations.of(context)!;
    final asked = LockControl.of(device)?.channel.id;
    final confirmed = await showAppConfirmDialog(
      context: context,
      title: l.lock_unlock_confirm_title(device.name),
      confirmLabel: l.lock_unlock_action,
    );
    if (!confirmed || !control.isActive) return;

    final current = locator<DevicesService>().getDevice(device.id);
    final lock = LockControl.of(current);
    if (current == null || !current.isOnline) return;
    if (lock == null || lock.channel.id != asked || !lock.canUnlock) return;
    lock._unlock(control);
  }
}
