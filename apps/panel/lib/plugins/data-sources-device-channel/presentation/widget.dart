import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/data_sources/data_source.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/data_sources/value.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/channel.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/property.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/view.dart';
import 'package:fastybird_smart_panel/plugins/data-sources-device-channel/views/view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

class DeviceChannelDataSourceWidget
    extends DataSourceWidget<DeviceChannelDataSourceView> {
  const DeviceChannelDataSourceWidget(super.dataSource, {super.key});

  @override
  Widget build(BuildContext context) {
    return Consumer<DevicesService>(builder: (
      context,
      devicesService,
      _,
    ) {
      final DeviceView? device = devicesService.getDevice(dataSource.device);

      if (device == null) {
        // Once the devices are read, one that is not there was removed.
        return devicesService.devicesLoaded
            ? const DataSourceValue.missing()
            : const DataSourceValue.loading();
      }

      final ChannelView? channel = device.getChannel(dataSource.channel);

      if (channel == null) {
        return const DataSourceValue.missing();
      }

      final ChannelPropertyView? property = channel.getProperty(
        dataSource.property,
      );

      if (property == null) {
        return const DataSourceValue.missing();
      }

      return DataSourceValue(
        icon: _getIcon(property, channel),
        hasOwnIcon: dataSource.icon != null,
        value: _getValue(property, channel, context),
        unit: property.value == null || property.value is BooleanValueType
            ? null
            : property.unit,
      );
    });
  }

  IconData _getIcon(ChannelPropertyView property, ChannelView channel) {
    IconData? dataSourceIcon = dataSource.icon;

    if (dataSourceIcon != null) {
      return dataSourceIcon;
    }

    final icon = buildChannelPropertyIcon(property.category);

    // Most properties have only the generic icon; the channel's says what
    // is measured.
    return icon == MdiIcons.databaseCog
        ? buildChannelIcon(channel.category)
        : icon;
  }

  String _getValue(ChannelPropertyView property, ChannelView channel, BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    final value = property.value;

    switch (property.category) {
      case DevicesModulePropertyCategory.valueOn:
        // Not reported is not "Off".
        if (value is! BooleanValueType) {
          return localizations.value_not_available;
        }

        return value.value
            ? localizations.on_state_on
            : localizations.on_state_off;
      default:
        if (value is BooleanValueType) {
          return value.value
              ? localizations.on_state_on
              : localizations.on_state_off;
        }

        return SensorUtils.valueFormatterForCategory(channel.category)(property) ??
            localizations.value_not_available;
    }
  }
}
