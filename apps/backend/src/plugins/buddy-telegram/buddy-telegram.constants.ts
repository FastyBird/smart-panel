export const BUDDY_TELEGRAM_PLUGIN_PREFIX = 'buddy-telegram';

export const BUDDY_TELEGRAM_PLUGIN_NAME = 'buddy-telegram-plugin';

export const BUDDY_TELEGRAM_PLUGIN_API_TAG_NAME = 'Buddy Telegram';

export const BUDDY_TELEGRAM_PLUGIN_API_TAG_DESCRIPTION = 'Telegram bot adapter plugin for Buddy module.';

export const TELEGRAM_RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 16_000]; // exponential backoff for Telegram API errors

export const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

/** How long connecting with one token may take before the start fails, so an unreachable API does not hold up the boot. */
export const TELEGRAM_CONNECT_TIMEOUT_MS = 30_000;

/** How long a stop waits for polling to end, so a restarted bot does not poll next to its predecessor. */
export const TELEGRAM_STOP_TIMEOUT_MS = 5_000;

/** How many messages of one chat may wait for an answer, the one being answered included. */
export const TELEGRAM_MAX_PENDING_PER_CHAT = 5;

/** How many messages of all chats together may wait for an answer. */
export const TELEGRAM_MAX_PENDING_TOTAL = 50;
