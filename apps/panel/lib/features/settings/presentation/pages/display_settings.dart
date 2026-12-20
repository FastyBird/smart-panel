import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/local_preferences.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/accent_swatch_picker.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/section_heading.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/setting_saver.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_card.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_dropdown_value.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_selection_dialog.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_slider.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_toggle.dart';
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

class DisplaySettingsPage extends StatefulWidget {
	const DisplaySettingsPage({super.key});

	@override
	State<DisplaySettingsPage> createState() => _DisplaySettingsPageState();
}

class _DisplaySettingsPageState extends State<DisplaySettingsPage>
		with SettingSaver {
	final DisplayRepository _repository = locator<DisplayRepository>();
	final DeviceControlService _deviceControl = locator<DeviceControlService>();
	final LocalPreferencesService _localPrefs = locator<LocalPreferencesService>();

	late bool _isDarkMode;

	late int _brightness;

	late int _screenLockDuration;

	late bool _hasScreenSaver;

	late bool _hasDoorbellOverlay;

	late bool _screenPowerOff;

	late AppAccent _accent;

	// Unit override state (null = system default)
	TemperatureUnit? _temperatureUnit;
	WindSpeedUnit? _windSpeedUnit;
	PressureUnit? _pressureUnit;
	PrecipitationUnit? _precipitationUnit;
	DistanceUnit? _distanceUnit;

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
			if (!isSaving(_Setting.darkMode)) {
				_isDarkMode = _repository.hasDarkMode;
			}
			if (!isSaving(_Setting.brightness)) {
				_brightness = _repository.brightness;
			}
			if (!isSaving(_Setting.screenLockDuration)) {
				_screenLockDuration = _repository.screenLockDuration;
			}
			if (!isSaving(_Setting.screenSaver)) {
				_hasScreenSaver = _repository.hasScreenSaver;
			}
			if (!isSaving(_Setting.doorbellOverlay)) {
				_hasDoorbellOverlay = _repository.hasDoorbellOverlay;
			}
			_screenPowerOff = _localPrefs.screenPowerOff;
			_accent = _localPrefs.accent;
			if (!isSaving(_Setting.temperatureUnit)) {
				_temperatureUnit = _repository.temperatureUnit;
			}
			if (!isSaving(_Setting.windSpeedUnit)) {
				_windSpeedUnit = _repository.windSpeedUnit;
			}
			if (!isSaving(_Setting.pressureUnit)) {
				_pressureUnit = _repository.pressureUnit;
			}
			if (!isSaving(_Setting.precipitationUnit)) {
				_precipitationUnit = _repository.precipitationUnit;
			}
			if (!isSaving(_Setting.distanceUnit)) {
				_distanceUnit = _repository.distanceUnit;
			}
		});
	}

	static const Map<int, String> _screenLockDurationLabels = {
		15: '15s',
		30: '30s',
		60: '1min',
		120: '2min',
		300: '5min',
		600: '10min',
		1800: '30min',
		0: 'Never',
	};

	@override
	Widget build(BuildContext context) {
		final localizations = AppLocalizations.of(context)!;

		// The page's own brightness: _isDarkMode changes before the app theme does.
		final accent = AppAccentPalette.of(
			_accent,
			_isDarkMode ? Brightness.dark : Brightness.light,
		);
		final primaryColor = accent.text;
		final primaryBg = accent.soft;
		final infoColor = _isDarkMode ? AppColorsDark.info : AppColorsLight.info;
		final infoBg = _isDarkMode ? AppColorsDark.infoLight5 : AppColorsLight.infoLight9;

		final systemDefaultLabel = localizations.unit_system_default;

		final temperatureLabels = {
			TemperatureUnit.celsius.value: localizations.unit_celsius,
			TemperatureUnit.fahrenheit.value: localizations.unit_fahrenheit,
		};

		final windSpeedLabels = {
			WindSpeedUnit.metersPerSecond.value: localizations.unit_wind_speed_ms,
			WindSpeedUnit.kilometersPerHour.value: localizations.unit_wind_speed_kmh,
			WindSpeedUnit.milesPerHour.value: localizations.unit_wind_speed_mph,
			WindSpeedUnit.knots.value: localizations.unit_wind_speed_knots,
		};

		final pressureLabels = {
			PressureUnit.hectopascal.value: localizations.unit_pressure_hpa,
			PressureUnit.millibar.value: localizations.unit_pressure_mbar,
			PressureUnit.inchesOfMercury.value: localizations.unit_pressure_inhg,
			PressureUnit.millimetersOfMercury.value: localizations.unit_pressure_mmhg,
		};

		final precipitationLabels = {
			PrecipitationUnit.millimeters.value: localizations.unit_precipitation_mm,
			PrecipitationUnit.inches.value: localizations.unit_precipitation_inches,
		};

		final distanceLabels = {
			DistanceUnit.kilometers.value: localizations.unit_distance_km,
			DistanceUnit.miles.value: localizations.unit_distance_miles,
			DistanceUnit.meters.value: localizations.unit_distance_meters,
			DistanceUnit.feet.value: localizations.unit_distance_feet,
		};

		// Left column cards (landscape) / top cards (portrait)
		final leftCards = <Widget>[
			// Accent colour (stored on this panel until spaces have an accent field)
			SettingsCard(
				icon: MdiIcons.paletteOutline,
				iconColor: primaryColor,
				iconBgColor: primaryBg,
				label: localizations.settings_display_settings_accent_title,
				description: localizations.settings_display_settings_accent_description,
				trailing: Text(
					AccentSwatchPicker.labelFor(localizations, _accent),
					style: TextStyle(
						fontSize: AppFontSize.small,
						color: Theme.of(context).neutrals.textSecondary,
					),
				),
				bottom: AccentSwatchPicker(
					value: _accent,
					onChanged: _handleAccentChange,
					showPreview: !locator<ScreenService>().isSquare,
				),
			),
			// Theme Mode
			SettingsCard(
				icon: MdiIcons.weatherNight,
				iconColor: primaryColor,
				iconBgColor: primaryBg,
				label: localizations.settings_display_settings_theme_mode_title,
				description: localizations.settings_display_settings_theme_mode_description,
				trailing: SettingsToggle(
					value: _isDarkMode,
					onChanged: (v) => _handleDarkModeChange(v),
				),
			),
			// Screen Saver
			SettingsCard(
				icon: MdiIcons.monitorDashboard,
				iconColor: primaryColor,
				iconBgColor: primaryBg,
				label: localizations.settings_display_settings_screen_saver_title,
				description: localizations.settings_display_settings_screen_saver_description,
				trailing: SettingsToggle(
					value: _hasScreenSaver,
					onChanged: (v) => _handleScreenSaverChange(v),
				),
			),
			// Doorbell rings
			SettingsCard(
				icon: MdiIcons.bellRingOutline,
				iconColor: primaryColor,
				iconBgColor: primaryBg,
				label: localizations.settings_display_settings_doorbell_overlay_title,
				description: localizations.settings_display_settings_doorbell_overlay_description,
				trailing: SettingsToggle(
					value: _hasDoorbellOverlay,
					onChanged: (v) => _handleDoorbellOverlayChange(v),
				),
			),
			// Screen Power Off
			SettingsCard(
				icon: MdiIcons.monitorOff,
				iconColor: primaryColor,
				iconBgColor: primaryBg,
				label: localizations.settings_display_settings_screen_power_off_title,
				description: localizations.settings_display_settings_screen_power_off_description,
				trailing: SettingsToggle(
					value: _screenPowerOff,
					onChanged: (v) => _handleScreenPowerOffChange(v),
				),
			),
		];

		// Screen Lock card — right column on landscape
		final screenLockCard = SettingsCard(
			icon: MdiIcons.lockOutline,
			iconColor: primaryColor,
			iconBgColor: primaryBg,
			label: localizations.settings_display_settings_screen_lock_title,
			description: localizations.settings_display_settings_screen_lock_description,
			trailing: GestureDetector(
				onTap: () async {
					final result = await showSettingsSelectionDialog<int>(
						context: context,
						title: localizations.settings_display_settings_screen_lock_title,
						currentValue: _screenLockDuration,
						options: _screenLockDurationLabels.entries
								.map((e) => SelectionOption(
									value: e.key,
									label: e.key == 0 ? localizations.settings_display_screen_lock_never : e.value,
								))
								.toList(),
					);
					if (result != null && context.mounted) {
						_handleScreenLockDurationChange(result);
					}
				},
				child: SettingsDropdownValue(
					value: _getScreenLockLabel(_screenLockDuration, localizations),
				),
			),
		);

		// Brightness card (with slider) — placed in right column on landscape
		final brightnessCard = SettingsCard(
			icon: MdiIcons.weatherSunny,
			iconColor: primaryColor,
			iconBgColor: primaryBg,
			label: localizations.settings_display_settings_brightness_title,
			description: localizations.settings_display_settings_brightness_description,
			bottom: SettingsSlider(
				value: _brightness / 100.0,
				iconSmall: MdiIcons.weatherSunny,
				iconLarge: MdiIcons.weatherSunny,
				onChanged: (v) => _handleBrightnessChange(v * 100),
			),
		);

		// Sentinel value for "System default" in selection dialogs
		// (empty string distinguishes it from dialog dismissal which returns null)
		const systemDefaultValue = '';

		// Unit override cards
		final unitOverrideCards = <Widget>[
			SettingsCard(
				icon: MdiIcons.thermometer,
				iconColor: infoColor,
				iconBgColor: infoBg,
				label: localizations.settings_display_settings_temperature_unit_title,
				description: localizations.settings_display_settings_temperature_unit_description,
				trailing: GestureDetector(
					onTap: () async {
						final result = await showSettingsSelectionDialog<String>(
							context: context,
							title: localizations.settings_display_settings_temperature_unit_title,
							currentValue: _temperatureUnit?.value ?? systemDefaultValue,
							options: [
								SelectionOption(value: systemDefaultValue, label: systemDefaultLabel),
								...temperatureLabels.entries
										.map((e) => SelectionOption(value: e.key, label: e.value)),
							],
						);
						if (result != null && context.mounted) {
							_handleTemperatureUnitChange(result.isEmpty ? null : result);
						}
					},
					child: SettingsDropdownValue(
						value: _temperatureUnit != null
								? temperatureLabels[_temperatureUnit!.value] ?? _temperatureUnit!.value
								: systemDefaultLabel,
					),
				),
			),
			SettingsCard(
				icon: MdiIcons.weatherWindy,
				iconColor: infoColor,
				iconBgColor: infoBg,
				label: localizations.settings_display_settings_wind_speed_unit_title,
				description: localizations.settings_display_settings_wind_speed_unit_description,
				trailing: GestureDetector(
					onTap: () async {
						final result = await showSettingsSelectionDialog<String>(
							context: context,
							title: localizations.settings_display_settings_wind_speed_unit_title,
							currentValue: _windSpeedUnit?.value ?? systemDefaultValue,
							options: [
								SelectionOption(value: systemDefaultValue, label: systemDefaultLabel),
								...windSpeedLabels.entries
										.map((e) => SelectionOption(value: e.key, label: e.value)),
							],
						);
						if (result != null && context.mounted) {
							_handleWindSpeedUnitChange(result.isEmpty ? null : result);
						}
					},
					child: SettingsDropdownValue(
						value: _windSpeedUnit != null
								? windSpeedLabels[_windSpeedUnit!.value] ?? _windSpeedUnit!.value
								: systemDefaultLabel,
					),
				),
			),
			SettingsCard(
				icon: MdiIcons.speedometer,
				iconColor: infoColor,
				iconBgColor: infoBg,
				label: localizations.settings_display_settings_pressure_unit_title,
				description: localizations.settings_display_settings_pressure_unit_description,
				trailing: GestureDetector(
					onTap: () async {
						final result = await showSettingsSelectionDialog<String>(
							context: context,
							title: localizations.settings_display_settings_pressure_unit_title,
							currentValue: _pressureUnit?.value ?? systemDefaultValue,
							options: [
								SelectionOption(value: systemDefaultValue, label: systemDefaultLabel),
								...pressureLabels.entries
										.map((e) => SelectionOption(value: e.key, label: e.value)),
							],
						);
						if (result != null && context.mounted) {
							_handlePressureUnitChange(result.isEmpty ? null : result);
						}
					},
					child: SettingsDropdownValue(
						value: _pressureUnit != null
								? pressureLabels[_pressureUnit!.value] ?? _pressureUnit!.value
								: systemDefaultLabel,
					),
				),
			),
			SettingsCard(
				icon: MdiIcons.waterOutline,
				iconColor: infoColor,
				iconBgColor: infoBg,
				label: localizations.settings_display_settings_precipitation_unit_title,
				description: localizations.settings_display_settings_precipitation_unit_description,
				trailing: GestureDetector(
					onTap: () async {
						final result = await showSettingsSelectionDialog<String>(
							context: context,
							title: localizations.settings_display_settings_precipitation_unit_title,
							currentValue: _precipitationUnit?.value ?? systemDefaultValue,
							options: [
								SelectionOption(value: systemDefaultValue, label: systemDefaultLabel),
								...precipitationLabels.entries
										.map((e) => SelectionOption(value: e.key, label: e.value)),
							],
						);
						if (result != null && context.mounted) {
							_handlePrecipitationUnitChange(result.isEmpty ? null : result);
						}
					},
					child: SettingsDropdownValue(
						value: _precipitationUnit != null
								? precipitationLabels[_precipitationUnit!.value] ?? _precipitationUnit!.value
								: systemDefaultLabel,
					),
				),
			),
			SettingsCard(
				icon: MdiIcons.ruler,
				iconColor: infoColor,
				iconBgColor: infoBg,
				label: localizations.settings_display_settings_distance_unit_title,
				description: localizations.settings_display_settings_distance_unit_description,
				trailing: GestureDetector(
					onTap: () async {
						final result = await showSettingsSelectionDialog<String>(
							context: context,
							title: localizations.settings_display_settings_distance_unit_title,
							currentValue: _distanceUnit?.value ?? systemDefaultValue,
							options: [
								SelectionOption(value: systemDefaultValue, label: systemDefaultLabel),
								...distanceLabels.entries
										.map((e) => SelectionOption(value: e.key, label: e.value)),
							],
						);
						if (result != null && context.mounted) {
							_handleDistanceUnitChange(result.isEmpty ? null : result);
						}
					},
					child: SettingsDropdownValue(
						value: _distanceUnit != null
								? distanceLabels[_distanceUnit!.value] ?? _distanceUnit!.value
								: systemDefaultLabel,
					),
				),
			),
		];

		final themeData = (_isDarkMode ? AppTheme.darkTheme : AppTheme.lightTheme).copyWith(
			scaffoldBackgroundColor: _isDarkMode ? AppBgColorDark.page : AppBgColorLight.page,
		);

		return ListenableBuilder(
			listenable: locator<ScreenService>(),
			builder: (context, _) {
				final isLandscape = locator<ScreenService>().isLandscape;

				return AnimatedTheme(
					duration: const Duration(milliseconds: 500),
					curve: Curves.easeInOut,
					data: themeData,
					child: Scaffold(
						body: Column(
							children: [
								PageHeader(
									title: localizations.settings_display_settings_title,
									leading: HeaderBackButton(onTap: () => Navigator.of(context).pop()),
								),
								Expanded(
									child: isLandscape
									? VerticalScrollWithGradient(
											itemCount: 1,
											padding: EdgeInsets.only(left: AppSpacings.pMd, right: AppSpacings.pMd, bottom: AppSpacings.pMd),
											itemBuilder: (context, index) => Column(
													crossAxisAlignment: CrossAxisAlignment.start,
													children: [
														Row(
															crossAxisAlignment: CrossAxisAlignment.start,
															children: [
																Expanded(
																	child: Column(
																		mainAxisSize: MainAxisSize.min,
																		children: [
																			for (int i = 0; i < leftCards.length; i++) ...[
																				leftCards[i],
																				if (i < leftCards.length - 1) SizedBox(height: AppSpacings.pMd),
																			],
																		],
																	),
																),
																SizedBox(width: AppSpacings.pMd),
																Expanded(
																	child: Column(
																		mainAxisSize: MainAxisSize.min,
																		children: [
																			brightnessCard,
																			SizedBox(height: AppSpacings.pMd),
																			screenLockCard,
																		],
																	),
																),
															],
														),
														SizedBox(height: AppSpacings.pLg),
														SectionTitle(
															title: localizations.settings_display_settings_unit_overrides_section,
															icon: MdiIcons.ruler,
														),
														SizedBox(height: AppSpacings.pSm),
														for (int i = 0; i < unitOverrideCards.length; i += 2) ...[
															if (i > 0) SizedBox(height: AppSpacings.pMd),
															Row(
																crossAxisAlignment: CrossAxisAlignment.start,
																children: [
																	Expanded(child: unitOverrideCards[i]),
																	SizedBox(width: AppSpacings.pMd),
																	if (i + 1 < unitOverrideCards.length)
																		Expanded(child: unitOverrideCards[i + 1])
																	else
																		const Expanded(child: SizedBox.shrink()),
																],
															),
														],
													],
												),
										)
									: VerticalScrollWithGradient(
											itemCount: 1,
											padding: EdgeInsets.only(left: AppSpacings.pMd, right: AppSpacings.pMd, bottom: AppSpacings.pMd),
											itemBuilder: (context, index) => Column(
													crossAxisAlignment: CrossAxisAlignment.start,
													children: [
														for (int i = 0; i < leftCards.length; i++) ...[
															leftCards[i],
															if (i < leftCards.length - 1) SizedBox(height: AppSpacings.pMd),
														],
														SizedBox(height: AppSpacings.pMd),
														brightnessCard,
														SizedBox(height: AppSpacings.pMd),
														screenLockCard,
														SizedBox(height: AppSpacings.pLg),
														SectionTitle(
															title: localizations.settings_display_settings_unit_overrides_section,
															icon: MdiIcons.ruler,
														),
														SizedBox(height: AppSpacings.pSm),
														for (int i = 0; i < unitOverrideCards.length; i++) ...[
															unitOverrideCards[i],
															if (i < unitOverrideCards.length - 1) SizedBox(height: AppSpacings.pMd),
														],
													],
												),
										),
								),
							],
						),
					),
				);
			},
		);
	}

	String _getScreenLockLabel(int duration, AppLocalizations localizations) {
		if (duration == 0) return localizations.settings_display_screen_lock_never;
		return _screenLockDurationLabels[duration] ?? '${duration}s';
	}

	Future<void> _handleDarkModeChange(bool state) async {
		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.darkMode,
			show: () => _isDarkMode = state,
			save: () => _repository.setDisplayDarkMode(state),
			restore: () => _isDarkMode = _repository.hasDarkMode,
		);
	}

	Future<void> _handleBrightnessChange(double value) async {
		final brightness = value.round();

		// Apply brightness to hardware immediately for responsive feedback
		_deviceControl.setBrightness(brightness);

		await saveSetting(
			_Setting.brightness,
			show: () => _brightness = brightness,
			save: () => _repository.setDisplayBrightness(brightness),
			restore: () => _brightness = _repository.brightness,
			onFailed: () => _deviceControl.setBrightness(_brightness),
			settle: true,
		);
	}

	Future<void> _handleScreenLockDurationChange(int? value) async {
		if (value == null) return;

		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.screenLockDuration,
			show: () => _screenLockDuration = value,
			save: () => _repository.setDisplayScreenLockDuration(value),
			restore: () => _screenLockDuration = _repository.screenLockDuration,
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

			Toast.showError(context, message: AppLocalizations.of(context)!.settings_save_failed);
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
			show: () => _hasScreenSaver = state,
			save: () => _repository.setDisplayScreenSaver(state),
			restore: () => _hasScreenSaver = _repository.hasScreenSaver,
		);
	}

	Future<void> _handleDoorbellOverlayChange(bool state) async {
		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.doorbellOverlay,
			show: () => _hasDoorbellOverlay = state,
			save: () => _repository.setDisplayDoorbellOverlay(state),
			restore: () => _hasDoorbellOverlay = _repository.hasDoorbellOverlay,
		);
	}

	Future<void> _handleTemperatureUnitChange(String? value) async {
		final TemperatureUnit? unit = value != null ? TemperatureUnit.fromValue(value) : null;

		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.temperatureUnit,
			show: () => _temperatureUnit = unit,
			save: () => _repository.setTemperatureUnit(unit),
			restore: () => _temperatureUnit = _repository.temperatureUnit,
		);
	}

	Future<void> _handleWindSpeedUnitChange(String? value) async {
		final WindSpeedUnit? unit = value != null ? WindSpeedUnit.fromValue(value) : null;

		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.windSpeedUnit,
			show: () => _windSpeedUnit = unit,
			save: () => _repository.setWindSpeedUnit(unit),
			restore: () => _windSpeedUnit = _repository.windSpeedUnit,
		);
	}

	Future<void> _handlePressureUnitChange(String? value) async {
		final PressureUnit? unit = value != null ? PressureUnit.fromValue(value) : null;

		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.pressureUnit,
			show: () => _pressureUnit = unit,
			save: () => _repository.setPressureUnit(unit),
			restore: () => _pressureUnit = _repository.pressureUnit,
		);
	}

	Future<void> _handlePrecipitationUnitChange(String? value) async {
		final PrecipitationUnit? unit = value != null ? PrecipitationUnit.fromValue(value) : null;

		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.precipitationUnit,
			show: () => _precipitationUnit = unit,
			save: () => _repository.setPrecipitationUnit(unit),
			restore: () => _precipitationUnit = _repository.precipitationUnit,
		);
	}

	Future<void> _handleDistanceUnitChange(String? value) async {
		final DistanceUnit? unit = value != null ? DistanceUnit.fromValue(value) : null;

		HapticFeedback.lightImpact();

		await saveSetting(
			_Setting.distanceUnit,
			show: () => _distanceUnit = unit,
			save: () => _repository.setDistanceUnit(unit),
			restore: () => _distanceUnit = _repository.distanceUnit,
		);
	}
}
