import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/door.dart';
import 'package:flutter/material.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/door.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/lock.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook, SecurityRingStyle;
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A door or garage door: where it stands and what is in its way. It is read
/// here, as a lock is.
class DoorDeviceDetail extends StatelessWidget {
  final DoorDeviceView device;
  final DeviceDetailConfig? config;

  const DoorDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<DoorDeviceView>(
    device: device,
    config: config,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    DoorDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels.whereType<DoorChannelView>().firstOrNull;
    final status = DoorStatusValue.fromValue(
      textValueOf(channel?.propertyOf(DevicesModulePropertyCategory.status)) ??
          '',
    );
    final obstruction = boolValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.obstruction),
    );
    final position = numberValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.percentage),
    );
    final lock = device.channels.whereType<LockChannelView>().firstOrNull;
    final lockStatus = textValueOf(
      lock?.propertyOf(DevicesModulePropertyCategory.status),
    );
    final word = switch (status) {
      DoorStatusValue.opened => l.window_covering_status_open,
      DoorStatusValue.closed => l.window_covering_status_closed,
      DoorStatusValue.opening => l.window_covering_status_opening,
      DoorStatusValue.closing => l.window_covering_status_closing,
      DoorStatusValue.stopped => l.window_covering_status_stopped,
      null => l.outcome_no_data,
    };
    final closed = status == DoorStatusValue.closed;

    return DeviceStateDetailContent(
      line: word,
      warnings: DeviceStateRows.warnings(l, device),
      isActive: status != null && !closed,
      hero: DeviceStateHero(
        value: word,
        dimmed: status == null,
        ring: SecurityAlarmLook(
          tone: status == null || closed ? AppStatus.info : AppStatus.warning,
          style: status == null
              ? SecurityRingStyle.dashed
              : SecurityRingStyle.outlined,
          icon: status == null
              ? MdiIcons.doorClosed
              : closed
              ? MdiIcons.check
              : MdiIcons.doorOpen,
          label: word,
        ),
        feedback: position != null && !closed
            ? l.window_covering_position_open_percent(position.round())
            : null,
      ),
      sections: [
        DeviceStateSection(
          title: l.window_covering_info_status,
          rows: [
            if (obstruction != null)
              DeviceStateRow(
                id: 'obstruction',
                label: l.window_covering_info_obstruction,
                value: obstruction
                    ? l.window_covering_obstruction_detected
                    : l.window_covering_obstruction_clear,
                tone: obstruction
                    ? DeviceStateTone.warning
                    : DeviceStateTone.ok,
              ),
            if (lock != null && lockStatus != null)
              DeviceStateRow(
                id: lock.id,
                label: l.sensor_label_lock,
                value: lockStatus == LockStatusValue.locked.value
                    ? l.security_point_locked
                    : l.security_point_unlocked,
                tone: lockStatus == LockStatusValue.locked.value
                    ? DeviceStateTone.ok
                    : DeviceStateTone.plain,
              ),
            ...DeviceStateRows.readings(l, device),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
