import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/base_card.dart';
import 'package:fastybird_smart_panel/core/widgets/offline_note.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The hero card's sizes per size class, in design px
/// (docs/display-ui-design-spec.md §4 and the design canvas).
@immutable
class HeroCardMetrics {
  const HeroCardMetrics._({
    required this.sizeClass,
    required this.padding,
    required this.gap,
    required this.badgeHeight,
    required this.sliderHeight,
    required this.buttonsHeight,
    required this.numeralMax,
  });

  static const compact = HeroCardMetrics._(
    sizeClass: ScreenSizeClass.compact,
    padding: 8,
    gap: 4,
    badgeHeight: 36,
    sliderHeight: 48,
    buttonsHeight: 36,
    numeralMax: 88,
  );

  static const regular = HeroCardMetrics._(
    sizeClass: ScreenSizeClass.regular,
    padding: 12,
    gap: 8,
    badgeHeight: 36,
    sliderHeight: 48,
    buttonsHeight: 44,
    numeralMax: 160,
  );

  static const expanded = HeroCardMetrics._(
    sizeClass: ScreenSizeClass.expanded,
    padding: 16,
    gap: 12,
    badgeHeight: 44,
    sliderHeight: 48,
    buttonsHeight: 52,
    numeralMax: 160,
  );

  /// The numeral never drops below this; under it the value moves beside the
  /// badge.
  static const double numeralMin = 48;

  /// The value beside the badge when there is no room for the numeral.
  static const double inlineValueSize = 34;

  /// Room the feedback line under the numeral takes.
  static const double feedbackHeight = 20;

  /// A tappable feedback line is one touch target high.
  static const double feedbackTapHeight = 36;

  /// The illustration before the value is at most this high.
  static const double illustrationMax = 150;

  /// The illustration takes at most this share of the card's width.
  static const double illustrationMaxShare = 0.35;

  /// Between the illustration and the value: 10 on Compact, else 20.
  static double illustrationGapFor(ScreenSizeClass sizeClass) =>
      sizeClass == ScreenSizeClass.compact ? 10 : 20;

  final ScreenSizeClass sizeClass;
  final double padding;
  final double gap;
  final double badgeHeight;

  /// The slider's slot: 48 at every class, the spec §4 touch floor for a
  /// hero slider (the canvas draws 36 / 40 / 48).
  final double sliderHeight;
  final double buttonsHeight;
  final double numeralMax;

  /// A word in place of the numeral ("Open") is at most this high.
  double get wordMax => switch (sizeClass) {
    ScreenSizeClass.compact => 32,
    ScreenSizeClass.regular => 60,
    ScreenSizeClass.expanded => 88,
  };

  /// Badge label and button text: 12, or 14 on Expanded.
  double get labelFontSize => sizeClass == ScreenSizeClass.expanded
      ? AppFontSize.base
      : AppFontSize.small;

  /// Feedback line: 10, or 12 on Expanded.
  double get feedbackFontSize => sizeClass == ScreenSizeClass.expanded
      ? AppFontSize.small
      : AppFontSize.extraSmall;

  static HeroCardMetrics of(ScreenSizeClass sizeClass) => switch (sizeClass) {
    ScreenSizeClass.compact => compact,
    ScreenSizeClass.regular => regular,
    ScreenSizeClass.expanded => expanded,
  };

  /// The numeral size for [available] design px of height left over once
  /// the badge, slider and buttons are placed: 48 up to [numeralMax].
  double numeralFor(double available, {bool hasFeedback = true}) =>
      (available - (hasFeedback ? feedbackHeight : 0))
          .clamp(numeralMin, numeralMax)
          .toDouble();
}

/// The hero card of domain views and device details
/// (docs/display-ui-design-spec.md §4, §5).
///
/// [HeroCard.new] wraps caller-built content in the hero surface.
/// [HeroCard.slots] lays out the designed hero: role badge, Barlow 300
/// numeral sized from the height left over, unit, feedback line, slider and
/// buttons, and the offline note.
///
/// **Portrait**: height = `min(screenHeight * fraction, maxHeight)`.
/// **Landscape**: no height constraint; the parent (typically `Expanded`)
/// controls the card's size.
class HeroCard extends StatelessWidget {
  /// Caller-built content; null for [HeroCard.slots].
  final Widget? child;

