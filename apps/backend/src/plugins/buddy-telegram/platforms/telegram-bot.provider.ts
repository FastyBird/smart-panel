import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';

import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { EventType } from '../../../modules/buddy/buddy.constants';
import { BuddySuggestionNotFoundException } from '../../../modules/buddy/buddy.exceptions';
import {
	BuddyReplyDeliveryTracker,
	getBuddyPlatformMessageKey,
	getSendFailureReply,
	getSuggestionFeedbackReply,
	runSingleFlight,
	sendBuddyPlatformMessage,
} from '../../../modules/buddy/buddy.utils';
import { BuddyConversationService } from '../../../modules/buddy/services/buddy-conversation.service';
import { BuddySuggestion, SuggestionEngineService } from '../../../modules/buddy/services/suggestion-engine.service';
import { ConfigService } from '../../../modules/config/services/config.service';
import {
	ConfigChangeResult,
	IManagedExtensionService,
	ServiceState,
} from '../../../modules/extensions/services/managed-extension-service.interface';
import { ManagedServiceManagerService } from '../../../modules/extensions/services/managed-service-manager.service';
import { SuggestionFeedback } from '../../../modules/spaces/spaces.constants';
import {
	BUDDY_TELEGRAM_PLUGIN_NAME,
	TELEGRAM_CONNECT_TIMEOUT_MS,
	TELEGRAM_MAX_MESSAGE_LENGTH,
	TELEGRAM_MAX_PENDING_PER_CHAT,
	TELEGRAM_MAX_PENDING_TOTAL,
	TELEGRAM_RETRY_DELAYS_MS,
	TELEGRAM_STOP_TIMEOUT_MS,
} from '../buddy-telegram.constants';
import { BuddyTelegramConfigModel } from '../models/config.model';

const BUDDY_TELEGRAM_PLATFORM = 'telegram';

const BUSY_REPLY = '⏳ I am still answering your earlier messages. Please send this one again in a moment.';

type TelegrafApiSignal = NonNullable<Parameters<Telegraf['telegram']['callApi']>[2]>['signal'];

/** How many text messages one started bot has accepted and not finished yet, per chat and in total. */
interface TelegramMessageQueue {
	pending: Map<number, number>;
	total: number;
}

/** A message that may no longer be sent: the user lost access, or the bot now runs with another token. */
class SendWithdrawnError extends Error {}

/** The part of Telegraf's text message context the handler uses. */
interface TelegramTextContext {
	from: { id: number };
	chat: { id: number };
	botInfo: { id: number };
	message: { message_id: number; text: string };
	reply(text: string): Promise<unknown>;
}

/**
 * Telegram bot provider that bridges Telegram messages to buddy conversations.
 *
 * - Routes incoming Telegram text messages through BuddyConversationService
 * - Forwards suggestion notifications to registered Telegram users with inline keyboards
 * - Maps inline keyboard callbacks to suggestion feedback (accept/dismiss)
 * - Uses long polling (works behind NAT, no webhook setup needed)
 * - Enforces a user whitelist for security
 */
@Injectable()
export class TelegramBotProvider implements IManagedExtensionService {
	private readonly logger = createExtensionLogger(BUDDY_TELEGRAM_PLUGIN_NAME, 'TelegramBotProvider');

	readonly owner = { kind: 'plugin', type: BUDDY_TELEGRAM_PLUGIN_NAME } as const;
	readonly serviceId = 'bot';

	private bot: Telegraf | null = null;
	private state: ServiceState = 'stopped';

	/** Settles when the polling loop of the running bot has ended; never rejects */
	private polling: Promise<void> | null = null;

	/** Aborts the requests of the connection in progress */
	private connectAbort: AbortController | null = null;

	/** Snapshot of the last applied config to detect actual changes */
	private activeConfig: { botToken: string | null; allowedUserIds: string | null } | null = null;

	/** Telegram user ID → active buddy conversation ID */
	private readonly userConversations = new Map<number, string>();

	/** Conversation lookups in flight, so concurrent first messages of one chat resolve to one conversation */
	private readonly conversationLookups = new Map<string, Promise<string>>();

	/** Which stored replies were sent to the chat, so a copy of a message sends an undelivered reply once */
	private readonly replyDeliveries = new BuddyReplyDeliveryTracker();

	/** Registered Telegram chat ID → user ID for suggestion forwarding (populated on first message from allowed user) */
	private readonly registeredChats = new Map<number, number>();

