import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/accent_swatch_picker.dart';
import 'package:fastybird_smart_panel/core/widgets/mode_selector.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/setting_saver.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_selection_dialog.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/system/types/configuration.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

enum _Setting {
  darkMode,
  brightness,
  screenLockDuration,
  screenSaver,
  doorbellOverlay,
  temperatureUnit,
  windSpeedUnit,
  pressureUnit,
  precipitationUnit,
  distanceUnit,
}

/// The screen lock delays to choose from, in seconds; 0 is never.
const List<int> screenLockDelays = [15, 30, 60, 120, 300, 600, 1800, 0];

/// A screen lock delay as words: "Never", "30 seconds", "5 minutes".
String screenLockDelayLabel(AppLocalizations localizations, int seconds) {
  if (seconds == 0) return localizations.settings_display_screen_lock_never;
  if (seconds % 60 == 0) {
    return localizations.settings_duration_minutes(seconds ~/ 60);
  }

  return localizations.settings_duration_seconds(seconds);
}

class DisplaySettingsPage extends StatefulWidget {
  const DisplaySettingsPage({super.key});

  @override
  State<DisplaySettingsPage> createState() => _DisplaySettingsPageState();
}

class _DisplaySettingsPageState extends State<DisplaySettingsPage>
    with SettingSaver {
  final DisplayRepository _repository = locator<DisplayRepository>();
  final DeviceControlService _deviceControl = locator<DeviceControlService>();
  final LocalPreferencesService _localPrefs =
      locator<LocalPreferencesService>();

  bool get _isDarkMode => shown(_Setting.darkMode, _repository.hasDarkMode);

  int get _brightness => shown(_Setting.brightness, _repository.brightness);

  int get _screenLockDuration =>
      shown(_Setting.screenLockDuration, _repository.screenLockDuration);

  bool get _hasScreenSaver =>
      shown(_Setting.screenSaver, _repository.hasScreenSaver);

  bool get _hasDoorbellOverlay =>
      shown(_Setting.doorbellOverlay, _repository.hasDoorbellOverlay);

  late bool _screenPowerOff;

  late AppAccent _accent;

  // Unit overrides (null = system default)
  TemperatureUnit? get _temperatureUnit =>
      shown(_Setting.temperatureUnit, _repository.temperatureUnit);
  WindSpeedUnit? get _windSpeedUnit =>
      shown(_Setting.windSpeedUnit, _repository.windSpeedUnit);
  PressureUnit? get _pressureUnit =>
      shown(_Setting.pressureUnit, _repository.pressureUnit);
  PrecipitationUnit? get _precipitationUnit =>
      shown(_Setting.precipitationUnit, _repository.precipitationUnit);
  DistanceUnit? get _distanceUnit =>
      shown(_Setting.distanceUnit, _repository.distanceUnit);

  @override
  void initState() {
    super.initState();

    _syncStateWithRepository();

    _repository.addListener(_syncStateWithRepository);
  }

  @override
  void dispose() {
    _repository.removeListener(_syncStateWithRepository);
    super.dispose();
  }

  void _syncStateWithRepository() {
    setState(() {
      _screenPowerOff = _localPrefs.screenPowerOff;
      _accent = _localPrefs.accent;
    });
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;

    // The page's own theme: _isDarkMode changes before the app theme does.
    final themeData = _isDarkMode ? AppTheme.darkTheme : AppTheme.lightTheme;

    return AnimatedTheme(
      duration: const Duration(milliseconds: 500),
      curve: Curves.easeInOut,
      data: themeData,
      child: SettingsPage(
        title: localizations.settings_display_settings_title,
        entries: [
          SettingsItem(
            SettingsPanel(
              title: localizations.settings_display_settings_accent_title,
              value: AccentSwatchPicker.labelFor(localizations, _accent),
              child: AccentSwatchPicker(
                value: _accent,
                onChanged: _handleAccentChange,
                showPreview: !locator<ScreenService>().isSquare,
              ),
            ),
            wide: true,
          ),
          SettingsItem(
            SettingsSegmentRow<bool>(
              label: localizations.settings_display_settings_theme_mode_title,
              value: _isDarkMode,
              options: [
                ModeOption(
                  value: false,
                  label: localizations.settings_display_settings_theme_light,
                  icon: MdiIcons.weatherSunny,
                ),
                ModeOption(
                  value: true,
                  label: localizations.settings_display_settings_theme_dark,
                  icon: MdiIcons.weatherNight,
                ),
              ],
              onChanged: _handleDarkModeChange,
            ),
          ),
          SettingsItem(
            SettingsSwitchRow(
              label: localizations.settings_display_settings_screen_saver_title,
              subtitle: localizations
                  .settings_display_settings_screen_saver_description,
              value: _hasScreenSaver,
              onChanged: _handleScreenSaverChange,
            ),
          ),
          SettingsItem(
            SettingsValueRow(
              label: localizations.settings_display_settings_screen_lock_title,
              value: screenLockDelayLabel(localizations, _screenLockDuration),
              onTap: () => _pickScreenLockDelay(localizations),
            ),
          ),
          SettingsItem(
            SettingsSwitchRow(
              label: localizations
                  .settings_display_settings_screen_power_off_title,
              subtitle: localizations
                  .settings_display_settings_screen_power_off_description,
              value: _screenPowerOff,
              onChanged: _handleScreenPowerOffChange,
            ),
          ),
          SettingsItem(
            SettingsSliderRow(
              label: localizations.settings_display_settings_brightness_title,
              value: _brightness / 100.0,
              onChanged: (v) => _handleBrightnessChange(v * 100),
            ),
          ),
          SettingsItem(
            SettingsSwitchRow(
              label: localizations
                  .settings_display_settings_doorbell_overlay_title,
              subtitle: localizations
                  .settings_display_settings_doorbell_overlay_description,
              value: _hasDoorbellOverlay,
              onChanged: _handleDoorbellOverlayChange,
            ),
          ),
          SettingsSection(
            localizations.settings_display_settings_unit_overrides_section,
          ),
          SettingsItem(
            _unitRow<TemperatureUnit>(
              localizations,
              label: localizations
                  .settings_display_settings_temperature_unit_title,
              current: _temperatureUnit,
              units: {
                TemperatureUnit.celsius: localizations.unit_celsius,
                TemperatureUnit.fahrenheit: localizations.unit_fahrenheit,
              },
              onChanged: _handleTemperatureUnitChange,
            ),
          ),
          SettingsItem(
            _unitRow<WindSpeedUnit>(
              localizations,
              label:
                  localizations.settings_display_settings_wind_speed_unit_title,
              current: _windSpeedUnit,
              units: {
                WindSpeedUnit.metersPerSecond: localizations.unit_wind_speed_ms,
                WindSpeedUnit.kilometersPerHour:
                    localizations.unit_wind_speed_kmh,
                WindSpeedUnit.milesPerHour: localizations.unit_wind_speed_mph,
                WindSpeedUnit.knots: localizations.unit_wind_speed_knots,
              },
              onChanged: _handleWindSpeedUnitChange,
            ),
          ),
          SettingsItem(
            _unitRow<PressureUnit>(
              localizations,
              label:
                  localizations.settings_display_settings_pressure_unit_title,
              current: _pressureUnit,
              units: {
                PressureUnit.hectopascal: localizations.unit_pressure_hpa,
                PressureUnit.millibar: localizations.unit_pressure_mbar,
                PressureUnit.inchesOfMercury: localizations.unit_pressure_inhg,
                PressureUnit.millimetersOfMercury:
                    localizations.unit_pressure_mmhg,
              },
              onChanged: _handlePressureUnitChange,
            ),
          ),
          SettingsItem(
            _unitRow<PrecipitationUnit>(
              localizations,
              label: localizations
                  .settings_display_settings_precipitation_unit_title,
              current: _precipitationUnit,
              units: {
                PrecipitationUnit.millimeters:
                    localizations.unit_precipitation_mm,
                PrecipitationUnit.inches:
                    localizations.unit_precipitation_inches,
              },
              onChanged: _handlePrecipitationUnitChange,
            ),
          ),
          SettingsItem(
            _unitRow<DistanceUnit>(
              localizations,
              label:
                  localizations.settings_display_settings_distance_unit_title,
              current: _distanceUnit,
              units: {
                DistanceUnit.kilometers: localizations.unit_distance_km,
                DistanceUnit.miles: localizations.unit_distance_miles,
                DistanceUnit.meters: localizations.unit_distance_meters,
                DistanceUnit.feet: localizations.unit_distance_feet,
              },
              onChanged: _handleDistanceUnitChange,
            ),
          ),
        ],
      ),
    );
  }

  /// A unit row: "System default" first, then each unit. A choice of the
  /// system default saves no override (null).
  Widget _unitRow<U extends Object>(
    AppLocalizations localizations, {
    required String label,
    required U? current,
    required Map<U, String> units,
    required Future<void> Function(U? unit) onChanged,
  }) {
    final systemDefault = localizations.unit_system_default;

    return SettingsValueRow(
      label: label,
      value: current == null
          ? systemDefault
          : units[current] ?? current.toString(),
      onTap: () async {
        // A dismissed dialog answers null, so the default is its own option.
        final result = await showSettingsSelectionDialog<_UnitChoice<U>>(
          context: context,
          title: label,
          currentValue: _UnitChoice(current),
          options: [
            SelectionOption(value: _UnitChoice<U>(null), label: systemDefault),
            for (final entry in units.entries)
              SelectionOption(
                value: _UnitChoice(entry.key),
                label: entry.value,
              ),
          ],
        );

        if (result != null && mounted) {
          await onChanged(result.unit);
        }
      },
    );
  }

  Future<void> _pickScreenLockDelay(AppLocalizations localizations) async {
    final result = await showSettingsSelectionDialog<int>(
      context: context,
      title: localizations.settings_display_settings_screen_lock_title,
      currentValue: _screenLockDuration,
      options: [
        for (final seconds in screenLockDelays)
          SelectionOption(
            value: seconds,
            label: screenLockDelayLabel(localizations, seconds),
          ),
      ],
    );

    if (result != null && mounted) {
      await _handleScreenLockDurationChange(result);
    }
  }

  Future<void> _handleDarkModeChange(bool state) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.darkMode,
      state,
      save: _repository.setDisplayDarkMode,
    );
  }

  Future<void> _handleBrightnessChange(double value) async {
    await saveSetting(
      _Setting.brightness,
      value.round(),
      save: _repository.setDisplayBrightness,
      apply: () => _deviceControl.setBrightness(_brightness),
      settle: true,
    );
  }

  Future<void> _handleScreenLockDurationChange(int? value) async {
    if (value == null) return;

    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.screenLockDuration,
      value,
      save: _repository.setDisplayScreenLockDuration,
    );
  }

  Future<void> _handleAccentChange(AppAccent accent) async {
    HapticFeedback.selectionClick();

    setState(() {
      _accent = accent;
    });

    // Applies at once: the app rebuilds its theme in the new accent.
    try {
      await _localPrefs.setAccent(accent);
    } catch (_) {
      if (!mounted) return;

      // Show what is stored, so tapping the swatch again retries.
      setState(() {
        _accent = _localPrefs.accent;
      });

      Toast.showError(
        context,
        message: AppLocalizations.of(context)!.settings_save_failed,
      );
    }
  }

  void _handleScreenPowerOffChange(bool state) {
    HapticFeedback.lightImpact();

    setState(() {
      _screenPowerOff = state;
    });

    _localPrefs.setScreenPowerOff(state);
  }

  Future<void> _handleScreenSaverChange(bool state) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.screenSaver,
      state,
      save: _repository.setDisplayScreenSaver,
    );
  }

  Future<void> _handleDoorbellOverlayChange(bool state) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.doorbellOverlay,
      state,
      save: _repository.setDisplayDoorbellOverlay,
    );
  }

  Future<void> _handleTemperatureUnitChange(TemperatureUnit? unit) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.temperatureUnit,
      unit,
      save: _repository.setTemperatureUnit,
    );
  }

  Future<void> _handleWindSpeedUnitChange(WindSpeedUnit? unit) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.windSpeedUnit,
      unit,
      save: _repository.setWindSpeedUnit,
    );
  }

  Future<void> _handlePressureUnitChange(PressureUnit? unit) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.pressureUnit,
      unit,
      save: _repository.setPressureUnit,
    );
  }

  Future<void> _handlePrecipitationUnitChange(PrecipitationUnit? unit) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.precipitationUnit,
      unit,
      save: _repository.setPrecipitationUnit,
    );
  }

  Future<void> _handleDistanceUnitChange(DistanceUnit? unit) async {
    HapticFeedback.lightImpact();

    await saveSetting(
      _Setting.distanceUnit,
      unit,
      save: _repository.setDistanceUnit,
    );
  }
}

/// A unit in a selection dialog, where null is the system default.
@immutable
class _UnitChoice<U> {
  const _UnitChoice(this.unit);

  final U? unit;

  @override
  bool operator ==(Object other) =>
      other is _UnitChoice<U> && other.unit == unit;

  @override
  int get hashCode => unit.hashCode;
}
