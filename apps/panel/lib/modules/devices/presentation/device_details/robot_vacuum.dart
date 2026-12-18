import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/robot_vacuum.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/robot_vacuum.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A robot vacuum: what it does, with Start and Stop. Its channel takes no
/// pause and no way to the dock of its own.
class RobotVacuumDeviceDetail extends StatelessWidget {
  final RobotVacuumDeviceView device;
  final DeviceDetailConfig? config;

  const RobotVacuumDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<RobotVacuumDeviceView>(
        device: device,
        config: config,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    RobotVacuumDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels
        .whereType<RobotVacuumChannelView>()
        .firstOrNull;
    final property = channel?.onProperty;
    final on = channel == null ? null : control.isOn(channel, property);
    final status = RobotVacuumStatusValue.fromValue(
      textValueOf(channel?.propertyOf(DevicesModulePropertyCategory.status)) ??
          '',
    );
    final mode = RobotVacuumModeValue.fromValue(
      textValueOf(channel?.propertyOf(DevicesModulePropertyCategory.mode)) ??
          '',
    );
    final working = switch (status) {
      RobotVacuumStatusValue.cleaning ||
      RobotVacuumStatusValue.vacuuming ||
      RobotVacuumStatusValue.mopping => true,
      null => on ?? false,
      _ => false,
    };
    final word = switch (status) {
      RobotVacuumStatusValue.idle => l.device_state_idle,
      RobotVacuumStatusValue.cleaning => l.vacuum_cleaning,
      RobotVacuumStatusValue.vacuuming => l.vacuum_vacuuming,
      RobotVacuumStatusValue.mopping => l.vacuum_mopping,
      RobotVacuumStatusValue.docking => l.vacuum_docking,
      RobotVacuumStatusValue.charging => l.sensor_alert_charging,
      null => switch (on) {
        true => l.on_state_on,
        false => l.on_state_off,
        null => l.outcome_no_data,
      },
    };
    final battery = numberValueOf(
      device.channels
          .where((c) => c.category == DevicesModuleChannelCategory.battery)
          .firstOrNull
          ?.propertyOf(DevicesModulePropertyCategory.percentage),
    );

    return DeviceStateDetailContent(
      line: outcomeLine([
        word,
        if (battery != null)
          '${l.battery_title} ${DeviceStateRows.number(battery, 0)} %',
      ]),
      warnings: DeviceStateRows.warnings(l, device),
      isActive: working,
      hero: DeviceStateHero(
        value: word,
        dimmed: status == null && on == null,
        state: channel == null
            ? ControlState.idle
            : control.stateOf(channel, property),
        buttons: [
          if (property != null && property.isWritable) ...[
            // Its on does not follow what the vacuum does by itself: both
            // are sent whatever it reports.
            DeviceStateButton(
              id: 'start',
              label: l.vacuum_start,
              icon: MdiIcons.play,
              selected: working,
              onTap: () => control.set(channel!, property, true, resend: true),
            ),
            DeviceStateButton(
              id: 'stop',
              label: l.window_covering_command_stop,
              icon: MdiIcons.stop,
              onTap: () => control.set(channel!, property, false, resend: true),
            ),
          ],
        ],
      ),
      sections: [
        DeviceStateSection(
          title: l.thermostat_details,
          rows: [
            if (mode != null)
              DeviceStateRow(
                id: 'mode',
                label: l.thermostat_details_mode,
                value: switch (mode) {
                  RobotVacuumModeValue.auto => l.device_state_mode_auto,
                  RobotVacuumModeValue.spot => l.device_state_mode_spot,
                  RobotVacuumModeValue.manual => l.device_state_mode_manual,
                },
              ),
            ...DeviceStateRows.readings(l, device),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