  /// Fraction of screen height used in portrait. Defaults to `0.48`.
  final double fraction;

  /// Absolute height cap in portrait (logical pixels after scaling).
  /// Defaults to `AppSpacings.scale(500)`.
  final double? maxHeight;

  /// The class to render at; defaults to the screen's.
  final ScreenSizeClass? sizeClass;

  /// The orientation to render for; defaults to the screen's.
  final Orientation? orientation;

  /// Takes the size its parent gives it in portrait too, instead of
  /// [fraction] of the screen: for layouts that give the hero the height
  /// left over (the domain views).
  final bool fill;

  // Slots ([HeroCard.slots] only).
  final String? value;
  final String? unit;

  /// What the value measures, in small text over it ("Temperature"). The
  /// numeral takes the height it leaves (design canvas "9 · Device details"),
  /// and it is left out when the numeral would not keep its smallest size.
  final String? caption;

  /// Whether [value] is a word ("Open") and not a number: it is set in the
  /// text font, up to [HeroCardMetrics.wordMax].
  final bool isWord;

  /// A colour dot after the value, such as the light's colour.
  final Color? swatch;

  /// A picture before the value, such as a cover's window (design canvas
  /// "9 · Device details"). It takes the value's height, up to
  /// [HeroCardMetrics.illustrationMax], and is left out when the value has
  /// to shrink.
  final Widget? illustration;

  /// Centres the illustration and the value as one group, the value's lines
  /// starting beside it, such as a status ring and its word. Otherwise the
  /// illustration sits at the card's start.
  final bool groupIllustration;
  final Widget? badge;
  final Widget? feedback;
  final Widget? slider;
  final Widget? buttons;

  /// The height of [buttons] in design px; the size class's by default.
  final double? buttonsHeight;

  /// Control rows between the value and the slider, such as the comfort
  /// presets and the running override in the Climate view.
  final List<Widget> rows;

  /// The rows' height in design px, without the gaps between them.
  final double rowsHeight;

  /// Pending or off: the numeral turns `text.secondary`.
  final bool dimmed;

  /// Shows the offline note, dims the numeral and pauses the slider and
  /// buttons.
  final bool offline;

  /// When the device was last heard from, for the offline note.
  final String? lastSeenText;

  const HeroCard({
    super.key,
    required Widget this.child,
    this.fraction = 0.48,
    this.maxHeight,
    this.sizeClass,
    this.orientation,
    this.fill = false,
  }) : value = null,
       unit = null,
       caption = null,
       isWord = false,
       swatch = null,
       illustration = null,
       groupIllustration = false,
       badge = null,
       feedback = null,
       slider = null,
       buttons = null,
       buttonsHeight = null,
       rows = const [],
       rowsHeight = 0,
       dimmed = false,
       offline = false,
       lastSeenText = null;

  const HeroCard.slots({
    super.key,
    required String this.value,
    this.unit,
    this.caption,
    this.isWord = false,
    this.swatch,
    this.illustration,
    this.groupIllustration = false,
    this.badge,
    this.feedback,
    this.slider,
    this.buttons,
    this.buttonsHeight,
    this.rows = const [],
    this.rowsHeight = 0,
    this.dimmed = false,
    this.offline = false,
    this.lastSeenText,
    this.fraction = 0.48,
    this.maxHeight,
    this.sizeClass,
    this.orientation,
    this.fill = false,
  }) : child = null;

