import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/buddy_parts.dart';
import 'package:fastybird_smart_panel/modules/buddy/service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/audio_recording_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';

enum _VoiceInputPhase { listening, processing }

/// Voice input on the whole screen, so it is obvious the panel is listening
/// (canvas "14 · Buddy, idle, signage").
///
/// While listening: the microphone in the accent with its rings, "Listening",
/// the time left and Cancel. A tap on the microphone sends at once. While the
/// recording is sent: a spinner round the microphone and "Working on it". It
/// closes by itself when the answer arrives.
class VoiceInputOverlay extends StatefulWidget {
	/// Records the voice; made here when not given (tests pass a fake).
	final AudioRecordingService? recordingService;

	const VoiceInputOverlay({super.key, this.recordingService});

	/// Shows the overlay and returns true if audio was successfully sent.
	static Future<bool> show(BuildContext context) async {
		final result = await Navigator.of(context).push<bool>(
			PageRouteBuilder<bool>(
				opaque: true,
				pageBuilder: (context, _, __) => const VoiceInputOverlay(),
				transitionsBuilder: (_, animation, __, child) =>
					FadeTransition(opacity: animation, child: child),
				transitionDuration: const Duration(milliseconds: 300),
				reverseTransitionDuration: const Duration(milliseconds: 200),
			),
		);

		return result ?? false;
	}

	@override
	State<VoiceInputOverlay> createState() => _VoiceInputOverlayState();
}

class _VoiceInputOverlayState extends State<VoiceInputOverlay> {
	late final AudioRecordingService _recordingService;
	late final BuddyService _buddyService;

	_VoiceInputPhase _phase = _VoiceInputPhase.listening;
	bool _audioSent = false;
	bool _captureStarted = false;
	bool _closing = false;

	@override
	void initState() {
		super.initState();
		_buddyService = context.read<BuddyService>();
		_recordingService = widget.recordingService ??
			AudioRecordingService(locator<VoiceActivationService>().microphone);
		_recordingService.addListener(_onRecordingChanged);
		_buddyService.addListener(_onBuddyChanged);

		WidgetsBinding.instance.addPostFrameCallback((_) {
			_startRecording();
		});
	}

	Future<void> _startRecording() async {
		if (!mounted || _closing) return;
		_captureStarted = await _recordingService.startRecording();

		if (!_captureStarted && mounted && !_closing) {
			final localizations = AppLocalizations.of(context)!;
			Toast.showWarning(context, message: localizations.buddy_recording_permission_error);
			_close(false);
		}
	}

	void _onRecordingChanged() {
		if (!mounted || _closing) return;

		if (_phase == _VoiceInputPhase.listening) {
			if (_recordingService.wasAutoStopped) {
				_stopAndSend();
			} else if (_captureStarted && !_recordingService.isRecording) {
				// Local mute or a recorder interruption ends the pending command.
				_close(false);
				return;
			}
		}

		setState(() {});
	}

	void _onBuddyChanged() {
		if (!mounted || _closing) return;

		if (_phase == _VoiceInputPhase.processing && _audioSent && !_buddyService.isSendingMessage) {
			_close(true);
		}
	}

	Future<void> _stopAndSend() async {
		if (_phase != _VoiceInputPhase.listening) return;

		// Check minimum duration before stopping
		if (_recordingService.isRecording &&
				_recordingService.recordingDuration < const Duration(milliseconds: 500)) {
			await _recordingService.cancelRecording();

			if (mounted) {
				final localizations = AppLocalizations.of(context)!;
				Toast.showWarning(context, message: localizations.buddy_recording_too_short);
				_close(false);
			}

			return;
		}

		setState(() => _phase = _VoiceInputPhase.processing);

		final recorded = await _recordingService.stopRecording();

		if (recorded == null) {
			_close(false);
			return;
		}

		try {
			if (!mounted || _closing || recorded.cancelToken.isCancelled || !_buddyService.hasActiveConversation) {
				_close(false);
				return;
			}

			final result = await _buddyService.sendAudioMessage(
				recorded.bytes,
				recorded.mimeType,
				placeholderText: AppLocalizations.of(context)!.buddy_voice_transcribing,
				cancelToken: recorded.cancelToken,
				onAnswered: () => _recordingService.uploadAnswered(recorded),
			);

			if (result == null || recorded.cancelToken.isCancelled) {
				if (mounted) _close(false);
				return;
			}
		} finally {
			recorded.clear();
		}

		_audioSent = true;

		// If sendAudioMessage completed quickly, isSendingMessage might already be false
		if (mounted && !_buddyService.isSendingMessage) {
			_close(true);
		}
	}

	Future<void> _cancel() async {
		await _recordingService.cancelRecording();
		_close(false);
	}

	void _close(bool result) {
		if (_closing) return;
		_closing = true;

		if (mounted) Navigator.of(context).pop(result);
	}

