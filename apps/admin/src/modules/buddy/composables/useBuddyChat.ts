import { type ComputedRef, type Ref, computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { v4 as uuid } from 'uuid';

import { MODULES_PREFIX } from '../../../app.constants';
import { isApiRequestTimeout, useBackend, useFlashMessage } from '../../../common';
import {
	BUDDY_MODULE_PREFIX,
	BUDDY_REPLY_POLL_INTERVAL_MS,
	BUDDY_REPLY_REQUEST_TIMEOUT_MS,
	BUDDY_REPLY_SETTLE_DEADLINE_MS,
	BUDDY_UNSETTLED_SEND_REUSE_MS,
} from '../buddy.constants';
import type { IConversation, IMessage } from '../buddy.types';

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
	// The optimistic user message of each send in flight, shown again when its conversation is reopened
	const pendingMessages = ref<Record<string, IMessage>>({});

	const isSending = computed<boolean>(() => activeConversationId.value !== null && sendStates.value[activeConversationId.value] !== undefined);
	const isAwaitingReply = computed<boolean>(() => activeConversationId.value !== null && sendStates.value[activeConversationId.value] === 'awaiting');

	// A send that did not settle keeps its key, so sending the same text again asks for the same reply
	const unsettledSends = new Map<string, { content: string; key: string; at: number }>();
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
			flashMessage.error(err instanceof Error ? err.message : t('buddyModule.messages.errors.loadConversations'));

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
			flashMessage.error(err instanceof Error ? err.message : t('buddyModule.messages.errors.createConversation'));
		}

		return undefined;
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

				// A send still in flight shows its message until the stored ones include it
				const pending = pendingMessages.value[conversationId];

				if (pending) {
					messages.value.push(pending);
				}
			}
		} catch (err: unknown) {
			if (!quiet) {
				flashMessage.error(err instanceof Error ? err.message : t('buddyModule.messages.errors.loadMessages'));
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

		const pending = pendingMessages.value[id];

		if (pending && !messages.value.some((m) => m.id === pending.id)) {
			messages.value.push(pending);
		}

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

		const remembered = unsettledSends.get(conversationId);
		const reuse = remembered !== undefined && remembered.content === text && startedAt - remembered.at < BUDDY_UNSETTLED_SEND_REUSE_MS;
		const key = reuse ? remembered.key : uuid();

		// Kept until the send settles or the backend answers with an error: a send that stops waiting or fails on the
		// network may still be running, and sending the same text again must not run it twice
		unsettledSends.set(conversationId, { content: text, key, at: reuse ? remembered.at : startedAt });

		// Optimistic: add user message immediately
		const userMessage: IMessage = {
			id: pendingId,
			conversation_id: conversationId,
			role: 'user',
			content: text,
			created_at: new Date().toISOString(),
		};

		messages.value.push(userMessage);
		pendingMessages.value[conversationId] = userMessage;
		sendStates.value[conversationId] = 'sending';

		// The placeholder goes away from the open messages and from what a reopened conversation shows
		const dropPending = (): void => {
			delete pendingMessages.value[conversationId];

			messages.value = messages.value.filter((m) => m.id !== pendingId);
		};

		await nextTick();

		const deadline = startedAt + BUDDY_REPLY_SETTLE_DEADLINE_MS;

		try {
			for (;;) {
				const remaining = deadline - Date.now();

				if (remaining <= 0) {
					// The backend may still answer and store both messages. Show what it has stored instead of guessing, and
					// keep sending blocked until that read settles
					delete pendingMessages.value[conversationId];

					if (activeConversationId.value === conversationId) {
						await fetchMessagesQuiet(conversationId);
					}

					dropPending();

					flashMessage.error(t('buddyModule.messages.errors.replyTimedOut'));

					return;
				}

				let result: { error?: unknown; response?: Response } | undefined;

				try {
					result = await backend.client.POST(`/${MODULES_PREFIX}/${BUDDY_MODULE_PREFIX}/conversations/{id}/messages`, {
						params: {
							path: { id: conversationId },
						},
						body: { data: { content: text, idempotency_key: key } },
						requestTimeoutMs: Math.min(BUDDY_REPLY_REQUEST_TIMEOUT_MS, remaining),
					});
				} catch (err: unknown) {
					if (!isApiRequestTimeout(err)) {
						throw err;
					}
				}

				if (disposed) {
					return;
				}

				if (result === undefined) {
					// The reply did not arrive in time: ask for it again with the same key
					sendStates.value[conversationId] = 'awaiting';

					continue;
				}

				if (result.error) {
					if (result.response?.status === 409) {
						// The backend still runs this send
						sendStates.value[conversationId] = 'awaiting';

						await wait(Math.min(BUDDY_REPLY_POLL_INTERVAL_MS, Math.max(deadline - Date.now(), 0)));

						if (disposed) {
							return;
						}

						continue;
					}

					unsettledSends.delete(conversationId);

					// Remove optimistic message on error
					dropPending();

					flashMessage.error(
						result.response?.status === 503 ? t('buddyModule.messages.errors.providerUnavailable') : t('buddyModule.messages.errors.sendMessage')
					);

					return;
				}

				unsettledSends.delete(conversationId);

				break;
			}

			// Re-fetch messages to get the real IDs and assistant response.
			// If fetchMessages fails silently, clean up the pending placeholder.
			delete pendingMessages.value[conversationId];

			if (activeConversationId.value === conversationId) {
				await fetchMessages(conversationId);
				messages.value = messages.value.filter((m) => m.id !== pendingId);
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

			flashMessage.error(err instanceof Error ? err.message : t('buddyModule.messages.errors.sendMessage'));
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
			delete pendingMessages.value[id];

			if (activeConversationId.value === id) {
				activeConversationId.value = null;
				messages.value = [];
			}

			return true;
		} catch (err: unknown) {
			flashMessage.error(err instanceof Error ? err.message : t('buddyModule.messages.errors.deleteConversation'));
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
