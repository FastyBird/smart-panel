import { StorageFieldType, StorageMeasurementSchema } from '../storage/storage.types';

export const DEVICES_MODULE_PREFIX = 'devices';

export const DEVICES_MODULE_NAME = 'devices-module';

export const DEVICES_MODULE_API_TAG_NAME = 'Devices module';

export const DEVICES_MODULE_API_TAG_DESCRIPTION =
	'A collection of endpoints that provide device-related functionalities, acting as a central module for handling device interactions.';

/**
 * The single refusal message for every route that could change a hidden device's placement.
 *
 * A hidden device is one a virtual device has replaced, so its room and zones belong to that virtual
 * device. Four separate paths can reach that state — `DevicesService.update()`, the two
 * `/devices/:id/zones/:zoneId` routes, and the bulk writes in `SpacesService` — and a client that hits
 * two of them deserves the same answer both times, so the wording lives here rather than being
 * repeated at each throw site.
 */
export const DEVICE_PLACEMENT_LOCKED_MESSAGE =
	'Device is hidden and its room or zones can not be changed. Change the placement of the virtual device that replaced it.';

export enum EventType {
	DEVICE_CREATED = 'DevicesModule.Device.Created',
	DEVICE_UPDATED = 'DevicesModule.Device.Updated',
	DEVICE_DELETED = 'DevicesModule.Device.Deleted',
	DEVICE_RESET = 'DevicesModule.Device.Reset',
	DEVICE_CONNECTION_CHANGED = 'DevicesModule.Device.ConnectionChanged',
	DEVICE_CONTROL_CREATED = 'DevicesModule.DeviceControl.Created',
	DEVICE_CONTROL_DELETED = 'DevicesModule.DeviceControl.Deleted',
	DEVICE_CONTROL_RESET = 'DevicesModule.DeviceControl.Reset',
	CHANNEL_CREATED = 'DevicesModule.Channel.Created',
	CHANNEL_UPDATED = 'DevicesModule.Channel.Updated',
	CHANNEL_DELETED = 'DevicesModule.Channel.Deleted',
	CHANNEL_RESET = 'DevicesModule.Channel.Reset',
	CHANNEL_CONTROL_CREATED = 'DevicesModule.ChannelControl.Created',
	CHANNEL_CONTROL_DELETED = 'DevicesModule.ChannelControl.Deleted',
	CHANNEL_CONTROL_RESET = 'DevicesModule.ChannelControl.Reset',
	CHANNEL_PROPERTY_CREATED = 'DevicesModule.ChannelProperty.Created',
	CHANNEL_PROPERTY_UPDATED = 'DevicesModule.ChannelProperty.Updated',
	CHANNEL_PROPERTY_DELETED = 'DevicesModule.ChannelProperty.Deleted',
	CHANNEL_PROPERTY_RESET = 'DevicesModule.ChannelProperty.Reset',
	CHANNEL_PROPERTY_SET = 'DevicesModule.ChannelProperty.Set',
	/**
	 * Emitted when only the property value changes (not metadata).
	 * Use this for reacting to value changes without triggering cache invalidation.
	 */
	CHANNEL_PROPERTY_VALUE_SET = 'DevicesModule.ChannelProperty.ValueSet',
	CHANNEL_PROPERTY_VALUE_STATE_CHANGED = 'DevicesModule.ChannelProperty.ValueStateChanged',
	CHANNEL_PROPERTY_SAMPLE_ACCEPTED = 'DevicesModule.Internal.ChannelProperty.SampleAccepted',
	CHANNEL_PROPERTY_SAMPLE_INVALIDATED = 'DevicesModule.Internal.ChannelProperty.SampleInvalidated',
	/**
	 * Emitted for discrete hardware input interactions (button presses, gesture events).
	 * Delivered independently of property state caching.
	 */
	CHANNEL_INPUT_OCCURRENCE = 'DevicesModule.ChannelInput.Occurrence',
	MODULE_RESET = 'DevicesModule.All.Reset',
}

export enum DeviceCategory {
	GENERIC = 'generic',
	AIR_CONDITIONER = 'air_conditioner',
	AIR_DEHUMIDIFIER = 'air_dehumidifier',
	AIR_HUMIDIFIER = 'air_humidifier',
	AIR_PURIFIER = 'air_purifier',
	AV_RECEIVER = 'av_receiver',
	ALARM = 'alarm',
	CAMERA = 'camera',
	DISPLAY = 'display',
	DOOR = 'door',
	DOORBELL = 'doorbell',
	FAN = 'fan',
	GAME_CONSOLE = 'game_console',
	HEATING_UNIT = 'heating_unit',
	INPUT_CONTROLLER = 'input_controller',
	LIGHTING = 'lighting',
	LOCK = 'lock',
	MEDIA = 'media',
	OUTLET = 'outlet',
	PROJECTOR = 'projector',
	PUMP = 'pump',
	ROBOT_VACUUM = 'robot_vacuum',
	SENSOR = 'sensor',
	SET_TOP_BOX = 'set_top_box',
	SPEAKER = 'speaker',
	SPRINKLER = 'sprinkler',
	STREAMING_SERVICE = 'streaming_service',
	SWITCHER = 'switcher',
	TELEVISION = 'television',
	TERMINAL = 'terminal',
	THERMOSTAT = 'thermostat',
	VALVE = 'valve',
	WATER_HEATER = 'water_heater',
	WINDOW_COVERING = 'window_covering',
}

