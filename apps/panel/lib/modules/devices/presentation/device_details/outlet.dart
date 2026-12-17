import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_switches.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/electrical_power.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/outlet.dart';
import 'package:flutter/material.dart';

/// An outlet: the power it draws now, or whether it is on, and one switch
/// for each socket of a strip.
class OutletDeviceDetail extends StatelessWidget {
  final OutletDeviceView device;
  final DeviceDetailConfig? config;

  const OutletDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<OutletDeviceView>(
    device: device,
    config: config,
    color: ThemeColors.energy,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    OutletDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final switches = DeviceStateSwitches(
      control,
      device.channels.whereType<OutletChannelView>(),
    );
    final meter = device.channels
        .whereType<ElectricalPowerChannelView>()
        .firstOrNull;
    final power = numberValueOf(
      meter?.propertyOf(DevicesModulePropertyCategory.power),
    );
    final state = !switches.isKnown
        ? l.outcome_no_data
        : switches.channels.length > 1
        ? l.device_state_channels_line(
            switches.onCount,
            switches.channels.length,
          )
        : switches.anyOn
        ? l.on_state_on
        : l.on_state_off;

    return DeviceStateDetailContent(
      line: outcomeLine([
        state,
        if (switches.anyOn) DeviceStateRows.power(meter),
      ]),
      warnings: DeviceStateRows.warnings(l, device),
      isActive: switches.anyOn,
      hero: power == null
          ? DeviceStateHero(
              value: state,
              dimmed: !switches.anyOn,
              state: switches.state,
              buttons: switches.buttons(l),
            )
          : DeviceStateHero(
              value: DeviceStateRows.number(power, 1),
              unit: ' W',
              caption: l.device_state_power_now,
              isWord: false,
              dimmed: !switches.anyOn,
              feedback: state,
              state: switches.state,
              buttons: switches.buttons(l),
            ),
      sections: [
        DeviceStateSection(title: l.device_channels, rows: switches.rows(l)),
        DeviceStateSection(
          title: l.thermostat_details,
          rows: [
            // The hero has the power.
            ...DeviceStateRows.readings(
              l,
              device,
              except: {DevicesModuleChannelCategory.electricalPower},
            ),
            ...DeviceStateRows.electricity(l, meter),
          ],
        ),
        DeviceStateSection(
          title: l.input_list,
          rows: DeviceStateRows.inputs(l, device),
        ),
      ],
    );
  }
}
