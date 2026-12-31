import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/features/discovery/presentation/widgets/app_logo.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The startup screens' sizes (design canvas "12 · Startup"), by size class:
/// Compact, Regular, Expanded.
class StartupMetrics {
  StartupMetrics._();

  static double _by(
    ScreenSizeClass c,
    double compact,
    double regular,
    double expanded,
  ) => switch (c) {
    ScreenSizeClass.compact => compact,
    ScreenSizeClass.regular => regular,
    ScreenSizeClass.expanded => expanded,
  };

  static double padding(ScreenSizeClass c, {required bool square}) =>
      square ? 10 : _by(c, 12, 20, 32);

  /// The space between the parts of a pane.
  static double gap(ScreenSizeClass c) => _by(c, 4, 8, 14);

  /// The space between the two panes, side by side or stacked.
  static double paneGap(ScreenSizeClass c, {required bool row}) =>
      row ? _by(c, 20, 20, 40) : _by(c, 6, 12, 12);

  static double button(ScreenSizeClass c) => _by(c, 36, 44, 52);

  static double logo(ScreenSizeClass c, {required bool square}) =>
      square ? 18 : _by(c, 22, 30, 44);

  static double visual(ScreenSizeClass c, {required bool square}) =>
      square ? 56 : _by(c, 72, 112, 160);

  static double visualIcon(ScreenSizeClass c, {required bool square}) =>
      square ? 14 : _by(c, 18, 26, 36);

  static double title(ScreenSizeClass c) => _by(c, 14, 18, 20);
  static double text(ScreenSizeClass c) => _by(c, 12, 12, 14);
  static double buttonText(ScreenSizeClass c) => _by(c, 12, 12, 14);
  static double banner(ScreenSizeClass c) => _by(c, 10, 10, 12);
  static const double detail = 10;

  /// Two panes side by side need at least this body width; the narrowest
  /// landscape panel (XS) is 400 wide.
  static const double minRowWidth = 360;

  /// Under this body height (the keyboard is up) a list or field screen is
  /// one scrolling column; the smallest panel is 240 high.
  static const double minPaneHeight = 220;

  /// With more than two buttons, a labelled one needs about this much room;
  /// with less, the buttons with an icon show only the icon.
  static const double labelledButtonMinWidth = 150;

  /// A button in the centred column is at most this wide.
  static const double buttonMaxWidth = 220;
  static const double textMaxWidth = 320;
}

/// The colour of a startup screen's icon.
enum StartupTone { neutral, accent, warning, danger }

/// The ring around a startup screen's icon.
enum StartupSpinner {
  none,

  /// The app colour: only while the panel starts (spec §2).
  brand,
  accent,
}

/// The circle over the title: an icon, and a spinner or two rings.
class StartupVisual {
  const StartupVisual({
    required this.icon,
    this.tone = StartupTone.neutral,
    this.spinner = StartupSpinner.none,
    this.rings = false,
  });

  final IconData icon;
  final StartupTone tone;
  final StartupSpinner spinner;
  final bool rings;
}

