import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/display_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_slider.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_toggle.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';

import '../../helpers/screen_service.dart';
import '../../modules/displays/display_fixtures.dart';

class _DeviceControl extends Mock implements DeviceControlService {}

class _Preferences extends ChangeNotifier implements LocalPreferencesService {
  @override
  bool get screenPowerOff => false;

  @override
  AppAccent get accent => AppAccent.blue;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The settings of a display; the test answers what is saved.
class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  final SettingChoices choices = SettingChoices();

  DisplayModel _display = DisplayModel.fromJson(displayJson());
  final List<(bool, Completer<bool>)> saved = [];
  final List<(int, Completer<bool>)> savedBrightness = [];

  void set({required bool doorbellOverlay}) {
    _display = _display.copyWith(doorbellOverlay: doorbellOverlay);
    notifyListeners();
  }

  @override
  DisplayModel get display => _display;

  @override
  bool get hasDarkMode => _display.darkMode;

  @override
  int get brightness => _display.brightness;

  @override
  int get screenLockDuration => _display.screenLockDuration;

  @override
  bool get hasScreenSaver => _display.screenSaver;

  @override
  bool get hasDoorbellOverlay => _display.doorbellOverlay;

  @override
  Future<bool> setDisplayDoorbellOverlay(bool enabled) async {
    final answer = Completer<bool>();
    saved.add((enabled, answer));
    final success = await answer.future;
    if (success) set(doorbellOverlay: enabled);

    return success;
  }

