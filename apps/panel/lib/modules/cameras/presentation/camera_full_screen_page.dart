import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// One camera's whole picture on the whole screen, in its best quality. It
/// closes by itself when the device is removed.
class CameraFullScreenPage extends StatelessWidget {
  const CameraFullScreenPage({super.key, required this.deviceId, this.picture});

  final String deviceId;

  /// Null for the camera's default picture.
  final CameraPicture? picture;

  @override
  Widget build(BuildContext context) {
    final devices = locator<DevicesService>();

    return Scaffold(
      backgroundColor: AppColors.black,
      body: ListenableBuilder(
        listenable: devices,
        builder: (context, _) {
          final device = devices.getDevice(deviceId);
          if (device == null) {
            final route = ModalRoute.of(context);
            WidgetsBinding.instance.addPostFrameCallback((_) {
              if (route != null && route.isActive) {
                route.navigator?.removeRoute(route);
              }
            });

            return const SizedBox.shrink();
          }

          return SafeArea(
            child: Stack(
              fit: StackFit.expand,
              children: [
                CameraSnapshotView(
                  deviceId: deviceId,
                  semanticLabel: device.name,
                  picture: picture,
                  online: device.isOnline,
                  highQuality: true,
                  fit: BoxFit.contain,
                ),
                PositionedDirectional(
                  top: AppSpacings.pMd,
                  start: AppSpacings.pMd,
                  child: HeaderIconButton(
                    key: const ValueKey('camera-full-screen-back'),
                    icon: MdiIcons.chevronLeft,
                    semanticLabel: AppLocalizations.of(
                      context,
                    )!.media_detail_go_back,
                    onTap: () => Navigator.of(context).pop(),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
