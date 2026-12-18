import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_switches.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/outlet.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/switcher.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/switcher.dart';
import 'package:flutter/material.dart';

/// A wall switch: how many of its channels are on, and a switch for each.
class SwitcherDeviceDetail extends StatelessWidget {
  final SwitcherDeviceView device;
  final DeviceDetailConfig? config;

  const SwitcherDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<SwitcherDeviceView>(
    device: device,
    config: config,
    color: ThemeColors.lights,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    SwitcherDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final switches = DeviceStateSwitches(
      control,
      device.channels.where(
        (c) => c is SwitcherChannelView || c is OutletChannelView,
      ),
    );
    final several = switches.channels.length > 1;
    final total = switches.channels.length;
    final childLock = device.channels
        .whereType<SwitcherChannelView>()
        .map((c) => c.propertyOf(DevicesModulePropertyCategory.childLock))
        .nonNulls
        .firstOrNull;
    final locked = boolValueOf(childLock);
    final word = !switches.isKnown
        ? l.outcome_no_data
        : several
        ? l.device_state_channels_count(switches.onCount, total)
        : switches.anyOn
        ? l.on_state_on
        : l.on_state_off;

    return DeviceStateDetailContent(
      line: switches.isKnown && several
          ? l.device_state_channels_line(switches.onCount, total)
          : word,
      warnings: DeviceStateRows.warnings(l, device),
      isActive: switches.anyOn,
      hero: DeviceStateHero(
        value: word,
        dimmed: !switches.anyOn,
        feedback: switches.isKnown && several
            ? l.device_state_channels_on
            : null,
        state: switches.state,
        buttons: switches.buttons(l),
      ),
      sections: [
        DeviceStateSection(title: l.device_channels, rows: switches.rows(l)),
        DeviceStateSection(
          title: l.thermostat_details,
          rows: [
            ...DeviceStateRows.readings(l, device),
            if (childLock != null && locked != null)
              DeviceStateRow(
                id: childLock.id,
                label: l.device_child_lock,
                value: locked ? l.on_state_on : l.on_state_off,
                tone: locked ? DeviceStateTone.plain : DeviceStateTone.dim,
              ),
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
