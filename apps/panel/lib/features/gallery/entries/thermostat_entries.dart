import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_scope.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// DR-15: the one thermostat layout (dial, modes, status), the preset and
/// override rows, the duration picker, the Details layer and the notes.
const List<GalleryEntry> thermostatEntries = [
  GalleryEntry(title: 'Layout: heating, one thumb', builder: _heating),
  GalleryEntry(title: 'Layout: Auto, two thumbs', builder: _auto),
  GalleryEntry(title: 'Layout: sent, waiting, with a note', builder: _waiting),
  GalleryEntry(title: 'Presets: Eco, Comfort, Away', builder: _presets),
  GalleryEntry(title: 'Override: running, with Cancel', builder: _override),
  GalleryEntry(title: 'Duration picker', builder: _picker),
  GalleryEntry(title: 'Details layer', builder: _details),
  GalleryEntry(title: 'Notes: turned off here, no data', builder: _notes),
];

ScreenSizeClass _class(BuildContext context) =>
    GalleryScope.of(context).sizeClass;

/// A sample at most [width] wide and [height] high, so it fits the narrowest
/// canvas and gives the layout a bounded box.
Widget _box(Widget child, {double width = 360, double? height}) => Align(
  alignment: AlignmentDirectional.topStart,
  child: ConstrainedBox(
    constraints: BoxConstraints(maxWidth: AppSpacings.scale(width)),
    child: height == null
        ? child
        : SizedBox(height: AppSpacings.scale(height), child: child),
  ),
);

List<ModeOption<String>> _modes(AppLocalizations l, {bool auto = true}) => [
  ModeOption(value: 'off', icon: MdiIcons.power, label: l.thermostat_mode_off),
  ModeOption(
    value: 'heat',
    icon: MdiIcons.fireCircle,
    label: l.thermostat_mode_heat,
  ),
  ModeOption(
    value: 'cool',
    icon: MdiIcons.snowflake,
    label: l.thermostat_mode_cool,
  ),
  if (auto)
    ModeOption(
      value: 'auto',
      icon: MdiIcons.autorenew,
      label: l.thermostat_mode_auto,
    ),
];

/// One layout sample. On the square canvas it is the square layout: the
/// dial, the rail (mode and Details) and the note and status line under it.
Widget _layout(
  BuildContext context, {
  required double value,
  double? second,
  required DialAccentColor accent,
  required String doing,
  required String mode,
  required Widget Function(ScreenSizeClass) modes,
  required Widget Function(ScreenSizeClass) line,
  Widget Function(ScreenSizeClass)? note,
  ControlState state = ControlState.idle,
}) {
  final l = AppLocalizations.of(context)!;
  final sizeClass = _class(context);
  final scope = GalleryScope.of(context);
  final square = scope.isSquare;
  final portrait = scope.orientation == Orientation.portrait;
  final noteRow = note?.call(sizeClass);
  final statusRow = line(sizeClass);
  final modeLabel = _modes(l)
      .firstWhere(
        (option) => option.value == mode,
        orElse: () => _modes(l).first,
      )
      .label;

  // Taller than wide on a portrait canvas, so the layout is the portrait
  // one there too.
  return _box(
    height: square
        ? 220
        : portrait
        ? 480
        : 300,
    ThermostatLayout(
      sizeClass: sizeClass,
      square: square,
      controls: [?noteRow, modes(sizeClass), statusRow],
      // As on the thermostat screens: a waiting or unconfirmed command's
      // outcome wins the one square row over the note.
      status: state == ControlState.pending || state == ControlState.unconfirmed
          ? statusRow
          : noteRow ?? statusRow,
      rail: [
        ThermostatRailButton(
          icon: _modeIcons[mode] ?? MdiIcons.power,
          tone: ThermostatRailTone.selected,
          semanticLabel: l.thermostat_rail_mode(modeLabel),
          onTap: () {},
        ),
        ThermostatRailButton(
          icon: MdiIcons.informationOutline,
          semanticLabel: l.thermostat_details_show,
          onTap: () {},
        ),
      ],
      dial: (size) => CircularControlDial(
        value: value,
        secondValue: second,
        currentValue: 21.4,
        minValue: 10,
        maxValue: 30,
        step: 0.5,
        size: size,
        accentType: accent,
        modeLabel: doing,
        displayFormat: DialDisplayFormat.temperature,
        temperatureUnitSymbol: '°C',
        state: state,
        sizeClass: sizeClass,
        onChanged: (_) {},
        onSecondChanged: second == null ? null : (_) {},
      ),
    ),
  );
}

final Map<String, IconData> _modeIcons = {
  'heat': MdiIcons.fireCircle,
  'cool': MdiIcons.snowflake,
  'auto': MdiIcons.autorenew,
};