export enum DeviceHiddenFilter {
	TRUE = 'true',
	FALSE = 'false',
	ALL = 'all',
}

export enum DeviceHiddenBy {
	/** Hidden automatically because a virtual device replaced this one. */
	SYSTEM = 'system',
	/** Hidden deliberately by an operator. */
	USER = 'user',
}

export enum ChannelCategory {
	GENERIC = 'generic',
	ACCELEROMETER = 'accelerometer',
	AIR_PARTICULATE = 'air_particulate',
	AIR_QUALITY = 'air_quality',
	ALARM = 'alarm',
	ANALOG_INPUT = 'analog_input',
	BATTERY = 'battery',
	BINARY_INPUT = 'binary_input',
	BUTTON = 'button',
	BUZZER = 'buzzer',
	CAMERA = 'camera',
	CARBON_DIOXIDE = 'carbon_dioxide',
	CARBON_MONOXIDE = 'carbon_monoxide',
	CONTACT = 'contact',
	COOLER = 'cooler',
	DEHUMIDIFIER = 'dehumidifier',
	DEVICE_INFORMATION = 'device_information',
	DIAGNOSTIC_TEMPERATURE = 'diagnostic_temperature',
	DOOR = 'door',
	DOORBELL = 'doorbell',
	ELECTRICAL_ENERGY = 'electrical_energy',
	ELECTRICAL_GENERATION = 'electrical_generation',
	ELECTRICAL_POWER = 'electrical_power',
	FAN = 'fan',
	FILTER = 'filter',
	FLOW = 'flow',
	GAS = 'gas',
	HEATER = 'heater',
	HUMIDIFIER = 'humidifier',
	HUMIDITY = 'humidity',
	ILLUMINANCE = 'illuminance',
	INDICATOR = 'indicator',
	LEAK = 'leak',
	LIGHT = 'light',
	LOCK = 'lock',
	MEDIA_INPUT = 'media_input',
	MEDIA_PLAYBACK = 'media_playback',
	MICROPHONE = 'microphone',
	MOTION = 'motion',
	NITROGEN_DIOXIDE = 'nitrogen_dioxide',
	OBJECT_DETECTION = 'object_detection',
	OCCUPANCY = 'occupancy',
	OUTLET = 'outlet',
	OZONE = 'ozone',
	PRESSURE = 'pressure',
	PROJECTOR = 'projector',
	PROXIMITY = 'proximity',
	ROBOT_VACUUM = 'robot_vacuum',
	SCREEN = 'screen',
	SMOKE = 'smoke',
	SOUND_DETECTION = 'sound_detection',
	SPEAKER = 'speaker',
	SULPHUR_DIOXIDE = 'sulphur_dioxide',
	SWITCHER = 'switcher',
	TELEVISION = 'television',
	TEMPERATURE = 'temperature',
	THERMOSTAT = 'thermostat',
	VALVE = 'valve',
	VOLATILE_ORGANIC_COMPOUNDS = 'volatile_organic_compounds',
	WINDOW_COVERING = 'window_covering',
}