	/** Last message task of each chat. Kept across restarts of the same bot, so a chat's messages stay in order */
	private chatTasks = new Map<number, Promise<void>>();

	/** The bot that registeredChats and chatTasks belong to: another bot has chats of its own */
	private lastBotId: number | null = null;

	constructor(
		private readonly configService: ConfigService,
		private readonly conversationService: BuddyConversationService,
		private readonly suggestionEngine: SuggestionEngineService,
		private readonly managedServiceManager: ManagedServiceManagerService,
	) {}

	/**
	 * Start the Telegram bot service.
	 * Called by ManagedServiceManagerService when the plugin is enabled.
	 */
	async start(): Promise<void> {
		if (this.state === 'started' || this.state === 'starting') {
			return;
		}

		this.state = 'starting';

		let tokenReplaced = true;

		// Again when the token was changed or cleared while the bot was connecting, unless the service was stopped
		while (tokenReplaced && this.state === 'starting') {
			const config = this.getPluginConfig();

			this.activeConfig = {
				botToken: config?.botToken ?? null,
				allowedUserIds: config?.allowedUserIds ?? null,
			};

			if (!config?.botToken) {
				this.state = 'stopped';

				throw new Error('Telegram bot token is not configured');
			}

			tokenReplaced = await this.startBot(config.botToken);
		}
	}

	/**
	 * Stop the Telegram bot service gracefully.
	 * Called by ManagedServiceManagerService when the plugin is disabled or app shuts down.
	 *
	 * Preserve registeredChats and userConversations across restarts so users
	 * don't need to re-message after a config change. The maps are in-memory
	 * and will be garbage-collected on full shutdown anyway.
	 */
	async stop(): Promise<void> {
		await this.stopBot();
	}

	/**
	 * Get the current service state.
	 */
	getState(): ServiceState {
		return this.state;
	}

	/**
	 * Handle configuration changes.
	 * Called by ManagedServiceManagerService when config updates occur.
	 */
	onConfigChanged(): Promise<ConfigChangeResult> {
		if (this.state !== 'started' || !this.activeConfig) {
			return Promise.resolve({ restartRequired: false });
		}

		const config = this.getPluginConfig();

		const newSnapshot = {
			botToken: config?.botToken ?? null,
			allowedUserIds: config?.allowedUserIds ?? null,
		};

		if (
			this.activeConfig.botToken === newSnapshot.botToken &&
			this.activeConfig.allowedUserIds === newSnapshot.allowedUserIds
		) {
			return Promise.resolve({ restartRequired: false });
		}

		this.logger.log('Config changed, restart required');

		return Promise.resolve({ restartRequired: true });
	}

	/**
	 * Forward new suggestions to all registered Telegram users with inline keyboard buttons.
	 * Only sends to users still on the current whitelist.
	 */
	@OnEvent(EventType.SUGGESTION_CREATED)
	async onSuggestionCreated(suggestion: BuddySuggestion): Promise<void> {
		if (!this.bot || this.state !== 'started') {
			return;
		}

		const token = this.bot.telegram.token;
		const text = `💡 *${this.escapeMarkdown(suggestion.title)}*\n\n${this.escapeMarkdown(suggestion.reason)}`;

		for (const [chatId, userId] of this.registeredChats) {
			// Read for every send: the list may change while an earlier chat is served
			const assertAllowed = (): void => {
				this.assertSendAllowed(token, userId);

				// With an allow-list only private chats, whose id is the user's: anyone in a group could read the suggestion
				if (this.getAllowedUserIds() !== null && chatId !== userId) {
					throw new SendWithdrawnError('the chat is not private');
				}
			};

			try {
				await this.sendWithRetry(chatId, text, assertAllowed, {
					parse_mode: 'MarkdownV2',
					reply_markup: {
						inline_keyboard: [
							[
								{ text: '✅ Accept', callback_data: `suggestion:accept:${suggestion.id}` },
								{ text: '❌ Dismiss', callback_data: `suggestion:dismiss:${suggestion.id}` },
							],
						],
					},
				});
			} catch (error) {
				if (error instanceof SendWithdrawnError) {
					this.logger.debug(`Did not send a suggestion to chat ${chatId}: ${error.message}`);

					continue;
				}

				this.logger.warn(`Failed to send suggestion to chat ${chatId}: ${String(error)}`);
			}
		}
	}

	isRunning(): boolean {
		return this.state === 'started';
	}

	isHealthy(): Promise<boolean> {
		return Promise.resolve(this.state === 'started' && this.bot !== null);
	}

