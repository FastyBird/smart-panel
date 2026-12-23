import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/list_row.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_slider.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_toggle.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// The settings rows' sizes (design canvas, "Settings").
class SettingsRowMetrics {
  SettingsRowMetrics._();

  /// A value's chevron; the value is 12 ([AppFontSize.small]).
  static const double chevron = 14;
  static const double valueGap = 4;

  /// A row's button: the touch floor at every class.
  static const double buttonHeight = 36;

  /// The radio: 16, its ring 2, or 5 when selected.
  static const double radio = 16;
  static const double radioRing = 2;
  static const double radioRingSelected = 5;

  /// The touch zone around the radio.
  static const double radioZone = 36;

  /// The accent card around the swatch picker.
  static double panelPaddingFor(ScreenSizeClass sizeClass) =>
      sizeClass == ScreenSizeClass.compact ? 8 : 12;
  static const double panelGap = 6;
}

/// The size class a settings page draws its rows for, so a mounted row
/// rebuilds when it changes: the page hands the same row instances down
/// again, and those only rebuild through a dependency.
class SettingsSizeClass extends InheritedWidget {
  const SettingsSizeClass({
    super.key,
    required this.sizeClass,
    required super.child,
  });

  final ScreenSizeClass sizeClass;

  /// The row's own [sizeClass] if it has one, else the page's, else null
  /// (the screen's).
  static ScreenSizeClass? resolve(
    BuildContext context,
    ScreenSizeClass? sizeClass,
  ) =>
      sizeClass ??
      context
          .dependOnInheritedWidgetOfExactType<SettingsSizeClass>()
          ?.sizeClass;

  @override
  bool updateShouldNotify(SettingsSizeClass oldWidget) =>
      sizeClass != oldWidget.sizeClass;
}

/// A row's subtitle: Compact rows drop it (design canvas, "Settings") unless
/// it says why the control looks as it does. [sizeClass] defaults to the
/// screen's.
String? _subtitleFor(
  String? subtitle, {
  required bool essential,
  ScreenSizeClass? sizeClass,
}) {
  if (subtitle == null || subtitle.isEmpty) return null;
  if (essential) return subtitle;

  return (sizeClass ?? locator<ScreenService>().sizeClass) ==
          ScreenSizeClass.compact
      ? null
      : subtitle;
}

/// A row with a switch. Without [onChanged] the switch is disabled;
/// [subtitle] then usually says why, and [essentialSubtitle] keeps it on
/// Compact.
class SettingsSwitchRow extends StatelessWidget {
  const SettingsSwitchRow({
    super.key,
    required this.label,
    required this.value,
    this.onChanged,
    this.subtitle,
    this.essentialSubtitle = false,
    this.sizeClass,
  });

  final String label;
  final bool value;
  final ValueChanged<bool>? onChanged;
  final String? subtitle;
  final bool essentialSubtitle;

  /// The size class it is drawn for; the screen's by default.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) => AppListRow(
    sizeClass: SettingsSizeClass.resolve(context, sizeClass),
    title: label,
    subtitle: _subtitleFor(
      subtitle,
      essential: essentialSubtitle,
      sizeClass: SettingsSizeClass.resolve(context, sizeClass),
    ),
    trailing: SettingsToggle(
      value: value,
      onChanged: onChanged,
      semanticLabel: label,
    ),
  );
}

/// A row that opens a selection dialog: the value in `text.secondary` and a
/// chevron. The whole row is the button.
class SettingsValueRow extends StatelessWidget {
  const SettingsValueRow({
    super.key,
    required this.label,
    required this.value,
    this.onTap,
    this.subtitle,
    this.sizeClass,
  });

  final String label;
  final String value;
  final VoidCallback? onTap;
  final String? subtitle;

  /// The size class it is drawn for; the screen's by default.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).neutrals.textSecondary;

    return AppListRow(
      sizeClass: SettingsSizeClass.resolve(context, sizeClass),
      title: label,
      subtitle: _subtitleFor(
        subtitle,
        essential: false,
        sizeClass: SettingsSizeClass.resolve(context, sizeClass),
      ),
      onTap: onTap,
      trailingTakesFreeWidth: true,
      trailing: Padding(
        padding: EdgeInsetsDirectional.only(end: AppSpacings.scale(4)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          spacing: AppSpacings.scale(SettingsRowMetrics.valueGap),
          children: [
            Flexible(
              child: Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: AppFontSize.small, color: color),
              ),
            ),
            Icon(
              MdiIcons.chevronRight,
              size: AppSpacings.scale(SettingsRowMetrics.chevron),
              color: color,
            ),
          ],
        ),
      ),
    );
  }
}

/// A row that shows a value: 12/500 in `text.secondary`, or [valueColor].
class SettingsInfoRow extends StatelessWidget {
  const SettingsInfoRow({
    super.key,
    required this.label,
    required this.value,
    this.valueColor,
    this.subtitle,
    this.sizeClass,
  });

  final String label;
  final String value;
  final Color? valueColor;
  final String? subtitle;

  /// The size class it is drawn for; the screen's by default.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) => AppListRow(
    sizeClass: SettingsSizeClass.resolve(context, sizeClass),
    title: label,
    subtitle: _subtitleFor(
      subtitle,
      essential: false,
      sizeClass: SettingsSizeClass.resolve(context, sizeClass),
    ),
    trailingTakesFreeWidth: true,
    trailing: Padding(
      padding: EdgeInsetsDirectional.only(end: AppSpacings.scale(8)),
      child: Text(
        value,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: AppFontSize.small,
          fontWeight: FontWeight.w500,
          color: valueColor ?? Theme.of(context).neutrals.textSecondary,
          fontFeatures: const [FontFeature.tabularFigures()],
        ),
      ),
    ),
  );
}