/// A button. The [primary] one takes the accent; a [busy] one is greyed out
/// and does nothing. On Compact, with more than two buttons, those with an
/// [icon] keep only the icon.
class StartupAction {
  const StartupAction({
    required this.label,
    this.onPressed,
    this.icon,
    this.primary = false,
    this.busy = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final bool primary;
  final bool busy;
}

/// A line over the list (or under the text without one): a warning while
/// the stored gateway does not answer, or a failure.
class StartupBanner {
  const StartupBanner({required this.text, this.danger = false});

  final String text;
  final bool danger;
}

/// The one template of the startup screens (design canvas "12 · Startup"):
/// the logo, an optional [visual], the [title] and [text], an optional raw
/// [detail], and either [actions] under them or a [list] (or a field) with
/// the actions under it. A wide landscape panel puts the list beside the
/// title; other panels stack it.
class StartupLayout extends StatelessWidget {
  const StartupLayout({
    super.key,
    required this.title,
    this.text,
    this.visual,
    this.detail,
    this.banner,
    this.list,
    this.form = false,
    this.actions = const [],
  });

  final String title;
  final String? text;
  final StartupVisual? visual;
  final String? detail;
  final StartupBanner? banner;

  /// The gateways, the rooms or the address field; a list fills the space
  /// left.
  final Widget? list;

  /// The [list] is a form (the address field): it keeps its own height and
  /// its pane scrolls, so a banner and the keyboard never squeeze it.
  final bool form;

  final List<StartupAction> actions;

  @override
  Widget build(BuildContext context) {
    final screen = locator<ScreenService>();
    final sizeClass = screen.sizeClass;
    final square = screen.isSquare;
    final tight = sizeClass == ScreenSizeClass.compact;

    return ColoredBox(
      color: Theme.of(context).neutrals.surfacePage,
      child: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final hasList = list != null;
            // Shorter than the smallest panel only when the keyboard is up
            // (the address field): too little room for either pane layout,
            // so everything goes in one scrolling column instead.
            final keyboard =
                constraints.maxHeight <
                AppSpacings.scale(StartupMetrics.minPaneHeight);
            // Two panes need a landscape body wide enough for both; a narrow
            // portrait panel squeezed by the keyboard is not one.
            final row =
                constraints.maxWidth > constraints.maxHeight &&
                constraints.maxWidth >=
                    AppSpacings.scale(StartupMetrics.minRowWidth) &&
                !square &&
                hasList &&
                !keyboard;
            final pad = AppSpacings.scale(
              StartupMetrics.padding(sizeClass, square: square),
            );
            final gap = AppSpacings.scale(StartupMetrics.gap(sizeClass));
            final paneGap = AppSpacings.scale(
              StartupMetrics.paneGap(sizeClass, row: row),
            );

            final head = _Head(
              title: title,
              // Stacked over a list on Compact, the title alone keeps room.
              text: hasList && !row && tight ? null : text,
              visual: square && detail != null ? null : visual,
              detail: detail,
              banner: hasList ? null : banner,
              wordmark: (!tight && !hasList) || row,
              centred: !hasList,
              sizeClass: sizeClass,
              square: square,
              gap: gap,
              actions: hasList ? const [] : actions,
            );

            if (!hasList) {
              return SingleChildScrollView(
                padding: EdgeInsets.all(pad),
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    minHeight: (constraints.maxHeight - 2 * pad).clamp(
                      0,
                      double.infinity,
                    ),
                  ),
                  child: Center(child: head),
                ),
              );
            }

            if (keyboard || (form && !row)) {
              return SingleChildScrollView(
                padding: EdgeInsets.all(pad),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    head,
                    SizedBox(height: paneGap),
                    if (banner != null) ...[
                      _Banner(banner: banner!, sizeClass: sizeClass),
                      SizedBox(height: gap),
                    ],
                    list!,
                    if (actions.isNotEmpty) ...[
                      SizedBox(height: gap),
                      _ActionRow(actions: actions, sizeClass: sizeClass),
                    ],
                  ],
                ),
              );
            }

            final Widget pane = form
                ? SingleChildScrollView(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (banner != null) ...[
                          _Banner(banner: banner!, sizeClass: sizeClass),
                          SizedBox(height: gap),
                        ],
                        list!,
                        if (actions.isNotEmpty) ...[
                          SizedBox(height: gap),
                          _ActionRow(actions: actions, sizeClass: sizeClass),
                        ],
                      ],
                    ),
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (banner != null) ...[
                        // Over a list the banner keeps to two lines, so
                        // the list keeps its room.
                        _Banner(
                          banner: banner!,
                          sizeClass: sizeClass,
                          maxLines: 2,
                        ),
                        SizedBox(height: gap),
                      ],
                      Expanded(child: list!),
                      if (actions.isNotEmpty) ...[
                        SizedBox(height: gap),
                        _ActionRow(actions: actions, sizeClass: sizeClass),
                      ],
                    ],
                  );

            return Padding(
              padding: EdgeInsets.all(pad),
              child: row
                  ? Row(
                      children: [
                        Expanded(flex: 2, child: Center(child: head)),
                        SizedBox(width: paneGap),
                        Expanded(flex: 3, child: pane),
                      ],
                    )
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        head,
                        SizedBox(height: paneGap),
                        Expanded(child: pane),
                      ],
                    ),
            );
          },
        ),
      ),
    );
  }
}

