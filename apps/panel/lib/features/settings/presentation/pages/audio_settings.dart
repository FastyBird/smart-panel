import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/vertical_scroll_with_gradient.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/setting_saver.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_card.dart';
import 'package:fastybird_smart_panel/core/widgets/section_heading.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_slider.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_toggle.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

enum _Setting {
	speaker,
	speakerVolume,
	microphone,
	microphoneVolume,
}

class AudioSettingsPage extends StatefulWidget {
	const AudioSettingsPage({super.key});

	@override
	State<AudioSettingsPage> createState() => _AudioSettingsPageState();
}

class _AudioSettingsPageState extends State<AudioSettingsPage>
		with SettingSaver {
	final DisplayRepository _repository = locator<DisplayRepository>();
	final DeviceControlService _deviceControl = locator<DeviceControlService>();

	late bool _audioOutputSupported;
	late bool _audioInputSupported;

	late bool _hasSpeakerEnabled;
	late int _speakerVolume;

	late bool _hasMicrophoneEnabled;
	late int _microphoneVolume;

	@override
	void initState() {
		super.initState();

		_syncStateWithRepository();

		_repository.addListener(_syncStateWithRepository);
	}

	@override
	void dispose() {
		super.dispose();

		_repository.removeListener(_syncStateWithRepository);
	}

	void _syncStateWithRepository() {
		setState(() {
			_audioOutputSupported = _repository.audioOutputSupported;
			_audioInputSupported = _repository.audioInputSupported;
			if (!isSaving(_Setting.speaker)) {
				_hasSpeakerEnabled = _repository.hasSpeakerEnabled;
			}
			if (!isSaving(_Setting.speakerVolume)) {
				_speakerVolume = _repository.speakerVolume;
			}
			if (!isSaving(_Setting.microphone)) {
				_hasMicrophoneEnabled = _repository.hasMicrophoneEnabled;
			}
			if (!isSaving(_Setting.microphoneVolume)) {
				_microphoneVolume = _repository.microphoneVolume;
			}
		});
	}

	@override
	Widget build(BuildContext context) {
		final localizations = AppLocalizations.of(context)!;

		final isDark = Theme.of(context).brightness == Brightness.dark;

		return ListenableBuilder(
			listenable: locator<ScreenService>(),
			builder: (context, _) {
				final isLandscape = locator<ScreenService>().isLandscape;

				return Scaffold(
					backgroundColor: isDark ? AppBgColorDark.page : AppBgColorLight.page,
					body: Column(
						children: [
							PageHeader(
								title: localizations.settings_audio_settings_title,
								leading: HeaderBackButton(onTap: () => Navigator.of(context).pop()),
							),
							Expanded(
								child: !_audioOutputSupported && !_audioInputSupported
										? _buildNoAudioSupportMessage(localizations)
										: isLandscape
												? VerticalScrollWithGradient(
														itemCount: 1,
														padding: EdgeInsets.only(left: AppSpacings.pMd, right: AppSpacings.pMd, bottom: AppSpacings.pMd),
														itemBuilder: (context, index) => Row(
															crossAxisAlignment: CrossAxisAlignment.start,
															children: [
																if (_audioOutputSupported)
																	Expanded(child: _buildSpeakerColumn(localizations)),
																if (_audioOutputSupported && _audioInputSupported)
																	SizedBox(width: AppSpacings.pMd),
																if (_audioInputSupported)
																	Expanded(child: _buildMicColumn(localizations)),
															],
														),
													)
												: VerticalScrollWithGradient(
														itemCount: 1,
														padding: EdgeInsets.only(left: AppSpacings.pMd, right: AppSpacings.pMd, bottom: AppSpacings.pMd),
														itemBuilder: (context, index) => Column(
															crossAxisAlignment: CrossAxisAlignment.start,
															children: [
																if (_audioOutputSupported) ...[
																	..._buildSpeakerCards(localizations),
																	SizedBox(height: AppSpacings.pLg),
																],
																if (_audioInputSupported)
																	..._buildMicCards(localizations),
															],
														),
													),
							),
						],
					),
				);
			},
		);
	}

	Widget _buildNoAudioSupportMessage(AppLocalizations localizations) {
		return Center(
			child: Padding(
				padding: AppSpacings.paddingLg,
				child: Column(
					mainAxisAlignment: MainAxisAlignment.center,
					spacing: AppSpacings.pMd,
					children: [
						Icon(
							MdiIcons.volumeOff,
							size: AppSpacings.scale(48),
							color: Theme.of(context).disabledColor,
						),
						Text(
							localizations.settings_audio_settings_no_support,
							textAlign: TextAlign.center,
							style: TextStyle(
								fontSize: AppFontSize.small,
								color: Theme.of(context).disabledColor,
							),
						),
					],
				),
			),
		);
	}

	Widget _buildSpeakerColumn(AppLocalizations localizations) {
		return Column(
			crossAxisAlignment: CrossAxisAlignment.start,
			mainAxisSize: MainAxisSize.min,
			children: _buildSpeakerCards(localizations),
		);
	}

	Widget _buildMicColumn(AppLocalizations localizations) {
		return Column(
			crossAxisAlignment: CrossAxisAlignment.start,
			mainAxisSize: MainAxisSize.min,
			children: _buildMicCards(localizations),
		);
	}

	List<Widget> _buildSpeakerCards(AppLocalizations localizations) {
		final isDark = Theme.of(context).brightness == Brightness.dark;
		final warningColor = isDark ? AppColorsDark.warning : AppColorsLight.warning;
		final warningBg = isDark ? AppColorsDark.warningLight5 : AppColorsLight.warningLight9;

		return [
			SectionTitle(title: localizations.settings_audio_settings_speaker_title, icon: MdiIcons.volumeHigh),
			AppSpacings.spacingSmVertical,
			SettingsCard(
				icon: MdiIcons.volumeHigh,
				iconColor: warningColor,
				iconBgColor: warningBg,
				label: localizations.settings_audio_settings_speaker_title,
				description: localizations.settings_audio_settings_speaker_description,
				trailing: SettingsToggle(
					value: _hasSpeakerEnabled,
					onChanged: (v) => _handleSpeakerStateChange(v),
				),
			),
			SizedBox(height: AppSpacings.pMd),
			SettingsCard(
				icon: MdiIcons.volumeMute,
				iconColor: warningColor,
				iconBgColor: warningBg,
				label: localizations.settings_audio_settings_speaker_volume_title,
				description: localizations.settings_audio_settings_speaker_volume_description,
				opacity: _hasSpeakerEnabled ? 1.0 : 0.4,
				bottom: SettingsSlider(
					value: _speakerVolume / 100.0,
					iconSmall: MdiIcons.volumeMute,
					iconLarge: MdiIcons.volumeHigh,
					onChanged: _hasSpeakerEnabled
							? (v) => _handleSpeakerVolumeChange(v * 100)
							: null,
				),
			),
		];
	}

	List<Widget> _buildMicCards(AppLocalizations localizations) {
		final isDark = Theme.of(context).brightness == Brightness.dark;
		final warningColor = isDark ? AppColorsDark.warning : AppColorsLight.warning;
		final warningBg = isDark ? AppColorsDark.warningLight5 : AppColorsLight.warningLight9;

		return [
			SectionTitle(title: localizations.settings_audio_settings_microphone_title, icon: MdiIcons.microphoneOutline),
			AppSpacings.spacingSmVertical,
			SettingsCard(
				icon: MdiIcons.microphoneOutline,
				iconColor: warningColor,
				iconBgColor: warningBg,
				label: localizations.settings_audio_settings_microphone_title,
				description: localizations.settings_audio_settings_microphone_description,
				trailing: SettingsToggle(
					value: _hasMicrophoneEnabled,
					onChanged: (v) => _handleMicrophoneStateChange(v),
				),
			),
			SizedBox(height: AppSpacings.pMd),
			SettingsCard(
				icon: MdiIcons.microphoneOutline,
				iconColor: warningColor,
				iconBgColor: warningBg,
				label: localizations.settings_audio_settings_microphone_volume_title,
				description: localizations.settings_audio_settings_microphone_volume_description,
				opacity: _hasMicrophoneEnabled ? 1.0 : 0.4,
				bottom: SettingsSlider(
					value: _microphoneVolume / 100.0,
					iconSmall: MdiIcons.microphoneOutline,
					iconLarge: MdiIcons.microphone,
					onChanged: _hasMicrophoneEnabled
							? (v) => _handleMicrophoneVolumeChange(v * 100)
							: null,
				),
			),
		];
	}

	Future<void> _handleSpeakerStateChange(bool state) async {
		HapticFeedback.lightImpact();

		_applySpeaker(state);

		await saveSetting(
			_Setting.speaker,
			show: () => _hasSpeakerEnabled = state,
			save: () => _repository.setSpeakerState(state),
			restore: () => _hasSpeakerEnabled = _repository.hasSpeakerEnabled,
			apply: () => _applySpeaker(_hasSpeakerEnabled),
		);
	}

	/// Mute or unmute the hardware at once. A volume that could not be saved is
	/// not taken back while muted, so unmuting sets the current one.
	void _applySpeaker(bool enabled) {
		if (enabled) {
			_deviceControl.setSpeakerVolume(
				isSaving(_Setting.speakerVolume) ? _speakerVolume : _repository.speakerVolume,
			);
		}

		_deviceControl.setSpeakerMute(!enabled);
	}

	Future<void> _handleSpeakerVolumeChange(double value) async {
		final volume = value.round();

		// Apply volume to hardware immediately for responsive feedback
		_deviceControl.setSpeakerVolume(volume);

		await saveSetting(
			_Setting.speakerVolume,
			show: () => _speakerVolume = volume,
			save: () => _repository.setSpeakerVolume(volume),
			restore: () => _speakerVolume = _repository.speakerVolume,
			apply: () {
				// Setting the volume can end a mute, also one from the admin that the
				// page does not show yet while its own switch is being saved.
				if (_hasSpeakerEnabled && _repository.hasSpeakerEnabled) {
					_deviceControl.setSpeakerVolume(_speakerVolume);
				}
			},
			settle: true,
		);
	}

	Future<void> _handleMicrophoneStateChange(bool state) async {
		HapticFeedback.lightImpact();

		_applyMicrophone(state);

		await saveSetting(
			_Setting.microphone,
			show: () => _hasMicrophoneEnabled = state,
			save: () => _repository.setMicrophoneState(state),
			restore: () => _hasMicrophoneEnabled = _repository.hasMicrophoneEnabled,
			apply: () => _applyMicrophone(_hasMicrophoneEnabled),
		);
	}

	/// Mute or unmute the hardware at once. A volume that could not be saved is
	/// not taken back while muted, so unmuting sets the current one.
	void _applyMicrophone(bool enabled) {
		if (enabled) {
			_deviceControl.setMicrophoneVolume(
				isSaving(_Setting.microphoneVolume) ? _microphoneVolume : _repository.microphoneVolume,
			);
		}

		_deviceControl.setMicrophoneMute(!enabled);
	}

	Future<void> _handleMicrophoneVolumeChange(double value) async {
		final volume = value.round();

		// Apply volume to hardware immediately for responsive feedback
		_deviceControl.setMicrophoneVolume(volume);

		await saveSetting(
			_Setting.microphoneVolume,
			show: () => _microphoneVolume = volume,
			save: () => _repository.setMicrophoneVolume(volume),
			restore: () => _microphoneVolume = _repository.microphoneVolume,
			apply: () {
				// Setting the volume can end a mute, also one from the admin that the
				// page does not show yet while its own switch is being saved.
				if (_hasMicrophoneEnabled && _repository.hasMicrophoneEnabled) {
					_deviceControl.setMicrophoneVolume(_microphoneVolume);
				}
			},
			settle: true,
		);
	}
}
