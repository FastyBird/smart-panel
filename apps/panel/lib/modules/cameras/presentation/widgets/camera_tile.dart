import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_detection_pills.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_poller.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The sizes of the camera grid, in design px.
class CameraTileMetrics {
  CameraTileMetrics._();

  static const double pictureAspect = 16 / 9;
  static const double gap = 4;
  static const double namePadding = 6;
  static const double _nameLineHeight = 1.3;

  /// A column narrower than this drops one column.
  static double minWidthFor(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => 160,
    ScreenSizeClass.regular => 180,
    ScreenSizeClass.expanded => 200,
  };

  /// The height of the name under the picture, in logical px.
  static double nameHeight(BuildContext context) =>
      MediaQuery.textScalerOf(context).scale(AppFontSize.small) *
          _nameLineHeight +
      2 * AppSpacings.scale(namePadding);
}

/// Every camera with its picture, in as many columns as fit. Only the tiles
/// in view exist, so only they ask for pictures.
class CameraGrid extends StatelessWidget {
  const CameraGrid({
    super.key,
    required this.cameras,
    required this.onOpen,
    this.sizeClass,
  });

  final List<DeviceView> cameras;
  final ValueChanged<DeviceView> onOpen;

  /// The class to render at; defaults to the screen's.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final repository = locator<CamerasRepository>();
    final resolvedClass = sizeClass ?? locator<ScreenService>().sizeClass;
    final gap = AppSpacings.scale(CameraTileMetrics.gap);
    final least = AppSpacings.scale(
      CameraTileMetrics.minWidthFor(resolvedClass),
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = math.max(
          1,
          ((constraints.maxWidth + gap) / (least + gap)).floor(),
        );
        final width = (constraints.maxWidth - gap * (columns - 1)) / columns;

        return ListenableBuilder(
          listenable: repository,
          builder: (context, _) => GridView.builder(
            padding: EdgeInsets.zero,
            // A tile out of view must not go on asking for pictures.
            cacheExtent: 0,
            gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
              crossAxisCount: columns,
              mainAxisSpacing: gap,
              crossAxisSpacing: gap,
              mainAxisExtent:
                  width / CameraTileMetrics.pictureAspect +
                  CameraTileMetrics.nameHeight(context),
            ),
            itemCount: cameras.length,
            itemBuilder: (context, index) {
              final camera = cameras[index];
              // One that is not known yet is asked for a picture.
              final hasPictures =
                  repository.camera(camera.id)?.hasPictures ?? true;

              return CameraTile(
                key: ValueKey('camera-${camera.id}'),
                device: camera,
                onTap: () => onOpen(camera),
                picture: hasPictures
                    ? CameraSnapshotView(
                        deviceId: camera.id,
                        semanticLabel: camera.name,
                        online: camera.isOnline,
                        interval: const Duration(seconds: 5),
                      )
                    : CameraSnapshotFrame(
                        semanticLabel: camera.name,
                        status: SnapshotStatus.unsupported,
                      ),
              );
            },
          ),
        );
      },
    );
  }
}

/// One camera in the grid: its [picture] with what it detects now, and its
/// name.
class CameraTile extends StatelessWidget {
  const CameraTile({
    super.key,
    required this.device,
    required this.picture,
    required this.onTap,
  });

  final DeviceView device;
  final Widget picture;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    // The card's border is drawn around its child.
    final radius = AppBorderRadius.base - AppSpacings.scale(1);

    return MergeSemantics(
      child: Semantics(
        button: true,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: onTap,
          child: BaseCard(
            padding: EdgeInsets.zero,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(radius),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: Stack(
                      fit: StackFit.expand,
                      children: [
                        picture,
                        Positioned(
                          top: AppSpacings.pSm,
                          left: AppSpacings.pSm,
                          right: AppSpacings.pSm,
                          // Its own node, so that it is read after the name.
                          child: Semantics(
                            container: true,
                            child: device.isOnline
                                ? CameraDetectionPills(device: device)
                                : Align(
                                    alignment: AlignmentDirectional.topStart,
                                    child: CameraPill(
                                      icon: MdiIcons.wifiOff,
                                      label: AppLocalizations.of(
                                        context,
                                      )!.device_status_offline,
                                    ),
                                  ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  // The picture already says whose it is.
                  ExcludeSemantics(
                    child: SizedBox(
                      height: CameraTileMetrics.nameHeight(context),
                      child: Padding(
                        padding: EdgeInsets.symmetric(
                          horizontal: AppSpacings.scale(
                            CameraTileMetrics.namePadding,
                          ),
                        ),
                        child: Align(
                          alignment: AlignmentDirectional.centerStart,
                          child: Text(
                            device.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: AppFontSize.small,
                              fontWeight: FontWeight.w500,
                              color: Theme.of(context).neutrals.textPrimary,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
