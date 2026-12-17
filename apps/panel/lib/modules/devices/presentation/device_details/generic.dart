import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/channel_values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/device_state_rows.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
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

    return DeviceStateDetailContent(
      line: l.device_detail_no_controls,
      warnings: DeviceStateRows.warnings(l, device),
      sections: [
        DeviceStateSection(
          title: l.device_state_properties,
          rows: [
            ...DeviceStateRows.inputs(l, device),
            ...DeviceStateRows.readings(l, device),
            for (final channel in device.channels)
              if (channel != information) ..._values(l, device, channel),
            ..._information(l, information),
            if (information != null)
              for (final (property, value) in _left(l, information, {
                for (final category in _informationShown)
                  ?information.propertyOf(category)?.id,
              }))
                DeviceStateRow(
                  id: property.id,
                  label: _nameOf(property),
                  value: value,
                ),
          ],
        ),
      ],
    );
  }

  /// What [channel] reports besides the rows it has by now, named after the
  /// channel, and after the property unless it is the channel's only value.
  static List<DeviceStateRow> _values(
    AppLocalizations l,
    DeviceView device,
    ChannelView channel,
  ) {
    final shown = DeviceStateRows.shownOf(l, channel);
    final values = _left(l, channel, shown);
    final name = shown.isEmpty || channel.hasName
        ? channel.name
        : DeviceStateRows.nameOf(l, channel, device.channels);

    return [
      for (final (property, value) in values)
        DeviceStateRow(
          id: property.id,
          label: shown.isEmpty && values.length == 1
              ? name
              : outcomeLine([name, _nameOf(property)]),
          value: value,
        ),
    ];
  }

  /// The values of [channel] without the properties in [shown].
  static List<(ChannelPropertyView, String)> _left(
    AppLocalizations l,
    ChannelView channel,
    Set<String> shown,
  ) => [
    for (final property in channel.properties)
      if (property.isReadable && !shown.contains(property.id))
        if (_valueOf(l, channel, property) case final value?) (property, value),
  ];

  /// A property's own name; its kind in plain words for one without.
  static String _nameOf(ChannelPropertyView property) {
    final name = property.name;
    if (name != property.category.json || name.isEmpty) return name;

    return name[0].toUpperCase() + name.substring(1).replaceAll('_', ' ');
  }

  static String? _valueOf(
    AppLocalizations l,
    ChannelView channel,
    ChannelPropertyView property,
  ) {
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

    final text = textValueOf(property);

    return text == null
        ? null
        : SensorUtils.translate(
                l,
                channel.category,
                property.category,
                text,
                short: false,
              ) ??
              text;
  }

  /// The properties [_information] has a row for.
  static const List<DevicesModulePropertyCategory> _informationShown = [
    DevicesModulePropertyCategory.manufacturer,
    DevicesModulePropertyCategory.model,
    DevicesModulePropertyCategory.serialNumber,
    DevicesModulePropertyCategory.firmwareRevision,
    DevicesModulePropertyCategory.hardwareRevision,
    DevicesModulePropertyCategory.linkQuality,
    DevicesModulePropertyCategory.connectionType,
  ];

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
