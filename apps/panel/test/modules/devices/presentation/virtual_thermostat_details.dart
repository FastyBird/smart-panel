import 'package:event_bus/event_bus.dart';
import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/device_details/virtual_thermostat.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_controls.dart';
import 'package:fastybird_smart_panel/modules/devices/presentation/widgets/thermostat/thermostat_layout.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import '../../../helpers/screen_service.dart';

/// Registers what the thermostat screen needs: the screen service and the
/// event bus the dial reports its drag on. Keeps existing registrations.
void registerThermostatTestServices() {
  registerTestScreenService();
  if (!locator.isRegistered<EventBus>()) {
    locator.registerSingleton<EventBus>(EventBus());
  }
}

/// Reads the controller now, as a hint or the poll would.
Future<void> refreshNow(WidgetTester tester) =>
    (tester.state(find.byType(VirtualThermostatDeviceDetail)) as dynamic)
            .refreshNow()
        as Future<void>;

/// A 480 × 480 screen: the square layout, with the rail beside the dial.
Future<void> squareScreen(WidgetTester tester) async {
  // One design px is one logical px at DPR 2. The default service is
  // disposed with its registration, so its binding observer goes too.
  await locator.unregister<ScreenService>(
    disposingFunction: (screen) => screen.dispose(),
  );
  locator.registerSingleton<ScreenService>(
    ScreenService(screenWidth: 480, screenHeight: 480, pixelRatio: 2),
    dispose: (screen) => screen.dispose(),
  );
  addTearDown(() async {
    await locator.unregister<ScreenService>();
    registerTestScreenService();
  });
  tester.view.physicalSize = const Size(480, 480);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

/// The screen inside a localized app, as the panel shows it.
Widget thermostatApp(Widget home, {Locale? locale}) => MaterialApp(
  locale: locale,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: home,
);

/// Opens the thermostat's Details layer once; it stays open across pumps.
Future<void> openDetails(WidgetTester tester) async {
  if (find
      .byKey(const ValueKey('thermostat-details-panel'))
      .evaluate()
      .isNotEmpty) {
    return;
  }
  await tester.tap(find.byKey(const ValueKey('thermostat-details')));
  await tester.pump();
}

/// The rows of the open Details layer, as label → value. Opens it first.
Future<Map<String, String>> details(WidgetTester tester) async {
  await openDetails(tester);
  final panel = tester.widget<ThermostatDetailsPanel>(
    find.byKey(const ValueKey('thermostat-details-panel')),
  );

  return {
    for (final section in panel.sections)
      for (final row in section.rows) row.label: row.value,
  };
}

/// The value of the Details row [label]; null when there is no such row.
Future<String?> detail(WidgetTester tester, String label) async =>
    (await details(tester))[label];

/// Expects the Details row [label] to read [value] (null: no such row).
Future<void> expectDetail(
  WidgetTester tester,
  String label,
  Object? value,
) async {
  expect(await detail(tester, label), value, reason: 'Details row "$label"');
}

/// The status line's text.
String statusText(WidgetTester tester) {
  final status = find.byKey(const ValueKey('thermostat-status'));
  if (status.evaluate().isEmpty) return '';

  return tester.widget<ThermostatStatusLine>(status).text;
}

/// Closes the Details layer, so the controls are back.
Future<void> closeDetails(WidgetTester tester) async {
  if (find
      .byKey(const ValueKey('thermostat-details-panel'))
      .evaluate()
      .isEmpty) {
    return;
  }
  await tester.tap(find.byKey(const ValueKey('thermostat-details')));
  await tester.pump();
}

/// A mode in the mode row.
Finder mode(String label) => find.descendant(
  of: find.byKey(const ValueKey('thermostat-modes')),
  matching: find.text(label),
);

/// A preset in the preset row.
Finder preset(String label) => find.descendant(
  of: find.byKey(const ValueKey('thermostat-presets')),
  matching: find.text(label),
);

/// The dial's plus.
final plus = find.descendant(
  of: find.byKey(const ValueKey('thermostat-dial')),
  matching: find.byIcon(MdiIcons.plus),
);

/// Plus with the Details layer closed, then the dial's 500 ms button
/// debounce.
Future<void> raise(WidgetTester tester) async {
  await closeDetails(tester);
  await tester.tap(plus);
  await tester.pump(const Duration(milliseconds: 600));
  await tester.pump();
}

/// Taps [label] in the mode row with the Details layer closed.
Future<void> chooseMode(WidgetTester tester, String label) async {
  await closeDetails(tester);
  await tester.tap(mode(label));
  await tester.pump();
}
