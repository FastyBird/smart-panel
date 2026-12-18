// Security view: the deck page for the alarm status, entry points, alerts and
// events (docs/display-ui-design-spec.md §6 "Security, Entry"; design canvas
// "5 · Security, Entry, cameras").
//
// - The alarm card shows the status ring with the arming state. It is
//   read-only; the arm control of the alarm keypad epic goes into its slot
//   (see [SecurityAlarmCard]).
// - Tabs switch the list: Entry points and Cameras (when there are any),
//   Alerts with the count of new ones, Events.
// - Landscape: the alarm card left (two parts), the tabs and list right
//   (three parts). Portrait: the card over the tabs and list. Square: the
//   card and the tabs; a tab replaces the card with its list, and the header's
//   shield button brings the card back.
// - Each list has its own empty, loading and failed state; the card stays.

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/datetime.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_tile.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/utils/camera_devices.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/deck_mode_chip.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/modules/devices/export.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_alert.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_event.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_lists.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_events.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/security/utils/entry_points.dart';
import 'package:fastybird_smart_panel/modules/security/utils/security_event_ui.dart';
import 'package:fastybird_smart_panel/modules/security/utils/security_ui.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';

/// The Security view's lists.
enum SecurityTab { entryPoints, cameras, alerts, events }

/// The header icon's colour for a status tone.
ThemeColors securityToneColor(AppStatus tone) => switch (tone) {
	AppStatus.ok => ThemeColors.success,
	AppStatus.warning => ThemeColors.warning,
	AppStatus.danger => ThemeColors.error,
	AppStatus.info => ThemeColors.info,
};

/// Security domain page: the alarm card, entry points, cameras, alerts and
/// events.
///
/// Can run standalone (with back button) or embedded in deck (no back).
/// Uses [SecurityOverlayController], [DevicesService], [SecurityEventsRepository].
class SecurityScreen extends StatefulWidget {
	/// When true, hides back/home navigation buttons (used when embedded in deck).
	final bool embedded;

	/// The list to open with, on the square too; by default Alerts, and on the
	/// square the alarm card.
	final SecurityTab? initialTab;

	const SecurityScreen({super.key, this.embedded = false, this.initialTab});

	@override
	State<SecurityScreen> createState() => _SecurityScreenState();
}

class _SecurityScreenState extends State<SecurityScreen> {
	static const int _maxDisplayedEvents = 10;

	late SecurityTab _selectedTab = widget.initialTab ?? SecurityTab.alerts;

	/// On the square, a list replaces the alarm card until the header's
	/// shield button brings the card back.
	late bool _squareList = widget.initialTab != null;

	@override
	void initState() {
		super.initState();
		if (_selectedTab == SecurityTab.cameras) _loadCameras();
	}

	/// Which pictures each camera has may have changed since the last look.
	void _loadCameras() => unawaited(locator<CamerasRepository>().fetchAll());

	void _select(SecurityTab tab) {
		final opens = tab != _selectedTab || (!_squareList && locator<ScreenService>().isSquare);
		if (opens && tab == SecurityTab.cameras) _loadCameras();
		setState(() {
			_selectedTab = tab;
			_squareList = true;
		});
	}

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final localizations = AppLocalizations.of(context)!;
		final screenService = locator<ScreenService>();

