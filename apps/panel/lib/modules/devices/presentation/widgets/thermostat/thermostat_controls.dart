import 'dart:math' as math;

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_state_detail_view.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

double _s(double value) => AppSpacings.scale(value);

/// The panel shows a 12-hour clock (system configuration).
bool thermostatUsesTwelveHourClock() {
  try {
    return locator<ConfigModuleService>()
            .getModuleRepository<SystemConfigModel>('system-module')
            .data
            ?.timeFormat ==
        TimeFormat.twelveHour;
  } catch (_) {
    return false;
  }
}

/// A clock time on the thermostat screen ("15:30", "3:30 PM"), with the
/// date in front when it is not today.
String thermostatClock(
  DateTime time, {
  required DateTime now,
  required String locale,
  required bool twelveHour,
}) {
  final local = time.toLocal();
  final clock = DateFormat(twelveHour ? 'h:mm a' : 'HH:mm', locale)
      .format(local);
  if (DateUtils.isSameDay(local, now.toLocal())) return clock;

  return '${DateFormat.MMMd(locale).format(local)} $clock';
}

/// The modes row (spec §6): the thermostat's modes as a segmented control in
/// the Climate colour, a control row high. Labels drop when a segment is
/// narrower than 64 px. An air conditioner's fan speeds take the same row
/// under their own [label].
class ThermostatModeRow<T> extends StatelessWidget {
  const ThermostatModeRow({
    super.key,
    required this.modes,
    required this.selected,
    required this.onChanged,
    required this.sizeClass,
    this.label,
    this.state = ControlState.idle,
  });

  final List<ModeOption<T>> modes;
  final T? selected;
  final ValueChanged<T> onChanged;
  final ScreenSizeClass sizeClass;
  final ControlState state;

  /// What the row sets, for screen readers; the mode when null.
  final String? label;

  /// A segment narrower than this shows its icon alone.
  static const double labelMinWidth = 64;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return Semantics(
      container: true,
      label: label ?? localizations.thermostat_mode_label,
      child: ModeSelector<T>(
        modes: modes,
        selectedValue: selected,
        onChanged: onChanged,
        color: ThemeColors.climate,
        minButtonWidth: _s(labelMinWidth),
        segmentMinHeight: ThermostatMetrics.rowFor(sizeClass),
        state: state,
      ),
    );
  }
}

/// A number as a control row: what it sets as an [icon], its slider and its
/// value, such as the fan of an air conditioner in percent. It sends the
/// value once the finger is lifted.
class ThermostatSliderRow extends StatefulWidget {
  const ThermostatSliderRow({
    super.key,
    required this.icon,
    required this.row,
    required this.sizeClass,
  });

  final IconData icon;

  /// The value and the slider that sets it.
  final DeviceStateRow row;
  final ScreenSizeClass sizeClass;

  @override
  State<ThermostatSliderRow> createState() => _ThermostatSliderRowState();
}

class _ThermostatSliderRowState extends State<ThermostatSliderRow> {
  /// The slider's place while the finger is on it, from 0 to 1.
  double? _drag;

  @override
  void didUpdateWidget(covariant ThermostatSliderRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    // A slider that stops taking input drops its gesture without an end.
    if (widget.row.slider?.onChanged == null) _drag = null;
  }

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;
    final row = widget.row;
    final slider = row.slider;
    if (slider == null) return const SizedBox.shrink();
    final onChanged = slider.onChanged;
    final drag = _drag;
    String textAt(double share) =>
        '${slider.format(slider.valueAt(share))}${slider.unit ?? ''}';

