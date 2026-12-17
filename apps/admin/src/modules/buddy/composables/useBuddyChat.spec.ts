import { defineComponent } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../common/services/request-timeout';
import {
	BUDDY_REPLY_POLL_INTERVAL_MS,
	BUDDY_REPLY_REQUEST_TIMEOUT_MS,
	BUDDY_REPLY_SETTLE_DEADLINE_MS,
	BUDDY_UNSETTLED_SENDS_STORAGE_KEY,
	BUDDY_UNSETTLED_SEND_REUSE_MS,
} from '../buddy.constants';
import type { IConversation, IMessage } from '../buddy.types';
import { forgetConversationSends } from '../services/unsettled-sends.service';

import { type IUseBuddyChat, useBuddyChat } from './useBuddyChat';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({
	GET: vi.fn(),
	POST: vi.fn(),
	DELETE: vi.fn(),
	flashError: vi.fn(),
	flashInfo: vi.fn(),
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const { isApiRequestTimeout } = await import('../../../common/services/request-timeout');
	const { getRequestErrorMessage } = await import('../../../common/utils/api-error.utils');

	return {
		getRequestErrorMessage,
		isApiRequestTimeout,
		useBackend: () => ({ client: { GET: mocks.GET, POST: mocks.POST, DELETE: mocks.DELETE } }),
		useFlashMessage: () => ({ error: mocks.flashError, success: vi.fn(), info: mocks.flashInfo }),
	};
});

vi.mock('./useBuddyProviders', async () => {
	const { ref } = await import('vue');

	return {
		useBuddyProviders: () => ({
			providerStatuses: ref([]),
			providerStatusesFetched: ref(true),
			providerFetchFailed: ref(false),
			fetchProviderStatuses: vi.fn(),
		}),
	};
});

vi.mock('./useBuddyTtsProviders', async () => {
	const { ref } = await import('vue');

	return {
		useBuddyTtsProviders: () => ({
			ttsProviderStatuses: ref([]),
			ttsProviderStatusesFetched: ref(true),
			fetchTtsProviderStatuses: vi.fn(),
		}),
	};
});

interface IDeferred<T> {
	promise: Promise<T>;
	resolve: (value: T) => void;
}

const deferred = <T>(): IDeferred<T> => {
	let resolve!: (value: T) => void;

	const promise = new Promise<T>((done) => {
		resolve = done;
	});

	return { promise, resolve };
};

const message = (id: string, conversationId: string): IMessage => ({
	id,
	conversation_id: conversationId,
	role: 'assistant',
	content: 'Hello',
	created_at: '2026-11-01T10:00:00.000Z',
});

const conversation = (id: string): IConversation => ({
	id,
	title: id,
	space_id: null,
	created_at: '2026-11-01T10:00:00.000Z',
	updated_at: '2026-11-01T10:00:00.000Z',
});

type GetOptions = { params: { path: { id: string; messageId?: string } }; signal?: AbortSignal };

// The composable registers an unmount hook, so it runs inside a component as it does in the chat view
const setupMounted = (): { chat: IUseBuddyChat; wrapper: ReturnType<typeof mount> } => {
	let chat!: IUseBuddyChat;

	const wrapper = mount(
		defineComponent({
			setup() {
				chat = useBuddyChat();

				return () => null;
			},
		})
	);

	return { chat, wrapper };
};

const setup = (): IUseBuddyChat => setupMounted().chat;

const audio = { play: vi.fn(), pause: vi.fn(), onended: null as unknown, onerror: null as unknown };
const AudioMock = vi.fn(() => audio);

