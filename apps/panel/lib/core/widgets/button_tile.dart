import 'dart:math' as math;

import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/universal_tile.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// How a dashboard tile lays its content out (design canvas, "Tiles at every
/// size step").
enum TileKind {
  /// 1 × 1: the icon over a small name.
  mini,

  /// One row high: the icon beside the name and the state.
  row,

  /// Two rows and higher: icon, name and state at the top, values below.
  big,
}

/// A dashboard tile's size, in design px, and what follows from it. Tiles are
/// sized by the grid, so everything in them comes from the cell and not from
/// the screen's size class.
@immutable
class TileGeometry {
  const TileGeometry({
    required this.kind,
    required this.width,
    required this.height,
  });

  factory TileGeometry.of(
    BoxConstraints constraints, {
    int rowSpan = 1,
    int colSpan = 1,
  }) {
    double side(double value) =>
        value.isFinite ? AppSpacings.unscale(value) : 90;

    final width = side(constraints.maxWidth);
    final height = side(constraints.maxHeight);

    return TileGeometry(
      kind: rowSpan == 1 && colSpan == 1
          ? TileKind.mini
          : rowSpan >= 2 && height >= bigMinHeight
          ? TileKind.big
          : width >= rowMinWidth
          ? TileKind.row
          : TileKind.mini,
      width: width,
      height: height,
    );
  }

  /// Under this, two rows of a dense grid hold no more than a row does.
  static const double bigMinHeight = 84;

  /// Under this, nothing fits beside a row's icon.
  static const double rowMinWidth = 52;

  final TileKind kind;
  final double width;
  final double height;

  double get shortSide => math.min(width, height);

  double get padding => paddingFor(shortSide);

  /// What is left between the padding and the outlines.
  double get contentHeight => math.max(0, height - 2 * padding - 2);

  /// Padding for a tile whose short side is [shortSide]: 4 under 60, 8 under
  /// 90, else 12. A grid of very many rows leaves no space for it: 1.
  static double paddingFor(double shortSide) => shortSide < 32
      ? 1
      : shortSide < 60
      ? 4
      : (shortSide < 90 ? 8 : 12);
}

/// Tiles under this scope stand inside a card: their resting surface is
/// `fill.light` instead of `surface.card`.
class TilesInCard extends InheritedWidget {
  const TilesInCard({super.key, required super.child});

  static bool of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<TilesInCard>() != null;

  @override
  bool updateShouldNotify(TilesInCard oldWidget) => false;
}

/// The surface of every dashboard tile: `surface.card` (`fill.light` inside a
/// card) with a 1 px `border.light` outline, radius 8, no shadow. The whole
/// surface is one tap zone.
class TileSurface extends StatelessWidget {
  const TileSurface({
    super.key,
    this.background,
    this.border,
    this.onTap,
    this.onLongPress,
    this.semanticLabel,
    this.onLongPressHint,
    this.toggled,
    required this.child,
  });

  /// Replaces the resting surface.
  final Color? background;
  final Color? border;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;

  /// What the tile is, read before what [child] says.
  final String? semanticLabel;
  final String? onLongPressHint;

  /// Set when the tap turns something on and off.
  final bool? toggled;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(AppBorderRadius.base),
      side: BorderSide(
        color: border ?? neutrals.borderLight,
        width: AppSpacings.scale(1),
      ),
    );

    return Semantics(
      container: true,
      button: onTap != null,
      label: semanticLabel,
      toggled: toggled,
      onLongPressHint: onLongPress == null ? null : onLongPressHint,
      child: Material(
        color:
            background ??
            (TilesInCard.of(context)
                ? neutrals.fillLight
                : neutrals.surfaceCard),
        shape: shape,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          onLongPress: onLongPress,
          customBorder: shape,
          child: SizedBox.expand(child: child),
        ),
      ),
    );
  }
}

/// A device or scene on a dashboard (design canvas, "Dashboard tiles").
///
/// Tap zones: the icon, with everything around it to the tile's edge and never
/// under 36 × 36, calls [onIconTap]; the rest of the tile calls [onTap]. A
/// 1 × 1 tile is one zone: a tap calls [onIconTap], press and hold [onTap].
/// Without [onIconTap], and offline or disabled, the whole tile is one zone
/// that calls [onTap].
class ButtonTileWidget extends StatelessWidget {
  const ButtonTileWidget({
    super.key,
    required this.title,
    this.status,
    this.values = const [],
    required this.icon,
    this.onTap,
    this.onIconTap,
    this.isOn = false,
    this.isSelected = false,
    this.isOffline = false,
    this.isDisabled = false,
    this.isMuted = false,
    this.activeColor,
    this.iconAccentColor,
    this.iconColor,
    this.semanticLabel,
    this.longPressHint,
    this.rowSpan = 1,
    this.colSpan = 1,
  });

