import 'package:flutter/material.dart';
import 'package:material_design_icons_flutter/material_design_icons_flutter.dart';
import 'package:provider/provider.dart';

import 'package:fastybird_smart_panel/app/locator.dart';
import 'package:fastybird_smart_panel/core/services/screen.dart';
import 'package:fastybird_smart_panel/core/utils/theme.dart';
import 'package:fastybird_smart_panel/core/widgets/page_header.dart';
import 'package:fastybird_smart_panel/core/widgets/toast.dart';
import 'package:fastybird_smart_panel/l10n/app_localizations.dart';
import 'package:fastybird_smart_panel/modules/buddy/constants.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/buddy_config.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/message.dart';
import 'package:fastybird_smart_panel/modules/buddy/repositories/buddy.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/buddy_parts.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/message_bubble.dart';
import 'package:fastybird_smart_panel/modules/buddy/presentation/widgets/voice_input_overlay.dart';
import 'package:fastybird_smart_panel/modules/buddy/service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/audio_playback_service.dart';
import 'package:fastybird_smart_panel/modules/buddy/services/voice_activation_service.dart';
import 'package:fastybird_smart_panel/modules/config/module.dart';
import 'package:fastybird_smart_panel/modules/config/repositories/module_config_repository.dart';
import 'package:fastybird_smart_panel/modules/displays/repositories/display.dart';

/// The Buddy chat, a pushed page (canvas "14 · Buddy, idle, signage").
///
/// The header names Buddy and what it is doing; the thread has the newest
/// messages at the bottom; the input row (message, Speak, Send) is pinned
/// under it. Loading, a failed start and a failed send appear in the thread,
/// where the answer would be. A failed send keeps its text there with Retry.
/// When no provider is set up a banner says where to fix it and the input is
/// off.
class BuddyChatPage extends StatefulWidget {
	/// Plays answers aloud; made here when not given (tests pass a fake).
	final AudioPlaybackService? audioPlaybackService;

	const BuddyChatPage({super.key, this.audioPlaybackService});

	@override
	State<BuddyChatPage> createState() => _BuddyChatPageState();
}

/// Sends that failed this way can be sent again from the thread. The rest
/// (already answered, actions may have run, no provider) keep their toast.
const Set<BuddyErrorType> _retryableSendErrors = {
	BuddyErrorType.sendMessage,
	BuddyErrorType.requestTimeout,
	BuddyErrorType.connectionError,
	BuddyErrorType.generic,
};

class _BuddyChatPageState extends State<BuddyChatPage> {
	final TextEditingController _inputController = TextEditingController();
	final ScrollController _scrollController = ScrollController();
	final FocusNode _inputFocusNode = FocusNode();

	late final BuddyService _buddyService;
	late final ModuleConfigRepository<BuddyConfigModel> _buddyConfigRepo;
	late final AudioPlaybackService _audioPlaybackService;

	String _buddyName = 'Buddy';

	bool _initialized = false;
	bool _initFailed = false;
	bool _initProviderMissing = false;

	/// The text of the last send when it failed, when, and in which
	/// conversation; shown with Retry.
	String? _failedText;
	DateTime? _failedAt;
	String? _failedConversationId;

	/// Track message count so _scrollToBottom fires only on new messages.
	int _lastMessageCount = 0;

	/// Whether voice mode is active (last input was via microphone).
	/// When true, TTS auto-play is enabled for new assistant messages.
	bool _voiceModeActive = false;

	/// The last assistant message ID we auto-played, to avoid replaying.
	String? _lastAutoPlayedMessageId;

