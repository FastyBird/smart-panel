import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/skeleton.dart';
import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/models/camera.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_decoder.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_poller.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/snapshot_queue.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderImage;
import 'package:flutter/scheduler.dart' show SchedulerPhase;
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// A camera's picture that refreshes itself while it can be seen
/// (docs/cameras-architecture.md, "Panel").
///
/// It asks for pictures only while its route is the current one, its tickers
/// run, the app is in front, the camera is online and no blocking overlay
/// covers it. Otherwise the last picture stays, and says how old it is.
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
    this.overlayId,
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

  /// The overlay that shows the picture; null on a page. Only an overlay over
  /// this one covers the picture.
  final String? overlayId;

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

  late SnapshotQueues _queues;

  bool _visible = false;
  final _imageKey = GlobalKey();
  final _retired = <ui.Image>[];
  ui.Image? _shown;
  ({Uint8List bytes, Size box, BoxFit fit})? _target;
  CancelToken? _decode;

  @override
  void initState() {
    super.initState();
    final state = WidgetsBinding.instance.lifecycleState;
    _appIsInFront = state == null || state == AppLifecycleState.resumed;
    WidgetsBinding.instance.addObserver(this);
    _listenToOverlays();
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
    if (widget.deviceId != oldWidget.deviceId ||
        widget.picture?.profileId != oldWidget.picture?.profileId ||
        widget.highQuality != oldWidget.highQuality ||
        widget.overlayId != oldWidget.overlayId ||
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
  void didHaveMemoryPressure() {
    // Flutter clears its ordinary image cache. A covered view can also
    // release its last frame and compressed bytes, leaving the alert intact.
    if (_visible) return;
    _dropImages();
    _poller.releaseHiddenPicture();
    final binding = WidgetsBinding.instance;
    if (!binding.framesEnabled &&
        binding.schedulerPhase == SchedulerPhase.idle) {
      // No replacement frame will run until resume. RawImage's render
      // object owns a separate clone, possibly of the previous still.
      final render = _imageKey.currentContext?.findRenderObject();
      if (render is RenderImage) render.image = null;
      _disposeRetired();
    }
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
    _queues = SnapshotQueues.of(service);
    final CameraSnapshotView(:deviceId, :picture, :highQuality) = widget;

    return SnapshotPoller(
      fetch: (token) => service.fetch(
        deviceId,
        profileId: picture?.profileId,
        highQuality: highQuality,
        cancelToken: token,
      ),
      interval: widget.interval,
      downloads: _queues.downloads,
      alert: widget.overlayId != null,
    )..addListener(_onChanged);
  }

  void _onChanged() {
    if (!identical(_poller.bytes, _target?.bytes)) _cancelDecode();
    if (mounted) setState(() {});
  }

  void _sync() {
    _visible =
        _routeIsCurrent &&
        _tickerRuns &&
        _appIsInFront &&
        (_overlays?.canRunVisuals(widget.overlayId) ?? true);
    if (!_visible) _cancelDecode();
    _poller.setActive(widget.online, visible: _visible);
  }

  void _cancelDecode() {
    if (_decode == null) return;
    _queues.decodes.cancelRetry(_load);
    _decode!.cancel();
    _decode = null;
    _target = null;
  }

  void _dropImages() {
    _cancelDecode();
    _target = null;
    _replaceImage(null);
  }

  void _replaceImage(ui.Image? image) {
    final old = _shown;
    _shown = image;
    // RawImage can still need its handle until the current frame ends.
    if (old == null) return;
    if (_retired.isEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _disposeRetired());
    }
    _retired.add(old);
  }

  void _disposeRetired() {
    for (final image in _retired) {
      image.dispose();
    }
    _retired.clear();
  }

  Future<void> _load() async {
    final (:bytes, :box, :fit) = _target!;
    final token = _decode ??= CancelToken();
    final admitted = _queues.decodes.run<ui.Image?>(
      token,
      () => SnapshotDecoder.decode(bytes, box, fit, token),
      alert: widget.overlayId != null,
      retry: _load,
    );
    // Keep the current target and any picture already shown. A full queue
    // has not even inspected these bytes.
    if (admitted == null) return;

    ui.Image? image;
    try {
      image = await admitted;
    } catch (_) {
      // The poller applies the usual failure backoff to a broken image.
    }
    if (!mounted || token.isCancelled || !identical(bytes, _poller.bytes)) {
      image?.dispose();
      return;
    }
    _decode = null;
    if (image == null) {
      _poller.reportUndecodable();
    } else {
      setState(() => _replaceImage(image));
    }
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
          : LayoutBuilder(
              builder: (context, constraints) =>
                  _buildImage(context, bytes, constraints.biggest),
            ),
    );
  }

  Widget _buildImage(BuildContext context, Uint8List bytes, Size space) {
    if (_visible && !space.isEmpty) {
      // Small layout changes during a transition should share a decode.
      final dpr = MediaQuery.devicePixelRatioOf(context);
      double pixels(double logical) =>
          logical.isFinite ? (logical * dpr / 16).ceil() * 16.0 : 1024;
      final box = Size(pixels(space.width), pixels(space.height));
      final target = (bytes: bytes, box: box, fit: widget.fit);
      if (target != _target) {
        _cancelDecode();
        _target = target;
        unawaited(_load());
      }
    }

    return _shown == null
        ? const SkeletonBlock(radius: 0)
        : RawImage(key: _imageKey, image: _shown, fit: widget.fit);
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
