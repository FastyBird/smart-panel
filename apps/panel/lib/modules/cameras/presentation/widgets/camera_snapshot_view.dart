import 'dart:async';
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_poller.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A camera's picture that refreshes itself while it can be seen
/// (docs/cameras-architecture.md, "Panel").
///
/// It asks for pictures only while its route is the current one, its tickers
/// run, the app is in front, the camera is online and no full-screen overlay
/// covers the page. Otherwise the last picture stays, and says how old it is.
///
/// It fills the space it is given and draws no frame of its own.
class CameraSnapshotView extends StatefulWidget {
  const CameraSnapshotView({
    super.key,
    required this.deviceId,
    required this.semanticLabel,
    this.picture,
    this.online = true,
    this.interval = const Duration(seconds: 2),
    this.highQuality = false,
    this.fit = BoxFit.cover,
    this.pausedByOverlays = true,
    this.showAge = true,
  });

  final String deviceId;

  /// What the picture shows, for screen readers: "Front door".
  final String semanticLabel;

  /// Null for the camera's default picture.
  final CameraPicture? picture;
  final bool online;

  /// Between the starts of two requests.
  final Duration interval;

  /// The best picture the camera has; panels share the plain one.
  final bool highQuality;
  final BoxFit fit;

  /// False inside an overlay, which would pause its own picture.
  final bool pausedByOverlays;

  /// Whether an old picture says how old it is. Screen readers hear it
  /// either way.
  final bool showAge;

  @override
  State<CameraSnapshotView> createState() => _CameraSnapshotViewState();
}

