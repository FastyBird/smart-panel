import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/air_device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/utils/humidifier_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_humidifier.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A humidifier: the target humidity and the slider that sets it, what the
/// room is at now, the modes, and the water tank first in the options.
class AirHumidifierDeviceDetail extends StatelessWidget {
  final AirHumidifierDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const AirHumidifierDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  /// Below this the tank needs water soon.
  static const num _lowWater = 20;

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<AirHumidifierDeviceView>(
        device: device,
        config: config,
        onBack: onBack,
        color: ThemeColors.climate,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    AirHumidifierDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = AirDeviceControls.channelOf(
      device,
      DevicesModuleChannelCategory.humidifier,
    );
    final fan = AirDeviceControls.channelOf(
      device,
      DevicesModuleChannelCategory.fan,
    );
    final air = AirDeviceControls(l, control, channel, fan: fan);
    final isWorking =
        textValueOf(
          channel?.propertyOf(DevicesModulePropertyCategory.status),
        ) ==
        HumidifierStatusValue.humidifying.value;

    return DeviceStateDetailContent(
      line: air.line(air.targetHumidity),
      warnings: [
        if (boolValueOf(
              channel?.propertyOf(DevicesModulePropertyCategory.waterTankEmpty),
            ) ??
            false)
          l.device_water_tank_empty_warning,
        ...DeviceStateRows.warnings(l, device),
      ],
      isActive: air.isOn,
      power: air.power,
      hero: air.humidityHero(
        device,
        segments: air.modes(
          (mode) => switch (HumidifierModeValue.fromValue(mode)) {
            final known? => HumidifierUtils.getModeLabel(l, known),
            null => null,
          },
          (mode) => switch (HumidifierModeValue.fromValue(mode)) {
            final known? => HumidifierUtils.getModeIcon(known),
            null => MdiIcons.tune,
          },
        ),
        doing: isWorking ? l.humidifier_status_humidifying : null,
      ),
      sections: [
        DeviceStateSection(
          title: l.group_options,
          rows: [
            ...air.waterTank(
              alert: DevicesModulePropertyCategory.waterTankEmpty,
              alertText: l.device_water_tank_empty,
              warnsAt: (level) => level < _lowWater,
            ),
            if (channel != null) ...[
              ...air.value(
                channel,
                DevicesModulePropertyCategory.mistLevel,
                l.humidifier_mist_level,
                (level) => switch (HumidifierMistLevelLevelValue.fromValue(
                  level,
                )) {
                  final known? => HumidifierUtils.getMistLevelLabel(l, known),
                  null => null,
                },
                canSet: air.isOn,
              ),
              ...air.toggle(
                channel,
                DevicesModulePropertyCategory.warmMist,
                l.humidifier_warm_mist,
              ),
            ],
            if (fan != null) ...air.fanOptions(fan),
            if (channel != null) ...[
              ...air.timer(channel),
              ...air.locked(channel),
            ],
          ],
        ),
        DeviceStateSection(
          title: l.thermostat_details,
          rows: [
            ...DeviceStateRows.readings(l, device),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
