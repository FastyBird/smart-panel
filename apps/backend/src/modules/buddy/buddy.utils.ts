import { v5 as uuidv5 } from 'uuid';

import { ConfigService } from '../config/services/config.service';
import { SuggestionFeedback } from '../spaces/spaces.constants';
import { getConfigTimezone as getHouseTimezone } from '../system/utils/timezone.utils';

import { BUDDY_MESSAGE_REQUEST_TTL_MS, BUDDY_PLATFORM_MESSAGE_KEY_NAMESPACE } from './buddy.constants';
import {
	BuddyIdempotencyKeyReusedException,
	BuddyMessageRequestFailedException,
	BuddyProviderTimeoutException,
	BuddySttProviderTimeoutException,
	BuddyTtsProviderTimeoutException,
} from './buddy.exceptions';
import type { BuddyMessageEntity } from './entities/buddy-message.entity';
import type { BuddyConversationService } from './services/buddy-conversation.service';
import type { SuggestionFeedbackResult } from './services/suggestion-engine.service';

/** Preserve Buddy's best-effort pattern timezone without weakening scheduled activation. */
export function getConfigTimezone(configService: ConfigService): string {
	try {
		return getHouseTimezone(configService);
	} catch {
		return Intl.DateTimeFormat().resolvedOptions().timeZone;
	}
}

/**
 * Race a promise against a timeout. If the timeout fires first, abort the
 * controller (if provided) and throw the supplied exception.
 * The timer is always cleaned up (no leaked handles).
 *
 * @param controller Optional AbortController — aborted on timeout so the
 *   underlying provider can cancel in-flight HTTP requests / processing.
 */
