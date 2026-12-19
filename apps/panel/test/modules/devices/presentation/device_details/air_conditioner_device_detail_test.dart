// The air conditioner on the thermostat screen: what it adds to the plain
// thermostat, which thermostat_device_detail_test.dart covers.
import 'dart:ui' show Tristate;

import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/app_dialog.dart';
import 'package:fastybird_smart_panel/core/widgets/app_slider.dart';
import 'package:fastybird_smart_panel/core/widgets/circular_control_dial.dart';
import 'package:fastybird_smart_panel/core/widgets/control_colors.dart';
import 'package:fastybird_smart_panel/core/widgets/outcome_indicator.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/devices/mappers/device.dart';
import 'package:fastybird_smart_panel/modules/devices/models/property_command.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/service.dart';
import 'package:fastybird_smart_panel/modules/devices/services/device_control_state.service.dart';
import 'package:fastybird_smart_panel/modules/devices/views/devices/air_conditioner.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import 'air_conditioner_fixtures.dart';
import 'device_state_fixtures.dart' show Ch, P, Prop, channel, leak;

class _MockDevicesService extends Mock implements DevicesService {}

class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Config implements ConfigModuleService {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const _sizes = {
  'XS': Size(400, 240),
  'S': Size(480, 320),
  'M': Size(480, 480),
  'M+': Size(640, 400),
  'L': Size(960, 540),
  'portrait': Size(360, 640),
  '208': Size(208, 400),
  'square': Size(240, 240),
};

/// Lets a command that was not confirmed show it.
const _settled = Duration(milliseconds: 900);

void main() {
  late _MockDevicesService devices;
  late Set<VoidCallback> listeners;
  late AirConditionerDeviceView current;

  /// What was sent: one property, or several as one command.
  late List<(String, Object?)> sent;
  late List<Map<String, Object?>> batches;

  setUpAll(() => registerFallbackValue(<PropertyCommandItem>[]));

  setUp(() {
    sent = [];
    batches = [];
    listeners = {};
    devices = _MockDevicesService();
    when(() => devices.addListener(any())).thenAnswer(
      (i) => listeners.add(i.positionalArguments.first as VoidCallback),
    );
    when(
      () => devices.removeListener(any()),
    ).thenAnswer((i) => listeners.remove(i.positionalArguments.first));
    when(() => devices.getDevice(any())).thenAnswer((_) => current);
    when(
      () => devices.setMultiplePropertyValues(
        properties: any(named: 'properties'),
      ),
    ).thenAnswer((i) async {
      batches.add({
        for (final item
            in i.namedArguments[#properties] as List<PropertyCommandItem>)
          item.propertyId: item.value,
      });

      return true;
    });
    when(() => devices.setPropertyValue(any(), any())).thenAnswer((i) async {
      sent.add((i.positionalArguments[0] as String, i.positionalArguments[1]));

      return true;
    });
    locator
      ..registerSingleton<DevicesService>(devices)
      ..registerSingleton<DeviceControlStateService>(
        DeviceControlStateService(),
      )
      ..registerSingleton<EventBus>(EventBus())
      ..registerSingleton<DisplayRepository>(_Display())
      ..registerSingleton<ConfigModuleService>(_Config())
      ..registerSingleton<VisualDensityService>(
        VisualDensityService(pixelRatio: 2),
      );
  });

  tearDown(() async {
    locator<DeviceControlStateService>().dispose();
    await locator.reset();
  });

  Future<void> pump(
    WidgetTester tester,
    AirConditionerDeviceView device, {
    Size size = const Size(960, 540),
    String language = 'en',
  }) async {
    current = device;
    if (locator.isRegistered<ScreenService>()) {
      locator.unregister<ScreenService>();
    }
    locator.registerSingleton<ScreenService>(
      ScreenService(
        screenWidth: size.width * 2,
        screenHeight: size.height * 2,
        pixelRatio: 2,
      ),
    );
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        key: UniqueKey(),
        locale: Locale(language),
        theme: AppTheme.lightThemeFor(AppAccent.blue),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: buildDeviceWidget(device),
      ),
    );
    await tester.pump();
  }

  Future<void> report(
    WidgetTester tester,
    AirConditionerDeviceView device,
  ) async {
    current = device;
    for (final listener in [...listeners]) {
      listener();
    }
    await tester.pump();
    await tester.pump();
  }

  Finder key(String id) => find.byKey(ValueKey('thermostat-$id'));
  Finder mode(String label) =>
      find.descendant(of: key('modes'), matching: find.text(label));
  Finder fan(String label) =>
      find.descendant(of: key('fan'), matching: find.text(label));
  String? line(WidgetTester tester) =>
      tester.widget<PageHeader>(find.byType(PageHeader)).subtitle;

  /// What the status line says about the last command; null without one.
  String? outcome(WidgetTester tester) => tester
      .widgetList<OutcomeIndicator>(
        find.descendant(
          of: key('status'),
          matching: find.byType(OutcomeIndicator),
        ),
      )
      .firstOrNull
      ?.label;
  bool isSelected(WidgetTester tester, String label) =>
      tester.getSemantics(fan(label)).flagsCollection.isSelected ==
      Tristate.isTrue;

  Future<void> details(WidgetTester tester) async {
    await tester.tap(key('details'));
    await tester.pump();
  }

  Future<void> tapRow(WidgetTester tester, String label) async {
    await tester.ensureVisible(find.text(label));
    await tester.tap(find.text(label));
    await tester.pumpAndSettle();
  }

  testWidgets('it fits every size, with and without what is optional', (
    tester,
  ) async {
    for (final MapEntry(key: name, value: size) in _sizes.entries) {
      for (final device in [
        airConditioner(more: [leak(true)]),
        airConditioner(levels: null, speed: 40, heater: false),
        airConditioner(coolerOn: false, fanOn: false, speed: null),
        airConditioner(
          online: false,
          name: 'An air conditioner with a name too long for a header',
        ),
      ]) {
        await pump(tester, device, size: size);
        expect(tester.takeException(), isNull, reason: name);
        await details(tester);
        expect(tester.takeException(), isNull, reason: name);
      }
    }
  });

  testWidgets('its line tells the target and the fan', (tester) async {
    await pump(tester, airConditioner(speed: 'auto'));
    expect(line(tester), 'Cooling to 24.0°C · fan auto');
    expect(
      tester.widget<CircularControlDial>(key('dial')).accentType,
      DialAccentColor.info,
    );

    await pump(tester, airConditioner(levels: null, speed: 40));
    expect(line(tester), 'Cooling to 24.0°C · fan 40 %');
  });

  testWidgets('the header goes back', (tester) async {
    await pump(tester, airConditioner());
    expect(find.byType(HeaderBackButton), findsOneWidget);
    expect(find.byType(HeaderMainIcon), findsOneWidget);
  });

  testWidgets('every language names the fan', (tester) async {
    for (final locale in AppLocalizations.supportedLocales) {
      await pump(tester, airConditioner(), language: locale.languageCode);
      final l = lookupAppLocalizations(locale);
      expect(
        line(tester),
        endsWith(' · ${l.thermostat_fan_state(l.fan_speed_low.toLowerCase())}'),
      );
    }
  });

  testWidgets('the fan goes on and off with the mode, as one command', (
    tester,
  ) async {
    await pump(tester, airConditioner());
    await tester.tap(mode('Off'));
    await tester.pump();
    expect(batches, [
      {'heater-on': false, 'cooler-on': false, 'fan-on': false},
    ]);
    expect(line(tester), 'Off');
    await report(
      tester,
      airConditioner(coolerOn: false, cooling: false, fanOn: false),
    );

    for (final (label, heats, cools) in [
      ('Heat', true, false),
      ('Cool', false, true),
      ('Auto', true, true),
    ]) {
      batches.clear();
      await tester.tap(mode(label));
      await tester.pump();
      expect(batches, [
        {'heater-on': heats, 'cooler-on': cools, 'fan-on': true},
      ]);
    }
    await tester.pump(_settled);
  });

  testWidgets('a unit that only cools has neither Heat nor Auto', (
    tester,
  ) async {
    await pump(tester, airConditioner(heater: false));
    expect(mode('Cool'), findsOneWidget);
    expect(mode('Heat'), findsNothing);
    expect(mode('Auto'), findsNothing);
    expect(key('child-lock'), findsNothing);
  });

  testWidgets('a level is set from its button', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester, airConditioner());
    expect(isSelected(tester, 'Low'), isTrue);
    // Auto is first, though the device names it last.
    expect(
      tester.getTopLeft(fan('Auto')).dx,
      lessThan(tester.getTopLeft(fan('Low')).dx),
    );

    await tester.tap(fan('High'));
    await tester.pump();
    expect(sent, [('fan-speed', 'high')]);
    expect(batches, isEmpty);
    expect(isSelected(tester, 'High'), isTrue);
    expect(line(tester), 'Cooling to 24.0°C · fan high');

    await tester.pump(_settled);
    expect(outcome(tester), 'Not confirmed');
    // The dial's own command is fine.
    expect(
      tester.widget<CircularControlDial>(key('dial')).state,
      ControlState.idle,
    );
    await report(tester, airConditioner(speed: 'high'));
    expect(outcome(tester), isNull);
    semantics.dispose();
  });

  testWidgets('a fan that is auto by its mode has Auto with its levels', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    AirConditionerDeviceView unit({
      required String mode,
      String speed = 'low',
    }) => airConditioner(
      levels: ['low', 'medium', 'high'],
      speed: speed,
      modes: ['auto', 'manual'],
      mode: mode,
    );
    await pump(tester, unit(mode: 'auto'));
    expect(line(tester), endsWith('fan auto'));
    expect(isSelected(tester, 'Auto'), isTrue);
    expect(isSelected(tester, 'Low'), isFalse);

    // A level set by hand takes the manual mode with it.
    await tester.tap(fan('High'));
    await tester.pump();
    expect(batches, [
      {'fan-speed': 'high', 'fan-mode': 'manual'},
    ]);
    expect(line(tester), endsWith('fan high'));
    await report(tester, unit(mode: 'manual', speed: 'high'));

    batches.clear();
    await tester.tap(fan('Auto'));
    await tester.pump();
    expect(batches, [
      {'fan-mode': 'auto'},
    ]);
    // It must not overtake the next one, as a command of its own would.
    expect(sent, isEmpty);
    expect(isSelected(tester, 'Auto'), isTrue);
    await tester.pump(_settled);
    semantics.dispose();
  });

  testWidgets('a speed with its own Auto leaves the mode alone', (
    tester,
  ) async {
    await pump(tester, airConditioner(modes: ['auto', 'manual'], mode: 'auto'));
    expect(fan('Auto'), findsOneWidget);
    expect(line(tester), endsWith('fan low'));
    await tester.tap(fan('High'));
    await tester.pump();
    expect(sent, [('fan-speed', 'high')]);
    expect(batches, isEmpty);
    await tester.pump(_settled);
  });

  testWidgets('a speed in percent has a slider, sent once on release', (
    tester,
  ) async {
    await pump(
      tester,
      airConditioner(
        levels: null,
        speed: 40,
        modes: ['auto', 'manual'],
        mode: 'auto',
      ),
    );
    AppSlider slider() => tester.widget<AppSlider>(
      find.descendant(of: key('fan'), matching: find.byType(AppSlider)),
    );
    expect(slider().value, closeTo(0.4, 0.001));
    expect(fan('Auto'), findsOneWidget);

    slider().onChanged!(0.6);
    await tester.pump();
    expect(fan('60 %'), findsOneWidget);
    expect(batches, isEmpty);

    slider().onChangeEnd!(0.6);
    await tester.pump();
    expect(batches, [
      {'fan-speed': 60, 'fan-mode': 'manual'},
    ]);
    expect(fan('60 %'), findsOneWidget);
    await tester.pump(_settled);
  });

  testWidgets('off, the fan keeps its row and takes nothing', (tester) async {
    final off = airConditioner(coolerOn: false, cooling: false, fanOn: false);
    await pump(tester, off);
    expect(line(tester), 'Off');
    ControlState look() =>
        tester.widget<ThermostatModeRow<String>>(key('fan')).state;
    expect(look(), ControlState.disabled);
    await tester.tap(fan('High'), warnIfMissed: false);
    await tester.pump();
    expect(sent, isEmpty);

    // A fan that blows on its own can be set.
    await pump(tester, airConditioner(coolerOn: false, cooling: false));
    expect(line(tester), 'Off · fan low');
    expect(look(), ControlState.idle);
    await tester.tap(fan('High'));
    await tester.pump();
    expect(sent, [('fan-speed', 'high')]);
    await tester.pump(_settled);
  });

  testWidgets('a fan that only reports has its speed in the Details', (
    tester,
  ) async {
    await pump(tester, airConditioner(fanWritable: false));
    expect(key('fan'), findsNothing);
    await details(tester);
    expect(find.text('Fan speed'), findsOneWidget);
    await tapRow(tester, 'Fan speed');
    expect(find.byType(AppDialog), findsNothing);
  });

  testWidgets('the Details switch and choose what else the fan does', (
    tester,
  ) async {
    await pump(tester, airConditioner());
    await details(tester);

    await tapRow(tester, 'Oscillation');
    expect(sent, [('fan-swing', true)]);
    await report(tester, airConditioner(swing: true));
    expect(find.textContaining('Not confirmed'), findsNothing);

    sent.clear();
    await tapRow(tester, 'Fan Timer');
    expect(find.byType(AppDialog), findsOneWidget);
    await tester.tap(find.text('1h'));
    await tester.pumpAndSettle();
    expect(sent, [('fan-timer', 3600)]);
    await tester.pump(_settled);
    expect(find.text('1h · Not confirmed'), findsOneWidget);
  });

  testWidgets('a choice made after the unit went offline is not sent', (
    tester,
  ) async {
    await pump(tester, airConditioner());
    await details(tester);
    await tapRow(tester, 'Fan speed');
    expect(find.byType(AppDialog), findsOneWidget);
    await report(tester, airConditioner(online: false));
    await tester.tap(
      find.descendant(of: find.byType(AppDialog), matching: find.text('High')),
    );
    await tester.pumpAndSettle();
    expect(sent, isEmpty);
  });

  testWidgets('on the square the rail opens the fan', (tester) async {
    await pump(tester, airConditioner(), size: _sizes['square']!);
    expect(key('fan'), findsNothing);
    await tester.tap(key('rail-fan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('High'));
    await tester.pumpAndSettle();
    expect(sent, [('fan-speed', 'high')]);
    await tester.pump(_settled);

    // Without a unit to blow for there is nothing to open.
    await pump(
      tester,
      airConditioner(coolerOn: false, cooling: false, fanOn: false),
      size: _sizes['square']!,
    );
    await tester.tap(key('rail-fan'), warnIfMissed: false);
    await tester.pumpAndSettle();
    expect(find.byType(AppDialog), findsNothing);
  });

  testWidgets('a leak and a spent filter are told, also on the square', (
    tester,
  ) async {
    final device = airConditioner(
      more: [
        leak(true),
        channel('filter', Ch.filter, const [P(Prop.status, 'replace_now')]),
      ],
    );
    final l = lookupAppLocalizations(const Locale('en'));
    final text = '${l.sensor_state_leak_detected} · ${l.device_filter_warning}';
    for (final size in [_sizes['L']!, _sizes['square']!]) {
      await pump(tester, device, size: size);
      expect(
        find.descendant(of: key('warning'), matching: find.text(text)),
        findsOneWidget,
      );
    }

    await pump(tester, device);
    await details(tester);
    await tester.ensureVisible(find.text(l.filter_status_replace_now));
    expect(find.text(l.leak_sensor_detected), findsOneWidget);
  });

  testWidgets('a good filter and a dry sensor warn of nothing', (tester) async {
    await pump(
      tester,
      airConditioner(
        more: [
          leak(false),
          channel('filter', Ch.filter, const [P(Prop.lifeRemaining, 74)]),
        ],
      ),
    );
    expect(key('warning'), findsNothing);
    await details(tester);
    await tester.ensureVisible(find.text('74 %'));
  });
}
