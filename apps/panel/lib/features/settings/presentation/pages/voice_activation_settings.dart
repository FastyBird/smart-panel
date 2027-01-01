import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_page.dart';
import 'package:fastybird_smart_panel/features/settings/presentation/widgets/settings_rows.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/setting_choices.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Offer only the phrase bound to the local, qualified detector.
class VoiceActivationSettingsPage extends StatelessWidget {
  const VoiceActivationSettingsPage({super.key});

  @override
  Widget build(BuildContext context) {
    final voice = locator<VoiceActivationService>();
    final display = locator<DisplayRepository>();
    return ListenableBuilder(
      listenable: Listenable.merge([voice, display, display.choices]),
      builder: (context, _) => _settings(context, voice, display),
    );
  }

  Widget _settings(
    BuildContext context,
    VoiceActivationService voice,
    DisplayRepository display,
  ) {
    final localizations = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final model = voice.supportedModel;
    final enabled = voice.config.enabled;
    final hasMicrophone = display.audioInputSupported;
    final microphoneOn =
        hasMicrophone &&
        display.hasMicrophoneEnabled &&
        display.choices.shown(SettingChoices.microphone, true);

    final reason = !hasMicrophone
        ? localizations.settings_voice_activation_no_microphone
        : !microphoneOn
        ? localizations.settings_voice_activation_microphone_off
        : model == null
        ? localizations.settings_voice_activation_manual
        : switch (voice.failure) {
            VoiceActivationFailure.model =>
              localizations.settings_voice_activation_model_failed,
            VoiceActivationFailure.microphone =>
              localizations.settings_voice_activation_input_failed,
            null => localizations.settings_voice_activation_enable_description,
          };

    final engineState = voice.state;
    final unavailable =
        !hasMicrophone ||
        (microphoneOn && (model == null || voice.failure != null));
    final (String status, Color? statusColor) = unavailable
        ? (localizations.settings_voice_activation_status_unavailable, null)
        : (!microphoneOn || enabled) &&
              engineState == VoiceActivationState.stopped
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

    // An opt-out remains available during a prompt or a pending local mute.
    final canChange =
        hasMicrophone && (enabled || (microphoneOn && model != null));
    return SettingsPage(
      title: localizations.settings_voice_activation_settings_title,
      entries: [
        SettingsItem(
          SettingsSwitchRow(
            label:
                model?.phrase ??
                localizations.settings_voice_activation_enable_label,
            subtitle: reason,
            essentialSubtitle: true,
            value: hasMicrophone && enabled,
            onChanged: !canChange
                ? null
                : (value) {
                    HapticFeedback.lightImpact();
                    voice.updateConfig(
                      VoiceActivationConfig(
                        enabled: value,
                        model: value ? model : null,
                      ),
                    );
                  },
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
