import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/heater_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/water_heater.dart';
import 'package:flutter/material.dart';

/// A water heater: the target and the slider that sets it, what the water
/// is at now, and the power in the header.
class WaterHeaterDeviceDetail extends StatelessWidget {
  final WaterHeaterDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const WaterHeaterDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<WaterHeaterDeviceView>(
        device: device,
        config: config,
        onBack: onBack,
        color: ThemeColors.climate,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    WaterHeaterDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;

    return HeaterDetail.content(
      context,
      device,
      control,
      // The water takes no finer target.
      inWholeDegrees: true,
      sections: [
        DeviceStateSection(
          title: l.thermostat_details,
          rows: DeviceStateRows.readings(l, device),
        ),
      ],
    );
  }
}
