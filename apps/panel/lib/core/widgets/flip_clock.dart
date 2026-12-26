import 'dart:async';
import 'dart:math' as math;

import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:flutter/material.dart';

enum FlipDirection { up, down }

typedef DigitBuilder = Widget Function(BuildContext context, int? digit);

/// The flip clock's proportions (design canvas "Ambient"), as shares of the
/// digit card's width or height.
class FlipClockMetrics {
  FlipClockMetrics._();

  /// A card is 1.25 times as tall as it is wide.
  static const double heightShare = 1.25;

  /// The digit: 80 % of the card's height.
  static const double digitShare = 0.8;

  /// The corners: 10 % of the width, at least 4.
  static const double radiusShare = 0.1;
  static const double radiusMin = 4;

  /// The colon's dots: 12 % of the width, at least 4, 22 % of the height
  /// apart.
  static const double dotShare = 0.12;
  static const double dotMin = 4;
  static const double dotGapShare = 0.22;

  /// Between the cards and the colon: 8 % of the width, at least 3.
  static const double gapShare = 0.08;
  static const double gapMin = 3;

  /// The upper half ends, and the lower half starts, at these shares of the
  /// card's height; the hinge line is between them.
  static const double hingeTop = 0.494;
  static const double hingeBottom = 0.506;
}

/// The screen saver's flip clock: hours and minutes on dark flip cards, the
/// digits in Barlow 500 in [digitColor], the colon as two dots.
///
/// [digitWidth] is a card's width in logical px; everything else follows
/// from it.
class FlipClock extends StatefulWidget {
  const FlipClock({
    super.key,
    required this.startTime,
    required this.digitWidth,
    required this.digitColor,
    this.flipDirection = FlipDirection.down,
    this.duration = const Duration(milliseconds: 500),
  });

  final DateTime startTime;
  final double digitWidth;
  final Color digitColor;
  final FlipDirection flipDirection;
  final Duration duration;

  @override
  State<FlipClock> createState() => _FlipClockState();
}

class _FlipClockState extends State<FlipClock> {
  late final StreamController<DateTime> _timeController;
  late final Timer _timer;

  /// The time the cards show now.
  late DateTime _time;

  @override
  void initState() {
    super.initState();
    _time = widget.startTime;
    _timeController = StreamController<DateTime>.broadcast();
    _timer = Timer.periodic(const Duration(milliseconds: 1000), (_) {
      _time = _time.add(const Duration(seconds: 1));
      if (!_timeController.isClosed) {
        _timeController.add(_time);
      }
    });
  }

  @override
  void dispose() {
    _timer.cancel();
    _timeController.close();
    super.dispose();
  }

  double get _height => widget.digitWidth * FlipClockMetrics.heightShare;

  Widget _card(BuildContext context, int? digit) {
    final width = widget.digitWidth;
    final height = _height;

    return Container(
      width: width,
      height: height,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(
          math.max(
            AppSpacings.scale(FlipClockMetrics.radiusMin),
            width * FlipClockMetrics.radiusShare,
          ),
        ),
        gradient: const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            AppFlipClockColors.upper,
            AppFlipClockColors.upper,
            AppFlipClockColors.hinge,
            AppFlipClockColors.hinge,
            AppFlipClockColors.lower,
            AppFlipClockColors.lower,
          ],
          stops: [
            0,
            FlipClockMetrics.hingeTop,
            FlipClockMetrics.hingeTop,
            FlipClockMetrics.hingeBottom,
            FlipClockMetrics.hingeBottom,
            1,
          ],
        ),
      ),
      child: Text(
        digit == null ? '' : '$digit',
        style: TextStyle(
          fontFamily: AppNumeralFont.family,
          fontWeight: AppNumeralFont.value,
          fontSize: height * FlipClockMetrics.digitShare,
          height: 1,
          color: widget.digitColor,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
    );
  }

  Widget _colon() {
    final dot = math.max(
      AppSpacings.scale(FlipClockMetrics.dotMin),
      widget.digitWidth * FlipClockMetrics.dotShare,
    );

    Widget circle() => Container(
      width: dot,
      height: dot,
      decoration: BoxDecoration(
        color: widget.digitColor,
        shape: BoxShape.circle,
      ),
    );

    return Column(
      mainAxisSize: MainAxisSize.min,
      spacing: _height * FlipClockMetrics.dotGapShare,
      children: [circle(), circle()],
    );
  }

  // A panel keeps the cards it built, so a new size or colour builds new
  // panels, starting at the digit shown now.
  Widget _panel(int index, int Function(DateTime time) digitOf) => FlipPanel(
    key: ValueKey((index, widget.digitWidth, widget.digitColor)),
    stream: _timeController.stream.map<int>(digitOf),
    itemBuilder: _card,
    initValue: digitOf(_time),
    duration: widget.duration,
    direction: widget.flipDirection,
    spacing: 0,
  );

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: math.max(
        AppSpacings.scale(FlipClockMetrics.gapMin),
        widget.digitWidth * FlipClockMetrics.gapShare,
      ),
      children: [
        _panel(0, (time) => time.hour ~/ 10),
        _panel(1, (time) => time.hour % 10),
        _colon(),
        _panel(2, (time) => time.minute ~/ 10),
        _panel(3, (time) => time.minute % 10),
      ],
    );
  }
}

class FlipPanel extends StatefulWidget {
  final Stream<int> stream;
  final DigitBuilder itemBuilder;
  final int initValue;
  final Duration duration;
  final FlipDirection direction;
  final double spacing;

