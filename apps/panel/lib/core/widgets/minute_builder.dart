import 'dart:async';

import 'package:fastybird_smart_panel/features/overlay/presentation/panel_visibility.dart';
import 'package:flutter/widgets.dart';

/// How long until the next minute turns over: always positive, and computed
/// from the current minute's offset, never from rebuilt local time, which is
/// ambiguous in the hour repeated when the clocks go back. Timers truncate
/// delays to milliseconds, so round the remaining time up to avoid an
/// early callback inside the final millisecond.
Duration untilNextMinute(DateTime now) =>
    const Duration(minutes: 1) -
    Duration(seconds: now.second, milliseconds: now.millisecond);

/// Sample local wall time on entry, at each minute and on return. A wall
/// clock adjustment while visible is picked up by the next sample, which
/// also realigns the next timer without counting through skipped minutes.
class MinuteBuilder extends StatefulWidget {
  const MinuteBuilder({
    super.key,
    required this.builder,
    this.now = DateTime.now,
  });

  final Widget Function(BuildContext, DateTime) builder;
  final DateTime Function() now;

  @override
  State<MinuteBuilder> createState() => _MinuteBuilderState();
}

class _MinuteBuilderState extends State<MinuteBuilder>
    with PanelVisibility<MinuteBuilder> {
  Timer? _next;

  @override
  void onPanelVisibilityChanged(bool visible) {
    _next?.cancel();
    if (visible) _schedule();
  }

  void _schedule() {
    _next = Timer(untilNextMinute(widget.now()), () {
      setState(() {});
      _schedule();
    });
  }

  @override
  void dispose() {
    _next?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.builder(context, widget.now());
}