		return ListenableBuilder(
			listenable: screenService,
			builder: (context, _) => Consumer3<SecurityOverlayController, DevicesService, SecurityEventsRepository>(
				builder: (context, controller, devicesService, eventsRepo, _) {
					final sizeClass = screenService.sizeClass;
					final square = screenService.isSquare;
					final status = controller.status;
					final entryPoints = buildEntryPointsSummary(devicesService);
					final look = SecurityAlarmLook.of(status, localizations, entryPoints: entryPoints);
					final cameras = cameraDevicesOf(devicesService);
					final tab = switch (_selectedTab) {
						SecurityTab.entryPoints when entryPoints.isEmpty => SecurityTab.alerts,
						SecurityTab.cameras when cameras.isEmpty => SecurityTab.alerts,
						final selected => selected,
					};
					final showList = !square || _squareList;
					final pad = AppSpacings.scale(SecurityMetrics.padFor(sizeClass));

					final newAlerts = status.activeAlerts.where((alert) => !controller.isAlertAcknowledged(alert.id)).length;

					final tabBar = SecurityTabBar(
						tabs: [
							if (!entryPoints.isEmpty)
								SecurityTabData(
									icon: MdiIcons.doorOpen,
									label: localizations.security_tab_entry_points,
									selected: showList && tab == SecurityTab.entryPoints,
									onTap: () => _select(SecurityTab.entryPoints),
								),
							if (cameras.isNotEmpty)
								SecurityTabData(
									icon: MdiIcons.cctv,
									label: localizations.entry_cameras,
									selected: showList && tab == SecurityTab.cameras,
									onTap: () => _select(SecurityTab.cameras),
								),
							SecurityTabData(
								icon: MdiIcons.alertOutline,
								label: localizations.security_tab_alerts,
								selected: showList && tab == SecurityTab.alerts,
								onTap: () => _select(SecurityTab.alerts),
								count: newAlerts,
								countLabel: localizations.security_tab_alerts_count(newAlerts),
							),
							SecurityTabData(
								icon: MdiIcons.history,
								label: localizations.security_tab_events,
								selected: showList && tab == SecurityTab.events,
								onTap: () => _select(SecurityTab.events),
							),
						],
					);

					final alarmCard = SecurityAlarmCard(look: look, sizeClass: sizeClass);

					final list = _buildList(
						tab: tab,
						controller: controller,
						devicesService: devicesService,
						eventsRepo: eventsRepo,
						entryPoints: entryPoints,
						cameras: cameras,
						sizeClass: sizeClass,
						localizations: localizations,
					);

					final listColumn = Column(
						crossAxisAlignment: CrossAxisAlignment.stretch,
						spacing: AppSpacings.scale(SecurityMetrics.listGapFor(sizeClass)),
						children: [tabBar, Expanded(child: list)],
					);

					return Scaffold(
						backgroundColor: theme.neutrals.surfacePage,
						body: SafeArea(
							child: Column(
								children: [
									PageHeader(
										title: localizations.domain_security,
										subtitle: look.label,
										subtitleColor: look.calm ? null : theme.status(look.tone).text,
										onBack: widget.embedded ? null : () => Navigator.pop(context),
										leading: HeaderMainIcon(
											icon: MdiIcons.shieldHome,
											color: securityToneColor(look.tone),
										),
										trailing: _headerActions(
											square: square,
											showList: showList,
											tab: tab,
											eventsRepo: eventsRepo,
											localizations: localizations,
										),
										landscapeAction: const DeckModeChip(),
									),
									Expanded(
										child: Padding(
											padding: EdgeInsets.fromLTRB(pad, 0, pad, pad),
											child: LayoutBuilder(
												builder: (context, constraints) {
													if (square) {
														return Column(
															crossAxisAlignment: CrossAxisAlignment.stretch,
															spacing: pad,
															children: showList
																	? [Expanded(child: listColumn)]
																	: [Expanded(child: alarmCard), tabBar],
														);
													}

													if (constraints.maxWidth > constraints.maxHeight) {
														return Row(
															crossAxisAlignment: CrossAxisAlignment.stretch,
															spacing: pad,
															children: [
																Expanded(flex: 2, child: alarmCard),
																Expanded(flex: 3, child: listColumn),
															],
														);
													}

													return Column(
														crossAxisAlignment: CrossAxisAlignment.stretch,
														spacing: pad,
														children: [alarmCard, Expanded(child: listColumn)],
													);
												},
											),
										),
									),
								],
							),
						),
					);
				},
			),
		);
	}

	void _openDevice(String deviceId) => Navigator.push(
		context,
		MaterialPageRoute(builder: (context) => DeviceDetailPage(deviceId)),
	);

	Widget? _headerActions({
		required bool square,
		required bool showList,
		required SecurityTab tab,
		required SecurityEventsRepository eventsRepo,
		required AppLocalizations localizations,
	}) {
		final actions = [
			if (showList && tab == SecurityTab.events)
				HeaderIconButton(
					icon: MdiIcons.refresh,
					semanticLabel: localizations.security_events_refresh,
					onTap: eventsRepo.state == SecurityEventsState.loading ? null : () => eventsRepo.fetchEvents(),
				),
			if (square && showList)
				HeaderIconButton(
					icon: MdiIcons.shieldHome,
					semanticLabel: localizations.security_back_to_alarm,
					onTap: () => setState(() => _squareList = false),
				),
		];

		if (actions.isEmpty) return null;

		return Row(
			mainAxisSize: MainAxisSize.min,
			spacing: AppSpacings.pMd,
			children: actions,
		);
	}

	Widget _buildList({
		required SecurityTab tab,
		required SecurityOverlayController controller,
		required DevicesService devicesService,
		required SecurityEventsRepository eventsRepo,
		required EntryPointsSummary entryPoints,
		required List<DeviceView> cameras,
		required ScreenSizeClass sizeClass,
		required AppLocalizations localizations,
	}) {
		switch (tab) {
			case SecurityTab.entryPoints:
				if (entryPoints.isEmpty) {
					return SecurityListState(
						state: AppScreenState.empty,
						icon: MdiIcons.doorOpen,
						title: localizations.security_points_empty_title,
						message: localizations.security_points_empty_message,
						sizeClass: sizeClass,
					);
				}

				return EntryPointGrid(
					points: sortedEntryPoints(entryPoints.all),
					sizeClass: sizeClass,
					onOpen: (point) => _openDevice(point.deviceId),
				);
			case SecurityTab.cameras:
				return CameraGrid(
					cameras: cameras,
					sizeClass: sizeClass,
					onOpen: (camera) => _openDevice(camera.id),
				);
			case SecurityTab.alerts:
				return _AlertsList(
					controller: controller,
					devicesService: devicesService,
					sizeClass: sizeClass,
				);
			case SecurityTab.events:
				return _EventsList(
					eventsRepo: eventsRepo,
					devicesService: devicesService,
					sizeClass: sizeClass,
					maxEvents: _maxDisplayedEvents,
				);
		}
	}
}