	@override
	void initState() {
		super.initState();
		_buddyService = context.read<BuddyService>();
		// Sync message count before adding listener to avoid false "new messages" trigger
		_lastMessageCount = _buddyService.messages.length;
		_buddyService.addListener(_onBuddyServiceChanged);

		_buddyConfigRepo = locator<ConfigModuleService>()
				.getModuleRepository<BuddyConfigModel>('buddy-module');
		_buddyName = _buddyConfigRepo.data?.name ?? 'Buddy';
		_buddyConfigRepo.addListener(_onBuddyConfigChanged);

		_audioPlaybackService =
				widget.audioPlaybackService ??
				AudioPlaybackService(
					microphone: locator<VoiceActivationService>().microphone,
					getToken: () => _buddyService.getCurrentToken(),
				);

		WidgetsBinding.instance.addPostFrameCallback((_) {
			_initializeConversation();
		});
	}

	Future<void> _initializeConversation() async {
		final buddyService = context.read<BuddyService>();

		if (!buddyService.hasActiveConversation) {
			final spaceId = locator<DisplayRepository>().display?.spaceId;
			final conversation = await buddyService.startNewConversation(
				spaceId: spaceId,
			);

			if (conversation == null && mounted) {
				setState(() {
					_initProviderMissing = buddyService.isProviderNotConfigured;
					_initFailed = true;
					_initialized = true;
				});

				return;
			}
		}

		if (mounted) {
			setState(() {
				_initFailed = false;
				_initialized = true;
			});
		}
	}

	void _scrollToBottom() {
		if (!mounted) return;

		// With reverse: true, scroll position 0 is the bottom of the chat.
		WidgetsBinding.instance.addPostFrameCallback((_) {
			if (mounted && _scrollController.hasClients) {
				_scrollController.jumpTo(0);
			}
		});
	}

	Future<void> _sendMessage() async {
		final text = _inputController.text.trim();

		if (text.isEmpty) return;

		// A send in flight keeps the draft: it is not sent, nor lost.
		if (!_buddyService.hasActiveConversation || _buddyService.isSendingMessage) return;

		_inputController.clear();

		await _send(text);
	}

	/// Sends [text]. A [retry] goes out only under the key of the failed
	/// send; once that key is gone, Retry goes and nothing is sent.
	Future<void> _send(String text, {bool retry = false}) async {
		final buddyService = _buddyService;

		if (!buddyService.hasActiveConversation) return;

		// One question at a time: a second tap before the page rebuilds would
		// send it again under a new key.
		if (buddyService.isSendingMessage) return;

		if (retry && !buddyService.canRetrySend(text)) {
			setState(() {});

			return;
		}

		final failedAt = _failedAt;

		setState(() => _failedText = null);
		_voiceModeActive = false;

		final conversationId = buddyService.activeConversationId;
		final result = await buddyService.sendMessage(text, onlyIfKept: retry);

		if (!mounted) return;

		// A retry whose key went in the meantime posts nothing and sets no
		// error: the failure stays, without Retry.
		final notSent = retry && result == null && buddyService.errorType == null;

		// The service tells its listeners after a short debounce, so the error
		// is still there: it is shown in the thread instead of as a toast. Only
		// in the conversation it was sent to; another one opened meanwhile
		// keeps the toast.
		if (result == null &&
				(notSent || _retryableSendErrors.contains(buddyService.errorType)) &&
				buddyService.activeConversationId == conversationId) {
			if (!notSent) buddyService.clearError();
			setState(() {
				_failedText = text;
				_failedAt = notSent ? failedAt : DateTime.now();
				_failedConversationId = conversationId;
			});
		}

		_scrollToBottom();
	}

	Future<void> _openVoiceOverlay() async {
		if (!_audioPlaybackService.canRecord) return;
		final sent = await VoiceInputOverlay.show(context);

		if (sent && mounted) {
			_voiceModeActive = true;
			_scrollToBottom();
		}
	}