/// The logo, the visual, the title and text, the detail and, without a
/// list, the buttons.
class _Head extends StatelessWidget {
  const _Head({
    required this.title,
    required this.text,
    required this.visual,
    required this.detail,
    required this.banner,
    required this.wordmark,
    required this.centred,
    required this.sizeClass,
    required this.square,
    required this.gap,
    required this.actions,
  });

  final String title;
  final String? text;
  final StartupVisual? visual;
  final String? detail;
  final StartupBanner? banner;
  final bool wordmark;
  final bool centred;
  final ScreenSizeClass sizeClass;
  final bool square;
  final double gap;
  final List<StartupAction> actions;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final align = centred
        ? CrossAxisAlignment.center
        : CrossAxisAlignment.start;
    final textAlign = centred ? TextAlign.center : TextAlign.start;
    final tight = sizeClass == ScreenSizeClass.compact;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: align,
      children: [
        // Scales down when a narrow head pane can't hold the wordmark.
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: centred
              ? Alignment.center
              : AlignmentDirectional.centerStart,
          child: AppLogo(
            height: AppSpacings.scale(
              StartupMetrics.logo(sizeClass, square: square),
            ),
            wordmark: wordmark,
          ),
        ),
        if (visual != null) ...[
          SizedBox(
            height: gap + AppSpacings.scale(square ? 0 : (tight ? 2 : 8)),
          ),
          _Visual(visual: visual!, sizeClass: sizeClass, square: square),
          SizedBox(height: AppSpacings.scale(square ? 0 : (tight ? 2 : 8))),
        ],
        SizedBox(height: gap),
        Text(
          title,
          textAlign: textAlign,
          style: TextStyle(
            color: neutrals.textPrimary,
            fontSize: AppSpacings.scale(StartupMetrics.title(sizeClass)),
            fontWeight: FontWeight.w500,
            height: 1.2,
          ),
        ),
        if (text != null && text!.isNotEmpty) ...[
          SizedBox(height: AppSpacings.scale(4)),
          ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: AppSpacings.scale(StartupMetrics.textMaxWidth),
            ),
            child: Text(
              text!,
              textAlign: textAlign,
              style: TextStyle(
                color: neutrals.textSecondary,
                fontSize: AppSpacings.scale(StartupMetrics.text(sizeClass)),
                height: 1.3,
              ),
            ),
          ),
        ],
        if (detail != null && detail!.isNotEmpty) ...[
          SizedBox(height: gap),
          Container(
            width: double.infinity,
            padding: EdgeInsets.symmetric(
              horizontal: AppSpacings.scale(8),
              vertical: AppSpacings.scale(6),
            ),
            decoration: BoxDecoration(
              color: neutrals.fillBase,
              borderRadius: BorderRadius.circular(AppBorderRadius.base),
            ),
            child: Text(
              detail!,
              maxLines: tight ? 4 : 8,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: neutrals.textSecondary,
                fontSize: AppSpacings.scale(StartupMetrics.detail),
                fontFamily: 'monospace',
                height: 1.4,
              ),
            ),
          ),
        ],
        if (banner != null) ...[
          SizedBox(height: gap),
          ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: AppSpacings.scale(StartupMetrics.textMaxWidth),
            ),
            child: _Banner(banner: banner!, sizeClass: sizeClass),
          ),
        ],
        if (actions.isNotEmpty) ...[
          SizedBox(height: AppSpacings.scale(tight ? 4 : 12) + gap),
          // This pane scrolls. Keep recovery actions readable on the
          // square instead of squeezing three labels into a single row.
          Wrap(
            alignment: WrapAlignment.center,
            spacing: AppSpacings.scale(6),
            runSpacing: AppSpacings.scale(6),
            children: [
              for (final action in actions)
                SizedBox(
                  width: AppSpacings.scale(StartupMetrics.buttonMaxWidth),
                  child: _Button(action: action, sizeClass: sizeClass),
                ),
            ],
          ),
        ],
      ],
    );
  }
}

