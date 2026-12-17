import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/valve.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/valve.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/sprinkler.dart';
import 'package:fastybird_smart_panel/spec/channels_properties_payloads_spec.g.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A sprinkler: whether it runs and for how long still, with Run and Stop.
/// One with no run time asks before it starts, as a water valve does.
class SprinklerDeviceDetail extends StatelessWidget {
  final SprinklerDeviceView device;
  final DeviceDetailConfig? config;

  const SprinklerDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<SprinklerDeviceView>(
    device: device,
    config: config,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    SprinklerDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final channel = device.channels.whereType<ValveChannelView>().firstOrNull;
    final property = channel?.onProperty;
    final running = channel == null ? null : control.isOn(channel, property);
    final seconds = numberValueOf(
      channel?.propertyOf(DevicesModulePropertyCategory.duration),
    );
    final runTime = seconds == null || seconds <= 0
        ? null
        : (seconds / 60).ceil();
    final left = valveMinutesLeft(channel);
    final mode = ValveModeValue.fromValue(
      textValueOf(channel?.propertyOf(DevicesModulePropertyCategory.mode)) ??
          '',
    );
    final word = switch (running) {
      true => l.device_state_running,
      false => l.on_state_off,
      null => l.outcome_no_data,
    };

    Future<void> run() async {
      if (runTime == null) {
        final confirmed = await showAppConfirmDialog(
          context: context,
          title: l.sprinkler_run_confirm_title(device.name),
          message: l.sprinkler_run_confirm_message,
          confirmLabel: l.sprinkler_run,
        );
        if (!confirmed) return;
      }
      control.set(channel!, property!, true);
    }

    return DeviceStateDetailContent(
      line: word,
      warnings: DeviceStateRows.warnings(l, device),
      isActive: running ?? false,
      hero: DeviceStateHero(
        value: word,
        dimmed: !(running ?? false),
        feedback: (running ?? false) && left != null
            ? l.sprinkler_remaining(left)
            : null,
        state: channel == null
            ? ControlState.idle
            : control.stateOf(channel, property),
        buttons: [
          if (property != null) ...[
            DeviceStateButton(
              id: 'run',
              label: runTime == null
                  ? l.sprinkler_run
                  : l.sprinkler_run_minutes(runTime),
              icon: MdiIcons.play,
              selected: running ?? false,
              onTap: property.isWritable ? run : null,
            ),
            DeviceStateButton(
              id: 'stop',
              label: l.window_covering_command_stop,
              icon: MdiIcons.stop,
              onTap: property.isWritable
                  ? () => control.set(channel!, property, false)
                  : null,
            ),
          ],
        ],
      ),
      sections: [
        DeviceStateSection(
          title: l.thermostat_details,
          rows: [
            ...DeviceStateRows.readings(l, device),
            ?valveModeRow(l, mode),
            ...DeviceStateRows.health(l, channel),
          ],
        ),
      ],
    );
  }
}
