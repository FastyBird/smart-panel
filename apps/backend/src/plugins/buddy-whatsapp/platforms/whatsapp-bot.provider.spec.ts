import { SuggestionType } from '../../../modules/buddy/buddy.constants';
import { getBuddyPlatformMessageKey } from '../../../modules/buddy/buddy.utils';
import { BuddyConversationService } from '../../../modules/buddy/services/buddy-conversation.service';
import { BuddySuggestion, SuggestionEngineService } from '../../../modules/buddy/services/suggestion-engine.service';
import { FakeIdempotentConversationService } from '../../../modules/buddy/testing/fake-idempotent-conversation.helper';
import { ConfigService } from '../../../modules/config/services/config.service';
import { ManagedServiceManagerService } from '../../../modules/extensions/services/managed-service-manager.service';
import { BUDDY_WHATSAPP_PLUGIN_NAME, WhatsAppConnectionStatus } from '../buddy-whatsapp.constants';
import { BuddyWhatsappConfigModel } from '../models/config.model';

import { WhatsAppBotProvider } from './whatsapp-bot.provider';

jest.mock('@whiskeysockets/baileys', () => ({
	__esModule: true,
	default: jest.fn(),
	DisconnectReason: { loggedOut: 401 },
	fetchLatestBaileysVersion: jest.fn().mockResolvedValue({ version: [2, 3000, 0] }),
	makeCacheableSignalKeyStore: jest.fn().mockReturnValue({}),
	useMultiFileAuthState: jest.fn().mockResolvedValue({
		state: { creds: {}, keys: {} },
		saveCreds: jest.fn(),
	}),
}));

