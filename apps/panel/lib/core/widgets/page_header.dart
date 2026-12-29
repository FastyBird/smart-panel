import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The page header's sizes per size class, in design px
/// (docs/display-ui-design-spec.md §4, "Header").
@immutable
class PageHeaderMetrics {
  const PageHeaderMetrics._({
    required this.sizeClass,
    required this.height,
    required this.padding,
    required this.iconTile,
    required this.iconSize,
  });

  static const compact = PageHeaderMetrics._(
    sizeClass: ScreenSizeClass.compact,
    height: 36,
    padding: 6,
    iconTile: 28,
    iconSize: 16,
  );

  static const regular = PageHeaderMetrics._(
    sizeClass: ScreenSizeClass.regular,
    height: 40,
    padding: 8,
    iconTile: 32,
    iconSize: 18,
  );

  static const expanded = PageHeaderMetrics._(
    sizeClass: ScreenSizeClass.expanded,
    height: 48,
    padding: 12,
    iconTile: 40,
    iconSize: 22,
  );

  /// Header buttons are one touch target at every class.
  static const double buttonSize = 36;

  static const double buttonIconSize = 18;

  /// Between the back button, icon tile, title and actions.
  static const double gap = 8;

  /// The most of the header row the landscape action may take, so a long
  /// mode chip label ellipsizes instead of pushing out the title.
  static const double landscapeActionShare = 0.5;

  static const double stateIconSize = 11;

  final ScreenSizeClass sizeClass;

  /// Height of the header row.
  final double height;

  /// Page padding around the header, the same as the page's.
  final double padding;

  /// Side of the icon tile.
  final double iconTile;

  /// Icon inside the icon tile.
  final double iconSize;

  static PageHeaderMetrics of(ScreenSizeClass sizeClass) => switch (sizeClass) {
        ScreenSizeClass.compact => compact,
        ScreenSizeClass.regular => regular,
        ScreenSizeClass.expanded => expanded,
      };

  /// Title: 14 Compact, 16 Regular, 18 Expanded.
  double get titleFontSize => switch (sizeClass) {
        ScreenSizeClass.compact => AppFontSize.base,
        ScreenSizeClass.regular => AppFontSize.large,
        ScreenSizeClass.expanded => AppFontSize.extraLarge,
      };

  /// Live-state line: 10, or 12 on Expanded.
  double get stateFontSize => sizeClass == ScreenSizeClass.expanded
      ? AppFontSize.small
      : AppFontSize.extraSmall;
}

/// The size class a [PageHeader] and its parts render at.
class _PageHeaderScope extends InheritedWidget {
  const _PageHeaderScope({required this.sizeClass, required super.child});

  final ScreenSizeClass sizeClass;

  @override
  bool updateShouldNotify(_PageHeaderScope oldWidget) =>
      sizeClass != oldWidget.sizeClass;
}

/// The one header for every screen: an optional back button, the icon tile,
/// the title, the live-state line and the actions
/// (docs/display-ui-design-spec.md §4, §5).
///
/// It is 36, 40 or 48 design px high with a 14, 16 or 18 title on Compact,
/// Regular and Expanded, padded like the page. Every button in it is at least
/// 36 design px.
///
/// The size class comes from [sizeClass], else from the [ScreenService];
/// [HeaderMainIcon], [HeaderIconButton] and [HeaderBackButton] inside it
/// follow the header's class.
class PageHeader extends StatelessWidget {
  /// Title text displayed in header
  final String title;

  /// The live-state line under the title.
  final String? subtitle;

  /// Icon before the live-state line, for example an alert when offline.
  final IconData? subtitleIcon;

  /// Icon tile shown after the back button (ignored when [leading] is set).
  final IconData? icon;

  /// Colour of the [icon] tile.
  final AppTone iconColor;

  /// Custom leading widget, usually a [HeaderMainIcon], optionally after a
  /// [HeaderBackButton].
  final Widget? leading;

  /// Shows a back button that calls this, before [leading] or [icon]. Without
  /// it, a [PageBackScope] above gives the back button.
  final VoidCallback? onBack;

  /// Actions, usually [HeaderIconButton]s.
  final Widget? trailing;