// =============================================================================
// ALERTS
// =============================================================================

class _AlertsList extends StatelessWidget {
	const _AlertsList({
		required this.controller,
		required this.devicesService,
		required this.sizeClass,
	});

	final SecurityOverlayController controller;
	final DevicesService devicesService;
	final ScreenSizeClass sizeClass;

	@override
	Widget build(BuildContext context) {
		final localizations = AppLocalizations.of(context)!;
		final alerts = controller.sortedAlerts;

		if (alerts.isEmpty) {
			return SecurityListState(
				state: AppScreenState.empty,
				icon: MdiIcons.checkCircleOutline,
				title: localizations.security_alerts_empty_title,
				message: localizations.security_alerts_empty_message,
				sizeClass: sizeClass,
			);
		}

		final offline = controller.isConnectionOffline;
		final hasNew = alerts.any((alert) => !controller.isAlertAcknowledged(alert.id));
		final gap = AppSpacings.scale(SecurityMetrics.itemGap);

		return Column(
			crossAxisAlignment: CrossAxisAlignment.stretch,
			spacing: gap,
			children: [
				Expanded(
					child: ListView.separated(
						padding: EdgeInsets.zero,
						itemCount: alerts.length,
						separatorBuilder: (context, index) => SizedBox(height: gap),
						itemBuilder: (context, index) => _alertRow(context, alerts[index], offline),
					),
				),
				if (hasNew && !offline)
					SecurityListButton(
						label: localizations.security_acknowledge_all,
						expand: true,
						onTap: () => controller.acknowledgeAllAlerts(),
					),
			],
		);
	}

	Widget _alertRow(BuildContext context, SecurityAlertModel alert, bool offline) {
		final theme = Theme.of(context);
		final localizations = AppLocalizations.of(context)!;
		final acknowledged = controller.isAlertAcknowledged(alert.id);
		final title = securityAlertTypeTitle(alert.type, localizations);
		final deviceName = alert.sourceDeviceId == null ? null : devicesService.getDevice(alert.sourceDeviceId!)?.name;
		final message = alert.message;
		final detail = [
			?deviceName,
			if (message != null && message.isNotEmpty) message,
			DatetimeUtils.formatTimeAgo(alert.timestamp, localizations),
		].join(' · ');
		final tone = switch (alert.severity) {
			Severity.critical => AppStatus.danger,
			Severity.warning => AppStatus.warning,
			Severity.info => AppStatus.info,
		};
		final compact = sizeClass == ScreenSizeClass.compact;

		return SecurityListRow(
			key: ValueKey(alert.id),
			icon: alertTypeIcon(alert.type),
			iconColor: theme.status(tone).text,
			label: title,
			detail: detail,
			minHeight: SecurityMetrics.alertRowFor(sizeClass),
			dimmed: acknowledged,
			trailing: acknowledged
					? SecurityListButton(
						label: localizations.security_acknowledged,
						icon: MdiIcons.check,
						iconOnly: compact,
						onTap: null,
					)
					: SecurityListButton(
						label: localizations.security_acknowledge,
						icon: MdiIcons.check,
						iconOnly: compact,
						semanticLabel: localizations.security_acknowledge_alert(title),
						onTap: offline ? null : () => controller.acknowledgeAlert(alert.id),
					),
		);
	}
}