class _CameraSnapshotViewState extends State<CameraSnapshotView>
    with WidgetsBindingObserver {
  OverlayManager? _overlays;
  late SnapshotPoller _poller;

  bool _routeIsCurrent = true;
  bool _tickerRuns = true;
  bool _appIsInFront = true;

  /// The decoded picture is kept in Flutter's image cache, which holds on to
  /// 100 MB of them. Of one view there are two at most: the one on the screen
  /// and the one that takes its place once it is decoded.
  ImageProvider? _shown;
  ImageProvider? _latest;
  Uint8List? _latestBytes;
  int? _latestWidth;

  @override
  void initState() {
    super.initState();
    final state = WidgetsBinding.instance.lifecycleState;
    _appIsInFront = state == null || state == AppLifecycleState.resumed;
    WidgetsBinding.instance.addObserver(this);
    if (widget.pausedByOverlays) _listenToOverlays();
    _poller = _createPoller();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // An overlay is above the navigator: there is no route to ask.
    _routeIsCurrent = ModalRoute.isCurrentOf(context) ?? true;
    _tickerRuns = TickerMode.valuesOf(context).enabled;
    _sync();
  }

  @override
  void didUpdateWidget(covariant CameraSnapshotView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.pausedByOverlays != oldWidget.pausedByOverlays) {
      _overlays?.removeListener(_sync);
      _overlays = null;
      if (widget.pausedByOverlays) _listenToOverlays();
    }
    if (widget.deviceId != oldWidget.deviceId ||
        widget.picture?.profileId != oldWidget.picture?.profileId ||
        widget.highQuality != oldWidget.highQuality ||
        widget.interval != oldWidget.interval) {
      _poller.dispose();
      _dropImages();
      _poller = _createPoller();
    }
    _sync();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _appIsInFront = state == AppLifecycleState.resumed;
    _sync();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _overlays?.removeListener(_sync);
    _poller.dispose();
    _dropImages();
    super.dispose();
  }

  void _listenToOverlays() {
    if (!locator.isRegistered<OverlayManager>()) return;
    _overlays = locator<OverlayManager>()..addListener(_sync);
  }

  SnapshotPoller _createPoller() {
    final service = locator<CameraSnapshotService>();
    final CameraSnapshotView(:deviceId, :picture, :highQuality) = widget;

    return SnapshotPoller(
      fetch: (token) => service.fetch(
        deviceId,
        profileId: picture?.profileId,
        highQuality: highQuality,
        cancelToken: token,
      ),
      interval: widget.interval,
    )..addListener(_onChanged);
  }

  void _onChanged() {
    if (mounted) setState(() {});
  }

  /// Asks for pictures only while they can be seen.
  void _sync() => _poller.setActive(
    widget.online &&
        _routeIsCurrent &&
        _tickerRuns &&
        _appIsInFront &&
        !(_overlays?.hasActiveFullScreen ?? false),
  );

  // --------------------------------------------------------------------------
  // IMAGES
  // --------------------------------------------------------------------------

  /// The image of [bytes], decoded for [width] physical px. The same one
  /// until either changes.
  ImageProvider _imageOf(Uint8List bytes, int width) {
    final latest = _latest;
    if (latest != null &&
        identical(bytes, _latestBytes) &&
        width == _latestWidth) {
      return latest;
    }
    // It never made it to the screen.
    if (latest != _shown) _evict(latest);
    _latestBytes = bytes;
    _latestWidth = width;

    return _latest = ResizeImage(MemoryImage(bytes), width: width);
  }

  void _onImageShown(ImageProvider image) {
    if (image != _latest || image == _shown) return;
    final replaced = _shown;
    _shown = image;
    _evict(replaced);
  }

  void _onImageBroken(ImageProvider image) {
    if (image == _latest) _poller.reportUndecodable();
  }

  void _dropImages() {
    _evict(_latest);
    if (_shown != _latest) _evict(_shown);
    _shown = null;
    _latest = null;
    _latestBytes = null;
    _latestWidth = null;
  }

  static void _evict(ImageProvider? image) {
    if (image != null) unawaited(image.evict());
  }

  // --------------------------------------------------------------------------
  // BUILD
  // --------------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final bytes = _poller.bytes;
    if (bytes == null) _dropImages();

    return CameraSnapshotFrame(
      semanticLabel: widget.semanticLabel,
      // Nothing is on its way from a camera that is offline.
      status: bytes == null && !widget.online
          ? SnapshotStatus.failed
          : _poller.status,
      age: _poller.shownAge,
      showAge: widget.showAge,
      // Another camera's picture never stands in for this one's.
      image: bytes == null
          ? null
          : KeyedSubtree(
              key: ObjectKey(_poller),
              child: LayoutBuilder(
                builder: (context, constraints) =>
                    _buildImage(context, bytes, constraints.biggest),
              ),
            ),
    );
  }

  Widget _buildImage(BuildContext context, Uint8List bytes, Size space) {
    // Cameras send wide pictures: one that covers a tall space is drawn wider
    // than the space. In steps, so that a space that grows does not decode
    // the picture again for every frame.
    const aspect = 16 / 9;
    const step = 64;
    final wanted = widget.fit == BoxFit.cover
        ? math.max(space.width, space.height * aspect)
        : space.width;
    final width = wanted.isFinite
        ? wanted * MediaQuery.devicePixelRatioOf(context)
        : step * 16;
    final image = _imageOf(bytes, math.max(1, (width / step).ceil()) * step);

    return Image(
      image: image,
      fit: widget.fit,
      gaplessPlayback: true,
      excludeFromSemantics: true,
      frameBuilder: (context, child, frame, _) {
        if (frame != null) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (mounted) _onImageShown(image);
          });
        }

        return frame == null && _shown == null
            ? const SkeletonBlock(radius: 0)
            : child;
      },
      errorBuilder: (context, _, _) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) _onImageBroken(image);
        });

        return const _NoImage();
      },
    );
  }
}

/// How a snapshot looks in every state: [CameraSnapshotView] without the
/// downloads, as the component gallery shows it.
class CameraSnapshotFrame extends StatelessWidget {
  const CameraSnapshotFrame({
    super.key,
    required this.semanticLabel,
    required this.status,
    this.image,
    this.age,
    this.showAge = true,
  });

  /// In narrower spaces the words go and the icons stay (design px).
  static const double wordsMinWidth = 96;
  static const double _wordsMinHeight = 56;
  static const double _icon = 24;
  static const double _ageIcon = 11;

