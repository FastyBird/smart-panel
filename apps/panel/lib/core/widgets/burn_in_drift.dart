import 'dart:async';

import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:flutter/widgets.dart';

/// How far [BurnInDrift] moves content (docs/display-ui-design-spec.md §9,
/// design canvas "Ambient"): 3 × 2 on Compact, 7 × 5 above, in design px.
class BurnInDriftMetrics {
  BurnInDriftMetrics._();

  static Offset amplitudeFor(ScreenSizeClass sizeClass) =>
      sizeClass == ScreenSizeClass.compact
      ? const Offset(3, 2)
      : const Offset(7, 5);
}

/// Moves [child] by a few px every [interval], so an always-on panel (the
/// screen saver, signage) does not burn in the same pixels.
///
/// The child walks a loop of eight positions around its place, each within
/// [amplitude]; every step moves it.
class BurnInDrift extends StatefulWidget {
  const BurnInDrift({
    super.key,
    required this.amplitude,
    required this.child,
    this.interval = const Duration(minutes: 1),
  });

  /// The largest shift either way, in logical px.
  final Offset amplitude;
  final Duration interval;
  final Widget child;

  /// The loop, as shares of [amplitude].
  static const List<Offset> path = [
    Offset(1, 0.5),
    Offset(0.5, 1),
    Offset(-0.5, 1),
    Offset(-1, 0.5),
    Offset(-1, -0.5),
    Offset(-0.5, -1),
    Offset(0.5, -1),
    Offset(1, -0.5),
  ];

  /// The shift at [step] of the loop.
  static Offset offsetAt(int step, Offset amplitude) {
    final share = path[step % path.length];

    return Offset(share.dx * amplitude.dx, share.dy * amplitude.dy);
  }

  @override
  State<BurnInDrift> createState() => _BurnInDriftState();
}

class _BurnInDriftState extends State<BurnInDrift>
    with PanelVisibility<BurnInDrift> {
  Timer? _timer;
  int _step = 0;

  @override
  void onPanelVisibilityChanged(bool visible) {
    _timer?.cancel();
    if (!visible) return;
    _timer = Timer.periodic(widget.interval, (_) {
      if (mounted) setState(() => _step++);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Transform.translate(
    offset: BurnInDrift.offsetAt(_step, widget.amplitude),
    child: widget.child,
  );
}
