export const BUDDY_MODULE_PREFIX = 'buddy';

export const BUDDY_MODULE_NAME = 'buddy-module';

export const BUDDY_MODULE_API_TAG_NAME = 'Buddy module';

export const BUDDY_MODULE_API_TAG_DESCRIPTION =
	'AI assistant module providing text chat, context-aware suggestions, and proactive home automation insights.';

export enum EventType {
	SUGGESTION_CREATED = 'BuddyModule.Suggestion.Created',
	CONVERSATION_MESSAGE_RECEIVED = 'BuddyModule.Conversation.MessageReceived',
}

export const LLM_PROVIDER_NONE = 'none';

export const TTS_PLUGIN_NONE = 'none';

/**
 * Capability identifiers for buddy-related plugins.
 * Plugins declare these when registering metadata to indicate what they support.
 */
export enum BuddyCapability {
	LLM = 'llm',
	TTS = 'tts',
	STT = 'stt',
	TOOLS = 'tools',
	MESSAGING = 'messaging',
}

export const STT_PLUGIN_NONE = 'none';

export const TTS_AUDIO_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export const TTS_DEFAULT_SPEED = 1.0;

export const STT_ALLOWED_MIME_TYPES = [
	'audio/wav',
	'audio/wave',
	'audio/x-wav',
	'audio/webm',
	'audio/ogg',
	'audio/mpeg',
];

export const BUDDY_DEFAULT_NAME = 'Buddy';

export const BUDDY_DEFAULT_PERSONALITY =
	'You are a helpful smart home assistant. Be concise, friendly, and practical.\nFocus on actionable suggestions. Use simple language.';

export const BUDDY_PERSONALITY_MAX_LENGTH = 2000;

export const BUDDY_DEFAULT_PERSONALITY_PATH = 'var/buddy/personality.md';

export enum MessageRole {
	USER = 'user',
	ASSISTANT = 'assistant',
	SYSTEM = 'system',
}

export enum SuggestionType {
	PATTERN_SCENE_CREATE = 'pattern_scene_create',
	PATTERN_AUTOMATION_CREATE = 'pattern_automation_create',
	LIGHTING_OPTIMISE = 'lighting_optimise',
	GENERAL_TIP = 'general_tip',
	ANOMALY_SENSOR_DRIFT = 'anomaly_sensor_drift',
	ANOMALY_STUCK_SENSOR = 'anomaly_stuck_sensor',
	ANOMALY_UNUSUAL_ACTIVITY = 'anomaly_unusual_activity',
	ENERGY_EXCESS_SOLAR = 'energy_excess_solar',
	ENERGY_HIGH_CONSUMPTION = 'energy_high_consumption',
	ENERGY_BATTERY_LOW = 'energy_battery_low',
	CONFLICT_HEATING_WINDOW = 'conflict_heating_window',
	CONFLICT_AC_WINDOW = 'conflict_ac_window',
	CONFLICT_LIGHTS_UNOCCUPIED = 'conflict_lights_unoccupied',
}

export const ACTION_OBSERVER_BUFFER_SIZE = 200;

export const SUGGESTION_COOLDOWN_MS = 4 * 60 * 60 * 1000; // 4 hours

export const SUGGESTION_EXPIRY_MS = 24 * 60 * 60 * 1000; // 24 hours

export const SUGGESTION_CLEANUP_INTERVAL_MS = 60 * 1000; // 60 seconds

export const PATTERN_MIN_OCCURRENCES = 3;

export const PATTERN_TIME_WINDOW_MINUTES = 60;

export const PATTERN_LOOKBACK_DAYS = 7;

export const HEARTBEAT_DEFAULT_INTERVAL_MS = 60 * 1000; // 1 minute

export const HEARTBEAT_MAX_CYCLE_MS = 30_000; // 30 seconds — log warning if exceeded

export const ANOMALY_TEMPERATURE_DRIFT_THRESHOLD = 5; // °C deviation from setpoint

export const ANOMALY_STUCK_SENSOR_HOURS = 2; // hours of unchanged value to trigger

export const ANOMALY_UNUSUAL_ACTIVITY_THRESHOLD = 10; // intent count threshold

export const ANOMALY_UNUSUAL_ACTIVITY_WINDOW_MINUTES = 15; // time window in minutes

export const ENERGY_GLOBAL_SPACE_ID = 'global'; // Fixed spaceId for house-level energy suggestions

export const ENERGY_EXCESS_SOLAR_THRESHOLD_KW = 1; // kW surplus to trigger excess solar suggestion

export const ENERGY_HIGH_CONSUMPTION_THRESHOLD_KW = 5; // kW grid draw to trigger high consumption suggestion

export const ENERGY_BATTERY_LOW_THRESHOLD_PERCENT = 20; // % battery level to trigger low battery suggestion

export const CONFLICT_LIGHTS_UNOCCUPIED_MINUTES = 15; // minutes of no occupancy before suggesting lights off

export const DEFAULT_MAX_TOOL_ITERATIONS = 5;

/** Hard canonical-JSON bounds for one active Buddy tool turn. */
export const BUDDY_MAX_TOOL_ITEMS_PER_ITERATION = 8;

export const BUDDY_MAX_TOOL_ITEMS_PER_TURN = 32;

export const BUDDY_MAX_TOOL_ITEM_JSON_BYTES = 16 * 1024;

export const BUDDY_MAX_PROVIDER_ITEMS_PER_ITERATION = 16;

export const BUDDY_MAX_PROVIDER_ITEMS_JSON_BYTES = 48 * 1024;

export const BUDDY_MAX_TOOL_BATCH_JSON_BYTES = 64 * 1024;

export const BUDDY_MAX_TOOL_RESULT_GROUP_JSON_BYTES = 64 * 1024;

export const BUDDY_MAX_ACTIVE_TOOL_TRANSCRIPT_JSON_BYTES = 128 * 1024;

export const BUDDY_CORE_TOOLS_PROVIDER = 'buddy-core-tools';

export const CONTEXT_CACHE_GLOBAL_KEY = '__global__';

// Service-level timeout defaults (ms)
export const STT_DEFAULT_TIMEOUT_MS = 30_000;
export const TTS_DEFAULT_TIMEOUT_MS = 15_000;
export const LLM_DEFAULT_TIMEOUT_MS = 60_000;

// Timeout bounds (ms)
export const PROVIDER_TIMEOUT_MIN_MS = 5_000;
export const PROVIDER_TIMEOUT_MAX_MS = 120_000;

export const TRACKER_MAX_STALE_CYCLES = 10; // Remove entries not seen for this many evaluation cycles

export const TRACKER_MAX_SIZE = 1000; // Hard maximum entries in tracker maps

export const DEFAULT_CONTEXT_WINDOW_TOKENS = 8_000; // Default LLM context window size in tokens

export enum BuddyMessageRequestStatus {
	PENDING = 'pending',
	COMPLETED = 'completed',
	FAILED = 'failed',
}

export const BUDDY_MESSAGE_REQUEST_TTL_MS = 86_400_000; // 24 hours

// Namespace of the UUID v5 idempotency keys that the chat bot plugins derive from platform message ids
export const BUDDY_PLATFORM_MESSAGE_KEY_NAMESPACE = 'da5c2640-ec1d-4dc1-be60-6f31fba3424f';

// Tells a client that the send with its idempotency key has ended, which an error of a gateway in between cannot
export const BUDDY_MESSAGE_REQUEST_FAILED_CODE = 'message-request-failed';
