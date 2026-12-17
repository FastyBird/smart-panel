import { type ComputedRef, type Ref, computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { MODULES_PREFIX } from '../../../app.constants';
import { getRequestErrorMessage, isApiRequestTimeout, useBackend, useFlashMessage } from '../../../common';
import {
	BUDDY_MODULE_PREFIX,
	BUDDY_REPLY_POLL_INTERVAL_MS,
	BUDDY_REPLY_REQUEST_TIMEOUT_MS,
	BUDDY_REPLY_SETTLE_DEADLINE_MS,
} from '../buddy.constants';
import type { IConversation, IMessage } from '../buddy.types';
import { acquireSendKey, forgetConversationSends, settleSendKey } from '../services/unsettled-sends.service';
import { getSendOutcome, mayHaveRunActions } from '../utils/send-outcome.utils';

import { type IProviderStatus, useBuddyProviders } from './useBuddyProviders';
import { useBuddyTtsProviders } from './useBuddyTtsProviders';

export interface IUseBuddyChat {
	conversations: Ref<IConversation[]>;
	activeConversationId: Ref<string | null>;
	messages: Ref<IMessage[]>;
	activeConversation: ComputedRef<IConversation | undefined>;
	hasActiveConversation: ComputedRef<boolean>;
	isLoadingConversations: Ref<boolean>;
	isLoadingMessages: Ref<boolean>;
	/** The conversation whose messages have been read at least once; until then its chat waits */
	messagesLoadedFor: Ref<string | null>;
	/** The conversation whose messages could not be read; its chat offers to read them again */
	messagesFailedFor: Ref<string | null>;
	/** The last read of the conversations failed */
	conversationsFetchFailed: Ref<boolean>;
	/** The last read of the AI providers failed, so whether one is ready is not known */
	providerFetchFailed: Ref<boolean>;
	/** Unsent messages by conversation, kept while the chat's layout changes or another conversation is open */
	drafts: Ref<Record<string, string>>;
	/** A send of the open conversation is running; other conversations send independently */
	isSending: ComputedRef<boolean>;
	/** True from the first "still running" answer or reply timeout until the send of the open conversation settles */
	isAwaitingReply: ComputedRef<boolean>;
	isProviderNotConfigured: ComputedRef<boolean>;
	providerStatuses: Ref<IProviderStatus[]>;
	selectedProviderStatus: ComputedRef<IProviderStatus | undefined>;
	isTtsConfigured: ComputedRef<boolean>;
	playingMessageId: Ref<string | null>;
	audioLoading: Ref<boolean>;
	fetchConversations: () => Promise<void>;
	fetchProviderStatuses: () => Promise<void>;
	fetchTtsProviderStatuses: () => Promise<void>;
	createConversation: (title?: string) => Promise<IConversation | undefined>;
	selectConversation: (id: string) => Promise<void>;
	closeConversation: () => void;
	refreshMessages: (conversationId: string) => Promise<void>;
	sendMessage: (content: string) => Promise<void>;
	/** Resolves true once the conversation is gone */
	deleteConversation: (id: string) => Promise<boolean>;
	playMessageAudio: (messageId: string) => Promise<void>;
	stopAudio: () => void;
}

export const useBuddyChat = (): IUseBuddyChat => {
	const { t } = useI18n();
	const backend = useBackend();
	const flashMessage = useFlashMessage();
	const { providerStatuses, providerStatusesFetched, providerFetchFailed, fetchProviderStatuses } = useBuddyProviders();
	const { ttsProviderStatuses, ttsProviderStatusesFetched, fetchTtsProviderStatuses } = useBuddyTtsProviders();

	const conversations = ref<IConversation[]>([]);
	const activeConversationId = ref<string | null>(null);
	const messages = ref<IMessage[]>([]);

	const isLoadingConversations = ref<boolean>(false);
	const isLoadingMessages = ref<boolean>(false);
	const messagesLoadedFor = ref<string | null>(null);
	const messagesFailedFor = ref<string | null>(null);
	const conversationsFetchFailed = ref<boolean>(false);
	const drafts = ref<Record<string, string>>({});
	// Sends in flight by conversation id: every conversation sends, waits and settles on its own
	const sendStates = ref<Record<string, 'sending' | 'awaiting'>>({});
	// The optimistic user message of each send in flight, shown again when its conversation is reopened, with the ids of
	// the messages that were stored before it
	const pendingMessages = new Map<string, { message: IMessage; storedBefore: Set<string> }>();

	const isSending = computed<boolean>(() => activeConversationId.value !== null && sendStates.value[activeConversationId.value] !== undefined);
	const isAwaitingReply = computed<boolean>(() => activeConversationId.value !== null && sendStates.value[activeConversationId.value] === 'awaiting');

	let disposed = false;
	// Every loop in flight owns one wait at a time; unmount ends all of them
	const waits = new Set<{ timer: ReturnType<typeof setTimeout>; done: () => void }>();

	const wait = (ms: number): Promise<void> =>
		new Promise<void>((resolve) => {
			if (disposed) {
				resolve();

				return;
			}

			const entry = {
				timer: setTimeout(() => {
					waits.delete(entry);
					resolve();
				}, ms),
				done: resolve,
			};

			waits.add(entry);
		});

	const selectedProviderStatus = computed<IProviderStatus | undefined>(() => {
		return providerStatuses.value.find((p) => p.selected);
	});

	const isProviderNotConfigured = computed<boolean>(() => {
		// Unknown rather than missing: the chat view offers to read the providers again instead of leading to setup
		if (!providerStatusesFetched.value || providerFetchFailed.value) {
			return false;
		}

		if (providerStatuses.value.length === 0) {
			return true;
		}

		const selected = selectedProviderStatus.value;

		if (!selected) {
			return true;
		}

		return !selected.enabled || !selected.configured;
	});

	const activeConversation = computed<IConversation | undefined>(() => {
		return conversations.value.find((c) => c.id === activeConversationId.value);
	});

	const hasActiveConversation = computed<boolean>(() => {
		return activeConversationId.value !== null;
	});

	const fetchConversations = async (): Promise<void> => {
		isLoadingConversations.value = true;
		conversationsFetchFailed.value = false;

		try {
			const {
				data: responseData,
				error: apiError,
				response: res,
			} = await backend.client.GET(`/${MODULES_PREFIX}/${BUDDY_MODULE_PREFIX}/conversations`);

			if (apiError || !responseData) {
				if (res?.status !== 503) {
					flashMessage.error(t('buddyModule.messages.errors.loadConversations'));
				}

				conversationsFetchFailed.value = true;

				return;
			}

			conversations.value = responseData.data as IConversation[];
		} catch (err: unknown) {
			flashMessage.error(getRequestErrorMessage(err, t('buddyModule.messages.errors.loadConversations'), t));

			conversationsFetchFailed.value = true;
		} finally {
			isLoadingConversations.value = false;
		}
	};

	const createConversation = async (title?: string): Promise<IConversation | undefined> => {
		try {
			const {
				data: responseData,
				error: apiError,
				response: res,
			} = await backend.client.POST(`/${MODULES_PREFIX}/${BUDDY_MODULE_PREFIX}/conversations`, {
				body: { data: { title: title ?? undefined } },
			});

			if (apiError || !responseData) {
				if (res?.status !== 503) {
					flashMessage.error(t('buddyModule.messages.errors.createConversation'));
				}

				return undefined;
			}

			const created = responseData.data as IConversation;

			// The new conversation is open from here on: audio of the one before stops
			stopAudio();

			conversations.value.unshift(created);
			activeConversationId.value = created.id;
			messages.value = [];
			// A new conversation has no messages to read
			messagesLoadedFor.value = created.id;

			return created;
		} catch (err: unknown) {
			flashMessage.error(getRequestErrorMessage(err, t('buddyModule.messages.errors.createConversation'), t));
		}

		return undefined;
	};

	// A send in flight shows its message until the stored ones include it: the backend stores it before its reply arrives
	const showPending = (conversationId: string): void => {
		const pending = pendingMessages.get(conversationId);

		if (!pending || messages.value.some((m) => m.id === pending.message.id)) {
			return;
		}

		const isStored = messages.value.some((m) => m.role === 'user' && m.content === pending.message.content && !pending.storedBefore.has(m.id));

		if (isStored) {
			pendingMessages.delete(conversationId);
		} else {
			messages.value.push(pending.message);
		}
	};

	const fetchMessagesInternal = async (conversationId: string, quiet: boolean): Promise<void> => {
		if (!quiet) {
			isLoadingMessages.value = true;

			if (messagesFailedFor.value === conversationId) {
				messagesFailedFor.value = null;
			}
		}

		// A read the open conversation is still waiting for failed: its chat shows the failure instead of loading on
		const markFailed = (): void => {
			if (!quiet && activeConversationId.value === conversationId && messagesLoadedFor.value !== conversationId) {
				messagesFailedFor.value = conversationId;
			}
		};

		try {
			const {
				data: responseData,
				error: apiError,
				response: res,
			} = await backend.client.GET(`/${MODULES_PREFIX}/${BUDDY_MODULE_PREFIX}/conversations/{id}/messages`, {
				params: {
					path: { id: conversationId },
				},
			});

			if (apiError || !responseData) {
				if (!quiet && res?.status !== 503) {
					flashMessage.error(t('buddyModule.messages.errors.loadMessages'));
				}

				markFailed();

				return;
			}

			if (activeConversationId.value === conversationId) {
				messages.value = responseData.data as IMessage[];
				messagesLoadedFor.value = conversationId;

				showPending(conversationId);
			}
		} catch (err: unknown) {
			if (!quiet) {
				flashMessage.error(getRequestErrorMessage(err, t('buddyModule.messages.errors.loadMessages'), t));
			}

			markFailed();
		} finally {
			if (!quiet) {
				isLoadingMessages.value = false;
			}
		}
	};

	const fetchMessages = (conversationId: string): Promise<void> => fetchMessagesInternal(conversationId, false);

	// Lightweight message refresh that skips the isLoadingMessages flag,
	// suitable for background polling without UI flicker.
	// Errors are silently ignored to avoid toast spam during transient network issues.
	const fetchMessagesQuiet = (conversationId: string): Promise<void> => fetchMessagesInternal(conversationId, true);

	const selectConversation = async (id: string): Promise<void> => {
		// Another conversation's messages never show under this one while its own are read
		if (activeConversationId.value !== id) {
			stopAudio();

			messages.value = [];
			messagesLoadedFor.value = null;
			messagesFailedFor.value = null;
		}

		activeConversationId.value = id;

		showPending(id);

		await fetchMessages(id);
	};

	const sendMessage = async (content: string): Promise<void> => {
		if (!activeConversationId.value || !content.trim() || sendStates.value[activeConversationId.value] !== undefined) {
			return;
		}

		const conversationId = activeConversationId.value;
		const text = content.trim();
		const pendingId = `pending_${Date.now()}`;
		const startedAt = Date.now();

		const shownIds = new Set(messages.value.map((m) => m.id));

		// Optimistic: add user message immediately
		const userMessage: IMessage = {
			id: pendingId,
			conversation_id: conversationId,
			role: 'user',
			content: text,
			created_at: new Date().toISOString(),
		};

		messages.value.push(userMessage);
		pendingMessages.set(conversationId, { message: userMessage, storedBefore: shownIds });
		sendStates.value[conversationId] = 'sending';

		// The placeholder goes away from the open messages and from what a reopened conversation shows
		const dropPending = (): void => {
			pendingMessages.delete(conversationId);

			messages.value = messages.value.filter((m) => m.id !== pendingId);
		};

		await nextTick();

		const deadline = startedAt + BUDDY_REPLY_SETTLE_DEADLINE_MS;

		try {
			// Kept until the outcome is known: a send that stops waiting or fails on the network may still be running, and
			// sending the same text again must not run it twice
			const send = await acquireSendKey(conversationId, text);

			// The chat was left before the message was posted: it is not sent, and only an earlier send still needs the key
			if (disposed) {
				if (!send.reused) {
					settleSendKey(send.key);
				}

				return;
			}

			let reply: IMessage | undefined;

			for (;;) {
				const remaining = deadline - Date.now();

				if (remaining <= 0) {
					// The backend may still answer and store both messages. Show what it has stored instead of guessing, and
					// keep sending blocked until that read settles
					pendingMessages.delete(conversationId);

					if (activeConversationId.value === conversationId) {
						await fetchMessagesQuiet(conversationId);
					}

					dropPending();

					// The chat may be left during that read
					if (disposed) {
						return;
					}

					flashMessage.error(t('buddyModule.messages.errors.replyTimedOut'));

					return;
				}

				let result: { data?: { data?: unknown }; error?: unknown; response: Response } | undefined;

				try {
					result = await backend.client.POST(`/${MODULES_PREFIX}/${BUDDY_MODULE_PREFIX}/conversations/{id}/messages`, {
						params: {
							path: { id: conversationId },
						},
						body: { data: { content: text, idempotency_key: send.key } },
						requestTimeoutMs: Math.min(BUDDY_REPLY_REQUEST_TIMEOUT_MS, remaining),
					});
				} catch (err: unknown) {
					if (!isApiRequestTimeout(err)) {
						throw err;
					}
				}

				reply = result?.data?.data as IMessage | undefined;

				const outcome = result ? getSendOutcome(result.response.status, result.error) : 'running';

				if (outcome === 'stored' || outcome === 'failed') {
					settleSendKey(send.key);
				}

				if (disposed) {
					return;
				}

				if (outcome === 'stored' && send.reused && shownIds.has(reply?.id ?? '')) {
					// The earlier send had gone through and its reply was already on screen. Whether the user meant to repeat it
					// is not known, so nothing runs again until the text is sent once more
					dropPending();

					drafts.value[conversationId] ||= text;

					flashMessage.info(t('buddyModule.messages.alreadyAnswered'));

					return;
				}

				if (outcome === 'running') {
					sendStates.value[conversationId] = 'awaiting';

					// The backend still runs this send, or a gateway in between cannot tell. A reply that did not arrive in time
					// has been waited for already: ask for it again at once
					if (result) {
						await wait(Math.min(BUDDY_REPLY_POLL_INTERVAL_MS, Math.max(deadline - Date.now(), 0)));

						if (disposed) {
							return;
						}
					}

					continue;
				}

				if (outcome !== 'stored') {
					// Remove optimistic message on error
					dropPending();

					if (mayHaveRunActions(result?.error)) {
						flashMessage.error(t('buddyModule.messages.errors.actionsMayHaveRun'));
					} else {
						flashMessage.error(
							result?.response.status === 503 ? t('buddyModule.messages.errors.providerUnavailable') : t('buddyModule.messages.errors.sendMessage')
						);
					}

					return;
				}

				break;
			}

			// Re-fetch messages to get the real IDs and assistant response.
			pendingMessages.delete(conversationId);

			if (activeConversationId.value === conversationId) {
				await fetchMessages(conversationId);

				// The messages could not be read: the reply that came with the answer stands in, after the message it answers, so
				// the message does not look lost and is not sent again
				if (messages.value.some((m) => m.id === pendingId)) {
					if (reply) {
						messages.value.push(reply);
					} else {
						dropPending();
					}
				}
			}

			// Update conversation's updated_at locally so the sidebar reflects latest activity
			const conv = conversations.value.find((c) => c.id === conversationId);

			if (conv) {
				conv.updated_at = new Date().toISOString();
				conversations.value.sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
			}
		} catch (err: unknown) {
			// Remove optimistic message on error
			dropPending();

			// The chat is gone: nobody is left to read an error
			if (disposed) {
				return;
			}

			flashMessage.error(getRequestErrorMessage(err, t('buddyModule.messages.errors.sendMessage'), t));
		} finally {
			delete sendStates.value[conversationId];
		}
	};

	// The chat view decides what opens next: the conversation is a route
	const deleteConversation = async (id: string): Promise<boolean> => {
		try {
			const { error: apiError } = await backend.client.DELETE(`/${MODULES_PREFIX}/${BUDDY_MODULE_PREFIX}/conversations/{id}`, {
				params: {
					path: { id },
				},
			});

			if (apiError) {
				flashMessage.error(t('buddyModule.messages.errors.deleteConversation'));

				return false;
			}

			conversations.value = conversations.value.filter((c) => c.id !== id);

			delete drafts.value[id];
			pendingMessages.delete(id);

			forgetConversationSends(id);

			if (activeConversationId.value === id) {
				activeConversationId.value = null;
				messages.value = [];
			}

			return true;
		} catch (err: unknown) {
			flashMessage.error(getRequestErrorMessage(err, t('buddyModule.messages.errors.deleteConversation'), t));
		}

		return false;
	};

	// ============================================
	// TTS / AUDIO PLAYBACK
	// ============================================

	const isTtsConfigured = computed<boolean>(() => {
		if (!ttsProviderStatusesFetched.value) return false;

		return ttsProviderStatuses.value.some((p) => p.selected && p.configured);
	});

	const playingMessageId = ref<string | null>(null);
	const audioLoading = ref<boolean>(false);
	let currentAudio: HTMLAudioElement | null = null;
	let currentBlobUrl: string | null = null;

	let currentAbortController: AbortController | null = null;
	let audioRequestId = 0;

	const stopAudio = (): void => {
		if (currentAudio) {
			currentAudio.onended = null;
			currentAudio.onerror = null;
			currentAudio.pause();
			currentAudio = null;
		}

		if (currentBlobUrl) {
			URL.revokeObjectURL(currentBlobUrl);
			currentBlobUrl = null;
		}

		// A read still on its way would start playing after it was stopped, or in another conversation: it is
		// cancelled, and a later answer to it is ignored
		if (currentAbortController) {
			currentAbortController.abort();
			currentAbortController = null;
		}

		audioRequestId++;

		playingMessageId.value = null;
		audioLoading.value = false;
	};

	// Back on the list (below tablet landscape) no conversation is open
	const closeConversation = (): void => {
		stopAudio();

		activeConversationId.value = null;
		messages.value = [];
		messagesLoadedFor.value = null;
		messagesFailedFor.value = null;
	};

	const playMessageAudio = async (messageId: string): Promise<void> => {
		// Also cancels a read still on its way for another message
		stopAudio();

		const conversationId = activeConversationId.value;

		if (!conversationId) return;

		audioLoading.value = true;
		playingMessageId.value = messageId;

		const requestId = ++audioRequestId;
		const abortController = new AbortController();
		currentAbortController = abortController;

		try {
			const { data: blob, error: apiError } = (await backend.client.GET(
				`/${MODULES_PREFIX}/${BUDDY_MODULE_PREFIX}/conversations/{id}/messages/{messageId}/audio`,
				{
					params: { path: { id: conversationId, messageId } },
					signal: abortController.signal,
					parseAs: 'blob',
					requestTimeoutMs: BUDDY_REPLY_REQUEST_TIMEOUT_MS,
				} as never
			)) as { data?: Blob; error?: unknown };

			// Discard if a newer request has been started
			if (requestId !== audioRequestId) return;

			if (apiError || !blob) {
				throw new Error('Failed to fetch audio');
			}

			currentBlobUrl = URL.createObjectURL(blob);

			currentAudio = new Audio(currentBlobUrl);

			currentAudio.onended = () => stopAudio();
			currentAudio.onerror = () => {
				flashMessage.error(t('buddyModule.messages.errors.audioPlayback'));
				stopAudio();
			};

			audioLoading.value = false;
			currentAbortController = null;

			await currentAudio.play();
		} catch (err) {
			// Swallow abort errors — they're expected when switching tracks
			if (err instanceof DOMException && err.name === 'AbortError') return;

			if (requestId === audioRequestId) {
				flashMessage.error(t('buddyModule.messages.errors.audioPlayback'));
				stopAudio();
			}
		}
	};

	onBeforeUnmount(() => {
		disposed = true;

		for (const entry of waits) {
			clearTimeout(entry.timer);
			entry.done();
		}

		waits.clear();

		stopAudio();
	});

	return {
		conversations,
		activeConversationId,
		messages,
		activeConversation,
		hasActiveConversation,
		isLoadingConversations,
		isLoadingMessages,
		messagesLoadedFor,
		messagesFailedFor,
		conversationsFetchFailed,
		providerFetchFailed,
		drafts,
		isSending,
		isAwaitingReply,
		isProviderNotConfigured,
		providerStatuses,
		selectedProviderStatus,
		isTtsConfigured,
		playingMessageId,
		audioLoading,
		fetchConversations,
		fetchProviderStatuses,
		fetchTtsProviderStatuses,
		createConversation,
		selectConversation,
		closeConversation,
		refreshMessages: fetchMessagesQuiet,
		sendMessage,
		deleteConversation,
		playMessageAudio,
		stopAudio,
	};
};