	@override
	void dispose() {
		_recordingService.removeListener(_onRecordingChanged);
		_buddyService.removeListener(_onBuddyChanged);
		if (widget.recordingService == null) {
			_recordingService.dispose();
		}
		super.dispose();
	}

	@override
	Widget build(BuildContext context) {
		final screen = locator<ScreenService>();

		return ListenableBuilder(
			listenable: screen,
			builder: (context, _) => _buildScreen(context, screen),
		);
	}

	Widget _buildScreen(BuildContext context, ScreenService screen) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final localizations = AppLocalizations.of(context)!;
		final sizeClass = screen.sizeClass;
		final square = screen.isSquare;
		final metrics = BuddyMetrics.of(sizeClass);
		final isListening = _phase == _VoiceInputPhase.listening;
		final left = AudioRecordingService.maxDuration - _recordingService.recordingDuration;

		return Scaffold(
			backgroundColor: neutrals.surfacePage,
			body: SafeArea(
				child: LayoutBuilder(
					builder: (context, constraints) => SingleChildScrollView(
						padding: EdgeInsets.all(AppSpacings.scale(metrics.padding)),
						child: ConstrainedBox(
							constraints: BoxConstraints(
								minHeight: constraints.maxHeight - 2 * AppSpacings.scale(metrics.padding),
							),
							child: Center(
								child: Column(
									mainAxisSize: MainAxisSize.min,
									spacing: AppSpacings.scale(metrics.voiceGap),
									children: [
										Semantics(
											button: isListening,
											label: isListening ? localizations.buddy_voice_send_now : null,
											excludeSemantics: true,
											onTap: isListening ? _stopAndSend : null,
											child: GestureDetector(
												onTap: isListening ? _stopAndSend : null,
												child: VoiceMic(
													size: BuddyMetrics.micFor(sizeClass, square: square),
													iconSize: BuddyMetrics.micIconFor(sizeClass, square: square),
													processing: !isListening,
												),
											),
										),
										Semantics(
											liveRegion: true,
											child: Column(
												mainAxisSize: MainAxisSize.min,
												spacing: AppSpacings.scale(2),
												children: [
													Text(
														isListening
															? localizations.buddy_voice_listening
															: localizations.buddy_voice_working,
														textAlign: TextAlign.center,
														style: TextStyle(
															fontSize: AppSpacings.scale(metrics.title),
															fontWeight: FontWeight.w500,
															color: neutrals.textPrimary,
														),
													),
													Text(
														isListening
															? localizations.buddy_voice_stops_in(buddyClock(left))
															: localizations.buddy_voice_one_moment,
														textAlign: TextAlign.center,
														style: TextStyle(
															fontSize: AppFontSize.small,
															color: neutrals.textSecondary,
															fontFeatures: const [FontFeature.tabularFigures()],
														),
													),
												],
											),
										),
										// Kept in the layout while the recording is sent, so nothing moves.
										Visibility(
											visible: isListening,
											maintainSize: true,
											maintainAnimation: true,
											maintainState: true,
											child: BuddyOutlineButton(
												label: localizations.button_cancel,
												height: metrics.input,
												minWidth: BuddyMetrics.cancelMinWidth,
												onPressed: isListening ? _cancel : null,
											),
										),
									],
								),
							),
						),
					),
				),
			),
		);
	}
}

/// The microphone on the voice screen: the accent disc with a white
/// microphone, on the accent tint with a ring while listening, or inside a
/// turning arc while the recording is sent.
class VoiceMic extends StatelessWidget {
	final double size;
	final double iconSize;
	final bool processing;

	const VoiceMic({
		super.key,
		required this.size,
		required this.iconSize,
		required this.processing,
	});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final accent = theme.accent;
		final side = AppSpacings.scale(size);

		return SizedBox(
			width: side,
			height: side,
			child: Stack(
				alignment: Alignment.center,
				children: [
					if (!processing) ...[
						Container(
							decoration: BoxDecoration(color: accent.soft, shape: BoxShape.circle),
						),
						Padding(
							padding: EdgeInsets.all(side * 0.14),
							child: Container(
								decoration: BoxDecoration(
									shape: BoxShape.circle,
									border: Border.all(color: accent.text, width: AppSpacings.scale(2)),
								),
							),
						),
					] else
						Padding(
							padding: EdgeInsets.all(side * 0.08),
							child: SizedBox.expand(
								child: CircularProgressIndicator(
									strokeWidth: AppSpacings.scale(3),
									color: accent.fill,
									backgroundColor: theme.neutrals.fillBase,
								),
							),
						),
					Container(
						width: side * 0.52,
						height: side * 0.52,
						decoration: BoxDecoration(color: accent.fill, shape: BoxShape.circle),
						child: Icon(
							MdiIcons.microphone,
							color: accent.onFill,
							size: AppSpacings.scale(iconSize),
						),
					),
				],
			),
		);
	}
}
