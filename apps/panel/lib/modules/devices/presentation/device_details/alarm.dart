import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/alarm.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/alarm.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook;
import 'package:flutter/material.dart';

/// An alarm: its arming state with the ring of the Security view, and what
/// its siren and contacts say. It is read here; arming it is a follow-up.
class AlarmDeviceDetail extends StatelessWidget {
  final AlarmDeviceView device;
  final DeviceDetailConfig? config;

  const AlarmDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<AlarmDeviceView>(
    device: device,
    config: config,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    AlarmDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels.whereType<AlarmChannelView>().firstOrNull;
    final triggered = boolValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.triggered),
    );
    final siren = boolValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.siren),
    );
    final lastEvent = textValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.lastEvent),
    );
    // The lifecycle state says more than the plain trigger, where an alarm
    // has it.
    final alarmState =
        AlarmState.fromString(
          textValueOf(
            channel?.propertyOf(DevicesModulePropertyCategory.alarmState),
          ),
        ) ??
        (triggered ?? false ? AlarmState.triggered : null);
    final look = SecurityAlarmLook.of(
      SecurityStatusModel(
        armedState: ArmedState.fromString(
          textValueOf(channel?.propertyOf(DevicesModulePropertyCategory.state)),
        ),
        alarmState: alarmState,
        highestSeverity: Severity.info,
        activeAlertsCount: 0,
        hasCriticalAlert: false,
        activeAlerts: const [],
      ),
      l,
    );
    final alarming = alarmState != null && alarmState != AlarmState.idle;

    return DeviceStateDetailContent(
      line: look.label,
      warnings: [
        if (alarming) look.label,
        ...DeviceStateRows.warnings(l, device),
      ],
      isActive: !look.calm,
      hero: DeviceStateHero(value: look.label, ring: look),
      sections: [
        DeviceStateSection(
          title: l.window_covering_info_status,
          rows: [
            if (siren != null)
              DeviceStateRow(
                id: 'siren',
                label: l.device_state_siren,
                value: siren ? l.on_state_on : l.on_state_off,
                tone: siren ? DeviceStateTone.warning : DeviceStateTone.dim,
              ),
            if (lastEvent != null)
              DeviceStateRow(
                id: 'last-event',
                label: l.device_state_last_event,
                value: lastEvent,
              ),
            ...DeviceStateRows.readings(l, device),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
