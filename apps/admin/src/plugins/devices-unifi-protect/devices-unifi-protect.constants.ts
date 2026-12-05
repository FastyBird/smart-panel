export const DEVICES_UNIFI_PROTECT_PLUGIN_PREFIX = 'devices-unifi-protect';

export const DEVICES_UNIFI_PROTECT_PLUGIN_NAME = 'devices-unifi-protect-plugin';

export const DEVICES_UNIFI_PROTECT_TYPE = 'devices-unifi-protect';

// Mirrors PROTECT_* in apps/backend/src/plugins/devices-unifi-protect/devices-unifi-protect.constants.ts.
export const PROTECT_DEFAULT_PORT = 443;

export const MAX_PROTECT_HOST_LENGTH = 253;

export const MIN_PROTECT_SNAPSHOT_MIN_INTERVAL_MS = 500;

export const MAX_PROTECT_SNAPSHOT_MIN_INTERVAL_MS = 60_000;

export const MIN_PROTECT_POLL_INTERVAL_MS = 5_000;

export const MAX_PROTECT_POLL_INTERVAL_MS = 600_000;

// Client-side request deadlines. A deadline expiring is not a failure of the backend operation.
export const PROTECT_STATUS_DEADLINE_MS = 8_000;

// The onboarding suggestion only peeks at the cached discovery, so it gives up quickly and suggests nothing.
export const PROTECT_ONBOARDING_DISCOVERY_DEADLINE_MS = 3_000;

export const PROTECT_PROBE_DEADLINE_MS = 15_000;

export const PROTECT_TEST_CONNECTION_DEADLINE_MS = 20_000;

// The backend's worst case for a discovery scan is about 53 s.
export const PROTECT_DISCOVERY_SCAN_DEADLINE_MS = 60_000;

// While the backend reports a scan in progress the client re-reads the cached discovery this often, for at most this
// long: longer than the backend's worst case, so a scan seen starting is followed to its end.
export const PROTECT_DISCOVERY_FOLLOW_INTERVAL_MS = 3_000;

export const PROTECT_DISCOVERY_FOLLOW_MS = 60_000;

export const STATUS_POLL_MS = 5_000;

// Inventory and adoption. PROTECT_ADOPT_BATCH_MAX mirrors the backend limit in dto/protect-adoption.dto.ts; the client
// sends smaller chunks so one request stays well inside its deadline and a failure keeps the earlier chunks' results.
// The backend adopts a batch one device after another, so one device per request costs no speed and lets the wizard
// report progress device by device (a camera can take more than 20 s).
export const PROTECT_ADOPT_BATCH_MAX = 50;

export const PROTECT_ADOPT_CHUNK_SIZE = 1;

export const PROTECT_PREVIEW_CONCURRENCY = 4;

// Three console lists run in parallel, each with a 30 s request deadline.
export const PROTECT_INVENTORY_DEADLINE_MS = 35_000;

// A device read (30 s) plus a stream read (8 s).
export const PROTECT_PREVIEW_DEADLINE_MS = 45_000;

// The room lookup is optional, so it gets a short deadline and never holds the wizard back.
export const PROTECT_SPACES_DEADLINE_MS = 10_000;

export const PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS = 75_000;

export const PROTECT_STREAM_ENABLED_OPTION = 'streamEnabled';

export const PROTECT_STREAM_QUALITY_OPTION = 'streamQuality';

export const PROTECT_SPACE_OPTION = 'spaceId';

// The wizard's "leave the space as it is" choice. Never a uuid, so it cannot collide with a room id.
export const PROTECT_SPACE_KEEP_VALUE = 'keep';
