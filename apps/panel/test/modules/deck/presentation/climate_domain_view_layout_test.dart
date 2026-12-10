import 'dart:async';

import 'package:dio/dio.dart';
import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_climate_target_device_category.dart';
import 'package:fastybird_smart_panel/api/models/spaces_module_data_climate_target_role.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/socket.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/app_switch.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/hero_card.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/core/widgets/universal_tile.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/deck/models/deck_item.dart';
import 'package:fastybird_smart_panel/modules/deck/services/bottom_nav_mode_notifier.dart';
import 'package:fastybird_smart_panel/modules/deck/types/deck_page_activated_event.dart';
import 'package:fastybird_smart_panel/modules/deck/types/domain_type.dart';
import 'package:fastybird_smart_panel/modules/devices/models/control_state.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/types/control_ui_state.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/intent_overlay_service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/fan.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/fan.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/view.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/locked.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/on.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/intents/repositories/intents.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/climate_state/climate_state.dart'
    as climate_state;
import 'package:fastybird_smart_panel/plugins/spaces-home-control/models/climate_targets/climate_target.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/presentation/domain_pages/climate_domain_view.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/services/spaces_service.dart';
import 'package:fastybird_smart_panel/plugins/spaces-home-control/views/climate_targets/view.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';
import 'package:provider/provider.dart';

class _Spaces extends Mock implements SpacesService {}

class _Devices extends Mock implements DevicesService {}

class _Thermostat extends Mock implements DeviceView {}

class _Display extends Mock implements DisplayRepository {}

class _Config extends Mock implements ConfigModuleService {}

class _Fan extends Mock implements FanDeviceView {}

class _FanChannel extends Mock implements FanChannelView {}

class _OnProp extends Mock implements OnChannelPropertyView {}

class _Socket extends Mock implements SocketService {}

class _ThermostatView extends Mock implements ThermostatDeviceView {}

class _Intents extends Mock implements IntentsRepository {}

const _room = '00000000-0000-4000-8000-000000000001';
const _thermostat = '00000000-0000-4000-8000-000000000050';
const _item = DomainViewItem(
  id: 'climate',
  domainType: DomainType.climate,
  roomId: _room,
  title: 'Climate',
  deviceCount: 1,
);

/// One thermostat heating to 22.0; the room reads 21.4 and 46 %.
final _state = climate_state.ClimateStateModel.fromJson({
  'has_climate': true,
  'mode': 'heat',
  'current_temperature': 21.4,
  'current_humidity': 46,
  'heating_setpoint': 22.0,
  'min_setpoint': 16,
  'max_setpoint': 28,
  'supports_heating': true,
  'is_heating': true,
}, spaceId: _room);