  @override
  Widget build(BuildContext context) {
    final screenService = locator<ScreenService>();

    return ListenableBuilder(
      listenable: screenService,
      builder: (context, _) {
        final resolvedClass = sizeClass ?? screenService.sizeClass;
        final metrics = HeroCardMetrics.of(resolvedClass);
        final isLandscape =
            (orientation ?? screenService.orientation) == Orientation.landscape;
        // A square screen counts as landscape but keeps the badge: the role
        // list sits behind it there (design canvas, the square boards).
        final isSquare = orientation == null && screenService.isSquare;

        final card = BaseCard(
          width: double.infinity,
          padding: EdgeInsets.all(AppSpacings.scale(metrics.padding)),
          child:
              child ??
              _HeroSlots(
                metrics: metrics,
                showBadge:
                    !(resolvedClass == ScreenSizeClass.compact &&
                        isLandscape &&
                        !isSquare),
                value: value!,
                unit: unit,
                caption: caption,
                isWord: isWord,
                swatch: swatch,
                illustration: illustration,
                groupIllustration: groupIllustration,
                badge: badge,
                feedback: feedback,
                slider: slider,
                buttons: buttons,
                buttonsHeight: buttonsHeight ?? metrics.buttonsHeight,
                rows: rows,
                rowsHeight: rowsHeight,
                dimmed: dimmed,
                offline: offline,
                lastSeenText: lastSeenText,
              ),
        );

        if (isLandscape || fill) {
          return card;
        }

        final cap = maxHeight ?? AppSpacings.scale(500);
        final height = (screenService.logicalHeight * fraction).clamp(0.0, cap);

        return SizedBox(height: height, child: card);
      },
    );
  }
}

class _HeroSlots extends StatefulWidget {
  const _HeroSlots({
    required this.metrics,
    required this.showBadge,
    required this.value,
    required this.unit,
    required this.caption,
    required this.isWord,
    required this.swatch,
    required this.illustration,
    required this.groupIllustration,
    required this.badge,
    required this.feedback,
    required this.slider,
    required this.buttons,
    required this.buttonsHeight,
    required this.rows,
    required this.rowsHeight,
    required this.dimmed,
    required this.offline,
    required this.lastSeenText,
  });

  final HeroCardMetrics metrics;
  final bool showBadge;
  final String value;
  final String? unit;
  final String? caption;
  final bool isWord;
  final Color? swatch;
  final Widget? illustration;
  final bool groupIllustration;
  final Widget? badge;
  final Widget? feedback;
  final Widget? slider;
  final Widget? buttons;
  final double buttonsHeight;
  final List<Widget> rows;
  final double rowsHeight;
  final bool dimmed;
  final bool offline;
  final String? lastSeenText;

  @override
  State<_HeroSlots> createState() => _HeroSlotsState();
}

class _HeroSlotsState extends State<_HeroSlots> {
  static const double _captionLineHeight = 1.2;

  /// Between the caption, the value and the feedback line, in design px.
  static const double _valueGap = 2;

  /// The rows' height as last laid out, gaps between them included, in
  /// design px. A row only sets its minimum height: wrapped text or a larger
  /// text size makes it taller than the caller's `rowsHeight`.
  double? _rowsLaidOut;

