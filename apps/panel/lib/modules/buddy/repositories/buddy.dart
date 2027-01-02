import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:uuid/uuid.dart';

import 'package:fastybird_smart_panel/core/interceptors/retry_interceptor.dart';
import 'package:fastybird_smart_panel/modules/buddy/constants.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/conversation.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/message.dart';
import 'package:fastybird_smart_panel/modules/buddy/models/suggestion.dart';

/// Error types for the buddy module.
///
/// Used to store structured error information so the UI can localize
/// error messages using [AppLocalizations] from a widget context.
enum BuddyErrorType {
	loadConversations,
	createConversation,
	loadMessages,
	sendMessage,
	/// The send failed after it started an action, so sending the text again may
	/// repeat it.
	actionsMayHaveRun,
	providerNotConfigured,
	requestTimeout,
	connectionError,
	/// Not a failure: the message had been answered before, so it did not run
	/// again.
	alreadyAnswered,
	generic,
}

/// The idempotency key of a message and when it was first sent with it.
typedef _SendKey = ({String key, DateTime at});

/// Repository for managing buddy module data.
///
/// Handles API calls to backend buddy endpoints and processes
/// WebSocket events for real-time updates.
class BuddyRepository extends ChangeNotifier {
	final Dio _dio;
	bool _disposed = false;

	/// Creates the idempotency key for one sendMessage or sendAudioMessage call.
	final String Function() _idempotencyKeyFactory;

	final DateTime Function() _now;

	/// Callback invoked when a new suggestion arrives via WebSocket.
	/// Used by the notification service to show toast notifications.
	void Function(BuddySuggestionModel suggestion)? onSuggestionCreated;

	/// All conversations
	List<BuddyConversationModel> _conversations = [];

	/// Messages for the active conversation
	List<BuddyMessageModel> _messages = [];

	/// Active conversation ID
	String? _activeConversationId;

	/// Active suggestions
	List<BuddySuggestionModel> _suggestions = [];

	/// Loading states
	bool _isLoadingConversations = false;
	bool _isLoadingMessages = false;
	bool _isLoadingSuggestions = false;

	/// The answer that a send has ended is not retried: a retry cannot change it,
	/// and a retry that fails would hide what the answer says.
	static const Map<String, dynamic> _endedSendIsFinal = {
		RetryInterceptor.finalCodesKey: {BuddyModuleConstants.messageRequestFailedCode},
	};

	/// Number of in-flight sendMessage calls. The UI treats > 0 as "sending".
	int _activeSendCount = 0;

	/// Keys of the sends whose outcome is not known, by conversation and text.
	/// Such a send may still be running on the backend, so the same text sent
	/// again carries the same key instead of running twice. Kept in memory only:
	/// a restart of the panel while a send is unsettled is rare enough to accept
	/// that the text then counts as a new message.
	final Map<(String, String), _SendKey> _unsettledSends = {};

	/// Per-operation error type fields for localization.
	BuddyErrorType? _conversationsErrorType;
	BuddyErrorType? _messagesErrorType;
	BuddyErrorType? _sendErrorType;

	/// Per-operation flags tracking whether the last error for each operation
	/// was a 503 indicating no AI provider is configured. Using per-operation
	/// flags prevents one operation from clearing the flag set by another.
	bool _isProviderNotConfiguredConversations = false;
	bool _isProviderNotConfiguredMessages = false;
	bool _isProviderNotConfiguredSend = false;

	/// Whether the last audio error was a 503 indicating STT is not configured.
	bool _isSttNotConfigured = false;

	BuddyRepository({
		required Dio dio,
		String Function()? idempotencyKeyFactory,
		DateTime Function()? now,
	}) : _dio = dio,
		_now = now ?? DateTime.now,
		_idempotencyKeyFactory = idempotencyKeyFactory ?? (() => const Uuid().v4());

	/// Get the current Bearer token from Dio's default headers.
	///
	/// Used by [AudioPlaybackService] to authenticate audio requests
	/// made outside of Dio (e.g., via just_audio).
	String? getCurrentToken() {
		final auth = _dio.options.headers['Authorization'];

		if (auth is String && auth.startsWith('Bearer ')) {
			return auth.substring(7);
		}

		return null;
	}

