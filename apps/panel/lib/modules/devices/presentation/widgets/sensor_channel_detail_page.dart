import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/utils/sensor_utils.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_data.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/sensor_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:flutter/material.dart';

/// One sensor channel of any device, as a page of its own.
///
/// Use this to open a sensor from another device's detail or a room's view
/// (the temperature tile of an air conditioner). It follows the channel and
/// its device while it is open.
class SensorChannelDetailPage extends StatefulWidget {
  /// The sensor as it was when the page opened.
  final SensorData sensor;
  final String deviceName;

  /// Whether the device was connected then; used only while the panel does
  /// not know the device.
  final bool isDeviceOnline;

  const SensorChannelDetailPage({
    super.key,
    required this.sensor,
    required this.deviceName,
    required this.isDeviceOnline,
  });

  @override
  State<SensorChannelDetailPage> createState() =>
      _SensorChannelDetailPageState();
}

class _SensorChannelDetailPageState extends State<SensorChannelDetailPage> {
  final DevicesService _devicesService = locator<DevicesService>();

  /// Whether the panel knew the channel since the page opened: when it goes
  /// after that, it is gone, and its old reading with it.
  bool _wasKnown = false;

  @override
  void initState() {
    super.initState();
    _devicesService.addListener(_onDevicesChanged);
  }

  @override
  void dispose() {
    _devicesService.removeListener(_onDevicesChanged);
    super.dispose();
  }

  void _onDevicesChanged() {
    if (mounted) setState(() {});
  }

  /// The sensor as it is now; null when its channel was removed.
  SensorData? _current(AppLocalizations localizations) {
    final opened = widget.sensor;
    final channel = _devicesService.getChannel(opened.channel.id);
    if (channel == null) return _wasKnown ? null : opened;
    _wasKnown = true;

    return SensorUtils.buildSensorData(
      channel,
      localizations: localizations,
      label: opened.label,
      icon: opened.icon,
      property: channel.properties
          .where((property) => property.id == opened.property?.id)
          .firstOrNull,
      valueFormatter: opened.valueFormatter,
      isAlert: SensorUtils.isChannelAlert(channel),
      alertLabel: SensorUtils.channelAlertLabel(localizations, channel),
    );
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final sensor = _current(localizations);
    final device = _devicesService.getDevice(widget.sensor.channel.device);
    final lastSeen = device?.lastStateChange;

    return SensorDetailView(
      title: SensorUtils.translateSensorLabel(
        localizations,
        widget.sensor.channel.category,
      ),
      source: widget.deviceName,
      icon: widget.sensor.icon,
      sensors: [?sensor],
      isOnline: device?.isOnline ?? widget.isDeviceOnline,
      lastSeenText: lastSeen == null
          ? null
          : DatetimeUtils.formatTimeAgo(lastSeen, localizations),
    );
  }
}