  /// Extra widget shown only in landscape, placed after [trailing] (rightmost).
  ///
  /// Useful for domain-level actions (e.g. mode chip) that should only
  /// appear when the header has room in landscape orientation. The widget
  /// adds its own leading margin, so an empty one leaves no gap.
  final Widget? landscapeAction;

  /// Optional colored border at bottom (for error/warning states)
  final Color? borderColor;

  /// Background color override (use Colors.transparent for no background)
  final Color? backgroundColor;

  /// Colour of the live-state line, for a warning or an active state.
  final Color? subtitleColor;

  /// The class to render at; defaults to the screen's.
  final ScreenSizeClass? sizeClass;

  /// A grab handle in the middle of the row, for a layer that a swipe
  /// closes (Settings). The title then keeps the left half.
  final bool showHandle;

  const PageHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.subtitleIcon,
    this.icon,
    this.iconColor = AppTone.accent,
    this.leading,
    this.onBack,
    this.trailing,
    this.landscapeAction,
    this.borderColor,
    this.backgroundColor,
    this.subtitleColor,
    this.sizeClass,
    this.showHandle = false,
  });

  /// The grab handle: 28 by 4 (design canvas, "Settings").
  static const double handleWidth = 28;
  static const double handleHeight = 4;

  /// The class a header part renders at: [explicit], else the enclosing
  /// header's, else the screen's.
  static ScreenSizeClass sizeClassOf(
    BuildContext context, [
    ScreenSizeClass? explicit,
  ]) =>
      explicit ??
      context
          .dependOnInheritedWidgetOfExactType<_PageHeaderScope>()
          ?.sizeClass ??
      locator<ScreenService>().sizeClass;

  @override
  Widget build(BuildContext context) {
    final resolvedClass = sizeClassOf(context, sizeClass);
    final metrics = PageHeaderMetrics.of(resolvedClass);
    final neutrals = Theme.of(context).neutrals;
    final isLandscape = (MediaQuery.maybeOrientationOf(context) ??
            locator<ScreenService>().orientation) ==
        Orientation.landscape;
    final gap = AppSpacings.scale(PageHeaderMetrics.gap);
    final padding = AppSpacings.scale(metrics.padding);
    final leadingWidget = _buildLeading(context, gap);

    return _PageHeaderScope(
      sizeClass: resolvedClass,
      child: Container(
        // The spec's 36/40/48 is the row (header buttons are 36 at every
        // class); the page padding sits around it.
        padding: EdgeInsets.all(padding),
        decoration: BoxDecoration(
          color: backgroundColor ?? neutrals.surfacePage,
          border: borderColor != null
              ? Border(
                  bottom: BorderSide(
                    color: borderColor!,
                    width: AppSpacings.scale(1),
                  ),
                )
              : null,
        ),
        child: ConstrainedBox(
          constraints: BoxConstraints(
            minHeight: AppSpacings.scale(metrics.height),
          ),
          child: landscapeAction != null && isLandscape
              ? LayoutBuilder(
                  builder: (context, constraints) => _buildRow(
                    metrics,
                    neutrals,
                    leadingWidget,
                    gap,
                    ConstrainedBox(
                      constraints: BoxConstraints(
                        maxWidth: constraints.maxWidth *
                            PageHeaderMetrics.landscapeActionShare,
                      ),
                      child: landscapeAction!,
                    ),
                  ),
                )
              : _buildRow(metrics, neutrals, leadingWidget, gap, null),
        ),
      ),
    );
  }

  Widget _buildRow(
    PageHeaderMetrics metrics,
    AppNeutralPalette neutrals,
    Widget? leadingWidget,
    double gap,
    Widget? action,
  ) {
    if (showHandle) {
      // The handle sits in the middle: the leading button with the title,
      // and the actions, each get the same share of the row beside it.
      final centred = Row(
        children: [
          Expanded(
            child: Row(
              children: [
                if (leadingWidget != null) ...[
                  leadingWidget,
                  SizedBox(width: gap),
                ],
                Expanded(child: _buildTitle(metrics, neutrals)),
              ],
            ),
          ),
          SizedBox(width: gap),
          const _HeaderHandle(),
          SizedBox(width: gap),
          Expanded(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (trailing != null) Flexible(child: trailing!),
                if (action != null) Flexible(child: action),
              ],
            ),
          ),
        ],
      );

      if (trailing != null || action != null) return centred;

      // Nothing on the right: a title too long for its half (a narrow
      // panel) takes the empty half too, and the handle moves to the end.
      return LayoutBuilder(
        builder: (context, constraints) {
          final leadingWidth = leadingWidget != null
              ? AppSpacings.scale(PageHeaderMetrics.buttonSize) + gap
              : 0.0;
          final half = (constraints.maxWidth -
                  AppSpacings.scale(PageHeader.handleWidth) -
                  2 * gap) /
              2;
          final painter = TextPainter(
            text: TextSpan(text: title, style: _titleStyle(metrics, neutrals)),
            textDirection: Directionality.of(context),
            textScaler: MediaQuery.textScalerOf(context),
            maxLines: 1,
          )..layout();
          final fits = painter.width <= half - leadingWidth;
          painter.dispose();

          if (fits) return centred;

          return Row(
            children: [
              if (leadingWidget != null) ...[
                leadingWidget,
                SizedBox(width: gap),
              ],
              Expanded(child: _buildTitle(metrics, neutrals)),
              SizedBox(width: gap),
              const _HeaderHandle(),
            ],
          );
        },
      );
    }

    return Row(
      children: [
        if (leadingWidget != null) ...[
          leadingWidget,
          SizedBox(width: gap),
        ],
        Expanded(child: _buildTitle(metrics, neutrals)),
        if (trailing != null) ...[
          SizedBox(width: gap),
          trailing!,
        ],
        ?action,
      ],
    );
  }

  TextStyle _titleStyle(
    PageHeaderMetrics metrics,
    AppNeutralPalette neutrals,
  ) =>
      TextStyle(
        color: neutrals.textPrimary,
        fontSize: metrics.titleFontSize,
        fontWeight: FontWeight.w500,
        height: 1.15,
      );

  Widget _buildTitle(PageHeaderMetrics metrics, AppNeutralPalette neutrals) {
    final stateColor = subtitleColor ?? neutrals.textSecondary;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          title,
          style: _titleStyle(metrics, neutrals),
          overflow: TextOverflow.ellipsis,
          maxLines: 1,
        ),
        if (subtitle != null) ...[
          SizedBox(height: AppSpacings.scale(1)),
          Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (subtitleIcon != null) ...[
                Icon(
                  subtitleIcon,
                  size: AppSpacings.scale(PageHeaderMetrics.stateIconSize),
                  color: stateColor,
                ),
                SizedBox(width: AppSpacings.pSm),
              ],
              Flexible(
                child: Text(
                  subtitle!,
                  style: TextStyle(
                    color: stateColor,
                    fontSize: metrics.stateFontSize,
                    fontWeight: FontWeight.w500,
                  ),
                  overflow: TextOverflow.ellipsis,
                  maxLines: 1,
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }

  Widget? _buildLeading(BuildContext context, double gap) {
    final back = onBack ?? PageBackScope.maybeOf(context);
    final tile = leading ??
        (icon != null ? HeaderMainIcon(icon: icon!, color: iconColor) : null);

    if (back != null) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        spacing: gap,
        children: [
          HeaderBackButton(onTap: back),
          if (tile != null) tile,
        ],
      );
    }

    return tile;
  }
}

