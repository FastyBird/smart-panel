import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/valve.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/valve.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook, SecurityRingStyle;
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A water valve: open or closed, with one button for the other. Opening it
/// asks first, closing it does not.
class ValveDeviceDetail extends StatelessWidget {
  final ValveDeviceView device;
  final DeviceDetailConfig? config;

  const ValveDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<ValveDeviceView>(
    device: device,
    config: config,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    ValveDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels.whereType<ValveChannelView>().firstOrNull;
    final property = channel?.onProperty;
    final open = channel == null ? null : control.isOn(channel, property);
    final position = numberValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.position),
    );
    final mode = ValveModeValue.fromValue(
      textValueOf(channel?.propertyOf(DevicesModulePropertyCategory.mode)) ??
          '',
    );
    final minutes = valveMinutesLeft(channel);
    final word = switch (open) {
      true => l.window_covering_status_open,
      false => l.window_covering_status_closed,
      null => l.outcome_no_data,
    };

    Future<void> openValve() async {
      final confirmed = await showAppConfirmDialog(
        context: context,
        title: l.valve_open_confirm_title(device.name),
        message: l.valve_open_confirm_message,
        confirmLabel: l.valve_open_action,
      );
      if (confirmed) control.set(channel!, property!, true);
    }

    return DeviceStateDetailContent(
      line: word,
      warnings: DeviceStateRows.warnings(l, device),
      isActive: open ?? false,
      hero: DeviceStateHero(
        value: word,
        dimmed: open == null,
        ring: SecurityAlarmLook(
          tone: open ?? false ? AppStatus.ok : AppStatus.info,
          style: open == null
              ? SecurityRingStyle.dashed
              : open
              ? SecurityRingStyle.solid
              : SecurityRingStyle.outlined,
          icon: open ?? false ? MdiIcons.check : MdiIcons.valveClosed,
          label: word,
        ),
        feedback: (open ?? false) && minutes != null
            ? l.sprinkler_remaining(minutes)
            : null,
        state: channel == null
            ? ControlState.idle
            : control.stateOf(channel, property),
        buttons: [
          if (property != null && open != false)
            DeviceStateButton(
              id: 'close',
              label: l.valve_close_action,
              icon: MdiIcons.close,
              onTap: property.isWritable
                  ? () => control.set(channel!, property, false)
                  : null,
            ),
          // A valve that has not said where it stands takes either.
          if (property != null && open != true)
            DeviceStateButton(
              id: 'open',
              label: l.valve_open_action,
              icon: MdiIcons.water,
              onTap: property.isWritable ? openValve : null,
            ),
        ],
      ),
      sections: [
        DeviceStateSection(
          title: l.window_covering_info_status,
          rows: [
            ...DeviceStateRows.readings(l, device),
            if (position != null)
              DeviceStateRow(
                id: 'position',
                label: l.window_covering_position_label,
                value: '${DeviceStateRows.number(position, 0)} %',
              ),
            ?valveModeRow(l, mode),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}

/// The minutes [valve] stays open for, rounded up; null when it does not
/// count them or has none left.
int? valveMinutesLeft(ValveChannelView? valve) {
  final seconds = numberValueOf(
    valve?.propertyOf(DevicesModulePropertyCategory.remaining),
  );

  return seconds == null || seconds <= 0 ? null : (seconds / 60).ceil();
}

DeviceStateRow? valveModeRow(AppLocalizations l, ValveModeValue? mode) =>
    mode == null
    ? null
    : DeviceStateRow(
        id: 'mode',
        label: l.thermostat_details_mode,
        value: switch (mode) {
          ValveModeValue.manual => l.device_state_mode_manual,
          ValveModeValue.scheduled => l.device_state_mode_scheduled,
        },
      );
