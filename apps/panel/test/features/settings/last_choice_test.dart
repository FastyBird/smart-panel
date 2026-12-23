import 'dart:async';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/services/visual_density.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/display_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/language_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/pages/weather_settings.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/displays/models/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:fastybird_smart_panel/modules/system/models/system.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:fastybird_smart_panel/modules/weather/models/location.dart';
import 'package:fastybird_smart_panel/modules/weather/service.dart';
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

class _Config extends Mock implements ConfigModuleService {}

class _SystemConfig extends Mock
    implements ModuleConfigRepository<SystemConfigModel> {}

class _Weather extends ChangeNotifier implements WeatherService {
  @override
  List<WeatherLocationModel> get locations => [
    for (final name in ['Prague', 'Brno', 'Ostrava'])
      WeatherLocationModel(
        id: name.toLowerCase(),
        name: name,
        type: 'weather',
        createdAt: DateTime(2026),
      ),
  ];

  @override
  bool get hasLoadedLocations => true;

  @override
  WeatherLocationModel? get primaryLocation => locations.first;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The choices of a display; the test answers what is saved.
class _Display extends ChangeNotifier implements DisplayRepository {
  @override
  final SettingChoices choices = SettingChoices();

  DisplayModel _display = DisplayModel.fromJson(displayJson());
  final List<Completer<bool>> answers = [];

  Future<bool> _save(DisplayModel Function(DisplayModel display) change) async {
    final answer = Completer<bool>();
    answers.add(answer);
    final success = await answer.future;
    if (success) {
      _display = change(_display);
      notifyListeners();
    }

    return success;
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
  TemperatureUnit? get temperatureUnit => _display.temperatureUnit;

  @override
  NumberFormatSetting? get numberFormat => _display.numberFormat;

  @override
  String? get weatherLocationId => _display.weatherLocationId;

  @override
  Future<bool> setTemperatureUnit(TemperatureUnit? unit) =>
      _save((d) => d.copyWith(temperatureUnit: unit));

  @override
  Future<bool> setNumberFormat(NumberFormatSetting? format) =>
      _save((d) => d.copyWith(numberFormat: format));

  @override
  Future<bool> setWeatherLocationId(String? locationId) =>
      _save((d) => d.copyWith(weatherLocationId: locationId));

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      // The other units, which this display leaves to the system.
      invocation.isGetter ? null : super.noSuchMethod(invocation);
}

void main() {
  late _Display display;

  setUp(() {
    registerTestScreenService();
    if (!locator.isRegistered<VisualDensityService>()) {
      locator.registerSingleton(VisualDensityService(pixelRatio: 2));
    }
    display = _Display();
    final config = _Config();
    final system = _SystemConfig();
    when(
      () => config.getModuleRepository<SystemConfigModel>('system-module'),
    ).thenReturn(system);
    when(() => system.fetchConfiguration()).thenAnswer((_) async {});
    locator
      ..registerSingleton<DisplayRepository>(display)
      ..registerSingleton<DeviceControlService>(_DeviceControl())
      ..registerSingleton<LocalPreferencesService>(_Preferences())
      ..registerSingleton<ConfigModuleService>(config)
      ..registerSingleton<WeatherService>(_Weather());
  });

  tearDown(() {
    locator
      ..unregister<DisplayRepository>()
      ..unregister<DeviceControlService>()
      ..unregister<LocalPreferencesService>()
      ..unregister<ConfigModuleService>()
      ..unregister<WeatherService>();
  });

  // A value row shows the choice and opens a dialog; Weather picks a radio row.
  String valueShown(WidgetTester tester, String setting) =>
      tester.widget<SettingsValueRow>(find.widgetWithText(SettingsValueRow, setting)).value;
  Future<void> valueChoose(WidgetTester tester, String setting, String option) async {
    final row = find.widgetWithText(SettingsValueRow, setting);
    await tester.ensureVisible(row);
    await tester.tap(row);
    await tester.pumpAndSettle();
    await tester.tap(find.text(option).last);
    await tester.pumpAndSettle();
  }

  String radioShown(WidgetTester tester, String _) =>
      tester.widgetList<SettingsRadioRow>(find.byType(SettingsRadioRow)).firstWhere((row) => row.selected).label;
  Future<void> radioChoose(WidgetTester tester, String _, String option) async {
    await tester.tap(find.widgetWithText(SettingsRadioRow, option));
    await tester.pumpAndSettle();
  }

  for (final (page, setting, first, last, message, radio) in const [
    (
      DisplaySettingsPage() as Widget,
      'Temperature',
      'Celsius (°C)',
      'Fahrenheit (°F)',
      'Save settings failed.',
      false,
    ),
    (
      LanguageSettingsPage() as Widget,
      'Number format',
      '1,234.56',
      '1.234,56',
      'Save settings failed.',
      false,
    ),
    (
      WeatherSettingsPage() as Widget,
      'Weather location',
      'Brno',
      'Ostrava',
      'Action could not be processed',
      true,
    ),
  ]) {
    String shown(WidgetTester tester) => radio ? radioShown(tester, setting) : valueShown(tester, setting);
    Future<void> choose(WidgetTester tester, String option) =>
        radio ? radioChoose(tester, setting, option) : valueChoose(tester, setting, option);

    testWidgets('only the last choice counts: $setting', (tester) async {
      tester.view.physicalSize = const Size(1280, 1600);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: page,
        ),
      );
      expect(shown(tester), 'System default');

      // The first one fails while the second one is on its way.
      await choose(tester, first);
      await choose(tester, last);
      display.answers[0].complete(false);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(shown(tester), last);
      expect(find.text(message), findsNothing);

      display.answers[1].complete(true);
      await tester.pump();
      expect(shown(tester), last);

      // The last one fails: the page goes back to what is stored.
      await choose(tester, first);
      expect(shown(tester), first);
      display.answers[2].complete(false);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(shown(tester), last);
      expect(find.text(message), findsOneWidget);
      await tester.pump(const Duration(seconds: 10));
    });
  }
}