export async function withServiceTimeout<T>(
	promise: Promise<T>,
	timeoutMs: number,
	exception: BuddyProviderTimeoutException | BuddySttProviderTimeoutException | BuddyTtsProviderTimeoutException,
	controller?: AbortController,
): Promise<T> {
	let timer: NodeJS.Timeout | undefined;

	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			controller?.abort();
			reject(exception);
		}, timeoutMs);
	});

	try {
		return await Promise.race([promise, timeout]);
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Detect whether an error represents a timeout from any LLM provider SDK.
 * Prefers structured checks (instanceof, error.name, error.code) over
 * fragile string matching, but keeps string matching as a fallback.
 */
export function isTimeoutError(error: unknown): boolean {
	if (error instanceof BuddyProviderTimeoutException) {
		return true;
	}

	if (error && typeof error === 'object') {
		const e = error as Record<string, unknown>;

		// Anthropic SDK: APIConnectionTimeoutError
		if (e.name === 'APIConnectionTimeoutError') return true;
		// OpenAI SDK: AbortError
		if (e.name === 'AbortError') return true;
		// Generic names containing "Timeout"
		if (typeof e.name === 'string' && e.name.includes('Timeout')) return true;
		// Node.js network error codes
		if (e.code === 'ETIMEDOUT' || e.code === 'ECONNABORTED') return true;
	}

	// Fallback: string matching on message
	const msg = String((error as Error)?.message ?? '');

	return /timeout|timed?\s*out|ETIMEDOUT|ECONNABORTED/i.test(msg);
}

/**
 * Interpolate a template string with variable values.
 * Replaces `${key}` placeholders with corresponding values from the vars map.
 * Unknown placeholders are left as-is.
 *
 * @example interpolateTemplate("Hello ${name}!", { name: "World" }) → "Hello World!"
 */
export function interpolateTemplate(template: string, vars: Record<string, unknown>): string {
	return template.replace(/\$\{(\w+)\}/g, (match, key: string) => {
		if (key in vars) {
			const val = vars[key];

			return val != null ? String(val as string | number | boolean) : '';
		}

		return match;
	});
}

/**
 * Convert an intent type enum value to a human-readable action label.
 */
export function formatIntentLabel(intentType: string): string {
	const labels: Record<string, string> = {
		// Device operations
		'light.toggle': 'toggle lights',
		'light.setBrightness': 'adjust brightness',
		'light.setColor': 'change light color',
		'light.setColorTemp': 'change color temperature',
		'light.setWhite': 'set white light',
		'device.setProperty': 'adjust a device',
		// Scene operations
		'scene.run': 'run a scene',
		// Space lighting
		'space.lighting.on': 'turn on lights',
		'space.lighting.off': 'turn off lights',
		'space.lighting.setMode': 'change lighting mode',
		'space.lighting.brightnessDelta': 'adjust brightness',
		'space.lighting.roleOn': 'turn on lights',
		'space.lighting.roleOff': 'turn off lights',
		'space.lighting.roleBrightness': 'adjust brightness',
		'space.lighting.roleColor': 'change light color',
		'space.lighting.roleColorTemp': 'change color temperature',
		'space.lighting.roleWhite': 'set white light',
		'space.lighting.roleSet': 'adjust lights',
		// Space climate
		'space.climate.setMode': 'change climate mode',
		'space.climate.setpointSet': 'adjust thermostat',
		'space.climate.setpointDelta': 'adjust thermostat',
		'space.climate.set': 'adjust climate',
		// Space covers
		'space.covers.open': 'open covers',
		'space.covers.close': 'close covers',
		'space.covers.stop': 'stop covers',
		'space.covers.setPosition': 'adjust cover position',
		'space.covers.positionDelta': 'adjust cover position',
		'space.covers.rolePosition': 'adjust cover position',
		'space.covers.setMode': 'change cover mode',
		// Space media
		'space.media.activate': 'start media',
		'space.media.deactivate': 'stop media',
	};

	// Fallback: convert dot notation to readable label (e.g. "space.covers.stop" → "stop covers")
	if (!(intentType in labels)) {
		const parts = intentType.split('.');
		const action = parts[parts.length - 1]
			.replace(/([A-Z])/g, ' $1')
			.trim()
			.toLowerCase();
		const domain = parts.length > 1 ? parts[parts.length - 2] : '';

		return domain ? `${action} ${domain}` : action;
	}

	return labels[intentType];
}

/**
 * Extract the local hour and minute from a Date using a specific timezone.
 * Uses Intl.DateTimeFormat so the result is correct across DST transitions
 * regardless of the server's system timezone.
 */
export function getLocalTimeOfDay(date: Date, timezone: string): { hour: number; minute: number } {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: timezone,
		hour: 'numeric',
		minute: 'numeric',
		// hourCycle h23 gives 0-23; h24 gives 1-24 (midnight = 24, not 0)
		hourCycle: 'h23',
	}).formatToParts(date);

	return {
		hour: Number(parts.find((p) => p.type === 'hour')?.value ?? 0),
		minute: Number(parts.find((p) => p.type === 'minute')?.value ?? 0),
	};
}

/**
 * Convert a Date to minute-of-day (0-1439) in a specific timezone.
 */
export function toMinuteOfDay(date: Date, timezone: string): number {
	const { hour, minute } = getLocalTimeOfDay(date, timezone);

	return hour * 60 + minute;
}

/**
 * Format a time-of-day into a readable string like "11 PM" or "2:30 PM".
 */
export function formatTimeLabel(hour: number, minute: number): string {
	const period = hour >= 12 ? 'PM' : 'AM';
	const displayHour = hour % 12 || 12;

	if (minute === 0) {
		return `${displayHour} ${period}`;
	}

	return `${displayHour}:${minute.toString().padStart(2, '0')} ${period}`;
}

export interface TimeClusterResult<T> {
	items: T[];
	avgHour: number;
	avgMinute: number;
}

/**
 * Cluster items by time-of-day within ±windowMinutes of each seed.
 * Generic over the item type — callers provide a minuteOfDay extractor.
 */
