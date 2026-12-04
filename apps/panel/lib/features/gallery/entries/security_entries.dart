import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_scope.dart';
import 'package:fastybird_smart_panel/features/gallery/gallery_sections.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_lists.dart';
import 'package:fastybird_smart_panel/modules/security/utils/entry_points.dart';
import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

/// DR-14: the alarm card with its status ring, the Security tabs, the entry
/// point buttons, the alert and event rows and the list states.
const List<GalleryEntry> securityEntries = [
  GalleryEntry(
    title: 'Alarm card: armed, disarmed, alert, alarm (pulse off), no data',
    builder: _alarmCards,
  ),
  GalleryEntry(title: 'Alarm card: narrow (column)', builder: _narrowCard),
  GalleryEntry(
    title: 'Tabs: selected, with a count, icons alone',
    builder: _tabs,
  ),
  GalleryEntry(
    title: 'Entry points: open, offline, no data, locked, closed',
    builder: _entryPoints,
  ),
  GalleryEntry(
    title: 'Rows: alert with Acknowledge, acknowledged, event',
    builder: _rows,
  ),
  GalleryEntry(
    title: 'List states: loading, empty, error',
    builder: _listStates,
  ),
];

ScreenSizeClass _class(BuildContext context) =>
    GalleryScope.of(context).sizeClass;

/// Samples are at most this wide, so they fit the narrowest canvas. The
/// [Align] loosens the canvas's tight width, so a narrow sample keeps its
/// width and shows its narrow layout.
Widget _narrow(Widget child, {double width = 360}) => Align(
  alignment: AlignmentDirectional.topStart,
  child: ConstrainedBox(
    constraints: BoxConstraints(maxWidth: AppSpacings.scale(width)),
    child: child,
  ),
);

Widget _column(List<Widget> children) => Column(
  crossAxisAlignment: CrossAxisAlignment.stretch,
  spacing: AppSpacings.pMd,
  children: children,
);

List<SecurityAlarmLook> _looks(AppLocalizations localizations) => [
  SecurityAlarmLook(
    tone: AppStatus.ok,
    style: SecurityRingStyle.solid,
    icon: MdiIcons.shieldHome,
    label: localizations.security_ring_armed_home,
    detail: localizations.security_ring_points_closed(4),
  ),
  SecurityAlarmLook(
    tone: AppStatus.info,
    style: SecurityRingStyle.outlined,
    icon: MdiIcons.shieldOffOutline,
    label: localizations.security_ring_disarmed,
    detail: localizations.security_ring_points_open(1),
  ),
  SecurityAlarmLook(
    tone: AppStatus.warning,
    style: SecurityRingStyle.outlined,
    icon: MdiIcons.shieldAlertOutline,
    label: localizations.security_ring_armed_away,
    detail: 'Front door tamper',
  ),
  SecurityAlarmLook(
    tone: AppStatus.danger,
    style: SecurityRingStyle.solid,
    icon: MdiIcons.alert,
    label: localizations.security_ring_alarm,
    detail: 'Intrusion: Hallway motion',
    // The live view pulses the ring; a sample holds still.
  ),
  SecurityAlarmLook(
    tone: AppStatus.info,
    style: SecurityRingStyle.dashed,
    icon: MdiIcons.shieldOffOutline,
    label: localizations.security_ring_no_data,
  ),
];

Widget _alarmCards(BuildContext context) {
  final sizeClass = _class(context);

  return _narrow(
    _column([
      for (final look in _looks(AppLocalizations.of(context)!))
        SecurityAlarmCard(look: look, sizeClass: sizeClass),
    ]),
  );
}

Widget _narrowCard(BuildContext context) => _narrow(
  SecurityAlarmCard(
    look: _looks(AppLocalizations.of(context)!).first,
    sizeClass: _class(context),
  ),
  width: 180,
);

