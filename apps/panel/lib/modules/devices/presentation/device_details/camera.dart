import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/camera_picture.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/camera.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/mixins.dart'
    show selectMainCameraChannel;
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart'
    show SecurityAlarmLook, SecurityRingStyle;
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A camera: its picture, whether it can be watched, and what it detects.
class CameraDeviceDetail extends StatelessWidget {
  final CameraDeviceView device;
  final DeviceDetailConfig? config;

  const CameraDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => CameraPictureDetail<CameraDeviceView>(
    device: device,
    config: config,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    CameraDeviceView device,
    CameraHeroPicture? picture,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = selectMainCameraChannel(
      device.channels.whereType<CameraChannelView>().toList(),
    );
    final status = CameraStatusValue.fromValue(
      textValueOf(channel?.propertyOf(DevicesModulePropertyCategory.status)) ??
          '',
    );
    final word = switch (status) {
      CameraStatusValue.available => l.camera_state_available,
      CameraStatusValue.inUse => l.camera_state_in_use,
      CameraStatusValue.unavailable => l.camera_state_unavailable,
      CameraStatusValue.offline => l.device_status_offline,
      CameraStatusValue.initializing => l.camera_state_starting,
      CameraStatusValue.error => l.error,
      null => l.outcome_no_data,
    };
    final works =
        status == CameraStatusValue.available ||
        status == CameraStatusValue.inUse;
    final broken =
        status == CameraStatusValue.unavailable ||
        status == CameraStatusValue.offline ||
        status == CameraStatusValue.error;

    return DeviceStateDetailContent(
      line: word,
      warnings: [if (broken) word, ...DeviceStateRows.warnings(l, device)],
      isActive: works,
      hero: DeviceStateHero(
        value: word,
        dimmed: status == null,
        ring: SecurityAlarmLook(
          tone: works
              ? AppStatus.ok
              : broken
              ? AppStatus.warning
              : AppStatus.info,
          style: status == null
              ? SecurityRingStyle.dashed
              : works
              ? SecurityRingStyle.solid
              : SecurityRingStyle.outlined,
          icon: broken ? MdiIcons.videoOff : MdiIcons.video,
          label: word,
        ),
        media: picture?.media,
        buttons: picture?.buttons ?? const [],
      ),
      sections: [
        DeviceStateSection(
          title: l.window_covering_info_status,
          rows: [
            ...cameraRows(l, device),
            ...DeviceStateRows.readings(l, device),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}

/// The light and the microphone of a camera or a doorbell.
List<DeviceStateRow> cameraRows(AppLocalizations l, DeviceView device) {
  DeviceStateRow? row(String id, String label, bool? on) => on == null
      ? null
      : DeviceStateRow(
          id: id,
          label: label,
          value: on ? l.on_state_on : l.on_state_off,
          tone: on ? DeviceStateTone.plain : DeviceStateTone.dim,
        );
  final light = device.channels
      .where((c) => c.category == DevicesModuleChannelCategory.light)
      .firstOrNull;
  final microphone = device.channels
      .where((c) => c.category == DevicesModuleChannelCategory.microphone)
      .firstOrNull;

  return [
    ?row('light', l.sensor_label_light, boolValueOf(light?.onProperty)),
    ?row(
      'microphone',
      l.device_state_microphone,
      boolValueOf(microphone?.propertyOf(DevicesModulePropertyCategory.active)),
    ),
  ];
}