export function clusterByTimeOfDay<T>(
	items: T[],
	minuteOfDayFn: (item: T) => number,
	windowMinutes: number,
): TimeClusterResult<T>[] {
	if (items.length === 0) {
		return [];
	}

	const sorted = [...items].sort((a, b) => minuteOfDayFn(a) - minuteOfDayFn(b));
	const clusters: TimeClusterResult<T>[] = [];
	const used = new Set<number>();

	for (let i = 0; i < sorted.length; i++) {
		if (used.has(i)) {
			continue;
		}

		const cluster: T[] = [sorted[i]];
		used.add(i);

		const seedMinute = minuteOfDayFn(sorted[i]);

		for (let j = i + 1; j < sorted.length; j++) {
			if (used.has(j)) {
				continue;
			}

			const targetMinute = minuteOfDayFn(sorted[j]);
			const diff = Math.abs(targetMinute - seedMinute);
			const wrappedDiff = Math.min(diff, 1440 - diff);

			if (wrappedDiff <= windowMinutes) {
				cluster.push(sorted[j]);
				used.add(j);
			}
		}

		const { hour, minute } = circularMeanTime(cluster, minuteOfDayFn);

		clusters.push({ items: cluster, avgHour: hour, avgMinute: minute });
	}

	return clusters;
}

/**
 * Compute the circular mean of time-of-day values.
 * Uses circular statistics (atan2 of mean sin/cos) to correctly average
 * times that span midnight (e.g. 23:50 and 00:10 → ~00:00, not 12:00).
 */
export function circularMeanTime<T>(items: T[], minuteOfDayFn: (item: T) => number): { hour: number; minute: number } {
	const TWO_PI = 2 * Math.PI;
	const MINUTES_IN_DAY = 1440;

	let sinSum = 0;
	let cosSum = 0;

	for (const item of items) {
		const minutes = minuteOfDayFn(item);
		const angle = (minutes / MINUTES_IN_DAY) * TWO_PI;
		sinSum += Math.sin(angle);
		cosSum += Math.cos(angle);
	}

	const meanAngle = Math.atan2(sinSum / items.length, cosSum / items.length);
	let meanMinutes = Math.round(((meanAngle < 0 ? meanAngle + TWO_PI : meanAngle) / TWO_PI) * MINUTES_IN_DAY);

	if (meanMinutes >= MINUTES_IN_DAY) {
		meanMinutes = 0;
	}

	return {
		hour: Math.floor(meanMinutes / 60),
		minute: meanMinutes % 60,
	};
}

/** What a chat bot answers when a message could not be processed. */
export function getSendFailureReply(error: unknown): string {
	if (error instanceof BuddyMessageRequestFailedException && error.actionsMayHaveRun) {
		return (
			'Sorry, I encountered an error after I started to process your message. Some actions may already have run. ' +
			'Please check the current state before you send it again.'
		);
	}

	return 'Sorry, I encountered an error processing your message. Please try again.';
}

/** What a chat bot answers when the user accepted or dismissed a suggestion. */
export function getSuggestionFeedbackReply(
	feedback: SuggestionFeedback,
	{ scene }: Pick<SuggestionFeedbackResult, 'scene'>,
): string {
	if (feedback === SuggestionFeedback.DISMISSED) {
		return 'Suggestion dismissed';
	}

	if (scene === undefined) {
		return 'Suggestion accepted ✅';
	}

	if ('error' in scene) {
		return 'Sorry, I could not create the scene. You can try again or dismiss the suggestion.';
	}

	// Some routines, such as switching off a whole room, name no device a scene could set
	return scene.actionCount > 0
		? `Scene "${scene.name}" created ✅`
		: `Scene "${scene.name}" created, but it has no actions yet. Please add them in the admin.`;
}

/**
 * The idempotency key of a chat platform message: a UUID v5 of the platform name and the ids that make the message
 * unique, so every delivery of the same message gives the same key. A JSON array keeps ids that contain `:` apart.
 */
export function getBuddyPlatformMessageKey(platform: string, ...ids: (string | number)[]): string {
	return uuidv5(JSON.stringify([platform, ...ids.map(String)]), BUDDY_PLATFORM_MESSAGE_KEY_NAMESPACE);
}

/** Why a platform message was not processed again: its key's claim, or `reused` for the same id with other text. */
export type BuddyPlatformMessageRepeat = 'completed' | 'pending' | 'failed' | 'reused';

export type BuddyPlatformMessageResult =
	| { repeat: 'new' | 'completed'; reply: BuddyMessageEntity }
	| { repeat: Exclude<BuddyPlatformMessageRepeat, 'completed'>; reply: null };

