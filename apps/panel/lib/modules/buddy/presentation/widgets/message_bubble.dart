import 'package:flutter/material.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:intl/intl.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';

import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/message.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/buddy_parts.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/audio_playback_service.dart';

/// One message in the Buddy thread.
///
/// Your messages sit on the right in the accent; Buddy answers on the left on
/// a plain card and its markdown is rendered. The time stands under the
/// bubble, except on Compact. When [showSpeakerIcon] is true an answer has a
/// speaker button beside its time that plays it aloud.
class MessageBubble extends StatelessWidget {
	final BuddyMessageModel message;
	final ScreenSizeClass sizeClass;
	final bool showSpeakerIcon;
	final AudioPlaybackService? audioPlaybackService;
	final String? audioUrl;

	const MessageBubble({
		super.key,
		required this.message,
		required this.sizeClass,
		this.showSpeakerIcon = false,
		this.audioPlaybackService,
		this.audioUrl,
	});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final accent = theme.accent;
		final isUser = message.role == BuddyMessageRole.user;
		final metrics = BuddyMetrics.of(sizeClass);
		final textColor = isUser ? accent.onFill : neutrals.textPrimary;
		final canSpeak = !isUser &&
			showSpeakerIcon &&
			audioPlaybackService != null &&
			audioUrl != null;
		final showTime = sizeClass != ScreenSizeClass.compact;

		return BuddyBubbleFrame(
			fromUser: isUser,
			footer: showTime || canSpeak
				? Row(
					mainAxisSize: MainAxisSize.min,
					children: [
						if (showTime)
							Text(
								DateFormat.Hm().format(message.createdAt),
								style: TextStyle(
									fontSize: AppFontSize.extraSmall,
									color: neutrals.textMuted,
									fontFeatures: const [FontFeature.tabularFigures()],
								),
							),
						if (canSpeak) _SpeakerButton(
							messageId: message.id,
							service: audioPlaybackService!,
							audioUrl: audioUrl!,
						),
					],
				)
				: null,
			bubble: Container(
				padding: _bubblePadding(sizeClass),
				decoration: BoxDecoration(
					color: isUser ? accent.fill : neutrals.surfaceCard,
					border: Border.all(
						color: isUser ? accent.fill : neutrals.borderLight,
					),
					borderRadius: _bubbleRadius(fromUser: isUser),
				),
				child: isUser
					? Text(
						message.content,
						style: TextStyle(
							fontSize: AppSpacings.scale(metrics.message),
							color: textColor,
							height: 1.4,
						),
					)
					: _MarkdownText(
						data: message.content,
						fontSize: AppSpacings.scale(metrics.message),
						color: textColor,
					),
			),
		);
	}
}

/// A line from Buddy that is not an answer: loading, thinking, a failed start
/// or a failed send. [danger] takes the danger tint; [onRetry] adds Retry.
class BuddyNoteBubble extends StatelessWidget {
	final String label;
	final IconData icon;
	final ScreenSizeClass sizeClass;
	final bool danger;
	final VoidCallback? onRetry;

	const BuddyNoteBubble({
		super.key,
		required this.label,
		required this.icon,
		required this.sizeClass,
		this.danger = false,
		this.onRetry,
	});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final status = danger ? theme.status(AppStatus.danger) : null;
		final metrics = BuddyMetrics.of(sizeClass);

		return BuddyBubbleFrame(
			fromUser: false,
			bubble: Container(
				padding: _bubblePadding(sizeClass),
				decoration: BoxDecoration(
					color: status?.soft ?? neutrals.surfaceCard,
					border: Border.all(color: status?.border ?? neutrals.borderLight),
					borderRadius: _bubbleRadius(fromUser: false),
				),
				child: Wrap(
					crossAxisAlignment: WrapCrossAlignment.center,
					spacing: AppSpacings.scale(6),
					runSpacing: AppSpacings.scale(6),
					children: [
						Row(
							mainAxisSize: MainAxisSize.min,
							children: [
								Icon(
									icon,
									size: AppSpacings.scale(14),
									color: status?.text ?? neutrals.textSecondary,
								),
								SizedBox(width: AppSpacings.scale(6)),
								Flexible(
									child: Text(
										label,
										style: TextStyle(
											fontSize: AppSpacings.scale(metrics.message),
											color: neutrals.textPrimary,
											height: 1.4,
										),
									),
								),
							],
						),
						if (onRetry != null)
							BuddyOutlineButton(
								label: AppLocalizations.of(context)!.action_retry,
								danger: danger,
								onPressed: onRetry,
							),
					],
				),
			),
		);
	}
}

/// Places a bubble on its side of the thread, at most [BuddyMetrics.messageShare]
/// of the thread wide, with an optional footer (time, speaker) under it.
class BuddyBubbleFrame extends StatelessWidget {
	final bool fromUser;
	final Widget bubble;
	final Widget? footer;

	const BuddyBubbleFrame({
		super.key,
		required this.fromUser,
		required this.bubble,
		this.footer,
	});