Widget _tabs(BuildContext context) {
  final localizations = AppLocalizations.of(context)!;

  SecurityTabBar bar(int selected) => SecurityTabBar(
    tabs: [
      SecurityTabData(
        icon: MdiIcons.doorOpen,
        label: localizations.security_tab_entry_points,
        selected: selected == 0,
        onTap: () {},
      ),
      SecurityTabData(
        icon: MdiIcons.alertCircleOutline,
        label: localizations.security_tab_alerts,
        selected: selected == 1,
        count: 2,
        countLabel: localizations.security_tab_alerts_count(2),
        onTap: () {},
      ),
      SecurityTabData(
        icon: MdiIcons.history,
        label: localizations.security_tab_events,
        selected: selected == 2,
        onTap: () {},
      ),
    ],
  );

  return _column([
    _narrow(bar(1)),
    _narrow(bar(0), width: 200),
  ]);
}

Widget _entryPoints(BuildContext context) => _narrow(
  EntryPointGrid(
    sizeClass: _class(context),
    onOpen: (_) {},
    points: sortedEntryPoints(const [
      EntryPointData(deviceId: 'front', name: 'Front door', isOpen: false),
      EntryPointData(deviceId: 'patio', name: 'Patio door', isOpen: true),
      EntryPointData(
        deviceId: 'garage',
        name: 'Garage door',
        isOpen: false,
        isOnline: false,
      ),
      EntryPointData(deviceId: 'kitchen', name: 'Kitchen window'),
      EntryPointData(
        deviceId: 'back',
        name: 'Back door',
        isOpen: false,
        isLocked: true,
      ),
    ]),
  ),
  width: 420,
);

Widget _rows(BuildContext context) {
  final theme = Theme.of(context);
  final localizations = AppLocalizations.of(context)!;
  final sizeClass = _class(context);
  final compact = sizeClass == ScreenSizeClass.compact;

  return _narrow(
    _column([
      SecurityListRow(
        icon: MdiIcons.alert,
        iconColor: theme.status(AppStatus.danger).text,
        label: 'Intrusion',
        detail: 'Hallway motion',
        minHeight: SecurityMetrics.alertRowFor(sizeClass),
        trailing: SecurityListButton(
          label: localizations.security_acknowledge,
          icon: MdiIcons.check,
          iconOnly: compact,
          onTap: () {},
        ),
      ),
      SecurityListRow(
        icon: MdiIcons.alertOutline,
        iconColor: theme.neutrals.textMuted,
        label: 'Tamper',
        detail: localizations.security_acknowledged,
        minHeight: SecurityMetrics.alertRowFor(sizeClass),
        dimmed: true,
      ),
      SecurityListButton(
        label: localizations.security_acknowledge_all,
        icon: MdiIcons.checkAll,
        expand: true,
        onTap: () {},
      ),
      SecurityListRow(
        icon: MdiIcons.shieldCheck,
        iconColor: theme.status(AppStatus.ok).text,
        label: localizations.security_ring_armed_away,
        time: '08:12',
        minHeight: SecurityMetrics.eventRowFor(sizeClass),
      ),
    ]),
  );
}

Widget _listStates(BuildContext context) {
  final localizations = AppLocalizations.of(context)!;
  final sizeClass = _class(context);

  Widget sample(Widget child) =>
      SizedBox(height: AppSpacings.scale(200), child: child);

  return _narrow(
    _column([
      sample(SecurityListState.loading(sizeClass: sizeClass)),
      sample(
        SecurityListState(
          state: AppScreenState.empty,
          icon: MdiIcons.shieldCheckOutline,
          title: localizations.security_alerts_empty_title,
          message: localizations.security_alerts_empty_message,
          sizeClass: sizeClass,
        ),
      ),
      sample(
        SecurityListState(
          state: AppScreenState.error,
          title: localizations.security_list_failed_title,
          onRetry: () {},
          sizeClass: sizeClass,
        ),
      ),
    ]),
  );
}
