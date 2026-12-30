import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/overlay_layout.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:fastybird_smart_panel/features/overlay/types/overlay.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_snapshot_view.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_lookup.dart';
import 'package:fastybird_smart_panel/modules/cameras/utils/camera_devices.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/security_screen.dart'
    show securityUsesTwelveHourClock;
import 'package:flutter/foundation.dart' show setEquals;
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Someone rings the doorbell [deviceId]: what its camera sees now, on the
/// whole screen. It follows the device and what is known of its camera.
class DoorbellRingView extends StatefulWidget {
  const DoorbellRingView({
    super.key,
    required this.deviceId,
    required this.overlayId,
    required this.rangAt,
    required this.onOpen,
    required this.onDismiss,
    this.sizeClass,
  });

  final String deviceId;

  /// The overlay that shows this.
  final String overlayId;

  /// When the last ring arrived, by the backend's clock.
  final DateTime rangAt;
  final VoidCallback onOpen;
  final VoidCallback onDismiss;
  final ScreenSizeClass? sizeClass;

  @override
  State<DoorbellRingView> createState() => _DoorbellRingViewState();
}

class _DoorbellRingViewState extends State<DoorbellRingView>
    with PanelVisibility<DoorbellRingView> {
  final DevicesService _devices = locator<DevicesService>();
  final CamerasRepository _cameras = locator<CamerasRepository>();
  final CameraLookup _lookup = CameraLookup(active: false);

  /// The device and its camera channels when its pictures were last looked
  /// up; null for a device without a camera.
  Set<String>? _lookedUp;

  @override
  void initState() {
    super.initState();
    _devices.addListener(_onChanged);
    _cameras.addListener(_onChanged);
  }

  @override
  void onPanelVisibilityChanged(bool visible) {
    if (visible) _lookUp();
    _lookup.active = visible;
  }

  @override
  void didUpdateWidget(covariant DoorbellRingView oldWidget) {
    super.didUpdateWidget(oldWidget);
    _lookUp();
  }

  @override
  void dispose() {
    _lookup.cancel();
    _devices.removeListener(_onChanged);
    _cameras.removeListener(_onChanged);
    super.dispose();
  }

  void _onChanged() {
    if (!mounted || !panelVisible) return;
    _lookUp();
    setState(() {});
  }

  /// Looks the doorbell's pictures up once, and again when it gains or loses
  /// a camera.
  void _lookUp() {
    final device = _devices.getDevice(widget.deviceId);
    final cameras = device != null && isCameraDevice(device)
        ? {device.id, ...cameraChannelsOf(device)}
        : null;
    if (setEquals(cameras, _lookedUp)) return;
    _lookedUp = cameras;
    if (cameras == null) {
      _lookup.cancel();
    } else {
      _lookup.start(() => _cameras.fetchOne(widget.deviceId));
    }
  }

  @override
  Widget build(BuildContext context) {
    final device = _devices.getDevice(widget.deviceId);

    return DoorbellRingLayout(
      // Without the device, the overlay is about to close.
      name: device?.name ?? '',
      rangAt: widget.rangAt,
      twelveHour: securityUsesTwelveHourClock(),
      picture: device == null ? null : _pictureOf(device),
      onOpen: widget.onOpen,
      onDismiss: widget.onDismiss,
      sizeClass: widget.sizeClass,
    );
  }

  Widget? _pictureOf(DeviceView device) {
    if (!isCameraDevice(device)) return null;
    // A camera that is not known yet is asked for its default picture.
    final camera = _cameras.camera(device.id);
    if (camera != null && !camera.hasPictures) return null;

    return CameraSnapshotView(
      deviceId: device.id,
      semanticLabel: device.name,
      picture: camera?.pictures.firstOrNull ?? const CameraPicture(),
      online: device.isOnline,
      fit: BoxFit.contain,
      overlayId: widget.overlayId,
    );
  }
}