	/**
	 * Connect a bot and start polling. Returns true when it gave up because the token was replaced meanwhile.
	 */
	private async startBot(token: string): Promise<boolean> {
		const bot = new Telegraf(token);
		const queue: TelegramMessageQueue = { pending: new Map(), total: 0 };

		this.bot = bot;

		try {
			// Telegraf's default handler prints the whole update, message text included, and rethrows, which ends polling
			bot.catch((error, ctx) => {
				this.logger.error(`Error handling Telegram update ${ctx.update.update_id}: ${this.describeError(error)}`);
			});

			// /start command — must be registered before the generic text handler
			// so that Telegraf matches `/start` as a command rather than plain text.
			bot.command('start', async (ctx) => {
				const userId = ctx.from.id;

				if (!this.isUserAllowed(userId)) {
					await ctx.reply('⛔ You are not authorized to use this bot.');

					return;
				}

				this.registeredChats.set(ctx.chat.id, userId);

				await ctx.reply(
					"👋 Hello! I'm your Smart Panel buddy.\n\n" +
						'Send me a message to ask about your home, devices, or to control your smart home.\n\n' +
						"I'll also send you alerts and suggestions here.",
				);
			});

			// Text message handler. Not awaited: Telegraf fetches no further updates until the handlers of a batch
			// settle, and gives up on a handler after 90 s, while a reply may take longer.
			bot.on(message('text'), async (ctx) => {
				// Before it is queued, so a user without access cannot fill the queue
				if (await this.rejectUnauthorized(ctx)) {
					return;
				}

				await this.enqueueTextMessage(bot, queue, ctx);
			});

			// Inline keyboard callback handler (suggestion feedback)
			bot.on('callback_query', async (ctx) => {
				const userId = ctx.from.id;

				if (!this.isUserAllowed(userId)) {
					this.logger.debug(`Rejected callback from unauthorized Telegram user ${userId}`);
					await ctx.answerCbQuery('⛔ Not authorized');

					return;
				}

				const data = 'data' in ctx.callbackQuery ? ctx.callbackQuery.data : undefined;

				if (!data) {
					await ctx.answerCbQuery();

					return;
				}

				const match = /^suggestion:(accept|dismiss):(.+)$/.exec(data);

				if (!match) {
					await ctx.answerCbQuery('Unknown action');

					return;
				}

				const [, action, suggestionId] = match;
				const feedback = action === 'accept' ? SuggestionFeedback.APPLIED : SuggestionFeedback.DISMISSED;

				// Answered at once, because a callback query expires while recording may wait for other suggestion work. It
				// can be answered only once, so the result goes to the chat. Not awaited, so the feedback is recorded right
				// after the access check above.
				void ctx.answerCbQuery().catch((error: unknown) => {
					this.logger.warn(`Failed to acknowledge a Telegram button: ${this.describeError(error)}`);
				});

				let reply = 'Suggestion not found or expired';

				try {
					const result = await this.suggestionEngine.recordFeedback(suggestionId, feedback);

					reply = getSuggestionFeedbackReply(feedback, result);

					if (!result.success) {
						// The suggestion is still active, so its buttons stay
						await ctx.reply(reply);

						return;
					}
				} catch (error) {
					if (!(error instanceof BuddySuggestionNotFoundException)) {
						this.logger.error(`Failed to record suggestion feedback: ${this.describeError(error)}`);
						// The buttons stay, so the user can try again
						await ctx.reply('Sorry, I could not save your answer. Please try again.');

						return;
					}
				}

				// Update the message to remove inline keyboard — failure here is non-critical
				if (ctx.callbackQuery.message) {
					await ctx.editMessageReplyMarkup({ inline_keyboard: [] }).catch((error: unknown) => {
						this.logger.warn(`Failed to remove buttons from a Telegram suggestion: ${this.describeError(error)}`);
					});
				}

				await ctx.reply(reply);
			});

			await this.connect(bot);

			if (this.bot !== bot) {
				// Stopped while connecting
				return false;
			}

			if (this.isTokenReplaced(token)) {
				this.bot = null;

				return true;
			}

			if (this.lastBotId !== bot.botInfo?.id) {
				this.registeredChats.clear();
				this.chatTasks = new Map();
				this.lastBotId = bot.botInfo?.id ?? null;
			}

			// `launch()` settles only when polling ends, so it cannot tell that the bot has started. It runs the same
			// steps as connect() and then this method, which Telegraf's typings mark as private.
			this.polling = (bot as unknown as { startPolling(): Promise<void> }).startPolling().then(
				() => this.onPollingEnded(bot),
				(error: unknown) => this.onPollingEnded(bot, error),
			);
			this.state = 'started';

			this.logger.log('Telegram bot started (long polling)');

			return false;
		} catch (error) {
			if (this.bot !== bot) {
				return false;
			}

			if (this.isTokenReplaced(token)) {
				this.bot = null;

				return true;
			}

			this.logger.error(`Failed to start Telegram bot: ${String(error)}`);
			this.bot = null;
			this.state = 'error';

			throw error;
		}
	}