// =============================================================================
// EVENTS
// =============================================================================

class _EventsList extends StatelessWidget {
	const _EventsList({
		required this.eventsRepo,
		required this.devicesService,
		required this.sizeClass,
		required this.maxEvents,
	});

	final SecurityEventsRepository eventsRepo;
	final DevicesService devicesService;
	final ScreenSizeClass sizeClass;
	final int maxEvents;

	@override
	Widget build(BuildContext context) {
		final localizations = AppLocalizations.of(context)!;

		switch (eventsRepo.state) {
			case SecurityEventsState.initial:
			case SecurityEventsState.loading:
				return SecurityListState.loading(sizeClass: sizeClass);
			case SecurityEventsState.error:
				return SecurityListState(
					state: AppScreenState.error,
					title: localizations.security_list_failed_title,
					message: eventsRepo.errorType == SecurityEventsErrorType.unexpectedResponse
							? localizations.security_events_error_unexpected_response
							: localizations.security_events_load_failed,
					onRetry: () => eventsRepo.fetchEvents(),
					sizeClass: sizeClass,
				);
			case SecurityEventsState.loaded:
				break;
		}

		if (eventsRepo.events.isEmpty) {
			return SecurityListState(
				state: AppScreenState.empty,
				icon: MdiIcons.history,
				title: localizations.security_events_empty_title,
				message: localizations.security_events_empty_message,
				sizeClass: sizeClass,
			);
		}

		final events = eventsRepo.events.take(maxEvents).toList();
		final gap = AppSpacings.scale(SecurityMetrics.itemGap);
		final locale = Localizations.localeOf(context).toString();
		final twelveHour = securityUsesTwelveHourClock();
		final now = DateTime.now();

		return ListView.separated(
			padding: EdgeInsets.zero,
			itemCount: events.length,
			separatorBuilder: (context, index) => SizedBox(height: gap),
			itemBuilder: (context, index) => _eventRow(
				context,
				events[index],
				securityEventTime(events[index].timestamp, now: now, locale: locale, twelveHour: twelveHour),
			),
		);
	}

	Widget _eventRow(BuildContext context, SecurityEventModel event, String time) {
		final theme = Theme.of(context);
		final localizations = AppLocalizations.of(context)!;
		final deviceName = event.sourceDeviceId == null ? null : devicesService.getDevice(event.sourceDeviceId!)?.name;

		return SecurityListRow(
			key: ValueKey('event-${event.id}'),
			time: time,
			icon: securityEventIcon(event),
			iconColor: theme.neutrals.textSecondary,
			label: securityEventTitle(event, localizations),
			detail: deviceName,
			minHeight: SecurityMetrics.eventRowFor(sizeClass),
		);
	}
}

/// The time an event shows: the clock time today, the date before today.
/// The clock follows Settings › Language (12 or 24 hours).
String securityEventTime(
	DateTime timestamp, {
	required DateTime now,
	required String locale,
	required bool twelveHour,
}) {
	final local = timestamp.toLocal();
	final today = DateUtils.isSameDay(local, now);

	if (!today) return DateFormat.MMMd(locale).format(local);

	return DateFormat(twelveHour ? 'h:mm a' : 'HH:mm', locale).format(local);
}

/// The panel shows a 12-hour clock (system configuration).
bool securityUsesTwelveHourClock() {
	try {
		return locator<ConfigModuleService>().getModuleRepository<SystemConfigModel>('system-module').data?.timeFormat ==
				TimeFormat.twelveHour;
	} catch (_) {
		return false;
	}
}