	void _onBuddyServiceChanged() {
		if (!mounted) return;

		// Show toast when a new error occurs
		if (_buddyService.hasError) {
			final localizations = AppLocalizations.of(context)!;
			final errorMessage = _localizedBuddyError(localizations, _buddyService.errorType);

			if (_buddyService.errorType == BuddyErrorType.alreadyAnswered) {
				Toast.showInfo(
					context,
					message: errorMessage,
					duration: const Duration(seconds: 6),
				);
			} else if (_buddyService.errorType == BuddyErrorType.actionsMayHaveRun) {
				// The advice to check the state is at the end: it must not be cut off
				Toast.showError(
					context,
					message: errorMessage,
					duration: const Duration(seconds: 6),
					maxLines: BuddyModuleConstants.warningToastMaxLines,
				);
			} else {
				Toast.showError(context, message: errorMessage);
			}

			_buddyService.clearError();
		}

		final messages = _buddyService.messages;
		final messageCount = messages.length;

		if (messageCount > _lastMessageCount) {
			_scrollToBottom();

			// Auto-play TTS for new assistant messages when voice mode is active
			final displayRepo = locator<DisplayRepository>();
			final canPlayAudio = displayRepo.audioOutputSupported && displayRepo.hasSpeakerEnabled;

			if (_voiceModeActive && canPlayAudio && _buddyService.isTtsConfigured && messageCount > 0) {
				final lastMessage = messages.last;

				if (lastMessage.role == BuddyMessageRole.assistant &&
						lastMessage.id != _lastAutoPlayedMessageId) {
					_lastAutoPlayedMessageId = lastMessage.id;

					final audioUrl = _buddyService.getMessageAudioUrl(lastMessage.id);

					if (audioUrl != null) {
						_audioPlaybackService.playMessageAudio(lastMessage.id, audioUrl).catchError((_) {});
					}
				}
			}
		}

		_lastMessageCount = messageCount;
	}

	void _onBuddyConfigChanged() {
		if (!mounted) return;

		setState(() {
			_buddyName = _buddyConfigRepo.data?.name ?? 'Buddy';
		});
	}

	@override
	void dispose() {
		_buddyService.removeListener(_onBuddyServiceChanged);
		_buddyConfigRepo.removeListener(_onBuddyConfigChanged);
		if (widget.audioPlaybackService == null) {
			_audioPlaybackService.dispose();
		}
		_inputController.dispose();
		_scrollController.dispose();
		_inputFocusNode.dispose();
		super.dispose();
	}

	@override
	Widget build(BuildContext context) {
		final screen = locator<ScreenService>();

		// Rebuilt on the screen's metrics, so a rotation picks the new class.
		return ListenableBuilder(
			listenable: screen,
			builder: (context, _) {
				final sizeClass = screen.sizeClass;
				final metrics = BuddyMetrics.of(sizeClass);
				final neutrals = Theme.of(context).neutrals;
				final gap = AppSpacings.scale(metrics.gap);
				final padding = AppSpacings.scale(metrics.padding);

				return Scaffold(
					backgroundColor: neutrals.surfacePage,
					body: SafeArea(
						child: Consumer<BuddyService>(
							builder: (context, buddyService, _) {
								final notSetUp = _initProviderMissing ||
									(_initialized && buddyService.isProviderNotConfigured);

								return Column(
									children: [
										_buildHeader(context, buddyService, sizeClass),
										Expanded(
											child: Padding(
												padding: EdgeInsets.fromLTRB(padding, 0, padding, padding),
												child: Column(
													spacing: gap,
													children: [
														if (notSetUp)
															_NotSetUpBanner(sizeClass: sizeClass),
														Expanded(
															child: _buildThread(
																context,
																buddyService,
																sizeClass,
																notSetUp: notSetUp,
															),
														),
														_buildInput(context, buddyService, metrics, notSetUp: notSetUp),
													],
												),
											),
										),
									],
								);
							},
						),
					),
				);
			},
		);
	}

