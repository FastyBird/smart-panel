import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/device_control.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/setting_saver.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/modules/deck/presentation/widgets/domain_state_view.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

enum _Setting {
	speakerVolume,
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

	bool get _audioOutputSupported => _repository.audioOutputSupported;
	bool get _audioInputSupported => _repository.audioInputSupported;

	bool get _hasSpeakerEnabled => shown(SettingChoices.speaker, _repository.hasSpeakerEnabled);
	int get _speakerVolume => shown(_Setting.speakerVolume, _repository.speakerVolume);

	bool get _hasMicrophoneEnabled => shown(SettingChoices.microphone, _repository.hasMicrophoneEnabled);
	int get _microphoneVolume => shown(_Setting.microphoneVolume, _repository.microphoneVolume);

	@override
	void initState() {
		super.initState();

		_repository.addListener(_showRepository);
	}

	@override
	void dispose() {
		_repository.removeListener(_showRepository);

		super.dispose();
	}

	void _showRepository() => setState(() {});

	@override
	Widget build(BuildContext context) {
		final localizations = AppLocalizations.of(context)!;

		// Only the rows the hardware has (design canvas, "Settings").
		if (!_audioOutputSupported && !_audioInputSupported) {
			return SettingsPage(
				title: localizations.settings_audio_settings_title,
				body: SettingsStateBody(
					child: StateTemplate(
						state: AppScreenState.empty,
						icon: MdiIcons.volumeOff,
						title: localizations.settings_audio_settings_no_support,
					),
				),
			);
		}

		return SettingsPage(
			title: localizations.settings_audio_settings_title,
			entries: [
				if (_audioOutputSupported) ...[
					SettingsSection(localizations.settings_audio_settings_speaker_title),
					SettingsItem(
						SettingsSwitchRow(
							label: localizations.settings_audio_settings_speaker_title,
							value: _hasSpeakerEnabled,
							onChanged: _handleSpeakerStateChange,
						),
					),
					SettingsItem(
						SettingsSliderRow(
							label: localizations.settings_audio_settings_speaker_volume_title,
							value: _speakerVolume / 100.0,
							enabled: _hasSpeakerEnabled,
							onChanged: (v) => _handleSpeakerVolumeChange(v * 100),
						),
					),
				],
				if (_audioInputSupported) ...[
					SettingsSection(localizations.settings_audio_settings_microphone_title),
					SettingsItem(
						SettingsSwitchRow(
							label: localizations.settings_audio_settings_microphone_title,
							value: _hasMicrophoneEnabled,
							onChanged: _handleMicrophoneStateChange,
						),
					),
					SettingsItem(
						SettingsSliderRow(
							label: localizations.settings_audio_settings_microphone_volume_title,
							value: _microphoneVolume / 100.0,
							enabled: _hasMicrophoneEnabled,
							onChanged: (v) => _handleMicrophoneVolumeChange(v * 100),
						),
					),
				],
			],
		);
	}

	Future<void> _handleSpeakerStateChange(bool state) async {
		HapticFeedback.lightImpact();

		await saveSetting(
			SettingChoices.speaker,
			state,
			save: _repository.setSpeakerState,
			apply: _applySpeaker,
		);
	}

	/// Mute or unmute the hardware. A volume is not set while muted, so unmuting
	/// sets the current one.
	void _applySpeaker() {
		if (_hasSpeakerEnabled) {
			_deviceControl.setSpeakerVolume(_speakerVolume);
		}

		_deviceControl.setSpeakerMute(!_hasSpeakerEnabled);
	}

	Future<void> _handleSpeakerVolumeChange(double value) async {
		await saveSetting(
			_Setting.speakerVolume,
			value.round(),
			save: _repository.setSpeakerVolume,
			apply: _applySpeakerVolume,
			settle: true,
		);
	}

	/// Setting the volume can end a mute, also one from the admin that the page
	/// does not show while its own switch is being saved. That switch sets the
	/// volume once it is saved.
	void _applySpeakerVolume() {
		if (_hasSpeakerEnabled && _repository.hasSpeakerEnabled) {
			_deviceControl.setSpeakerVolume(_speakerVolume);
		}
	}

	Future<void> _handleMicrophoneStateChange(bool state) async {
		HapticFeedback.lightImpact();

		await saveSetting(
			SettingChoices.microphone,
			state,
			save: _repository.setMicrophoneState,
			apply: _applyMicrophone,
			applyImmediately: !state,
		);
	}

	/// A pending local mute wins immediately. Enabling also needs the
	/// repository's confirmation that the local block has been released.
	void _applyMicrophone() {
		final enabled = _hasMicrophoneEnabled && _repository.hasMicrophoneEnabled;
		if (enabled) {
			_deviceControl.setMicrophoneVolume(_microphoneVolume);
		}

		_deviceControl.setMicrophoneMute(!enabled);
	}

	Future<void> _handleMicrophoneVolumeChange(double value) async {
		await saveSetting(
			_Setting.microphoneVolume,
			value.round(),
			save: _repository.setMicrophoneVolume,
			apply: _applyMicrophoneVolume,
			settle: true,
		);
	}

	/// As for the speaker.
	void _applyMicrophoneVolume() {
		if (_hasMicrophoneEnabled && _repository.hasMicrophoneEnabled) {
			_deviceControl.setMicrophoneVolume(_microphoneVolume);
		}
	}
}
