import 'dart:math' as math;

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_channel_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_device_category.dart';
import 'package:fastybird_smart_panel/api/models/devices_module_property_category.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/utils/unit_converter.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/device_offline_overlay.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/types/formats.dart';
import 'package:fastybird_smart_panel/modules/devices/types/value_state.dart';
import 'package:fastybird_smart_panel/modules/devices/types/values.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/cooler.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/device_information.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/heater.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/temperature.dart';
import 'package:fastybird_smart_panel/modules/devices/views/channels/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/locked.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/manufacturer.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/model.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/on.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/status.dart';
import 'package:fastybird_smart_panel/modules/devices/views/properties/temperature.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:mocktail/mocktail.dart';

class _MockDevicesService extends Mock implements DevicesService {}

class _Display extends ChangeNotifier implements DisplayRepository {
  TemperatureUnit unit = TemperatureUnit.celsius;

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      invocation.memberName == #temperatureUnit ? unit : null;
}

class _Config implements ConfigModuleService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _id = 'thermostat-1';

const crossedNote =
    'The heating target needs to be below the cooling target. Change it to set a range.';

TemperatureChannelPropertyView _temperature(
  String id,
  String channel,
  double value, {
  double minimum = 10.0,
  double maximum = 30.0,
  double? step,
}) => TemperatureChannelPropertyView(
  id: id,
  type: 'temperature',
  channel: channel,
  category: DevicesModulePropertyCategory.temperature,
  valueState: PropertyValueState(value: NumberValueType(value)),
  format: NumberListFormatType([minimum, maximum]),
  step: step,
);

ThermostatDeviceView _device({
  String id = _id,
  bool heater = true,
  bool cooler = true,
  bool heaterOn = true,
  bool coolerOn = false,
  bool heating = true,
  bool locked = false,
  double heatTarget = 21.5,
  double coolTarget = 25.0,
  double heatMin = 10.0,
  double heatMax = 30.0,
  double coolMin = 10.0,
  double coolMax = 30.0,
  double? heatStep,
  double? coolStep,
  bool online = true,
  String heaterTargetId = 'heater-target',
}) => ThermostatDeviceView(
  id: id,
  type: 'thermostat',
  category: DevicesModuleDeviceCategory.thermostat,
  name: 'Living room',
  isOnline: online,
  channels: [
    DeviceInformationChannelView(
      id: 'info',
      type: 'device_information',
      category: DevicesModuleChannelCategory.deviceInformation,
      device: _id,
      properties: [
        ManufacturerChannelPropertyView(
          id: 'manufacturer',
          type: 'manufacturer',
          channel: 'info',
          valueState: PropertyValueState(value: StringValueType('Acme')),
        ),
        ModelChannelPropertyView(
          id: 'model',
          type: 'model',
          channel: 'info',
          valueState: PropertyValueState(value: StringValueType('T1')),
        ),
      ],
    ),
    ThermostatChannelView(
      id: 'thermostat',
      type: 'thermostat',
      category: DevicesModuleChannelCategory.thermostat,
      device: _id,
      properties: [
        LockedChannelPropertyView(
          id: 'locked',
          type: 'locked',
          channel: 'thermostat',
          category: DevicesModulePropertyCategory.locked,
          valueState: PropertyValueState(value: BooleanValueType(locked)),
        ),
      ],
    ),
    if (heater)
      HeaterChannelView(
        id: 'heater',
        type: 'heater',
        category: DevicesModuleChannelCategory.heater,
        device: _id,
        properties: [
          OnChannelPropertyView(
            id: 'heater-on',
            type: 'on',
            channel: 'heater',
            category: DevicesModulePropertyCategory.valueOn,
            valueState: PropertyValueState(value: BooleanValueType(heaterOn)),
          ),
          _temperature(
            heaterTargetId,
            'heater',
            heatTarget,
            minimum: heatMin,
            maximum: heatMax,
            step: heatStep,
          ),
          StatusChannelPropertyView(
            id: 'heater-status',
            type: 'status',
            channel: 'heater',
            category: DevicesModulePropertyCategory.generic,
            valueState: PropertyValueState(value: BooleanValueType(heating)),
          ),
        ],
      ),
    if (cooler)
      CoolerChannelView(
        id: 'cooler',
        type: 'cooler',
        category: DevicesModuleChannelCategory.cooler,
        device: _id,
        properties: [
          OnChannelPropertyView(
            id: 'cooler-on',
            type: 'on',
            channel: 'cooler',
            category: DevicesModulePropertyCategory.valueOn,
            valueState: PropertyValueState(value: BooleanValueType(coolerOn)),
          ),
          _temperature(
            'cooler-target',
            'cooler',
            coolTarget,
            minimum: coolMin,
            maximum: coolMax,
            step: coolStep,
          ),
          StatusChannelPropertyView(
            id: 'cooler-status',
            type: 'status',
            channel: 'cooler',
            category: DevicesModulePropertyCategory.generic,
            valueState: PropertyValueState(value: BooleanValueType(false)),
          ),
        ],
      ),
    TemperatureChannelView(
      id: 'room',
      type: 'temperature',
      category: DevicesModuleChannelCategory.temperature,
      device: _id,
      properties: [_temperature('room-temperature', 'room', 20.5)],
    ),
  ],
);

