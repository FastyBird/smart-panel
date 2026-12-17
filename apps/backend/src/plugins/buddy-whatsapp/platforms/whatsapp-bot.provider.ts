import { existsSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';

import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger';
import { EventType } from '../../../modules/buddy/buddy.constants';
import {
	BuddyReplyDeliveryTracker,
	getBuddyPlatformMessageKey,
	getSendFailureReply,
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
import {
	BUDDY_WHATSAPP_PLUGIN_NAME,
	WHATSAPP_AUTH_DIR,
	WHATSAPP_MAX_RECONNECT_ATTEMPTS,
	WHATSAPP_RECONNECT_DELAYS_MS,
	WhatsAppConnectionStatus,
} from '../buddy-whatsapp.constants';
import { BuddyWhatsappConfigModel } from '../models/config.model';

const BUDDY_WHATSAPP_PLATFORM = 'whatsapp';

/**
 * WhatsApp bot provider using Baileys (WhatsApp Web protocol).
 *
 * - Connects via QR code scan (no Meta Business account needed)
 * - Routes incoming text messages through BuddyConversationService
 * - Forwards suggestion notifications to registered phone numbers
 * - Persists authentication state across restarts
 * - Enforces a phone number whitelist for security
 */
@Injectable()
export class WhatsAppBotProvider implements IManagedExtensionService {
	private readonly logger = createExtensionLogger(BUDDY_WHATSAPP_PLUGIN_NAME, 'WhatsAppBotProvider');

	readonly owner = { kind: 'plugin', type: BUDDY_WHATSAPP_PLUGIN_NAME } as const;
	readonly serviceId = 'bot';

	private socket: import('@whiskeysockets/baileys').WASocket | null = null;
	private state: ServiceState = 'stopped';
	private status: WhatsAppConnectionStatus = WhatsAppConnectionStatus.DISCONNECTED;
	private currentQr: string | null = null;
	private reconnecting = false;
	private reconnectAttempts = 0;

	/** In-flight socket close, so overlapping stops await it instead of racing past it. */
	private stopping: Promise<void> | null = null;

	/** Snapshot of the last applied config to detect actual changes */
	private activeConfig: {
		allowedPhoneNumbers: string | null;
	} | null = null;

	/** WhatsApp JID → active buddy conversation ID */
	private readonly jidConversations = new Map<string, string>();

	/** Conversation lookups in flight, so concurrent first messages of one chat resolve to one conversation */
	private readonly conversationLookups = new Map<string, Promise<string>>();

	/** Which stored replies were sent to the chat, so a copy of a message sends an undelivered reply once */
	private readonly replyDeliveries = new BuddyReplyDeliveryTracker();

	/** Registered JIDs that have interacted (for suggestion forwarding) */
	private readonly registeredJids = new Set<string>();

	constructor(
		private readonly configService: ConfigService,
		private readonly conversationService: BuddyConversationService,
		private readonly suggestionEngine: SuggestionEngineService,
		private readonly managedServiceManager: ManagedServiceManagerService,
	) {}

	/**
	 * Start the WhatsApp bot service.
	 * Called by ManagedServiceManagerService when the plugin is enabled.
	 */
	async start(): Promise<void> {
		if (this.state === 'started' || this.state === 'starting') {
			return;
		}

		const config = this.getPluginConfig();

		this.activeConfig = {
			allowedPhoneNumbers: config?.allowedPhoneNumbers ?? null,
		};

		await this.startBot();
	}

	/**
	 * Stop the WhatsApp bot service gracefully.
	 * Called by ManagedServiceManagerService when the plugin is disabled or app shuts down.
	 *
	 * Preserve jidConversations and registeredJids across restarts so users
	 * don't need to re-message after a config change. The maps are in-memory
	 * and will be garbage-collected on full shutdown anyway.
	 */
	async stop(): Promise<void> {
		// Await the close so the manager does not report the service stopped while the socket
		// is still open.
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
	 *
	 * Unlike Discord/Telegram, WhatsApp's start() returns while still in
	 * 'starting' state (before the QR code is scanned and the connection
	 * opens). We must signal restart for the 'starting' state too so the
	 * manager can stop the service if the plugin gets disabled mid-scan.
	 */
	onConfigChanged(): Promise<ConfigChangeResult> {
		if ((this.state !== 'started' && this.state !== 'starting') || !this.activeConfig) {
			return Promise.resolve({ restartRequired: false });
		}

		const config = this.getPluginConfig();

		const newSnapshot = {
			allowedPhoneNumbers: config?.allowedPhoneNumbers ?? null,
		};

		if (this.activeConfig.allowedPhoneNumbers === newSnapshot.allowedPhoneNumbers) {
			return Promise.resolve({ restartRequired: false });
		}

		this.logger.log('Config changed, restart required');

		return Promise.resolve({ restartRequired: true });
	}

	/**
	 * Forward new suggestions to all registered WhatsApp users.
	 */
	@OnEvent(EventType.SUGGESTION_CREATED)
	async onSuggestionCreated(suggestion: BuddySuggestion): Promise<void> {
		if (!this.socket || this.status !== WhatsAppConnectionStatus.CONNECTED) {
			return;
		}

		const config = this.getPluginConfig();

		if (!config?.enabled) {
			return;
		}

		const allowedPhones = this.parseAllowedPhoneNumbers(config.allowedPhoneNumbers);

		for (const jid of this.registeredJids) {
			const phone = jid.split('@')[0];

			if (allowedPhones.size > 0 && !allowedPhones.has(phone)) {
				continue;
			}

			try {
				await this.socket.sendMessage(jid, {
					text: `*${suggestion.title}*\n\n${suggestion.reason}`,
				});
			} catch (error) {
				this.logger.warn(`Failed to send suggestion to ${jid}: ${String(error)}`);
			}
		}
	}

	getConnectionStatus(): WhatsAppConnectionStatus {
		return this.status;
	}

	getCurrentQr(): string | null {
		return this.currentQr;
	}

	isConnected(): boolean {
		return this.status === WhatsAppConnectionStatus.CONNECTED;
	}

	isHealthy(): Promise<boolean> {
		return Promise.resolve(this.state === 'started' && this.isConnected());
	}

	/**
	 * Disconnect and clear authentication state so a new QR code can be generated.
	 *
	 * We intentionally do NOT call `this.socket.logout()` because that tells
	 * WhatsApp servers to invalidate the session. A fresh socket connecting
	 * shortly after would be immediately rejected with a loggedOut status code.
	 * Instead we just close the connection and delete the local auth state —
	 * the old server-side session will expire on its own.
	 */
	async logout(): Promise<void> {
		// Must finish closing before restarting. stopBot sets the state to 'stopping' up front,
		// and the manager's stopService() returns early for that state while startService() does
		// not - so a fire-and-forget close lets a new socket start underneath, and the old close
		// then resolves and overwrites the new connection's status and QR with DISCONNECTED.
		// It would also race the auth directory deletion below.
		await this.stopBot();

		// Clear auth state so a fresh QR code is generated on next start
		const authDir = join(process.cwd(), WHATSAPP_AUTH_DIR);

		if (existsSync(authDir)) {
			rmSync(authDir, { recursive: true, force: true });
		}

		// The service is stopped at this point, so use the manager's manual-start
		// path to keep runtime tracking in sync while opening a fresh QR socket.
		await this.managedServiceManager.startServiceManually(this.owner.kind, this.owner.type, this.serviceId);
	}

	private async startBot(): Promise<void> {
		if (this.socket) {
			return;
		}

		this.state = 'starting';

		try {
			this.status = WhatsAppConnectionStatus.CONNECTING;

			// Dynamic import to avoid Jest ESM parse errors (baileys is ESM-only)
			const {
				default: makeWASocket,
				DisconnectReason,
				fetchLatestBaileysVersion,
				makeCacheableSignalKeyStore,
				useMultiFileAuthState,
			} = await import('@whiskeysockets/baileys');

			const authDir = join(process.cwd(), WHATSAPP_AUTH_DIR);

			if (!existsSync(authDir)) {
				mkdirSync(authDir, { recursive: true });
			}

			const { state, saveCreds } = await useMultiFileAuthState(authDir);
			const { version } = await fetchLatestBaileysVersion();

			const noopLogger = {
				level: 'silent',
				child: () => noopLogger,
				trace: () => {},
				debug: () => {},
				info: () => {},
				warn: () => {},
				error: () => {},
				fatal: () => {},
			};

			this.socket = makeWASocket({
				version,
				auth: {
					creds: state.creds,
					keys: makeCacheableSignalKeyStore(state.keys, noopLogger as never),
				},
				logger: noopLogger as never,
			});

			// Capture a reference so that async event handlers from a stale socket
			// (e.g., after logout → stopBot → startBot) do not clobber the new socket.
			const currentSocket = this.socket;

			currentSocket.ev.on('creds.update', () => void saveCreds());

			currentSocket.ev.on('connection.update', (update) => {
				// Ignore events from a socket that is no longer active
				if (this.socket !== currentSocket) {
					this.logger.debug('Ignoring connection.update from stale socket');

					return;
				}

				const { connection, lastDisconnect, qr } = update;

				if (qr) {
					this.currentQr = qr;
					this.status = WhatsAppConnectionStatus.QR_READY;
					this.logger.log('WhatsApp QR code ready — scan with your phone');
				}

				if (connection === 'open') {
					this.currentQr = null;
					this.status = WhatsAppConnectionStatus.CONNECTED;
					this.state = 'started';
					this.reconnecting = false;
					this.reconnectAttempts = 0;
					this.logger.log('WhatsApp bot connected');
				}

				if (connection === 'close') {
					this.currentQr = null;

					const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode;

					this.logger.log(`WhatsApp connection closed (statusCode=${statusCode}, reconnecting=${this.reconnecting})`);

					this.socket = null;

					if (this.reconnecting) {
						// Intentional disconnect (stopBot was called) — do not auto-reconnect
						this.status = WhatsAppConnectionStatus.DISCONNECTED;
						this.state = 'stopped';
					} else {
						// Unexpected disconnect — clear auth state and reconnect with backoff
						const authDir = join(process.cwd(), WHATSAPP_AUTH_DIR);

						if (statusCode === Number(DisconnectReason.loggedOut) && existsSync(authDir)) {
							this.logger.log('Clearing auth state after loggedOut disconnect');
							rmSync(authDir, { recursive: true, force: true });
						}

						if (this.reconnectAttempts >= WHATSAPP_MAX_RECONNECT_ATTEMPTS) {
							this.logger.error(
								`WhatsApp reconnect limit reached (${WHATSAPP_MAX_RECONNECT_ATTEMPTS} attempts), giving up`,
							);
							this.status = WhatsAppConnectionStatus.DISCONNECTED;
							this.state = 'error';

							return;
						}

						const delayIndex = Math.min(this.reconnectAttempts, WHATSAPP_RECONNECT_DELAYS_MS.length - 1);
						const delay = WHATSAPP_RECONNECT_DELAYS_MS[delayIndex];

						this.reconnectAttempts++;
						this.state = 'starting';
						this.status = WhatsAppConnectionStatus.CONNECTING;
						this.reconnecting = true;
						this.logger.log(
							`WhatsApp reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${WHATSAPP_MAX_RECONNECT_ATTEMPTS})...`,
						);

						setTimeout(() => {
							// Only reconnect if stopBot hasn't been called in the meantime
							if (this.reconnecting && this.socket === null) {
								void this.startBot();
							}
						}, delay);
					}
				}
			});

			currentSocket.ev.on('messages.upsert', ({ messages }) => {
				// Ignore events from a stale socket
				if (this.socket !== currentSocket) {
					return;
				}

				for (const msg of messages) {
					if (msg.key.fromMe || !msg.message) {
						continue;
					}

					void this.handleMessage(msg);
				}
			});
		} catch (error) {
			this.logger.error(`Failed to start WhatsApp bot: ${String(error)}`);
			this.socket = null;
			this.status = WhatsAppConnectionStatus.DISCONNECTED;
			this.state = 'error';

			throw error;
		}
	}

	/**
	 * Close the socket, at most once at a time.
	 *
	 * A detached socket is not proof that shutdown finished: the webhook exposes logout publicly,
	 * so a second call can arrive while `end()` is still pending. If that call saw only
	 * `this.socket === null` it would skip the close and report 'stopped' straight away, and the
	 * manager accepts a start from there - so a new socket could come up before the first close
	 * resolved, and the first continuation would then overwrite its state and delete its auth
	 * directory. Overlapping callers therefore await the same in-flight close.
	 */
	private async stopBot(): Promise<void> {
		if (this.stopping !== null) {
			return this.stopping;
		}

		const stopping = (async (): Promise<void> => {
			this.state = 'stopping';
			this.reconnecting = false;
			this.reconnectAttempts = 0;

			const socket = this.socket;

			this.socket = null;

			if (socket) {
				// baileys 7.0.0-rc12 made end() async. A rejected close is not worth failing
				// shutdown over, but it must be caught - an unhandled rejection would take the
				// process down.
				try {
					await socket.end(undefined);
				} catch (error) {
					this.logger.warn(`Closing the WhatsApp socket failed: ${String(error)}`);
				}
			}

			this.status = WhatsAppConnectionStatus.DISCONNECTED;
			this.currentQr = null;
			this.state = 'stopped';
		})();

		this.stopping = stopping;

		try {
			await stopping;
		} finally {
			this.stopping = null;
		}
	}

	/**
	 * Handle an incoming WhatsApp message. The server sends a message again when it missed the receipt, for example
	 * after a reconnect: a copy reuses the idempotency key of the first one, so it never runs twice and gets no reply.
	 */
	private async handleMessage(msg: {
		key: { remoteJid?: string | null; id?: string | null };
		message?: object | null;
	}): Promise<void> {
		const jid = msg.key.remoteJid;

		if (!jid || jid.endsWith('@g.us') || jid.endsWith('@broadcast') || jid === 'status@broadcast') {
			// Ignore group messages, broadcasts, and status updates
			return;
		}

		const config = this.getPluginConfig();

		if (!config?.enabled) {
			return;
		}

		// Extract text from various message types
		const text = this.extractText(msg.message);

		if (!text) {
			return;
		}

		const phone = jid.split('@')[0];
		const allowedPhones = this.parseAllowedPhoneNumbers(config.allowedPhoneNumbers);

		if (allowedPhones.size > 0 && !allowedPhones.has(phone)) {
			this.logger.debug(`Rejected message from unauthorized WhatsApp number ${phone}`);

			return;
		}

		this.registeredJids.add(jid);

		try {
			const conversationId = await this.getOrCreateConversation(jid, phone);

			if (!msg.key.id) {
				// Baileys always sets the id. Without one the message cannot be recognised again, so it is sent as before.
				this.logger.debug(`WhatsApp message from ${phone} has no id, sending it without an idempotency key`);

				const response = await this.conversationService.sendMessage(conversationId, text);

				await this.socket?.sendMessage(jid, { text: response.content });

				return;
			}

			// The sender's client chooses the id, so the chat is part of the key
			const key = getBuddyPlatformMessageKey(BUDDY_WHATSAPP_PLATFORM, jid, msg.key.id);
			const result = await sendBuddyPlatformMessage(this.conversationService, conversationId, text, key);

			if (result.reply === null) {
				// Its first delivery is still running, or has already sent the failure text
				this.logger.debug(`Ignoring a repeated WhatsApp message from ${phone}, repeat=${result.repeat}`);

				return;
			}

			const reply = result.reply.content;
			// By the stored reply, not the platform key: a copy that runs again as a new message (its conversation
			// was deleted, or its key expired) has a new reply that an earlier delivery must not suppress
			const sent = await this.replyDeliveries.deliver(result.reply.id, async () => {
				// Without a socket nothing is sent: a copy after the reconnect may send it
				if (!this.socket) {
					throw new Error('WhatsApp is not connected');
				}

				await this.socket.sendMessage(jid, { text: reply });
			});

			if (!sent) {
				this.logger.debug(`Reply to a repeated WhatsApp message from ${phone} was already sent`);
			}
		} catch (error) {
			this.logger.error(`Error processing WhatsApp message from ${phone}: ${String(error)}`);

			try {
				await this.socket?.sendMessage(jid, {
					text: getSendFailureReply(error),
				});
			} catch {
				// Ignore send failure for error message
			}
		}
	}

	private extractText(message?: object | null): string | null {
		if (!message) {
			return null;
		}

		const msg = message as Record<string, unknown>;

		// Plain text message
		if (typeof msg.conversation === 'string') {
			return msg.conversation.trim() || null;
		}

		// Extended text message (e.g., replies, links)
		const ext = msg.extendedTextMessage as { text?: string } | undefined;

		if (ext?.text) {
			return ext.text.trim() || null;
		}

		return null;
	}

	private getOrCreateConversation(jid: string, phone: string): Promise<string> {
		return runSingleFlight(this.conversationLookups, jid, () => this.findOrCreateConversation(jid, phone));
	}

	private async findOrCreateConversation(jid: string, phone: string): Promise<string> {
		const existingId = this.jidConversations.get(jid);

		if (existingId) {
			const conversation = await this.conversationService.findOne(existingId);

			if (conversation) {
				return existingId;
			}
		}

		const conversation = await this.conversationService.create(`WhatsApp (${phone})`);

		this.jidConversations.set(jid, conversation.id);

		return conversation.id;
	}

	/**
	 * Parse comma-separated phone numbers into a Set.
	 */
	private parseAllowedPhoneNumbers(raw?: string | null): Set<string> {
		const phones = new Set<string>();

		if (!raw || raw.trim() === '') {
			return phones;
		}

		for (const part of raw.split(',')) {
			const trimmed = part.trim();

			if (trimmed.length > 0) {
				// Strip leading '+' so entries match WhatsApp's JID format (no '+' prefix)
				phones.add(trimmed.replace(/^\+/, ''));
			}
		}

		return phones;
	}

	private getPluginConfig(): BuddyWhatsappConfigModel | null {
		try {
			return this.configService.getPluginConfig<BuddyWhatsappConfigModel>(BUDDY_WHATSAPP_PLUGIN_NAME);
		} catch {
			return null;
		}
	}
}
