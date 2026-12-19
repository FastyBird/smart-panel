import 'dart:math' as math;

import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The thermostat screen's sizes (docs/display-ui-design-spec.md §6, design
/// canvas "6 · Thermostat"), in design px by size class.
class ThermostatMetrics {
  ThermostatMetrics._();

  static double _pick(
    ScreenSizeClass sizeClass,
    double compact,
    double regular,
    double expanded,
  ) => switch (sizeClass) {
    ScreenSizeClass.compact => compact,
    ScreenSizeClass.regular => regular,
    ScreenSizeClass.expanded => expanded,
  };

  /// Page padding and the gap between the dial and the controls: 6 / 8 / 12.
  static double padFor(ScreenSizeClass c) => _pick(c, 6, 8, 12);

  /// A control row (modes, presets, override, the picker's buttons):
  /// 36 / 44 / 52.
  static double rowFor(ScreenSizeClass c) => _pick(c, 36, 44, 52);

  /// Between control rows: 4 / 6 / 6.
  static double gapFor(ScreenSizeClass c) => _pick(c, 4, 6, 6);

  /// Card corners: 8, 12 on Expanded.
  static double radiusFor(ScreenSizeClass c) => _pick(c, 8, 8, 12);

  /// Space between the dial and its card: 4 / 8 / 8 a side.
  static double dialInsetFor(ScreenSizeClass c) => _pick(c, 4, 8, 8);

  /// The smallest dial a portrait layout keeps before its controls scroll.
  static const double minDial = 150;

  /// The status line and the notes: 10, 12 on Expanded.
  static double captionFor(ScreenSizeClass c) => _pick(c, 10, 10, 12);

  /// Labels in rows and buttons: 12, 14 on Expanded.
  static double labelFor(ScreenSizeClass c) => _pick(c, 12, 12, 14);

  static const double statusIcon = 12;
  static const double statusHeight = 16;

  static const double noteMinHeight = 36;
  static const double noteIcon = 14;

  /// A button: one touch target at every class.
  static const double button = 36;
  static const double buttonPadding = 12;

  /// The square's rail of buttons beside the dial.
  static const double rail = 36;
  static const double railIcon = 18;
  static const double railGap = 6;

  /// The value beside a control row's slider: "100 %".
  static const double sliderValue = 44;

  // ── Picker and details ─────────────────────────────────────────────

  static double panelPaddingFor(ScreenSizeClass c) => _pick(c, 6, 10, 16);

  /// The picker and details title: 12 / 14 / 16.
  static double panelTitleFor(ScreenSizeClass c) => _pick(c, 12, 14, 16);

  /// A duration in the picker: 36 / 40 / 48 (never under the touch floor).
  static double durationRowFor(ScreenSizeClass c) => _pick(c, 36, 40, 48);

  static const double radio = 14;

  /// A details row: 22 / 28 / 36; a row that opens something is at least
  /// [button] high.
  static double detailRowFor(ScreenSizeClass c) => _pick(c, 22, 28, 36);

  /// The label column of a details row: 84 / 116 / 150.
  static double detailLabelFor(ScreenSizeClass c) => _pick(c, 84, 116, 150);

  /// Details text: 10 / 12 / 12; section labels are 10.
  static double detailFontFor(ScreenSizeClass c) => _pick(c, 10, 12, 12);
}

double _s(double value) => AppSpacings.scale(value);

/// The one thermostat layout for plain, native and virtual thermostats
/// (spec §6, "Thermostat"): the dial in a card, and beside or under it the
/// control rows (a note, the modes, the presets, the running override and the
/// status line).
///
/// - **Landscape:** the dial takes at most half the width, the controls the
///   rest, centred.
/// - **Portrait:** the dial on top, the controls under it.
/// - **Square:** the dial and a [rail] of buttons; each opens its control in
///   a sheet. One [status] row stays under it, so an outcome and its
///   recovery action are never hidden.
///
/// A [panel] (the override picker or the Details layer) takes the controls'
/// place. On the square it takes the whole body.
///
/// Controls that do not fit scroll; the dial keeps its size.
class ThermostatLayout extends StatelessWidget {
  const ThermostatLayout({
    super.key,
    required this.sizeClass,
    required this.square,
    required this.dial,
    this.controls = const [],
    this.panel,
    this.rail = const [],
    this.status,
  });

  final ScreenSizeClass sizeClass;
  final bool square;

  /// Builds the dial at the given size (logical px).
  final Widget Function(double size) dial;

