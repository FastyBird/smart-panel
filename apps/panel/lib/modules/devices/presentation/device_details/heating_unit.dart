import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/air_device_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/heater_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/heating_unit.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';

/// A heating unit: the target and the slider that sets it, what the room is
/// at now, and the power in the header. A unit that opens in steps or in
/// percent has its output in the list.
class HeatingUnitDeviceDetail extends StatelessWidget {
  final HeatingUnitDeviceView device;
  final VoidCallback? onBack;
  final DeviceDetailConfig? config;

  const HeatingUnitDeviceDetail({
    super.key,
    required this.device,
    this.onBack,
    this.config,
  });

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<HeatingUnitDeviceView>(
        device: device,
        config: config,
        onBack: onBack,
        color: ThemeColors.climate,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    HeatingUnitDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final heater = AirDeviceControls.channelOf(
      device,
      DevicesModuleChannelCategory.heater,
    );
    final controls = AirDeviceControls(l, control, heater);

    return HeaterDetail.content(
      context,
      device,
      control,
      inWholeDegrees: false,
      sections: [
        DeviceStateSection(
          title: l.thermostat_details,
          rows: [
            if (heater != null)
              ...controls.value(
                heater,
                DevicesModulePropertyCategory.position,
                l.heating_unit_output,
                _opened,
                canSet: controls.isOn,
              ),
            ...DeviceStateRows.readings(
              l,
              device,
              names: {
                DevicesModuleChannelCategory.temperature:
                    l.thermostat_details_room,
                DevicesModuleChannelCategory.contact: l.contact_sensor_window,
              },
              // Heat goes out of an open window.
              warns: (channel) =>
                  channel.category == DevicesModuleChannelCategory.contact &&
                  (boolValueOf(
                        channel.propertyOf(
                          DevicesModulePropertyCategory.detected,
                        ),
                      ) ??
                      false),
            ),
          ],
        ),
      ],
    );
  }

  /// How far the heater is opened in the steps it names.
  static String? _opened(String position) =>
      switch (HeaterPositionStateValue.fromValue(position)) {
        HeaterPositionStateValue.closed => '0 %',
        HeaterPositionStateValue.quarter => '25 %',
        HeaterPositionStateValue.half => '50 %',
        HeaterPositionStateValue.threeQuarter => '75 %',
        HeaterPositionStateValue.open => '100 %',
        null => null,
      };
}