	Widget _buildHeader(
		BuildContext context,
		BuddyService buddyService,
		ScreenSizeClass sizeClass,
	) {
		final localizations = AppLocalizations.of(context)!;
		final headerMetrics = PageHeaderMetrics.of(sizeClass);
		final failed = _failedText != null &&
			buddyService.activeConversationId == _failedConversationId;

		final String state;
		if (!_initialized) {
			state = localizations.buddy_state_loading;
		} else if (_initProviderMissing || buddyService.isProviderNotConfigured) {
			state = localizations.buddy_state_not_set_up;
		} else if (_initFailed) {
			state = localizations.buddy_state_not_available;
		} else if (buddyService.isSendingMessage) {
			state = localizations.buddy_state_thinking;
		} else if (failed) {
			state = localizations.buddy_state_connection_problem;
		} else {
			state = localizations.buddy_state_ready;
		}

		return PageHeader(
			title: _buddyName,
			subtitle: state,
			subtitleColor: failed && !buddyService.isSendingMessage
				? Theme.of(context).status(AppStatus.warning).text
				: null,
			sizeClass: sizeClass,
			leading: Row(
				mainAxisSize: MainAxisSize.min,
				spacing: AppSpacings.scale(PageHeaderMetrics.gap),
				children: [
					const HeaderBackButton(),
					BuddyMark(
						size: headerMetrics.iconTile,
						iconSize: headerMetrics.iconSize,
					),
				],
			),
			trailing: HeaderIconButton(
				icon: MdiIcons.chatPlusOutline,
				semanticLabel: localizations.buddy_new_conversation,
				onTap: _initialized && !_initFailed ? _startNewConversation : null,
			),
		);
	}

	Future<void> _startNewConversation() async {
		final buddyService = context.read<BuddyService>();
		final spaceId = locator<DisplayRepository>().display?.spaceId;

		setState(() => _failedText = null);

		await buddyService.createNewConversation(spaceId: spaceId);
	}

	Widget _buildThread(
		BuildContext context,
		BuddyService buddyService,
		ScreenSizeClass sizeClass, {
		required bool notSetUp,
	}) {
		final localizations = AppLocalizations.of(context)!;
		final gap = AppSpacings.scale(BuddyMetrics.of(sizeClass).gap);

		// Newest first: the list is reversed so it starts at the bottom.
		final items = <Widget>[];

		if (!_initialized) {
			items.add(BuddyNoteBubble(
				label: localizations.buddy_loading_conversation,
				icon: MdiIcons.refresh,
				sizeClass: sizeClass,
			));
		} else if (notSetUp) {
			// The banner says it; the thread stays empty.
		} else if (_initFailed) {
			items.add(BuddyNoteBubble(
				label: localizations.buddy_init_failed_message,
				icon: MdiIcons.alertCircleOutline,
				sizeClass: sizeClass,
				danger: true,
				onRetry: _retryInitialization,
			));
		} else {
			final messages = buddyService.messages;

			if (buddyService.isSendingMessage) {
				items.add(BuddyNoteBubble(
					label: localizations.buddy_thinking,
					icon: MdiIcons.dotsHorizontal,
					sizeClass: sizeClass,
				));
			}

			final failedText = _failedText;
			if (failedText != null && buddyService.activeConversationId == _failedConversationId) {
				items.add(BuddyNoteBubble(
					label: localizations.buddy_not_sent,
					icon: MdiIcons.alertCircleOutline,
					sizeClass: sizeClass,
					danger: true,
					onRetry: buddyService.isSendingMessage || !buddyService.canRetrySend(failedText)
						? null
						: () => _send(failedText, retry: true),
				));
				items.add(_FailedMessage(
					text: failedText,
					at: _failedAt ?? DateTime.now(),
					sizeClass: sizeClass,
				));
			}

			if (messages.isEmpty && buddyService.isLoadingMessages) {
				items.add(BuddyNoteBubble(
					label: localizations.buddy_loading_conversation,
					icon: MdiIcons.refresh,
					sizeClass: sizeClass,
				));
			}

			if (messages.isEmpty && items.isEmpty) {
				return _Invitation(sizeClass: sizeClass, onAsk: _send);
			}

			final displayRepo = locator<DisplayRepository>();
			final canPlayAudio = displayRepo.audioOutputSupported && displayRepo.hasSpeakerEnabled;

			items.addAll(messages.reversed.map(
				(message) => MessageBubble(
					key: ValueKey(message.id),
					message: message,
					sizeClass: sizeClass,
					showSpeakerIcon: canPlayAudio && buddyService.isTtsConfigured,
					audioPlaybackService: _audioPlaybackService,
					audioUrl: message.role == BuddyMessageRole.assistant
						? buddyService.getMessageAudioUrl(message.id)
						: null,
				),
			));
		}

		return Semantics(
			label: localizations.buddy_conversation_label,
			container: true,
			child: ListView.separated(
				controller: _scrollController,
				reverse: true,
				padding: EdgeInsets.zero,
				itemCount: items.length,
				separatorBuilder: (_, __) => SizedBox(height: gap),
				itemBuilder: (_, index) => items[index],
			),
		);
	}