  /// The control rows, top to bottom.
  final List<Widget> controls;

  /// The override picker or the Details layer, in place of [controls].
  final Widget? panel;

  /// The square's buttons beside the dial ([ThermostatRailButton]).
  final List<Widget> rail;

  /// The square's one row under the dial: a command's outcome while it is
  /// out, else the note when there is one (it carries the recovery action),
  /// else the status line. One row keeps the dial at its size. On the other
  /// layouts both are part of [controls].
  final Widget? status;

  @override
  Widget build(BuildContext context) {
    final pad = _s(ThermostatMetrics.padFor(sizeClass));
    final panel = this.panel;

    return LayoutBuilder(
      builder: (context, constraints) {
        final width = constraints.maxWidth;
        final height = constraints.maxHeight;

        if (square) {
          if (panel != null) return panel;
          final railWidth = rail.isEmpty
              ? 0.0
              : _s(ThermostatMetrics.rail) + pad;

          final dialRow = LayoutBuilder(
            builder: (context, constraints) {
              final box = math.max(
                0.0,
                math.min(
                  constraints.maxHeight,
                  constraints.maxWidth - railWidth,
                ),
              );

              return Row(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.center,
                spacing: pad,
                children: [
                  SizedBox.square(
                    dimension: box,
                    child: _DialCard(sizeClass: sizeClass, dial: dial),
                  ),
                  if (rail.isNotEmpty)
                    SizedBox(
                      width: _s(ThermostatMetrics.rail),
                      height: box,
                      child: SingleChildScrollView(
                        child: Column(
                          spacing: _s(ThermostatMetrics.railGap),
                          children: rail,
                        ),
                      ),
                    ),
                ],
              );
            },
          );
          final status = this.status;
          if (status == null) return dialRow;

          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: _s(ThermostatMetrics.gapFor(sizeClass)),
            children: [
              Expanded(child: dialRow),
              // Two lines at most, so the dial keeps its size; the action
              // stays in reach.
              DefaultTextStyle.merge(
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                child: status,
              ),
            ],
          );
        }

        if (width > height) {
          final box = math.min(height, width * 0.5);

          return Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: pad,
            children: [
              SizedBox(
                width: box,
                child: _DialCard(sizeClass: sizeClass, dial: dial),
              ),
              Expanded(
                child:
                    panel ??
                    _ControlsColumn(
                      sizeClass: sizeClass,
                      alignment: Alignment.center,
                      children: controls,
                    ),
              ),
            ],
          );
        }

        // Portrait: the dial keeps what the controls leave, and at least
        // [ThermostatMetrics.minDial]; the controls scroll under it when they
        // do not fit.
        final row = _s(ThermostatMetrics.rowFor(sizeClass));
        final gap = _s(ThermostatMetrics.gapFor(sizeClass));
        var reserve = controls.isEmpty
            ? 0.0
            : controls.length * row + (controls.length - 1) * gap;
        if (panel != null) reserve = math.max(reserve, 4 * row);
        // The floor is the dial's, so the card adds its inset on each side.
        final inset = _s(ThermostatMetrics.dialInsetFor(sizeClass));
        final floor = math.min(
          math.min(_s(ThermostatMetrics.minDial) + 2 * inset, width),
          height * 0.6,
        );
        final box = math.max(floor, math.min(width, height - reserve - pad));

        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: pad,
          children: [
            SizedBox(
              height: box,
              child: _DialCard(sizeClass: sizeClass, dial: dial),
            ),
            Expanded(
              child:
                  panel ??
                  _ControlsColumn(
                    sizeClass: sizeClass,
                    alignment: Alignment.topCenter,
                    children: controls,
                  ),
            ),
          ],
        );
      },
    );
  }
}

/// The dial on a card, as large as the card allows.
class _DialCard extends StatelessWidget {
  const _DialCard({required this.sizeClass, required this.dial});

  final ScreenSizeClass sizeClass;
  final Widget Function(double size) dial;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final inset = _s(ThermostatMetrics.dialInsetFor(sizeClass));

    return DecoratedBox(
      decoration: BoxDecoration(
        color: neutrals.surfaceCard,
        border: Border.all(color: neutrals.borderLight, width: _s(1)),
        borderRadius: BorderRadius.circular(
          _s(ThermostatMetrics.radiusFor(sizeClass)),
        ),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final size =
              math.min(constraints.maxWidth, constraints.maxHeight) - 2 * inset;
          if (size <= 0) return const SizedBox.shrink();

          return Center(child: dial(size));
        },
      ),
    );
  }
}