/// A row with a slider beside the label, in the accent. [value] runs from 0
/// to 1. A row that is not [enabled] greys out with its slider.
class SettingsSliderRow extends StatelessWidget {
  const SettingsSliderRow({
    super.key,
    required this.label,
    required this.value,
    this.onChanged,
    this.onChangeEnd,
    this.enabled = true,
    this.sizeClass,
  });

  final String label;
  final double value;
  final ValueChanged<double>? onChanged;
  final ValueChanged<double>? onChangeEnd;
  final bool enabled;

  /// The size class it is drawn for; the screen's by default.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) => AppListRow(
    sizeClass: SettingsSizeClass.resolve(context, sizeClass),
    title: label,
    enabled: enabled,
    trailing: Padding(
      padding: EdgeInsetsDirectional.only(end: AppSpacings.scale(8)),
      // The slider takes the control's whole share of the row.
      child: SizedBox(
        width: double.infinity,
        child: SettingsSlider(
          value: value,
          onChanged: enabled ? onChanged : null,
          onChangeEnd: enabled ? onChangeEnd : null,
          semanticLabel: label,
        ),
      ),
    ),
  );
}

/// A row with a button: the card look, or the danger tint with an alert
/// icon for a destructive action.
class SettingsButtonRow extends StatelessWidget {
  const SettingsButtonRow({
    super.key,
    required this.label,
    required this.buttonLabel,
    required this.onTap,
    this.subtitle,
    this.danger = false,
    this.sizeClass,
  });

  final String label;
  final String buttonLabel;
  final VoidCallback? onTap;
  final String? subtitle;
  final bool danger;

  /// The size class it is drawn for; the screen's by default.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) => AppListRow(
    sizeClass: SettingsSizeClass.resolve(context, sizeClass),
    title: label,
    subtitle: _subtitleFor(
      subtitle,
      essential: false,
      sizeClass: SettingsSizeClass.resolve(context, sizeClass),
    ),
    trailing: IntrinsicWidth(
      child: AppDialogButton(
        label: buttonLabel,
        onTap: onTap,
        danger: danger,
        height: SettingsRowMetrics.buttonHeight,
      ),
    ),
  );
}

/// A row to pick one of several: a radio, the row in the accent's soft tint
/// when [selected]. The whole row is the button.
class SettingsRadioRow extends StatelessWidget {
  const SettingsRadioRow({
    super.key,
    required this.label,
    required this.selected,
    required this.onTap,
    this.subtitle,
    this.sizeClass,
  });

  final String label;
  final bool selected;
  final VoidCallback? onTap;
  final String? subtitle;

  /// The size class it is drawn for; the screen's by default.
  final ScreenSizeClass? sizeClass;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      child: AppListRow(
        sizeClass: SettingsSizeClass.resolve(context, sizeClass),
        title: label,
        // A choice's subtitle names what it stands for, so Compact keeps it.
        subtitle: _subtitleFor(
          subtitle,
          essential: true,
          sizeClass: SettingsSizeClass.resolve(context, sizeClass),
        ),
        selected: selected,
        onTap: onTap,
        trailing: SizedBox.square(
          dimension: AppSpacings.scale(SettingsRowMetrics.radioZone),
          child: Center(
            child: Container(
              width: AppSpacings.scale(SettingsRowMetrics.radio),
              height: AppSpacings.scale(SettingsRowMetrics.radio),
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: selected
                      ? theme.accent.text
                      : theme.neutrals.textSecondary,
                  width: AppSpacings.scale(
                    selected
                        ? SettingsRowMetrics.radioRingSelected
                        : SettingsRowMetrics.radioRing,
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

/// A row with a segmented control of two or three choices, in the accent.
class SettingsSegmentRow<T> extends StatelessWidget {
  const SettingsSegmentRow({
    super.key,
    required this.label,
    required this.options,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final List<ModeOption<T>> options;
  final T value;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) => AppListRow(
    sizeClass: SettingsSizeClass.resolve(context, null),
    title: label,
    trailing: ModeSelector<T>(
      modes: options,
      selectedValue: value,
      onChanged: onChanged,
      showIcon: false,
      showLabels: true,
      minButtonWidth: 0,
    ),
  );
}

/// A card for content that does not fit a row, such as the accent picker: a
/// title, an optional value beside it, and the [child] under them.
class SettingsPanel extends StatelessWidget {
  const SettingsPanel({
    super.key,
    required this.title,
    required this.child,
    this.value,
  });

  final String title;
  final String? value;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final sizeClass =
        SettingsSizeClass.resolve(context, null) ??
        locator<ScreenService>().sizeClass;

    return Container(
      padding: EdgeInsets.all(
        AppSpacings.scale(SettingsRowMetrics.panelPaddingFor(sizeClass)),
      ),
      decoration: BoxDecoration(
        color: neutrals.surfaceCard,
        border: Border.all(
          color: neutrals.borderLight,
          width: AppSpacings.scale(1),
        ),
        borderRadius: BorderRadius.circular(AppBorderRadius.base),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        spacing: AppSpacings.scale(SettingsRowMetrics.panelGap),
        children: [
          Row(
            spacing: AppSpacings.scale(8),
            children: [
              Expanded(
                child: Semantics(
                  header: true,
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: AppFontSize.base,
                      fontWeight: FontWeight.w500,
                      color: neutrals.textPrimary,
                    ),
                  ),
                ),
              ),
              if (value != null)
                Flexible(
                  child: Align(
                    alignment: AlignmentDirectional.centerEnd,
                    child: Text(
                      value!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: AppFontSize.extraSmall,
                        color: neutrals.textSecondary,
                      ),
                    ),
                  ),
                ),
            ],
          ),
          child,
        ],
      ),
    );
  }
}
