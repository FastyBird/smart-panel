import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/utils/camera_devices.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter/widgets.dart';

/// What a camera detects now, over its picture; nothing while it detects
/// nothing.
class CameraDetectionPills extends StatelessWidget {
  const CameraDetectionPills({super.key, required this.device});

  final DeviceView device;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return Wrap(
      spacing: AppSpacings.pSm,
      runSpacing: AppSpacings.pSm,
      children: [
        for (final detection in activeDetectionsOf(device))
          CameraPill(
            icon: detection.icon,
            label: detection.label(localizations),
          ),
      ],
    );
  }
}
