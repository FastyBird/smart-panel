import 'package:dio/dio.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations_en.dart';
import 'package:fastybird_smart_panel/modules/cameras/presentation/widgets/camera_tile.dart';
import 'package:fastybird_smart_panel/modules/cameras/repositories/cameras.dart';
import 'package:fastybird_smart_panel/modules/cameras/services/camera_snapshot_service.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_detail_page.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/contact.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_alert.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_event.dart';
import 'package:fastybird_smart_panel/modules/security/models/security_status.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/security_screen.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_alarm_card.dart';
import 'package:fastybird_smart_panel/modules/security/presentation/widgets/security_lists.dart';
import 'package:fastybird_smart_panel/modules/security/repositories/security_events.dart';
import 'package:fastybird_smart_panel/modules/security/services/security_overlay_controller.dart';
import 'package:fastybird_smart_panel/modules/security/types/security.dart';
import 'package:fastybird_smart_panel/modules/security/utils/entry_points.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

import '../cameras/camera_fixtures.dart';
import '../devices/presentation/device_details/device_state_fixtures.dart' as fixtures;

class _Devices extends Mock with ChangeNotifier implements DevicesService {
	void changed() => notifyListeners();
}

class _Door extends Mock implements DeviceView {}

class _Contact extends Mock implements ContactChannelView {}

/// Events in a state the test sets, without the network.
class _Events extends SecurityEventsRepository {
	_Events() : super(dio: Dio());

	SecurityEventsState current = SecurityEventsState.loaded;
	List<SecurityEventModel> items = const [];
	final limits = <int>[];

	@override
	SecurityEventsState get state => current;

	@override
	List<SecurityEventModel> get events => items;

	@override
	SecurityEventsErrorType? get errorType =>
			current == SecurityEventsState.error ? SecurityEventsErrorType.loadFailed : null;

	@override
	Future<void> fetchEvents({int limit = 50}) async {
		limits.add(limit);
		current = SecurityEventsState.loading;
		notifyListeners();
	}
}

final AppLocalizations _l10n = AppLocalizationsEn();

SecurityAlertModel _alert(
	String id, {
	Severity severity = Severity.critical,
	SecurityAlertType type = SecurityAlertType.intrusion,
}) =>
		SecurityAlertModel(
			id: id,
			type: type,
			severity: severity,
			timestamp: DateTime.now().subtract(const Duration(minutes: 5)),
		);

SecurityStatusModel _status({
	ArmedState? armed,
	AlarmState? alarm,
	List<SecurityAlertModel> alerts = const [],
}) =>
		SecurityStatusModel(
			armedState: armed,
			alarmState: alarm,
			highestSeverity: alerts.isEmpty ? Severity.info : alerts.first.severity,
			activeAlertsCount: alerts.length,
			hasCriticalAlert: alerts.any((alert) => alert.severity == Severity.critical),
			activeAlerts: alerts,
		);

EntryPointsSummary _points(List<EntryPointData> all) => EntryPointsSummary(
			all: all,
			openCount: all.where((point) => point.isOpen == true).length,
			closedCount: all.where((point) => point.isOpen == false).length,
			unknownCount: all.where((point) => point.isOpen == null).length,
			openItems: all.where((point) => point.isOpen == true).toList(),
		);

DeviceView _door(String id, String name, {bool? open, bool online = true}) {
	final door = _Door();
	final contact = _Contact();

	when(() => contact.hasDetected).thenReturn(open != null);
	when(() => contact.detected).thenReturn(open ?? false);
	when(() => door.id).thenReturn(id);
	when(() => door.name).thenReturn(name);
	when(() => door.isOnline).thenReturn(online);
	when(() => door.category).thenReturn(DevicesModuleDeviceCategory.door);
	when(() => door.channels).thenReturn([contact]);

	return door;
}

/// A tab of the Security view, by its icon.
Finder _tab(IconData icon) =>
		find.descendant(of: find.byType(SecurityTabBar), matching: find.byIcon(icon));

