import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Settings page for voice activation: the wake word switch, its sensitivity
/// and what the engine is doing.
///
/// Without a microphone the switch stays visible, off and disabled, with the
/// reason under it. With the microphone off in Audio a wake word that is off
/// cannot be turned on, but one that is on stays on and can be turned off,
/// whatever the engine is doing.
class VoiceActivationSettingsPage extends StatefulWidget {
  const VoiceActivationSettingsPage({super.key});

  @override
  State<VoiceActivationSettingsPage> createState() =>
      _VoiceActivationSettingsPageState();
}

class _VoiceActivationSettingsPageState
    extends State<VoiceActivationSettingsPage> {
  late final VoiceActivationService _voiceActivationService;
  final DisplayRepository _displayRepository = locator<DisplayRepository>();

  late bool _enabled;
  late double _sensitivity;

  @override
  void initState() {
    super.initState();

    _voiceActivationService = locator<VoiceActivationService>();
    _syncState();
    _voiceActivationService.addListener(_syncState);
    _displayRepository.addListener(_syncState);
  }

  @override
  void dispose() {
    _voiceActivationService.removeListener(_syncState);
    _displayRepository.removeListener(_syncState);
    super.dispose();
  }

  void _syncState() {
    setState(() {
      _enabled = _voiceActivationService.config.enabled;
      // Convert threshold (-50 to -10 range) to 0.0-1.0 slider value.
      // -50 = most sensitive (slider = 1.0), -10 = least sensitive (slider = 0.0)
      _sensitivity =
          ((_voiceActivationService.config.sensitivityThreshold - (-10)) /
                  (-50 - (-10)))
              .clamp(0.0, 1.0);
    });
  }

  Future<void> _handleEnabledChanged(bool value) async {
    HapticFeedback.lightImpact();

    await _voiceActivationService.updateConfig(
      _voiceActivationService.config.copyWith(enabled: value),
    );
  }

  void _handleSensitivityChanged(double value) {
    // Convert 0.0-1.0 slider to -50 to -10 dBFS threshold
    final threshold = -10 + value * (-50 - (-10));

    setState(() {
      _sensitivity = value;
    });

    _voiceActivationService.updateConfig(
      _voiceActivationService.config.copyWith(sensitivityThreshold: threshold),
    );
  }

  @override
  Widget build(BuildContext context) {
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);

    final hasMicrophone = _displayRepository.audioInputSupported;
    final microphoneOn =
        hasMicrophone && _displayRepository.hasMicrophoneEnabled;

    // Why the switch is off, when it cannot be turned on.
    final reason = !hasMicrophone
        ? localizations.settings_voice_activation_no_microphone
        : !microphoneOn
        ? localizations.settings_voice_activation_microphone_off
        : null;

    // The engine's own state: with the microphone off it says Paused only
    // once the engine has stopped, so a recorder still running shows.
    final engineState = _voiceActivationService.state;

    // With the microphone off an enabled wake word stays on and can still be
    // turned off: a running engine is not stopped by the microphone alone,
    // and a stopped one keeps its configuration.
    final canTurnOff = hasMicrophone && !microphoneOn && _enabled;
    final (String status, Color? statusColor) = !hasMicrophone
        ? (localizations.settings_voice_activation_status_unavailable, null)
        : !microphoneOn && engineState == VoiceActivationState.stopped
        ? (localizations.settings_voice_activation_status_paused, null)
        : switch (engineState) {
            VoiceActivationState.stopped => (
              localizations.settings_voice_activation_status_stopped,
              null,
            ),
            VoiceActivationState.listening => (
              localizations.settings_voice_activation_status_listening,
              theme.status(AppStatus.ok).text,
            ),
            VoiceActivationState.recording => (
              localizations.settings_voice_activation_status_recording,
              null,
            ),
            VoiceActivationState.processing => (
              localizations.settings_voice_activation_status_processing,
              null,
            ),
          };

    return SettingsPage(
      title: localizations.settings_voice_activation_settings_title,
      entries: [
        SettingsItem(
          SettingsSwitchRow(
            label: localizations.settings_voice_activation_enable_label,
            subtitle:
                reason ??
                localizations.settings_voice_activation_enable_description(
                  _voiceActivationService.config.wakeWord,
                ),
            essentialSubtitle: reason != null,
            value: _enabled && (microphoneOn || canTurnOff),
            onChanged: microphoneOn || canTurnOff
                ? _handleEnabledChanged
                : null,
          ),
        ),
        if (microphoneOn)
          SettingsItem(
            SettingsSliderRow(
              label: localizations.settings_voice_activation_sensitivity_label,
              value: _sensitivity,
              enabled: _enabled,
              onChanged: _handleSensitivityChanged,
            ),
          ),
        SettingsItem(
          SettingsInfoRow(
            label: localizations.settings_voice_activation_status_label,
            value: status,
            valueColor: statusColor,
          ),
        ),
      ],
    );
  }
}