	/**
	 * Whether the token was changed or cleared while the bot was connecting. The service manager waits for a starting service
	 * only for a while and then skips the config change, so the start has to notice it itself.
	 */
	private isTokenReplaced(token: string): boolean {
		const config = this.getPluginConfig();

		// Null when the config could not be read, which says nothing about the token
		if (config === null || config.botToken === token) {
			return false;
		}

		this.logger.log('Bot token changed while connecting');

		return true;
	}

	/**
	 * Check the token and switch the bot to long polling, dropping the updates that arrived while it was off.
	 */
	private async connect(bot: Telegraf): Promise<void> {
		// Aborted on a timeout or a stop, so a late deleteWebhook cannot drop updates meant for a newer bot
		const abort = new AbortController();
		// Telegraf types the signal with the abort-controller polyfill, which Node's own signal satisfies at runtime
		const signal = abort.signal as unknown as TelegrafApiSignal;

		this.connectAbort = abort;

		const connecting = (async () => {
			bot.botInfo = await bot.telegram.callApi('getMe', {}, { signal });

			// Stopped or timed out meanwhile: a newer bot may be polling, and its updates must not be dropped
			if (this.bot !== bot) {
				return;
			}

			await bot.telegram.callApi('deleteWebhook', { drop_pending_updates: true }, { signal });
		})();

		try {
			if (!(await this.settlesWithin(connecting, TELEGRAM_CONNECT_TIMEOUT_MS))) {
				abort.abort();

				throw new Error('Connecting to Telegram timed out');
			}
		} finally {
			if (this.connectAbort === abort) {
				this.connectAbort = null;
			}
		}
	}

	/**
	 * Polling ends by itself only on an error Telegraf does not retry, such as a revoked token or a second poller.
	 */
	private onPollingEnded(bot: Telegraf, error?: unknown): void {
		if (this.bot !== bot) {
			return;
		}

		const failure = `Telegram bot stopped receiving messages: ${error === undefined ? 'polling ended' : this.describeError(error)}`;

		this.logger.error(failure);
		this.bot = null;
		this.polling = null;
		this.state = 'error';

		this.managedServiceManager.reportServiceFailure(this, failure).catch((reportError: unknown) => {
			this.logger.error(`Failed to report the stopped Telegram bot: ${this.describeError(reportError)}`);
		});
	}

	/**
	 * Tell a user who is not on the allow-list that they have no access. Returns whether the user was rejected.
	 */
	private async rejectUnauthorized(ctx: TelegramTextContext): Promise<boolean> {
		const userId = ctx.from.id;

		if (this.isUserAllowed(userId)) {
			return false;
		}

		this.logger.debug(`Rejected message from unauthorized Telegram user ${userId}`);
		await ctx.reply('⛔ You are not authorized to use this bot.');

		return true;
	}

	/**
	 * Answer a text message in the background, after the earlier messages of the same chat. When too many messages
	 * wait already, the user is asked to send it again later.
	 */
	private async enqueueTextMessage(
		bot: Telegraf,
		queue: TelegramMessageQueue,
		ctx: TelegramTextContext,
	): Promise<void> {
		const chatId = ctx.chat.id;
		const pending = queue.pending.get(chatId) ?? 0;

		if (pending >= TELEGRAM_MAX_PENDING_PER_CHAT || queue.total >= TELEGRAM_MAX_PENDING_TOTAL) {
			this.logger.warn(`Refused a Telegram message in chat ${chatId}, too many messages are waiting`);
			await ctx.reply(BUSY_REPLY);

			return;
		}

		queue.pending.set(chatId, pending + 1);
		queue.total++;

		const chatTasks = this.chatTasks;
		const previous = chatTasks.get(chatId) ?? Promise.resolve();

		const task: Promise<void> = previous
			.then(async () => {
				if (this.bot !== bot) {
					this.logger.warn(`Dropped a waiting Telegram message in chat ${chatId}, the bot was stopped`);

					return;
				}

				await this.handleTextMessage(ctx);
			})
			.catch((error: unknown) => {
				this.logger.error(`Failed to answer a Telegram message in chat ${chatId}: ${this.describeError(error)}`);
			})
			.finally(() => {
				const left = (queue.pending.get(chatId) ?? 1) - 1;

				if (left > 0) {
					queue.pending.set(chatId, left);
				} else {
					queue.pending.delete(chatId);
				}

				queue.total--;

				if (chatTasks.get(chatId) === task) {
					chatTasks.delete(chatId);
				}
			});

		chatTasks.set(chatId, task);
	}