void main() {
  late _Spaces spaces;
  late _Devices devices;
  late BottomNavModeNotifier modes;
  late EventBus bus;

  setUp(() {
    spaces = _Spaces();
    devices = _Devices();
    modes = BottomNavModeNotifier();
    bus = EventBus(sync: true);
    when(() => spaces.addListener(any())).thenReturn(null);
    when(() => spaces.removeListener(any())).thenReturn(null);
    when(() => devices.addListener(any())).thenReturn(null);
    when(() => devices.removeListener(any())).thenReturn(null);
    when(() => spaces.getSpace(any())).thenReturn(null);
    when(() => devices.devicesList).thenReturn(const []);
    when(() => spaces.getClimateTargetsForSpace(_room)).thenReturn([
      ClimateTargetView(
        model: ClimateTargetModel(
          deviceId: _thermostat,
          deviceName: 'Thermostat',
          deviceCategory:
              SpacesModuleDataClimateTargetDeviceCategory.thermostat,
          priority: 0,
          hasTemperature: true,
          hasHumidity: true,
          hasAirQuality: false,
          hasAirParticulate: false,
          hasCarbonDioxide: false,
          hasVolatileOrganicCompounds: false,
          hasPressure: false,
          hasMode: true,
          role: SpacesModuleDataClimateTargetRole.heatingOnly,
          spaceId: _room,
        ),
      ),
    ]);
    final thermostat = _Thermostat();
    when(() => thermostat.id).thenReturn(_thermostat);
    when(() => thermostat.name).thenReturn('Thermostat');
    when(() => thermostat.isOnline).thenReturn(true);
    when(
      () => thermostat.category,
    ).thenReturn(DevicesModuleDeviceCategory.thermostat);
    when(() => devices.getDevice(_thermostat)).thenReturn(thermostat);
    when(() => spaces.getClimateState(_room)).thenReturn(_state);
    when(() => spaces.fetchClimateState(_room)).thenAnswer((_) async => _state);
    when(
      () => spaces.fetchClimateTargetsForSpace(_room),
    ).thenAnswer((_) async {});

    final display = _Display();
    when(() => display.display).thenReturn(null);
    when(() => display.addListener(any())).thenReturn(null);
    when(() => display.removeListener(any())).thenReturn(null);
    locator.registerSingleton<DisplayRepository>(display);
    locator.registerSingleton<ConfigModuleService>(_Config());
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
    locator.registerSingleton<SpacesService>(spaces);
    locator.registerSingleton<DevicesService>(devices);
    locator.registerSingleton<BottomNavModeNotifier>(modes);
    locator.registerSingleton<EventBus>(bus);
  });

  tearDown(() async {
    Toast.dismiss();
    bus.destroy();
    modes.dispose();
    await locator.reset();
  });

  /// Mounts the view on a [canvas] screen, in the [view] the deck's dock or
  /// bar leaves it.
  Future<void> mountAt(
    WidgetTester tester,
    Size canvas,
    Size view, {
    double textScale = 1,
    ValueListenable<bool>? page,
  }) async {
    // One design px is one logical px at DPR 2 and density 1.0.
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: canvas.width * 2,
        screenHeight: canvas.height * 2,
        pixelRatio: 2,
      ),
      dispose: (s) => s.dispose(),
    );
    tester.view.physicalSize = canvas * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<DevicesService>.value(value: devices),
          ChangeNotifierProvider<BottomNavModeNotifier>.value(value: modes),
        ],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          locale: const Locale('en'),
          home: Builder(
            builder: (context) => MediaQuery(
              data: MediaQuery.of(
                context,
              ).copyWith(textScaler: TextScaler.linear(textScale)),
              child: Align(
                alignment: Alignment.topRight,
                child: SizedBox.fromSize(
                  size: view,
                  // The deck drops the page while its navigator stays.
                  child: page == null
                      ? const ClimateDomainViewPage(viewItem: _item)
                      : ValueListenableBuilder<bool>(
                          valueListenable: page,
                          builder: (context, shown, _) => shown
                              ? const ClimateDomainViewPage(viewItem: _item)
                              : const SizedBox.shrink(),
                        ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    bus.fire(DeckPageActivatedEvent(itemId: _item.id, item: _item));
    await tester.pumpAndSettle();
  }

  Future<void> unmount(WidgetTester tester) async {
    Toast.dismiss();
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 3));
  }

  testWidgets('the square reaches the room sensors from the header', (
    tester,
  ) async {
    // 240 × 240 less the 40 px bar.
    await mountAt(tester, const Size(240, 240), const Size(240, 200));
    expect(tester.takeException(), isNull);
    // The square keeps the hero alone: no sensor tiles.
    expect(
      find.byKey(const ValueKey('climate-sensor-state_humidity')),
      findsNothing,
    );

    await tester.tap(find.byKey(const ValueKey('climate-sensors-button')));
    await tester.pumpAndSettle();
    expect(find.text('Sensors'), findsOneWidget);
    for (final id in ['state_temp', 'state_humidity']) {
      expect(
        find.byKey(ValueKey('climate-sensors-row-$id')),
        findsOneWidget,
        reason: id,
      );
    }
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('climate-sensors-row-state_humidity')),
        matching: find.textContaining('46'),
      ),
      findsOneWidget,
    );
    await unmount(tester);
  });

  testWidgets('Compact landscape opens the single thermostat from the '
      'header', (tester) async {
    // XS less the 44 px dock: the hero has no badge here.
    await mountAt(tester, const Size(400, 240), const Size(356, 240));
    expect(tester.takeException(), isNull);
    expect(find.byKey(const ValueKey('climate-hero-badge')), findsNothing);
    expect(find.byKey(const ValueKey('climate-device-button')), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('a near-square portrait canvas opens the single thermostat '
      'from the header', (tester) async {
    // 240 × 260 is square by the size system although taller than wide.
    await mountAt(tester, const Size(240, 260), const Size(240, 220));
    expect(tester.takeException(), isNull);
    expect(find.byKey(const ValueKey('climate-device-button')), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('a withheld room reading shows a dash, not a fallback '
      'temperature', (tester) async {
    final withheld = climate_state.ClimateStateModel.fromJson({
      'has_climate': true,
      'mode': 'heat',
      'heating_setpoint': 22.0,
      'min_setpoint': 16,
      'max_setpoint': 28,
      'supports_heating': true,
      'is_heating': true,
    }, spaceId: _room);
    when(() => spaces.getClimateState(_room)).thenReturn(withheld);
    when(
      () => spaces.fetchClimateState(_room),
    ).thenAnswer((_) async => withheld);
    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final hero = find.byKey(const ValueKey('climate-hero'));
    expect(
      find.descendant(of: hero, matching: find.textContaining('Now —')),
      findsOneWidget,
    );
    expect(
      find.descendant(of: hero, matching: find.textContaining('21')),
      findsNothing,
    );
    await unmount(tester);
  });

  /// One auxiliary fan, off, whose power goes through the real
  /// [DeviceControlStateService].
  void auxiliaryFan() {
    registerFallbackValue(<PropertyCommandItem>[]);
    locator.registerSingleton<DeviceControlStateService>(
      DeviceControlStateService(),
    );
    const fanId = '00000000-0000-4000-8000-000000000060';
    when(() => spaces.getClimateTargetsForSpace(_room)).thenReturn([
      ClimateTargetView(
        model: ClimateTargetModel(
          deviceId: fanId,
          deviceName: 'Fan',
          deviceCategory: SpacesModuleDataClimateTargetDeviceCategory.fan,
          priority: 0,
          hasTemperature: false,
          hasHumidity: false,
          hasAirQuality: false,
          hasAirParticulate: false,
          hasCarbonDioxide: false,
          hasVolatileOrganicCompounds: false,
          hasPressure: false,
          hasMode: false,
          role: SpacesModuleDataClimateTargetRole.auxiliary,
          spaceId: _room,
        ),
      ),
    ]);
    final fan = _Fan();
    final channel = _FanChannel();
    final onProp = _OnProp();
    when(() => fan.id).thenReturn(fanId);
    when(() => fan.name).thenReturn('Fan');
    when(() => fan.isOnline).thenReturn(true);
    when(() => fan.category).thenReturn(DevicesModuleDeviceCategory.fan);
    when(() => fan.fanChannel).thenReturn(channel);
    when(() => fan.isOn).thenReturn(false);
    when(() => channel.id).thenReturn('fan-channel');
    when(() => channel.on).thenReturn(false);
    when(() => channel.onProp).thenReturn(onProp);
    when(() => onProp.id).thenReturn('fan-on');
    when(() => devices.getDevice(fanId)).thenReturn(fan);
  }

  testWidgets('an auxiliary switch and the on-count show the pending power, '
      'and a rejection puts them back', (tester) async {
    auxiliaryFan();
    final command = Completer<bool>();
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((_) => command.future);

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final power = find.byType(AppSwitch);
    expect(tester.widget<AppSwitch>(power).value, isFalse);
    expect(find.text('0 of 1 on'), findsOneWidget);

    await tester.tap(power);
    await tester.pump();
    // The command is in flight: both read the requested power.
    expect(tester.widget<AppSwitch>(power).value, isTrue);
    expect(find.text('1 of 1 on'), findsOneWidget);

    command.complete(false);
    await tester.pumpAndSettle();
    expect(tester.widget<AppSwitch>(power).value, isFalse);
    expect(find.text('0 of 1 on'), findsOneWidget);
    await unmount(tester);
  });

  testWidgets('rapid auxiliary taps reach the device one at a time and end '
      'on the latest, and an older completion leaves its pending power '
      'alone', (tester) async {
    auxiliaryFan();
    final commands = <Completer<bool>>[];
    final sent = <Object?>[];
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((invocation) {
      final properties =
          invocation.namedArguments[#properties] as List<PropertyCommandItem>;
      sent.add(properties.single.value);
      final command = Completer<bool>();
      commands.add(command);
      return command.future;
    });

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final power = find.byType(AppSwitch);
    // On, off, on: only the first goes out while it is in flight.
    for (var i = 0; i < 3; i++) {
      await tester.tap(power);
      await tester.pump();
    }
    expect(sent, [true]);
    expect(tester.widget<AppSwitch>(power).value, isTrue);

    // The first is rejected, but it is not the latest tap. The replaced
    // Off is skipped and the latest On goes out after it.
    commands[0].complete(false);
    await tester.pump();
    await tester.pump();
    expect(sent, [true, true]);
    expect(tester.widget<AppSwitch>(power).value, isTrue);
    expect(find.text('1 of 1 on'), findsOneWidget);

    commands[1].complete(true);
    await unmount(tester);
  });

  testWidgets('an auxiliary command that ends after the page is gone still '
      'finishes its shared pending power', (tester) async {
    auxiliaryFan();
    final commands = <Completer<bool>>[];
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((_) {
      final command = Completer<bool>();
      commands.add(command);
      return command.future;
    });
    final controlState = locator<DeviceControlStateService>();
    DeviceControlState? fanState() => controlState.getState(
      '00000000-0000-4000-8000-000000000060',
      'fan-channel',
      'fan-on',
    );

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    await tester.tap(find.byType(AppSwitch));
    await tester.pump();
    expect(fanState()?.state, DeviceControlUIState.pending);

    // The page goes while the command is in flight; the accepted command
    // still moves the shared state on to settling.
    Toast.dismiss();
    await tester.pumpWidget(const SizedBox.shrink());
    commands.single.complete(true);
    await tester.pump();
    expect(fanState()?.state, DeviceControlUIState.settling);
    await tester.pump(const Duration(seconds: 3));
  });

  testWidgets('an auxiliary command rejected after the page is gone clears '
      'its shared pending power', (tester) async {
    auxiliaryFan();
    final command = Completer<bool>();
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((_) => command.future);
    final controlState = locator<DeviceControlStateService>();

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    await tester.tap(find.byType(AppSwitch));
    await tester.pump();

    Toast.dismiss();
    await tester.pumpWidget(const SizedBox.shrink());
    command.complete(false);
    await tester.pump();
    expect(
      controlState.getState(
        '00000000-0000-4000-8000-000000000060',
        'fan-channel',
        'fan-on',
      ),
      isNull,
    );
    await tester.pump(const Duration(seconds: 3));
  });

  testWidgets('a reopened page sends an auxiliary tap only after the '
      'earlier page\'s command for that property', (tester) async {
    auxiliaryFan();
    final commands = <Completer<bool>>[];
    final sent = <Object?>[];
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((invocation) {
      final properties =
          invocation.namedArguments[#properties] as List<PropertyCommandItem>;
      sent.add(properties.single.value);
      final command = Completer<bool>();
      commands.add(command);
      return command.future;
    });

    // On goes out, and the page goes while it is in flight.
    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    await tester.tap(find.byType(AppSwitch));
    await tester.pump();
    expect(sent, [true]);
    await unmount(tester);

    // The page opens again and the user taps Off: it waits for On.
    await locator.unregister<ScreenService>();
    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    await tester.tap(find.byType(AppSwitch));
    await tester.pump();
    expect(sent, [true]);

    commands[0].complete(true);
    await tester.pump();
    await tester.pump();
    expect(sent, [true, false]);

    commands[1].complete(true);
    await unmount(tester);
  });

  testWidgets('an accepted auxiliary power the device never reports '
      'falls back when its pending state expires', (tester) async {
    auxiliaryFan();
    final overlays = IntentOverlayService(socketService: _Socket());
    locator.registerSingleton<IntentOverlayService>(overlays);
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((_) async => true);

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final power = find.byType(AppSwitch);
    await tester.tap(power);
    await tester.pump();
    expect(tester.widget<AppSwitch>(power).value, isTrue);
    expect(find.text('1 of 1 on'), findsOneWidget);

    // The fan stays off; the settling window and the overlay run out.
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(tester.widget<AppSwitch>(power).value, isFalse);
    expect(find.text('0 of 1 on'), findsOneWidget);
    await unmount(tester);
    overlays.dispose();
  });

  testWidgets('an accepted auxiliary power the device never reports '
      'falls back when settling ends, though its overlay lives on', (
    tester,
  ) async {
    auxiliaryFan();
    final overlays = IntentOverlayService(socketService: _Socket());
    locator.registerSingleton<IntentOverlayService>(overlays);
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((_) async => true);

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final power = find.byType(AppSwitch);
    await tester.tap(power);
    await tester.pump();
    expect(tester.widget<AppSwitch>(power).value, isTrue);

    // The 800 ms settling window runs out; the overlay has seconds left.
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(
      overlays.isLocked(
        '00000000-0000-4000-8000-000000000060',
        'fan-channel',
        'fan-on',
      ),
      isTrue,
    );
    expect(tester.widget<AppSwitch>(power).value, isFalse);
    expect(find.text('0 of 1 on'), findsOneWidget);
    await unmount(tester);
    await tester.pump(const Duration(seconds: 6));
    overlays.dispose();
  });

  testWidgets('an auxiliary power that expires during a setpoint drag '
      'falls back once the drag ends', (tester) async {
    final thermostatTarget = spaces.getClimateTargetsForSpace(_room).single;
    auxiliaryFan();
    // A real thermostat as well, so the hero carries the setpoint slider.
    final fanTarget = spaces.getClimateTargetsForSpace(_room).single;
    when(
      () => spaces.getClimateTargetsForSpace(_room),
    ).thenReturn([thermostatTarget, fanTarget]);
    final thermostat = _ThermostatView();
    when(() => thermostat.id).thenReturn(_thermostat);
    // Not a virtual thermostat: the hero carries no comfort rows.
    when(() => thermostat.type).thenReturn('shelly');
    when(() => thermostat.name).thenReturn('Thermostat');
    when(() => thermostat.isOnline).thenReturn(true);
    when(
      () => thermostat.category,
    ).thenReturn(DevicesModuleDeviceCategory.thermostat);
    when(() => thermostat.heaterChannel).thenReturn(null);
    when(() => thermostat.coolerChannel).thenReturn(null);
    when(() => devices.getDevice(_thermostat)).thenReturn(thermostat);
    registerFallbackValue(climate_state.ClimateMode.heat);
    final overlays = IntentOverlayService(socketService: _Socket());
    locator.registerSingleton<IntentOverlayService>(overlays);
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((_) async => true);
    when(
      () => spaces.setSetpoint(any(), any(), mode: any(named: 'mode')),
    ).thenAnswer((_) async => null);

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final auxiliary = find.byKey(const ValueKey('climate-auxiliary-button'));
    final fanTile = find.widgetWithText(UniversalTile, 'Fan');
    Future<void> openAuxiliary() async {
      await tester.tap(auxiliary);
      await tester.pumpAndSettle();
    }

    Future<void> closeAuxiliary() async {
      Navigator.of(tester.element(fanTile)).pop();
      await tester.pumpAndSettle();
    }

    // Turn the fan on from the auxiliary drawer; the device accepts it.
    await openAuxiliary();
    expect(tester.widget<UniversalTile>(fanTile).isActive, isFalse);
    tester.widget<UniversalTile>(fanTile).onIconTap!();
    await tester.pump();
    await closeAuxiliary();
    await openAuxiliary();
    expect(tester.widget<UniversalTile>(fanTile).isActive, isTrue);
    await closeAuxiliary();

    // Keep dragging the setpoint while the settling window and the overlay
    // run out on a fan that stays off.
    final slider = tester.widget<AppSlider>(
      find.byKey(const ValueKey('climate-hero-slider')),
    );
    for (var i = 0; i < 32; i++) {
      slider.onChanged!(i.isEven ? 0.6 : 0.65);
      await tester.pump(const Duration(milliseconds: 200));
    }
    // The drag's debounce ends: the fan reads the device again.
    await tester.pump(const Duration(milliseconds: 400));
    await openAuxiliary();
    expect(tester.widget<UniversalTile>(fanTile).isActive, isFalse);
    await closeAuxiliary();
    await unmount(tester);
    await tester.pump(const Duration(seconds: 6));
    overlays.dispose();
  });

  testWidgets('a rejected auxiliary command rolls back to the device, not to '
      'an earlier tap\'s overlay', (tester) async {
    auxiliaryFan();
    final overlays = IntentOverlayService(socketService: _Socket());
    locator.registerSingleton<IntentOverlayService>(overlays);
    final answers = [true, false];
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
        context: any(named: 'context'),
      ),
    ).thenAnswer((_) async => answers.removeAt(0));

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final power = find.byType(AppSwitch);
    // On is accepted and still settling; its overlay lives on after it.
    await tester.tap(power);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(tester.widget<AppSwitch>(power).value, isTrue);

    // Off is rejected: the fan is still off.
    await tester.tap(power);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(tester.widget<AppSwitch>(power).value, isFalse);
    expect(find.text('0 of 1 on'), findsOneWidget);

    await unmount(tester);
    await tester.pump(const Duration(seconds: 6));
    overlays.dispose();
  });

  testWidgets('a mode command the thermostat never confirms reads Not '
      'confirmed, not Setting', (tester) async {
    registerFallbackValue(climate_state.ClimateMode.off);
    final intents = _Intents();
    VoidCallback? onIntent;
    when(() => intents.addListener(any())).thenAnswer((invocation) {
      onIntent = invocation.positionalArguments.first as VoidCallback;
    });
    when(() => intents.removeListener(any())).thenReturn(null);
    when(() => intents.isSpaceLocked(any())).thenReturn(false);
    locator.registerSingleton<IntentsRepository>(intents);
    when(
      () => spaces.setClimateMode(_room, any()),
    ).thenAnswer((_) async => null);

    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    final navigator = tester.state<NavigatorState>(find.byType(Navigator));
    unawaited(
      navigator.push(
        MaterialPageRoute<void>(
          builder: (context) =>
              Material(child: modes.config!.popupBuilder(context, () {})),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Off'));
    await tester.pump();
    navigator.pop();
    await tester.pumpAndSettle();

    final hero = find.byKey(const ValueKey('climate-hero'));
    expect(
      find.descendant(of: hero, matching: find.text('Setting')),
      findsOneWidget,
    );

    // The intent completes, but the thermostat still reports heat through
    // the whole settling window.
    onIntent!();
    await tester.pump(const Duration(seconds: 4));
    await tester.pump();
    expect(
      find.descendant(of: hero, matching: find.text('Setting')),
      findsNothing,
    );
    expect(
      find.descendant(
        of: hero,
        matching: find.byWidgetPredicate(
          (w) => w is OutcomeIndicator && w.outcome == AppOutcome.notConfirmed,
        ),
      ),
      findsOneWidget,
    );
    await unmount(tester);
  });

  testWidgets('other boards tile the sensors and need no header button', (
    tester,
  ) async {
    // M+ less the 56 px dock.
    await mountAt(tester, const Size(640, 400), const Size(584, 400));
    expect(tester.takeException(), isNull);
    expect(find.byKey(const ValueKey('climate-sensors-button')), findsNothing);
    expect(find.byKey(const ValueKey('climate-device-button')), findsNothing);
    expect(
      find.byKey(const ValueKey('climate-sensor-state_humidity')),
      findsOneWidget,
    );
    await unmount(tester);
  });

  group('comfort of a virtual thermostat', () {
    late List<String> posts;
    late List<String> gets;
    late List<Map<String, dynamic>> writes;
    late Map<String, dynamic> comfort;
    int? refuse;
    var failReads = false;
    late List<VoidCallback> heldPosts;
    var holdPosts = false;

    /// The comfort state, as the thermostat [options] asks for reads it.
    Map<String, dynamic> answer(RequestOptions options) => {
      ...comfort,
      'controller': options.path.split('/')[5],
    };

    setUp(() {
      posts = [];
      gets = [];
      writes = [];
      refuse = null;
      failReads = false;
      heldPosts = [];
      holdPosts = false;
      comfort = {
        'controller': _thermostat,
        'revision': 4,
        'graph_revision': 9,
        'configuration': {
          'heating_range': {'minimum': 5, 'maximum': 30},
          'presets': [
            {
              'preset': 'eco',
              'setpoints': {'heating_setpoint': 18, 'cooling_setpoint': null},
            },
          ],
          'selected_preset': 'eco',
          'user_off': false,
          'temporary_override': {
            'id': 'override-id',
            'status': 'active',
            'preset': null,
            'resolved_setpoints': {
              'heating_setpoint': 22.5,
              'cooling_setpoint': null,
            },
            'expires_at': DateTime.now()
                .toUtc()
                .add(const Duration(hours: 1))
                .toIso8601String(),
          },
        },
        'effective': {'source': 'override', 'heating_setpoint': 22.5},
      };
      when(() => devices.getDevice(_thermostat)).thenReturn(
        ThermostatDeviceView(
          id: _thermostat,
          type: 'virtual',
          name: 'Thermostat',
          channels: const [],
        ),
      );
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost'));
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (options, handler) {
            if (options.method == 'GET') gets.add(options.path);
            if (options.method == 'GET' && failReads) {
              handler.reject(
                DioException(
                  requestOptions: options,
                  type: DioExceptionType.connectionError,
                ),
              );
              return;
            }
            if (options.method == 'POST') {
              posts.add(options.path);
              writes.add(Map<String, dynamic>.from(options.data as Map));
              if (holdPosts) {
                heldPosts.add(
                  () => handler.resolve(
                    Response(
                      requestOptions: options,
                      statusCode: 200,
                      data: {'data': answer(options)},
                    ),
                  ),
                );
                return;
              }
              final status = refuse;
              if (status != null) {
                handler.reject(
                  DioException(
                    requestOptions: options,
                    response: Response(
                      requestOptions: options,
                      statusCode: status,
                    ),
                    type: DioExceptionType.badResponse,
                  ),
                );
                return;
              }
            }
            handler.resolve(
              Response(
                requestOptions: options,
                statusCode: 200,
                data: {'data': answer(options)},
              ),
            );
          },
        ),
      );
      locator.registerSingleton<Dio>(dio);
    });

    const base = '/plugins/devices-virtual/producers/thermostats/$_thermostat';

    testWidgets('the hero holds the presets and the running override', (
      tester,
    ) async {
      // M+ less the 56 px dock.
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      expect(tester.takeException(), isNull);
      final presets = find.byKey(const ValueKey('climate-comfort-presets'));
      expect(presets, findsOneWidget);
      expect(tester.widget<ThermostatPresetRow>(presets).selected, 'eco');
      final override = find.byKey(const ValueKey('climate-comfort-override'));
      expect(override, findsOneWidget);
      expect(
        tester.widget<ThermostatOverrideRow>(override).text,
        contains('22.5'),
      );
      // The badge still opens the thermostat; Compact swaps it for comfort.
      expect(find.byKey(const ValueKey('climate-hero-badge')), findsOneWidget);
      expect(find.byKey(const ValueKey('climate-comfort-badge')), findsNothing);

      await tester.tap(
        find.descendant(of: override, matching: find.text('Cancel')),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(posts.single, '$base/comfort/override/cancel');
      expect(writes.single['override_id'], 'override-id');
      expect(writes.single['expected_revision'], 4);

      await tester.tap(
        find.descendant(of: presets, matching: find.text('Manual')),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(posts.last, '$base/comfort/selection');
      expect(writes.last['preset'], isNull);
      expect(writes.last['clear_user_off'], isFalse);
      await unmount(tester);
    });

    testWidgets('Compact shows the preset in the badge, which opens the '
        'presets', (tester) async {
      // A Compact portrait canvas less the 40 px bar.
      await mountAt(tester, const Size(240, 400), const Size(240, 360));
      expect(tester.takeException(), isNull);
      expect(
        find.byKey(const ValueKey('climate-comfort-presets')),
        findsNothing,
      );
      final badge = find.byKey(const ValueKey('climate-comfort-badge'));
      expect(badge, findsOneWidget);
      expect(find.descendant(of: badge, matching: find.text('Eco')), findsOne);
      // The badge no longer opens the thermostat: the header does.
      final device = find.byKey(const ValueKey('climate-device-button'));
      expect(device, findsOneWidget);
      expect(tester.widget<HeaderIconButton>(device).onTap, isNotNull);
      await tester.tap(badge);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Manual').last);
      await tester.pumpAndSettle();
      expect(posts.single, '$base/comfort/selection');
      expect(writes.single['preset'], isNull);
      await unmount(tester);
    });

    testWidgets('a thermostat that is not virtual shows no comfort', (
      tester,
    ) async {
      when(() => devices.getDevice(_thermostat)).thenReturn(
        ThermostatDeviceView(
          id: _thermostat,
          type: 'shelly',
          name: 'Thermostat',
          channels: const [],
        ),
      );
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      expect(
        find.byKey(const ValueKey('climate-comfort-presets')),
        findsNothing,
      );
      expect(
        find.byKey(const ValueKey('climate-comfort-override')),
        findsNothing,
      );
      expect(posts, isEmpty);
      await unmount(tester);
    });

    testWidgets('Compact keeps the running override and its Cancel', (
      tester,
    ) async {
      await mountAt(tester, const Size(240, 400), const Size(240, 360));
      expect(tester.takeException(), isNull);
      final override = find.byKey(const ValueKey('climate-comfort-override'));
      expect(override, findsOneWidget);
      expect(
        tester.widget<ThermostatOverrideRow>(override).text,
        allOf(startsWith('22.5'), contains('until')),
      );
      await tester.tap(
        find.descendant(of: override, matching: find.text('Cancel')),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(posts.single, '$base/comfort/override/cancel');
      await unmount(tester);
    });

    testWidgets('Compact landscape shows the override in the feedback line '
        'and ends it from the header', (tester) async {
      await mountAt(tester, const Size(400, 240), const Size(356, 240));
      expect(tester.takeException(), isNull);
      // No row and no tappable line: either would push the target buttons
      // out of the card.
      expect(
        find.byKey(const ValueKey('climate-comfort-override')),
        findsNothing,
      );
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('climate-hero')),
          matching: find.byType(SingleChildScrollView),
        ),
        findsNothing,
      );
      final line = find.byKey(const ValueKey('climate-comfort-override-line'));
      expect(line, findsOneWidget);
      expect(
        tester.widget<HeroFeedback>(line).text,
        allOf(startsWith('22.5'), contains('until')),
      );
      await tester.tap(find.byKey(const ValueKey('climate-comfort-button')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('End override'));
      await tester.pumpAndSettle();
      expect(posts.single, '$base/comfort/override/cancel');
      expect(writes.single['override_id'], 'override-id');
      expect(writes.single['expected_revision'], 4);
      await unmount(tester);
    });

    testWidgets('Compact landscape opens the presets from the header', (
      tester,
    ) async {
      // A Compact landscape canvas less the 44 px dock.
      await mountAt(tester, const Size(400, 240), const Size(356, 240));
      expect(tester.takeException(), isNull);
      final button = find.byKey(const ValueKey('climate-comfort-button'));
      expect(button, findsOneWidget);
      expect(
        tester.widget<HeaderIconButton>(button).semanticLabel,
        contains('Eco'),
      );
      await tester.tap(button);
      await tester.pumpAndSettle();
      // The running override heads the list; Manual is below the fold.
      expect(find.text('End override'), findsOneWidget);
      await tester.ensureVisible(find.text('Manual').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Manual').last);
      await tester.pumpAndSettle();
      expect(posts.single, '$base/comfort/selection');
      expect(writes.single['preset'], isNull);
      await unmount(tester);
    });

    /// The thermostat's lock is on.
    void lockThermostat() {
      when(() => devices.getDevice(_thermostat)).thenReturn(
        ThermostatDeviceView(
          id: _thermostat,
          type: 'virtual',
          name: 'Thermostat',
          channels: [
            ThermostatChannelView(
              id: 'thermostat',
              type: 'virtual',
              device: _thermostat,
              properties: [
                LockedChannelPropertyView(
                  id: 'locked',
                  type: 'virtual',
                  channel: 'thermostat',
                  valueState: PropertyValueState(value: BooleanValueType(true)),
                ),
              ],
            ),
          ],
        ),
      );
    }

    testWidgets('a locked thermostat says so and takes no comfort choice', (
      tester,
    ) async {
      lockThermostat();
      // M+ less the 56 px dock.
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      expect(tester.takeException(), isNull);
      // The presets still show, with the lock in the feedback line; it
      // opens the thermostat, where it is unlocked.
      final presets = find.byKey(const ValueKey('climate-comfort-presets'));
      expect(presets, findsOneWidget);
      final line = find.byKey(const ValueKey('climate-comfort-locked'));
      expect(line, findsOneWidget);
      expect(tester.widget<HeroFeedback>(line).text, 'Locked');
      expect(tester.widget<HeroFeedback>(line).onTap, isNotNull);
      expect(
        tester.widget<ThermostatPresetRow>(presets).state,
        ControlState.disabled,
      );
      await tester.tap(
        find.descendant(of: presets, matching: find.text('Manual')),
      );
      final override = find.byKey(const ValueKey('climate-comfort-override'));
      await tester.tap(
        find.descendant(of: override, matching: find.text('Cancel')),
        warnIfMissed: false,
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(posts, isEmpty);
      await unmount(tester);
    });

    testWidgets('Compact landscape keeps the lock as a plain line', (
      tester,
    ) async {
      lockThermostat();
      // A Compact landscape canvas less the 44 px dock.
      await mountAt(tester, const Size(400, 240), const Size(356, 240));
      expect(tester.takeException(), isNull);
      final line = find.byKey(const ValueKey('climate-comfort-locked'));
      expect(line, findsOneWidget);
      expect(tester.widget<HeroFeedback>(line).onTap, isNull);
      // A tappable line would push the target buttons out of the card.
      expect(
        find.descendant(
          of: find.byKey(const ValueKey('climate-hero')),
          matching: find.byType(SingleChildScrollView),
        ),
        findsNothing,
      );
      await unmount(tester);
    });

    testWidgets('comfort follows the hero thermostat, not another one', (
      tester,
    ) async {
      const other = '00000000-0000-4000-8000-000000000051';
      // The primary thermostat is not virtual; a second one is.
      when(() => devices.getDevice(_thermostat)).thenReturn(
        ThermostatDeviceView(
          id: _thermostat,
          type: 'shelly',
          name: 'Thermostat',
          channels: const [],
        ),
      );
      when(() => devices.getDevice(other)).thenReturn(
        ThermostatDeviceView(
          id: other,
          type: 'virtual',
          name: 'Bathroom floor',
          channels: const [],
        ),
      );
      final primary = spaces.getClimateTargetsForSpace(_room).single;
      when(() => spaces.getClimateTargetsForSpace(_room)).thenReturn([
        primary,
        ClimateTargetView(
          model: ClimateTargetModel(
            deviceId: other,
            deviceName: 'Bathroom floor',
            deviceCategory:
                SpacesModuleDataClimateTargetDeviceCategory.thermostat,
            priority: 1,
            hasTemperature: true,
            hasHumidity: false,
            hasAirQuality: false,
            hasAirParticulate: false,
            hasCarbonDioxide: false,
            hasVolatileOrganicCompounds: false,
            hasPressure: false,
            hasMode: true,
            role: SpacesModuleDataClimateTargetRole.heatingOnly,
            spaceId: _room,
          ),
        ),
      ]);
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      expect(
        find.byKey(const ValueKey('climate-comfort-presets')),
        findsNothing,
      );
      expect(
        find.byKey(const ValueKey('climate-comfort-override')),
        findsNothing,
      );
      expect(gets, isEmpty);
      await unmount(tester);
    });

    testWidgets('with no primary thermostat, comfort follows the one the '
        'hero opens', (tester) async {
      const other = '00000000-0000-4000-8000-000000000051';
      when(() => devices.getDevice(other)).thenReturn(
        ThermostatDeviceView(
          id: other,
          type: 'shelly',
          name: 'Bathroom floor',
          channels: const [],
        ),
      );
      ClimateTargetView target(String id, String name, int priority) =>
          ClimateTargetView(
            model: ClimateTargetModel(
              deviceId: id,
              deviceName: name,
              deviceCategory:
                  SpacesModuleDataClimateTargetDeviceCategory.thermostat,
              priority: priority,
              hasTemperature: true,
              hasHumidity: false,
              hasAirQuality: false,
              hasAirParticulate: false,
              hasCarbonDioxide: false,
              hasVolatileOrganicCompounds: false,
              hasPressure: false,
              hasMode: true,
              role: SpacesModuleDataClimateTargetRole.heatingOnly,
              spaceId: _room,
            ),
          );
      // Neither has priority 0: the hero falls back to the first, the
      // virtual one, and opens it.
      when(() => spaces.getClimateTargetsForSpace(_room)).thenReturn([
        target(_thermostat, 'Thermostat', 1),
        target(other, 'Bathroom floor', 2),
      ]);
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      expect(
        find.byKey(const ValueKey('climate-comfort-presets')),
        findsOneWidget,
      );
      expect(gets, contains('$base/comfort'));
      await unmount(tester);
    });

    testWidgets('comfort temperatures follow the display unit', (tester) async {
      when(
        () => (locator<DisplayRepository>() as _Display).temperatureUnit,
      ).thenReturn(TemperatureUnit.fahrenheit);
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      final presets = tester.widget<ThermostatPresetRow>(
        find.byKey(const ValueKey('climate-comfort-presets')),
      );
      expect(presets.presets.first.temperature, contains('°F'));
      expect(presets.presets.first.temperature, contains('64'));
      final override = tester.widget<ThermostatOverrideRow>(
        find.byKey(const ValueKey('climate-comfort-override')),
      );
      expect(override.text, contains('72'));
      expect(override.text, isNot(contains('°C')));
      await unmount(tester);
    });

    testWidgets('an Auto override names both targets it holds', (tester) async {
      final auto = climate_state.ClimateStateModel.fromJson({
        'has_climate': true,
        'mode': 'auto',
        'current_temperature': 25.4,
        'heating_setpoint': 21.0,
        'cooling_setpoint': 25.0,
        'min_setpoint': 16,
        'max_setpoint': 28,
        'supports_heating': true,
        'supports_cooling': true,
        'is_cooling': true,
      }, spaceId: _room);
      when(() => spaces.getClimateState(_room)).thenReturn(auto);
      when(() => spaces.fetchClimateState(_room)).thenAnswer((_) async => auto);
      final configuration = comfort['configuration'] as Map<String, dynamic>;
      (configuration['temporary_override']
          as Map<String, dynamic>)['resolved_setpoints'] = {
        'heating_setpoint': 21.5,
        'cooling_setpoint': 24.5,
      };
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      final override = tester.widget<ThermostatOverrideRow>(
        find.byKey(const ValueKey('climate-comfort-override')),
      );
      // The room cools: the cooling target is in force, and the heating one
      // still holds the low end.
      expect(override.text, allOf(contains('21.5'), contains('24.5')));
      await unmount(tester);
    });

    testWidgets(
      'comfort rows grown by a larger text size keep the hero whole',
      (tester) async {
        // The override wraps to two lines and every label grows: the rows are
        // taller than their declared height.
        await mountAt(
          tester,
          const Size(640, 400),
          const Size(584, 400),
          textScale: 2,
        );
        expect(tester.takeException(), isNull);
        final hero = find.byKey(const ValueKey('climate-hero'));
        final override = find.byKey(const ValueKey('climate-comfort-override'));
        expect(tester.getSize(override).height, greaterThan(44));
        // Every control is reachable, below the rows.
        final slider = find.byKey(const ValueKey('climate-hero-slider'));
        expect(slider, findsOneWidget);
        await tester.ensureVisible(slider);
        await tester.pumpAndSettle();
        expect(
          tester.getRect(slider).top,
          greaterThanOrEqualTo(tester.getRect(override).bottom),
        );
        expect(
          tester.getRect(slider).bottom,
          lessThanOrEqualTo(tester.getRect(hero).bottom),
        );
        expect(tester.takeException(), isNull);
        await unmount(tester);
      },
    );

    testWidgets('a comfort state that cannot be read says so', (tester) async {
      failReads = true;
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      expect(tester.takeException(), isNull);
      expect(gets, isNotEmpty);
      final line = find.byKey(const ValueKey('climate-comfort-unavailable'));
      expect(line, findsOneWidget);
      final indicator = tester.widget<OutcomeIndicator>(line);
      expect(indicator.outcome, AppOutcome.unavailable);
      expect(indicator.label, 'Comfort preset · No data');
      // It opens the thermostat, so the line is kept beside the rows.
      expect(indicator.onDetails, isNotNull);
      await unmount(tester);
    });

    testWidgets('a comfort choice on its way keeps Setting beside the rows', (
      tester,
    ) async {
      holdPosts = true;
      // M+ less the dock: the rows leave the numeral too little room for a
      // plain line.
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      final presets = find.byKey(const ValueKey('climate-comfort-presets'));
      await tester.tap(
        find.descendant(of: presets, matching: find.text('Manual')),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(posts.single, '$base/comfort/selection');
      expect(tester.takeException(), isNull);
      final line = find.descendant(
        of: find.byKey(const ValueKey('climate-hero')),
        matching: find.text('Setting'),
      );
      expect(line, findsOneWidget);
      for (final answer in heldPosts) {
        answer();
      }
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(line, findsNothing);
      await unmount(tester);
    });

    testWidgets('the preset chooser closes when the hero thermostat changes', (
      tester,
    ) async {
      final onDevices = <VoidCallback>[];
      when(() => devices.addListener(any())).thenAnswer((invocation) {
        onDevices.add(invocation.positionalArguments.first as VoidCallback);
      });
      // Compact portrait: the badge opens the presets in a chooser.
      await mountAt(tester, const Size(240, 400), const Size(240, 360));
      await tester.tap(find.byKey(const ValueKey('climate-comfort-badge')));
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsOneWidget);

      // Another virtual thermostat becomes the room's primary one.
      const other = '00000000-0000-4000-8000-000000000051';
      when(() => devices.getDevice(other)).thenReturn(
        ThermostatDeviceView(
          id: other,
          type: 'virtual',
          name: 'Bathroom floor',
          channels: const [],
        ),
      );
      when(() => spaces.getClimateTargetsForSpace(_room)).thenReturn([
        ClimateTargetView(
          model: ClimateTargetModel(
            deviceId: other,
            deviceName: 'Bathroom floor',
            deviceCategory:
                SpacesModuleDataClimateTargetDeviceCategory.thermostat,
            priority: 0,
            hasTemperature: true,
            hasHumidity: false,
            hasAirQuality: false,
            hasAirParticulate: false,
            hasCarbonDioxide: false,
            hasVolatileOrganicCompounds: false,
            hasPressure: false,
            hasMode: true,
            role: SpacesModuleDataClimateTargetRole.heatingOnly,
            spaceId: _room,
          ),
        ),
      ]);
      gets.clear();
      for (final listener in onDevices) {
        listener();
      }
      await tester.pump();
      await tester.pumpAndSettle();
      // The chooser was the old thermostat's: it goes, and nothing of it
      // reaches the new one.
      expect(find.byType(AppDialog), findsNothing);
      expect(gets, contains(contains(other)));
      expect(posts, isEmpty);
      // The new thermostat's state is read: its own chooser takes a choice.
      final badge = find.byKey(const ValueKey('climate-comfort-badge'));
      expect(tester.widget<HeroBadge>(badge).onTap, isNotNull);
      await tester.tap(badge);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Manual').last);
      await tester.pumpAndSettle();
      expect(posts, [
        '/plugins/devices-virtual/producers/thermostats/$other/comfort/selection',
      ]);
      await unmount(tester);
    });

    testWidgets('a row built for the old thermostat sends nothing to the new '
        'one', (tester) async {
      final onDevices = <VoidCallback>[];
      when(() => devices.addListener(any())).thenAnswer((invocation) {
        onDevices.add(invocation.positionalArguments.first as VoidCallback);
      });
      // M+ less the 56 px dock: the presets and the override in the hero.
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      final choose = tester
          .widget<ThermostatPresetRow>(
            find.byKey(const ValueKey('climate-comfort-presets')),
          )
          .onChanged;
      final cancel = tester
          .widget<ThermostatOverrideRow>(
            find.byKey(const ValueKey('climate-comfort-override')),
          )
          .onCancel!;

      const other = '00000000-0000-4000-8000-000000000051';
      when(() => devices.getDevice(other)).thenReturn(
        ThermostatDeviceView(
          id: other,
          type: 'virtual',
          name: 'Bathroom floor',
          channels: const [],
        ),
      );
      when(() => spaces.getClimateTargetsForSpace(_room)).thenReturn([
        ClimateTargetView(
          model: ClimateTargetModel(
            deviceId: other,
            deviceName: 'Bathroom floor',
            deviceCategory:
                SpacesModuleDataClimateTargetDeviceCategory.thermostat,
            priority: 0,
            hasTemperature: true,
            hasHumidity: false,
            hasAirQuality: false,
            hasAirParticulate: false,
            hasCarbonDioxide: false,
            hasVolatileOrganicCompounds: false,
            hasPressure: false,
            hasMode: true,
            role: SpacesModuleDataClimateTargetRole.heatingOnly,
            spaceId: _room,
          ),
        ),
      ]);
      for (final listener in onDevices) {
        listener();
      }
      await tester.pump();
      await tester.pumpAndSettle();
      // The old rows' taps, landing after the new thermostat was read.
      choose('manual');
      cancel();
      await tester.pump();
      await tester.pumpAndSettle();
      expect(posts, isEmpty);
      await unmount(tester);
    });

    testWidgets('the preset chooser closes when the Climate page goes', (
      tester,
    ) async {
      final page = ValueNotifier(true);
      addTearDown(page.dispose);
      await mountAt(
        tester,
        const Size(240, 400),
        const Size(240, 360),
        page: page,
      );
      await tester.tap(find.byKey(const ValueKey('climate-comfort-badge')));
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsOneWidget);
      // The room's last climate target is removed: the deck drops the page.
      page.value = false;
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsNothing);
      expect(posts, isEmpty);
      await unmount(tester);
    });

    testWidgets('a lock reported while the chooser is open stops its answer', (
      tester,
    ) async {
      final onDevices = <VoidCallback>[];
      when(() => devices.addListener(any())).thenAnswer((invocation) {
        onDevices.add(invocation.positionalArguments.first as VoidCallback);
      });
      await mountAt(tester, const Size(240, 400), const Size(240, 360));
      await tester.tap(find.byKey(const ValueKey('climate-comfort-badge')));
      await tester.pumpAndSettle();
      // Locked: the page takes it in after the next frame, the choice
      // lands first.
      lockThermostat();
      for (final listener in onDevices) {
        listener();
      }
      await tester.tap(find.text('Manual').last);
      await tester.pump();
      await tester.pumpAndSettle();
      expect(posts, isEmpty);
      await unmount(tester);
    });

    testWidgets('the square opens the presets from the header', (tester) async {
      // The 240 square less the 40 px bar: the badge may not fit the hero.
      await mountAt(tester, const Size(240, 240), const Size(240, 200));
      expect(tester.takeException(), isNull);
      final button = find.byKey(const ValueKey('climate-comfort-button'));
      expect(button, findsOneWidget);
      await tester.tap(button);
      await tester.pumpAndSettle();
      await tester.ensureVisible(find.text('Manual').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Manual').last);
      await tester.pumpAndSettle();
      expect(posts.single, '$base/comfort/selection');
      await unmount(tester);
    });

    testWidgets('the comfort badge opens the presets for a screen reader', (
      tester,
    ) async {
      final handle = tester.ensureSemantics();
      await mountAt(tester, const Size(240, 400), const Size(240, 360));
      tester.semantics.performAction(
        find.semantics.byLabel('Comfort preset: Eco. Change'),
        SemanticsAction.tap,
      );
      await tester.pumpAndSettle();
      expect(find.byType(AppDialog), findsOneWidget);
      await unmount(tester);
      handle.dispose();
    });

    testWidgets('a refused comfort choice says so until the next change', (
      tester,
    ) async {
      refuse = 409;
      when(
        () => spaces.setSetpoint(any(), any(), mode: any(named: 'mode')),
      ).thenAnswer((_) async => null);
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      final presets = find.byKey(const ValueKey('climate-comfort-presets'));
      await tester.tap(
        find.descendant(of: presets, matching: find.text('Manual')),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump();
      final outcome = find.byKey(const ValueKey('climate-comfort-outcome'));
      expect(outcome, findsOneWidget);
      expect(
        tester.widget<OutcomeIndicator>(outcome).outcome,
        AppOutcome.conflict,
      );
      // A new target is the next change: the old refusal goes.
      await tester.tap(find.byIcon(MdiIcons.plus));
      await tester.pump();
      expect(outcome, findsNothing);
      await unmount(tester);
    });

    testWidgets('a lock after a refused choice says why the choices are off', (
      tester,
    ) async {
      VoidCallback? onDevices;
      when(() => devices.addListener(any())).thenAnswer((invocation) {
        onDevices = invocation.positionalArguments.first as VoidCallback;
      });
      refuse = 409;
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      final presets = find.byKey(const ValueKey('climate-comfort-presets'));
      await tester.tap(
        find.descendant(of: presets, matching: find.text('Manual')),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump();
      final outcome = find.byKey(const ValueKey('climate-comfort-outcome'));
      expect(outcome, findsOneWidget);

      // The thermostat is locked next: the lock, not the old refusal, is
      // why the choices are off now.
      lockThermostat();
      onDevices!();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await tester.pump();
      expect(outcome, findsNothing);
      final line = find.byKey(const ValueKey('climate-comfort-locked'));
      expect(line, findsOneWidget);
      expect(tester.widget<HeroFeedback>(line).onTap, isNotNull);
      await unmount(tester);
    });

    testWidgets('leaving before the room is read starts no comfort state', (
      tester,
    ) async {
      // No room readings: building the state reads nothing through the
      // page's context, so only the mounted check stops it.
      final quiet = climate_state.ClimateStateModel.fromJson({
        'has_climate': true,
        'mode': 'heat',
        'heating_setpoint': 22.0,
        'min_setpoint': 16,
        'max_setpoint': 28,
        'supports_heating': true,
      }, spaceId: _room);
      final read = Completer<void>();
      when(() => spaces.getClimateState(_room)).thenReturn(null);
      when(
        () => spaces.fetchClimateState(_room),
      ).thenAnswer((_) => read.future.then((_) => quiet));
      await mountAt(tester, const Size(640, 400), const Size(584, 400));
      await tester.pumpWidget(const SizedBox.shrink());
      when(() => spaces.getClimateState(_room)).thenReturn(quiet);
      read.complete();
      await tester.pump();
      await tester.pump(const Duration(seconds: 3));
      expect(gets, isEmpty);
    });
  });
}
