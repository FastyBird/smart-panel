import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:flutter/material.dart';

/// A device of no kind the panel knows: everything it reports, filling the
/// page. It has no controls.
class GenericDeviceDetail extends StatelessWidget {
  final DeviceView device;
  final DeviceDetailConfig? config;

  const GenericDeviceDetail({super.key, required this.device, this.config});

  @override
  Widget build(BuildContext context) => DeviceStateDetail<DeviceView>(
    device: device,
    config: config,
    tellsTime: true,
    builder: _content,
  );

  static DeviceStateDetailContent _content(
    BuildContext context,
    DeviceView device,
    DeviceStateControl control,
  ) {
    final l = AppLocalizations.of(context)!;
    final information = device.channels
        .where(
          (c) => c.category == DevicesModuleChannelCategory.deviceInformation,
        )
        .firstOrNull;
    final read = [
      ...DeviceStateRows.inputs(l, device),
      ...DeviceStateRows.readings(l, device),
    ];
    // A channel may have more than one row, named after it.
    bool isRead(ChannelView channel) => read.any(
      (r) => r.id == channel.id || r.id.startsWith('${channel.id}-'),
    );

    return DeviceStateDetailContent(
      line: l.device_detail_no_controls,
      warnings: DeviceStateRows.warnings(l, device),
      sections: [
        DeviceStateSection(
          title: l.device_state_properties,
          rows: [
            ...read,
            for (final channel in device.channels)
              if (channel != information && !isRead(channel))
                ..._values(l, channel),
            ..._information(l, information),
          ],
        ),
      ],
    );
  }

  /// Every value [channel] reports, named after the channel, and after the
  /// property when it has more than one.
  static List<DeviceStateRow> _values(AppLocalizations l, ChannelView channel) {
    final values = [
      for (final property in channel.properties)
        if (property.isReadable) (property, _valueOf(l, property)),
    ].where((v) => v.$2 != null).toList();

    return [
      for (final (property, value) in values)
        DeviceStateRow(
          id: property.id,
          label: values.length == 1
              ? channel.name
              : outcomeLine([channel.name, property.name]),
          value: value!,
        ),
    ];
  }

  static String? _valueOf(AppLocalizations l, ChannelPropertyView property) {
    if (boolValueOf(property) case final on?) {
      return on ? l.on_state_on : l.on_state_off;
    }
    if (numberValueOf(property) case final number?) {
      final unit = property.unit ?? '';

      return [
        DeviceStateRows.number(number, 2),
        if (unit.isNotEmpty) unit,
      ].join(' ');
    }

    return textValueOf(property);
  }

  static List<DeviceStateRow> _information(
    AppLocalizations l,
    ChannelView? channel,
  ) {
    DeviceStateRow? row(
      DevicesModulePropertyCategory category,
      String label, [
      String? Function(ChannelPropertyView property)? format,
    ]) {
      final property = channel?.propertyOf(category);
      if (property == null) return null;
      final value =
          (format ?? (p) => textValueOf(p) ?? numberValueOf(p)?.toString())(
            property,
          );

      return value == null
          ? null
          : DeviceStateRow(id: property.id, label: label, value: value);
    }

    return [
      ?row(
        DevicesModulePropertyCategory.manufacturer,
        l.device_state_manufacturer,
      ),
      ?row(DevicesModulePropertyCategory.model, l.device_state_model),
      ?row(DevicesModulePropertyCategory.serialNumber, l.device_state_serial),
      ?row(
        DevicesModulePropertyCategory.firmwareRevision,
        l.device_state_firmware,
      ),
      ?row(
        DevicesModulePropertyCategory.hardwareRevision,
        l.device_state_hardware,
      ),
      ?row(
        DevicesModulePropertyCategory.linkQuality,
        l.device_state_signal,
        (p) => switch (numberValueOf(p)) {
          final num level =>
            '${DeviceStateRows.number(level, 0)} ${p.unit ?? '%'}',
          null => null,
        },
      ),
      ?row(
        DevicesModulePropertyCategory.connectionType,
        l.device_state_connection,
        (p) => switch (textValueOf(p)) {
          'wired' => l.device_state_connection_wired,
          'wifi' => 'Wi-Fi',
          'zigbee' => 'Zigbee',
          'bluetooth' => 'Bluetooth',
          final other => other,
        },
      ),
    ];
  }
}