  final String title;

  /// The line under the title.
  final String? status;

  /// Readings: after the status on a row tile, at the bottom of a big one.
  final List<Widget> values;
  final IconData icon;

  final VoidCallback? onTap;
  final VoidCallback? onIconTap;

  final bool isOn;

  /// Adds the outline in the active colour: a scene that is active.
  final bool isSelected;
  final bool isOffline;
  final bool isDisabled;

  /// Nothing to show yet, or no longer: icon and title in `text.secondary`.
  final bool isMuted;

  /// The domain colour while on; `primary` (the default) is the accent.
  final ThemeColors? activeColor;

  /// The icon's domain colour while the tile is not on (sensors).
  final ThemeColors? iconAccentColor;

  /// Replaces the resting icon colour.
  final Color? iconColor;

  /// Replaces "title, status" for a screen reader.
  final String? semanticLabel;

  /// What press and hold does on a 1 × 1 tile.
  final String? longPressHint;

  final int rowSpan;
  final int colSpan;

  /// The smallest tap zone, in design px.
  static const double minTapZone = 36;

  static const toggleKey = ValueKey('tile-toggle');

  static double _s(double value) => AppSpacings.scale(value);

  bool get _canToggle => onIconTap != null && !isOffline && !isDisabled;

  UniversalTileColors _colors(ThemeData theme) {
    final neutrals = theme.neutrals;

    if (isDisabled && !isOffline) {
      return UniversalTileColors(
        background: neutrals.fillLight,
        border: neutrals.borderLight,
        iconBackground: neutrals.fillLight,
        icon: neutrals.textDisabled,
        text: neutrals.textDisabled,
        status: neutrals.textDisabled,
        badge: theme.status(AppStatus.warning).text,
        selection: neutrals.textDisabled,
      );
    }

    return UniversalTile.tileColors(
      theme,
      activeColor: activeColor,
      iconAccentColor: iconAccentColor,
      isActive: isOn,
      isOffline: isOffline,
      isSelected: isSelected,
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = _colors(theme);
    final canToggle = _canToggle;
    final tap = isDisabled ? null : onTap;
    final resting = !isDisabled && (isOffline || (!isOn && !isSelected));

    return LayoutBuilder(
      builder: (context, constraints) {
        final geometry = TileGeometry.of(
          constraints,
          rowSpan: rowSpan,
          colSpan: colSpan,
        );
        final mini = geometry.kind == TileKind.mini;
        final scaler = MediaQuery.textScalerOf(context);

        return TileSurface(
          background: resting ? null : colors.background,
          border: colors.border,
          onTap: mini && canToggle ? onIconTap : tap,
          onLongPress: mini && canToggle ? tap : null,
          onLongPressHint: longPressHint,
          toggled: mini && canToggle ? isOn : null,
          semanticLabel: semanticLabel ?? [title, ?status].join(', '),
          child: Stack(
            children: [
              Positioned.fill(
                child: Padding(
                  padding: EdgeInsets.all(_s(geometry.padding)),
                  child: switch (geometry.kind) {
                    TileKind.mini => _mini(theme, colors, geometry, scaler),
                    TileKind.row => _row(theme, colors, geometry, scaler),
                    TileKind.big => _big(theme, colors, geometry, scaler),
                  },
                ),
              ),
              if (canToggle && !mini) _toggle(geometry),
              if (isOffline)
                Positioned(
                  top: AppSpacings.pSm,
                  right: AppSpacings.pSm,
                  child: Icon(
                    MdiIcons.alert,
                    size: _s(UniversalTile.badgeSize),
                    color: colors.badge,
                  ),
                ),
            ],
          ),
        );
      },
    );
  }

  double _iconSize(TileGeometry geometry) =>
      math.min(geometry.contentHeight, switch (geometry.kind) {
        TileKind.mini => math.max(16, geometry.shortSide * 0.34),
        TileKind.row => (geometry.height * 0.42).clamp(18, 28).toDouble(),
        TileKind.big => math.min(32, geometry.shortSide * 0.24),
      });

  static const double _rowGap = 8;
  static const double _bigGap = 6;

  /// From the icon to the text: as far as the on/off zone reaches, so that a
  /// tap on the title always opens the tile.
  double _gap(TileGeometry geometry) {
    final gap = geometry.kind == TileKind.big ? _bigGap : _rowGap;

    return _canToggle
        ? math.max(gap, minTapZone - geometry.padding - _iconSize(geometry))
        : gap;
  }

  /// The on/off zone, over the icon: from the tile's edge to the text.
  Widget _toggle(TileGeometry geometry) {
    final big = geometry.kind == TileKind.big;
    final zone = _s(geometry.padding + _iconSize(geometry) + _gap(geometry));

    return PositionedDirectional(
      start: 0,
      top: 0,
      bottom: big ? null : 0,
      width: zone,
      height: big ? zone : null,
      child: Semantics(
        container: true,
        button: true,
        toggled: isOn,
        label: title,
        child: InkWell(
          key: toggleKey,
          onTap: onIconTap,
          borderRadius: BorderRadius.circular(AppBorderRadius.base),
        ),
      ),
    );
  }

  Widget _glyph(
    ThemeData theme,
    UniversalTileColors colors,
    TileGeometry geometry,
  ) {
    final resting = !isOn && !isSelected && !isOffline && !isDisabled;

    return Icon(
      icon,
      size: _s(_iconSize(geometry)),
      color: isMuted
          ? theme.neutrals.textSecondary
          : resting
          ? iconColor ?? colors.icon
          : colors.icon,
    );
  }

  Widget _title(
    ThemeData theme,
    UniversalTileColors colors, {
    required double size,
    TextAlign align = TextAlign.start,
  }) => ExcludeSemantics(
    child: Text(
      title,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      textAlign: align,
      style: TextStyle(
        color: isMuted ? theme.neutrals.textSecondary : colors.text,
        fontSize: _s(size),
        fontWeight: FontWeight.w500,
        height: 1.2,
      ),
    ),
  );

  /// The size of the status line, in design px.
  static const double _stateSize = 10;

  /// The height of one line of text of [size], at the panel's text size.
  static double _line(TextScaler scaler, double size) =>
      scaler.scale(size) * 1.2;

  /// The status and, where they stand beside it, the readings. Readings that
  /// do not fit are left out whole.
  Widget _state(
    UniversalTileColors colors,
    List<Widget> readings,
    TextScaler scaler, {
    required double width,
  }) {
    final style = TextStyle(
      color: colors.status,
      fontSize: AppFontSize.extraSmall,
      height: 1.2,
    );
    final parts = [
      if (status != null)
        ExcludeSemantics(
          child: Text(status!, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      ...readings,
    ];

    return DefaultTextStyle.merge(
      style: style,
      // One line: a reading that does not fit is left out, not wrapped.
      maxLines: 1,
      softWrap: false,
      overflow: TextOverflow.ellipsis,
      child: IconTheme.merge(
        data: IconThemeData(size: AppFontSize.extraSmall, color: colors.status),
        child: SizedBox(
          height: _s(_line(scaler, _stateSize)),
          child: Wrap(
            clipBehavior: Clip.hardEdge,
            children: [
              for (final (index, part) in parts.indexed)
                if (index == 0 && status != null)
                  // The status may be cut short; a reading may not.
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [Flexible(child: part)],
                  )
                else
                  WholeOrNothing(
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (index > 0)
                          const ExcludeSemantics(child: Text(' · ')),
                        part,
                      ],
                    ),
                  ),
            ],
          ),
        ),
      ),
    );
  }

