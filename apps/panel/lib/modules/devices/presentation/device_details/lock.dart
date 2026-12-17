import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/lock.dart';
import 'package:flutter/material.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/lock.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook, SecurityRingStyle;
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A lock: whether it is locked, and what its door and battery say. It is
/// read here; unlocking asks for more than a tap and has its own place.
class LockDeviceDetail extends StatelessWidget {
  final LockDeviceView device;
  final DeviceDetailConfig? config;

  const LockDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<LockDeviceView>(
    device: device,
    config: config,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    LockDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels.whereType<LockChannelView>().firstOrNull;
    final locked = switch (textValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.status),
    )) {
      final String status when status == LockStatusValue.locked.value => true,
      final String status when status == LockStatusValue.unlocked.value =>
        false,
      _ => null,
    };
    final word = switch (locked) {
      true => l.security_point_locked,
      false => l.security_point_unlocked,
      null => l.outcome_no_data,
    };

    return DeviceStateDetailContent(
      line: word,
      warnings: DeviceStateRows.warnings(l, device),
      isActive: locked ?? false,
      hero: DeviceStateHero(
        value: word,
        dimmed: locked == null,
        ring: SecurityAlarmLook(
          tone: switch (locked) {
            true => AppStatus.ok,
            false => AppStatus.warning,
            null => AppStatus.info,
          },
          style: switch (locked) {
            true => SecurityRingStyle.solid,
            false => SecurityRingStyle.outlined,
            null => SecurityRingStyle.dashed,
          },
          icon: locked ?? true ? MdiIcons.lock : MdiIcons.lockOpenVariant,
          label: word,
        ),
      ),
      sections: [
        DeviceStateSection(
          title: l.window_covering_info_status,
          rows: [
            // The contact beside the lock is the door's.
            ...DeviceStateRows.readings(
              l,
              device,
              names: {
                DevicesModuleChannelCategory.contact: l.sensor_label_door,
              },
            ),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