	/**
	 * Handle a Telegram text message. A message that arrives again (same bot, chat and message id) reuses its
	 * idempotency key, so it never runs twice and gets no second reply.
	 */
	private async handleTextMessage(ctx: TelegramTextContext): Promise<void> {
		const userId = ctx.from.id;

		// Again here, access may have been withdrawn while the message waited
		if (await this.rejectUnauthorized(ctx)) {
			return;
		}

		// Register chat for suggestion forwarding
		this.registeredChats.set(ctx.chat.id, userId);

		const chatId = ctx.chat.id;
		// The reply goes out only through a bot with the token this message came in on
		const token = this.bot?.telegram.token;
		// message_id is unique only within one chat of one bot, and a private chat id is the same for every bot
		const key = getBuddyPlatformMessageKey(BUDDY_TELEGRAM_PLATFORM, ctx.botInfo.id, chatId, ctx.message.message_id);

		try {
			const conversationId = await this.getOrCreateConversation(userId);
			const result = await sendBuddyPlatformMessage(this.conversationService, conversationId, ctx.message.text, key);

			if (result.reply === null) {
				// Its first delivery is still running, or has already sent the failure text
				this.logger.debug(`Ignoring a repeated Telegram message in chat ${chatId}, repeat=${result.repeat}`);

				return;
			}

			const reply = result.reply.content;
			// By the stored reply, not the platform key: a copy that runs again as a new message (its conversation
			// was deleted, or its key expired) has a new reply that an earlier delivery must not suppress
			const sent = await this.replyDeliveries.deliver(result.reply.id, async () => {
				for (const chunk of this.splitMessage(reply)) {
					await this.sendWithRetry(chatId, chunk, () => this.assertSendAllowed(token, userId));
				}
			});

			if (!sent) {
				this.logger.debug(`Reply to a repeated Telegram message in chat ${chatId} was already sent`);
			}
		} catch (error) {
			if (error instanceof SendWithdrawnError) {
				this.logger.warn(`Did not send a Telegram reply to chat ${chatId}: ${error.message}`);

				return;
			}

			this.logger.error(`Error processing Telegram message: ${String(error)}`);
			await ctx.reply(getSendFailureReply(error));
		}
	}

	/**
	 * Checked right before each attempt to send, because producing a reply can take minutes, and a config change
	 * meanwhile can withdraw the user's access or switch the bot to another token.
	 */
	private assertSendAllowed(token: string | undefined, userId: number): void {
		if (this.bot !== null && this.bot.telegram.token !== token) {
			throw new SendWithdrawnError('the bot now runs with another token');
		}

		if (!this.isUserAllowed(userId)) {
			throw new SendWithdrawnError('the user no longer has access');
		}
	}

	private async stopBot(): Promise<void> {
		const bot = this.bot;
		const polling = this.polling;

		this.bot = null;
		this.polling = null;
		this.connectAbort?.abort();
		this.connectAbort = null;

		if (!bot) {
			this.state = 'stopped';

			return;
		}

		// Without polling the bot is still connecting, and startBot() gives up once it sees it was replaced
		if (polling !== null) {
			this.state = 'stopping';
			bot.stop('reconfigure');

			if (!(await this.settlesWithin(polling, TELEGRAM_STOP_TIMEOUT_MS))) {
				this.logger.warn('Telegram polling did not end in time, continuing without waiting for it');
			}
		}

		this.state = 'stopped';
		this.logger.log('Telegram bot stopped');
	}

	/**
	 * Get the active conversation for a Telegram user, or create a new one.
	 */
	private getOrCreateConversation(telegramUserId: number): Promise<string> {
		return runSingleFlight(this.conversationLookups, String(telegramUserId), () =>
			this.findOrCreateConversation(telegramUserId),
		);
	}