	Future<void> _retryInitialization() async {
		setState(() {
			_initialized = false;
			_initFailed = false;
			_initProviderMissing = false;
		});
		await _initializeConversation();
	}

	String _localizedBuddyError(AppLocalizations localizations, BuddyErrorType? errorType) {
		if (errorType == null) {
			return localizations.buddy_error_generic;
		}
		switch (errorType) {
			case BuddyErrorType.loadConversations:
				return localizations.buddy_error_load_conversations;
			case BuddyErrorType.createConversation:
				return localizations.buddy_error_create_conversation;
			case BuddyErrorType.loadMessages:
				return localizations.buddy_error_load_messages;
			case BuddyErrorType.sendMessage:
				return localizations.buddy_error_send_message;
			case BuddyErrorType.actionsMayHaveRun:
				return localizations.buddy_error_actions_may_have_run;
			case BuddyErrorType.providerNotConfigured:
				return localizations.buddy_error_provider_not_configured;
			case BuddyErrorType.requestTimeout:
				return localizations.buddy_error_request_timeout;
			case BuddyErrorType.connectionError:
				return localizations.buddy_error_connection_error;
			case BuddyErrorType.alreadyAnswered:
				return localizations.buddy_error_already_answered;
			case BuddyErrorType.generic:
				return localizations.buddy_error_generic;
		}
	}

	Widget _buildInput(
		BuildContext context,
		BuddyService buddyService,
		BuddyMetrics metrics, {
		required bool notSetUp,
	}) {
		final localizations = AppLocalizations.of(context)!;
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;

		final displayRepo = locator<DisplayRepository>();
		final canRecordAudio = displayRepo.audioInputSupported && displayRepo.hasMicrophoneEnabled;

		final off = notSetUp || (_initialized && _initFailed);
		final isDisabled = !_initialized || off;
		final isSending = buddyService.isSendingMessage;
		final isMicDisabled = isDisabled || isSending || buddyService.isSttNotConfigured || !canRecordAudio;
		final isSendDisabled = isDisabled || isSending;
		final height = AppSpacings.scale(metrics.input);

		return SizedBox(
			height: height,
			child: Row(
				spacing: AppSpacings.scale(6),
				children: [
					Expanded(
						child: Container(
							height: height,
							alignment: Alignment.centerLeft,
							padding: EdgeInsets.symmetric(horizontal: AppSpacings.scale(12)),
							decoration: BoxDecoration(
								color: off ? neutrals.fillBase : neutrals.surfaceCard,
								borderRadius: BorderRadius.circular(height / 2),
								border: Border.all(color: neutrals.borderBase),
							),
							child: TextField(
								controller: _inputController,
								focusNode: _inputFocusNode,
								enabled: !isDisabled && !isSending,
								cursorColor: theme.accent.text,
								style: TextStyle(
									fontSize: AppFontSize.base,
									color: neutrals.textPrimary,
								),
								decoration: InputDecoration.collapsed(
									hintText: off
										? localizations.buddy_hint_unavailable
										: localizations.buddy_hint_default,
									hintStyle: TextStyle(
										fontSize: AppFontSize.base,
										color: off ? neutrals.textDisabled : neutrals.textMuted,
									),
								),
								onSubmitted: (_) => _sendMessage(),
								textInputAction: TextInputAction.send,
							),
						),
					),
					ListenableBuilder(
						listenable: _audioPlaybackService,
						builder: (context, _) => _RoundButton(
							icon: MdiIcons.microphone,
							label: localizations.buddy_speak,
							side: height,
							onTap: isMicDisabled || !_audioPlaybackService.canRecord ? null : _openVoiceOverlay,
						),
					),
					_RoundButton(
						icon: MdiIcons.arrowUp,
						label: localizations.buddy_send,
						side: height,
						filled: true,
						onTap: isSendDisabled ? null : _sendMessage,
					),
				],
			),
		);
	}
}