    return Container(
      constraints: BoxConstraints(
        minHeight: _s(ThermostatMetrics.rowFor(widget.sizeClass)),
      ),
      padding: EdgeInsets.symmetric(horizontal: _s(8)),
      decoration: BoxDecoration(
        color: neutrals.surfaceCard,
        border: Border.all(color: neutrals.borderLight, width: _s(1)),
        borderRadius: BorderRadius.circular(AppBorderRadius.base),
      ),
      child: Row(
        spacing: _s(6),
        children: [
          Icon(
            widget.icon,
            size: _s(ThermostatMetrics.railIcon),
            color: onChanged == null
                ? neutrals.textDisabled
                : neutrals.textSecondary,
          ),
          Expanded(
            child: AppSlider(
              value: drag ?? slider.share,
              color: ThemeColors.climate,
              divisions: slider.divisions,
              state: row.state,
              semanticLabel: slider.label,
              semanticFormatter: textAt,
              onChanged: onChanged == null
                  ? null
                  : (share) => setState(() => _drag = share),
              onChangeEnd: onChanged == null
                  ? null
                  : (share) {
                      setState(() => _drag = null);
                      onChanged(slider.valueAt(share));
                    },
            ),
          ),
          SizedBox(
            width: _s(ThermostatMetrics.sliderValue),
            child: Text(
              drag == null ? row.value : textAt(drag),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.end,
              style: TextStyle(
                fontSize: _s(ThermostatMetrics.labelFor(widget.sizeClass)),
                fontWeight: FontWeight.w500,
                color: onChanged == null
                    ? neutrals.textDisabled
                    : neutrals.textPrimary,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One comfort preset: its value, name and temperature ("Comfort", "21°").
@immutable
class ThermostatPresetData {
  const ThermostatPresetData({
    required this.value,
    required this.label,
    this.temperature,
  });

  final String value;
  final String label;

  /// Shown under the name outside Compact; null for Manual.
  final String? temperature;
}

/// The comfort preset selector (spec §5, "Comfort preset selector"): Comfort,
/// Eco, Away and Manual as a segmented control, each with its temperature
/// under the name outside Compact.
class ThermostatPresetRow extends StatelessWidget {
  const ThermostatPresetRow({
    super.key,
    required this.presets,
    required this.selected,
    required this.onChanged,
    required this.sizeClass,
    this.state = ControlState.idle,
  });

  final List<ThermostatPresetData> presets;
  final String? selected;
  final ValueChanged<String> onChanged;
  final ScreenSizeClass sizeClass;
  final ControlState state;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final neutrals = Theme.of(context).neutrals;
    final showTemperature = sizeClass != ScreenSizeClass.compact;

    return Semantics(
      container: true,
      label: localizations.thermostat_presets_label,
      child: ModeSelector<String>(
        modes: [
          for (final preset in presets)
            ModeOption(
              value: preset.value,
              icon: MdiIcons.thermometer,
              label: preset.label,
              semanticValue: preset.temperature,
              labelBuilder: (isSelected, color) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    preset.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: _s(ThermostatMetrics.labelFor(sizeClass)),
                      fontWeight: FontWeight.w500,
                      color: color,
                    ),
                  ),
                  if (showTemperature && preset.temperature != null)
                    Text(
                      preset.temperature!,
                      maxLines: 1,
                      style: TextStyle(
                        fontSize: AppFontSize.extraSmall,
                        color: state == ControlState.disabled
                            ? neutrals.textDisabled
                            : neutrals.textSecondary,
                      ),
                    ),
                ],
              ),
            ),
        ],
        selectedValue: selected,
        onChanged: onChanged,
        color: ThemeColors.climate,
        showIcon: false,
        segmentMinHeight: ThermostatMetrics.rowFor(sizeClass),
        state: state,
      ),
    );
  }
}

/// The running override (spec §6): "Holding 22.5° until 15:30" with Cancel.
/// Tapping the text opens the duration picker.
class ThermostatOverrideRow extends StatelessWidget {
  const ThermostatOverrideRow({
    super.key,
    required this.text,
    required this.sizeClass,
    this.onChange,
    this.onCancel,
  });

  /// "Holding 22.5° until 15:30".
  final String text;
  final ScreenSizeClass sizeClass;

  /// Opens the duration picker; null when the override cannot change now.
  final VoidCallback? onChange;

  /// Ends the override; null disables Cancel.
  final VoidCallback? onCancel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final localizations = AppLocalizations.of(context)!;
    final radius = BorderRadius.circular(AppBorderRadius.base);

    return Container(
      constraints: BoxConstraints(
        minHeight: _s(ThermostatMetrics.rowFor(sizeClass)),
      ),
      decoration: BoxDecoration(
        color: neutrals.surfaceCard,
        border: Border.all(color: neutrals.borderLight, width: _s(1)),
        borderRadius: radius,
      ),
      child: Row(
        children: [
          Expanded(
            child: Semantics(
              button: onChange != null,
              enabled: onChange != null,
              label: onChange == null
                  ? text
                  : localizations.thermostat_override_change(text),
              excludeSemantics: true,
              onTap: onChange,
              child: Material(
                type: MaterialType.transparency,
                child: InkWell(
                  onTap: onChange,
                  borderRadius: radius,
                  child: ConstrainedBox(
                    constraints: BoxConstraints(
                      minHeight: _s(ThermostatMetrics.rowFor(sizeClass)),
                    ),
                    child: Padding(
                      padding: EdgeInsetsDirectional.only(
                        start: _s(10),
                        end: _s(6),
                      ),
                      child: Row(
                        spacing: _s(6),
                        children: [
                          Icon(
                            MdiIcons.clockOutline,
                            size: _s(ThermostatMetrics.noteIcon),
                            color: neutrals.textSecondary,
                          ),
                          Expanded(
                            child: Text(
                              text,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: _s(
                                  ThermostatMetrics.labelFor(sizeClass),
                                ),
                                color: neutrals.textPrimary,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
          ThermostatButton(
            label: localizations.button_cancel,
            onTap: onCancel,
            flat: true,
            sizeClass: sizeClass,
          ),
        ],
      ),
    );
  }
}

/// How long an override holds (spec §6: five durations replace the typed
/// minutes). The backend takes an absolute end time up to seven days ahead
/// and has no schedule to hold until.
enum ThermostatOverrideDuration {
  minutes30(Duration(minutes: 30)),
  hour1(Duration(hours: 1)),
  hours2(Duration(hours: 2)),
  hours4(Duration(hours: 4)),
  hours8(Duration(hours: 8));

  const ThermostatOverrideDuration(this.duration);

  final Duration duration;

  /// "30 minutes", "1 hour", "4 hours".
  String label(AppLocalizations localizations) => duration.inHours == 0
      ? localizations.thermostat_duration_minutes(duration.inMinutes)
      : localizations.thermostat_duration_hours(duration.inHours);
}

/// The override duration picker (spec §5, "override picker"): "Keep 22.5°
/// for", the five durations with the time each ends, and Back and Keep.
class ThermostatDurationPicker extends StatefulWidget {
  const ThermostatDurationPicker({
    super.key,
    required this.title,
    required this.sizeClass,
    required this.onBack,
    required this.onKeep,
    this.initial = ThermostatOverrideDuration.minutes30,
    this.now,
    this.twelveHour,
  });

  /// "Keep 22.5° for".
  final String title;
  final ScreenSizeClass sizeClass;
  final VoidCallback onBack;

  /// Null disables Keep (a command is on its way).
  final ValueChanged<ThermostatOverrideDuration>? onKeep;
  final ThermostatOverrideDuration initial;

  /// The time the end times count from; defaults to now.
  final DateTime? now;

  /// Defaults to the panel's clock setting.
  final bool? twelveHour;

  @override
  State<ThermostatDurationPicker> createState() =>
      _ThermostatDurationPickerState();
}

class _ThermostatDurationPickerState extends State<ThermostatDurationPicker> {
  late ThermostatOverrideDuration _selected = widget.initial;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final localizations = AppLocalizations.of(context)!;
    final locale = Localizations.localeOf(context).toString();
    final sizeClass = widget.sizeClass;
    final now = widget.now ?? DateTime.now();
    final twelveHour = widget.twelveHour ?? thermostatUsesTwelveHourClock();
    final keep = widget.onKeep;

    return _PanelCard(
      sizeClass: sizeClass,
      label: widget.title,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: _s(4),
        children: [
          Text(
            widget.title,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: _s(ThermostatMetrics.panelTitleFor(sizeClass)),
              fontWeight: FontWeight.w500,
              color: neutrals.textPrimary,
            ),
          ),
          Expanded(
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: _s(4),
                children: [
                  for (final option in ThermostatOverrideDuration.values)
                    _DurationOption(
                      label: localizations.thermostat_duration_until(
                        option.label(localizations),
                        thermostatClock(
                          now.add(option.duration),
                          now: now,
                          locale: locale,
                          twelveHour: twelveHour,
                        ),
                      ),
                      selected: option == _selected,
                      sizeClass: sizeClass,
                      onTap: () => setState(() => _selected = option),
                    ),
                ],
              ),
            ),
          ),
          SizedBox(height: _s(2)),
          Row(
            spacing: _s(6),
            children: [
              Expanded(
                child: ThermostatButton(
                  label: localizations.thermostat_back,
                  onTap: widget.onBack,
                  sizeClass: sizeClass,
                ),
              ),
              Expanded(
                child: ThermostatButton(
                  label: localizations.thermostat_keep,
                  onTap: keep == null ? null : () => keep(_selected),
                  primary: true,
                  sizeClass: sizeClass,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DurationOption extends StatelessWidget {
  const _DurationOption({
    required this.label,
    required this.selected,
    required this.sizeClass,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final ScreenSizeClass sizeClass;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final accent = theme.accent;
    final radius = BorderRadius.circular(AppBorderRadius.base);

    return Semantics(
      inMutuallyExclusiveGroup: true,
      checked: selected,
      button: true,
      label: label,
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(
          onTap: onTap,
          borderRadius: radius,
          child: Ink(
            decoration: BoxDecoration(
              color: selected ? accent.soft : neutrals.fillLight,
              border: Border.all(
                color: selected ? accent.text : neutrals.borderLight,
                width: _s(1),
              ),
              borderRadius: radius,
            ),
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minHeight: _s(ThermostatMetrics.durationRowFor(sizeClass)),
              ),
              child: Padding(
                padding: EdgeInsets.symmetric(
                  horizontal: _s(10),
                  vertical: _s(4),
                ),
                child: Row(
                  spacing: _s(8),
                  children: [
                    Container(
                      width: _s(ThermostatMetrics.radio),
                      height: _s(ThermostatMetrics.radio),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: selected ? accent.text : neutrals.textSecondary,
                          width: _s(selected ? 4 : 2),
                        ),
                      ),
                    ),
                    Expanded(
                      child: Text(
                        label,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: _s(ThermostatMetrics.labelFor(sizeClass)),
                          fontWeight: FontWeight.w500,
                          color: neutrals.textPrimary,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// One row of the Details layer: a short label and its value in plain
/// language. A row with [onTap] opens something (a sensor's history).
@immutable
class ThermostatDetailRow {
  const ThermostatDetailRow({
    required this.label,
    required this.value,
    this.warning = false,
    this.onTap,
  });

  final String label;
  final String value;

  /// The value in the warning colour ("Paused · dew point guard").
  final bool warning;
  final VoidCallback? onTap;
}

/// A titled group of [ThermostatDetailRow]s ("Now", "For installers").
@immutable
class ThermostatDetailSection {
  const ThermostatDetailSection({required this.title, required this.rows});

  final String title;
  final List<ThermostatDetailRow> rows;
}

/// The read-only Details layer (spec §6, §8): what the thermostat is doing
/// and why, in plain language, then what installers need. It takes the
/// controls' place; the header's Details button toggles it.
class ThermostatDetailsPanel extends StatelessWidget {
  const ThermostatDetailsPanel({
    super.key,
    required this.sections,
    required this.sizeClass,
  });

  final List<ThermostatDetailSection> sections;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    return _PanelCard(
      sizeClass: sizeClass,
      label: localizations.thermostat_details,
      child: ListView(
        padding: EdgeInsets.zero,
        children: [
          for (final section in sections)
            if (section.rows.isNotEmpty) ...[
              _DetailHeading(title: section.title),
              for (final row in section.rows)
                _DetailRowView(row: row, sizeClass: sizeClass),
            ],
        ],
      ),
    );
  }
}

class _DetailHeading extends StatelessWidget {
  const _DetailHeading({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      header: true,
      child: Padding(
        padding: EdgeInsets.fromLTRB(_s(2), _s(6), _s(2), _s(2)),
        child: Text(
          title.toUpperCase(),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: AppFontSize.extraSmall,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.6,
            color: Theme.of(context).neutrals.textSecondary,
          ),
        ),
      ),
    );
  }
}

class _DetailRowView extends StatelessWidget {
  const _DetailRowView({required this.row, required this.sizeClass});

  final ThermostatDetailRow row;
  final ScreenSizeClass sizeClass;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final neutrals = theme.neutrals;
    final fontSize = _s(ThermostatMetrics.detailFontFor(sizeClass));
    final onTap = row.onTap;
    final minHeight = _s(
      onTap == null
          ? ThermostatMetrics.detailRowFor(sizeClass)
          : ThermostatMetrics.button,
    );

    final content = Container(
      constraints: BoxConstraints(minHeight: minHeight),
      padding: EdgeInsets.symmetric(horizontal: _s(2), vertical: _s(2)),
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: neutrals.borderLight, width: _s(1)),
        ),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) => Row(
          spacing: _s(8),
          children: [
            SizedBox(
              // A narrow panel beside a dial leaves the value its half.
              width: math.min(
                _s(ThermostatMetrics.detailLabelFor(sizeClass)),
                constraints.maxWidth / 2,
              ),
              child: Text(
                row.label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: fontSize, color: neutrals.textSecondary),
              ),
            ),
            Expanded(
              child: Text(
                row.value,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: fontSize,
                  fontWeight: FontWeight.w500,
                  color: row.warning
                      ? theme.status(AppStatus.warning).text
                      : neutrals.textPrimary,
                ),
              ),
            ),
            if (onTap != null)
              Icon(
                MdiIcons.chevronRight,
                size: _s(ThermostatMetrics.statusIcon + 4),
                color: neutrals.textSecondary,
              ),
          ],
        ),
      ),
    );

    return Semantics(
      container: true,
      button: onTap != null,
      label: '${row.label}: ${row.value}',
      excludeSemantics: true,
      onTap: onTap,
      child: onTap == null
          ? content
          : Material(
              type: MaterialType.transparency,
              child: InkWell(onTap: onTap, child: content),
            ),
    );
  }
}

/// The card the picker and the Details layer sit on.
class _PanelCard extends StatelessWidget {
  const _PanelCard({
    required this.sizeClass,
    required this.label,
    required this.child,
  });

  final ScreenSizeClass sizeClass;
  final String label;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final neutrals = Theme.of(context).neutrals;

    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: label,
      child: Container(
        padding: EdgeInsets.all(
          _s(ThermostatMetrics.panelPaddingFor(sizeClass)),
        ),
        decoration: BoxDecoration(
          color: neutrals.surfaceCard,
          border: Border.all(color: neutrals.borderLight, width: _s(1)),
          borderRadius: BorderRadius.circular(
            _s(ThermostatMetrics.radiusFor(sizeClass)),
          ),
        ),
        child: child,
      ),
    );
  }
}