  void _rowsMeasured(double height) {
    final measured = AppSpacings.unscale(height);
    // In logical px, as the rows' box compares them before it cuts: every
    // growth that cuts the rows gives them room on the next frame.
    if (_rowsLaidOut != null &&
        (height - AppSpacings.scale(_rowsLaidOut!)).abs() < 0.5) {
      return;
    }
    // Layout is under way: the next frame places the rows at this height.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && measured != _rowsLaidOut) {
        setState(() => _rowsLaidOut = measured);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final _HeroSlots(
      :metrics,
      :showBadge,
      :value,
      :unit,
      :caption,
      :isWord,
      :swatch,
      :illustration,
      :groupIllustration,
      :badge,
      :feedback,
      :slider,
      :buttons,
      :buttonsHeight,
      :rows,
      :rowsHeight,
      :dimmed,
      :offline,
      :lastSeenText,
    ) = widget;
    final neutrals = Theme.of(context).neutrals;
    final gap = AppSpacings.scale(metrics.gap);
    final wantsBadge = badge != null && showBadge;
    // A tappable feedback line (the light property chooser, an outcome's
    // details) is a control, and a warning outcome (Not confirmed, Failed)
    // or a line marked to keep must stay seen (spec §7): none is a caption
    // to drop for room. All keep their place in every layout below.
    final keepFeedback = switch (feedback) {
      HeroFeedback(:final onTap, :final keep) => onTap != null || keep,
      OutcomeIndicator(:final onDetails, :final outcome) =>
        onDetails != null || OutcomeStyle.of(Theme.of(context), outcome).isPill,
      _ => false,
    };
    // Its room in design px: a touch target, or the outcome's own height
    // when enlarged text makes its pill taller.
    final keptFeedbackHeight = switch (feedback) {
      final OutcomeIndicator outcome when keepFeedback => math.max(
        HeroCardMetrics.feedbackTapHeight,
        AppSpacings.unscale(outcome.heightIn(context)),
      ),
      _ => HeroCardMetrics.feedbackTapHeight,
    };
    final valueColor = (dimmed || offline)
        ? neutrals.textSecondary
        : neutrals.textPrimary;

    // The rows' room: what the caller gives them, or what they took when
    // laid out, if more.
    final rowsRoom = math.max(
      rowsHeight + math.max(rows.length - 1, 0) * metrics.gap,
      _rowsLaidOut ?? 0,
    );

    return LayoutBuilder(
      builder: (context, constraints) {
        // Height left for the numeral once everything else is placed, in
        // design px.
        double fixedWith({required bool badge}) =>
            (offline ? OfflineNote.height + metrics.gap : 0) +
            (badge ? metrics.badgeHeight + metrics.gap : 0) +
            (rows.isEmpty ? 0 : rowsRoom + metrics.gap) +
            (slider != null ? metrics.sliderHeight + metrics.gap : 0) +
            (buttons != null ? buttonsHeight + metrics.gap : 0) +
            (keepFeedback ? keptFeedbackHeight + metrics.gap : 0);
        final height = constraints.hasBoundedHeight
            ? AppSpacings.unscale(constraints.maxHeight)
            : double.infinity;

        // When even the controls do not fit, the badge goes first.
        var hasBadge = wantsBadge;
        var available = height - fixedWith(badge: hasBadge);
        if (hasBadge && available < 0) {
          hasBadge = false;
          available = height - fixedWith(badge: false);
        }

        // The caption goes before the value falls under the smallest
        // numeral. A hero that scrolls anyway keeps it.
        const inlineUnder = 50.0;
        final numeralRoom = hasBadge ? inlineUnder : HeroCardMetrics.numeralMin;
        final captionRoom =
            AppSpacings.unscale(
              MediaQuery.textScalerOf(context).scale(metrics.feedbackFontSize) *
                  _captionLineHeight,
            ) +
            _valueGap;
        final scrolls = available < HeroCardMetrics.inlineValueSize;
        final hasCaption =
            caption != null &&
            (scrolls || available - captionRoom >= numeralRoom);
        if (hasCaption && !scrolls) available -= captionRoom;

        final inline = hasBadge && available < inlineUnder;
        // Under the smallest numeral the value takes the inline size, as it
        // does beside the badge (spec §4, "Physical floors": the square's
        // known miss), and a plain feedback line goes (a kept one is counted
        // with the controls). Not even that fits: keep every control
        // reachable and let the card scroll.
        final small =
            !inline &&
            available < HeroCardMetrics.numeralMin &&
            available >= HeroCardMetrics.inlineValueSize;
        final cramped = !inline && available < HeroCardMetrics.inlineValueSize;
        final numeral = cramped
            ? HeroCardMetrics.numeralMin
            : small
            ? HeroCardMetrics.inlineValueSize
            : available.isFinite
            ? metrics.numeralFor(
                available,
                hasFeedback: feedback != null && !keepFeedback,
              )
            : metrics.numeralMax;
        // Cramped (inside its own scroll view) or given no height limit at
        // all (inside a caller's scroll view): the hero takes its content's
        // height, with no flex children.
        final shrink = cramped || !constraints.hasBoundedHeight;

        Widget paused(Widget control) => offline
            ? IgnorePointer(child: Opacity(opacity: 0.4, child: control))
            : control;

        // The value alone stays centred in the card.
        final grouped =
            groupIllustration &&
            illustration != null &&
            !inline &&
            !shrink &&
            !small;

        final bigValue = Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: grouped
              ? CrossAxisAlignment.start
              : CrossAxisAlignment.center,
          mainAxisSize: shrink ? MainAxisSize.min : MainAxisSize.max,
          spacing: AppSpacings.scale(_valueGap),
          children: [
            if (hasCaption)
              Text(
                caption,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: metrics.feedbackFontSize,
                  fontWeight: FontWeight.w500,
                  height: _captionLineHeight,
                  color: neutrals.textSecondary,
                ),
              ),
            Flexible(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: _HeroValue(
                  value: value,
                  unit: unit,
                  swatch: swatch,
                  isWord: isWord,
                  size: isWord ? math.min(numeral, metrics.wordMax) : numeral,
                  weight: AppNumeralFont.display,
                  color: valueColor,
                ),
              ),
            ),
            if (feedback != null && (keepFeedback || (!cramped && !small)))
              feedback,
          ],
        );

