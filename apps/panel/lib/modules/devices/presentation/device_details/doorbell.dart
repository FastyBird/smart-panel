import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/doorbell.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/lock.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/doorbell.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook, SecurityRingStyle;
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A doorbell: its last ring, and what it watches. The live image is a
/// follow-up.
class DoorbellDeviceDetail extends StatelessWidget {
  final DoorbellDeviceView device;
  final DeviceDetailConfig? config;

  const DoorbellDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<DoorbellDeviceView>(
    device: device,
    config: config,
    color: ThemeColors.indigo,
    tellsTime: true,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    DoorbellDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels
        .whereType<DoorbellChannelView>()
        .firstOrNull;
    final property = channel?.propertyOf(DevicesModulePropertyCategory.event);
    final event = textValueOf(property);
    final at = property?.lastUpdated;
    final ago = event == null || at == null
        ? null
        : DatetimeUtils.formatTimeAgo(at, l);
    final lock = device.channels.whereType<LockChannelView>().firstOrNull;
    final lockStatus = textValueOf(
      lock?.propertyOf(DevicesModulePropertyCategory.status),
    );
    final word = event == null
        ? l.device_state_idle
        : DeviceStateRows.eventLabel(l, event);

    return DeviceStateDetailContent(
      line: ago ?? word,
      warnings: DeviceStateRows.warnings(l, device),
      isActive: true,
      hero: DeviceStateHero(
        value: word,
        caption: event == null ? null : l.device_state_last_ring,
        ring: SecurityAlarmLook(
          tone: AppStatus.info,
          style: SecurityRingStyle.outlined,
          icon: MdiIcons.bell,
          label: word,
        ),
        feedback: ago,
      ),
      sections: [
        DeviceStateSection(
          title: l.window_covering_info_status,
          rows: [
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
            ...cameraRows(l, device),
            ...DeviceStateRows.readings(l, device),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