/**
 * Send a chat platform message to Buddy under its idempotency key. A first delivery resolves as `new` with its reply.
 * A message that was already received resolves with its `repeat` kind. A completed one carries its stored reply,
 * which the caller sends only if its first delivery did not reach the chat (see BuddyReplyDeliveryTracker). A message
 * that is still running or failed carries no reply: its first delivery answers the chat. Any other error of the send
 * is thrown as before.
 */
export async function sendBuddyPlatformMessage(
	conversationService: Pick<BuddyConversationService, 'sendMessage'>,
	conversationId: string,
	content: string,
	idempotencyKey: string,
): Promise<BuddyPlatformMessageResult> {
	const seen: { repeat: BuddyPlatformMessageRepeat | 'new' } = { repeat: 'new' };

	try {
		const reply = await conversationService.sendMessage(conversationId, content, {
			idempotencyKey,
			onRepeat: (kind) => {
				seen.repeat = kind;
			},
		});

		const repeat = seen.repeat;

		return repeat === 'new' || repeat === 'completed' ? { repeat, reply } : { repeat, reply: null };
	} catch (error) {
		const repeat = seen.repeat;

		// A completed key throws only when its stored reply is gone: that is a failure like any other
		if (repeat === 'pending' || repeat === 'failed') {
			return { repeat, reply: null };
		}

		if (error instanceof BuddyIdempotencyKeyReusedException) {
			return { repeat: 'reused', reply: null };
		}

		throw error;
	}
}

/**
 * Run `task` once per key at a time: a call while one for the same key is running gets its promise. The key is
 * released when the task settles, so a failure is not cached. A chat bot resolves its conversation through this, so
 * two copies of a first message cannot create two conversations and claim the same idempotency key in each.
 */
export function runSingleFlight<T>(inFlight: Map<string, Promise<T>>, key: string, task: () => Promise<T>): Promise<T> {
	const running = inFlight.get(key);

	if (running !== undefined) {
		return running;
	}

	// Started on a microtask, so the entry is set before the task can settle and clear it
	const started: Promise<T> = Promise.resolve()
		.then(task)
		.finally(() => {
			if (inFlight.get(key) === started) {
				inFlight.delete(key);
			}
		});

	inFlight.set(key, started);

	return started;
}

/**
 * Which stored replies a chat bot has sent, or is sending, to the platform, by the id of the stored reply. A completed
 * key means only that Buddy stored the reply: when sending it to the chat failed, a later copy of the message sends it
 * again, and while it is being sent or once it was sent, a copy sends nothing. A reply that a copy produces anew has
 * its own id, so an earlier delivery never suppresses it. Marks live as long as the ledger keeps a key. They are in
 * memory, so after a restart a copy can send a stored reply once more. No action runs again.
 */
export class BuddyReplyDeliveryTracker {
	private readonly marks = new Map<string, { state: 'delivering' | 'delivered'; expiresAt: number }>();

	get size(): number {
		return this.marks.size;
	}

	/** Marks the key as being delivered. False when it is already being delivered or was delivered. */
	begin(key: string): boolean {
		this.prune();

		if (this.marks.has(key)) {
			return false;
		}

		this.marks.set(key, { state: 'delivering', expiresAt: Date.now() + BUDDY_MESSAGE_REQUEST_TTL_MS });

		return true;
	}

	delivered(key: string): void {
		const mark = this.marks.get(key);

		if (mark) {
			mark.state = 'delivered';
		}
	}

	/** The send failed: a later copy of the message may deliver the stored reply. */
	failed(key: string): void {
		this.marks.delete(key);
	}

	/**
	 * Sends a reply unless it is already being sent or was sent. A failed send releases the key and is rethrown.
	 * Resolves false when nothing was sent.
	 */
	async deliver(key: string, send: () => Promise<void>): Promise<boolean> {
		if (!this.begin(key)) {
			return false;
		}

		try {
			await send();
		} catch (error) {
			this.failed(key);

			throw error;
		}

		this.delivered(key);

		return true;
	}

	private prune(): void {
		const now = Date.now();

		// Insertion order is expiry order, as every mark lives equally long
		for (const [key, mark] of this.marks) {
			if (mark.expiresAt > now) {
				break;
			}

			this.marks.delete(key);
		}
	}
}