	private async findOrCreateConversation(telegramUserId: number): Promise<string> {
		const existingId = this.userConversations.get(telegramUserId);

		if (existingId) {
			const conversation = await this.conversationService.findOne(existingId);

			if (conversation) {
				return existingId;
			}
		}

		// Create a new conversation for this Telegram user
		const conversation = await this.conversationService.create(`Telegram (user ${telegramUserId})`);

		this.userConversations.set(telegramUserId, conversation.id);

		return conversation.id;
	}

	/**
	 * The user IDs on the allow-list, or null when none is set and everyone has access. A list without any valid ID
	 * or a config that cannot be read gives an empty set, which locks everyone out instead of letting everyone in.
	 */
	private getAllowedUserIds(): Set<number> | null {
		const config = this.getPluginConfig();
		const ids = new Set<number>();

		if (config === null) {
			return ids;
		}

		const raw = config.allowedUserIds;

		if (!raw || raw.trim() === '') {
			return null;
		}

		for (const part of raw.split(',')) {
			const trimmed = part.trim();
			const num = Number(trimmed);

			if (!Number.isNaN(num) && Number.isInteger(num) && num > 0) {
				ids.add(num);
			}
		}

		return ids;
	}

	private isUserAllowed(userId: number): boolean {
		return this.getAllowedUserIds()?.has(userId) ?? true;
	}

	/**
	 * Send a Telegram message with retry and exponential backoff. `assertAllowed` throws when the message may no longer
	 * be sent, and is asked before every attempt.
	 */
	private async sendWithRetry(
		chatId: number,
		text: string,
		assertAllowed: () => void,
		extra?: Record<string, unknown>,
	): Promise<void> {
		for (let attempt = 0; attempt <= TELEGRAM_RETRY_DELAYS_MS.length; attempt++) {
			// Thrown, so a reply cut short by a stop does not count as delivered
			if (!this.bot) {
				throw new Error('Telegram bot is not running');
			}

			assertAllowed();

			try {
				await this.bot.telegram.sendMessage(chatId, text, extra);

				return;
			} catch (error) {
				if (attempt < TELEGRAM_RETRY_DELAYS_MS.length) {
					const delay = TELEGRAM_RETRY_DELAYS_MS[attempt];

					this.logger.warn(`Telegram send failed (attempt ${attempt + 1}), retrying in ${delay}ms: ${String(error)}`);
					await this.sleep(delay);
				} else {
					throw error;
				}
			}
		}
	}

	/**
	 * Split a message into chunks that fit Telegram's character limit.
	 */
	private splitMessage(text: string): string[] {
		if (text.length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
			return [text];
		}

		const chunks: string[] = [];
		let remaining = text;

		while (remaining.length > 0) {
			if (remaining.length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
				chunks.push(remaining);
				break;
			}

			// Try to split at a newline
			let splitIndex = remaining.lastIndexOf('\n', TELEGRAM_MAX_MESSAGE_LENGTH);

			if (splitIndex <= 0) {
				// Fall back to splitting at a space
				splitIndex = remaining.lastIndexOf(' ', TELEGRAM_MAX_MESSAGE_LENGTH);
			}

			if (splitIndex <= 0) {
				// Last resort: hard split
				splitIndex = TELEGRAM_MAX_MESSAGE_LENGTH;
			}

			chunks.push(remaining.slice(0, splitIndex));
			remaining = remaining.slice(splitIndex).trimStart();
		}

		return chunks;
	}

	/**
	 * Escape special characters for Telegram MarkdownV2 format.
	 */
	private escapeMarkdown(text: string): string {
		return text.replace(/([_*[\]()~`>#+\-=|{}.!\\])/g, '\\$1');
	}

	/**
	 * Whether the task settles in the given time. Rejects when the task does.
	 */
	private async settlesWithin(task: Promise<void>, ms: number): Promise<boolean> {
		let timer: NodeJS.Timeout | undefined;

		try {
			return await Promise.race([
				task.then(() => true),
				new Promise<boolean>((resolve) => {
					timer = setTimeout(() => resolve(false), ms);
				}),
			]);
		} finally {
			clearTimeout(timer);
		}
	}

	private describeError(error: unknown): string {
		return error instanceof Error ? error.message : 'unknown error';
	}

	private sleep(ms: number): Promise<void> {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}

	private getPluginConfig(): BuddyTelegramConfigModel | null {
		try {
			return this.configService.getPluginConfig<BuddyTelegramConfigModel>(BUDDY_TELEGRAM_PLUGIN_NAME);
		} catch {
			return null;
		}
	}
}
