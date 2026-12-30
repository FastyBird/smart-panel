import 'package:fastybird_smart_panel/features/overlay/services/overlay_manager.dart';
import 'package:flutter/widgets.dart';

/// One layer of the panel. Keep its state and command handlers mounted, but
/// mute tickers under a blocking overlay or while the app is in the background.
/// The navigator and the overlays are siblings so the top alert can still run.
class PanelLayer extends InheritedWidget {
  PanelLayer({
    super.key,
    required this.manager,
    this.overlayId,
    required Widget child,
  }) : super(
         child: TickerMode(
           enabled: manager.canRunVisuals(overlayId),
           child: child,
         ),
       );

  final OverlayManager manager;
  final String? overlayId;

  @override
  bool updateShouldNotify(PanelLayer oldWidget) =>
      manager != oldWidget.manager || overlayId != oldWidget.overlayId;
}

/// For ordinary timers and visual subscriptions which TickerMode cannot mute.
/// The effective ticker mode also includes the route and the active deck page.
/// Listen directly to the layer as well: backgrounding can stop frame delivery
/// before Flutter has rebuilt the tree with tickers disabled.
mixin PanelVisibility<T extends StatefulWidget> on State<T> {
  OverlayManager? _manager;
  String? _overlayId;
  bool _enabled = false;
  bool _visible = false;

  bool get panelVisible => _visible;

  /// Cameras also stop behind a sheet that leaves the route painted.
  bool get requireCurrentRoute => false;

  /// Called on first visibility and then once per change. Cancel periodic
  /// work when hidden. On return sample current state, never replay ticks.
  void onPanelVisibilityChanged(bool visible);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final layer = context.dependOnInheritedWidgetOfExactType<PanelLayer>();
    if (_manager != layer?.manager) {
      _manager?.removeListener(_layerChanged);
      _manager = layer?.manager;
      _manager?.addListener(_layerChanged);
    }
    _overlayId = layer?.overlayId;
    _enabled =
        TickerMode.valuesOf(context).enabled &&
        (!requireCurrentRoute || (ModalRoute.isCurrentOf(context) ?? true));
    _syncVisibility();
  }

  void _layerChanged() {
    final wasVisible = panelVisible;
    _syncVisibility();
    // If pause and resume arrived without an intervening frame, the
    // inherited ticker mode did not change. Still refresh the view once.
    if (!wasVisible && panelVisible) setState(() {});
  }

  void _syncVisibility() {
    final visible = _enabled && (_manager?.canRunVisuals(_overlayId) ?? true);
    if (visible == _visible) return;
    _visible = visible;
    onPanelVisibilityChanged(visible);
  }

  @override
  void dispose() {
    _manager?.removeListener(_layerChanged);
    super.dispose();
  }
}
