export const BUDDY_MODULE_PREFIX = 'buddy';

export const BUDDY_MODULE_NAME = 'buddy-module';

export const BUDDY_MODULE_EVENT_PREFIX = 'BuddyModule.';

export enum EventType {
	SUGGESTION_CREATED = 'BuddyModule.Suggestion.Created',
	CONVERSATION_MESSAGE_RECEIVED = 'BuddyModule.Conversation.MessageReceived',
}

export enum RouteNames {
	BUDDY = 'buddy_module-chat',
	BUDDY_CONVERSATION = 'buddy_module-conversation',
	BUDDY_SETUP = 'buddy_module-setup',
}

// The chat opens on its latest messages; Load more reveals this many earlier ones at a time
export const BUDDY_MESSAGES_PAGE_SIZE = 30;

export const LLM_PROVIDER_NONE = 'none';

export const TTS_PLUGIN_NONE = 'none';

export const STT_PLUGIN_NONE = 'none';

/** Limit for a reply to a message and its audio: the backend LLM timeout is up to 120 s, plus tool rounds and speech. */
export const BUDDY_REPLY_REQUEST_TIMEOUT_MS = 180_000;

/** How often a send that the backend still runs is asked about again (the same key is posted again). */
export const BUDDY_REPLY_POLL_INTERVAL_MS = 5_000;

/** Longest a send is awaited: (5 tool rounds + 1) LLM calls of up to 120 s each, plus context and tools. */
export const BUDDY_REPLY_SETTLE_DEADLINE_MS = 900_000;

/** The code of the backend's own answer that a send has ended with an error; an error of a gateway in between has none. */
export const BUDDY_MESSAGE_REQUEST_FAILED_CODE = 'message-request-failed';

/** How long the key of a send that did not settle is reused when the same text is sent again. */
export const BUDDY_UNSETTLED_SEND_REUSE_MS = 3_600_000;

/** Where the tab keeps the keys of its unsettled sends, so a reload does not lose them. */
export const BUDDY_UNSETTLED_SENDS_STORAGE_KEY = 'fb-buddy-unsettled-sends';
