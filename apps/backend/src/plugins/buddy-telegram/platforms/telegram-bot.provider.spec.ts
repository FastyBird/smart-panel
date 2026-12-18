import { Telegram, TelegramError } from 'telegraf';

import { SuggestionType } from '../../../modules/buddy/buddy.constants';
import { BuddySuggestionNotFoundException } from '../../../modules/buddy/buddy.exceptions';
import { getBuddyPlatformMessageKey } from '../../../modules/buddy/buddy.utils';
import { BuddyConversationService } from '../../../modules/buddy/services/buddy-conversation.service';
import { BuddySuggestion, SuggestionEngineService } from '../../../modules/buddy/services/suggestion-engine.service';
import { FakeIdempotentConversationService } from '../../../modules/buddy/testing/fake-idempotent-conversation.helper';
import { ConfigService } from '../../../modules/config/services/config.service';
import { ManagedServiceManagerService } from '../../../modules/extensions/services/managed-service-manager.service';
import { BUDDY_TELEGRAM_PLUGIN_NAME } from '../buddy-telegram.constants';
import { BuddyTelegramConfigModel } from '../models/config.model';

import { TelegramBotProvider } from './telegram-bot.provider';

function makeConfig(overrides: Partial<BuddyTelegramConfigModel> = {}): BuddyTelegramConfigModel {
	return Object.assign(new BuddyTelegramConfigModel(), {
		type: BUDDY_TELEGRAM_PLUGIN_NAME,
		enabled: false,
		botToken: null,
		allowedUserIds: null,
		...overrides,
	});
}

function makeSuggestion(overrides: Partial<BuddySuggestion> = {}): BuddySuggestion {
	return {
		id: 'sug-1',
		type: SuggestionType.CONFLICT_HEATING_WINDOW,
		title: 'Heating conflict',
		reason: 'Living room window is open but heating is active.',
		spaceId: 'space-1',
		metadata: {},
		createdAt: new Date(),
		expiresAt: new Date(Date.now() + 86_400_000),
		...overrides,
	};
}

