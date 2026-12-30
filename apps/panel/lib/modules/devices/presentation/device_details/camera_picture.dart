import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/camera_full_screen_page.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_detection_pills.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_lookup.dart';
import 'package:fastybird_smart_panel/modules/cameras/utils/camera_devices.dart';
import 'package:fastybird_smart_panel/modules/devices/models/device_detail_config.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:flutter/foundation.dart' show setEquals;
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The picture for the hero of a camera or a doorbell, and the buttons that
/// choose another one.
typedef CameraHeroPicture = ({Widget media, List<DeviceStateButton> buttons});

/// The detail of a device that may have a camera: a [DeviceStateDetail] that
/// remembers which of the camera's pictures is selected.
class CameraPictureDetail<T extends DeviceView> extends StatefulWidget {
  const CameraPictureDetail({
    super.key,
    required this.device,
    required this.builder,
    this.config,
    this.tellsTime = false,
  });

  final T device;

  /// What the kind shows; the picture is null for a device without one.
  final DeviceStateDetailContent Function(
    BuildContext context,
    T device,
    CameraHeroPicture? picture,
  )
  builder;
  final DeviceDetailConfig? config;
  final bool tellsTime;

  @override
  State<CameraPictureDetail<T>> createState() => _CameraPictureDetailState<T>();
}

class _CameraPictureDetailState<T extends DeviceView>
    extends State<CameraPictureDetail<T>>
    with PanelVisibility<CameraPictureDetail<T>> {
  final CamerasRepository _cameras = locator<CamerasRepository>();
  final CameraLookup _lookup = CameraLookup(active: false);

  @override
  bool get requireCurrentRoute => true;

  @override
  void onPanelVisibilityChanged(bool visible) => _lookup.active = visible;

  /// The channel whose picture is selected; null for the first one.
  String? _channelId;

  /// The device and its camera channels when its pictures were last looked
  /// up; null for a device without a camera.
  Set<String>? _lookedUp;

  @override
  void initState() {
    super.initState();
    _cameras.addListener(_onChanged);
  }

  @override
  void didUpdateWidget(covariant CameraPictureDetail<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.device.id != oldWidget.device.id) _channelId = null;
  }

  @override
  void dispose() {
    _lookup.cancel();
    _cameras.removeListener(_onChanged);
    super.dispose();
  }

  /// Looks the device's pictures up once, and again when it gains or loses a
  /// camera. [device] is the live one, which the widget's own is not.
  void _lookUp(T device) {
    final cameras = isCameraDevice(device)
        ? {device.id, ...cameraChannelsOf(device)}
        : null;
    if (setEquals(cameras, _lookedUp)) return;
    _lookedUp = cameras;
    if (cameras == null) {
      _lookup.cancel();
    } else {
      _lookup.start(() => _cameras.fetchOne(device.id));
    }
  }

  void _onChanged() {
    if (mounted && panelVisible) setState(() {});
  }

  @override
  Widget build(BuildContext context) => DeviceStateDetail<T>(
    device: widget.device,
    config: widget.config,
    color: AppTone.cameras,
    tellsTime: widget.tellsTime,
    builder: (context, device, _) =>
        widget.builder(context, device, _pictureOf(context, device)),
  );

  CameraHeroPicture? _pictureOf(BuildContext context, T device) {
    _lookUp(device);
    if (!isCameraDevice(device)) return null;

    // A camera that is not known yet is asked for its default picture.
    final camera = _cameras.camera(device.id);
    if (camera != null && !camera.hasPictures) return null;
    final pictures = camera?.pictures ?? const [CameraPicture()];
    final selected =
        pictures.where((p) => p.channelId == _channelId).firstOrNull ??
        pictures.first;

    return (
      media: _CameraMedia(device: device, picture: selected),
      buttons: [
        if (pictures.length > 1)
          for (final (index, picture) in pictures.indexed)
            DeviceStateButton(
              id: 'picture-$index',
              label: _labelOf(context, device, picture, index),
              selected: picture == selected,
              onTap: () => setState(() => _channelId = picture.channelId),
            ),
      ],
    );
  }

  /// The name of the device's channel the picture belongs to.
  String _labelOf(
    BuildContext context,
    T device,
    CameraPicture picture,
    int index,
  ) {
    final channel = device.channels
        .where((c) => c.id == picture.channelId && c.hasName)
        .firstOrNull;

    return channel?.name ??
        '${AppLocalizations.of(context)!.sensor_label_camera} ${index + 1}';
  }
}

/// The picture in the hero, with what the camera detects over it. A tap
/// opens it on the whole screen.
class _CameraMedia extends StatelessWidget {
  const _CameraMedia({required this.device, required this.picture});

  final DeviceView device;
  final CameraPicture picture;

  void _open(BuildContext context) => unawaited(
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) =>
            CameraFullScreenPage(deviceId: device.id, picture: picture),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return Stack(
      fit: StackFit.expand,
      children: [
        MergeSemantics(
          child: Semantics(
            button: true,
            onTapHint: localizations.camera_full_screen,
            child: GestureDetector(
              key: const ValueKey('camera-picture'),
              behavior: HitTestBehavior.opaque,
              onTap: () => _open(context),
              child: CameraSnapshotView(
                deviceId: device.id,
                semanticLabel: device.name,
                picture: picture,
                online: device.isOnline,
              ),
            ),
          ),
        ),
        Positioned(
          top: AppSpacings.pSm,
          left: AppSpacings.pSm,
          right: AppSpacings.pSm,
          child: IgnorePointer(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: AppSpacings.pSm,
              children: [
                Expanded(child: CameraDetectionPills(device: device)),
                ExcludeSemantics(child: CameraPill(icon: MdiIcons.fullscreen)),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