	// ============================================
	// GETTERS
	// ============================================

	List<BuddyConversationModel> get conversations => List.unmodifiable(_conversations);
	List<BuddyMessageModel> get messages => List.unmodifiable(_messages);
	String? get activeConversationId => _activeConversationId;
	List<BuddySuggestionModel> get suggestions => List.unmodifiable(_suggestions);
	int get suggestionCount => _suggestions.length;

	bool get isLoadingConversations => _isLoadingConversations;
	bool get isLoadingMessages => _isLoadingMessages;
	bool get isSendingMessage => _activeSendCount > 0;
	bool get isLoadingSuggestions => _isLoadingSuggestions;
	BuddyErrorType? get errorType => _sendErrorType ?? _conversationsErrorType ?? _messagesErrorType;
	bool get hasError => errorType != null;
	bool get isProviderNotConfigured =>
		_isProviderNotConfiguredSend ||
		_isProviderNotConfiguredConversations ||
		_isProviderNotConfiguredMessages;
	bool get isSttNotConfigured => _isSttNotConfigured;

	// ============================================
	// CONVERSATIONS API
	// ============================================

	/// Fetch all conversations
	Future<void> fetchConversations({String? spaceId}) async {
		_isLoadingConversations = true;
		_conversationsErrorType = null;
		_isProviderNotConfiguredConversations = false;
		_isSttNotConfigured = false;
		notifyListeners();

		try {
			final queryParams = <String, dynamic>{};

			if (spaceId != null) queryParams['space_id'] = spaceId;

			final response = await _dio.get(
				BuddyModuleConstants.conversationsPath,
				queryParameters: queryParams.isNotEmpty ? queryParams : null,
			);

			if (response.statusCode != null && response.statusCode! >= 200 && response.statusCode! < 300 && response.data != null) {
				final data = response.data['data'];

				if (data is List) {
					_conversations = data
						.map((json) => BuddyConversationModel.fromJson(
							json as Map<String, dynamic>,
						))
						.toList();
				}
			}
		} on DioException catch (e) {
			_conversationsErrorType = _parseErrorType(e);
			_isProviderNotConfiguredConversations = e.response?.statusCode == 503;

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error fetching conversations: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			_conversationsErrorType = BuddyErrorType.loadConversations;

			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error fetching conversations: $e');
			}
		} finally {
			_isLoadingConversations = false;
			notifyListeners();
		}
	}

	/// Create a new conversation
	Future<BuddyConversationModel?> createConversation({
		String? title,
		String? spaceId,
	}) async {
		_conversationsErrorType = null;
		_isProviderNotConfiguredConversations = false;
		_isSttNotConfigured = false;

		try {
			final inner = <String, dynamic>{};

			if (title != null) inner['title'] = title;
			if (spaceId != null) inner['space_id'] = spaceId;

			final response = await _dio.post(
				BuddyModuleConstants.conversationsPath,
				data: {'data': inner},
			);

			if (response.statusCode == 201 && response.data != null) {
				final data = response.data['data'];

				if (data is Map<String, dynamic>) {
					final conversation = BuddyConversationModel.fromJson(data);
					_conversations.insert(0, conversation);
					notifyListeners();

					return conversation;
				}
			}
		} on DioException catch (e) {
			_conversationsErrorType = _parseErrorType(e);
			_isProviderNotConfiguredConversations = e.response?.statusCode == 503;

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error creating conversation: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			_conversationsErrorType = BuddyErrorType.createConversation;

			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error creating conversation: $e');
			}
		}

		notifyListeners();

		return null;
	}

	/// Get conversation with messages
	Future<void> fetchConversationMessages(String conversationId) async {
		_isLoadingMessages = true;
		_activeConversationId = conversationId;
		_messagesErrorType = null;
		_isProviderNotConfiguredMessages = false;
		_isSttNotConfigured = false;
		notifyListeners();

		try {
			final response = await _dio.get(
				'${BuddyModuleConstants.conversationsPath}/$conversationId/messages',
			);

			if (response.statusCode != null && response.statusCode! >= 200 && response.statusCode! < 300 && response.data != null) {
				final data = response.data['data'];

				if (data is List) {
					_messages = data
						.map((json) => BuddyMessageModel.fromJson(
							json as Map<String, dynamic>,
						))
						.toList();
				}
			}
		} on DioException catch (e) {
			_messagesErrorType = _parseErrorType(e);
			_isProviderNotConfiguredMessages = e.response?.statusCode == 503;

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error fetching messages: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			_messagesErrorType = BuddyErrorType.loadMessages;

			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error fetching messages: $e');
			}
		} finally {
			_isLoadingMessages = false;
			notifyListeners();
		}
	}

	/// Send a message and get AI response
	///
	/// With [onlyIfKept] it posts only while the key of an earlier unsettled
	/// send of the same text is kept (see [hasKeptSend]), so a retry never goes
	/// out under a new key; otherwise it returns null without posting.
	Future<BuddyMessageModel?> sendMessage(
		String conversationId,
		String content, {
		bool onlyIfKept = false,
	}) async {
		// One key per message: a resend of the same request (by the retry
		// interceptor or the 409 wait below) carries the same key, so the
		// backend never runs the message twice.
		final unsettledId = (conversationId, content.trim());
		final unsettled = _takeUnsettledSend(unsettledId);

		if (onlyIfKept && unsettled == null) return null;

		_activeSendCount++;
		_sendErrorType = null;
		_isProviderNotConfiguredSend = false;
		_isSttNotConfigured = false;

		// Track whether the success path already decremented the counter
		// so the finally block doesn't double-decrement.
		bool decremented = false;

		final sendKey = unsettled ?? (key: _idempotencyKeyFactory(), at: _now());

		final shownIds = _messages.map((m) => m.id).toSet();

		// Ends the send at the deadline, whatever it waits for: the posts, the
		// attempts of the retry interceptor and the waits between them.
		final cancelToken = CancelToken();
		final deadline = Timer(
			BuddyModuleConstants.replySettleDeadline,
			cancelToken.cancel,
		);

		// Add user message immediately for optimistic UI
		final userMessage = BuddyMessageModel(
			id: 'pending_${DateTime.now().millisecondsSinceEpoch}',
			conversationId: conversationId,
			role: BuddyMessageRole.user,
			content: content,
			createdAt: DateTime.now(),
		);
		_messages.add(userMessage);
		notifyListeners();

		try {
			final response = await _postUntilAnswered(
				'${BuddyModuleConstants.conversationsPath}/$conversationId/messages',
				() => {
					'data': {'content': content, 'idempotency_key': sendKey.key},
				},
				cancelToken,
			);

			// The send is answered: the reconcile below has its own timeout,
			// so a reply near the deadline still shows the stored messages.
			deadline.cancel();

			if (unsettled != null && shownIds.contains(_replyId(response))) {
				// The earlier send had gone through and its reply was already
				// on screen. Whether the user meant to repeat it is not known,
				// so nothing runs again until the text is sent once more. The
				// notice means nothing in another conversation.
				if (_activeConversationId == conversationId) {
					_sendErrorType = BuddyErrorType.alreadyAnswered;
				}

				_messages.removeWhere((m) => m.id == userMessage.id);

				return null;
			}

			if ((response.statusCode == 200 || response.statusCode == 201) &&
				response.data != null) {
				final data = response.data['data'];

				if (data is Map<String, dynamic>) {
					final assistantMessage = BuddyMessageModel.fromJson(data);

					// Add the assistant message to the local list immediately
					// so it's visible even if the subsequent refresh fails. A
					// refresh during the send may have loaded it already.
					if (_activeConversationId == conversationId &&
						!_messages.any((m) => m.id == assistantMessage.id)) {
						_messages.add(assistantMessage);
					}

					// Remove the optimistic user message — the server data
					// from reconciliation will contain the real version with
					// a server-assigned ID.
					_messages.removeWhere((m) => m.id == userMessage.id);

					// Decrement before reconciliation so the UI hides the
					// "Thinking…" indicator for this send while still showing
					// it if another send is in-flight.
					_activeSendCount--;
					decremented = true;
					notifyListeners();

					// Silently reconcile optimistic user message with server
					// state. This must NOT reset _error or toggle
					// _isLoadingMessages — a fetch failure here should not
					// overwrite the successful send context.
					await _reconcileMessages(conversationId);

					return assistantMessage;
				}
			}

			// Non-200 status or unexpected data shape — decrement and
			// reconcile from the server so the optimistic pending_*
			// message is replaced. The backend may have run the message, so
			// the same text keeps its key.
			_unsettledSends[unsettledId] = sendKey;
			_activeSendCount--;
			decremented = true;
			notifyListeners();

			await _reconcileMessages(conversationId);
		} on DioException catch (e) {
			if (!_settlesSend(e)) {
				_unsettledSends[unsettledId] = sendKey;
			}

			_sendErrorType = _parseErrorType(e);
			_isProviderNotConfiguredSend = e.response?.statusCode == 503;

			// Remove the optimistic user message on error
			_messages.removeWhere((m) => m.id == userMessage.id);

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error sending message: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			// Not a network error: the post may have gone through (a reply that
			// does not parse), so the same text keeps its key.
			_unsettledSends[unsettledId] = sendKey;
			_sendErrorType = BuddyErrorType.sendMessage;

			// Remove the optimistic user message on error
			_messages.removeWhere((m) => m.id == userMessage.id);

			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error sending message: $e');
			}
		} finally {
			deadline.cancel();

			if (!decremented) {
				_activeSendCount--;
			}
			notifyListeners();
		}

		return null;
	}

	/// Posts a message and, while the backend answers 409 (the first send with
	/// its key is still running), waits [BuddyModuleConstants.replyPollInterval]
	/// and posts again, until [deadline] is cancelled. [body] builds each post's
	/// body, carrying the same key: a sent FormData cannot be sent again. The
	/// deadline surfaces as a receive timeout, which maps to
	/// [BuddyErrorType.requestTimeout].
	Future<Response<dynamic>> _postUntilAnswered(
		String path,
		Object Function() body,
		CancelToken deadline,
	) async {
		while (true) {
			try {
				return await _dio.post(
					path,
					data: body(),
					options: Options(extra: _endedSendIsFinal),
					cancelToken: deadline,
				);
			} on DioException catch (e) {
				if (!deadline.isCancelled) {
					if (e.response?.statusCode != 409) {
						rethrow;
					}

					await Future.any<void>([
						Future.delayed(BuddyModuleConstants.replyPollInterval),
						deadline.whenCancel,
					]);
				}

				if (deadline.isCancelled) {
					throw DioException(
						requestOptions: e.requestOptions,
						response: e.response,
						type: DioExceptionType.receiveTimeout,
					);
				}
			}
		}
	}

	/// Whether the key of an earlier unsettled send of [content] in
	/// [conversationId] is still kept, so sending it again cannot run it twice.
	/// The key expires [BuddyModuleConstants.unsettledSendReuse] after it was
	/// made, however often the send failed since.
	bool hasKeptSend(String conversationId, String content) {
		final at = _unsettledSends[(conversationId, content.trim())]?.at;

		return at != null && _now().difference(at) < BuddyModuleConstants.unsettledSendReuse;
	}

	/// Removes and returns the key of an unsettled send, unless it expired.
	_SendKey? _takeUnsettledSend((String, String) id) {
		final now = _now();

		_unsettledSends.removeWhere(
			(_, send) => now.difference(send.at) >= BuddyModuleConstants.unsettledSendReuse,
		);

		return _unsettledSends.remove(id);
	}

	/// Whether a failed post tells how its send ended. Network errors,
	/// timeouts, gateway errors and backend errors from before the send do not:
	/// an earlier post of the same key may still be running.
	bool _settlesSend(DioException e) {
		final status = e.response?.statusCode;

		if (e.type != DioExceptionType.badResponse || status == null) {
			return false;
		}

		final body = e.response?.data;

		// The backend's own answer that the send has ended.
		if (body is Map && body['code'] == BuddyModuleConstants.messageRequestFailedCode) {
			return true;
		}

		return status >= 400 &&
			status < 500 &&
			!const {401, 403, 408, 409, 429}.contains(status);
	}

	/// The id of the reply in the answer to a posted message.
	String? _replyId(Response<dynamic> response) {
		final body = response.data;
		final data = body is Map ? body['data'] : null;
		final id = data is Map ? data['id'] : null;

		return id is String ? id : null;
	}

	/// Send an audio message — uploads audio, backend transcribes and responds.
	///
	/// [placeholderText] is the optimistic message shown while audio is being
	/// transcribed. Callers with access to [BuildContext] should pass a
	/// localized string; otherwise the default English fallback is used.
	Future<BuddyMessageModel?> sendAudioMessage(
		String conversationId,
		Uint8List audioBytes,
		String mimeType, {
		String placeholderText = 'Transcribing audio...',
		CancelToken? cancelToken,
		VoidCallback? onAnswered,
	}) async {
		_activeSendCount++;
		_sendErrorType = null;
		_isProviderNotConfiguredSend = false;
		_isSttNotConfigured = false;

		// Track whether the success path already decremented the counter
		// so the finally block doesn't double-decrement.
		bool decremented = false;

		// One key per recording: a resend of the same request (by the retry
		// interceptor or the 409 wait below) carries the same key, so the
		// backend never runs the recording twice. A recording cannot be sent
		// again from the UI, so the key is not kept after this call.
		final idempotencyKey = _idempotencyKeyFactory();

		// Ends the send at the deadline, whatever it waits for: the posts, the
		// attempts of the retry interceptor and the waits between them.
		cancelToken ??= CancelToken();
		final deadline = Timer(
			BuddyModuleConstants.replySettleDeadline,
			cancelToken.cancel,
		);

		// Add optimistic "transcribing…" placeholder
		final userMessage = BuddyMessageModel(
			id: 'pending_audio_${DateTime.now().millisecondsSinceEpoch}',
			conversationId: conversationId,
			role: BuddyMessageRole.user,
			content: placeholderText,
			createdAt: DateTime.now(),
		);
		_messages.add(userMessage);
		notifyListeners();

		try {
			final extension = _mimeToExtension(mimeType);

			final response = await _postUntilAnswered(
				'${BuddyModuleConstants.conversationsPath}/$conversationId/audio',
				() => FormData.fromMap({
					'idempotency_key': idempotencyKey,
					'audio': MultipartFile.fromBytes(
						audioBytes,
						filename: 'audio.$extension',
						contentType: DioMediaType.parse(mimeType),
					),
				}),
				cancelToken,
			);

			// The send is answered: the reconcile below has its own timeout,
			// so a reply near the deadline still shows the stored messages.
			deadline.cancel();

			if (response.statusCode != null && response.statusCode! >= 200 && response.statusCode! < 300 && response.data != null) {
				final data = response.data['data'];

				if (data is Map<String, dynamic>) {
					final assistantMessage = BuddyMessageModel.fromJson(data);

					// Observers may start playing this reply while the message list
					// is still reconciling. The upload is no longer cancellable.
					onAnswered?.call();

					// A refresh during the send may have loaded it already.
					if (_activeConversationId == conversationId &&
						!_messages.any((m) => m.id == assistantMessage.id)) {
						_messages.add(assistantMessage);
					}

					_messages.removeWhere((m) => m.id == userMessage.id);

					_activeSendCount--;
					decremented = true;
					notifyListeners();

					await _reconcileMessages(conversationId);

					return assistantMessage;
				}
			}

			_activeSendCount--;
			decremented = true;
			notifyListeners();

			await _reconcileMessages(conversationId);
		} on DioException catch (e) {
			_sendErrorType = _parseAudioError(e);

			_messages.removeWhere((m) => m.id == userMessage.id);

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error sending audio: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			_sendErrorType = BuddyErrorType.sendMessage;

			_messages.removeWhere((m) => m.id == userMessage.id);

			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error sending audio: $e');
			}
		} finally {
			deadline.cancel();

			if (!decremented) {
				_activeSendCount--;
			}
			notifyListeners();
		}

		return null;
	}

	/// Build the full URL for a message's TTS audio endpoint.
	///
	/// The URL is constructed from the Dio base URL so it can be
	/// passed directly to an audio player (e.g. just_audio).
	String getMessageAudioUrl(String conversationId, String messageId) {
		final base = _dio.options.baseUrl.replaceAll(RegExp(r'/+$'), '');

		return '$base${BuddyModuleConstants.conversationsPath}/$conversationId/messages/$messageId/audio';
	}

	/// Delete a conversation
	Future<bool> deleteConversation(String conversationId) async {
		try {
			final response = await _dio.delete(
				'${BuddyModuleConstants.conversationsPath}/$conversationId',
			);

			if (response.statusCode == 204 || response.statusCode == 200) {
				_conversations.removeWhere((c) => c.id == conversationId);
				_unsettledSends.removeWhere((id, _) => id.$1 == conversationId);

				if (_activeConversationId == conversationId) {
					_activeConversationId = null;
					_messages = [];
				}

				notifyListeners();

				return true;
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error deleting conversation: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error deleting conversation: $e');
			}
		}

		return false;
	}

	// ============================================
	// SUGGESTIONS API
	// ============================================

	/// Fetch active suggestions
	Future<void> fetchSuggestions({String? spaceId}) async {
		_isLoadingSuggestions = true;
		notifyListeners();

		try {
			final queryParams = <String, dynamic>{};

			if (spaceId != null) queryParams['space_id'] = spaceId;

			final response = await _dio.get(
				BuddyModuleConstants.suggestionsPath,
				queryParameters: queryParams.isNotEmpty ? queryParams : null,
			);

			if (response.statusCode != null && response.statusCode! >= 200 && response.statusCode! < 300 && response.data != null) {
				final data = response.data['data'];

				if (data is List) {
					_suggestions = data
						.map((json) => BuddySuggestionModel.fromJson(
							json as Map<String, dynamic>,
						))
						// Applied in the admin only, where its draft opens in the editor
						.where((suggestion) => !suggestion.type.isAdminOnly)
						.toList();
				}
			}
		} on DioException catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error fetching suggestions: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error fetching suggestions: $e');
			}
		} finally {
			_isLoadingSuggestions = false;
			notifyListeners();
		}
	}

	/// Submit feedback for a suggestion.
	///
	/// Any 2xx answer counts, and its `data.success` says whether the
	/// gateway applied it: false when the scene of an applied suggestion
	/// could not be created, and the suggestion then stays active. A
	/// suggestion the gateway no longer has (404) is [SuggestionFeedbackOutcome.gone].
	///
	/// The suggestion is NOT removed from [_suggestions] here — call
	/// [removeSuggestion] after the exit animation completes to avoid the
	/// widget being ripped out of the tree mid-animation.
	Future<SuggestionFeedbackOutcome> submitSuggestionFeedback(
		String suggestionId,
		String feedback,
	) async {
		try {
			final response = await _dio.post(
				'${BuddyModuleConstants.suggestionsPath}/$suggestionId/feedback',
				data: {
					'data': {'feedback': feedback},
				},
			);

			final status = response.statusCode ?? 0;

			if (status >= 200 && status < 300) {
				final body = response.data;
				final data = body is Map ? body['data'] : null;

				return data is Map && data['success'] == false
						? SuggestionFeedbackOutcome.failed
						: SuggestionFeedbackOutcome.recorded;
			}

			if (status == 404) {
				return SuggestionFeedbackOutcome.gone;
			}
		} on DioException catch (e) {
			if (e.response?.statusCode == 404) {
				return SuggestionFeedbackOutcome.gone;
			}

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Error submitting feedback: ${e.response?.statusCode}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint('[BUDDY MODULE] Error submitting feedback: $e');
			}
		}

		return SuggestionFeedbackOutcome.failed;
	}

	/// Remove a suggestion from the local list after the UI exit animation
	/// has completed.
	void removeSuggestion(String suggestionId) {
		_suggestions.removeWhere((s) => s.id == suggestionId);
		notifyListeners();
	}

	// ============================================
	// WEBSOCKET EVENT HANDLERS
	// ============================================

	/// Handle a WebSocket event from the buddy module
	void handleSocketEvent(String event, Map<String, dynamic> payload) {
		if (event == BuddyModuleConstants.suggestionCreatedEvent) {
			_handleSuggestionCreated(payload);
		} else if (event == BuddyModuleConstants.conversationMessageReceivedEvent) {
			_handleMessageReceived(payload);
		}
	}

	void _handleSuggestionCreated(Map<String, dynamic> payload) {
		try {
			final suggestion = BuddySuggestionModel.fromJson(payload);

			// Applied in the admin only, where its draft opens in the editor
			if (suggestion.type.isAdminOnly) {
				return;
			}

			// Avoid duplicates
			if (!_suggestions.any((s) => s.id == suggestion.id)) {
				_suggestions.add(suggestion);
				onSuggestionCreated?.call(suggestion);
				notifyListeners();
			}

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Suggestion created via WebSocket: ${suggestion.id}',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Failed to parse suggestion event: $e',
				);
			}
		}
	}

	void _handleMessageReceived(Map<String, dynamic> payload) {
		try {
			final conversationId = payload['conversation_id'] as String?;

			// Only add if it's for the active conversation
			if (conversationId != null && conversationId == _activeConversationId) {
				final rawId = payload['message_id'] as String?;
				final hasServerId = rawId != null && rawId.isNotEmpty;
				final messageId = hasServerId
					? rawId
					: 'ws_${DateTime.now().millisecondsSinceEpoch}';

				final message = BuddyMessageModel(
					id: messageId,
					conversationId: conversationId,
					role: BuddyMessageRole.fromString(payload['role'] as String? ?? 'assistant'),
					content: payload['content'] as String? ?? '',
					createdAt: DateTime.now(),
				);

				// Deduplicate: skip if we already have a message with the
				// same server ID, or if we have a pending optimistic message
				// with the same content (from the sending panel).
				final isDuplicate = (hasServerId &&
					_messages.any((m) => m.id == message.id)) ||
					(message.role == BuddyMessageRole.user &&
					_messages.any((m) =>
						m.id.startsWith('pending_') &&
						m.content == message.content));

				if (!isDuplicate) {
					_messages.add(message);
					notifyListeners();
				}
			}

			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Message received via WebSocket for conversation: $conversationId',
				);
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Failed to parse message event: $e',
				);
			}
		}
	}

	// ============================================
	// HELPERS
	// ============================================

	/// Silently refresh the message list from the server without touching
	/// error fields, provider-not-configured flags, or [_isLoadingMessages].
	///
	/// Used after a successful [sendMessage] to reconcile the optimistic
	/// pending user message with the real server data. Failures are logged
	/// but never surface to the UI — the locally-added messages remain.
	///
	/// Any optimistic `pending_*` messages that were added by concurrent
	/// [sendMessage] calls are preserved and appended after the server data
	/// so they are not silently dropped.
	///
	/// Does nothing when another conversation is on screen, before or after the
	/// request: a send can outlive its conversation there by minutes.
	///
	/// Bounded by [BuddyModuleConstants.reconcileTimeout] of its own, not by the
	/// deadline of the send it follows: a reply that arrives near that deadline
	/// would otherwise lose the stored version of its user message.
	Future<void> _reconcileMessages(String conversationId) async {
		if (_activeConversationId != conversationId) {
			return;
		}

		final cancelToken = CancelToken();
		final timeout = Timer(
			BuddyModuleConstants.reconcileTimeout,
			cancelToken.cancel,
		);

		try {
			final response = await _dio.get(
				'${BuddyModuleConstants.conversationsPath}/$conversationId/messages',
				cancelToken: cancelToken,
			);

			if (_activeConversationId != conversationId) {
				return;
			}

			if (response.statusCode != null && response.statusCode! >= 200 && response.statusCode! < 300 && response.data != null) {
				final data = response.data['data'];

				if (data is List) {
					// Collect any optimistic pending messages that are not
					// yet on the server so they survive the list replacement.
					final pendingMessages = _messages
						.where((m) => m.id.startsWith('pending_'))
						.toList();

					_messages = data
						.map((json) => BuddyMessageModel.fromJson(
							json as Map<String, dynamic>,
						))
						.toList();

					if (pendingMessages.isNotEmpty) {
						_messages.addAll(pendingMessages);
					}

					notifyListeners();
				}
			}
		} catch (e) {
			if (kDebugMode) {
				debugPrint(
					'[BUDDY MODULE] Silent message reconciliation failed: $e',
				);
			}
		} finally {
			timeout.cancel();
		}
	}

	/// Clear error state
	void clearError() {
		_conversationsErrorType = null;
		_messagesErrorType = null;
		_sendErrorType = null;
		_isProviderNotConfiguredConversations = false;
		_isProviderNotConfiguredMessages = false;
		_isProviderNotConfiguredSend = false;
		_isSttNotConfigured = false;
		notifyListeners();
	}

	/// Clear active conversation
	void clearActiveConversation() {
		_activeConversationId = null;
		_messages = [];
		notifyListeners();
	}

	// A cancelled audio send or conversation lookup may settle after teardown.
	@override
	void notifyListeners() {
		if (!_disposed) super.notifyListeners();
	}

	@override
	void dispose() {
		_disposed = true;
		_conversations = [];
		_messages = [];
		_suggestions = [];
		_unsettledSends.clear();
		super.dispose();
	}

	/// Whether the backend said that the failed send may have run some actions.
	bool _mayHaveRunActions(DioException e) {
		final body = e.response?.data;

		return body is Map &&
			body['code'] == BuddyModuleConstants.messageRequestFailedCode &&
			body['actions_may_have_run'] == true;
	}

	BuddyErrorType _parseErrorType(DioException e) {
		if (_mayHaveRunActions(e)) {
			return BuddyErrorType.actionsMayHaveRun;
		}

		if (e.response?.statusCode == 503) {
			return BuddyErrorType.providerNotConfigured;
		}

		return _parseGenericError(e);
	}

	BuddyErrorType _parseAudioError(DioException e) {
		if (_mayHaveRunActions(e)) {
			return BuddyErrorType.actionsMayHaveRun;
		}

		if (e.response?.statusCode == 503) {
			// The audio endpoint can return 503 from either the STT provider
			// (transcription step) or the LLM provider (chat step). Inspect
			// the response message to distinguish between the two.
			final data = e.response?.data;
			final message = data is Map<String, dynamic> ? data['message'] as String? : null;
			final isLlmError = message != null && message.contains('AI provider');

			if (isLlmError) {
				_isProviderNotConfiguredSend = true;

				return BuddyErrorType.providerNotConfigured;
			}

			// A replayed failure does not tell which provider failed: it
			// must not switch the microphone off as if STT were missing.
			final isReplayed = data is Map<String, dynamic> &&
				data['code'] == BuddyModuleConstants.messageRequestFailedCode;

			if (!isReplayed || (message != null && message.contains('STT provider'))) {
				_isSttNotConfigured = true;

				return BuddyErrorType.providerNotConfigured;
			}
		}

		return _parseGenericError(e);
	}

	BuddyErrorType _parseGenericError(DioException e) {
		if (e.type == DioExceptionType.connectionTimeout ||
			e.type == DioExceptionType.receiveTimeout) {
			return BuddyErrorType.requestTimeout;
		}

		if (e.type == DioExceptionType.connectionError) {
			return BuddyErrorType.connectionError;
		}

		return BuddyErrorType.generic;
	}

	String _mimeToExtension(String mimeType) {
		switch (mimeType) {
			case 'audio/wav':
			case 'audio/wave':
			case 'audio/x-wav':
				return 'wav';
			case 'audio/webm':
				return 'webm';
			case 'audio/ogg':
				return 'ogg';
			case 'audio/mpeg':
				return 'mp3';
			default:
				return 'wav';
		}
	}
}