/// How a ring looks: the picture, or a bell without one, over the doorbell's
/// name, the time and the buttons; beside them on a screen wider than high.
class DoorbellRingLayout extends StatelessWidget {
  const DoorbellRingLayout({
    super.key,
    required this.name,
    required this.rangAt,
    required this.onOpen,
    required this.onDismiss,
    this.picture,
    this.twelveHour = false,
    this.sizeClass,
  });

  /// On a wide screen, the picture's share and that of the words.
  static const int _pictureFlex = 3;
  static const int _wordsFlex = 2;

  /// The most of a high screen's height the words take.
  static const double _wordsMaxShare = 0.6;

  final String name;
  final DateTime rangAt;
  final VoidCallback onOpen;
  final VoidCallback onDismiss;

  /// Null for a doorbell without pictures.
  final Widget? picture;
  final bool twelveHour;
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) => OverlaySizeClassBuilder(
    sizeClass: sizeClass,
    builder: (context, sizeClass) => Material(
      color: Theme.of(context).neutrals.surfacePage,
      child: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final wide = constraints.maxWidth > constraints.maxHeight;
            final words = _buildWords(context, sizeClass);

            // The same widgets either way: the picture goes on when the panel
            // is turned.
            return Flex(
              direction: wide ? Axis.horizontal : Axis.vertical,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(
                  flex: _pictureFlex,
                  child: _buildPicture(context, sizeClass),
                ),
                if (wide)
                  Expanded(
                    flex: _wordsFlex,
                    child: Center(child: words),
                  )
                else
                  // With large text the words scroll, so that a picture is left.
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: constraints.maxHeight * _wordsMaxShare,
                    ),
                    child: words,
                  ),
              ],
            );
          },
        ),
      ),
    ),
  );

  Widget _buildPicture(BuildContext context, ScreenSizeClass sizeClass) {
    final picture = this.picture;
    if (picture != null) {
      return ColoredBox(color: AppColors.black, child: picture);
    }

    return Center(
      child: OverlayIconCircle(
        key: const ValueKey('doorbell-ring-bell'),
        icon: MdiIcons.bellRing,
        colors: OverlaySchemeColors.of(
          Theme.of(context),
          OverlayColorScheme.primary,
        ),
        sizeClass: sizeClass,
      ),
    );
  }

  Widget _buildWords(BuildContext context, ScreenSizeClass sizeClass) {
    final neutrals = Theme.of(context).neutrals;
    final localizations = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).toString();
    final time = DateFormat(
      twelveHour ? 'h:mm a' : 'HH:mm',
      locale,
    ).format(rangAt.toLocal());
    final gap = AppSpacings.scale(OverlayMetrics.gapFor(sizeClass));

    return SingleChildScrollView(
      padding: EdgeInsets.symmetric(
        horizontal: AppSpacings.scale(OverlayMetrics.paddingFor(sizeClass)),
        vertical: gap,
      ),
      child: Semantics(
        container: true,
        explicitChildNodes: true,
        namesRoute: true,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              name,
              textAlign: TextAlign.center,
              maxLines: sizeClass == ScreenSizeClass.compact ? 1 : 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: neutrals.textPrimary,
                fontSize: AppSpacings.scale(OverlayMetrics.titleFor(sizeClass)),
                fontWeight: FontWeight.w500,
                height: 1.2,
              ),
            ),
            SizedBox(height: AppSpacings.pXs),
            Semantics(
              // Every ring is announced.
              liveRegion: true,
              child: Text(
                localizations.doorbell_ringing(time),
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: neutrals.textSecondary,
                  fontSize: AppSpacings.scale(
                    OverlayMetrics.textFor(sizeClass),
                  ),
                ),
              ),
            ),
            SizedBox(height: gap),
            OverlayActionRow(
              actions: [
                OverlayAction(
                  label: (l) => l.doorbell_dismiss,
                  onPressed: onDismiss,
                  style: OverlayActionStyle.outlined,
                ),
                OverlayAction(label: (l) => l.doorbell_details, onPressed: onOpen),
              ],
              sizeClass: sizeClass,
            ),
          ],
        ),
      ),
    );
  }
}