function makeConfig(overrides: Partial<BuddyWhatsappConfigModel> = {}): BuddyWhatsappConfigModel {
	return Object.assign(new BuddyWhatsappConfigModel(), {
		type: BUDDY_WHATSAPP_PLUGIN_NAME,
		enabled: false,
		allowedPhoneNumbers: null,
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

describe('WhatsAppBotProvider', () => {
	let provider: WhatsAppBotProvider;
	let configService: { getPluginConfig: jest.Mock };
	let conversationService: {
		findOne: jest.Mock;
		create: jest.Mock;
		sendMessage: jest.Mock;
	};
	let suggestionEngine: { recordFeedback: jest.Mock };
	let managedServiceManager: { startServiceManually: jest.Mock };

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

		managedServiceManager = {
			startServiceManually: jest.fn().mockResolvedValue(true),
		};

		provider = new WhatsAppBotProvider(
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
			expect(provider.owner).toEqual({ kind: 'plugin', type: BUDDY_WHATSAPP_PLUGIN_NAME });
			expect(provider.serviceId).toBe('bot');
		});

		it('should return stopped state by default', () => {
			expect(provider.getState()).toBe('stopped');
		});

		it('should report unhealthy until WhatsApp is connected', async () => {
			expect(await provider.isHealthy()).toBe(false);
		});
	});

	describe('getConnectionStatus', () => {
		it('should return disconnected by default', () => {
			expect(provider.getConnectionStatus()).toBe(WhatsAppConnectionStatus.DISCONNECTED);
		});
	});

	describe('getCurrentQr', () => {
		it('should return null by default', () => {
			expect(provider.getCurrentQr()).toBeNull();
		});
	});

	describe('isConnected', () => {
		it('should return false by default', () => {
			expect(provider.isConnected()).toBe(false);
		});
	});

	describe('logout', () => {
		it('starts the stopped service through the manager to generate a fresh QR code', async () => {
			await provider.logout();

			expect(managedServiceManager.startServiceManually).toHaveBeenCalledWith(
				'plugin',
				BUDDY_WHATSAPP_PLUGIN_NAME,
				'bot',
			);
		});
	});

	describe('onSuggestionCreated', () => {
		it('should not throw when bot is not connected', async () => {
			const suggestion = makeSuggestion();

			await expect(provider.onSuggestionCreated(suggestion)).resolves.not.toThrow();
		});
	});

	describe('getPluginConfig fallback', () => {
		it('should handle config service throwing', async () => {
			configService.getPluginConfig.mockImplementation(() => {
				throw new Error('Config not found');
			});

			await expect(provider.start()).rejects.toThrow();

			expect(provider.getState()).toBe('error');
			expect(provider.getConnectionStatus()).toBe(WhatsAppConnectionStatus.DISCONNECTED);
		});
	});

	describe('onConfigChanged while starting', () => {
		it('should signal restart when config changes during starting state (QR scan)', async () => {
			// Setup: makeWASocket returns a mock that never fires connection=open,
			// so start() resolves while state is still 'starting'
			const mockSocket = {
				ev: {
					on: jest.fn(),
				},
				end: jest.fn(),
			};

			const baileys = await import('@whiskeysockets/baileys');

			(baileys.default as jest.Mock).mockReturnValue(mockSocket);

			await provider.start();

			// After start(), state should be 'starting' (no connection.update fired)
			expect(provider.getState()).toBe('starting');

			// Now change the config (different allowedPhoneNumbers)
			configService.getPluginConfig.mockReturnValue(makeConfig({ allowedPhoneNumbers: '+1234567890' }));

			const result = await provider.onConfigChanged();

			expect(result).toEqual({ restartRequired: true });
		});

		it('should not signal restart when config is unchanged during starting state', async () => {
			const mockSocket = {
				ev: {
					on: jest.fn(),
				},
				end: jest.fn(),
			};

			const baileys = await import('@whiskeysockets/baileys');

			(baileys.default as jest.Mock).mockReturnValue(mockSocket);

			await provider.start();

			expect(provider.getState()).toBe('starting');

			// Config hasn't changed (allowedPhoneNumbers is still null)
			const result = await provider.onConfigChanged();

			expect(result).toEqual({ restartRequired: false });
		});
	});

	describe('a WhatsApp message that arrives again', () => {
		const JID = '420123456789@s.whatsapp.net';

		let ledger: FakeIdempotentConversationService;
		let socketSend: jest.Mock;

		interface IncomingMessage {
			key: { remoteJid: string; id?: string | null };
			message: { conversation: string };
		}

		const makeMessage = (id: string | null, text: string): IncomingMessage => ({
			key: { remoteJid: JID, id },
			message: { conversation: text },
		});

		const handle = (msg: IncomingMessage): Promise<void> =>
			(provider as unknown as { handleMessage(msg: IncomingMessage): Promise<void> }).handleMessage(msg);

		const sentTexts = (): string[] => socketSend.mock.calls.map((call: [string, { text: string }]) => call[1].text);

		beforeEach(() => {
			configService.getPluginConfig.mockReturnValue(makeConfig({ enabled: true }));

			ledger = new FakeIdempotentConversationService();
			socketSend = jest.fn().mockResolvedValue(undefined);

			provider = new WhatsAppBotProvider(
				configService as unknown as ConfigService,
				ledger as unknown as BuddyConversationService,
				suggestionEngine as unknown as SuggestionEngineService,
				managedServiceManager as unknown as ManagedServiceManagerService,
			);

			(provider as unknown as { socket: unknown }).socket = { sendMessage: socketSend, end: jest.fn() };
		});

		it('sends the message under the key of its chat and message id', async () => {
			await handle(makeMessage('3EB0A1', 'Lights on'));

			expect(ledger.sendMessage).toHaveBeenCalledWith(
				'conv-1',
				'Lights on',
				expect.objectContaining({ idempotencyKey: getBuddyPlatformMessageKey('whatsapp', JID, '3EB0A1') }),
			);
			expect(socketSend).toHaveBeenCalledWith(JID, { text: 'Reply to Lights on' });
		});

		it('neither runs nor answers a copy that arrives while the first one runs', async () => {
			const hold = ledger.holdNextSend();
			const first = handle(makeMessage('3EB0A1', 'Lights on'));

			await hold.started;
			await handle(makeMessage('3EB0A1', 'Lights on'));

			expect(socketSend).not.toHaveBeenCalled();

			hold.release();
			await first;

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('neither runs nor answers a copy that arrives after the first one completed', async () => {
			await handle(makeMessage('3EB0A1', 'Lights on'));
			await handle(makeMessage('3EB0A1', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('does not repeat the failure text for a copy of a failed message', async () => {
			ledger.failNextSend();

			await handle(makeMessage('3EB0A1', 'Lights on'));
			await handle(makeMessage('3EB0A1', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toHaveLength(1);
			expect(sentTexts()[0]).toContain('Some actions may already have run');
		});

		it('runs a new message with the same text', async () => {
			await handle(makeMessage('3EB0A1', 'Lights on'));
			await handle(makeMessage('3EB0A2', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on', 'Lights on']);
			expect(sentTexts()).toHaveLength(2);
		});

		it('runs two copies of a first message that arrive together once', async () => {
			await Promise.all([handle(makeMessage('3EB0A1', 'Lights on')), handle(makeMessage('3EB0A1', 'Lights on'))]);

			expect(ledger.create).toHaveBeenCalledTimes(1);
			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('sends the stored reply for a copy when the first delivery failed', async () => {
			socketSend.mockRejectedValueOnce(new Error('WhatsApp down'));

			await handle(makeMessage('3EB0A1', 'Lights on'));

			socketSend.mockClear();

			await handle(makeMessage('3EB0A1', 'Lights on'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);

			// Delivered now, so a further copy sends nothing
			await handle(makeMessage('3EB0A1', 'Lights on'));

			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('does not send the stored reply for a copy while the first one is sending it', async () => {
			let release = (): void => {};

			socketSend.mockImplementationOnce(
				() =>
					new Promise<void>((resolve) => {
						release = resolve;
					}),
			);

			const first = handle(makeMessage('3EB0A1', 'Lights on'));

			await new Promise((resolve) => setImmediate(resolve));
			expect(socketSend).toHaveBeenCalledTimes(1);

			await handle(makeMessage('3EB0A1', 'Lights on'));

			release();
			await first;

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('delivers the new reply of a copy that runs again after its conversation was deleted', async () => {
			await handle(makeMessage('3EB0A1', 'Lights on'));

			// The conversation is gone, so the copy gets a new one and runs as a new message
			ledger.findOne.mockResolvedValueOnce(null);

			await handle(makeMessage('3EB0A1', 'Lights on'));

			expect(ledger.create).toHaveBeenCalledTimes(2);
			expect(ledger.processed).toEqual(['Lights on', 'Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on', 'Reply to Lights on']);
		});

		it('does not answer a known message id that arrives with other text', async () => {
			await handle(makeMessage('3EB0A1', 'Lights on'));
			await handle(makeMessage('3EB0A1', 'Lights off'));

			expect(ledger.processed).toEqual(['Lights on']);
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});

		it('sends a message without an id without a key, as before', async () => {
			await handle(makeMessage(null, 'Lights on'));

			expect(ledger.sendMessage).toHaveBeenCalledWith('conv-1', 'Lights on');
			expect(sentTexts()).toEqual(['Reply to Lights on']);
		});
	});
});