        final column = Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: shrink ? MainAxisSize.min : MainAxisSize.max,
          spacing: gap,
          children: [
            if (offline)
              OfflineNote(
                lastSeenText: lastSeenText,
                sizeClass: metrics.sizeClass,
              ),
            if (hasBadge)
              SizedBox(
                height: AppSpacings.scale(metrics.badgeHeight),
                child: Row(
                  // The badge keeps its own width; only the value pushes it
                  // to ellipsize (a Spacer would take half of what is left).
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  spacing: AppSpacings.pMd,
                  children: [
                    Flexible(child: badge!),
                    if (inline)
                      _HeroValue(
                        value: value,
                        unit: unit,
                        swatch: swatch,
                        isWord: isWord,
                        size: isWord
                            ? math.min(
                                HeroCardMetrics.inlineValueSize,
                                metrics.wordMax,
                              )
                            : HeroCardMetrics.inlineValueSize,
                        weight: AppNumeralFont.value,
                        color: valueColor,
                      ),
                  ],
                ),
              ),
            if (inline) ...[
              const Spacer(),
              if (keepFeedback) feedback!,
            ] else if (shrink)
              bigValue
            else if (illustration != null && !small)
              Expanded(
                child: LayoutBuilder(
                  builder: (context, box) => Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: AppSpacings.scale(
                      HeroCardMetrics.illustrationGapFor(metrics.sizeClass),
                    ),
                    children: [
                      Center(
                        child: ConstrainedBox(
                          constraints: BoxConstraints(
                            maxHeight: AppSpacings.scale(
                              HeroCardMetrics.illustrationMax,
                            ),
                            maxWidth:
                                box.maxWidth *
                                HeroCardMetrics.illustrationMaxShare,
                          ),
                          child: illustration,
                        ),
                      ),
                      if (grouped)
                        Flexible(child: bigValue)
                      else
                        Expanded(child: bigValue),
                    ],
                  ),
                ),
              )
            else
              Expanded(child: bigValue),
            if (rows.isNotEmpty)
              // Taller than their room, they are cut for one frame; the next
              // one counts their height, and scrolls when it cannot fit.
              ClipRect(
                child: _RowsBox(
                  room: AppSpacings.scale(rowsRoom),
                  onLaidOut: _rowsMeasured,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    mainAxisSize: MainAxisSize.min,
                    spacing: gap,
                    children: [for (final row in rows) paused(row)],
                  ),
                ),
              ),
            if (slider != null)
              SizedBox(
                height: AppSpacings.scale(metrics.sliderHeight),
                child: paused(slider),
              ),
            if (buttons != null)
              SizedBox(
                height: AppSpacings.scale(buttonsHeight),
                child: paused(buttons),
              ),
          ],
        );

        return cramped ? SingleChildScrollView(child: column) : column;
      },
    );
  }
}

