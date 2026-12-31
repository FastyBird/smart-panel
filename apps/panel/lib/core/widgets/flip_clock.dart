import 'dart:math' as math;

import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:flutter/material.dart';

enum FlipDirection { up, down }

typedef DigitBuilder = Widget Function(int digit);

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
/// The owner supplies [time] alongside its date and accessibility label.
/// [digitWidth] is a card's width in logical px.
class FlipClock extends StatelessWidget {
  const FlipClock({
    super.key,
    required this.time,
    required this.digitWidth,
    required this.digitColor,
    this.flipDirection = FlipDirection.down,
    this.duration = const Duration(milliseconds: 500),
  });

  final DateTime time;
  final double digitWidth;
  final Color digitColor;
  final FlipDirection flipDirection;
  final Duration duration;

  double get _height => digitWidth * FlipClockMetrics.heightShare;

  Widget _card(int digit) {
    final width = digitWidth;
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
        '$digit',
        style: TextStyle(
          fontFamily: AppNumeralFont.family,
          fontWeight: AppNumeralFont.value,
          fontSize: height * FlipClockMetrics.digitShare,
          height: 1,
          color: digitColor,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
    );
  }

  Widget _colon() {
    final dot = math.max(
      AppSpacings.scale(FlipClockMetrics.dotMin),
      digitWidth * FlipClockMetrics.dotShare,
    );

    Widget circle() => Container(
      width: dot,
      height: dot,
      decoration: BoxDecoration(color: digitColor, shape: BoxShape.circle),
    );

    return Column(
      mainAxisSize: MainAxisSize.min,
      spacing: _height * FlipClockMetrics.dotGapShare,
      children: [circle(), circle()],
    );
  }

  // A panel keeps the cards it built, so a new size or colour builds new
  // panels, starting at the digit shown now.
  Widget _panel(int index, int digit) => FlipPanel(
    key: ValueKey((index, digitWidth, digitColor)),
    itemBuilder: _card,
    value: digit,
    duration: duration,
    direction: flipDirection,
    spacing: 0,
  );

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: math.max(
        AppSpacings.scale(FlipClockMetrics.gapMin),
        digitWidth * FlipClockMetrics.gapShare,
      ),
      children: [
        _panel(0, time.hour ~/ 10),
        _panel(1, time.hour % 10),
        _colon(),
        _panel(2, time.minute ~/ 10),
        _panel(3, time.minute % 10),
      ],
    );
  }
}

class FlipPanel extends StatefulWidget {
  final DigitBuilder itemBuilder;
  final int value;
  final Duration duration;
  final FlipDirection direction;
  final double spacing;

  const FlipPanel({
    super.key,
    required this.itemBuilder,
    required this.value,
    required this.duration,
    required this.direction,
    required this.spacing,
  });

  @override
  State<FlipPanel> createState() => _FlipPanelState();
}

class _FlipPanelState extends State<FlipPanel>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _animation;
  bool _isReversePhase = false;

  static const _perspective = 0.003;
  static const _zeroAngle = 0.0001;

  late Widget _upper, _lower;
  late Widget _previousUpper, _previousLower;

  @override
  void initState() {
    super.initState();
    _buildCard();
    _controller = AnimationController(duration: widget.duration, vsync: this)
      ..addStatusListener((status) {
        if (status == AnimationStatus.completed) {
          _isReversePhase = true;
          _controller.reverse();
        }
      });
    _animation = Tween(
      begin: _zeroAngle,
      end: math.pi / 2,
    ).animate(_controller);
  }

  @override
  void didUpdateWidget(FlipPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    _controller.duration = widget.duration;
    if (widget.value == oldWidget.value) return;

    _previousUpper = _upper;
    _previousLower = _lower;
    _buildCard();
    _isReversePhase = false;
    _controller.forward(from: 0);
  }

  void _buildCard() {
    final card = widget.itemBuilder(widget.value);
    _upper = _buildUpperClip(card);
    _lower = _buildLowerClip(card);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _animation,
    builder: (context, child) => _buildPanel(),
  );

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

  Widget _buildPanel() => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      if (_controller.isAnimating)
        _buildUpperFlipPanelPlus()
      else
        Transform(
          alignment: Alignment.bottomCenter,
          transform: Matrix4.identity()
            ..setEntry(3, 2, _perspective)
            ..rotateX(_zeroAngle),
          child: _upper,
        ),
      SizedBox(height: widget.spacing),
      if (_controller.isAnimating)
        _buildLowerFlipPanelPlus()
      else
        Transform(
          alignment: Alignment.topCenter,
          transform: Matrix4.identity()
            ..setEntry(3, 2, _perspective)
            ..rotateX(_zeroAngle),
          child: _lower,
        ),
    ],
  );

  Widget _buildUpperFlipPanelPlus() => widget.direction == FlipDirection.up
      ? Stack(
          children: [
            Transform(
              alignment: Alignment.bottomCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_zeroAngle),
              child: _previousUpper,
            ),
            Transform(
              alignment: Alignment.bottomCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? _animation.value : math.pi / 2),
              child: _upper,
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
              child: _upper,
            ),
            Transform(
              alignment: Alignment.bottomCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? math.pi / 2 : _animation.value),
              child: _previousUpper,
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
              child: _lower,
            ),
            Transform(
              alignment: Alignment.topCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? math.pi / 2 : -_animation.value),
              child: _previousLower,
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
              child: _previousLower,
            ),
            Transform(
              alignment: Alignment.topCenter,
              transform: Matrix4.identity()
                ..setEntry(3, 2, _perspective)
                ..rotateX(_isReversePhase ? -_animation.value : math.pi / 2),
              child: _lower,
            ),
          ],
        );
}
