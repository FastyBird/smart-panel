import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/air_device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/fan.dart';
import 'package:flutter/material.dart';

/// A fan: its speed with the slider or the levels that set it, the modes,
/// and how it blows in the options.
class FanDeviceDetail extends StatelessWidget {
  final FanDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const FanDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  @override
  Widget build(BuildContext context) => DeviceStateDetail<FanDeviceView>(
    device: device,
    config: config,
    onBack: onBack,
    color: ThemeColors.climate,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    FanDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final fan = AirDeviceControls.channelOf(
      device,
      DevicesModuleChannelCategory.fan,
    );
    final air = AirDeviceControls(l, control, fan);
    final mode = air.isOn ? air.fanMode : null;

    return DeviceStateDetailContent(
      line: air.line(air.speedText),
      warnings: DeviceStateRows.warnings(l, device),
      isActive: air.isOn,
      power: air.power,
      hero: air.speedHero(
        feedback: mode == null ? null : l.device_mode_named(mode),
      ),
      sections: [
        DeviceStateSection(
          title: l.group_options,
          rows: [
            if (fan != null) ...[
              ...air.fanMotion(fan),
              ...air.timer(fan),
              ...air.locked(fan),
            ],
          ],
        ),
        DeviceStateSection(
          title: l.thermostat_details,
          rows: DeviceStateRows.readings(l, device),
        ),
        DeviceStateSection(
          title: l.input_list,
          rows: DeviceStateRows.inputs(l, device),
        ),
      ],
    );
  }
}
