import { v4 as uuid, v5 as uuidFromText } from 'uuid';

import { BUDDY_UNSETTLED_SENDS_STORAGE_KEY, BUDDY_UNSETTLED_SEND_REUSE_MS } from '../buddy.constants';

/**
 * The idempotency keys of sends whose outcome is not known yet. They outlive the chat view and, through the tab's session
 * storage, a reload: sending the same text again then asks for the reply of the first send instead of running it twice.
 * The text itself is never kept, only its hash.
 */
interface IUnsettledSend {
	conversationId: string;
	contentHash: string;
	key: string;
	/** When the text was first sent with this key */
	at: number;
}

export interface ISendKey {
	key: string;
	/** The key of an earlier send of the same text that did not settle */
	reused: boolean;
}

// Read from the storage on first use
let sends: IUnsettledSend[] | null = null;

const isUnsettledSend = (value: unknown): value is IUnsettledSend => {
	if (typeof value !== 'object' || value === null) {
		return false;
	}

	const send = value as Partial<IUnsettledSend>;

	return (
		typeof send.conversationId === 'string' && typeof send.contentHash === 'string' && typeof send.key === 'string' && typeof send.at === 'number'
	);
};

const isFresh = (send: IUnsettledSend): boolean => Date.now() - send.at < BUDDY_UNSETTLED_SEND_REUSE_MS;

const read = (): IUnsettledSend[] => {
	try {
		const stored: unknown = JSON.parse(sessionStorage.getItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY) ?? '[]');

		return Array.isArray(stored) ? stored.filter(isUnsettledSend) : [];
	} catch {
		// No storage, or not ours: the memory alone keeps the keys
		return [];
	}
};

const current = (): IUnsettledSend[] => (sends ?? read()).filter(isFresh);

const write = (next: IUnsettledSend[]): void => {
	sends = next;

	try {
		if (next.length > 0) {
			sessionStorage.setItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY, JSON.stringify(next));
		} else {
			sessionStorage.removeItem(BUDDY_UNSETTLED_SENDS_STORAGE_KEY);
		}
	} catch {
		// The memory alone keeps the keys
	}
};

const hash = async (text: string): Promise<string> => {
	try {
		// Only there in a secure context; the types do not say so
		const subtle = crypto.subtle as SubtleCrypto | undefined;

		if (subtle) {
			const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));

			return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
		}
	} catch {
		// Hashed below
	}

	return uuidFromText(text, uuidFromText.URL);
};

/** The key to send a text with. It stays with the text until it settles or BUDDY_UNSETTLED_SEND_REUSE_MS passes. */
export const acquireSendKey = async (conversationId: string, text: string): Promise<ISendKey> => {
	const contentHash = await hash(text);

	const unsettled = current();
	const known = unsettled.find((send) => send.conversationId === conversationId && send.contentHash === contentHash);

	if (known) {
		return { key: known.key, reused: true };
	}

	const key = uuid();

	write([...unsettled, { conversationId, contentHash, key, at: Date.now() }]);

	return { key, reused: false };
};

/** The outcome of a send is known: its text gets a new key from now on. */
export const settleSendKey = (key: string): void => write(current().filter((send) => send.key !== key));

export const forgetConversationSends = (conversationId: string): void => write(current().filter((send) => send.conversationId !== conversationId));