Widget _heating(BuildContext context) {
  final l = AppLocalizations.of(context)!;

  return _layout(
    context,
    value: 22,
    accent: DialAccentColor.warning,
    doing: l.thermostat_state_heating,
    mode: 'heat',
    modes: (sizeClass) => ThermostatModeRow<String>(
      modes: _modes(l),
      selected: 'heat',
      onChanged: (_) {},
      sizeClass: sizeClass,
    ),
    line: (sizeClass) => ThermostatStatusLine(
      text: l.thermostat_state_heating_to('22.0 °C'),
      sizeClass: sizeClass,
    ),
  );
}

Widget _auto(BuildContext context) {
  final l = AppLocalizations.of(context)!;

  return _layout(
    context,
    value: 20,
    second: 24,
    accent: DialAccentColor.success,
    doing: l.thermostat_activity_idle,
    mode: 'auto',
    modes: (sizeClass) => ThermostatModeRow<String>(
      modes: _modes(l),
      selected: 'auto',
      onChanged: (_) {},
      sizeClass: sizeClass,
    ),
    line: (sizeClass) => ThermostatStatusLine(
      text: l.thermostat_inside_range,
      sizeClass: sizeClass,
    ),
  );
}

Widget _waiting(BuildContext context) {
  final l = AppLocalizations.of(context)!;

  return _layout(
    context,
    value: 21,
    accent: DialAccentColor.warning,
    doing: l.thermostat_state_heating,
    state: ControlState.pending,
    mode: 'heat',
    note: (sizeClass) =>
        ThermostatNote(text: l.thermostat_note_changed, sizeClass: sizeClass),
    modes: (sizeClass) => ThermostatModeRow<String>(
      modes: _modes(l, auto: false),
      selected: 'heat',
      onChanged: (_) {},
      sizeClass: sizeClass,
    ),
    line: (sizeClass) => ThermostatStatusLine(
      text: l.thermostat_sent_waiting,
      outcome: AppOutcome.pending,
      sizeClass: sizeClass,
    ),
  );
}

Widget _presets(BuildContext context) => _box(
  ThermostatPresetRow(
    presets: const [
      ThermostatPresetData(value: 'eco', label: 'Eco', temperature: '19.0°'),
      ThermostatPresetData(
        value: 'comfort',
        label: 'Comfort',
        temperature: '21.5°',
      ),
      ThermostatPresetData(value: 'away', label: 'Away', temperature: '16.0°'),
    ],
    selected: 'comfort',
    onChanged: (_) {},
    sizeClass: _class(context),
  ),
);

Widget _override(BuildContext context) {
  final l = AppLocalizations.of(context)!;

  return _box(
    ThermostatOverrideRow(
      text: l.thermostat_override_holding('22.0°', '17:30'),
      sizeClass: _class(context),
      onChange: () {},
      onCancel: () {},
    ),
  );
}

Widget _picker(BuildContext context) {
  final l = AppLocalizations.of(context)!;

  return _box(
    height: 340,
    ThermostatDurationPicker(
      title: l.thermostat_keep_for('22.0°'),
      sizeClass: _class(context),
      now: DateTime(2026, 12, 4, 15, 0),
      twelveHour: false,
      onBack: () {},
      onKeep: (_) {},
    ),
  );
}

Widget _details(BuildContext context) {
  final l = AppLocalizations.of(context)!;

  return _box(
    height: 300,
    ThermostatDetailsPanel(
      sizeClass: _class(context),
      sections: [
        ThermostatDetailSection(
          title: l.thermostat_details_now,
          rows: [
            ThermostatDetailRow(
              label: l.thermostat_details_doing,
              value: l.thermostat_state_heating,
            ),
            ThermostatDetailRow(
              label: l.thermostat_details_room,
              value: '21.4 °C',
              onTap: () {},
            ),
            ThermostatDetailRow(
              label: l.thermostat_details_target,
              value: '22.0 °C',
            ),
          ],
        ),
        ThermostatDetailSection(
          title: l.thermostat_details_installers,
          rows: [
            ThermostatDetailRow(
              label: l.thermostat_details_link,
              value: l.thermostat_link_releasing,
              warning: true,
            ),
            ThermostatDetailRow(
              label: l.thermostat_details_integration,
              value: 'Zigbee2MQTT',
            ),
          ],
        ),
      ],
    ),
  );
}

Widget _notes(BuildContext context) {
  final l = AppLocalizations.of(context)!;
  final sizeClass = _class(context);

  return _box(
    Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: AppSpacings.pMd,
      children: [
        ThermostatNote(
          text: l.thermostat_off_latch('19:02'),
          sizeClass: sizeClass,
          actionLabel: l.thermostat_turn_on,
          onAction: () {},
        ),
        ThermostatNote(
          text: l.thermostat_note_stale,
          tone: ThermostatNoteTone.warning,
          sizeClass: sizeClass,
          actionLabel: l.thermostat_check_again,
          onAction: () {},
        ),
      ],
    ),
  );
}