void main() {
  late _MockDevicesService devices;
  late _Display display;
  late ThermostatDeviceView current;
  final batches = <List<PropertyCommandItem>>[];
  final writes = <(String, Object?)>[];
  final listeners = <VoidCallback>[];

  setUpAll(() {
    registerFallbackValue(<PropertyCommandItem>[]);
  });

  setUp(() {
    batches.clear();
    writes.clear();
    listeners.clear();
    devices = _MockDevicesService();
    when(() => devices.addListener(any())).thenAnswer(
      (invocation) =>
          listeners.add(invocation.positionalArguments.first as VoidCallback),
    );
    when(() => devices.removeListener(any())).thenAnswer(
      (invocation) => listeners.remove(invocation.positionalArguments.first),
    );
    when(() => devices.getDevice(_id)).thenAnswer((_) => current);
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
      ),
    ).thenAnswer((invocation) async {
      batches.add(
        invocation.namedArguments[#properties] as List<PropertyCommandItem>,
      );
      return true;
    });
    when(() => devices.setPropertyValue(any(), any())).thenAnswer((
      invocation,
    ) async {
      writes.add((
        invocation.positionalArguments[0] as String,
        invocation.positionalArguments[1],
      ));
      return true;
    });
    locator.registerSingleton<DevicesService>(devices);
    locator.registerSingleton<DeviceControlStateService>(
      DeviceControlStateService(),
    );
    locator.registerSingleton<EventBus>(EventBus());
    display = _Display();
    locator.registerSingleton<DisplayRepository>(display);
    locator.registerSingleton<ConfigModuleService>(_Config());
    locator.registerSingleton<VisualDensityService>(
      VisualDensityService(pixelRatio: 2),
    );
  });

  tearDown(() => locator.reset());

  /// One design px is one logical px at DPR 2 and density 1.0.
  Future<void> mount(
    WidgetTester tester,
    ThermostatDeviceView device, {
    Size size = const Size(1280, 800),
  }) async {
    current = device;
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
      dispose: (screen) => screen.dispose(),
    );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: ThermostatDeviceDetail(device: device),
      ),
    );
    await tester.pump();
  }

  /// Lets the optimistic settle timers of a sent command run out.
  Future<void> settleCommands(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    for (var i = 0; i < 3; i++) {
      await tester.pump(const Duration(seconds: 1));
    }
  }

  Finder mode(String label) => find.descendant(
    of: find.byKey(const ValueKey('thermostat-modes')),
    matching: find.text(label),
  );

  CircularControlDial dial(WidgetTester tester) =>
      tester.widget<CircularControlDial>(
        find.byKey(const ValueKey('thermostat-dial')),
      );

  testWidgets('heat and cool units offer Auto and switch both on for it', (
    tester,
  ) async {
    await mount(tester, _device());
    expect(mode('Off'), findsOneWidget);
    expect(mode('Heat'), findsOneWidget);
    expect(mode('Cool'), findsOneWidget);
    expect(mode('Auto'), findsOneWidget);
    expect(dial(tester).secondValue, isNull);

    await tester.tap(mode('Auto'));
    await tester.pump();
    expect(batches, hasLength(1));
    expect(
      {for (final c in batches.single) c.propertyId: c.value},
      {'heater-on': true, 'cooler-on': true},
    );
    await settleCommands(tester);
  });

  testWidgets('Auto shows both targets on one dial', (tester) async {
    await mount(tester, _device(coolerOn: true));
    final auto = dial(tester);
    expect(auto.value, 21.5);
    expect(auto.secondValue, 25.0);
    expect(auto.currentValue, 20.5);
  });

  testWidgets('a heater alone has no Auto and one thumb', (tester) async {
    await mount(tester, _device(cooler: false));
    expect(mode('Heat'), findsOneWidget);
    expect(mode('Auto'), findsNothing);
    expect(mode('Cool'), findsNothing);
    expect(dial(tester).secondValue, isNull);
  });

  testWidgets('heating reads as heating to the target', (tester) async {
    await mount(tester, _device());
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('thermostat-status')),
        matching: find.textContaining('Heating'),
      ),
      findsOneWidget,
    );
    expect(dial(tester).accentType, DialAccentColor.warning);
  });

  testWidgets('Details opens in place of the controls and closes again', (
    tester,
  ) async {
    await mount(tester, _device());
    final panel = find.byKey(const ValueKey('thermostat-details-panel'));
    expect(panel, findsNothing);
    await tester.tap(find.byKey(const ValueKey('thermostat-details')));
    await tester.pump();
    expect(panel, findsOneWidget);
    expect(
      find.descendant(of: panel, matching: find.text('Room temperature')),
      findsOneWidget,
    );
    expect(find.byKey(const ValueKey('thermostat-modes')), findsNothing);
    await tester.tap(find.byKey(const ValueKey('thermostat-details')));
    await tester.pump();
    expect(panel, findsNothing);
    expect(find.byKey(const ValueKey('thermostat-modes')), findsOneWidget);
  });

  testWidgets('the header lock turns the child lock on', (tester) async {
    await mount(tester, _device());
    await tester.tap(find.byKey(const ValueKey('thermostat-child-lock')));
    await tester.pump();
    expect(writes, [('locked', true)]);
    await settleCommands(tester);
  });

  testWidgets(
    'the child lock shows a tap at once and a second tap reverses it',
    (tester) async {
      await mount(tester, _device());
      final lock = find.byKey(const ValueKey('thermostat-child-lock'));
      await tester.tap(lock);
      await tester.pump();
      // No device update yet: the button already shows the lock on.
      expect(
        find.descendant(of: lock, matching: find.byIcon(MdiIcons.lock)),
        findsOneWidget,
      );
      await tester.tap(lock);
      await tester.pump();
      expect(writes, [('locked', true), ('locked', false)]);
      await settleCommands(tester);
    },
  );

  testWidgets(
    'crossed Auto targets show one thumb and a note, never a made-up range',
    (tester) async {
      await mount(
        tester,
        _device(coolerOn: true, heatTarget: 25, coolTarget: 20),
      );
      final crossed = dial(tester);
      expect(crossed.secondValue, isNull);
      expect(crossed.value, 25.0);
      expect(find.text(crossedNote), findsOneWidget);
    },
  );

  testWidgets('equal Auto targets read as a range to put right', (
    tester,
  ) async {
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 22, coolTarget: 22),
    );
    expect(dial(tester).secondValue, isNull);
    expect(find.text(crossedNote), findsOneWidget);
  });

  testWidgets('an Auto edit onto the other target is not sent', (tester) async {
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 20, coolTarget: 20.5),
    );
    dial(tester).onChanged!(20.5);
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    // The dial goes back to the target the unit holds.
    expect(dial(tester).value, 20.0);
    expect(dial(tester).secondValue, 20.5);
    final controlState = locator<DeviceControlStateService>();
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
  });

  testWidgets('a heat edit is checked against cooling again when it is sent', (
    tester,
  ) async {
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 20, coolTarget: 24),
    );
    final controlState = locator<DeviceControlStateService>();
    // Cooling is at 24, so heating may go to 23: the edit is admitted.
    dial(tester).onChanged!(23.0);
    await tester.pump();
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isTrue);
    // Inside the debounce, cooling is put back to 22.
    current = _device(coolerOn: true, heatTarget: 20, coolTarget: 22);
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
  });

  testWidgets('an Auto edit is checked against the reported other target', (
    tester,
  ) async {
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 20, coolTarget: 22),
    );
    final controlState = locator<DeviceControlStateService>();
    // A cooling write to 26 is out but not confirmed: the unit still holds
    // 22, so heating may not go to 24.
    controlState.setPending(_id, 'cooler', 'cooler-target', 26.0);
    await tester.pump();
    expect(dial(tester).secondValue, 26.0);
    dial(tester).onChanged!(24.0);
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
  });

  testWidgets('Auto is not sent while the targets are crossed', (tester) async {
    // Heat, with heating at 25 above cooling at 20.
    await mount(tester, _device(heatTarget: 25, coolTarget: 20));
    expect(find.text(crossedNote), findsNothing);
    await tester.tap(mode('Auto'));
    await tester.pump();
    // Both units on would heat and cool against each other: nothing is
    // sent, and the note asks for a range.
    expect(batches, isEmpty);
    expect(find.text(crossedNote), findsOneWidget);
  });

  testWidgets('a mode picked after the page moved on is dropped', (
    tester,
  ) async {
    await mount(tester, _device(), size: const Size(240, 240));
    await tester.tap(find.byKey(const ValueKey('thermostat-rail-mode')));
    await tester.pumpAndSettle();
    // The same page now shows another thermostat; the dialog is still open.
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: ThermostatDeviceDetail(device: _device(id: 'thermostat-2')),
      ),
    );
    await tester.pump();
    await tester.tap(find.text('Cool').last);
    await tester.pumpAndSettle();
    expect(batches, isEmpty);
  });

  for (final (change, next) in [
    ('loses its cooler', () => _device(cooler: false)),
    ('goes offline', () => _device(online: false)),
  ]) {
    testWidgets('a mode picked after the unit $change is dropped', (
      tester,
    ) async {
      await mount(tester, _device(), size: const Size(240, 240));
      await tester.tap(find.byKey(const ValueKey('thermostat-rail-mode')));
      await tester.pumpAndSettle();
      // The service reports the change while the dialog is open.
      current = next();
      for (final listener in listeners.toList()) {
        listener();
      }
      tester.binding.scheduleFrame();
      await tester.pump();
      await tester.pump();
      await tester.tap(find.text('Cool').last);
      await tester.pumpAndSettle();
      expect(batches, isEmpty);
      expect(writes, isEmpty);
    });
  }

  testWidgets('a waiting edit is dropped when the unit is turned off', (
    tester,
  ) async {
    await mount(tester, _device());
    dial(tester).onChanged!(22.0);
    await tester.pump();
    await tester.tap(mode('Off'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    final controlState = locator<DeviceControlStateService>();
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
    await settleCommands(tester);
  });

  testWidgets('a waiting edit is dropped when the unit goes offline', (
    tester,
  ) async {
    await mount(tester, _device());
    dial(tester).onChanged!(22.0);
    await tester.pump();
    // The unit drops off inside the debounce.
    current = _device(online: false);
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    final controlState = locator<DeviceControlStateService>();
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
  });

  testWidgets('a dropped edit leaves a newer command on its property', (
    tester,
  ) async {
    await mount(tester, _device());
    dial(tester).onChanged!(22.0);
    await tester.pump();
    // Another control sends 23 for the same target inside the debounce.
    final controlState = locator<DeviceControlStateService>();
    controlState.setPending(_id, 'heater', 'heater-target', 23.0);
    await tester.tap(mode('Off'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    // The newer command stays pending with its own value.
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isTrue);
    expect(controlState.getDesiredValue(_id, 'heater', 'heater-target'), 23.0);
    await settleCommands(tester);
  });

  testWidgets('a waiting edit replaced by a newer command is not sent', (
    tester,
  ) async {
    await mount(tester, _device());
    dial(tester).onChanged!(22.0);
    await tester.pump();
    // Another control sends 23 for the same target inside the debounce.
    final controlState = locator<DeviceControlStateService>();
    controlState.setPending(_id, 'heater', 'heater-target', 23.0);
    await tester.pump(const Duration(milliseconds: 400));
    // The older edit never overwrites it.
    expect(writes, isEmpty);
    expect(controlState.getDesiredValue(_id, 'heater', 'heater-target'), 23.0);
    await settleCommands(tester);
  });

  testWidgets(
    'a waiting edit whose entry an earlier command cleared is not sent',
    (tester) async {
      await mount(tester, _device());
      dial(tester).onChanged!(22.0);
      await tester.pump();
      // An earlier command on the same target ends inside the debounce and
      // clears the entry: the dial goes back to the reported 21.5.
      final controlState = locator<DeviceControlStateService>();
      controlState.clear(_id, 'heater', 'heater-target');
      await tester.pump(const Duration(milliseconds: 400));
      expect(writes, isEmpty);
      await settleCommands(tester);
    },
  );

  testWidgets('the dial and the overlay follow the unit going offline', (
    tester,
  ) async {
    await mount(tester, _device());
    expect(dial(tester).enabled, isTrue);
    expect(find.byType(DeviceOfflineState), findsNothing);
    // The service reports the unit offline; the page still holds the
    // online snapshot it was opened with.
    current = _device(online: false);
    for (final listener in listeners.toList()) {
      listener();
    }
    // The page rebuilds after the next frame, which the service's other
    // listeners schedule in the app.
    tester.binding.scheduleFrame();
    await tester.pump();
    await tester.pump();
    expect(dial(tester).enabled, isFalse);
    expect(find.byType(DeviceOfflineState), findsOneWidget);
  });

  testWidgets('the header lock is paused while the unit is offline', (
    tester,
  ) async {
    await mount(tester, _device());
    current = _device(online: false);
    for (final listener in listeners.toList()) {
      listener();
    }
    tester.binding.scheduleFrame();
    await tester.pump();
    await tester.pump();
    final lock = find.byKey(const ValueKey('thermostat-child-lock'));
    expect(tester.widget<HeaderIconButton>(lock).onTap, isNull);
    await tester.tap(lock, warnIfMissed: false);
    await tester.pump();
    expect(writes, isEmpty);
  });

  testWidgets('a device update during an edit is taken in once it is sent', (
    tester,
  ) async {
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 20, coolTarget: 24),
    );
    dial(tester).onChanged!(22.0);
    await tester.pump();
    // The unit reports a new cooling target while the heat edit waits.
    current = _device(coolerOn: true, heatTarget: 20, coolTarget: 27);
    for (final listener in listeners.toList()) {
      listener();
    }
    tester.binding.scheduleFrame();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump();
    await tester.pump();
    expect(writes, [('heater-target', 22.0)]);
    expect(dial(tester).secondValue, 27.0);
    await settleCommands(tester);
  });

  testWidgets('a waiting edit is dropped when its target is replaced', (
    tester,
  ) async {
    await mount(tester, _device());
    dial(tester).onChanged!(22.0);
    await tester.pump();
    // The heater's setpoint property is replaced inside the debounce.
    current = _device(heaterTargetId: 'heater-target-2');
    for (final listener in listeners.toList()) {
      listener();
    }
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    final controlState = locator<DeviceControlStateService>();
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
    await settleCommands(tester);
  });

  testWidgets('an update due before an edit starts is taken in after it', (
    tester,
  ) async {
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 20, coolTarget: 24),
    );
    // The update comes in and waits for the next frame ...
    current = _device(coolerOn: true, heatTarget: 20, coolTarget: 27);
    for (final listener in listeners.toList()) {
      listener();
    }
    // ... and an edit starts before that frame.
    dial(tester).onChanged!(22.0);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump();
    await tester.pump();
    expect(writes, [('heater-target', 22.0)]);
    expect(dial(tester).secondValue, 27.0);
    await settleCommands(tester);
  });

  testWidgets('each Auto thumb keeps to its own unit\'s bounds', (
    tester,
  ) async {
    await mount(
      tester,
      _device(
        coolerOn: true,
        heatTarget: 20,
        coolTarget: 24,
        heatMax: 22,
        coolMin: 18,
      ),
    );
    // One arc for both units, 10 to 30; heating stops at 22 and cooling
    // starts at 18.
    final shown = dial(tester);
    expect((shown.minValue, shown.maxValue), (10.0, 30.0));
    expect((shown.thumbMinValue, shown.thumbMaxValue), (10.0, 22.0));
    expect((shown.secondMinValue, shown.secondMaxValue), (18.0, 30.0));
  });

  testWidgets('an Auto unit range between two grid points keeps its ends', (
    tester,
  ) async {
    // The heater takes 20.2 to 20.3: no half-degree grid point falls in it,
    // so its thumb keeps the unit's own ends instead of an inverted range.
    await mount(
      tester,
      _device(
        coolerOn: true,
        heatTarget: 20.3,
        coolTarget: 24,
        heatMin: 20.2,
        heatMax: 20.3,
      ),
    );
    final shown = dial(tester);
    expect((shown.thumbMinValue, shown.thumbMaxValue), (20.2, 20.3));
    expect((shown.secondMinValue, shown.secondMaxValue), (10.0, 30.0));

    await tester.tap(find.byIcon(MdiIcons.minus));
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, [('heater-target', 20.2)]);
    await settleCommands(tester);
  });

  Finder numeral(String text) => find.byWidgetPredicate(
    (w) => w is Text && w.textSpan?.toPlainText() == text,
  );

  /// Touches the arc of the dial at [value] and lets go.
  Future<void> touchArc(WidgetTester tester, double value) async {
    final shown = dial(tester);
    final angle =
        DialGeometry.startAngle +
        (value - shown.minValue) /
            (shown.maxValue - shown.minValue) *
            DialGeometry.sweepAngle;
    await tester.tapAt(
      tester.getTopLeft(find.byType(CircularControlDial)) +
          Offset(
                DialGeometry.centerX + DialGeometry.radius * math.cos(angle),
                DialGeometry.centerY + DialGeometry.radius * math.sin(angle),
              ) *
              shown.size,
    );
    await tester.pump();
  }

  group('the dial keeps to the targets the unit takes', () {
    const fahrenheit = TemperatureUnit.fahrenheit;

    for (final (name, range, step, held, unit, shown, icon, sent) in [
      (
        'whole degrees',
        (16.0, 30.0),
        1.0,
        21.0,
        TemperatureUnit.celsius,
        21.0,
        MdiIcons.plus,
        22.0,
      ),
      (
        'half degrees from an uneven start',
        (16.2, 30.2),
        0.5,
        21.2,
        TemperatureUnit.celsius,
        21.2,
        MdiIcons.plus,
        21.7,
      ),
      // Finer steps would take many taps.
      (
        'tenths, offered in half degrees',
        (16.2, 30.2),
        0.1,
        21.3,
        TemperatureUnit.celsius,
        21.3,
        MdiIcons.plus,
        21.5,
      ),
      (
        'an uneven lowest one',
        (16.2, 30.2),
        0.1,
        16.5,
        TemperatureUnit.celsius,
        16.5,
        MdiIcons.minus,
        16.2,
      ),
      (
        'the last step under an uneven highest one',
        (16.0, 30.3),
        0.5,
        29.5,
        TemperatureUnit.celsius,
        29.5,
        MdiIcons.plus,
        30.0,
      ),
      (
        'half degrees in °F',
        (16.0, 30.0),
        0.5,
        21.0,
        fahrenheit,
        69.8,
        MdiIcons.minus,
        20.5,
      ),
      (
        'half degrees in °F from an uneven start',
        (16.2, 30.2),
        0.5,
        21.2,
        fahrenheit,
        70.16,
        MdiIcons.plus,
        21.7,
      ),
      (
        'whole degrees in °F',
        (16.0, 30.0),
        1.0,
        22.0,
        fahrenheit,
        71.6,
        MdiIcons.minus,
        21.0,
      ),
    ]) {
      testWidgets(name, (tester) async {
        display.unit = unit;
        await mount(
          tester,
          _device(
            cooler: false,
            heatTarget: held,
            heatMin: range.$1,
            heatMax: range.$2,
            heatStep: step,
          ),
        );
        expect(dial(tester).value, closeTo(shown, 1e-9));
        // The steps count from zero °C, or from an uneven start.
        expect(
          dial(tester).stepOrigin,
          UnitConverter.convertTemperature(
            range.$1 == 16.2 && step == 0.5 ? 16.2 : 0,
            unit,
          ),
        );
        await tester.tap(find.byIcon(icon));
        await tester.pump(const Duration(milliseconds: 600));
        await tester.pump(const Duration(milliseconds: 400));
        expect(writes, [('heater-target', sent)]);
        await settleCommands(tester);
      });
    }

    testWidgets('each Auto target has the steps of its own unit', (
      tester,
    ) async {
      await mount(
        tester,
        _device(
          coolerOn: true,
          heatTarget: 20,
          coolTarget: 24.2,
          heatStep: 1,
          coolMin: 16.2,
          coolMax: 32.5,
          coolStep: 0.5,
        ),
      );
      final shown = dial(tester);
      // The cooler's last step is 32.2.
      expect((shown.minValue, shown.maxValue), (10.0, 32.2));
      expect((shown.step, shown.stepOrigin), (1.0, 0.0));
      expect((shown.secondStep, shown.secondStepOrigin), (0.5, 16.2));
      expect((shown.secondMinValue, shown.secondMaxValue), (16.2, 32.2));

      shown.onChanged!(21);
      shown.onSecondChanged!(25.2);
      await tester.pump(const Duration(milliseconds: 400));
      expect(writes, [('heater-target', 21.0), ('cooler-target', 25.2)]);
      await settleCommands(tester);
    });

    testWidgets('the Auto dial starts at the lower of both ranges', (
      tester,
    ) async {
      await mount(
        tester,
        _device(
          coolerOn: true,
          heatTarget: 20,
          coolTarget: 24,
          heatMin: 12,
          heatMax: 30,
          coolMin: 8,
          coolMax: 26,
        ),
      );
      final shown = dial(tester);
      expect((shown.minValue, shown.maxValue), (8.0, 30.0));
      expect((shown.thumbMinValue, shown.thumbMaxValue), (12.0, 30.0));
      expect((shown.secondMinValue, shown.secondMaxValue), (8.0, 26.0));
    });

    testWidgets('in Auto in °F both targets are sent as taken', (tester) async {
      display.unit = fahrenheit;
      await mount(
        tester,
        _device(
          coolerOn: true,
          heatTarget: 20,
          coolTarget: 25,
          heatStep: 0.5,
          coolStep: 1,
        ),
      );
      final shown = dial(tester);
      expect((shown.minValue, shown.maxValue), (50.0, 86.0));
      expect((shown.value, shown.secondValue), (68.0, 77.0));
      expect((shown.step, shown.secondStep), (0.9, 1.8));
      expect((shown.stepOrigin, shown.secondStepOrigin), (32.0, 32.0));
      shown.onChanged!(70.7);
      shown.onSecondChanged!(78.8);
      await tester.pump(const Duration(milliseconds: 400));
      expect(writes, [('heater-target', 21.5), ('cooler-target', 26.0)]);
      await settleCommands(tester);
    });

    testWidgets('a thumb let go where it was keeps its target', (tester) async {
      display.unit = fahrenheit;
      await mount(
        tester,
        _device(cooler: false, heatTarget: 21, heatStep: 0.5),
      );
      // 21 °C is 69.8 °F, between two whole degrees.
      await touchArc(tester, dial(tester).value);
      expect(numeral('69.8°F'), findsOneWidget);
      await tester.pump(const Duration(milliseconds: 400));
      expect(writes, [('heater-target', 21.0)]);
      await settleCommands(tester);
    });

    testWidgets('taps in °F go through every target the unit takes', (
      tester,
    ) async {
      display.unit = fahrenheit;
      await mount(
        tester,
        _device(cooler: false, heatTarget: 21, heatStep: 0.5),
      );
      for (final shown in ['70.7°F', '71.6°F', '72.5°F', '73.4°F']) {
        await tester.tap(find.byIcon(MdiIcons.plus));
        await tester.pump();
        expect(numeral(shown), findsOneWidget);
      }
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 400));
      expect(writes, [('heater-target', 23.0)]);
      await settleCommands(tester);
    });

    testWidgets('a unit that takes any target has whole °F', (tester) async {
      display.unit = fahrenheit;
      // 71.0006 °F, as 71 was sent and reported back.
      await mount(
        tester,
        _device(cooler: false, heatTarget: 21.667, heatMin: 16.2),
      );
      expect(numeral('71°F'), findsOneWidget);
      expect(dial(tester).minValue, closeTo(61.16, 1e-9));
      for (final (icon, shown) in [
        (MdiIcons.minus, '70°F'),
        (MdiIcons.plus, '71°F'),
        (MdiIcons.plus, '72°F'),
      ]) {
        await tester.tap(find.byIcon(icon));
        await tester.pump();
        expect(numeral(shown), findsOneWidget);
      }
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump(const Duration(milliseconds: 400));
      expect(writes.single.$2, closeTo((72 - 32) * 5 / 9, 1e-9));
      await settleCommands(tester);
    });

    testWidgets('its ends are sent exact, not as the °F they show', (
      tester,
    ) async {
      display.unit = fahrenheit;
      await mount(
        tester,
        _device(cooler: false, heatTarget: 21, heatMin: 16.2, heatMax: 30.3),
      );
      // 61.16 and 86.54 °F, which would come back as 16.22 and 30.28 °C.
      for (final (end, shown, sent) in [
        (dial(tester).minValue, '61.2°F', 16.2),
        (dial(tester).maxValue, '86.5°F', 30.3),
      ]) {
        writes.clear();
        await touchArc(tester, end);
        expect(numeral(shown), findsOneWidget);
        await tester.pump(const Duration(milliseconds: 400));
        expect(writes, [('heater-target', sent)]);
      }
      await settleCommands(tester);
    });

    for (final unit in TemperatureUnit.values) {
      testWidgets('both ends of a range under a tenth are reached in '
          '${unit.name}', (tester) async {
        display.unit = unit;
        await mount(
          tester,
          _device(
            cooler: false,
            heatTarget: 20.23,
            heatMin: 20.23,
            heatMax: 20.24,
          ),
        );
        for (final (icon, end) in [
          (MdiIcons.plus, 20.24),
          (MdiIcons.minus, 20.23),
        ]) {
          writes.clear();
          await tester.tap(find.byIcon(icon));
          await tester.pump(const Duration(milliseconds: 600));
          await tester.pump(const Duration(milliseconds: 400));
          expect(writes, [('heater-target', end)]);
        }
        await settleCommands(tester);
      });
    }

    testWidgets('a malformed range falls back to 16 to 30', (tester) async {
      await mount(
        tester,
        _device(cooler: false, heatTarget: 21, heatMin: 30, heatMax: 10),
      );
      final shown = dial(tester);
      expect((shown.minValue, shown.maxValue), (16.0, 30.0));
      expect((shown.thumbMinValue, shown.thumbMaxValue), (16.0, 30.0));
    });

    testWidgets('a unit that takes one target has a dial at rest', (
      tester,
    ) async {
      await mount(
        tester,
        _device(
          cooler: false,
          heatTarget: 20,
          heatMin: 20,
          heatMax: 20.4,
          heatStep: 1,
        ),
      );
      expect(dial(tester).value, 20.0);
      for (final icon in [MdiIcons.plus, MdiIcons.minus]) {
        await tester.tap(find.byIcon(icon), warnIfMissed: false);
        await tester.pump(const Duration(milliseconds: 600));
        await tester.pump(const Duration(milliseconds: 400));
      }
      expect(writes, isEmpty);
    });
  });

  testWidgets('crossed Auto targets are put right one step at a time', (
    tester,
  ) async {
    // Auto with heating at 25 over cooling at 20.
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 25, coolTarget: 20),
    );
    expect(dial(tester).secondValue, isNull);
    // An edit that takes heating further over cooling is not sent.
    dial(tester).onChanged!(25.5);
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);

    // Minus brings heating closer to a range, and is sent.
    dial(tester).onChanged!(24.5);
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, [('heater-target', 24.5)]);
    await settleCommands(tester);
  });

  testWidgets('crossed Auto targets under the heater\'s lowest set cooling', (
    tester,
  ) async {
    // Auto with heating at 25 and cooling at 12, under the heater's lowest
    // 15: no heating target fits below cooling, so the dial sets cooling.
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 25, coolTarget: 12, heatMin: 15),
    );
    expect(dial(tester).secondValue, isNull);
    expect(dial(tester).value, 12.0);
    dial(tester).onChanged!(26.0);
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, [('cooler-target', 26.0)]);
    await settleCommands(tester);
  });

  testWidgets('a waiting edit never reaches the next thermostat', (
    tester,
  ) async {
    await mount(tester, _device());
    dial(tester).onChanged!(22.0);
    await tester.pump();
    // The same page now shows another thermostat.
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: ThermostatDeviceDetail(device: _device(id: 'thermostat-2')),
      ),
    );
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
    // The first thermostat's pending edit is cleared where it was set.
    final controlState = locator<DeviceControlStateService>();
    expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
  });

  testWidgets('a dial press never reaches the next thermostat', (tester) async {
    await mount(tester, _device());
    // A press waits in the dial's own debounce ...
    await tester.tap(
      find.descendant(
        of: find.byKey(const ValueKey('thermostat-dial')),
        matching: find.byIcon(MdiIcons.plus),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    // ... when the same page shows another thermostat.
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: ThermostatDeviceDetail(device: _device(id: 'thermostat-2')),
      ),
    );
    await tester.pump(const Duration(milliseconds: 600));
    await tester.pump(const Duration(milliseconds: 400));
    expect(writes, isEmpty);
  });

  testWidgets('heat and cool edits in Auto are both sent', (tester) async {
    await mount(tester, _device(coolerOn: true));
    dial(tester).onChanged!(22.0);
    await tester.pump();
    dial(tester).onSecondChanged!(26.0);
    await tester.pump(const Duration(milliseconds: 400));
    expect(
      writes,
      containsAll([('heater-target', 22.0), ('cooler-target', 26.0)]),
    );
    await settleCommands(tester);
  });

  testWidgets(
    'an edit not yet sent leaves nothing pending when the page closes',
    (tester) async {
      await mount(tester, _device(coolerOn: true));
      dial(tester).onChanged!(22.0);
      await tester.pump();
      final controlState = locator<DeviceControlStateService>();
      expect(controlState.isLocked(_id, 'heater', 'heater-target'), isTrue);
      await tester.pumpWidget(const SizedBox());
      expect(controlState.isLocked(_id, 'heater', 'heater-target'), isFalse);
      expect(writes, isEmpty);
    },
  );

  testWidgets(
    'a waiting heat edit is dropped when the unit switches to cooling',
    (tester) async {
      // Equal targets: the dial's value does not change with the branch.
      await mount(tester, _device(coolerOn: false, coolTarget: 21.5));
      await tester.tap(
        find.descendant(
          of: find.byKey(const ValueKey('thermostat-dial')),
          matching: find.byIcon(MdiIcons.plus),
        ),
      );
      await tester.pump(const Duration(milliseconds: 100));
      current = _device(
        heaterOn: false,
        coolerOn: true,
        heating: false,
        coolTarget: 21.5,
      );
      for (final listener in listeners.toList()) {
        listener();
      }
      // The page rebuilds a frame after the change, inside the dial's wait.
      await tester.pump();
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(writes, isEmpty);
    },
  );

  testWidgets(
    'reported heating names the heating target while the mode changes',
    (tester) async {
      await mount(tester, _device());
      await tester.tap(mode('Cool'));
      await tester.pump();
      expect(
        find.descendant(
          of: find.byType(PageHeader),
          matching: find.textContaining('21.5'),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byType(PageHeader),
          matching: find.textContaining('25.0'),
        ),
        findsNothing,
      );
      await settleCommands(tester);
    },
  );

  testWidgets(
    'the square keeps the note, or else the status line, under the dial',
    (tester) async {
      await mount(
        tester,
        _device(coolerOn: true, heatTarget: 25, coolTarget: 20),
        size: const Size(240, 240),
      );
      // The note carries the recovery; it takes the one row.
      expect(find.byKey(const ValueKey('thermostat-note')), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('the square shows Setting over the note while a command waits', (
    tester,
  ) async {
    await mount(
      tester,
      _device(coolerOn: true, heatTarget: 25, coolTarget: 20),
      size: const Size(240, 240),
    );
    expect(find.byKey(const ValueKey('thermostat-note')), findsOneWidget);
    locator<DeviceControlStateService>().setPending(
      _id,
      'heater',
      'heater-on',
      true,
    );
    await tester.pump();
    expect(
      find.descendant(
        of: find.byKey(const ValueKey('thermostat-status')),
        matching: find.textContaining('Setting', findRichText: true),
      ),
      findsOneWidget,
    );
    expect(find.byKey(const ValueKey('thermostat-note')), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('the square shows the status line without a note', (
    tester,
  ) async {
    await mount(tester, _device(), size: const Size(240, 240));
    expect(find.byKey(const ValueKey('thermostat-status')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  group('fits without overflow', () {
    const sizes = {
      'compact portrait': Size(208, 400),
      'square': Size(240, 240),
      'small portrait': Size(320, 480),
      'small landscape': Size(480, 320),
      'medium portrait': Size(800, 1280),
      'medium landscape': Size(1280, 800),
    };
    for (final entry in sizes.entries) {
      for (final details in [false, true]) {
        testWidgets('${entry.key}${details ? ' with details' : ''}', (
          tester,
        ) async {
          await mount(tester, _device(coolerOn: true), size: entry.value);
          expect(tester.takeException(), isNull);
          if (details) {
            final toggle = find.byKey(const ValueKey('thermostat-details'));
            if (toggle.evaluate().isEmpty) {
              await tester.tap(find.text('Details'));
            } else {
              await tester.tap(toggle);
            }
            await tester.pump();
            expect(tester.takeException(), isNull);
            expect(
              find.byKey(const ValueKey('thermostat-details-panel')),
              findsOneWidget,
            );
          } else {
            expect(
              find.byKey(const ValueKey('thermostat-dial')),
              findsOneWidget,
            );
          }
        });
      }
    }
  });
}
