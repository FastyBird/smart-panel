import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:flutter/material.dart';

/// What the camera that raised a security alert sees now, for the alert's
/// card. It follows the device's name and whether it is online.
class AlertCameraPicture extends StatelessWidget {
  /// The key keeps the picture when the card is drawn again for the same
  /// camera.
  AlertCameraPicture({required this.deviceId, required this.overlayId})
    : super(key: ValueKey(deviceId));

  /// As often as the tiles of the camera grid: a card may stay for hours.
  static const Duration _interval = Duration(seconds: 5);

  final String deviceId;

  /// The overlay of the card.
  final String overlayId;

  @override
  Widget build(BuildContext context) {
    final devices = locator<DevicesService>();

    return ListenableBuilder(
      listenable: devices,
      builder: (context, _) {
        final device = devices.getDevice(deviceId);

        return CameraSnapshotView(
          deviceId: deviceId,
          semanticLabel: device?.name ?? '',
          online: device?.isOnline ?? false,
          interval: _interval,
          overlayId: overlayId,
        );
      },
    );
  }
}
