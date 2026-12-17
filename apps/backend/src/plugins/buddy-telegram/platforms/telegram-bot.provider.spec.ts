import { SuggestionType } from '../../../modules/buddy/buddy.constants';
import { getBuddyPlatformMessageKey } from '../../../modules/buddy/buddy.utils';
import { BuddyConversationService } from '../../../modules/buddy/services/buddy-conversation.service';
import { BuddySuggestion, SuggestionEngineService } from '../../../modules/buddy/services/suggestion-engine.service';
import { FakeIdempotentConversationService } from '../../../modules/buddy/testing/fake-idempotent-conversation.helper';
import { ConfigService } from '../../../modules/config/services/config.service';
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

		provider = new TelegramBotProvider(
			configService as unknown as ConfigService,
			conversationService as unknown as BuddyConversationService,
			suggestionEngine as unknown as SuggestionEngineService,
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
});