/// Gives the [PageHeader]s below it a back button that calls [onBack].
///
/// For a deck view pushed as a page of its own (a room's domain view opened
/// from the Master overview): the view builds its own header, which then
/// leads back.
class PageBackScope extends InheritedWidget {
  const PageBackScope({super.key, required this.onBack, required super.child});

  final VoidCallback onBack;

  static VoidCallback? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<PageBackScope>()?.onBack;

  @override
  bool updateShouldNotify(PageBackScope oldWidget) =>
      oldWidget.onBack != onBack;
}

/// The grab handle of a [PageHeader]: the bottom sheet's handle colour.
class _HeaderHandle extends StatelessWidget {
  const _HeaderHandle();

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Container(
      width: AppSpacings.scale(PageHeader.handleWidth),
      height: AppSpacings.scale(PageHeader.handleHeight),
      decoration: BoxDecoration(
        color: AppControlColors.handle(Theme.of(context).brightness),
        borderRadius: BorderRadius.circular(AppBorderRadius.round),
      ),
    ),
  );
}

/// A 36 design px square header action.
///
/// [color] sets its state: [AppTone.neutral] is the plain action (card
/// surface, light outline); any other colour is the active state, tinted with
/// that colour ([AppTone.accent] takes the panel accent). Without
/// [onTap] it is disabled.
class HeaderIconButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;

  /// The button's state colour; see the class comment.
  final AppTone color;

  /// Read by screen readers; the icon alone says nothing.
  final String? semanticLabel;

  const HeaderIconButton({
    super.key,
    required this.icon,
    this.onTap,
    this.color = AppTone.neutral,
    this.semanticLabel,
  });

  /// Background, outline and icon colour for [color] in [theme].
  static ({Color background, Color border, Color foreground}) colorsFor(
    ThemeData theme,
    AppTone color, {
    required bool enabled,
  }) {
    final neutrals = theme.neutrals;

    if (!enabled) {
      return (
        background: neutrals.fillLight,
        border: neutrals.borderLight,
        foreground: neutrals.textDisabled,
      );
    }

    if (color == AppTone.neutral) {
      return (
        background: neutrals.surfaceCard,
        border: neutrals.borderLight,
        foreground: neutrals.textPrimary,
      );
    }

    // The accent tone follows the panel accent.
    final family = theme.tone(color);

    return (
      background: family.soft,
      border: family.text,
      foreground: family.text,
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = colorsFor(
      Theme.of(context),
      color,
      enabled: onTap != null,
    );
    final size = AppSpacings.scale(PageHeaderMetrics.buttonSize);
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppBorderRadius.base),
      side: BorderSide(color: colors.border, width: AppSpacings.scale(1)),
    );

    return Semantics(
      button: true,
      enabled: onTap != null,
      selected: onTap != null && color != AppTone.neutral,
      label: semanticLabel,
      // The label replaces the InkWell's semantics, so the tap moves up here.
      onTap: semanticLabel != null ? onTap : null,
      excludeSemantics: semanticLabel != null,
      child: SizedBox.square(
        dimension: size,
        child: Material(
          color: colors.background,
          shape: shape,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            customBorder: shape,
            child: Center(
              child: Icon(
                icon,
                size: AppSpacings.scale(PageHeaderMetrics.buttonIconSize),
                color: colors.foreground,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The back button of a pushed page: a [HeaderIconButton] with a chevron.
///
/// Without [onTap] it pops the current route.
class HeaderBackButton extends StatelessWidget {
  final VoidCallback? onTap;

  const HeaderBackButton({super.key, this.onTap});

  @override
  Widget build(BuildContext context) {
    return HeaderIconButton(
      icon: MdiIcons.chevronLeft,
      onTap: onTap ?? () => Navigator.maybePop(context),
      semanticLabel: MaterialLocalizations.of(context).backButtonTooltip,
    );
  }
}

/// The header's icon tile: the icon on its colour's tint, 28, 32 or 40 design
/// px by class.
class HeaderMainIcon extends StatelessWidget {
  final IconData icon;
  final AppTone color;

  /// The class to render at; defaults to the enclosing header's.
  final ScreenSizeClass? sizeClass;

  const HeaderMainIcon({
    super.key,
    required this.icon,
    this.color = AppTone.accent,
    this.sizeClass,
  });

  @override
  Widget build(BuildContext context) {
    final family = Theme.of(context).tone(color);
    final metrics = PageHeaderMetrics.of(
      PageHeader.sizeClassOf(context, sizeClass),
    );
    final side = AppSpacings.scale(metrics.iconTile);

    return Container(
      width: side,
      height: side,
      decoration: BoxDecoration(
        color: family.soft,
        borderRadius: BorderRadius.circular(AppBorderRadius.inner),
      ),
      child: Icon(
        icon,
        color: family.text,
        size: AppSpacings.scale(metrics.iconSize),
      ),
    );
  }
}

/// Home button for navigation back to home.
class HeaderHomeButton extends StatelessWidget {
  final VoidCallback? onTap;

  const HeaderHomeButton({
    super.key,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return HeaderIconButton(icon: MdiIcons.homeOutline, onTap: onTap);
  }
}
