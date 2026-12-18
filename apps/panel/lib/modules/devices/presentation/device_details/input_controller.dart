import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/button.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/input_controller.dart';
import 'package:flutter/material.dart';

/// The hardware inputs: the button used last, and what every input reads.
/// They are only read here.
class InputControllerDeviceDetail extends StatelessWidget {
  final InputControllerDeviceView device;
  final DeviceDetailConfig? config;

  const InputControllerDeviceDetail({
    super.key,
    required this.device,
    this.config,
  });

  @override
  Widget build(BuildContext context) =>
      DeviceStateDetail<InputControllerDeviceView>(
        device: device,
        config: config,
        tellsTime: true,
        builder: _content,
      );

  static DeviceStateDetailContent _content(
    BuildContext context,
    InputControllerDeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final inputs = DeviceStateRows.inputsOf(device);
    final pressed = [
      for (final input in inputs.whereType<ButtonChannelView>())
        if (DeviceStateRows.pressOf(l, input) != null) input,
    ];
    // The one used last; one that does not say when comes after the rest.
    final last = pressed.isEmpty
        ? null
        : pressed.reduce((a, b) {
            final at = DeviceStateRows.pressedAt(a);
            final bt = DeviceStateRows.pressedAt(b);
            if (bt == null) return a;

            return at == null || bt.isAfter(at) ? b : a;
          });
    final at = last == null ? null : DeviceStateRows.pressedAt(last);

    return DeviceStateDetailContent(
      line: l.input_read_only(inputs.length),
      warnings: DeviceStateRows.warnings(l, device),
      hero: inputs.isEmpty
          ? null
          : last == null
          ? DeviceStateHero(value: l.device_state_idle, dimmed: true)
          : DeviceStateHero(
              value: DeviceStateRows.inputNameOf(l, device, last),
              caption: l.device_state_last_event,
              feedback: outcomeLine([
                DeviceStateRows.pressOf(l, last),
                if (at != null) DatetimeUtils.formatTimeAgo(at, l),
              ]),
            ),
      sections: [
        DeviceStateSection(
          title: l.input_list,
          rows: [
            ...DeviceStateRows.inputs(l, device),
            ...DeviceStateRows.readings(l, device),
          ],
        ),
      ],
    );
  }
}