  const FlipPanel({
    super.key,
    required this.stream,
    required this.itemBuilder,
    required this.initValue,
    required this.duration,
    required this.direction,
    required this.spacing,
  });

  @override
  State<FlipPanel> createState() => _FlipPanelState();
}

class _FlipPanelState extends State<FlipPanel>
    with SingleTickerProviderStateMixin {
  late AnimationController _controller;
  late Animation _animation;
  late bool _isReversePhase;
  late bool _running;

  final _perspective = 0.003;
  final _zeroAngle = 0.0001;

  int? _currentValue, _nextValue;

  Widget? _child1, _child2;
  Widget? _upperChild1, _upperChild2;
  Widget? _lowerChild1, _lowerChild2;

  late StreamSubscription<int> _subscription;

  @override
  void initState() {
    super.initState();

    _isReversePhase = false;
    _running = false;

    _controller = AnimationController(duration: widget.duration, vsync: this)
      ..addStatusListener((status) {
        if (status == AnimationStatus.completed) {
          _isReversePhase = true;
          _controller.reverse();
        }
        if (status == AnimationStatus.dismissed) {
          _currentValue = _nextValue;
          _running = false;
        }
      })
      ..addListener(() {
        setState(() {
          _running = true;
        });
      });

    _animation = Tween(
      begin: _zeroAngle,
      end: math.pi / 2,
    ).animate(_controller);

    _currentValue = widget.initValue;

    _subscription = widget.stream.distinct().listen((value) {
      if (_currentValue == null) {
        _currentValue = value;
      } else if (value != _currentValue) {
        _nextValue = value;
        _child1 = null;
        _isReversePhase = false;
        _controller.forward();
      }
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    _subscription.cancel();

    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    _buildChildWidgetsIfNeed(context);

    return _buildPanel();
  }

  Widget _buildUpperClip(Widget widget) {
    return ClipRect(
      child: Align(
        alignment: Alignment.topCenter,
        heightFactor: 0.5,
        child: widget,
      ),
    );
  }

  Widget _buildLowerClip(Widget widget) {
    return ClipRect(
      child: Align(
        alignment: Alignment.bottomCenter,
        heightFactor: 0.5,
        child: widget,
      ),
    );
  }

  void _buildChildWidgetsIfNeed(BuildContext context) {
    if (_running) {
      if (_child1 == null) {
        if (_child2 != null) {
          _child1 = _child2;
        } else {
          _child1 = widget.itemBuilder(context, _currentValue);
        }

        _child2 = null;

        _upperChild1 = _upperChild2 ?? _buildUpperClip(_child1!);
        _lowerChild1 = _lowerChild2 ?? _buildLowerClip(_child1!);
      }

      if (_child2 == null) {
        _child2 = widget.itemBuilder(context, _nextValue);

        _upperChild2 = _buildUpperClip(_child2!);
        _lowerChild2 = _buildLowerClip(_child2!);
      }
    } else {
      if (_child2 != null) {
        _child1 = _child2;
      } else {
        _child1 = widget.itemBuilder(context, _currentValue);
      }

      _upperChild1 = _upperChild2 ?? _buildUpperClip(_child1!);
      _lowerChild1 = _lowerChild2 ?? _buildLowerClip(_child1!);
    }
  }

  Widget _buildPanel() {
    return _running
        ? Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              _buildUpperFlipPanelPlus(),
              SizedBox(height: widget.spacing),
              _buildLowerFlipPanelPlus(),
            ],
          )
        : _currentValue == null
        ? Container()
        : Column(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Transform(
                alignment: Alignment.bottomCenter,
                transform: Matrix4.identity()
                  ..setEntry(3, 2, _perspective)
                  ..rotateX(_zeroAngle),
                child: _upperChild1,
              ),
              SizedBox(height: widget.spacing),
              Transform(
                alignment: Alignment.topCenter,
                transform: Matrix4.identity()
                  ..setEntry(3, 2, _perspective)
                  ..rotateX(_zeroAngle),
                child: _lowerChild1,
              ),
            ],
          );
  }

  Widget _buildUpperFlipPanelPlus() => widget.direction == FlipDirection.up
      ? Stack(
          children: [
            Transform(
              alignment: Alignment.bottomCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_zeroAngle),
              child: _upperChild1,
            ),
            Transform(
              alignment: Alignment.bottomCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? _animation.value : math.pi / 2),
              child: _upperChild2,
            ),
          ],
        )
      : Stack(
          children: [
            Transform(
              alignment: Alignment.bottomCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_zeroAngle),
              child: _upperChild2,
            ),
            Transform(
              alignment: Alignment.bottomCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? math.pi / 2 : _animation.value),
              child: _upperChild1,
            ),
          ],
        );

  Widget _buildLowerFlipPanelPlus() => widget.direction == FlipDirection.up
      ? Stack(
          children: [
            Transform(
              alignment: Alignment.topCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_zeroAngle),
              child: _lowerChild2,
            ),
            Transform(
              alignment: Alignment.topCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? math.pi / 2 : -_animation.value),
              child: _lowerChild1,
            ),
          ],
        )
      : Stack(
          children: [
            Transform(
              alignment: Alignment.topCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_zeroAngle),
              child: _lowerChild1,
            ),
            Transform(
              alignment: Alignment.topCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? -_animation.value : math.pi / 2),
              child: _lowerChild2,
            ),
          ],
        );
}