	@override
	Widget build(BuildContext context) {
		final align = fromUser ? CrossAxisAlignment.end : CrossAxisAlignment.start;

		return LayoutBuilder(
			builder: (context, constraints) {
				return Align(
					alignment: fromUser ? Alignment.centerRight : Alignment.centerLeft,
					child: ConstrainedBox(
						constraints: BoxConstraints(
							maxWidth: constraints.maxWidth * BuddyMetrics.messageShare,
						),
						child: Column(
							mainAxisSize: MainAxisSize.min,
							crossAxisAlignment: align,
							children: [
								bubble,
								if (footer != null)
									Padding(
										padding: EdgeInsets.only(
											top: AppSpacings.scale(2),
											left: AppSpacings.scale(4),
											right: AppSpacings.scale(4),
										),
										child: footer,
									),
							],
						),
					),
				);
			},
		);
	}
}

EdgeInsets _bubblePadding(ScreenSizeClass sizeClass) => sizeClass == ScreenSizeClass.compact
	? EdgeInsets.symmetric(
		horizontal: AppSpacings.scale(10),
		vertical: AppSpacings.scale(6),
	)
	: EdgeInsets.symmetric(
		horizontal: AppSpacings.scale(12),
		vertical: AppSpacings.scale(8),
	);

BorderRadius _bubbleRadius({required bool fromUser}) {
	final round = Radius.circular(AppSpacings.scale(BuddyMetrics.bubbleRadius));
	final tail = Radius.circular(AppSpacings.scale(BuddyMetrics.bubbleTail));

	return BorderRadius.only(
		topLeft: round,
		topRight: round,
		bottomLeft: fromUser ? round : tail,
		bottomRight: fromUser ? tail : round,
	);
}

class _SpeakerButton extends StatelessWidget {
	final String messageId;
	final AudioPlaybackService service;
	final String audioUrl;

	const _SpeakerButton({
		required this.messageId,
		required this.service,
		required this.audioUrl,
	});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final localizations = AppLocalizations.of(context)!;

		return ListenableBuilder(
			listenable: service,
			builder: (context, _) {
				final isPlaying = service.isPlayingMessage(messageId);
				final isLoading = service.isLoadingMessage(messageId);
				final hasError = service.currentMessageId == messageId && service.error != null;
				final busy = isPlaying || isLoading;

				return Semantics(
					button: true,
					label: busy ? localizations.buddy_stop_reading : localizations.buddy_read_aloud,
					excludeSemantics: true,
					onTap: () => _toggle(busy),
					child: GestureDetector(
						behavior: HitTestBehavior.opaque,
						onTap: () => _toggle(busy),
						child: SizedBox(
							width: AppSpacings.scale(28),
							height: AppSpacings.scale(28),
							child: Center(
								child: Icon(
									isLoading
										? MdiIcons.refresh
										: hasError
											? MdiIcons.volumeOff
											: isPlaying
												? MdiIcons.stopCircleOutline
												: MdiIcons.volumeHigh,
									size: AppSpacings.scale(14),
									color: hasError
										? theme.status(AppStatus.danger).text
										: neutrals.textMuted,
								),
							),
						),
					),
				);
			},
		);
	}

	void _toggle(bool busy) {
		if (busy) {
			service.stop();
		} else {
			service.playMessageAudio(messageId, audioUrl);
		}
	}
}

class _MarkdownText extends StatelessWidget {
	final String data;
	final double fontSize;
	final Color color;

	const _MarkdownText({
		required this.data,
		required this.fontSize,
		required this.color,
	});

	@override
	Widget build(BuildContext context) {
		final neutrals = Theme.of(context).neutrals;
		final base = TextStyle(fontSize: fontSize, color: color, height: 1.4);
		final bold = base.copyWith(fontWeight: FontWeight.w700);

		return MarkdownBody(
			data: data,
			shrinkWrap: true,
			styleSheet: MarkdownStyleSheet(
				p: base,
				strong: bold,
				em: base.copyWith(fontStyle: FontStyle.italic),
				// Headings stay at the message size: a bubble is no document.
				h1: bold,
				h2: bold,
				h3: bold,
				listBullet: base,
				code: base.copyWith(
					fontSize: AppFontSize.extraSmall,
					color: neutrals.textSecondary,
					backgroundColor: neutrals.fillLight,
				),
				codeblockDecoration: BoxDecoration(
					color: neutrals.fillLight,
					borderRadius: BorderRadius.circular(AppBorderRadius.small),
				),
				codeblockPadding: EdgeInsets.all(AppSpacings.scale(8)),
				blockquoteDecoration: BoxDecoration(
					border: Border(
						left: BorderSide(color: neutrals.borderBase, width: AppSpacings.scale(3)),
					),
				),
				blockquotePadding: EdgeInsets.only(left: AppSpacings.scale(8)),
				pPadding: EdgeInsets.zero,
				h1Padding: EdgeInsets.zero,
				h2Padding: EdgeInsets.zero,
				h3Padding: EdgeInsets.zero,
			),
		);
	}
}