/// Says chat is off until a provider is set up in the admin app.
class _NotSetUpBanner extends StatelessWidget {
	final ScreenSizeClass sizeClass;

	const _NotSetUpBanner({required this.sizeClass});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final info = theme.status(AppStatus.info);

		return Semantics(
			liveRegion: true,
			child: Container(
				width: double.infinity,
				constraints: BoxConstraints(minHeight: AppSpacings.scale(36)),
				padding: EdgeInsets.symmetric(
					horizontal: AppSpacings.scale(8),
					vertical: AppSpacings.scale(6),
				),
				decoration: BoxDecoration(
					color: info.soft,
					border: Border.all(color: info.border),
					borderRadius: BorderRadius.circular(AppBorderRadius.base),
				),
				child: Row(
					spacing: AppSpacings.scale(6),
					children: [
						Icon(
							MdiIcons.informationOutline,
							size: AppSpacings.scale(14),
							color: info.text,
						),
						Expanded(
							child: Text(
								AppLocalizations.of(context)!.buddy_provider_not_configured_description,
								style: TextStyle(
									fontSize: sizeClass == ScreenSizeClass.expanded
										? AppFontSize.small
										: AppFontSize.extraSmall,
									color: theme.neutrals.textPrimary,
								),
							),
						),
					],
				),
			),
		);
	}
}

/// The text of a send that failed, kept in the thread on your side.
class _FailedMessage extends StatelessWidget {
	final String text;
	final DateTime at;
	final ScreenSizeClass sizeClass;

	const _FailedMessage({
		required this.text,
		required this.at,
		required this.sizeClass,
	});

	@override
	Widget build(BuildContext context) {
		return MessageBubble(
			message: BuddyMessageModel(
				id: 'failed',
				conversationId: '',
				role: BuddyMessageRole.user,
				content: text,
				createdAt: at,
			),
			sizeClass: sizeClass,
		);
	}
}

/// Speak and Send: round, the input row's height. Send is filled with the
/// accent; off, both take the disabled colours.
class _RoundButton extends StatelessWidget {
	final IconData icon;
	final String label;
	final double side;
	final bool filled;
	final VoidCallback? onTap;

	const _RoundButton({
		required this.icon,
		required this.label,
		required this.side,
		this.filled = false,
		this.onTap,
	});