/// The circle with the icon, in a spinner or two rings.
class _Visual extends StatelessWidget {
  const _Visual({
    required this.visual,
    required this.sizeClass,
    required this.square,
  });

  final StartupVisual visual;
  final ScreenSizeClass sizeClass;
  final bool square;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final accent = theme.accent;
    final size = AppSpacings.scale(
      StartupMetrics.visual(sizeClass, square: square),
    );
    final (background, foreground) = switch (visual.tone) {
      StartupTone.neutral => (neutrals.fillBase, neutrals.textSecondary),
      StartupTone.accent => (accent.soft, accent.text),
      StartupTone.warning => (
        theme.status(AppStatus.warning).soft,
        theme.status(AppStatus.warning).text,
      ),
      StartupTone.danger => (
        theme.status(AppStatus.danger).soft,
        theme.status(AppStatus.danger).text,
      ),
    };

    Widget ring(double inset, Color color) => Positioned.fill(
      child: Padding(
        padding: EdgeInsets.all(size * inset),
        child: DecoratedBox(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: color, width: AppSpacings.scale(2)),
          ),
        ),
      ),
    );

    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: size,
        child: Stack(
          alignment: Alignment.center,
          children: [
            if (visual.rings) ...[
              ring(0, neutrals.borderLight),
              ring(0.16, neutrals.borderBase),
            ],
            if (visual.spinner != StartupSpinner.none)
              Positioned.fill(
                child: Padding(
                  padding: EdgeInsets.all(size * 0.12),
                  child: CircularProgressIndicator(
                    strokeWidth: AppSpacings.scale(3),
                    backgroundColor: neutrals.fillBase,
                    color: visual.spinner == StartupSpinner.brand
                        ? AppBrandColors.app
                        : accent.fill,
                  ),
                ),
              ),
            Container(
              width: size * 0.44,
              height: size * 0.44,
              decoration: BoxDecoration(
                color: background,
                shape: BoxShape.circle,
              ),
              child: Icon(
                visual.icon,
                color: foreground,
                size: AppSpacings.scale(
                  StartupMetrics.visualIcon(sizeClass, square: square),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.banner, required this.sizeClass, this.maxLines});

  final StartupBanner banner;
  final ScreenSizeClass sizeClass;

  /// Cuts a long message (screen readers still get all of it).
  final int? maxLines;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = theme.status(
      banner.danger ? AppStatus.danger : AppStatus.warning,
    );

    return Semantics(
      liveRegion: true,
      child: Container(
        constraints: BoxConstraints(minHeight: AppSpacings.scale(36)),
        padding: EdgeInsets.symmetric(
          horizontal: AppSpacings.scale(8),
          vertical: AppSpacings.scale(6),
        ),
        decoration: BoxDecoration(
          color: status.soft,
          border: Border.all(color: status.border),
          borderRadius: BorderRadius.circular(AppBorderRadius.base),
        ),
        child: Row(
          children: [
            Icon(
              MdiIcons.alertOutline,
              color: status.text,
              size: AppSpacings.scale(14),
            ),
            SizedBox(width: AppSpacings.scale(6)),
            Expanded(
              child: Text(
                banner.text,
                maxLines: maxLines,
                overflow: maxLines == null ? null : TextOverflow.ellipsis,
                style: TextStyle(
                  color: theme.neutrals.textPrimary,
                  fontSize: AppSpacings.scale(StartupMetrics.banner(sizeClass)),
                  height: 1.3,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The buttons under a list, across the pane.
class _ActionRow extends StatelessWidget {
  const _ActionRow({required this.actions, required this.sizeClass});

  final List<StartupAction> actions;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final height = AppSpacings.scale(StartupMetrics.button(sizeClass));

    return LayoutBuilder(
      builder: (context, constraints) {
        // More than two buttons: the ones with an icon drop their label on
        // Compact, or when a labelled button would get too little room.
        final iconsOnly =
            actions.length > 2 &&
            (sizeClass == ScreenSizeClass.compact ||
                constraints.maxWidth / actions.length <
                    AppSpacings.scale(StartupMetrics.labelledButtonMinWidth));

        return Row(
          children: [
            for (final (index, action) in actions.indexed) ...[
              if (index > 0) SizedBox(width: AppSpacings.scale(6)),
              if (iconsOnly && action.icon != null)
                SizedBox(
                  width: height,
                  child: _Button(
                    action: action,
                    sizeClass: sizeClass,
                    iconOnly: true,
                  ),
                )
              else
                Expanded(
                  child: _Button(action: action, sizeClass: sizeClass),
                ),
            ],
          ],
        );
      },
    );
  }
}

class _Button extends StatelessWidget {
  const _Button({
    required this.action,
    required this.sizeClass,
    this.iconOnly = false,
  });

  final StartupAction action;
  final ScreenSizeClass sizeClass;
  final bool iconOnly;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final accent = theme.accent;
    final radius = BorderRadius.circular(AppBorderRadius.base);
    // Busy, or disabled until something is chosen: the same quiet look.
    final (
      background,
      foreground,
      border,
    ) = action.busy || action.onPressed == null
        ? (neutrals.fillBase, neutrals.textDisabled, neutrals.borderLight)
        : action.primary
        ? (accent.fill, accent.onFill, accent.fill)
        : (neutrals.surfaceCard, neutrals.textPrimary, neutrals.borderBase);
    final onTap = action.busy ? null : action.onPressed;
    final iconSize = AppSpacings.scale(16);

    return Semantics(
      button: true,
      enabled: onTap != null,
      label: action.label,
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        color: background,
        shape: RoundedRectangleBorder(
          borderRadius: radius,
          side: BorderSide(color: border),
        ),
        child: InkWell(
          onTap: onTap,
          borderRadius: radius,
          child: SizedBox(
            height: AppSpacings.scale(StartupMetrics.button(sizeClass)),
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: AppSpacings.scale(iconOnly ? 0 : 10),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (action.icon != null)
                    Icon(action.icon, color: foreground, size: iconSize),
                  if (action.icon != null && !iconOnly)
                    SizedBox(width: AppSpacings.scale(6)),
                  if (!iconOnly)
                    Flexible(
                      child: Text(
                        action.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          color: foreground,
                          fontSize: AppSpacings.scale(
                            StartupMetrics.buttonText(sizeClass),
                          ),
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// One choice in a startup list.
class StartupChoice {
  const StartupChoice({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
    this.subtitle,
  });

  final String label;
  final String? subtitle;
  final IconData icon;
  final bool selected;
  final VoidCallback? onTap;
}

/// The gateways or the rooms: list rows with a radio, one of them chosen.
class StartupChoiceList extends StatelessWidget {
  const StartupChoiceList({
    super.key,
    required this.label,
    required this.choices,
  });

  /// What the list is, for screen readers.
  final String label;

  final List<StartupChoice> choices;

  @override
  Widget build(BuildContext context) {
    final accent = Theme.of(context).accent;
    final neutrals = Theme.of(context).neutrals;
    final dot = AppSpacings.scale(16);

    return Semantics(
      label: label,
      container: true,
      // Shrink-wrapped, so it also fits the keyboard's scrolling column.
      child: ListView.separated(
        shrinkWrap: true,
        padding: EdgeInsets.zero,
        itemCount: choices.length,
        separatorBuilder: (_, _) => SizedBox(height: AppSpacings.scale(4)),
        itemBuilder: (context, index) {
          final choice = choices[index];

          return AppListRow(
            title: choice.label,
            subtitle: choice.subtitle,
            icon: choice.icon,
            selected: choice.selected,
            onTap: choice.onTap,
            trailing: Container(
              width: dot,
              height: dot,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: choice.selected ? accent.text : neutrals.textSecondary,
                  width: AppSpacings.scale(choice.selected ? 5 : 2),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