/// Lays the hero's rows out at their own height and reports it, but takes
/// no more than [room]: a hero sized for less would overflow.
class _RowsBox extends SingleChildRenderObjectWidget {
  const _RowsBox({
    required this.room,
    required this.onLaidOut,
    required Widget super.child,
  });

  /// In logical px.
  final double room;
  final ValueChanged<double> onLaidOut;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      _RenderRowsBox(room, onLaidOut);

  @override
  void updateRenderObject(BuildContext context, _RenderRowsBox renderObject) {
    renderObject
      ..room = room
      ..onLaidOut = onLaidOut;
  }
}

class _RenderRowsBox extends RenderProxyBox {
  _RenderRowsBox(this._room, this.onLaidOut);

  double _room;
  set room(double value) {
    if (value == _room) return;
    _room = value;
    markNeedsLayout();
  }

  ValueChanged<double> onLaidOut;

  @override
  void performLayout() {
    final child = this.child!
      ..layout(
        constraints.copyWith(minHeight: 0, maxHeight: double.infinity),
        parentUsesSize: true,
      );
    onLaidOut(child.size.height);
    // A rounding hair over the room is not worth a cut.
    size = constraints.constrain(
      Size(
        child.size.width,
        child.size.height > _room + 0.5 ? _room : child.size.height,
      ),
    );
  }
}

class _HeroValue extends StatelessWidget {
  const _HeroValue({
    required this.value,
    required this.unit,
    required this.swatch,
    required this.size,
    required this.weight,
    required this.color,
    this.isWord = false,
  });

  final String value;
  final String? unit;
  final bool isWord;
  final Color? swatch;

  /// In design px.
  final double size;
  final FontWeight weight;
  final Color color;

