import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/buddy_parts.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';

/// The wake-word pill at the top centre of the deck (canvas "14 · Buddy,
/// idle, signage"): Listening, Recording with the time left, or Processing,
/// with the icon and outline in the accent.
///
/// Only visible when the voice activation engine is running.
class VoiceActivationIndicator extends StatefulWidget {
	final VoiceActivationService voiceActivationService;

	const VoiceActivationIndicator({
		super.key,
		required this.voiceActivationService,
	});

	@override
	State<VoiceActivationIndicator> createState() => _VoiceActivationIndicatorState();
}

class _VoiceActivationIndicatorState extends State<VoiceActivationIndicator> {
	@override
	void initState() {
		super.initState();
		widget.voiceActivationService.addListener(_onStateChanged);
	}

	@override
	void didUpdateWidget(VoiceActivationIndicator oldWidget) {
		super.didUpdateWidget(oldWidget);

		if (oldWidget.voiceActivationService != widget.voiceActivationService) {
			oldWidget.voiceActivationService.removeListener(_onStateChanged);
			widget.voiceActivationService.addListener(_onStateChanged);
		}
	}

	void _onStateChanged() {
		if (!mounted) return;

		setState(() {});
	}

	@override
	void dispose() {
		widget.voiceActivationService.removeListener(_onStateChanged);
		super.dispose();
	}

	@override
	Widget build(BuildContext context) {
		final service = widget.voiceActivationService;
		final localizations = AppLocalizations.of(context)!;

		final IconData icon;
		final String label;

		switch (service.state) {
			case VoiceActivationState.listening:
				icon = MdiIcons.microphone;
				label = localizations.buddy_voice_listening;
			case VoiceActivationState.recording:
				icon = MdiIcons.microphone;
				final left = Duration(seconds: service.config.maxRecordingDurationSec) -
					service.recordingDuration;
				label = localizations.buddy_voice_recording_progress(buddyClock(left));
			case VoiceActivationState.processing:
				icon = MdiIcons.refresh;
				label = localizations.buddy_voice_processing;
			case VoiceActivationState.stopped:
				return const SizedBox.shrink();
		}

		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final accent = theme.accent;

		return Semantics(
			liveRegion: true,
			child: Container(
				constraints: BoxConstraints(minHeight: AppSpacings.scale(BuddyMetrics.pill)),
				padding: EdgeInsets.only(
					left: AppSpacings.scale(8),
					right: AppSpacings.scale(10),
				),
				decoration: BoxDecoration(
					color: neutrals.surfaceRaised,
					borderRadius: BorderRadius.circular(AppBorderRadius.pill),
					border: Border.all(color: accent.text),
				),
				child: Row(
					mainAxisSize: MainAxisSize.min,
					spacing: AppSpacings.scale(6),
					children: [
						Icon(
							icon,
							size: AppSpacings.scale(BuddyMetrics.pillIcon),
							color: accent.text,
						),
						Flexible(
							child: Text(
								label,
								maxLines: 1,
								overflow: TextOverflow.ellipsis,
								style: TextStyle(
									fontSize: AppSpacings.scale(BuddyMetrics.pillText),
									fontWeight: FontWeight.w500,
									color: neutrals.textPrimary,
									fontFeatures: const [FontFeature.tabularFigures()],
								),
							),
						),
					],
				),
			),
		);
	}
}