/// The control rows: centred beside a landscape dial, from the top under a
/// portrait one. They scroll when they do not fit.
class _ControlsColumn extends StatelessWidget {
  const _ControlsColumn({
    required this.sizeClass,
    required this.alignment,
    required this.children,
  });

  final ScreenSizeClass sizeClass;
  final Alignment alignment;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) => SingleChildScrollView(
        child: ConstrainedBox(
          constraints: BoxConstraints(
            minHeight: constraints.maxHeight.isFinite
                ? constraints.maxHeight
                : 0,
          ),
          child: Align(
            alignment: alignment,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: _s(ThermostatMetrics.gapFor(sizeClass)),
              children: children,
            ),
          ),
        ),
      ),
    );
  }
}

/// A control row of a fixed height, such as the modes or the presets.
class ThermostatRow extends StatelessWidget {
  const ThermostatRow({
    super.key,
    required this.sizeClass,
    required this.child,
  });

  final ScreenSizeClass sizeClass;
  final Widget child;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: BoxConstraints(
      minHeight: _s(ThermostatMetrics.rowFor(sizeClass)),
    ),
    child: child,
  );
}

/// How a [ThermostatNote] looks.
enum ThermostatNoteTone { info, warning }

/// A note above the controls (spec §8): "Turned off here at 19:02. Stays off
/// until someone turns it on." with Turn on, "No data from the thermostat.
/// Controls are paused." or "Changed from another app".
class ThermostatNote extends StatelessWidget {
  const ThermostatNote({
    super.key,
    required this.text,
    required this.sizeClass,
    this.tone = ThermostatNoteTone.info,
    this.actionLabel,
    this.onAction,
  });

  final String text;
  final ScreenSizeClass sizeClass;
  final ThermostatNoteTone tone;

  /// A button at the end ("Turn on", "Check again"); null for none.
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final palette = theme.status(
      tone == ThermostatNoteTone.warning ? AppStatus.warning : AppStatus.info,
    );
    final actionLabel = this.actionLabel;

    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        constraints: BoxConstraints(
          minHeight: _s(ThermostatMetrics.noteMinHeight),
        ),
        padding: EdgeInsetsDirectional.fromSTEB(_s(8), _s(4), _s(4), _s(4)),
        decoration: BoxDecoration(
          color: palette.soft,
          border: Border.all(color: palette.border, width: _s(1)),
          borderRadius: BorderRadius.circular(AppBorderRadius.base),
        ),
        child: Row(
          spacing: _s(6),
          children: [
            Icon(
              tone == ThermostatNoteTone.warning
                  ? MdiIcons.alertOutline
                  : MdiIcons.informationOutline,
              size: _s(ThermostatMetrics.noteIcon),
              color: palette.text,
            ),
            Expanded(
              child: Text(
                text,
                style: TextStyle(
                  fontSize: _s(ThermostatMetrics.captionFor(sizeClass)),
                  height: 1.3,
                  color: theme.neutrals.textPrimary,
                ),
              ),
            ),
            if (actionLabel != null)
              ThermostatButton(
                label: actionLabel,
                onTap: onAction,
                primary: true,
                sizeClass: sizeClass,
              ),
          ],
        ),
      ),
    );
  }
}

/// A text button of the thermostat screen: neutral, accent-filled
/// ([primary]) or plain accent text ([flat], Cancel on the override row).
class ThermostatButton extends StatelessWidget {
  const ThermostatButton({
    super.key,
    required this.label,
    required this.onTap,
    required this.sizeClass,
    this.primary = false,
    this.flat = false,
    this.semanticLabel,
  });

  final String label;

  /// Null disables the button.
  final VoidCallback? onTap;
  final ScreenSizeClass sizeClass;
  final bool primary;
  final bool flat;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final accent = theme.accent;
    final enabled = onTap != null;
    final radius = BorderRadius.circular(AppBorderRadius.base);

    final Color background;
    final Color border;
    final Color foreground;
    if (!enabled) {
      background = flat ? Colors.transparent : neutrals.fillLight;
      border = flat ? Colors.transparent : neutrals.borderLight;
      foreground = neutrals.textDisabled;
    } else if (primary) {
      background = accent.fill;
      border = accent.fill;
      foreground = accent.onFill;
    } else if (flat) {
      background = Colors.transparent;
      border = Colors.transparent;
      foreground = accent.text;
    } else {
      background = neutrals.surfaceCard;
      border = neutrals.borderBase;
      foreground = neutrals.textPrimary;
    }