  @override
  Widget build(BuildContext context) {
    // Hero numerals are sized from the height left over, not from the type
    // scale (docs/display-ui-design-spec.md §3); the unit is 0.4 of it.
    final fontSize = AppSpacings.scale(size);
    final unitFontSize = fontSize * 0.4;

    final text = Text.rich(
      TextSpan(
        text: value,
        style: TextStyle(
          fontFamily: isWord ? null : AppNumeralFont.family,
          fontSize: fontSize,
          fontWeight: isWord ? FontWeight.w500 : weight,
          height: isWord ? 1.2 : 0.9,
          color: color,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
        children: [
          if (unit != null)
            TextSpan(
              text: unit,
              style: TextStyle(
                fontSize: unitFontSize,
                fontWeight: AppNumeralFont.value,
                color: Theme.of(context).neutrals.textSecondary,
              ),
            ),
          if (swatch != null)
            WidgetSpan(
              alignment: PlaceholderAlignment.middle,
              child: Padding(
                padding: EdgeInsetsDirectional.only(start: fontSize * 0.14),
                child: Container(
                  width: fontSize * 0.32,
                  height: fontSize * 0.32,
                  decoration: BoxDecoration(
                    color: swatch,
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: Theme.of(context).neutrals.borderBase,
                      width: AppSpacings.scale(2),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
      maxLines: 1,
      softWrap: false,
    );

    // The numeral's tight line leaves no room for the tail of a unit such as
    // "µg/m³": the feedback under it would touch it.
    return unit?.contains(_tails) ?? false
        ? Padding(
            padding: EdgeInsets.only(bottom: unitFontSize * 0.12),
            child: text,
          )
        : text;
  }

  static final RegExp _tails = RegExp('[gjpqyµμ]');
}

/// The hero's role badge: the domain icon and the role on the domain tint,
/// with a chevron when it opens the role chooser.
class HeroBadge extends StatelessWidget {
  const HeroBadge({
    super.key,
    required this.icon,
    required this.label,
    required this.color,
    this.onTap,
    this.sizeClass,
  });

  final IconData icon;
  final String label;

  /// The domain colour.
  final ThemeColors color;

  final VoidCallback? onTap;

  /// The class to render at; defaults to the screen's.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final family = ThemeColorFamily.get(theme.brightness, color);
    final metrics = HeroCardMetrics.of(
      sizeClass ?? locator<ScreenService>().sizeClass,
    );
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppBorderRadius.base),
      side: BorderSide(color: family.soft, width: AppSpacings.scale(1)),
    );

    return Semantics(
      button: onTap != null,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minHeight: AppSpacings.scale(metrics.badgeHeight),
        ),
        child: Material(
          color: family.soft,
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            customBorder: shape,
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: AppSpacings.pMd),
              // An inline value can leave the badge narrower than its icon
              // and chevron (a near-square canvas): the label ellipsizes
              // first, then the chevron goes; the whole badge stays the
              // tap target.
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final iconSize = AppSpacings.scale(16);
                  final chevronSize = AppSpacings.scale(12);
                  final chevron =
                      onTap != null &&
                      constraints.maxWidth >=
                          iconSize + 2 * AppSpacings.pSmMd + chevronSize;
                  return Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: AppSpacings.pSmMd,
                    children: [
                      Icon(icon, size: iconSize, color: family.base),
                      Flexible(
                        child: Text(
                          label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: theme.neutrals.textPrimary,
                            fontSize: metrics.labelFontSize,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                      if (chevron)
                        Icon(
                          MdiIcons.chevronDown,
                          size: chevronSize,
                          color: theme.neutrals.textPrimary,
                        ),
                    ],
                  );
                },
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The hero's feedback line under the numeral: what the value is, or the
/// "Setting" outcome while a change settles.
class HeroFeedback extends StatelessWidget {
  const HeroFeedback({
    super.key,
    required this.text,
    this.icon,
    this.onTap,
    this.semanticLabel,
    this.warning = false,
    this.keep = false,
    this.sizeClass,
  });

  final String text;
  final IconData? icon;

  /// A member needs attention (one light offline): the line takes the
  /// warning colour and, without its own [icon], the alert icon.
  final bool warning;

  /// Makes the line a button with a chevron, such as the light property
  /// chooser; it is then one touch target high.
  final VoidCallback? onTap;

  /// The line must stay seen, such as Setting while the controls wait on a
  /// choice on its way: the card keeps it in every layout, as a tappable
  /// line.
  final bool keep;

  /// What a screen reader hears when [onTap] is set; defaults to [text].
  /// A label that names only the action keeps [text] as its value, so the
  /// visible status (one light offline) is still announced.
  final String? semanticLabel;

  /// The class to render at; defaults to the screen's.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = warning
        ? theme.status(AppStatus.warning).text
        : theme.neutrals.textSecondary;
    final icon = this.icon ?? (warning ? MdiIcons.alertOutline : null);
    final metrics = HeroCardMetrics.of(
      sizeClass ?? locator<ScreenService>().sizeClass,
    );

    final line = SizedBox(
      height: AppSpacings.scale(16),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.pSm,
        children: [
          if (icon != null)
            Icon(icon, size: AppSpacings.scale(12), color: color),
          Flexible(
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: color,
                fontSize: metrics.feedbackFontSize,
              ),
            ),
          ),
          if (onTap != null)
            Icon(
              MdiIcons.chevronDown,
              size: AppSpacings.scale(12),
              color: color,
            ),
        ],
      ),
    );

    if (onTap == null) return line;

    final label = semanticLabel ?? text;
    return Semantics(
      button: true,
      label: label,
      value: label.contains(text) ? null : text,
      onTap: onTap,
      excludeSemantics: true,
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(AppBorderRadius.base),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              minHeight: AppSpacings.scale(HeroCardMetrics.feedbackTapHeight),
            ),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: AppSpacings.pMd),
              child: Center(widthFactor: 1, child: line),
            ),
          ),
        ),
      ),
    );
  }
}