  final String semanticLabel;
  final SnapshotStatus status;

  /// The picture, for [SnapshotStatus.ready].
  final Widget? image;

  /// The picture's age once it is worth a word.
  final Duration? age;
  final bool showAge;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final age = this.age;
    final now = DateTime.now();
    final ageText = age == null
        ? null
        // "Just now" would pass an old picture for the current one.
        : age < const Duration(minutes: 1)
        ? localizations.camera_under_a_minute_ago
        : DatetimeUtils.formatTimeAgo(
            now.subtract(age),
            localizations,
            now: now,
          );
    final said = switch (status) {
      SnapshotStatus.loading => localizations.state_loading,
      SnapshotStatus.ready => ageText,
      _ => localizations.camera_no_image,
    };

    return Semantics(
      container: true,
      image: true,
      label: [semanticLabel, ?said].join(', '),
      child: ExcludeSemantics(
        child: Stack(
          fit: StackFit.expand,
          children: [
            switch (status) {
              SnapshotStatus.loading => const SkeletonBlock(radius: 0),
              SnapshotStatus.ready => image ?? const SkeletonBlock(radius: 0),
              _ => const _NoImage(),
            },
            if (status == SnapshotStatus.ready && showAge && ageText != null)
              PositionedDirectional(
                start: AppSpacings.pSm,
                end: AppSpacings.pSm,
                bottom: AppSpacings.pSm,
                child: Align(
                  alignment: AlignmentDirectional.bottomStart,
                  child: _AgePill(text: ageText),
                ),
              ),
          ],
        ),
      ),
    );
  }

  /// Whether words have room in [space].
  static bool _hasWords(Size space) =>
      space.width >= AppSpacings.scale(wordsMinWidth) &&
      space.height >= AppSpacings.scale(_wordsMinHeight);
}

/// Where the picture would be when there is none.
class _NoImage extends StatelessWidget {
  const _NoImage();

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;

    return ColoredBox(
      color: neutrals.fillLight,
      child: LayoutBuilder(
        builder: (context, constraints) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            spacing: AppSpacings.pSm,
            children: [
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Icon(
                    MdiIcons.videoOff,
                    size: AppSpacings.scale(CameraSnapshotFrame._icon),
                    color: neutrals.textSecondary,
                  ),
                ),
              ),
              if (CameraSnapshotFrame._hasWords(constraints.biggest))
                Padding(
                  padding: EdgeInsets.symmetric(horizontal: AppSpacings.pSm),
                  child: Text(
                    AppLocalizations.of(context)!.camera_no_image,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: AppFontSize.small,
                      fontWeight: FontWeight.w500,
                      color: neutrals.textSecondary,
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// How old the picture is, over its corner.
class _AgePill extends StatelessWidget {
  const _AgePill({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) => CameraPill(
      icon: MdiIcons.clockOutline,
      // The pill's own margins are part of the picture's width.
      label:
          constraints.maxWidth + 2 * AppSpacings.pSm >=
              AppSpacings.scale(CameraSnapshotFrame.wordsMinWidth)
          ? text
          : null,
    ),
  );
}

/// A small label over a picture: the scrim keeps it readable on any.
class CameraPill extends StatelessWidget {
  const CameraPill({super.key, required this.icon, this.label});

  final IconData icon;
  final String? label;

  @override
  Widget build(BuildContext context) {
    final label = this.label;

    return Container(
      padding: EdgeInsets.symmetric(
        horizontal: AppSpacings.pSmMd,
        vertical: AppSpacings.pXs,
      ),
      decoration: BoxDecoration(
        color: AppScrim.color,
        borderRadius: BorderRadius.circular(AppBorderRadius.pill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.pSm,
        children: [
          Icon(
            icon,
            size: AppSpacings.scale(CameraSnapshotFrame._ageIcon),
            color: AppColors.white,
          ),
          if (label != null)
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: AppFontSize.extraSmall,
                  fontWeight: FontWeight.w500,
                  color: AppColors.white,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
