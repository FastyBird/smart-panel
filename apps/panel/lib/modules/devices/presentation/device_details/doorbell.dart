import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/camera_picture.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/doorbell.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/doorbell.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook, SecurityRingStyle;
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A doorbell: its camera's picture if it has one, its last ring, and what it
/// watches.
class DoorbellDeviceDetail extends StatelessWidget {
  final DoorbellDeviceView device;
  final DeviceDetailConfig? config;

  const DoorbellDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => CameraPictureDetail<DoorbellDeviceView>(
    device: device,
    config: config,
    tellsTime: true,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    DoorbellDeviceView device,
    CameraHeroPicture? picture,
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
    final word = event == null
        ? l.device_state_idle
        : DeviceStateRows.eventLabel(l, event);

    return DeviceStateDetailContent(
      // Under a picture the hero says when; a time alone would pass for the
      // picture's age.
      line: picture == null ? ago ?? word : word,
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
        media: picture?.media,
        buttons: picture?.buttons ?? const [],
      ),
      sections: [
        DeviceStateSection(
          title: l.window_covering_info_status,
          rows: [
            ?DeviceStateRows.lock(l, device),
            ...cameraRows(l, device),
            ...DeviceStateRows.readings(l, device),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