export enum PropertyCategory {
	GENERIC = 'generic',
	ACCELERATION_X = 'acceleration_x',
	ACCELERATION_Y = 'acceleration_y',
	ACCELERATION_Z = 'acceleration_z',
	ACTIVE = 'active',
	ALARM_STATE = 'alarm_state',
	ALBUM = 'album',
	ANGLE = 'angle',
	ARTIST = 'artist',
	ARTWORK_URL = 'artwork_url',
	AQI = 'aqi',
	AVERAGE_POWER = 'average_power',
	BALANCE = 'balance',
	BASS = 'bass',
	BRIGHTNESS = 'brightness',
	CHANGE_NEEDED = 'change_needed',
	CHILD_LOCK = 'child_lock',
	COLOR_BLUE = 'color_blue',
	COLOR_GREEN = 'color_green',
	COLOR_RED = 'color_red',
	COLOR_TEMPERATURE = 'color_temperature',
	COLOR_WHITE = 'color_white',
	COMMAND = 'command',
	CONNECTION_TYPE = 'connection_type',
	CONSUMPTION = 'consumption',
	CURRENT = 'current',
	CONCENTRATION = 'concentration',
	DEFROST_ACTIVE = 'defrost_active',
	DETECTED = 'detected',
	DIRECTION = 'direction',
	DISTANCE = 'distance',
	DURATION = 'duration',
	EVENT = 'event',
	FAULT = 'fault',
	FAULT_DESCRIPTION = 'fault_description',
	FIRMWARE_REVISION = 'firmware_revision',
	FLOOR_TEMPERATURE = 'floor_temperature',
	FREQUENCY = 'frequency',
	GRID_EXPORT = 'grid_export',
	GRID_IMPORT = 'grid_import',
	HARDWARE_REVISION = 'hardware_revision',
	HUE = 'hue',
	HUMIDITY = 'humidity',
	IN_USE = 'in_use',
	INFRARED = 'infrared',
	LAST_EVENT = 'last_event',
	LEVEL = 'level',
	LIFE_REMAINING = 'life_remaining',
	LINK_QUALITY = 'link_quality',
	LOCKED = 'locked',
	ILLUMINANCE = 'illuminance',
	MANUFACTURER = 'manufacturer',
	MEDIA_TYPE = 'media_type',
	MIST_LEVEL = 'mist_level',
	MODEL = 'model',
	MODE = 'mode',
	MUTE = 'mute',
	NATURAL_BREEZE = 'natural_breeze',
	OBJECT_TYPE = 'object_type',
	OBSTRUCTION = 'obstruction',
	ON = 'on',
	ORIENTATION = 'orientation',
	OVER_CURRENT = 'over_current',
	OVER_VOLTAGE = 'over_voltage',
	OVER_POWER = 'over_power',
	PAN = 'pan',
	PEAK_LEVEL = 'peak_level',
	PERCENTAGE = 'percentage',
	POSITION = 'position',
	POWER = 'power',
	PRESSURE = 'pressure',
	PRODUCTION = 'production',
	RATE = 'rate',
	REMAINING = 'remaining',
	REPEAT = 'repeat',
	RESET = 'reset',
	REMOTE_KEY = 'remote_key',
	SATURATION = 'saturation',
	SIREN = 'siren',
	SERIAL_NUMBER = 'serial_number',
	SHUFFLE = 'shuffle',
	SOUND_TYPE = 'sound_type',
	SOURCE = 'source',
	SOURCE_LABEL = 'source_label',
	STATE = 'state',
	SPEED = 'speed',
	STATUS = 'status',
	SWING = 'swing',
	TAMPERED = 'tampered',
	TEMPERATURE = 'temperature',
	TILT = 'tilt',
	TIMER = 'timer',
	TREBLE = 'treble',
	TRIGGERED = 'triggered',
	TRACK = 'track',
	TYPE = 'type',
	UNIT = 'unit',
	VALUE = 'value',
	VOLTAGE = 'voltage',
	VOLUME = 'volume',
	WARM_MIST = 'warm_mist',
	WATER_TANK_EMPTY = 'water_tank_empty',
	WATER_TANK_FULL = 'water_tank_full',
	WATER_TANK_LEVEL = 'water_tank_level',
	ZOOM = 'zoom',
}

export enum PermissionType {
	READ_ONLY = 'ro',
	READ_WRITE = 'rw',
	WRITE_ONLY = 'wo',
	EVENT_ONLY = 'ev',
}

export enum DataTypeType {
	CHAR = 'char',
	UCHAR = 'uchar',
	SHORT = 'short',
	USHORT = 'ushort',
	INT = 'int',
	UINT = 'uint',
	FLOAT = 'float',
	BOOL = 'bool',
	STRING = 'string',
	ENUM = 'enum',
	UNKNOWN = 'unknown',
}

export enum ConnectionState {
	CONNECTED = 'connected',
	DISCONNECTED = 'disconnected',
	INIT = 'init',
	READY = 'ready',
	RUNNING = 'running',
	SLEEPING = 'sleeping',
	STOPPED = 'stopped',
	LOST = 'lost',
	ALERT = 'alert',
	UNKNOWN = 'unknown',
}

export const OnlineDeviceState = [
	ConnectionState.CONNECTED,
	ConnectionState.INIT,
	ConnectionState.READY,
	ConnectionState.RUNNING,
	ConnectionState.SLEEPING,
];

export const PropertyStorageSchema: StorageMeasurementSchema = {
	measurement: 'property_value',
	fields: { stringValue: StorageFieldType.STRING, numberValue: StorageFieldType.FLOAT },
	tags: ['propertyId'],
	longTerm: true,
};

export const DeviceStatusStorageSchema: StorageMeasurementSchema = {
	measurement: 'device_status',
	fields: { online: StorageFieldType.BOOLEAN, onlineI: StorageFieldType.FLOAT, status: StorageFieldType.STRING },
	tags: ['deviceId', 'propertyId'],
};