void main() {
	setUpAll(() => registerFallbackValue(DevicesModuleDeviceCategory.door));

	group('SecurityAlarmLook', () {
		test('armed: ok and solid, with the entry points under it', () {
			final look = SecurityAlarmLook.of(
				_status(armed: ArmedState.armedHome),
				_l10n,
				entryPoints: _points(const [
					EntryPointData(deviceId: 'a', name: 'A', isOpen: false),
					EntryPointData(deviceId: 'b', name: 'B', isOpen: false),
				]),
			);

			expect(look.tone, AppStatus.ok);
			expect(look.style, SecurityRingStyle.solid);
			expect(look.label, 'Armed home');
			expect(look.detail, _l10n.security_ring_points_closed(2));
			expect(look.pulse, isFalse);
		});

		test('disarmed: calm and outlined, and says how many points are open', () {
			final look = SecurityAlarmLook.of(
				_status(armed: ArmedState.disarmed),
				_l10n,
				entryPoints: _points(const [
					EntryPointData(deviceId: 'a', name: 'A', isOpen: true),
				]),
			);

			expect(look.tone, AppStatus.info);
			expect(look.calm, isTrue);
			expect(look.style, SecurityRingStyle.outlined);
			expect(look.detail, _l10n.security_ring_points_open(1));
		});

		test('unknown arming state: dashed, No data', () {
			final look = SecurityAlarmLook.of(_status(), _l10n);

			expect(look.style, SecurityRingStyle.dashed);
			expect(look.label, 'No data');
		});

		test('triggered: danger, solid, pulsing, the top alert under it', () {
			final look = SecurityAlarmLook.of(
				_status(
					armed: ArmedState.armedAway,
					alarm: AlarmState.triggered,
					alerts: [_alert('a')],
				),
				_l10n,
			);

			expect(look.tone, AppStatus.danger);
			expect(look.style, SecurityRingStyle.solid);
			expect(look.label, 'Alarm');
			expect(look.pulse, isTrue);
			expect(look.detail, isNotNull);
		});

		test('a warning alert on an armed system turns the ring warning and outlined', () {
			final look = SecurityAlarmLook.of(
				_status(
					armed: ArmedState.armedAway,
					alerts: [_alert('w', severity: Severity.warning)],
				),
				_l10n,
			);

			expect(look.tone, AppStatus.warning);
			expect(look.style, SecurityRingStyle.outlined);
			expect(look.label, 'Armed away');
		});
	});

	group('SecurityAlarmLook from the reported status', () {
		test('a critical status with no alert in the list turns the ring danger', () {
			const status = SecurityStatusModel(
				armedState: ArmedState.armedHome,
				alarmState: AlarmState.idle,
				highestSeverity: Severity.info,
				activeAlertsCount: 0,
				hasCriticalAlert: true,
				activeAlerts: [],
			);
			final look = SecurityAlarmLook.of(status, _l10n);

			expect(look.tone, AppStatus.danger);
			expect(look.style, SecurityRingStyle.outlined);
			expect(look.label, 'Armed home');
			expect(look.detail, _l10n.security_overlay_default_title);
		});

		test('the highest severity counts when the list has none of it', () {
			const status = SecurityStatusModel(
				armedState: ArmedState.disarmed,
				highestSeverity: Severity.warning,
				activeAlertsCount: 0,
				hasCriticalAlert: false,
				activeAlerts: [],
			);

			expect(SecurityAlarmLook.of(status, _l10n).tone, AppStatus.warning);
		});
	});

	group('SecurityAlarmLook during the entry delay', () {
		test('a critical condition keeps the ring danger, with the entry delay label', () {
			final look = SecurityAlarmLook.of(
				_status(armed: ArmedState.armedAway, alarm: AlarmState.pending, alerts: [_alert('a')]),
				_l10n,
			);

			expect(look.tone, AppStatus.danger);
			expect(look.label, _l10n.security_ring_entry_delay);
		});

		test('otherwise the ring is warning', () {
			final look = SecurityAlarmLook.of(
				_status(
					armed: ArmedState.armedAway,
					alarm: AlarmState.pending,
					alerts: [_alert('w', severity: Severity.warning)],
				),
				_l10n,
			);

			expect(look.tone, AppStatus.warning);
			expect(look.label, _l10n.security_ring_entry_delay);
		});
	});

	testWidgets('an entry point keeps its status word inside a narrow cell with large text', (tester) async {
		locator.registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2));
		locator.registerSingleton<ScreenService>(
			ScreenService(screenWidth: 1600, screenHeight: 960, pixelRatio: 2),
			dispose: (s) => s.dispose(),
		);
		addTearDown(locator.reset);

		await tester.pumpWidget(
			MaterialApp(
				theme: AppTheme.lightTheme,
				localizationsDelegates: AppLocalizations.localizationsDelegates,
				supportedLocales: AppLocalizations.supportedLocales,
				home: MediaQuery(
					data: const MediaQueryData(textScaler: TextScaler.linear(3)),
					child: Scaffold(
						body: Align(
							alignment: Alignment.topLeft,
							child: SizedBox(
								width: 150,
								child: EntryPointButton(
									point: const EntryPointData(deviceId: 'a', name: 'Front door'),
									sizeClass: ScreenSizeClass.regular,
									onTap: () {},
								),
							),
						),
					),
				),
			),
		);

		expect(tester.takeException(), isNull);
		expect(find.text(_l10n.security_point_no_data), findsOneWidget);
	});

	group('buildEntryPointsSummary', () {
		test('an offline contact is unknown, so the points are not all closed', () {
			final devices = _Devices();
			final doors = [
				_door('d1', 'Front door', open: false),
				_door('d2', 'Back door', open: false, online: false),
				_door('d3', 'Patio door', open: true, online: false),
			];
			when(() => devices.getDevicesByCategory(DevicesModuleDeviceCategory.door)).thenReturn(doors);
			when(() => devices.getDevicesByCategory(DevicesModuleDeviceCategory.sensor)).thenReturn(const []);

			final summary = buildEntryPointsSummary(devices);

			expect(summary.closedCount, 1);
			expect(summary.openCount, 0);
			expect(summary.unknownCount, 2);
			expect(summary.openItems, isEmpty);
			expect(summary.allClosed, isFalse);
			expect(
				SecurityAlarmLook.of(_status(armed: ArmedState.armedHome), _l10n, entryPoints: summary).detail,
				isNull,
			);
		});
	});

	group('EntryPointStatus', () {
		test('maps offline, open, no data, locked and closed', () {
			expect(
				EntryPointStatus.of(const EntryPointData(deviceId: 'a', name: 'A', isOpen: true, isOnline: false)),
				EntryPointStatus.offline,
			);
			expect(EntryPointStatus.of(const EntryPointData(deviceId: 'a', name: 'A', isOpen: true)), EntryPointStatus.open);
			expect(EntryPointStatus.of(const EntryPointData(deviceId: 'a', name: 'A')), EntryPointStatus.noData);
			expect(
				EntryPointStatus.of(const EntryPointData(deviceId: 'a', name: 'A', isOpen: false, isLocked: true)),
				EntryPointStatus.locked,
			);
			expect(
				EntryPointStatus.of(const EntryPointData(deviceId: 'a', name: 'A', isOpen: false, isLocked: false)),
				EntryPointStatus.closed,
			);
		});

		test('a locked door is Locked before its contact reports', () {
			expect(
				EntryPointStatus.of(const EntryPointData(deviceId: 'a', name: 'A', isLocked: true)),
				EntryPointStatus.locked,
			);
			expect(
				EntryPointStatus.of(const EntryPointData(deviceId: 'a', name: 'A', isLocked: false)),
				EntryPointStatus.noData,
			);
		});

		test('sorts what needs attention first, then by name', () {
			final sorted = sortedEntryPoints(const [
				EntryPointData(deviceId: '1', name: 'Back', isOpen: false),
				EntryPointData(deviceId: '2', name: 'Patio', isOpen: true),
				EntryPointData(deviceId: '3', name: 'Garage', isOpen: false, isOnline: false),
				EntryPointData(deviceId: '4', name: 'Attic', isOpen: false),
				EntryPointData(deviceId: '5', name: 'Kitchen'),
			]);

			expect(sorted.map((point) => point.name), ['Patio', 'Garage', 'Kitchen', 'Attic', 'Back']);
		});
	});

	group('SecurityScreen', () {
		late _Devices devices;
		late _Events events;
		late SecurityOverlayController controller;
		late BottomNavModeNotifier modes;

		setUp(() {
			devices = _Devices();
			events = _Events();
			controller = SecurityOverlayController();
			modes = BottomNavModeNotifier();

			when(() => devices.getDevicesByCategory(any())).thenReturn(const []);
			when(() => devices.getDevice(any())).thenReturn(null);

			locator.registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2));
		});

		tearDown(() async {
			controller.dispose();
			modes.dispose();
			await locator.reset();
		});

		Future<void> mount(
			WidgetTester tester,
			Size size, {
			bool reduceMotion = false,
			SecurityTab? initialTab,
		}) async {
			// One design px is one logical px at DPR 2 and density 1.0.
			locator.registerSingleton<ScreenService>(
				ScreenService(screenWidth: size.width * 2, screenHeight: size.height * 2, pixelRatio: 2),
				dispose: (s) => s.dispose(),
			);
			tester.view.physicalSize = size * 2;
			tester.view.devicePixelRatio = 2;
			addTearDown(tester.view.resetPhysicalSize);
			addTearDown(tester.view.resetDevicePixelRatio);

			await tester.pumpWidget(
				MultiProvider(
					providers: [
						ChangeNotifierProvider<SecurityOverlayController>.value(value: controller),
						ChangeNotifierProvider<DevicesService>.value(value: devices),
						ChangeNotifierProvider<SecurityEventsRepository>.value(value: events),
						ChangeNotifierProvider<BottomNavModeNotifier>.value(value: modes),
					],
					child: MaterialApp(
						theme: AppTheme.lightTheme,
						localizationsDelegates: AppLocalizations.localizationsDelegates,
						supportedLocales: AppLocalizations.supportedLocales,
						builder: (context, child) => MediaQuery(
							data: MediaQuery.of(context).copyWith(disableAnimations: reduceMotion),
							child: child!,
						),
						home: SecurityScreen(embedded: true, initialTab: initialTab),
					),
				),
			);
			await tester.pump();
		}

		testWidgets('shows the alarm card and the Alerts tab first; no Entry points tab without points', (tester) async {
			controller.updateStatus(_status(armed: ArmedState.disarmed));
			await mount(tester, const Size(800, 480));

			expect(find.byType(SecurityAlarmCard), findsOneWidget);
			expect(find.text('Disarmed'), findsWidgets);
			expect(find.text(_l10n.security_tab_entry_points), findsNothing);
			expect(find.text(_l10n.security_alerts_empty_title), findsOneWidget);
			expect(tester.takeException(), isNull);
		});

		testWidgets('the Entry points tab lists the points with their status; a tap selects it', (tester) async {
			final doors = [
				_door('d1', 'Front door', open: false),
				_door('d2', 'Patio door', open: true),
				_door('d3', 'Garage door', open: false, online: false),
			];
			when(() => devices.getDevicesByCategory(DevicesModuleDeviceCategory.door)).thenReturn(doors);
			controller.updateStatus(_status(armed: ArmedState.armedHome));
			await mount(tester, const Size(800, 480));

			await tester.tap(find.text(_l10n.security_tab_entry_points));
			await tester.pump();

			expect(find.byType(EntryPointButton), findsNWidgets(3));
			expect(find.text('Patio door'), findsOneWidget);
			expect(find.text(_l10n.security_point_open), findsOneWidget);
			expect(find.text(_l10n.security_point_offline), findsOneWidget);
			expect(find.text(_l10n.security_point_closed), findsOneWidget);
			// The open point comes first.
			expect(
				tester.getTopLeft(find.text('Patio door')).dy,
				lessThanOrEqualTo(tester.getTopLeft(find.text('Front door')).dy),
			);
		});

		group('cameras', () {
			late FakeCameras cameras;
			late FakeSnapshots snapshots;

			setUp(() {
				cameras = FakeCameras();
				snapshots = FakeSnapshots();
				locator
					..registerSingleton<CamerasRepository>(cameras)
					..registerSingleton<CameraSnapshotService>(snapshots);
				controller.updateStatus(_status(armed: ArmedState.disarmed));
			});

			void install(List<DeviceView> list) => when(
						() => devices.getDevicesByCategory(DevicesModuleDeviceCategory.camera),
					).thenReturn(list);

			final yard = fixtures.device(DevicesModuleDeviceCategory.camera, const [], name: 'Yard');

			testWidgets('no tab without a camera', (tester) async {
				await mount(tester, const Size(800, 480));

				expect(_tab(MdiIcons.cctv), findsNothing);
				expect(cameras.listed, 0);
			});

			testWidgets('the tab comes after Entry points; Alerts stays the first one shown', (tester) async {
				final doors = [_door('d1', 'Front door', open: false)];
				when(() => devices.getDevicesByCategory(DevicesModuleDeviceCategory.door)).thenReturn(doors);
				install([yard]);
				await mount(tester, const Size(1280, 800));

				expect(find.text(_l10n.security_alerts_empty_title), findsOneWidget);
				expect(find.byType(CameraGrid), findsNothing);
				expect(snapshots.requests, isEmpty);
				final left = [
					for (final icon in [MdiIcons.doorOpen, MdiIcons.cctv, MdiIcons.alertOutline, MdiIcons.history])
						tester.getTopLeft(_tab(icon)).dx,
				];
				expect(left, [...left]..sort());

				await tester.tap(_tab(MdiIcons.cctv));
				await tester.pump();

				expect(find.byType(CameraTile), findsOneWidget);
				expect(find.text('Yard'), findsOneWidget);
				expect(cameras.listed, 1);

				// Another tap on the open tab loads nothing.
				await tester.tap(_tab(MdiIcons.cctv));
				await tester.pump();
				expect(cameras.listed, 1);
				await tester.pumpWidget(const SizedBox());
			});

			testWidgets('Alerts shows when the last camera goes while its tab is open', (tester) async {
				install([yard]);
				await mount(tester, const Size(800, 480), initialTab: SecurityTab.cameras);
				expect(find.byType(CameraTile), findsOneWidget);
				expect(cameras.listed, 1);

				install(const []);
				devices.changed();
				await tester.pump();

				expect(find.byType(CameraGrid), findsNothing);
				expect(_tab(MdiIcons.cctv), findsNothing);
				expect(find.text(_l10n.security_alerts_empty_title), findsOneWidget);

				// When one is back, the grid is too, and what it can show is loaded again.
				install([yard]);
				devices.changed();
				await tester.pump();
				expect(find.byType(CameraTile), findsOneWidget);
				expect(cameras.listed, 2);
				await tester.pumpWidget(const SizedBox());
			});

			testWidgets('opened on its cameras, the square shows them and not the alarm card', (tester) async {
				install([yard]);
				await mount(tester, const Size(240, 240), initialTab: SecurityTab.cameras);

				expect(find.byType(SecurityAlarmCard), findsNothing);
				expect(find.byType(CameraTile), findsOneWidget);
				expect(tester.takeException(), isNull);

				await tester.tap(find.bySemanticsLabel(_l10n.security_back_to_alarm));
				await tester.pump();
				expect(find.byType(SecurityAlarmCard), findsOneWidget);

				// Back on the list, they are loaded again.
				await tester.tap(_tab(MdiIcons.cctv));
				await tester.pump();
				expect(cameras.listed, 2);
				await tester.pumpWidget(const SizedBox());
			});

			testWidgets('a tile opens its device', (tester) async {
				locator.registerSingleton<DevicesService>(devices);
				locator.registerSingleton<DeviceControlStateService>(
					DeviceControlStateService(),
					dispose: (s) => s.dispose(),
				);
				install([yard]);
				when(() => devices.getDevice(any())).thenReturn(yard);
				await mount(tester, const Size(800, 480), initialTab: SecurityTab.cameras);

				await tester.tap(find.byType(CameraTile));
				await tester.pump();
				await tester.pump(const Duration(seconds: 1));
				expect(find.byType(DeviceDetailPage), findsOneWidget);
				expect(tester.takeException(), isNull);
				await tester.pumpWidget(const SizedBox());
			});

			for (final size in const [Size(240, 240), Size(208, 400), Size(320, 480), Size(480, 320), Size(1280, 800), Size(800, 1280)]) {
				testWidgets('four tabs and the grid fit ${size.width.toInt()}x${size.height.toInt()}', (tester) async {
					final doors = [_door('d1', 'Front door', open: false)];
					when(() => devices.getDevicesByCategory(DevicesModuleDeviceCategory.door)).thenReturn(doors);
					install([yard]);
					await mount(tester, size, initialTab: SecurityTab.cameras);
					await decode(tester);

					expect(tester.takeException(), isNull);
					expect(tester.getSize(find.byType(CameraTile)).height, greaterThan(60));
					await tester.pumpWidget(const SizedBox());
				});
			}
		});

		testWidgets('a summary offers only the addressable acknowledgement', (tester) async {
			controller.updateStatus(_status(
				armed: ArmedState.armedAway,
				alerts: [_alert('snapshot:time:0')],
			));
			await mount(tester, const Size(800, 480));
			expect(find.text(_l10n.security_acknowledge), findsNothing);
			expect(find.text(_l10n.security_acknowledge_all), findsOneWidget);
		});

		testWidgets('acknowledges one alert, and all of them', (tester) async {
			controller.updateStatus(_status(
				armed: ArmedState.armedAway,
				alerts: [_alert('a'), _alert('b', severity: Severity.warning, type: SecurityAlertType.smoke)],
			));
			await mount(tester, const Size(800, 480));

			expect(find.text(_l10n.security_acknowledge), findsNWidgets(2));
			expect(find.text(_l10n.security_acknowledge_all), findsOneWidget);

			await tester.tap(find.text(_l10n.security_acknowledge).first);
			await tester.pump();

			expect(find.text(_l10n.security_acknowledged), findsOneWidget);

			await tester.tap(find.text(_l10n.security_acknowledge_all));
			await tester.pump();

			expect(find.text(_l10n.security_acknowledged), findsNWidgets(2));
			expect(find.text(_l10n.security_acknowledge_all), findsNothing);
		});

		testWidgets('Events load once on first use after scoped startup', (tester) async {
			events.current = SecurityEventsState.initial;
			await mount(tester, const Size(800, 480));
			expect(events.limits, isEmpty);

			await tester.tap(_tab(MdiIcons.history));
			await tester.pump();
			expect(events.limits, [10]);
			await tester.tap(_tab(MdiIcons.history));
			await tester.pump();
			expect(events.limits, [10]);

			events.current = SecurityEventsState.loaded;
			events.notifyListeners();
			await tester.pump();
			expect(find.text(_l10n.security_events_empty_title), findsOneWidget);
			await tester.tap(_tab(MdiIcons.alertOutline));
			await tester.pump();
			await tester.tap(_tab(MdiIcons.history));
			await tester.pump();
			expect(events.limits, [10]);
		});

		testWidgets('opening directly on Events also requests history', (tester) async {
			events.current = SecurityEventsState.initial;
			await mount(tester, const Size(240, 240), initialTab: SecurityTab.events);
			expect(events.limits, [10]);
			expect(tester.takeException(), isNull);
		});

		testWidgets('Events: failed state retries, loaded events list, refresh in the header', (tester) async {
			controller.updateStatus(_status(armed: ArmedState.disarmed));
			events.current = SecurityEventsState.error;
			await mount(tester, const Size(800, 480));

			expect(find.bySemanticsLabel(_l10n.security_events_refresh), findsNothing);

			await tester.tap(find.text(_l10n.security_tab_events));
			await tester.pump();

			expect(find.text(_l10n.security_list_failed_title), findsOneWidget);

			await tester.tap(find.text(_l10n.action_retry));
			expect(events.limits, [10]);

			events
				..current = SecurityEventsState.loaded
				..items = [
					SecurityEventModel(
						id: 'e1',
						timestamp: DateTime.now(),
						eventType: SecurityEventType.armedStateChanged,
					),
				];
			events.notifyListeners();
			await tester.pump();

			expect(find.byKey(const ValueKey('event-e1')), findsOneWidget);

			await tester.tap(find.bySemanticsLabel(_l10n.security_events_refresh));
			expect(events.limits, [10, 10]);
		});

		testWidgets('the square shows the card and the tabs; a tab swaps in its list and the shield brings the card back', (tester) async {
			controller.updateStatus(_status(armed: ArmedState.armedHome));
			await mount(tester, const Size(240, 240));

			expect(find.byType(SecurityAlarmCard), findsOneWidget);
			expect(find.byType(SecurityTabBar), findsOneWidget);
			expect(tester.takeException(), isNull);

			await tester.tap(_tab(MdiIcons.alertOutline));
			await tester.pump();

			expect(find.byType(SecurityAlarmCard), findsNothing);
			expect(find.text(_l10n.security_alerts_empty_title), findsOneWidget);

			await tester.tap(find.bySemanticsLabel(_l10n.security_back_to_alarm));
			await tester.pump();

			expect(find.byType(SecurityAlarmCard), findsOneWidget);
			expect(tester.takeException(), isNull);
		});

		for (final size in const [Size(208, 400), Size(320, 480), Size(480, 320), Size(1280, 800), Size(800, 1280)]) {
			testWidgets('lays out without overflow at ${size.width.toInt()}x${size.height.toInt()}', (tester) async {
				final doors = [
					_door('d1', 'Front door with a long name', open: true),
					_door('d2', 'Patio door', open: false),
				];
				when(() => devices.getDevicesByCategory(DevicesModuleDeviceCategory.door)).thenReturn(doors);
				controller.updateStatus(_status(
					armed: ArmedState.armedAway,
					alerts: [_alert('a', severity: Severity.warning)],
				));
				await mount(tester, size);

				expect(tester.takeException(), isNull);

				for (final icon in [MdiIcons.doorOpen, MdiIcons.alertOutline, MdiIcons.history]) {
					await tester.tap(_tab(icon));
					await tester.pump();

					expect(tester.takeException(), isNull);
				}

				expect(tester.takeException(), isNull);
			});
		}

		testWidgets('the ring pulses while the alarm sounds, and holds still with reduced motion', (tester) async {
			controller.updateStatus(_status(
				armed: ArmedState.armedAway,
				alarm: AlarmState.triggered,
				alerts: [_alert('a')],
			));
			await mount(tester, const Size(800, 480));
			expect(tester.hasRunningAnimations, isTrue);

			await tester.pumpWidget(const SizedBox());
			await locator.reset();
			locator.registerSingleton<VisualDensityService>(VisualDensityService(pixelRatio: 2));

			await mount(tester, const Size(800, 480), reduceMotion: true);
			expect(tester.hasRunningAnimations, isFalse);
		});
	});
}
