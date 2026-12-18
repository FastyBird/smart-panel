import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/modules/dashboard/mappers/data_source.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_not_found.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/plugins/pages-device-detail/views/view.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

class DeviceDetailPage extends StatelessWidget {
  final DeviceDetailPageView page;

  const DeviceDetailPage({super.key, required this.page});

  @override
  Widget build(BuildContext context) {
    return Consumer<DevicesService>(builder: (
      context,
      devicesService,
      _,
    ) {
      final DeviceView? device = devicesService.getDevice(page.device);

      if (device == null) return const DeviceNotFound();

      final dataSourceTrailing = page.showTopBar && page.dataSources.isNotEmpty
          ? Row(
              mainAxisSize: MainAxisSize.min,
              spacing: AppSpacings.pSm,
              children: page.dataSources.map((ds) => buildDataSourceWidget(ds)).toList(),
            )
          : null;

      final config = DeviceDetailConfig(
        showHeader: page.showTopBar,
        showBackButton: false,
        titleOverride: page.showTopBar ? page.title : null,
        iconOverride: page.showTopBar ? page.icon : null,
        trailing: dataSourceTrailing,
      );

      return Scaffold(
        backgroundColor: Theme.of(context).neutrals.surfacePage,
        body: SafeArea(
          child: buildDeviceWidget(device, config: config),
        ),
      );
    });
  }
}
