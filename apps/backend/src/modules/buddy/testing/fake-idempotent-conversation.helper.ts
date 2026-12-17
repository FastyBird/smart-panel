import {
	BuddyIdempotencyKeyReusedException,
	BuddyMessageInProgressException,
	BuddyMessageRequestFailedException,
} from '../buddy.exceptions';
import type { BuddySendMessageOptions } from '../services/buddy-conversation.service';

interface LedgerEntry {
	content: string;
	state: 'pending' | 'completed' | 'failed';
	reply: { id: string; content: string } | null;
}

/**
 * A stand-in for BuddyConversationService in the chat bot plugin specs. It keeps an in-memory idempotency ledger
 * with the answers of the real service: a completed key returns its stored reply, a pending key throws
 * BuddyMessageInProgressException, a failed key replays BuddyMessageRequestFailedException, other content under a
 * known key throws BuddyIdempotencyKeyReusedException, and every repeat is reported through `onRepeat` first.
 * `processed` lists the contents that reached the LLM step, so a spec can check that a repeat never ran again.
 */
export class FakeIdempotentConversationService {
	readonly processed: string[] = [];

	readonly findOne = jest.fn((id: string) => Promise.resolve({ id }));

	private conversations = 0;

	/** Every conversation gets its own id, as the ledger is scoped to it: conv-1, conv-2, ... */
	readonly create = jest.fn(() => {
		this.conversations += 1;

		return Promise.resolve({ id: `conv-${this.conversations}` });
	});

	readonly sendMessage = jest.fn((conversationId: string, content: string, options?: BuddySendMessageOptions) =>
		this.send(conversationId, content, options),
	);

	private readonly ledger = new Map<string, LedgerEntry>();

	private held: Promise<void> | null = null;

	private onNextStart: (() => void) | null = null;

	private failNext = false;

	/** Holds the next send in its LLM step until `release` is called. `started` resolves once it got there. */
	holdNextSend(): { started: Promise<void>; release: () => void } {
		let release = (): void => {};
		let markStarted = (): void => {};

		const started = new Promise<void>((resolve) => {
			markStarted = resolve;
		});

		this.held = new Promise<void>((resolve) => {
			release = resolve;
		});
		this.onNextStart = markStarted;

		return { started, release };
	}

	/** Makes the next send fail after its LLM step, with actions that may have run. */
	failNextSend(): void {
		this.failNext = true;
	}

	private async send(
		conversationId: string,
		content: string,
		options?: BuddySendMessageOptions,
	): Promise<{ id: string; content: string }> {
		const key = options?.idempotencyKey;

		if (key === undefined) {
			return this.run(content);
		}

		const ledgerKey = `${conversationId}/${key}`;
		const existing = this.ledger.get(ledgerKey);

		if (existing) {
			if (existing.content !== content) {
				throw new BuddyIdempotencyKeyReusedException();
			}

			options?.onRepeat?.(existing.state);

			if (existing.state === 'completed' && existing.reply) {
				return existing.reply;
			}

			if (existing.state === 'pending') {
				throw new BuddyMessageInProgressException();
			}

			throw new BuddyMessageRequestFailedException(500, true);
		}

		const entry: LedgerEntry = { content, state: 'pending', reply: null };

		this.ledger.set(ledgerKey, entry);

		try {
			entry.reply = await this.run(content);
			entry.state = 'completed';

			return entry.reply;
		} catch {
			entry.state = 'failed';

			throw new BuddyMessageRequestFailedException(500, true);
		}
	}

	private async run(content: string): Promise<{ id: string; content: string }> {
		this.processed.push(content);

		const held = this.held;
		const onStart = this.onNextStart;

		this.held = null;
		this.onNextStart = null;

		onStart?.();

		if (held !== null) {
			await held;
		}

		if (this.failNext) {
			this.failNext = false;

			throw new Error('LLM failed');
		}

		return { id: `reply-${this.processed.length}`, content: `Reply to ${content}` };
	}
}