describe('TelegramBotProvider', () => {
	let provider: TelegramBotProvider;
	let configService: { getPluginConfig: jest.Mock };
	let conversationService: {
		findOne: jest.Mock;
		create: jest.Mock;
		sendMessage: jest.Mock;
	};
	let suggestionEngine: { recordFeedback: jest.Mock };
	let managedServiceManager: { reportServiceFailure: jest.Mock };

	beforeEach(() => {
		configService = {
			getPluginConfig: jest.fn().mockReturnValue(makeConfig()),
		};

		conversationService = {
			findOne: jest.fn().mockResolvedValue(null),
			create: jest.fn().mockResolvedValue({ id: 'conv-1' }),
			sendMessage: jest.fn().mockResolvedValue({ content: 'Hello from buddy!' }),
		};

		suggestionEngine = {
			recordFeedback: jest.fn().mockReturnValue({ success: true }),
		};

		managedServiceManager = { reportServiceFailure: jest.fn().mockResolvedValue(undefined) };

		provider = new TelegramBotProvider(
			configService as unknown as ConfigService,
			conversationService as unknown as BuddyConversationService,
			suggestionEngine as unknown as SuggestionEngineService,
			managedServiceManager as unknown as ManagedServiceManagerService,
		);
	});

	afterEach(async () => {
		await provider.stop();
	});

	describe('IManagedExtensionService interface', () => {
		it('should have correct owner and serviceId', () => {
			expect(provider.owner).toEqual({ kind: 'plugin', type: BUDDY_TELEGRAM_PLUGIN_NAME });
			expect(provider.serviceId).toBe('bot');
		});

		it('should return stopped state by default', () => {
			expect(provider.getState()).toBe('stopped');
		});

		it('should report unhealthy until the Telegram bot is running', async () => {
			expect(await provider.isHealthy()).toBe(false);
		});
	});

	describe('start', () => {
		it('should throw when token is missing', async () => {
			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: null }));

			await expect(provider.start()).rejects.toThrow('Telegram bot token is not configured');

			expect(provider.getState()).toBe('stopped');
			expect(provider.isRunning()).toBe(false);
		});
	});

	describe('onConfigChanged', () => {
		it('should return restartRequired false when not started', async () => {
			const result = await provider.onConfigChanged();

			expect(result).toEqual({ restartRequired: false });
		});
	});

	describe('onSuggestionCreated', () => {
		it('should not throw when bot is not running', async () => {
			const suggestion = makeSuggestion();

			await expect(provider.onSuggestionCreated(suggestion)).resolves.not.toThrow();
		});
	});

	describe('getPluginConfig fallback', () => {
		it('should throw when config service throws (no token available)', async () => {
			configService.getPluginConfig.mockImplementation(() => {
				throw new Error('Config not found');
			});

			await expect(provider.start()).rejects.toThrow('Telegram bot token is not configured');

			expect(provider.getState()).toBe('stopped');
			expect(provider.isRunning()).toBe(false);
		});
	});

	describe('a Telegram message that arrives again', () => {
		const BOT_ID = 900;
		const CHAT_ID = 1001;

		let ledger: FakeIdempotentConversationService;
		let telegramSend: jest.Mock;

		interface TextContext {
			from: { id: number };
			chat: { id: number };
			botInfo: { id: number };
			message: { message_id: number; text: string };
			reply: jest.Mock;
		}

		const makeContext = (messageId: number, text: string, botId = BOT_ID): TextContext => ({
			from: { id: CHAT_ID },
			chat: { id: CHAT_ID },
			botInfo: { id: botId },
			message: { message_id: messageId, text },
			reply: jest.fn().mockResolvedValue(undefined),
		});

		const handle = (ctx: TextContext): Promise<void> =>
			(provider as unknown as { handleTextMessage(ctx: TextContext): Promise<void> }).handleTextMessage(ctx);

		beforeEach(() => {
			ledger = new FakeIdempotentConversationService();
			telegramSend = jest.fn().mockResolvedValue(undefined);

			provider = new TelegramBotProvider(
				configService as unknown as ConfigService,
				ledger as unknown as BuddyConversationService,
				suggestionEngine as unknown as SuggestionEngineService,
				managedServiceManager as unknown as ManagedServiceManagerService,
			);

			(provider as unknown as { bot: unknown }).bot = { telegram: { sendMessage: telegramSend } };
		});

		it('sends the message under the key of its bot, chat and message id', async () => {
			await handle(makeContext(7, 'Lights on'));

			expect(ledger.sendMessage).toHaveBeenCalledWith(
				'conv-1',
				'Lights on',
				expect.objectContaining({ idempotencyKey: getBuddyPlatformMessageKey('telegram', BOT_ID, CHAT_ID, 7) }),
			);
			expect(telegramSend).toHaveBeenCalledWith(CHAT_ID, 'Reply to Lights on', undefined);
		});

		it('neither runs nor answers a copy that arrives while the first one runs', async () => {
			const hold = ledger.holdNextSend();
			const first = handle(makeContext(7, 'Lights on'));

			await hold.started;

			const copy = makeContext(7, 'Lights on');

			await handle(copy);

			expect(telegramSend).not.toHaveBeenCalled();
			expect(copy.reply).not.toHaveBeenCalled();

			hold.release();
			await first;

			expect(ledger.processed).toEqual(['Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(1);
			expect(telegramSend).toHaveBeenCalledWith(CHAT_ID, 'Reply to Lights on', undefined);
		});

		it('neither runs nor answers a copy that arrives after the first one completed', async () => {
			await handle(makeContext(7, 'Lights on'));

			const copy = makeContext(7, 'Lights on');

			await handle(copy);

			expect(ledger.processed).toEqual(['Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(1);
			expect(copy.reply).not.toHaveBeenCalled();
		});

		it('does not repeat the failure text for a copy of a failed message', async () => {
			ledger.failNextSend();

			const first = makeContext(7, 'Lights on');

			await handle(first);

			expect(first.reply).toHaveBeenCalledTimes(1);
			expect(first.reply).toHaveBeenCalledWith(expect.stringContaining('Some actions may already have run'));

			const copy = makeContext(7, 'Lights on');

			await handle(copy);

			expect(copy.reply).not.toHaveBeenCalled();
			expect(telegramSend).not.toHaveBeenCalled();
			expect(ledger.processed).toEqual(['Lights on']);
		});

		it('runs a new message with the same text', async () => {
			await handle(makeContext(7, 'Lights on'));
			await handle(makeContext(8, 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on', 'Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(2);
		});

		it('runs a message of another bot with the same chat and message id', async () => {
			await handle(makeContext(7, 'Lights on'));
			await handle(makeContext(7, 'Lights on', BOT_ID + 1));

			expect(ledger.processed).toEqual(['Lights on', 'Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(2);
		});

		it('runs two copies of a first message that arrive together once', async () => {
			await Promise.all([handle(makeContext(7, 'Lights on')), handle(makeContext(7, 'Lights on'))]);

			expect(ledger.create).toHaveBeenCalledTimes(1);
			expect(ledger.processed).toEqual(['Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(1);
		});

		it('sends the stored reply for a copy when the first delivery failed', async () => {
			(provider as unknown as { sleep: () => Promise<void> }).sleep = () => Promise.resolve();
			telegramSend.mockRejectedValue(new Error('Telegram down'));

			const first = makeContext(7, 'Lights on');

			await handle(first);

			expect(first.reply).toHaveBeenCalledTimes(1);

			telegramSend.mockReset();
			telegramSend.mockResolvedValue(undefined);

			const copy = makeContext(7, 'Lights on');

			await handle(copy);

			expect(ledger.processed).toEqual(['Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(1);
			expect(telegramSend).toHaveBeenCalledWith(CHAT_ID, 'Reply to Lights on', undefined);
			expect(copy.reply).not.toHaveBeenCalled();

			// Delivered now, so a further copy sends nothing
			await handle(makeContext(7, 'Lights on'));

			expect(telegramSend).toHaveBeenCalledTimes(1);
		});

		it('does not send the stored reply for a copy while the first one is sending it', async () => {
			let release = (): void => {};

			telegramSend.mockImplementationOnce(
				() =>
					new Promise<void>((resolve) => {
						release = resolve;
					}),
			);

			const first = handle(makeContext(7, 'Lights on'));

			await new Promise((resolve) => setImmediate(resolve));
			expect(telegramSend).toHaveBeenCalledTimes(1);

			await handle(makeContext(7, 'Lights on'));

			release();
			await first;

			expect(ledger.processed).toEqual(['Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(1);
		});

		it('delivers the new reply of a copy that runs again after its conversation was deleted', async () => {
			await handle(makeContext(7, 'Lights on'));

			// The conversation is gone, so the copy gets a new one and runs as a new message
			ledger.findOne.mockResolvedValueOnce(null);

			await handle(makeContext(7, 'Lights on'));

			expect(ledger.create).toHaveBeenCalledTimes(2);
			expect(ledger.processed).toEqual(['Lights on', 'Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(2);
		});

		it('does not count a reply as delivered when the bot stops while sending it', async () => {
			const longText = Array.from({ length: 900 }, () => 'word').join(' ');

			(provider as unknown as { sleep: () => Promise<void> }).sleep = () => Promise.resolve();

			// The bot stops after the first chunk of the reply
			telegramSend.mockImplementationOnce(() => {
				(provider as unknown as { bot: unknown }).bot = null;

				return Promise.resolve();
			});

			const first = makeContext(7, longText);

			await handle(first);

			expect(telegramSend).toHaveBeenCalledTimes(1);
			expect(first.reply).toHaveBeenCalledTimes(1);

			(provider as unknown as { bot: unknown }).bot = { telegram: { sendMessage: telegramSend } };
			telegramSend.mockClear();

			await handle(makeContext(7, longText));

			expect(ledger.processed).toEqual([longText]);
			expect(telegramSend).toHaveBeenCalledTimes(2);
		});

		it('does not answer a known message id that arrives with other text', async () => {
			await handle(makeContext(7, 'Lights on'));

			const other = makeContext(7, 'Lights off');

			await handle(other);

			expect(ledger.processed).toEqual(['Lights on']);
			expect(telegramSend).toHaveBeenCalledTimes(1);
			expect(other.reply).not.toHaveBeenCalled();
		});
	});

	// Runs the real Telegraf against a fake Bot API, because the polling behaviour under test is Telegraf's own
	describe('polling', () => {
		type Outcome = { updates: unknown[] } | { error: Error };

		const CHAT_ID = 1001;
		const TOKEN = '900:secret-token';

		let callApi: jest.SpyInstance;
		let calls: { method: string; payload: Record<string, unknown> }[];
		let outcomes: Outcome[];
		let wake: () => void;
		let onMethod: Record<string, (signal?: AbortSignal) => Promise<unknown>>;
		let nextUpdateId: number;

		const flush = async (): Promise<void> => {
			for (let i = 0; i < 20; i++) {
				await new Promise((resolve) => setImmediate(resolve));
			}
		};

		const push = async (outcome: Outcome): Promise<void> => {
			outcomes.push(outcome);
			wake();
			await flush();
		};

		const textUpdate = (text: string, userId = CHAT_ID, chatId = userId): unknown => ({
			update_id: nextUpdateId++,
			message: {
				message_id: nextUpdateId,
				date: 0,
				from: { id: userId, is_bot: false, first_name: 'User' },
				chat:
					chatId === userId
						? { id: chatId, type: 'private', first_name: 'User' }
						: { id: chatId, type: 'group', title: 'Group' },
				text,
				...(text.startsWith('/') ? { entities: [{ type: 'bot_command', offset: 0, length: text.length }] } : {}),
			},
		});

		const sentTexts = (): unknown[] =>
			calls.filter(({ method }) => method === 'sendMessage').map(({ payload }) => payload.text);

		const countCalls = (method: string): number => calls.filter((call) => call.method === method).length;

		const getUpdates = async (signal?: AbortSignal): Promise<unknown[]> => {
			while (outcomes.length === 0) {
				if (signal?.aborted) {
					throw Object.assign(new Error('aborted'), { name: 'AbortError' });
				}

				await new Promise<void>((resolve) => {
					wake = resolve;
					signal?.addEventListener('abort', () => resolve());
				});
			}

			const outcome = outcomes.shift();

			if ('error' in outcome) {
				throw outcome.error;
			}

			return outcome.updates;
		};

		beforeEach(() => {
			calls = [];
			outcomes = [];
			wake = () => {};
			onMethod = {};
			nextUpdateId = 1;

			callApi = jest.spyOn(Telegram.prototype, 'callApi').mockImplementation((async (
				method: string,
				payload: Record<string, unknown>,
				options?: { signal?: AbortSignal },
			) => {
				calls.push({ method, payload });

				if (onMethod[method]) {
					return onMethod[method](options?.signal);
				}

				if (method === 'getMe') {
					return { id: 900, is_bot: true, first_name: 'Buddy', username: 'buddy_bot' };
				}

				if (method === 'getUpdates') {
					// Without a signal it is the offset sync Telegraf does when polling ends
					return options?.signal ? getUpdates(options.signal) : [];
				}

				return true;
			}) as never);

			conversationService.findOne.mockResolvedValue({ id: 'conv-1' });
			conversationService.sendMessage.mockImplementation((_id: string, text: string) =>
				Promise.resolve({ id: `reply-${text}`, content: `Reply to ${text}` }),
			);
			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: TOKEN }));
		});

		afterEach(async () => {
			await provider.stop();
			callApi.mockRestore();
		});

		it('reports started while it polls, and forwards suggestions', async () => {
			await provider.start();

			expect(provider.getState()).toBe('started');
			expect(await provider.isHealthy()).toBe(true);

			await push({ updates: [textUpdate('/start')] });
			await provider.onSuggestionCreated(makeSuggestion());

			expect(sentTexts()).toEqual([
				expect.stringContaining("I'm your Smart Panel buddy"),
				expect.stringContaining('Heating conflict'),
			]);
		});

		it('answers other chats while a reply is slow, and still delivers the slow reply', async () => {
			let release = (): void => {};

			conversationService.sendMessage.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						release = () => resolve({ id: 'reply-slow', content: 'Slow reply' });
					}),
			);

			await provider.start();
			await push({ updates: [textUpdate('slow')] });
			await push({ updates: [textUpdate('quick', CHAT_ID + 1)] });

			expect(sentTexts()).toEqual(['Reply to quick']);
			expect(provider.getState()).toBe('started');

			release();
			await flush();

			expect(sentTexts()).toEqual(['Reply to quick', 'Slow reply']);
		});

		it('answers the messages of one chat in order', async () => {
			let release = (): void => {};

			conversationService.sendMessage.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						release = () => resolve({ id: 'reply-first', content: 'First' });
					}),
			);

			await provider.start();
			await push({ updates: [textUpdate('first')] });
			await push({ updates: [textUpdate('second')] });

			expect(conversationService.sendMessage).toHaveBeenCalledTimes(1);

			release();
			await flush();

			expect(sentTexts()).toEqual(['First', 'Reply to second']);
		});

		it('keeps polling after a handler outlasts the Telegraf timeout', async () => {
			await provider.start();

			const bot = (provider as unknown as { bot: { options: { handlerTimeout: number } } }).bot;

			bot.options.handlerTimeout = 10;
			onMethod.sendMessage = () => new Promise(() => {});

			await push({ updates: [textUpdate('/start')] });
			await new Promise((resolve) => setTimeout(resolve, 50));

			delete onMethod.sendMessage;
			await push({ updates: [textUpdate('after', CHAT_ID + 1)] });

			expect(provider.getState()).toBe('started');
			expect(sentTexts()).toContain('Reply to after');
		});

		it('keeps polling after a handler fails, and does not log the message', async () => {
			const error = jest.spyOn((provider as unknown as { logger: { error: () => void } }).logger, 'error');
			const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

			onMethod.sendMessage = () =>
				Promise.reject(new TelegramError({ error_code: 403, description: 'Forbidden: bot was blocked by the user' }));
			conversationService.sendMessage.mockRejectedValueOnce(new Error('Provider down'));

			await provider.start();
			await push({ updates: [textUpdate('/start'), textUpdate('private words', CHAT_ID + 1)] });

			delete onMethod.sendMessage;
			await push({ updates: [textUpdate('after')] });

			expect(provider.getState()).toBe('started');
			expect(sentTexts()).toContain('Reply to after');
			expect(error).toHaveBeenCalledTimes(3);
			expect(JSON.stringify(error.mock.calls)).not.toMatch(/private words|secret-token/);
			expect(consoleError).not.toHaveBeenCalled();

			consoleError.mockRestore();
		});

		describe('suggestion buttons', () => {
			const press = (): Promise<void> =>
				push({
					updates: [
						{
							update_id: nextUpdateId++,
							callback_query: {
								id: 'callback-1',
								from: { id: CHAT_ID, is_bot: false, first_name: 'User' },
								message: { message_id: 1, date: 0, chat: { id: CHAT_ID, type: 'private', first_name: 'User' } },
								chat_instance: '1',
								data: 'suggestion:accept:sug-1',
							},
						},
					],
				});

			it('acknowledges the press before it records the feedback', async () => {
				let release = (): void => {};

				suggestionEngine.recordFeedback.mockImplementationOnce(
					() =>
						new Promise((resolve) => {
							release = () => resolve({ success: true });
						}),
				);

				await provider.start();
				await press();

				expect(countCalls('answerCallbackQuery')).toBe(1);
				expect(sentTexts()).toEqual([]);

				release();
				await flush();

				expect(countCalls('answerCallbackQuery')).toBe(1);
				expect(countCalls('editMessageReplyMarkup')).toBe(1);
				expect(sentTexts()).toEqual(['Suggestion accepted ✅']);
			});

			it('confirms recorded feedback even when the acknowledgement and the button removal fail', async () => {
				onMethod.answerCallbackQuery = () => Promise.reject(new Error('query is too old'));
				onMethod.editMessageReplyMarkup = () => Promise.reject(new Error('message not found'));

				await provider.start();
				await press();

				expect(suggestionEngine.recordFeedback).toHaveBeenCalledTimes(1);
				expect(sentTexts()).toEqual(['Suggestion accepted ✅']);
			});

			it('names the scene it created', async () => {
				suggestionEngine.recordFeedback.mockResolvedValueOnce({
					success: true,
					scene: { sceneId: 'scene-1', name: 'Living Room Evening', actionCount: 2 },
				});

				await provider.start();
				await press();

				expect(countCalls('editMessageReplyMarkup')).toBe(1);
				expect(sentTexts()).toEqual(['Scene "Living Room Evening" created ✅']);
			});

			it('keeps the buttons when the scene could not be created', async () => {
				suggestionEngine.recordFeedback.mockResolvedValueOnce({ success: false, scene: { error: 'Space not found' } });

				await provider.start();
				await press();

				expect(countCalls('editMessageReplyMarkup')).toBe(0);
				expect(sentTexts()).toEqual([expect.stringContaining('could not create the scene')]);
			});

			it('tells the user when the suggestion has expired', async () => {
				suggestionEngine.recordFeedback.mockRejectedValueOnce(new BuddySuggestionNotFoundException('sug-1'));

				await provider.start();
				await press();

				expect(countCalls('editMessageReplyMarkup')).toBe(1);
				expect(sentTexts()).toEqual(['Suggestion not found or expired']);
			});

			it('keeps the buttons when the feedback could not be saved', async () => {
				suggestionEngine.recordFeedback.mockRejectedValueOnce(new Error('database is locked'));

				await provider.start();
				await press();

				expect(countCalls('editMessageReplyMarkup')).toBe(0);
				expect(sentTexts()).toEqual([expect.stringContaining('could not save your answer')]);
			});
		});

		it('gives nobody access when the allow-list has no valid user ID', async () => {
			await provider.start();
			await push({ updates: [textUpdate('hello')] });

			configService.getPluginConfig.mockReturnValue(
				makeConfig({ enabled: true, botToken: TOKEN, allowedUserIds: '@name' }),
			);

			calls = [];
			await push({ updates: [textUpdate('again')] });
			await provider.onSuggestionCreated(makeSuggestion());

			expect(sentTexts()).toEqual(['⛔ You are not authorized to use this bot.']);
		});

		it('gives nobody access while the configuration cannot be read', async () => {
			await provider.start();
			await push({ updates: [textUpdate('hello')] });

			configService.getPluginConfig.mockImplementation(() => {
				throw new Error('Config corrupted');
			});

			calls = [];
			await push({ updates: [textUpdate('again')] });
			await provider.onSuggestionCreated(makeSuggestion());

			expect(sentTexts()).toEqual(['⛔ You are not authorized to use this bot.']);
		});

		it('checks the allow-list again for every chat and every retry of a suggestion', async () => {
			const restrictTo = (allowedUserIds: string): void => {
				configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: TOKEN, allowedUserIds }));
			};

			await provider.start();
			await push({ updates: [1, 2, 3].map((id) => textUpdate('hello', id)) });

			// The first chat loses access while its failed send waits for a retry, the third before its turn
			(provider as unknown as { sleep: () => Promise<void> }).sleep = () => {
				delete onMethod.sendMessage;
				restrictTo('2');

				return Promise.resolve();
			};
			onMethod.sendMessage = () => Promise.reject(new Error('Telegram down'));

			calls = [];
			await provider.onSuggestionCreated(makeSuggestion());

			expect(calls.map(({ payload }) => payload.chat_id)).toEqual([1, 2]);
		});

		it('does not retry a reply through a bot that runs with another token', async () => {
			(provider as unknown as { sleep: () => Promise<void> }).sleep = async () => {
				delete onMethod.sendMessage;
				configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: '901:other-token' }));
				await provider.stop();
				await provider.start();
			};
			onMethod.sendMessage = () => Promise.reject(new Error('Telegram down'));

			await provider.start();
			await push({ updates: [textUpdate('hello')] });

			expect(countCalls('getMe')).toBe(2);
			expect(sentTexts()).toEqual(['Reply to hello']);
		});

		it.each(['succeeds', 'fails'])(
			'connects with a new token when the attempt with the old one %s',
			async (outcome) => {
				let settle = (): void => {};

				onMethod.getMe = () =>
					new Promise((resolve, reject) => {
						settle = () =>
							outcome === 'succeeds' ? resolve({ id: 900, is_bot: true, username: 'old' }) : reject(new Error('401'));
					});

				const starting = provider.start();

				await flush();
				configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: '901:new-token' }));
				delete onMethod.getMe;
				settle();
				await starting;

				expect(provider.getState()).toBe('started');
				expect((provider as unknown as { bot: { telegram: { token: string } } }).bot.telegram.token).toBe(
					'901:new-token',
				);
				expect(countCalls('getUpdates')).toBe(1);
			},
		);

		describe('a token that changes while the bot connects', () => {
			const startAndChangeTokenTo = async (botToken: string | null): Promise<{ starting: Promise<void> }> => {
				let settle = (): void => {};

				onMethod.getMe = () =>
					new Promise((resolve) => {
						settle = () => resolve({ id: 900, is_bot: true, username: 'old' });
					});

				const starting = provider.start();

				starting.catch(() => {});
				await flush();
				configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken }));
				onMethod.getMe = () => Promise.reject(new Error('new token refused'));
				settle();

				return { starting };
			};

			it('fails the start when the new token is refused', async () => {
				const { starting } = await startAndChangeTokenTo('901:new-token');

				await expect(starting).rejects.toThrow('new token refused');
				expect(provider.getState()).toBe('error');
			});

			it('does not poll with the old token once it was cleared', async () => {
				const { starting } = await startAndChangeTokenTo(null);

				await expect(starting).rejects.toThrow('Telegram bot token is not configured');
				expect(provider.getState()).toBe('stopped');
				expect(countCalls('getUpdates')).toBe(0);
			});
		});

		it('runs one bot when it is stopped and started again while connecting', async () => {
			const settle: (() => void)[] = [];

			onMethod.getMe = () =>
				new Promise((resolve) => {
					settle.push(() => resolve({ id: 900, is_bot: true, username: 'buddy_bot' }));
				});

			const first = provider.start();

			await flush();
			await provider.stop();

			const second = provider.start();

			await flush();
			settle[0]();
			await first;
			await flush();

			expect(countCalls('getMe')).toBe(2);

			settle[1]();
			await second;

			expect(provider.getState()).toBe('started');
			expect(countCalls('getUpdates')).toBe(1);
		});

		it('keeps registered chats for the same bot only', async () => {
			await provider.start();
			await push({ updates: [textUpdate('hello')] });
			await provider.stop();
			await provider.start();

			calls = [];
			await provider.onSuggestionCreated(makeSuggestion());
			expect(countCalls('sendMessage')).toBe(1);

			await provider.stop();
			onMethod.getMe = () => Promise.resolve({ id: 901, is_bot: true, username: 'other_bot' });
			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: '901:other-token' }));
			await provider.start();

			calls = [];
			await provider.onSuggestionCreated(makeSuggestion());
			expect(countCalls('sendMessage')).toBe(0);
		});

		describe('a chat whose message is still being answered when the bot restarts', () => {
			let release: () => void;

			const restartWhileAnswering = async (): Promise<void> => {
				conversationService.sendMessage.mockImplementationOnce(
					() =>
						new Promise((resolve) => {
							release = () => resolve({ id: 'reply-old', content: 'Old' });
						}),
				);

				await provider.start();
				await push({ updates: Array.from({ length: 5 }, (_, i) => textUpdate(`old ${i}`)) });
				await provider.stop();
				await provider.start();
				await push({ updates: [textUpdate('new')] });
			};

			it('answers new messages after it, without the ones that were waiting', async () => {
				await restartWhileAnswering();

				// Accepted although the chat's limit was reached before the restart, but not run yet
				expect(sentTexts()).toEqual([]);
				expect(conversationService.sendMessage).toHaveBeenCalledTimes(1);

				release();
				await flush();

				expect(sentTexts()).toEqual(['Old', 'Reply to new']);
				expect(conversationService.sendMessage).toHaveBeenCalledTimes(2);
			});

			it('answers new messages at once when another bot replaced it', async () => {
				onMethod.getMe = () =>
					Promise.resolve({ id: 900 + countCalls('getMe'), is_bot: true, first_name: 'Buddy', username: 'buddy_bot' });

				await restartWhileAnswering();

				expect(sentTexts()).toEqual(['Reply to new']);
			});
		});

		it('reports an error when Telegram ends polling, and can start again', async () => {
			await provider.start();
			await push({ error: new TelegramError({ error_code: 401, description: 'Unauthorized' }) });

			expect(provider.getState()).toBe('error');
			expect(await provider.isHealthy()).toBe(false);
			expect(managedServiceManager.reportServiceFailure).toHaveBeenCalledWith(
				provider,
				expect.stringContaining('Unauthorized'),
			);

			await provider.start();
			await push({ updates: [textUpdate('again')] });

			expect(provider.getState()).toBe('started');
			expect(sentTexts()).toEqual(['Reply to again']);
		});

		it('stops polling and drops waiting messages when it is stopped', async () => {
			let release = (): void => {};

			conversationService.sendMessage.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						release = () => resolve({ id: 'reply-first', content: 'First' });
					}),
			);

			await provider.start();
			await push({ updates: [textUpdate('first'), textUpdate('second')] });
			await provider.stop();

			expect(provider.getState()).toBe('stopped');

			const polls = countCalls('getUpdates');

			release();
			await flush();

			expect(countCalls('getUpdates')).toBe(polls);
			expect(conversationService.sendMessage).toHaveBeenCalledTimes(1);
		});

		it('sends suggestions to a group only without an allow-list', async () => {
			configService.getPluginConfig.mockReturnValue(
				makeConfig({ enabled: true, botToken: TOKEN, allowedUserIds: String(CHAT_ID) }),
			);

			await provider.start();
			await push({ updates: [textUpdate('hello'), textUpdate('hello', CHAT_ID, -500)] });

			calls = [];
			await provider.onSuggestionCreated(makeSuggestion());
			expect(calls.map(({ payload }) => payload.chat_id)).toEqual([CHAT_ID]);

			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: TOKEN }));

			calls = [];
			await provider.onSuggestionCreated(makeSuggestion());
			expect(calls.map(({ payload }) => payload.chat_id)).toEqual([CHAT_ID, -500]);
		});

		it('does not queue messages of a user without access', async () => {
			configService.getPluginConfig.mockReturnValue(
				makeConfig({ enabled: true, botToken: TOKEN, allowedUserIds: String(CHAT_ID) }),
			);

			const enqueue = jest.spyOn(provider as unknown as { enqueueTextMessage: () => void }, 'enqueueTextMessage');

			await provider.start();
			await push({ updates: [textUpdate('hello', CHAT_ID + 1)] });

			expect(sentTexts()).toEqual(['⛔ You are not authorized to use this bot.']);
			expect(enqueue).not.toHaveBeenCalled();
		});

		it('does not drop pending updates once a late connection was given up', async () => {
			let release = (): void => {};

			onMethod.getMe = () =>
				new Promise((resolve) => {
					release = () => resolve({ id: 900, is_bot: true, first_name: 'Buddy', username: 'buddy_bot' });
				});

			const starting = provider.start();

			await flush();
			await provider.stop();
			release();
			await starting;

			expect(countCalls('deleteWebhook')).toBe(0);
		});

		it('aborts a webhook deletion that is still running when the connection times out', async () => {
			jest.useFakeTimers();

			try {
				let deleteSignal: AbortSignal | undefined;

				onMethod.deleteWebhook = (signal) => {
					deleteSignal = signal;

					return new Promise(() => {});
				};

				const starting = expect(provider.start()).rejects.toThrow('timed out');

				await jest.advanceTimersByTimeAsync(30_000);
				await starting;

				expect(deleteSignal?.aborted).toBe(true);
			} finally {
				jest.useRealTimers();
			}
		});

		it('does not send a reply to a user who lost access while it was produced', async () => {
			let release = (): void => {};

			configService.getPluginConfig.mockReturnValue(
				makeConfig({ enabled: true, botToken: TOKEN, allowedUserIds: String(CHAT_ID) }),
			);
			conversationService.sendMessage.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						release = () => resolve({ id: 'reply-slow', content: 'Slow reply' });
					}),
			);

			await provider.start();
			await push({ updates: [textUpdate('slow')] });

			configService.getPluginConfig.mockReturnValue(
				makeConfig({ enabled: true, botToken: TOKEN, allowedUserIds: String(CHAT_ID + 1) }),
			);
			release();
			await flush();

			expect(sentTexts()).toEqual([]);
		});

		it('does not send a reply through a bot that runs with another token', async () => {
			let release = (): void => {};

			conversationService.sendMessage.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						release = () => resolve({ id: 'reply-slow', content: 'Slow reply' });
					}),
			);

			await provider.start();
			await push({ updates: [textUpdate('slow')] });

			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: '901:other-token' }));
			await provider.stop();
			await provider.start();

			release();
			await flush();

			expect(sentTexts()).toEqual([]);
		});

		it('still sends a reply after a restart with the same token', async () => {
			let release = (): void => {};

			conversationService.sendMessage.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						release = () => resolve({ id: 'reply-slow', content: 'Slow reply' });
					}),
			);

			await provider.start();
			await push({ updates: [textUpdate('slow')] });
			await provider.stop();
			await provider.start();

			release();
			await flush();

			expect(sentTexts()).toEqual(['Slow reply']);
		});

		it('asks the user to wait when too many of their messages are queued', async () => {
			conversationService.sendMessage.mockImplementation(() => new Promise(() => {}));

			await provider.start();
			await push({ updates: Array.from({ length: 6 }, (_, i) => textUpdate(`message ${i}`)) });

			expect(conversationService.sendMessage).toHaveBeenCalledTimes(1);
			expect(sentTexts()).toEqual([expect.stringContaining('still answering your earlier messages')]);
		});

		it('does not start polling when it is stopped while connecting', async () => {
			let release = (): void => {};

			onMethod.deleteWebhook = () =>
				new Promise((resolve) => {
					release = () => resolve(true);
				});

			const starting = provider.start();

			await flush();
			expect(provider.getState()).toBe('starting');

			await provider.stop();
			release();
			await starting;

			expect(provider.getState()).toBe('stopped');
			expect(countCalls('getUpdates')).toBe(0);
		});

		it('reports an error when the token is refused', async () => {
			onMethod.getMe = () => Promise.reject(new TelegramError({ error_code: 401, description: 'Unauthorized' }));

			await expect(provider.start()).rejects.toThrow('Unauthorized');

			expect(provider.getState()).toBe('error');
			expect(countCalls('getUpdates')).toBe(0);
		});

		it('fails the start when Telegram does not answer', async () => {
			jest.useFakeTimers();

			try {
				onMethod.getMe = () => new Promise(() => {});

				const starting = expect(provider.start()).rejects.toThrow('timed out');

				await jest.advanceTimersByTimeAsync(30_000);
				await starting;

				expect(provider.getState()).toBe('error');
			} finally {
				jest.useRealTimers();
			}
		});
	});
});