    return Semantics(
      button: true,
      enabled: enabled,
      label: semanticLabel ?? label,
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          borderRadius: radius,
          child: Ink(
            decoration: BoxDecoration(
              color: background,
              border: Border.all(color: border, width: _s(1)),
              borderRadius: radius,
            ),
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minHeight: _s(ThermostatMetrics.button),
                minWidth: _s(ThermostatMetrics.button),
              ),
              child: Padding(
                padding: EdgeInsets.symmetric(
                  horizontal: _s(ThermostatMetrics.buttonPadding),
                  vertical: _s(4),
                ),
                child: Center(
                  widthFactor: 1,
                  heightFactor: 1,
                  child: Text(
                    label,
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: _s(ThermostatMetrics.labelFor(sizeClass)),
                      fontWeight: FontWeight.w500,
                      color: foreground,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The line under the controls (spec §8): "Heating to 22.0°", "Inside the
/// range · nothing to do", or an outcome ("Sent · waiting for the
/// thermostat", "Refused", "Last update 12 min ago").
class ThermostatStatusLine extends StatelessWidget {
  const ThermostatStatusLine({
    super.key,
    required this.text,
    required this.sizeClass,
    this.outcome,
    this.onDetails,
  });

  final String text;
  final ScreenSizeClass sizeClass;

  /// The outcome's look; null for a plain status.
  final AppOutcome? outcome;

  /// Opens the Details layer from an outcome that has one.
  final VoidCallback? onDetails;

  @override
  Widget build(BuildContext context) {
    final outcome = this.outcome;
    if (outcome != null) {
      return Align(
        alignment: AlignmentDirectional.centerStart,
        child: OutcomeIndicator(
          outcome: outcome,
          label: text,
          onDetails: onDetails,
          sizeClass: sizeClass,
        ),
      );
    }

    final color = Theme.of(context).neutrals.textSecondary;

    return Semantics(
      container: true,
      liveRegion: true,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minHeight: _s(ThermostatMetrics.statusHeight),
        ),
        child: Row(
          spacing: _s(4),
          children: [
            Icon(
              MdiIcons.check,
              size: _s(ThermostatMetrics.statusIcon),
              color: color,
            ),
            Flexible(
              child: Text(
                text,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: _s(ThermostatMetrics.captionFor(sizeClass)),
                  fontWeight: FontWeight.w500,
                  color: color,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// How a [ThermostatRailButton] looks.
enum ThermostatRailTone {
  /// Card and outline.
  plain,

  /// The Climate tint: the mode or preset in force.
  selected,

  /// The accent fill: the action to take (Turn on).
  primary,
}

/// One button of the square's rail: the mode, the comfort preset, the
/// override, or Turn on.
class ThermostatRailButton extends StatelessWidget {
  const ThermostatRailButton({
    super.key,
    required this.icon,
    required this.semanticLabel,
    required this.onTap,
    this.tone = ThermostatRailTone.plain,
  });

  final IconData icon;
  final String semanticLabel;

  /// Null disables the button.
  final VoidCallback? onTap;
  final ThermostatRailTone tone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final climate = ControlTint.of(theme, ThemeColors.climate);
    final enabled = onTap != null;
    final radius = BorderRadius.circular(AppBorderRadius.base);

    final (background, border, foreground) = !enabled
        ? (neutrals.fillLight, neutrals.borderLight, neutrals.textDisabled)
        : switch (tone) {
            ThermostatRailTone.plain => (
              neutrals.surfaceCard,
              neutrals.borderLight,
              neutrals.textPrimary,
            ),
            ThermostatRailTone.selected => (
              climate.soft,
              climate.text,
              climate.text,
            ),
            ThermostatRailTone.primary => (
              theme.accent.fill,
              theme.accent.fill,
              theme.accent.onFill,
            ),
          };

    return Semantics(
      button: true,
      enabled: enabled,
      label: semanticLabel,
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          borderRadius: radius,
          child: Ink(
            width: _s(ThermostatMetrics.rail),
            height: _s(ThermostatMetrics.rail),
            decoration: BoxDecoration(
              color: background,
              border: Border.all(color: border, width: _s(1)),
              borderRadius: radius,
            ),
            child: Icon(
              icon,
              size: _s(ThermostatMetrics.railIcon),
              color: foreground,
            ),
          ),
        ),
      ),
    );
  }
}