	@override
	Widget build(BuildContext context) {
		final theme = Theme.of(context);
		final neutrals = theme.neutrals;
		final accent = theme.accent;
		final enabled = onTap != null;

		final Color background;
		final Color border;
		final Color foreground;

		if (filled) {
			background = enabled ? accent.fill : neutrals.fillBase;
			border = background;
			foreground = enabled ? accent.onFill : neutrals.textDisabled;
		} else {
			background = neutrals.surfaceCard;
			border = neutrals.borderBase;
			foreground = enabled ? neutrals.textPrimary : neutrals.textDisabled;
		}

		return Semantics(
			button: true,
			enabled: enabled,
			label: label,
			excludeSemantics: true,
			onTap: onTap,
			child: GestureDetector(
				behavior: HitTestBehavior.opaque,
				onTap: onTap,
				child: Container(
					width: side,
					height: side,
					decoration: BoxDecoration(
						color: background,
						shape: BoxShape.circle,
						border: Border.all(color: border),
					),
					child: Icon(icon, size: AppSpacings.scale(18), color: foreground),
				),
			),
		);
	}
}

/// The empty thread: an invitation and a few questions to start with.
class _Invitation extends StatelessWidget {
	final ScreenSizeClass sizeClass;
	final ValueChanged<String> onAsk;

	const _Invitation({required this.sizeClass, required this.onAsk});

	@override
	Widget build(BuildContext context) {
		final localizations = AppLocalizations.of(context)!;
		final neutrals = Theme.of(context).neutrals;
		final metrics = BuddyMetrics.of(sizeClass);
		final starters = [
			localizations.buddy_starter_whats_on,
			localizations.buddy_starter_windows,
			localizations.buddy_starter_temperature,
		].take(sizeClass == ScreenSizeClass.compact ? 2 : 3);

		return LayoutBuilder(
			builder: (context, constraints) => SingleChildScrollView(
				child: ConstrainedBox(
					constraints: BoxConstraints(minHeight: constraints.maxHeight),
					child: Center(
						child: Padding(
							padding: EdgeInsets.symmetric(horizontal: AppSpacings.scale(8)),
							child: Column(
								mainAxisSize: MainAxisSize.min,
								spacing: AppSpacings.scale(8),
								children: [
									Text(
										localizations.buddy_empty_title,
										textAlign: TextAlign.center,
										style: TextStyle(
											fontSize: AppSpacings.scale(metrics.title),
											fontWeight: FontWeight.w500,
											color: neutrals.textPrimary,
										),
									),
									ConstrainedBox(
										constraints: BoxConstraints(maxWidth: AppSpacings.scale(280)),
										child: Text(
											localizations.buddy_empty_state_message,
											textAlign: TextAlign.center,
											style: TextStyle(
												fontSize: AppFontSize.small,
												color: neutrals.textSecondary,
											),
										),
									),
									Wrap(
										alignment: WrapAlignment.center,
										spacing: AppSpacings.scale(6),
										runSpacing: AppSpacings.scale(6),
										children: [
											for (final starter in starters)
												_Starter(label: starter, onTap: () => onAsk(starter)),
										],
									),
								],
							),
						),
					),
				),
			),
		);
	}
}

class _Starter extends StatelessWidget {
	final String label;
	final VoidCallback onTap;

	const _Starter({required this.label, required this.onTap});

	@override
	Widget build(BuildContext context) {
		final neutrals = Theme.of(context).neutrals;

		return Semantics(
			button: true,
			child: GestureDetector(
				behavior: HitTestBehavior.opaque,
				onTap: onTap,
				child: Container(
					constraints: BoxConstraints(minHeight: AppSpacings.scale(BuddyMetrics.button)),
					padding: EdgeInsets.symmetric(
						horizontal: AppSpacings.scale(12),
						vertical: AppSpacings.scale(4),
					),
					decoration: BoxDecoration(
						color: neutrals.surfaceCard,
						borderRadius: BorderRadius.circular(AppBorderRadius.pill),
						border: Border.all(color: neutrals.borderBase),
					),
					child: Center(
						widthFactor: 1,
						child: Text(
							label,
							textAlign: TextAlign.center,
							style: TextStyle(
								fontSize: AppFontSize.small,
								fontWeight: FontWeight.w500,
								color: neutrals.textPrimary,
							),
						),
					),
				),
			),
		);
	}
}
