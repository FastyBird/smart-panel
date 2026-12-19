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
import 'package:fastybird_smart_panel/modules/devices/utils/dehumidifier_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_dehumidifier.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A dehumidifier: the target humidity and the slider that sets it, what the
/// room is at now, the modes, and the water tank first in the options.
class AirDehumidifierDeviceDetail extends StatelessWidget {
  final AirDehumidifierDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const AirDehumidifierDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  /// Above this the tank is to be emptied soon.
  static const num _highWater = 75;

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<AirDehumidifierDeviceView>(
        device: device,
        config: config,
        onBack: onBack,
        color: ThemeColors.climate,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    AirDehumidifierDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = AirDeviceControls.channelOf(
      device,
      DevicesModuleChannelCategory.dehumidifier,
    );
    final fan = AirDeviceControls.channelOf(
      device,
      DevicesModuleChannelCategory.fan,
    );
    final air = AirDeviceControls(l, control, channel, fan: fan);
    final defrost = channel?.propertyOf(
      DevicesModulePropertyCategory.defrostActive,
    );
    final defrosting = boolValueOf(defrost);
    final status = defrosting ?? false
        ? DehumidifierStatusValue.defrosting
        : DehumidifierStatusValue.fromValue(
            textValueOf(
                  channel?.propertyOf(DevicesModulePropertyCategory.status),
                ) ??
                '',
          );

    return DeviceStateDetailContent(
      line: air.line(air.targetHumidity),
      warnings: [
        if (boolValueOf(
              channel?.propertyOf(DevicesModulePropertyCategory.waterTankFull),
            ) ??
            false)
          l.device_water_tank_full_warning,
        ...DeviceStateRows.warnings(l, device),
      ],
      isActive: air.isOn,
      power: air.power,
      hero: air.humidityHero(
        device,
        segments: air.modes(
          (mode) => switch (DehumidifierModeValue.fromValue(mode)) {
            final known? => DehumidifierUtils.getModeLabel(l, known),
            null => null,
          },
          (mode) => switch (DehumidifierModeValue.fromValue(mode)) {
            final known? => DehumidifierUtils.getModeIcon(known),
            null => MdiIcons.tune,
          },
        ),
        doing: status == null || status == DehumidifierStatusValue.idle
            ? null
            : DehumidifierUtils.getStatusLabel(l, status),
      ),
      sections: [
        DeviceStateSection(
          title: l.group_options,
          rows: [
            ...air.waterTank(
              alert: DevicesModulePropertyCategory.waterTankFull,
              alertText: l.device_water_tank_full,
              warnsAt: (level) => level > _highWater,
            ),
            if (fan != null) ...air.fanOptions(fan),
            if (channel != null) ...[
              ...air.timer(channel),
              ...air.locked(channel),
            ],
            if (defrost != null)
              DeviceStateRow(
                id: defrost.id,
                label: l.dehumidifier_defrost,
                value: switch (defrosting) {
                  true => l.dehumidifier_defrost_active,
                  false => l.dehumidifier_status_idle,
                  null => DeviceStateRows.unknown,
                },
                tone: defrosting ?? false
                    ? DeviceStateTone.plain
                    : DeviceStateTone.dim,
              ),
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