  double _titleSize(TileGeometry geometry) =>
      math.min(geometry.shortSide < 60 ? 10 : 12, geometry.contentHeight * 0.8);

  // Text lines are shown only where they fit, also with larger text.

  Widget _mini(
    ThemeData theme,
    UniversalTileColors colors,
    TileGeometry geometry,
    TextScaler scaler,
  ) {
    final size = geometry.shortSide < 90 ? 10.0 : 12.0;
    final title =
        geometry.height >= 44 &&
        _iconSize(geometry) + 3 + _line(scaler, size) <= geometry.contentHeight;

    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      spacing: _s(3),
      children: [
        _glyph(theme, colors, geometry),
        if (title) _title(theme, colors, size: size, align: TextAlign.center),
      ],
    );
  }

  Widget _row(
    ThemeData theme,
    UniversalTileColors colors,
    TileGeometry geometry,
    TextScaler scaler,
  ) {
    final titleLine = _line(scaler, _titleSize(geometry));
    final title = titleLine <= geometry.contentHeight;
    final state =
        title &&
        geometry.height >= 40 &&
        (status != null || values.isNotEmpty) &&
        titleLine + 1 + _line(scaler, _stateSize) <= geometry.contentHeight;

    return Row(
      spacing: _s(_gap(geometry)),
      children: [
        _glyph(theme, colors, geometry),
        Expanded(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: _s(1),
            children: [
              if (title) _title(theme, colors, size: _titleSize(geometry)),
              if (state)
                _state(
                  colors,
                  values,
                  scaler,
                  width:
                      geometry.width -
                      2 * geometry.padding -
                      _iconSize(geometry) -
                      _gap(geometry),
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _big(
    ThemeData theme,
    UniversalTileColors colors,
    TileGeometry geometry,
    TextScaler scaler,
  ) {
    // As large as the tile allows, smaller where several stand side by side.
    final valueSize = math
        .min(
          math.min(34, geometry.shortSide * 0.2),
          (geometry.width - 2 * geometry.padding) /
              (math.max(1, values.length) * 2.9),
        )
        .clamp(14, 34)
        .toDouble();
    // What stands above the values: icon, title and status with their gaps.
    final gap = _gap(geometry);
    final top = _iconSize(geometry) + gap;
    final titleLine = math.max(16, _line(scaler, _titleSize(geometry)));
    final stateLine = math.max(12, _line(scaler, _stateSize));
    final title = top + titleLine <= geometry.contentHeight;
    final state =
        title &&
        (status != null || values.isNotEmpty) &&
        top + titleLine + 1 + stateLine <= geometry.contentHeight;
    final head = top + titleLine + 1 + stateLine + _bigGap;
    final below =
        values.isNotEmpty &&
        geometry.contentHeight >= head + _line(scaler, valueSize);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _glyph(theme, colors, geometry),
        if (title) ...[
          SizedBox(height: _s(gap)),
          _title(theme, colors, size: _titleSize(geometry)),
          SizedBox(height: _s(1)),
        ],
        if (state && (status != null || !below))
          _state(
            colors,
            below ? const [] : values,
            scaler,
            width: geometry.width - 2 * geometry.padding,
          ),
        if (below) ...[
          const Spacer(),
          TileValues(size: valueSize, color: colors.text, children: values),
        ],
      ],
    );
  }
}

/// The readings at the bottom of a big tile, in the numeral face. Those that
/// do not fit the width are left out whole.
class TileValues extends StatelessWidget {
  const TileValues({
    super.key,
    required this.size,
    required this.color,
    required this.children,
  });

  /// Text size, in design px.
  final double size;
  final Color color;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => DefaultTextStyle.merge(
    style: TextStyle(
      color: color,
      fontFamily: AppNumeralFont.family,
      fontSize: AppSpacings.scale(size),
      fontWeight: AppNumeralFont.value,
      fontFeatures: const [FontFeature.tabularFigures()],
      height: 1.2,
    ),
    child: IconTheme.merge(
      data: IconThemeData(size: AppSpacings.scale(size), color: color),
      child: SizedBox(
        height: MediaQuery.textScalerOf(
          context,
        ).scale(AppSpacings.scale(size) * 1.2),
        child: Wrap(
          clipBehavior: Clip.hardEdge,
          spacing: AppSpacings.scale(size * 0.45),
          children: [
            for (final child in children) WholeOrNothing(child: child),
          ],
        ),
      ),
    ),
  );
}

/// Its child at the child's own width, or nothing where that does not fit:
/// a reading on a tile is left out whole, never cut short. Takes no room
/// when left out, so the readings after it still get their turn.
class WholeOrNothing extends SingleChildRenderObjectWidget {
  const WholeOrNothing({super.key, required Widget super.child});

  @override
  RenderObject createRenderObject(BuildContext context) => _RenderWhole();
}

class _RenderWhole extends RenderProxyBox {
  /// Wide enough for any reading, and finite, for rows with flexible parts.
  static const double _natural = 100000;

  bool _fits = true;

  @override
  void performLayout() {
    final child = this.child;

    if (child == null) {
      size = constraints.smallest;
      return;
    }

    child.layout(
      BoxConstraints(maxWidth: _natural, maxHeight: constraints.maxHeight),
      parentUsesSize: true,
    );
    _fits = child.size.width <= constraints.maxWidth;
    size = _fits ? constraints.constrain(child.size) : constraints.smallest;
  }

  @override
  void paint(PaintingContext context, Offset offset) {
    if (_fits) super.paint(context, offset);
  }

  @override
  bool hitTestChildren(BoxHitTestResult result, {required Offset position}) =>
      _fits && super.hitTestChildren(result, position: position);

  @override
  void visitChildrenForSemantics(RenderObjectVisitor visitor) {
    if (_fits) super.visitChildrenForSemantics(visitor);
  }
}

/// What a tile shows instead of its content: still loading, or gone.
class TileNotice extends StatelessWidget {
  const TileNotice({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.rowSpan = 1,
    this.colSpan = 1,
  });

  final IconData icon;
  final String title;
  final String? message;
  final int rowSpan;
  final int colSpan;

  @override
  Widget build(BuildContext context) => ButtonTileWidget(
    icon: icon,
    title: title,
    status: message,
    isMuted: true,
    rowSpan: rowSpan,
    colSpan: colSpan,
  );
}
