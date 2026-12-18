import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';

/// The on-off channels of an outlet, a wall switch or a pump: the two
/// buttons that set them all, and one row to switch each.
class DeviceStateSwitches {
  DeviceStateSwitches(this._control, Iterable<ChannelView> channels)
    : channels = [
        for (final channel in channels)
          if (channel.onProperty != null) channel,
      ];

  final DeviceStateControl _control;
  final List<ChannelView> channels;

  bool? isOn(ChannelView channel) => _control.isOn(channel, channel.onProperty);

  int get onCount => channels.where((c) => isOn(c) ?? false).length;

  bool get anyOn => onCount > 0;

  bool get _allOn => channels.isNotEmpty && onCount == channels.length;

  bool get _allOff =>
      channels.isNotEmpty && channels.every((c) => isOn(c) == false);

  /// Whether any channel says if it is on.
  bool get isKnown => channels.any((c) => isOn(c) != null);

  ControlState get state =>
      worstControlState(channels.map((c) => _control.stateOf(c, c.onProperty)));

  bool get _canSet => channels.any((c) => c.onProperty!.isWritable);

  void _setAll(bool on) {
    for (final channel in channels) {
      _control.set(channel, channel.onProperty!, on);
    }
  }

  /// "Off" and "On", or "All off" and "All on" for several channels. A
  /// device that only reports its state shows them disabled.
  List<DeviceStateButton> buttons(AppLocalizations l) {
    if (channels.isEmpty) return const [];
    final single = channels.length == 1;

    return [
      DeviceStateButton(
        id: 'off',
        label: single ? l.on_state_off : l.domain_lights_button_all_off,
        selected: _allOff,
        onTap: _canSet ? () => _setAll(false) : null,
      ),
      DeviceStateButton(
        id: 'on',
        label: single ? l.on_state_on : l.domain_lights_button_all_on,
        selected: _allOn,
        onTap: _canSet ? () => _setAll(true) : null,
      ),
    ];
  }

  /// One row for each of several channels; a single one is the hero's.
  List<DeviceStateRow> rows(AppLocalizations l) => channels.length < 2
      ? const []
      : [
          for (final (index, channel) in channels.indexed)
            _row(l, channel, index),
        ];

  DeviceStateRow _row(AppLocalizations l, ChannelView channel, int index) {
    final property = channel.onProperty!;
    final on = isOn(channel);

    return DeviceStateRow(
      id: channel.id,
      label: channel.hasName
          ? channel.name
          : l.device_state_channel_number(index + 1),
      value: switch (on) {
        true => l.on_state_on,
        false => l.on_state_off,
        null => DeviceStateRows.unknown,
      },
      tone: on ?? false ? DeviceStateTone.plain : DeviceStateTone.dim,
      selected: on ?? false,
      state: _control.stateOf(channel, property),
      onTap: property.isWritable
          ? () => _control.set(channel, property, !(on ?? false))
          : null,
    );
  }
}
