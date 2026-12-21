import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/button_tile.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/data_source.dart';
import 'package:fastybird_smart_panel/modules/dashboard/presentation/widgets/tiles/tile.dart';
import 'package:fastybird_smart_panel/modules/dashboard/views/data_sources/view.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/plugins/data-sources-device-channel/views/view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/room_domain_classifier.dart';
import 'package:fastybird_smart_panel/plugins/tiles-device-preview/views/view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

/// A device on a dashboard (design canvas, "Dashboard tiles"): its icon turns
/// it on and off, the rest of the tile opens it.
class DevicePreviewTileWidget extends TileWidget<DevicePreviewTileView> {
  const DevicePreviewTileWidget(super.tile, {super.key});

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return Consumer<DevicesService>(
      builder: (context, devicesService, _) {
        final device = devicesService.getDevice(tile.device);

        if (device == null) {
          // A tile holds a device id from configuration, and the device behind
          // it can be gone: deleted, or hidden because a virtual device
          // replaced it, which drops it from this panel's repository. Before
          // the first read the id is simply not known yet, and "Loading" is
          // right; after it, it would never end.
          return devicesService.devicesLoaded
              ? TileNotice(
                  icon: MdiIcons.helpCircleOutline,
                  title: localizations.tile_device_missing,
                  message: localizations.tile_check_admin,
                  rowSpan: tile.rowSpan,
                  colSpan: tile.colSpan,
                )
              : TileNotice(
                  icon: MdiIcons.refresh,
                  title: localizations.state_loading,
                  rowSpan: tile.rowSpan,
                  colSpan: tile.colSpan,
                );
        }

        final domain = classifyDeviceToDomain(device.category);
        final isOn = device.isOn;
        final sensor = domain == DomainType.sensors && isOn == null;
        final offline = !device.isOnline;
        // What an offline device last reported is no longer its state.
        final sources = offline
            ? const <DataSourceView>[]
            : tile.dataSources
                  .where((source) => !_repeatsState(source, device))
                  .toList();

        return ButtonTileWidget(
          rowSpan: tile.rowSpan,
          colSpan: tile.colSpan,
          icon: tile.icon ?? buildDeviceIcon(device.category, device.icon),
          title: device.name,
          status: offline
              ? localizations.device_status_offline
              : isOn != null
              ? (isOn ? localizations.on_state_on : localizations.on_state_off)
              : sources.isNotEmpty
              ? null
              : sensor
              ? localizations.sensor_detail_reporting
              : localizations.sensor_ui_online,
          values: [for (final source in sources) buildDataSourceWidget(source)],
          isOn: isOn ?? false,
          isOffline: offline,
          activeColor: _colorOf(domain),
          iconAccentColor: sensor ? ThemeColors.sensors : null,
          longPressHint: localizations.tile_open_details,
          onTap: () => Navigator.pushNamed(context, '/device/${device.id}'),
          // Only what has an on/off switch: some report "on" without one.
          onIconTap:
              isOn == null || !devicesService.deviceSupportsPowerOn(device.id)
              ? null
              : () => _toggle(context, devicesService, device),
        );
      },
    );
  }

  /// The tile's own "On" or "Off" already says what this data source reads: it
  /// is the device's only on-state, and it says the same. One light of several
  /// says more than the device as a whole, and one that has not reported says
  /// "N/A" where the device may still show "Off".
  bool _repeatsState(DataSourceView source, DeviceView device) {
    if (device.isOn == null ||
        source is! DeviceChannelDataSourceView ||
        source.device != device.id) {
      return false;
    }

    final states = device.channels
        .expand((channel) => channel.properties)
        .where(
          (property) =>
              property.category == DevicesModulePropertyCategory.valueOn,
        )
        .toList();

    if (states.length != 1 || states.single.id != source.property) return false;

    final value = states.single.value;

    return value is BooleanValueType && value.value == device.isOn;
  }

  Future<void> _toggle(
    BuildContext context,
    DevicesService devicesService,
    DeviceView device,
  ) async {
    final changed = await devicesService.toggleDeviceOnState(device.id);

    if (!changed && context.mounted) {
      Toast.showError(
        context,
        message: AppLocalizations.of(context)!.action_failed,
      );
    }
  }

  static ThemeColors _colorOf(DomainType? domain) => switch (domain) {
    DomainType.lights => ThemeColors.lights,
    DomainType.climate => ThemeColors.climate,
    DomainType.shading => ThemeColors.shading,
    DomainType.media => ThemeColors.media,
    DomainType.sensors => ThemeColors.sensors,
    DomainType.energy => ThemeColors.energy,
    // A plug or a switch is of no domain: the panel accent.
    _ => ThemeColors.primary,
  };
}
