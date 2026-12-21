import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// Data sources under this scope are pills in a page header.
class DataSourceChips extends InheritedWidget {
  const DataSourceChips({super.key, required super.child});

  static bool of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<DataSourceChips>() != null;

  @override
  bool updateShouldNotify(DataSourceChips oldWidget) => false;
}

/// One data source's reading (design canvas, dashboard pages).
///
/// In a page header ([DataSourceChips]) it is a pill with its icon. On a tile
/// it is text in the style around it, and shows an icon only where the admin
/// chose one or there is no text.
class DataSourceValue extends StatelessWidget {
  const DataSourceValue({
    super.key,
    required IconData this.icon,
    required String this.value,
    this.unit,
    this.hasOwnIcon = false,
  }) : _missing = false;

  /// The device is still being read.
  const DataSourceValue.loading({super.key})
    : icon = null,
      value = null,
      unit = null,
      hasOwnIcon = false,
      _missing = false;

  /// What it reads is not there.
  const DataSourceValue.missing({super.key})
    : icon = null,
      value = null,
      unit = null,
      hasOwnIcon = false,
      _missing = true;

  final IconData? icon;

  /// Null while loading or missing; empty when the icon says it all.
  final String? value;
  final String? unit;

  /// The icon was chosen in the admin app.
  final bool hasOwnIcon;
  final bool _missing;

  static const double chipHeight = 28;
  static const double _chipPadding = 8;
  static const double _chipGap = 5;
  static const double _chipIcon = 14;

  /// The longest a pill's text gets.
  static const double _chipTextWidth = 140;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final reading = value;
    final measure = unit;
    final text = reading == null
        ? (_missing
              ? localizations.value_not_available
              : localizations.value_loading)
        : reading.isEmpty || measure == null || measure.isEmpty
        ? reading
        // A bare degree sign stands at its number.
        : '$reading${measure == '°' ? '' : ' '}$measure';
    final glyph =
        icon ?? (_missing ? MdiIcons.alertCircleOutline : MdiIcons.refresh);

    if (DataSourceChips.of(context)) return _chip(context, glyph, text);

    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: AppSpacings.pXs,
      children: [
        if (hasOwnIcon || text.isEmpty) Icon(glyph),
        if (text.isNotEmpty)
          Flexible(
            child: Text(text, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
      ],
    );
  }

  Widget _chip(BuildContext context, IconData glyph, String text) {
    final neutrals = Theme.of(context).neutrals;

    return Container(
      height: AppSpacings.scale(chipHeight),
      padding: EdgeInsets.symmetric(
        horizontal: AppSpacings.scale(_chipPadding),
      ),
      decoration: ShapeDecoration(
        color: neutrals.surfaceCard,
        shape: StadiumBorder(
          side: BorderSide(
            color: neutrals.borderLight,
            width: AppSpacings.scale(1),
          ),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.scale(_chipGap),
        children: [
          Icon(
            glyph,
            size: AppSpacings.scale(_chipIcon),
            color: neutrals.textSecondary,
          ),
          if (text.isNotEmpty)
            Flexible(
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: AppSpacings.scale(_chipTextWidth),
                ),
                child: Text(
                  text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: neutrals.textPrimary,
                    fontSize: AppFontSize.small,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
