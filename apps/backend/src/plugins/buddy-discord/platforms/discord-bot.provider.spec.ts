import { ChannelType } from 'discord.js';

import { SuggestionType } from '../../../modules/buddy/buddy.constants';
import { BuddySuggestionNotFoundException } from '../../../modules/buddy/buddy.exceptions';
import { getBuddyPlatformMessageKey } from '../../../modules/buddy/buddy.utils';
import { BuddySuggestion } from '../../../modules/buddy/services/suggestion-engine.service';
import { FakeIdempotentConversationService } from '../../../modules/buddy/testing/fake-idempotent-conversation.helper';
import { BUDDY_DISCORD_PLUGIN_NAME } from '../buddy-discord.constants';
import { BuddyDiscordConfigModel } from '../models/config.model';

import { DiscordBotProvider } from './discord-bot.provider';

function makeConfig(overrides: Partial<BuddyDiscordConfigModel> = {}): BuddyDiscordConfigModel {
	return Object.assign(new BuddyDiscordConfigModel(), {
		type: BUDDY_DISCORD_PLUGIN_NAME,
		enabled: false,
		botToken: null,
		guildId: null,
		generalChannelId: null,
		spaceChannelMappings: null,
		allowedRoleId: null,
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

describe('DiscordBotProvider', () => {
	let provider: DiscordBotProvider;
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

		provider = new DiscordBotProvider(
			configService as unknown as ConstructorParameters<typeof DiscordBotProvider>[0],
			conversationService as unknown as ConstructorParameters<typeof DiscordBotProvider>[1],
			suggestionEngine as unknown as ConstructorParameters<typeof DiscordBotProvider>[2],
		);
	});

	afterEach(async () => {
		await provider.stop();
	});

	describe('IManagedExtensionService interface', () => {
		it('should have correct owner and serviceId', () => {
			expect(provider.owner).toEqual({ kind: 'plugin', type: BUDDY_DISCORD_PLUGIN_NAME });
			expect(provider.serviceId).toBe('bot');
		});

		it('should return stopped state by default', () => {
			expect(provider.getState()).toBe('stopped');
		});

		it('should report unhealthy until the Discord client is ready', async () => {
			expect(await provider.isHealthy()).toBe(false);
		});
	});

	describe('start', () => {
		it('should throw when token is missing', async () => {
			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, botToken: null }));

			await expect(provider.start()).rejects.toThrow('Discord bot token is not configured');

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

			await expect(provider.start()).rejects.toThrow('Discord bot token is not configured');

			expect(provider.getState()).toBe('stopped');
			expect(provider.isRunning()).toBe(false);
		});
	});

	describe('splitMessage', () => {
		it('should not split messages under the limit', () => {
			const result = provider.splitMessage('Hello world');

			expect(result).toEqual(['Hello world']);
		});

		it('should split long messages at newlines', () => {
			const longText = 'A'.repeat(1900) + '\n' + 'B'.repeat(200);
			const result = provider.splitMessage(longText);

			expect(result.length).toBe(2);
			expect(result[0]).toBe('A'.repeat(1900));
			expect(result[1]).toBe('B'.repeat(200));
		});
	});

	describe('parseSpaceChannelMappings', () => {
		it('should parse valid JSON mappings', () => {
			const result = provider.parseSpaceChannelMappings('{"space-1":"chan-1","space-2":"chan-2"}');

			expect(result).toEqual({ 'space-1': 'chan-1', 'space-2': 'chan-2' });
		});

		it('should return empty object for null/empty', () => {
			expect(provider.parseSpaceChannelMappings(null)).toEqual({});
			expect(provider.parseSpaceChannelMappings('')).toEqual({});
		});

		it('should return empty object for invalid JSON', () => {
			expect(provider.parseSpaceChannelMappings('not-json')).toEqual({});
		});

		it('should return empty object for non-object JSON', () => {
			expect(provider.parseSpaceChannelMappings('[]')).toEqual({});
			expect(provider.parseSpaceChannelMappings('"string"')).toEqual({});
		});
	});

	describe('getSpaceForChannel', () => {
		it('should return the space ID for a mapped channel', () => {
			const config = makeConfig({ spaceChannelMappings: '{"space-1":"chan-1","space-2":"chan-2"}' });
			const result = provider.getSpaceForChannel(config, 'chan-1');

			expect(result).toBe('space-1');
		});

		it('should return null for an unmapped channel', () => {
			const config = makeConfig({ spaceChannelMappings: '{"space-1":"chan-1"}' });
			const result = provider.getSpaceForChannel(config, 'chan-unknown');

			expect(result).toBeNull();
		});
	});

	describe('getChannelForSpace', () => {
		it('should return the channel ID for a mapped space', () => {
			const config = makeConfig({ spaceChannelMappings: '{"space-1":"chan-1"}' });
			const result = provider.getChannelForSpace(config, 'space-1');

			expect(result).toBe('chan-1');
		});

		it('should return null for an unmapped space', () => {
			const config = makeConfig({ spaceChannelMappings: '{"space-1":"chan-1"}' });
			const result = provider.getChannelForSpace(config, 'space-unknown');

			expect(result).toBeNull();
		});
	});

	describe('getAllowedChannelIds', () => {
		it('should include general channel and mapped channels', () => {
			const config = makeConfig({
				generalChannelId: 'general-chan',
				spaceChannelMappings: '{"space-1":"chan-1","space-2":"chan-2"}',
			});
			const result = provider.getAllowedChannelIds(config);

			expect(result).toEqual(new Set(['general-chan', 'chan-1', 'chan-2']));
		});

		it('should return empty set when no channels configured', () => {
			const config = makeConfig();
			const result = provider.getAllowedChannelIds(config);

			expect(result).toEqual(new Set());
		});
	});

	describe('suggestion feedback', () => {
		const accept = async (): Promise<{ order: string[]; editReply: jest.Mock; edit: jest.Mock }> => {
			const order: string[] = [];
			const editReply = jest.fn().mockResolvedValue(undefined);
			const edit = jest.fn().mockResolvedValue(undefined);

			suggestionEngine.recordFeedback.mockImplementationOnce(
				((original: jest.Mock) => () => {
					order.push('record');

					return original() as unknown;
				})(suggestionEngine.recordFeedback.getMockImplementation() as jest.Mock),
			);
			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true, guildId: 'guild-1' }));

			await (provider as unknown as { handleInteraction(interaction: unknown): Promise<void> }).handleInteraction({
				isButton: () => true,
				customId: 'suggestion:accept:sug-1',
				guildId: 'guild-1',
				member: null,
				deferReply: () => {
					order.push('defer');

					return Promise.resolve();
				},
				editReply,
				message: { edit },
			});

			return { order, editReply, edit };
		};

		it('acknowledges the click before it records the feedback', async () => {
			suggestionEngine.recordFeedback.mockImplementation(() => Promise.resolve({ success: true }));

			const { order, editReply, edit } = await accept();

			expect(order).toEqual(['defer', 'record']);
			expect(editReply).toHaveBeenCalledWith({ content: 'Suggestion accepted ✅' });
			expect(edit).toHaveBeenCalledWith({ components: [] });
		});

		it('names the scene it created', async () => {
			suggestionEngine.recordFeedback.mockImplementation(() =>
				Promise.resolve({
					success: true,
					scene: { sceneId: 'scene-1', name: 'Living Room Evening', actionCount: 2 },
				}),
			);

			const { editReply, edit } = await accept();

			expect(editReply).toHaveBeenCalledWith({ content: 'Scene "Living Room Evening" created ✅' });
			expect(edit).toHaveBeenCalledWith({ components: [] });
		});

		it.each([
			[
				'the scene could not be created',
				() => Promise.resolve({ success: false, scene: { error: 'Space not found' } }),
			],
			['the feedback could not be saved', () => Promise.reject(new Error('database is locked'))],
		])('keeps the buttons when %s', async (_case, recordFeedback) => {
			suggestionEngine.recordFeedback.mockImplementation(recordFeedback);

			const { editReply, edit } = await accept();

			expect(editReply).toHaveBeenCalledWith({ content: expect.stringContaining('Sorry, I could not') as string });
			expect(edit).not.toHaveBeenCalled();
		});

		it('tells the user when the suggestion they accept has expired', async () => {
			suggestionEngine.recordFeedback.mockImplementation(() =>
				Promise.reject(new BuddySuggestionNotFoundException('sug-1')),
			);

			const { editReply, edit } = await accept();

			expect(editReply).toHaveBeenCalledTimes(1);
			expect(editReply).toHaveBeenCalledWith({ content: 'Suggestion not found or expired' });
			expect(edit).not.toHaveBeenCalled();
		});
	});

	describe('a Discord message that arrives again', () => {
		const CHANNEL_ID = '1200000000000000001';

		let ledger: FakeIdempotentConversationService;
		let channelSend: jest.Mock;

		interface IncomingMessage {
			id: string;
			channelId: string;
			guildId: string;
			content: string;
			author: { id: string; bot: boolean };
			member: null;
			channel: { type: ChannelType; send: jest.Mock };
		}

		const makeMessage = (id: string, content: string): IncomingMessage => ({
			id,
			channelId: CHANNEL_ID,
			guildId: 'guild-1',
			content,
			author: { id: 'user-1', bot: false },
			member: null,
			channel: { type: ChannelType.GuildText, send: channelSend },
		});

		const handle = (message: IncomingMessage): Promise<void> =>
			(provider as unknown as { handleMessage(message: IncomingMessage): Promise<void> }).handleMessage(message);

		const sentTexts = (): string[] => channelSend.mock.calls.map((call: [string]) => call[0]);

		beforeEach(() => {
			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true }));

			ledger = new FakeIdempotentConversationService();
			channelSend = jest.fn().mockResolvedValue(undefined);

			provider = new DiscordBotProvider(
				configService as unknown as ConstructorParameters<typeof DiscordBotProvider>[0],
				ledger as unknown as ConstructorParameters<typeof DiscordBotProvider>[1],
				suggestionEngine as unknown as ConstructorParameters<typeof DiscordBotProvider>[2],
			);
		});

		it('sends the message under the key of its channel and message id', async () => {
			await handle(makeMessage('1300000000000000001', 'Lights on'));

			expect(ledger.sendMessage).toHaveBeenCalledWith(
				'conv-1',
				'Lights on',
				expect.objectContaining({
					idempotencyKey: getBuddyPlatformMessageKey('discord', CHANNEL_ID, '1300000000000000001'),
				}),
			);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('neither runs nor answers a copy that arrives while the first one runs', async () => {
			const hold = ledger.holdNextSend();
			const first = handle(makeMessage('1300000000000000001', 'Lights on'));

			await hold.started;
			await handle(makeMessage('1300000000000000001', 'Lights on'));

			expect(channelSend).not.toHaveBeenCalled();

			hold.release();
			await first;

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('neither runs nor answers a copy that arrives after the first one completed', async () => {
			await handle(makeMessage('1300000000000000001', 'Lights on'));
			await handle(makeMessage('1300000000000000001', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('does not repeat the failure text for a copy of a failed message', async () => {
			ledger.failNextSend();

			await handle(makeMessage('1300000000000000001', 'Lights on'));
			await handle(makeMessage('1300000000000000001', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toHaveLength(1);
			expect(sentTexts()[0]).toContain('Some actions may already have run');
		});

		it('runs a new message with the same text', async () => {
			await handle(makeMessage('1300000000000000001', 'Lights on'));
			await handle(makeMessage('1300000000000000002', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on', 'Lights on']);
			expect(sentTexts()).toHaveLength(2);
		});

		it('runs two copies of a first message that arrive together once', async () => {
			await Promise.all([
				handle(makeMessage('1300000000000000001', 'Lights on')),
				handle(makeMessage('1300000000000000001', 'Lights on')),
			]);

			expect(ledger.create).toHaveBeenCalledTimes(1);
			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('sends the stored reply for a copy when the first delivery failed', async () => {
			channelSend.mockRejectedValueOnce(new Error('Discord down'));

			await handle(makeMessage('1300000000000000001', 'Lights on'));

			channelSend.mockClear();

			await handle(makeMessage('1300000000000000001', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);

			// Delivered now, so a further copy sends nothing
			await handle(makeMessage('1300000000000000001', 'Lights on'));

			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('does not send the stored reply for a copy while the first one is sending it', async () => {
			let release = (): void => {};

			channelSend.mockImplementationOnce(
				() =>
					new Promise<void>((resolve) => {
						release = resolve;
					}),
			);

			const first = handle(makeMessage('1300000000000000001', 'Lights on'));

			await new Promise((resolve) => setImmediate(resolve));
			expect(channelSend).toHaveBeenCalledTimes(1);

			await handle(makeMessage('1300000000000000001', 'Lights on'));

			release();
			await first;

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('delivers the new reply of a copy that runs again after its conversation was deleted', async () => {
			await handle(makeMessage('1300000000000000001', 'Lights on'));

			// The conversation is gone, so the copy gets a new one and runs as a new message
			ledger.findOne.mockResolvedValueOnce(null);

			await handle(makeMessage('1300000000000000001', 'Lights on'));

			expect(ledger.create).toHaveBeenCalledTimes(2);
			expect(ledger.processed).toEqual(['Lights on', 'Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on', 'Reply to Lights on']);
		});

		it('does not answer a known message id that arrives with other text', async () => {
			await handle(makeMessage('1300000000000000001', 'Lights on'));
			await handle(makeMessage('1300000000000000001', 'Lights off'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});
	});
});
