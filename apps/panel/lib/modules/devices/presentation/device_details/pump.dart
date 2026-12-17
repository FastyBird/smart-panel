import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_switches.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/switcher.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/pump.dart';
import 'package:flutter/material.dart';

/// A pump: whether it runs, and what its meters read.
class PumpDeviceDetail extends StatelessWidget {
  final PumpDeviceView device;
  final DeviceDetailConfig? config;

  const PumpDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<PumpDeviceView>(
    device: device,
    config: config,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    PumpDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final switches = DeviceStateSwitches(
      control,
      device.channels.whereType<SwitcherChannelView>().take(1),
    );
    final word = !switches.isKnown
        ? l.outcome_no_data
        : switches.anyOn
        ? l.device_state_running
        : l.on_state_off;

    return DeviceStateDetailContent(
      line: word,
      warnings: DeviceStateRows.warnings(l, device),
      isActive: switches.anyOn,
      hero: DeviceStateHero(
        value: word,
        dimmed: !switches.anyOn,
        state: switches.state,
        buttons: switches.buttons(l),
      ),
      sections: [
        DeviceStateSection(
          title: l.thermostat_details,
          rows: DeviceStateRows.readings(l, device),
        ),
      ],
    );
  }
}