  @override
  Future<bool> setDisplayBrightness(int brightness) async {
    final answer = Completer<bool>();
    savedBrightness.add((brightness, answer));
    final success = await answer.future;
    if (success) {
      _display = _display.copyWith(brightness: brightness);
      notifyListeners();
    }

    return success;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      // The units, which this display leaves to the system.
      invocation.isGetter ? null : super.noSuchMethod(invocation);
}

void main() {
  late _Display display;
  late _DeviceControl device;

  setUp(() {
    registerTestScreenService();
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    display = _Display();
    device = _DeviceControl();
    when(() => device.setBrightness(any())).thenAnswer((_) async => true);
    locator
      ..registerSingleton<DisplayRepository>(display)
      ..registerSingleton<DeviceControlService>(device)
      ..registerSingleton<LocalPreferencesService>(_Preferences());
  });

  tearDown(() {
    locator
      ..unregister<DisplayRepository>()
      ..unregister<DeviceControlService>()
      ..unregister<LocalPreferencesService>();
  });

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1280, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.lightTheme,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const DisplaySettingsPage(),
      ),
    );
  }

  final toggle = find.descendant(
    of: find.ancestor(
      of: find.text('Show doorbell rings'),
      matching: find.byType(SettingsSwitchRow),
    ),
    matching: find.byType(SettingsToggle),
  );
  bool isOn(WidgetTester tester) => tester.widget<SettingsToggle>(toggle).value;

  testWidgets('switches the doorbell rings off and on', (tester) async {
    await pump(tester);
    expect(isOn(tester), isTrue);
    expect(
      find.text(
        "Wake this display and show the doorbell's camera when someone rings.",
      ),
      findsOneWidget,
    );

    await tester.tap(toggle);
    await tester.pump();
    expect(isOn(tester), isFalse);
    expect(display.saved.single.$1, isFalse);

    display.saved.single.$2.complete(true);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(isOn(tester), isFalse);
    expect(find.text('Save settings failed.'), findsNothing);

    await tester.tap(toggle);
    await tester.pump();
    expect(display.saved.last.$1, isTrue);
    display.saved.last.$2.complete(true);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(isOn(tester), isTrue);
  });

  testWidgets('goes back when saving fails, and says so', (tester) async {
    await pump(tester);
    await tester.tap(toggle);
    await tester.pump();
    expect(isOn(tester), isFalse);

    display.saved.single.$2.complete(false);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(isOn(tester), isTrue);
    expect(find.text('Save settings failed.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('shows what is stored after a failure, whatever was tapped', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(toggle);
    await tester.pump();
    await tester.tap(toggle);
    await tester.pump();
    expect(display.saved.map((s) => s.$1), [false, true]);

    for (final (_, answer) in display.saved) {
      answer.complete(false);
    }
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(isOn(tester), isTrue);
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets('keeps the last switch while an earlier one is saved', (
    tester,
  ) async {
    await pump(tester);
    await tester.tap(toggle);
    await tester.pump();
    await tester.tap(toggle);
    await tester.pump();
    expect(isOn(tester), isTrue);

    display.saved.first.$2.complete(true);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(display.hasDoorbellOverlay, isFalse);
    expect(isOn(tester), isTrue);

    display.saved.last.$2.complete(true);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(isOn(tester), isTrue);
    expect(find.text('Save settings failed.'), findsNothing);
  });

  testWidgets('only the last switch says that saving failed', (tester) async {
    await pump(tester);
    await tester.tap(toggle);
    await tester.pump();
    await tester.tap(toggle);
    await tester.pump();

    display.saved.first.$2.complete(false);
    await tester.pump();
    display.saved.last.$2.complete(true);
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    expect(isOn(tester), isTrue);
    expect(find.text('Save settings failed.'), findsNothing);
  });

  testWidgets('follows the admin', (tester) async {
    await pump(tester);
    display.set(doorbellOverlay: false);
    await tester.pump();
    expect(isOn(tester), isFalse);
  });

  int shown(WidgetTester tester) =>
      (tester.widget<SettingsSlider>(find.byType(SettingsSlider)).value * 100)
          .round();
  Future<void> drag(WidgetTester tester, int percent) async {
    tester.widget<SettingsSlider>(find.byType(SettingsSlider)).onChanged!(
      percent / 100,
    );
    await tester.pump();
  }

  testWidgets('saves the brightness when another setting is saved meanwhile', (
    tester,
  ) async {
    await pump(tester);
    await drag(tester, 40);
    // The brightness waits for the finger to rest; the display changes first.
    display.set(doorbellOverlay: false);
    await tester.pump(const Duration(milliseconds: 500));
    expect(shown(tester), 40);
    expect(display.savedBrightness.single.$1, 40);

    display.set(doorbellOverlay: true);
    await tester.pump();
    expect(shown(tester), 40);

    display.savedBrightness.single.$2.complete(true);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(shown(tester), 40);

    // Once saved, the slider follows the admin again.
    display._display = display._display.copyWith(brightness: 70);
    display.set(doorbellOverlay: true);
    await tester.pump();
    expect(shown(tester), 70);
  });

  testWidgets('keeps the last brightness while an earlier one is saved', (
    tester,
  ) async {
    await pump(tester);
    await drag(tester, 40);
    await tester.pump(const Duration(milliseconds: 500));
    await drag(tester, 60);

    // The answer to the first one does not touch the slider or the screen.
    display.savedBrightness.single.$2.complete(false);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(shown(tester), 60);
    expect(find.text('Save settings failed.'), findsNothing);
    verify(() => device.setBrightness(any())).called(2);

    expect(display.savedBrightness.last.$1, 60);
    display.savedBrightness.last.$2.complete(false);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(shown(tester), 100);
    expect(find.text('Save settings failed.'), findsOneWidget);
    verify(() => device.setBrightness(100)).called(1);
    await tester.pump(const Duration(seconds: 10));
  });

  testWidgets(
    'command mode keeps the slider optimistic without a second hardware path',
    (tester) async {
      display.choices.usesHardwareCommands = true;
      await pump(tester);
      await drag(tester, 40);
      await drag(tester, 60);
      await tester.pump(const Duration(milliseconds: 500));
      expect(shown(tester), 60);
      expect(display.savedBrightness.single.$1, 60);
      display.savedBrightness.single.$2.complete(true);
      await tester.pump();
      expect(shown(tester), 60);
      verifyZeroInteractions(device);
    },
  );

  testWidgets('sets the stored brightness when saving is done', (tester) async {
    await pump(tester);
    await drag(tester, 40);
    await tester.pump(const Duration(milliseconds: 500));
    // An older display sets the screen to another brightness meanwhile.
    await device.setBrightness(30);
    display.savedBrightness.single.$2.complete(true);
    await tester.pump();

    verifyInOrder([
      () => device.setBrightness(40),
      () => device.setBrightness(30),
      () => device.setBrightness(40),
    ]);
  });

  testWidgets('saves the brightness when the page is left at once', (
    tester,
  ) async {
    await pump(tester);
    await drag(tester, 40);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(milliseconds: 500));
    expect(display.savedBrightness.single.$1, 40);

    // It can not be saved: the screen does not stay at it.
    display.savedBrightness.single.$2.complete(false);
    await tester.pump(const Duration(seconds: 1));
    verify(() => device.setBrightness(100)).called(1);
  });

  testWidgets('a page opened again shows the choice that is still saved', (
    tester,
  ) async {
    await pump(tester);
    await drag(tester, 40);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpWidget(const SizedBox());
    await pump(tester);
    expect(shown(tester), 40);

    display.savedBrightness.single.$2.complete(false);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pump();
    expect(shown(tester), 100);
  });

  testWidgets('a page that was left does not undo a newer choice', (
    tester,
  ) async {
    await pump(tester);
    await drag(tester, 40);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpWidget(const SizedBox());
    await pump(tester);
    await drag(tester, 60);
    clearInteractions(device);

    // The answer to the page that was left.
    display.savedBrightness.single.$2.complete(true);
    await tester.pump();
    expect(shown(tester), 60);
    verifyZeroInteractions(device);

    await tester.pump(const Duration(milliseconds: 500));
    display.savedBrightness.last.$2.complete(true);
    await tester.pump();
    expect(shown(tester), 60);
    verify(() => device.setBrightness(60)).called(1);
  });

  testWidgets('does not save a choice made before a reset', (tester) async {
    await pump(tester);
    await drag(tester, 40);
    clearInteractions(device);
    display.choices.clear();
    await tester.pump(const Duration(seconds: 1));
    expect(display.savedBrightness, isEmpty);
    expect(shown(tester), 100);
    verifyZeroInteractions(device);
  });
}