describe('useBuddyChat', () => {
	beforeEach(() => {
		vi.clearAllMocks();

		audio.play.mockResolvedValue(undefined);

		vi.stubGlobal('Audio', AudioMock);
		// Without subtle the text is hashed synchronously, so the fake timers alone decide when a post is sent
		vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
		URL.createObjectURL = vi.fn(() => 'blob:audio');
		URL.revokeObjectURL = vi.fn();
	});

	afterEach(() => {
		vi.unstubAllGlobals();

		// The unsettled sends outlive the chat
		forgetConversationSends('c-1');
		forgetConversationSends('c-2');
	});

	describe('message reads', () => {
		it('marks the open conversation as failed when its messages cannot be read, and clears it on a successful retry', async () => {
			mocks.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'boom' }, response: { status: 500 } });

			const chat = setup();

			await chat.selectConversation('c-1');

			expect(chat.messagesFailedFor.value).toBe('c-1');
			expect(chat.messagesLoadedFor.value).toBeNull();

			mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-1', 'c-1')] }, error: undefined, response: { status: 200 } });

			await chat.selectConversation('c-1');

			expect(chat.messagesFailedFor.value).toBeNull();
			expect(chat.messagesLoadedFor.value).toBe('c-1');
		});

		it('does not mark a conversation that is no longer open when its read fails late', async () => {
			const late = deferred<unknown>();

			mocks.GET.mockReturnValueOnce(late.promise);
			mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-2', 'c-2')] }, error: undefined, response: { status: 200 } });

			const chat = setup();

			const first = chat.selectConversation('c-1');

			await chat.selectConversation('c-2');

			late.resolve({ data: undefined, error: { message: 'boom' }, response: { status: 500 } });
			await first;

			expect(chat.messagesFailedFor.value).toBeNull();
			expect(chat.messagesLoadedFor.value).toBe('c-2');
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-2']);
		});
	});

	describe('audio', () => {
		const startPendingAudio = async (chat: IUseBuddyChat): Promise<{ answer: IDeferred<unknown>; signal: () => AbortSignal }> => {
			mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-1', 'c-1')] }, error: undefined, response: { status: 200 } });

			await chat.selectConversation('c-1');

			const answer = deferred<unknown>();

			mocks.GET.mockReturnValueOnce(answer.promise);

			void chat.playMessageAudio('m-1');

			expect(chat.playingMessageId.value).toBe('m-1');

			const options = mocks.GET.mock.calls.at(-1)?.[1] as GetOptions;

			return { answer, signal: () => options.signal as AbortSignal };
		};

		it('cancels an audio read on its way when stopped, and ignores its late answer', async () => {
			const chat = setup();
			const { answer, signal } = await startPendingAudio(chat);

			chat.stopAudio();

			expect(signal().aborted).toBe(true);

			answer.resolve({ data: new Blob(['audio']), error: undefined });
			await flushPromises();

			expect(AudioMock).not.toHaveBeenCalled();
			expect(chat.playingMessageId.value).toBeNull();
		});

		it('stops the audio of the conversation before when a new one is started', async () => {
			mocks.POST.mockResolvedValueOnce({ data: { data: conversation('c-new') }, error: undefined, response: { status: 201 } });

			const chat = setup();
			const { answer, signal } = await startPendingAudio(chat);

			await chat.createConversation();

			expect(signal().aborted).toBe(true);
			expect(chat.activeConversationId.value).toBe('c-new');

			answer.resolve({ data: new Blob(['audio']), error: undefined });
			await flushPromises();

			expect(AudioMock).not.toHaveBeenCalled();
			expect(chat.playingMessageId.value).toBeNull();
		});
	});

	it('gives a message reply and its audio up to BUDDY_REPLY_REQUEST_TIMEOUT_MS', async () => {
		mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-1', 'c-1')] }, error: undefined, response: { status: 200 } });

		const chat = setup();

		await chat.selectConversation('c-1');

		mocks.POST.mockResolvedValueOnce({ data: undefined, error: undefined, response: { status: 201 } });
		mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-1', 'c-1')] }, error: undefined, response: { status: 200 } });

		await chat.sendMessage('Hello');

		expect(mocks.POST).toHaveBeenCalledWith(
			expect.stringContaining('/conversations/{id}/messages'),
			expect.objectContaining({ requestTimeoutMs: BUDDY_REPLY_REQUEST_TIMEOUT_MS })
		);

		mocks.GET.mockResolvedValueOnce({ data: new Blob(['audio']), error: undefined });

		await chat.playMessageAudio('m-1');

		expect(mocks.GET).toHaveBeenLastCalledWith(
			expect.stringContaining('/audio'),
			expect.objectContaining({ requestTimeoutMs: BUDDY_REPLY_REQUEST_TIMEOUT_MS })
		);
	});

	describe('idempotent sends', () => {
		const POST_URL = expect.stringContaining('/conversations/{id}/messages');
		const ok = { data: undefined, error: undefined, response: { status: 201 } };
		const busy = { data: undefined, error: {}, response: { status: 409 } };
		const gateway = (status: number): unknown => ({ data: undefined, error: '<html>Bad Gateway</html>', response: { status } });
		const jsonGateway = (status: number): unknown => ({ data: undefined, error: { statusCode: status, message: 'x' }, response: { status } });
		const backendError = (status: number): unknown => ({
			data: undefined,
			error: { statusCode: status, code: 'message-request-failed', message: 'x' },
			response: { status },
		});
		const list = (...ids: string[]): unknown => ({
			data: { data: ids.map((id) => message(id, 'c-1')) },
			error: undefined,
			response: { status: 200 },
		});

		const keyOf = (n: number): string => (mocks.POST.mock.calls[n][1] as { body: { data: { idempotency_key: string } } }).body.data.idempotency_key;
		const optionsOf = (n: number): { requestTimeoutMs: number } => mocks.POST.mock.calls[n][1] as { requestTimeoutMs: number };

		const open = async (): Promise<IUseBuddyChat> => {
			mocks.GET.mockResolvedValueOnce(list('m-1'));

			const chat = setup();

			await chat.selectConversation('c-1');

			return chat;
		};

		// Every post answers after this long, as a request that runs into its limit does
		const postsTakeUntilTimeout = (): void => {
			mocks.POST.mockImplementation(() => {
				vi.setSystemTime(Date.now() + BUDDY_REPLY_REQUEST_TIMEOUT_MS);

				return Promise.reject(new ApiRequestTimeoutError(BUDDY_REPLY_REQUEST_TIMEOUT_MS));
			});
		};

		// Gives up on a send that never settles and resolves once the chat is free again
		const giveUp = async (chat: IUseBuddyChat, text: string): Promise<string> => {
			mocks.POST.mockResolvedValue(busy);
			mocks.GET.mockResolvedValue(list('m-1'));

			const sending = chat.sendMessage(text);

			await vi.advanceTimersByTimeAsync(BUDDY_REPLY_SETTLE_DEADLINE_MS + BUDDY_REPLY_POLL_INTERVAL_MS);
			await sending;

			const key = keyOf(0);

			mocks.POST.mockReset();

			return key;
		};

		beforeEach(() => {
			vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('sends a new UUID v4 idempotency key with each new message', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValue(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('One');
			await chat.sendMessage('Two');

			expect(keyOf(0)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
			expect(keyOf(1)).not.toBe(keyOf(0));
		});

		it('uses a new key for the same text after the first send settled', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValue(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Same');
			await chat.sendMessage('Same');

			expect(keyOf(1)).not.toBe(keyOf(0));
		});

		it('posts the same key again every BUDDY_REPLY_POLL_INTERVAL_MS while the backend answers 409, and shows it is still working', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce(busy).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1', 'm-2', 'm-3'));

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			expect(chat.isAwaitingReply.value).toBe(true);
			expect(chat.isSending.value).toBe(true);
			expect(mocks.flashError).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(BUDDY_REPLY_POLL_INTERVAL_MS - 1);

			expect(mocks.POST).toHaveBeenCalledTimes(1);

			await vi.advanceTimersByTimeAsync(1);
			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(keyOf(1)).toBe(keyOf(0));
			expect(chat.isAwaitingReply.value).toBe(false);
			expect(chat.isSending.value).toBe(false);
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);
			expect(mocks.POST).toHaveBeenCalledWith(POST_URL, expect.anything());
		});

		it('posts the same key again right after a reply timeout', async () => {
			const chat = await open();

			mocks.POST.mockRejectedValueOnce(new ApiRequestTimeoutError(BUDDY_REPLY_REQUEST_TIMEOUT_MS)).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Hello');

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(keyOf(1)).toBe(keyOf(0));
			expect(mocks.flashError).not.toHaveBeenCalled();
		});

		it('bounds each post by the time left before BUDDY_REPLY_SETTLE_DEADLINE_MS', async () => {
			const chat = await open();

			mocks.GET.mockResolvedValue(list('m-1'));
			mocks.POST.mockImplementationOnce(() => {
				vi.setSystemTime(Date.now() + BUDDY_REPLY_SETTLE_DEADLINE_MS - 1_000);

				return Promise.reject(new ApiRequestTimeoutError(BUDDY_REPLY_REQUEST_TIMEOUT_MS));
			}).mockResolvedValue(ok);

			await chat.sendMessage('Hello');

			expect(optionsOf(0).requestTimeoutMs).toBe(BUDDY_REPLY_REQUEST_TIMEOUT_MS);
			expect(optionsOf(1).requestTimeoutMs).toBeLessThanOrEqual(1_000);
		});

		it('gives up at BUDDY_REPLY_SETTLE_DEADLINE_MS, reloads the conversation and flashes replyTimedOut once', async () => {
			const chat = await open();

			postsTakeUntilTimeout();

			const reload = deferred<unknown>();

			mocks.GET.mockReturnValueOnce(reload.promise);

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			// The reload shows what the backend stored; nothing can be sent until it settles
			expect(chat.isSending.value).toBe(true);
			expect(mocks.GET).toHaveBeenLastCalledWith(expect.stringContaining('/conversations/{id}/messages'), expect.anything());

			reload.resolve(list('m-1', 'm-2', 'm-3'));

			await sending;

			expect(chat.isSending.value).toBe(false);
			expect(chat.isAwaitingReply.value).toBe(false);
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);
			expect(mocks.flashError).toHaveBeenCalledTimes(1);
			expect(mocks.flashError).toHaveBeenCalledWith('buddyModule.messages.errors.replyTimedOut');
		});

		it('drops the optimistic message when the reload after giving up fails', async () => {
			const chat = await open();

			postsTakeUntilTimeout();
			mocks.GET.mockRejectedValueOnce(new TypeError('network down'));

			await chat.sendMessage('Hello');

			expect(chat.isSending.value).toBe(false);
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1']);
			expect(mocks.flashError).toHaveBeenCalledTimes(1);
			expect(mocks.flashError).toHaveBeenCalledWith('buddyModule.messages.errors.replyTimedOut');
		});

		it('reuses the key when the same text is sent again after giving up', async () => {
			const chat = await open();

			const firstKey = await giveUp(chat, 'Hello');

			mocks.POST.mockResolvedValue(ok);

			await chat.sendMessage('Hello');

			expect(keyOf(0)).toBe(firstKey);
		});

		it('reuses the key after a network error', async () => {
			const chat = await open();

			mocks.POST.mockRejectedValueOnce(new TypeError('network down')).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Hello');
			await chat.sendMessage('Hello');

			expect(keyOf(1)).toBe(keyOf(0));
		});

		it('uses a new key for the same text after BUDDY_UNSETTLED_SEND_REUSE_MS', async () => {
			const chat = await open();

			mocks.POST.mockRejectedValueOnce(new TypeError('network down')).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(BUDDY_UNSETTLED_SEND_REUSE_MS);

			await chat.sendMessage('Hello');

			expect(keyOf(1)).not.toBe(keyOf(0));
		});

		it('uses a new key for different text after a send that did not settle', async () => {
			const chat = await open();

			mocks.POST.mockRejectedValueOnce(new TypeError('network down')).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Hello');
			await chat.sendMessage('Hello there');

			expect(keyOf(1)).not.toBe(keyOf(0));
		});

		it('drops the remembered key after an API error answer and flashes sendMessage', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce(backendError(500)).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Hello');

			expect(mocks.flashError).toHaveBeenCalledWith('buddyModule.messages.errors.sendMessage');
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1']);

			await chat.sendMessage('Hello');

			expect(keyOf(1)).not.toBe(keyOf(0));
		});

		it('keeps the key after a backend error that does not end the send, and stops asking', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce({
				data: undefined,
				error: { status: 'error', error: { code: 'InternalServerError', message: 'x' } },
				response: { status: 500 },
			}).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Hello');

			expect(mocks.POST).toHaveBeenCalledTimes(1);
			expect(mocks.flashError).toHaveBeenCalledWith('buddyModule.messages.errors.sendMessage');

			await chat.sendMessage('Hello');

			expect(keyOf(1)).toBe(keyOf(0));
		});

		it.each([500, 503])('says that actions may have run when the send that failed with %i says so', async (status) => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce({
				data: undefined,
				error: { statusCode: status, code: 'message-request-failed', message: 'x', actions_may_have_run: true },
				response: { status },
			});

			await chat.sendMessage('Hello');

			expect(mocks.flashError).toHaveBeenCalledTimes(1);
			expect(mocks.flashError).toHaveBeenCalledWith('buddyModule.messages.errors.actionsMayHaveRun');
		});

		it('keeps the providerUnavailable message for a 503', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce(backendError(503));

			await chat.sendMessage('Hello');

			expect(mocks.flashError).toHaveBeenCalledWith('buddyModule.messages.errors.providerUnavailable');
		});

		it.each([502, 503, 504])('keeps asking with the same key after a gateway answers %i, as the backend may still run the send', async (status) => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce(gateway(status)).mockResolvedValueOnce(busy).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1', 'm-2', 'm-3'));

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			expect(chat.isAwaitingReply.value).toBe(true);

			await vi.advanceTimersByTimeAsync(2 * BUDDY_REPLY_POLL_INTERVAL_MS);
			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(3);
			expect(new Set([keyOf(0), keyOf(1), keyOf(2)]).size).toBe(1);
			expect(mocks.flashError).not.toHaveBeenCalled();
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);
		});

		it('treats a gateway error without a body as unsettled too', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce({ data: undefined, error: undefined, response: { status: 504 } }).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(BUDDY_REPLY_POLL_INTERVAL_MS);
			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(keyOf(1)).toBe(keyOf(0));
		});

		it('treats a JSON error of a gateway as unsettled too', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce(jsonGateway(504)).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(BUDDY_REPLY_POLL_INTERVAL_MS);
			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(keyOf(1)).toBe(keyOf(0));
		});

		it.each([
			['answers with an error', () => mocks.GET.mockResolvedValueOnce({ data: undefined, error: {}, response: { status: 500 } })],
			['fails on the network', () => mocks.GET.mockRejectedValueOnce(new TypeError('network down'))],
		])('shows the message and its reply when the reload after the answer %s', async (_name, failReload) => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce({ ...ok, data: { data: { ...message('m-3', 'c-1'), role: 'assistant' } } });
			failReload();

			await chat.sendMessage('Hello');

			expect(chat.messages.value).toHaveLength(3);
			expect(chat.messages.value[1]).toMatchObject({ role: 'user', content: 'Hello' });
			expect(chat.messages.value[2]).toMatchObject({ id: 'm-3', role: 'assistant' });
			expect(chat.isSending.value).toBe(false);

			// The next read replaces both with what is stored
			mocks.GET.mockResolvedValueOnce(list('m-1', 'm-2', 'm-3'));
			await chat.refreshMessages('c-1');

			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);
		});

		it('keeps the key when an answer does not come from the send, such as 401', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce(jsonGateway(401)).mockResolvedValueOnce(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('Hello');

			expect(mocks.flashError).toHaveBeenCalledWith('buddyModule.messages.errors.sendMessage');

			await chat.sendMessage('Hello');

			expect(keyOf(1)).toBe(keyOf(0));
		});

		it('keeps the key of every unsettled text of a conversation', async () => {
			const chat = await open();

			mocks.POST.mockRejectedValueOnce(new TypeError('network down')).mockRejectedValueOnce(new TypeError('network down')).mockResolvedValue(ok);
			mocks.GET.mockResolvedValue(list('m-1'));

			await chat.sendMessage('First');
			await chat.sendMessage('Second');
			await chat.sendMessage('First');
			await chat.sendMessage('Second');

			expect(keyOf(2)).toBe(keyOf(0));
			expect(keyOf(3)).toBe(keyOf(1));
		});

		it('reuses the key in a chat opened again after the first one was left', async () => {
			mocks.GET.mockResolvedValue(list('m-1'));
			mocks.POST.mockResolvedValue(busy);

			const { chat: left, wrapper } = setupMounted();

			await left.selectConversation('c-1');

			const sending = left.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			wrapper.unmount();

			await sending;

			mocks.POST.mockResolvedValue(ok);

			const chat = await open();

			await chat.sendMessage('Hello');

			expect(keyOf(1)).toBe(keyOf(0));
		});

		it('settles the key when the answer arrives after the chat was left', async () => {
			mocks.GET.mockResolvedValue(list('m-1'));

			const { chat: left, wrapper } = setupMounted();

			await left.selectConversation('c-1');

			const post = deferred<unknown>();

			mocks.POST.mockReturnValueOnce(post.promise);

			const sending = left.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			wrapper.unmount();
			post.resolve(ok);

			await sending;

			mocks.POST.mockResolvedValue(ok);

			const chat = await open();

			await chat.sendMessage('Hello');

			expect(keyOf(1)).not.toBe(keyOf(0));
		});

		it('does not post again when the reused key answers with a reply that was already shown', async () => {
			const chat = await open();

			mocks.POST.mockRejectedValueOnce(new TypeError('network down'));

			await chat.sendMessage('Turn on the lights');

			// The first send went through after all and its reply is on screen
			mocks.GET.mockResolvedValue(list('m-1', 'm-2', 'm-3'));

			await chat.refreshMessages('c-1');

			mocks.flashError.mockClear();
			mocks.POST.mockResolvedValue({ ...ok, data: { data: message('m-3', 'c-1') } });

			await chat.sendMessage('Turn on the lights');

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(keyOf(1)).toBe(keyOf(0));
			expect(chat.isSending.value).toBe(false);
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);
			expect(chat.drafts.value).toEqual({ 'c-1': 'Turn on the lights' });
			expect(mocks.flashInfo).toHaveBeenCalledTimes(1);
			expect(mocks.flashInfo).toHaveBeenCalledWith('buddyModule.messages.alreadyAnswered');
			expect(mocks.flashError).not.toHaveBeenCalled();

			// Sending it once more is an explicit new send
			await chat.sendMessage('Turn on the lights');

			expect(mocks.POST).toHaveBeenCalledTimes(3);
			expect(keyOf(2)).not.toBe(keyOf(0));
		});

		it('keeps what was typed in the meantime when the message was already answered', async () => {
			const chat = await open();

			mocks.POST.mockRejectedValueOnce(new TypeError('network down'));

			await chat.sendMessage('Hello');

			mocks.POST.mockResolvedValueOnce({ ...ok, data: { data: message('m-1', 'c-1') } });

			const sending = chat.sendMessage('Hello');

			chat.drafts.value['c-1'] = 'Something else';

			await sending;

			expect(chat.drafts.value).toEqual({ 'c-1': 'Something else' });
		});

		it('neither posts nor tells anything when an already shown reply arrives after the chat was left', async () => {
			mocks.GET.mockResolvedValue(list('m-1'));

			const { chat, wrapper } = setupMounted();

			await chat.selectConversation('c-1');

			mocks.POST.mockRejectedValueOnce(new TypeError('network down'));

			await chat.sendMessage('Hello');

			const post = deferred<unknown>();

			mocks.POST.mockReturnValueOnce(post.promise);

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			wrapper.unmount();
			post.resolve({ ...ok, data: { data: message('m-1', 'c-1') } });

			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(mocks.flashInfo).not.toHaveBeenCalled();
		});

		it('posts nothing when the chat is left before the message is posted, and forgets the key', async () => {
			mocks.GET.mockResolvedValue(list('m-1'));

			const { chat, wrapper } = setupMounted();

			await chat.selectConversation('c-1');

			const sending = chat.sendMessage('Hello');

			wrapper.unmount();

			await sending;

			expect(mocks.POST).not.toHaveBeenCalled();
			expect(sessionStorage.getItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY)).toBeNull();
		});

		it('keeps the key of an earlier send when the chat is left before its message is posted again', async () => {
			mocks.GET.mockResolvedValue(list('m-1'));

			const { chat: left, wrapper } = setupMounted();

			await left.selectConversation('c-1');

			mocks.POST.mockRejectedValueOnce(new TypeError('network down'));

			await left.sendMessage('Hello');

			const sending = left.sendMessage('Hello');

			wrapper.unmount();

			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(1);

			mocks.POST.mockResolvedValue(ok);

			const chat = await open();

			await chat.sendMessage('Hello');

			expect(keyOf(1)).toBe(keyOf(0));
		});

		describe('a message stored before its reply arrives', () => {
			const userMessage = (id: string, content: string): IMessage => ({ ...message(id, 'c-1'), role: 'user', content });
			const stored = (...items: IMessage[]): unknown => ({ data: { data: items }, error: undefined, response: { status: 200 } });

			it('is shown once when the conversation is refreshed or opened again', async () => {
				const chat = await open();

				const post = deferred<unknown>();

				mocks.POST.mockReturnValueOnce(post.promise);

				const sending = chat.sendMessage('Hello');

				await vi.advanceTimersByTimeAsync(0);

				mocks.GET.mockResolvedValue(stored(message('m-1', 'c-1'), userMessage('m-2', 'Hello'), message('m-3', 'c-1')));

				await chat.refreshMessages('c-1');

				expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);

				const reopening = chat.selectConversation('c-1');

				expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);

				await reopening;

				expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);

				post.resolve(ok);

				await sending;

				expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);
			});

			it('is not confused with an earlier message of the same text', async () => {
				mocks.GET.mockResolvedValue(stored(userMessage('m-1', 'Hello'), message('m-2', 'c-1')));

				const chat = setup();

				await chat.selectConversation('c-1');

				const post = deferred<unknown>();

				mocks.POST.mockReturnValueOnce(post.promise);

				const sending = chat.sendMessage('Hello');

				await vi.advanceTimersByTimeAsync(0);
				await chat.refreshMessages('c-1');

				expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', expect.stringMatching(/^pending_/)]);

				post.resolve(ok);

				await sending;
			});
		});

		it('stops posting when the chat is unmounted while it waits', async () => {
			mocks.GET.mockResolvedValueOnce(list('m-1'));

			const { chat, wrapper } = setupMounted();

			await chat.selectConversation('c-1');

			mocks.POST.mockResolvedValue(busy);

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			expect(mocks.POST).toHaveBeenCalledTimes(1);

			wrapper.unmount();

			await vi.advanceTimersByTimeAsync(60_000);
			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(1);
		});

		it('keeps the sending state to the conversation that sends, so another conversation can send on its own', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValue(busy);

			const sendingA = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			expect(chat.isSending.value).toBe(true);
			expect(chat.isAwaitingReply.value).toBe(true);

			mocks.GET.mockResolvedValueOnce({ data: { data: [] }, error: undefined, response: { status: 200 } });

			await chat.selectConversation('c-2');

			expect(chat.isSending.value).toBe(false);
			expect(chat.isAwaitingReply.value).toBe(false);

			mocks.POST.mockResolvedValue(ok);
			mocks.GET.mockResolvedValue({ data: { data: [message('m-5', 'c-2')] }, error: undefined, response: { status: 200 } });

			await chat.sendMessage('Hi there');

			const keyB = (mocks.POST.mock.calls.at(-1)![1] as { body: { data: { idempotency_key: string } } }).body.data.idempotency_key;

			expect(keyB).not.toBe(keyOf(0));
			expect(chat.isSending.value).toBe(false);

			// Back in the first conversation its send is still running, with its own message shown
			mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-1', 'c-1')] }, error: undefined, response: { status: 200 } });

			await chat.selectConversation('c-1');

			expect(chat.isSending.value).toBe(true);
			expect(chat.isAwaitingReply.value).toBe(true);
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', expect.stringMatching(/^pending_/)]);

			// A second send in the same conversation is refused
			const postsBefore = mocks.POST.mock.calls.length;

			await chat.sendMessage('Again');

			expect(mocks.POST).toHaveBeenCalledTimes(postsBefore);

			mocks.POST.mockResolvedValue(ok);
			mocks.GET.mockResolvedValue(list('m-1', 'm-2', 'm-3'));

			await vi.advanceTimersByTimeAsync(BUDDY_REPLY_POLL_INTERVAL_MS);
			await sendingA;

			expect(chat.isSending.value).toBe(false);
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-1', 'm-2', 'm-3']);
		});

		it('stops every loop and clears every timer when unmounted with two sends in flight', async () => {
			mocks.GET.mockResolvedValue({ data: { data: [] }, error: undefined, response: { status: 200 } });

			const { chat, wrapper } = setupMounted();

			mocks.POST.mockResolvedValue(busy);

			await chat.selectConversation('c-1');

			const first = chat.sendMessage('One');

			await vi.advanceTimersByTimeAsync(0);
			await chat.selectConversation('c-2');

			const second = chat.sendMessage('Two');

			await vi.advanceTimersByTimeAsync(0);

			expect(mocks.POST).toHaveBeenCalledTimes(2);

			wrapper.unmount();

			await vi.advanceTimersByTimeAsync(60_000);
			await Promise.all([first, second]);

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(vi.getTimerCount()).toBe(0);
		});

		it('does not flash an error for a send that fails after the chat is unmounted', async () => {
			mocks.GET.mockResolvedValueOnce(list('m-1'));

			const { chat, wrapper } = setupMounted();

			await chat.selectConversation('c-1');

			const post = deferred<unknown>();

			mocks.POST.mockReturnValueOnce(post.promise);

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			wrapper.unmount();

			post.resolve(Promise.reject(new TypeError('network down')));

			await sending;

			expect(mocks.flashError).not.toHaveBeenCalled();
		});

		it('does not flash replyTimedOut when the chat is unmounted during the reload after giving up', async () => {
			mocks.GET.mockResolvedValueOnce(list('m-1'));

			const { chat, wrapper } = setupMounted();

			await chat.selectConversation('c-1');

			postsTakeUntilTimeout();

			const reload = deferred<unknown>();

			mocks.GET.mockReturnValueOnce(reload.promise);

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			wrapper.unmount();

			reload.resolve(list('m-1'));

			await sending;

			expect(mocks.flashError).not.toHaveBeenCalled();
			expect(chat.isSending.value).toBe(false);
		});

		it('does not write the messages of a conversation that is no longer open when its send settles', async () => {
			const chat = await open();

			mocks.POST.mockResolvedValueOnce(busy).mockResolvedValueOnce(ok);

			const sending = chat.sendMessage('Hello');

			await vi.advanceTimersByTimeAsync(0);

			mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-9', 'c-2')] }, error: undefined, response: { status: 200 } });

			await chat.selectConversation('c-2');

			await vi.advanceTimersByTimeAsync(BUDDY_REPLY_POLL_INTERVAL_MS);
			await sending;

			expect(mocks.POST).toHaveBeenCalledTimes(2);
			expect(chat.messages.value.map((item) => item.id)).toEqual(['m-9']);
			expect(mocks.GET).toHaveBeenCalledTimes(2);
		});
	});

	describe('timeouts', () => {
		it.each([
			['fetchConversations', (chat: IUseBuddyChat) => chat.fetchConversations(), 'GET'],
			['createConversation', (chat: IUseBuddyChat) => chat.createConversation(), 'POST'],
			['fetchMessages', (chat: IUseBuddyChat) => chat.selectConversation('c-1'), 'GET'],
			['deleteConversation', (chat: IUseBuddyChat) => chat.deleteConversation('c-1'), 'DELETE'],
		] as const)('shows the translated timeout message when %s times out', async (_name, run, method) => {
			mocks[method].mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

			const chat = setup();

			chat.conversations.value = [conversation('c-1')];

			await run(chat);

			expect(mocks.flashError).toHaveBeenCalledWith('application.messages.requestTimedOut');
		});
	});

	it('removes a deleted conversation with its draft, and closes it when it was open', async () => {
		mocks.GET.mockResolvedValueOnce({ data: { data: [message('m-1', 'c-1')] }, error: undefined, response: { status: 200 } });
		mocks.DELETE.mockResolvedValueOnce({ error: undefined });

		const chat = setup();

		chat.conversations.value = [conversation('c-1'), conversation('c-2')];

		await chat.selectConversation('c-1');

		chat.drafts.value['c-1'] = 'Half-written';
		chat.drafts.value['c-2'] = 'Another';

		await expect(chat.deleteConversation('c-1')).resolves.toBe(true);

		expect(chat.conversations.value.map((item) => item.id)).toEqual(['c-2']);
		expect(chat.activeConversationId.value).toBeNull();
		expect(chat.messages.value).toEqual([]);
		expect(chat.drafts.value).toEqual({ 'c-2': 'Another' });
	});

	it('keeps a conversation the backend did not delete', async () => {
		mocks.DELETE.mockResolvedValueOnce({ error: { message: 'boom' } });

		const chat = setup();

		chat.conversations.value = [conversation('c-1')];
		chat.drafts.value['c-1'] = 'Half-written';

		await expect(chat.deleteConversation('c-1')).resolves.toBe(false);

		expect(chat.conversations.value).toHaveLength(1);
		expect(chat.drafts.value).toEqual({ 'c-1': 'Half-written' });
		expect(mocks.flashError).toHaveBeenCalled();
	});
});
