// Import for local use in helper arrays
import { DevicesModuleDeviceCategory, SpacesModuleClimateRole } from '../../openapi.constants';

export const SPACES_MODULE_PREFIX = 'spaces';
export const SPACES_MODULE_NAME = 'spaces-module';
export const SPACES_MODULE_EVENT_PREFIX = 'SpacesModule.';

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_SIZE = 10;

export enum EventType {
	SPACE_CREATED = 'SpacesModule.Space.Created',
	SPACE_UPDATED = 'SpacesModule.Space.Updated',
	SPACE_DELETED = 'SpacesModule.Space.Deleted',
	CLIMATE_TARGET_CREATED = 'SpacesModule.ClimateTarget.Created',
	CLIMATE_TARGET_UPDATED = 'SpacesModule.ClimateTarget.Updated',
	CLIMATE_TARGET_DELETED = 'SpacesModule.ClimateTarget.Deleted',
	LIGHT_TARGET_CREATED = 'SpacesModule.LightTarget.Created',
	LIGHT_TARGET_UPDATED = 'SpacesModule.LightTarget.Updated',
	LIGHT_TARGET_DELETED = 'SpacesModule.LightTarget.Deleted',
	COVERS_TARGET_CREATED = 'SpacesModule.CoversTarget.Created',
	COVERS_TARGET_UPDATED = 'SpacesModule.CoversTarget.Updated',
	COVERS_TARGET_DELETED = 'SpacesModule.CoversTarget.Deleted',
	SENSOR_TARGET_CREATED = 'SpacesModule.SensorTarget.Created',
	SENSOR_TARGET_UPDATED = 'SpacesModule.SensorTarget.Updated',
	SENSOR_TARGET_DELETED = 'SpacesModule.SensorTarget.Deleted',
	LIGHTING_STATE_CHANGED = 'SpacesModule.Space.LightingStateChanged',
	CLIMATE_STATE_CHANGED = 'SpacesModule.Space.ClimateStateChanged',
	COVERS_STATE_CHANGED = 'SpacesModule.Space.CoversStateChanged',
	SENSOR_STATE_CHANGED = 'SpacesModule.Space.SensorStateChanged',
	SUGGESTION_CREATED = 'SpacesModule.Suggestion.Created',
}

export const RouteNames = {
	SPACES: 'spaces_module-spaces',
	SPACES_ADD: 'spaces_module-spaces_add',
	SPACES_EDIT: 'spaces_module-spaces_edit',
	SPACE: 'spaces_module-space',
	SPACE_EDIT: 'spaces_module-space_edit',
	SPACE_PLUGIN: 'spaces_module-space_plugin',
	SPACES_WIZARD: 'spaces_module-wizard',
};

export enum SpaceType {
	ROOM = 'room',
	ZONE = 'zone',
	MASTER = 'master',
	ENTRY = 'entry',
	SIGNAGE_INFO_PANEL = 'signage_info_panel',
}

/**
 * Room categories for SpaceType.ROOM
 * Represents physical rooms within a building
 */
export enum SpaceRoomCategory {
	LIVING_ROOM = 'living_room',
	BEDROOM = 'bedroom',
	BATHROOM = 'bathroom',
	TOILET = 'toilet',
	KITCHEN = 'kitchen',
	DINING_ROOM = 'dining_room',
	OFFICE = 'office',
	ENTRYWAY = 'entryway',
	GARAGE = 'garage',
	HALLWAY = 'hallway',
	LAUNDRY = 'laundry',
	UTILITY_ROOM = 'utility_room',
	STORAGE = 'storage',
	CLOSET = 'closet',
	PANTRY = 'pantry',
	NURSERY = 'nursery',
	GUEST_ROOM = 'guest_room',
	GYM = 'gym',
	MEDIA_ROOM = 'media_room',
	WORKSHOP = 'workshop',
	OTHER = 'other',
}

/**
 * Zone categories for SpaceType.ZONE
 * Represents logical groupings or areas that aggregate multiple rooms/spaces
 */
export enum SpaceZoneCategory {
	// Floor zones
	FLOOR_GROUND = 'floor_ground',
	FLOOR_FIRST = 'floor_first',
	FLOOR_SECOND = 'floor_second',
	FLOOR_BASEMENT = 'floor_basement',
	FLOOR_ATTIC = 'floor_attic',
	// Outdoor areas
	OUTDOOR_FRONT_YARD = 'outdoor_front_yard',
	OUTDOOR_BACKYARD = 'outdoor_backyard',
	OUTDOOR_DRIVEWAY = 'outdoor_driveway',
	OUTDOOR_GARDEN = 'outdoor_garden',
	OUTDOOR_TERRACE = 'outdoor_terrace',
	OUTDOOR_BALCONY = 'outdoor_balcony',
	OUTDOOR_WALKWAY = 'outdoor_walkway',
	// Security
	SECURITY_PERIMETER = 'security_perimeter',
	// Utility
	UTILITY = 'utility',
	// Other
	OTHER = 'zone_other',
}

/**
 * Array of all room category values
 */
export const SPACE_ROOM_CATEGORIES = Object.values(SpaceRoomCategory);

/**
 * Array of all zone category values
 */
export const SPACE_ZONE_CATEGORIES = Object.values(SpaceZoneCategory);

/**
 * Array of floor zone categories
 * Floor zones cannot be explicitly assigned to devices - floor membership is derived from room→zone hierarchy
 */
export const FLOOR_ZONE_CATEGORIES: SpaceZoneCategory[] = [
	SpaceZoneCategory.FLOOR_GROUND,
	SpaceZoneCategory.FLOOR_FIRST,
	SpaceZoneCategory.FLOOR_SECOND,
	SpaceZoneCategory.FLOOR_BASEMENT,
	SpaceZoneCategory.FLOOR_ATTIC,
];

/**
 * Check if a category is a floor zone category
 * @param category - The category to check
 * @returns true if the category is a floor zone
 */
export function isFloorZoneCategory(category: string | null): boolean {
	if (category === null) return false;
	return FLOOR_ZONE_CATEGORIES.includes(category as SpaceZoneCategory);
}

/**
 * Get non-floor zone categories (zones that can be explicitly assigned to devices)
 */
export const ASSIGNABLE_ZONE_CATEGORIES = SPACE_ZONE_CATEGORIES.filter((cat) => !FLOOR_ZONE_CATEGORIES.includes(cat));

/**
 * Array of all category values (room + zone)
 */
export const ALL_SPACE_CATEGORIES = [...SPACE_ROOM_CATEGORIES, ...SPACE_ZONE_CATEGORIES];

/**
 * Get categories available for a given space type
 */
export function getCategoriesForType(type: SpaceType): string[] {
	if (type === SpaceType.ROOM) {
		return SPACE_ROOM_CATEGORIES;
	}
	if (type === SpaceType.ZONE) {
		return SPACE_ZONE_CATEGORIES;
	}
	// Synthetic singletons (master, entry) and plugin-contributed types
	// (signage_info_panel, etc.) don't accept categories — return an empty list
	// so UI category pickers don't surface invalid options. Mirrors the
	// rejection in `isValidCategoryForType`.
	return [];
}

/**
 * Check if a category is valid for a given space type
 */
export function isValidCategoryForType(category: string | null, type: SpaceType): boolean {
	if (category === null) {
		return true;
	}
	if (type === SpaceType.ROOM) {
		return SPACE_ROOM_CATEGORIES.includes(category as SpaceRoomCategory);
	}
	if (type === SpaceType.ZONE) {
		return SPACE_ZONE_CATEGORIES.includes(category as SpaceZoneCategory);
	}
	// Synthetic singletons (master, entry) and plugin-contributed space types
	// don't accept categories — a non-null category on anything other than
	// ROOM/ZONE is always rejected.
	return false;
}

/**
 * Category group definition for organizing categories in UI
 */
export interface CategoryGroup {
	key: string;
	categories: string[];
}

/**
 * Zone category groups for UI organization
 */
export const ZONE_CATEGORY_GROUPS: CategoryGroup[] = [
	{
		key: 'floors',
		categories: [
			SpaceZoneCategory.FLOOR_GROUND,
			SpaceZoneCategory.FLOOR_FIRST,
			SpaceZoneCategory.FLOOR_SECOND,
			SpaceZoneCategory.FLOOR_BASEMENT,
			SpaceZoneCategory.FLOOR_ATTIC,
		],
	},
	{
		key: 'outdoor',
		categories: [
			SpaceZoneCategory.OUTDOOR_FRONT_YARD,
			SpaceZoneCategory.OUTDOOR_BACKYARD,
			SpaceZoneCategory.OUTDOOR_DRIVEWAY,
			SpaceZoneCategory.OUTDOOR_GARDEN,
			SpaceZoneCategory.OUTDOOR_TERRACE,
			SpaceZoneCategory.OUTDOOR_BALCONY,
			SpaceZoneCategory.OUTDOOR_WALKWAY,
		],
	},
	{
		key: 'other',
		categories: [SpaceZoneCategory.SECURITY_PERIMETER, SpaceZoneCategory.UTILITY, SpaceZoneCategory.OTHER],
	},
];

/**
 * Get grouped categories for a given space type
 * Room categories are returned as a single ungrouped list
 * Zone categories are returned grouped by floor/outdoor/other
 */
export function getGroupedCategoriesForType(type: SpaceType): CategoryGroup[] | null {
	if (type === SpaceType.ZONE) {
		return ZONE_CATEGORY_GROUPS;
	}
	// Room categories are not grouped
	return null;
}

/**
 * Template definition for a space category
 */
export interface SpaceCategoryTemplate {
	category: SpaceRoomCategory | SpaceZoneCategory;
	icon: string;
	description: string;
}

/**
 * Default templates for room categories
 */
export const SPACE_ROOM_CATEGORY_TEMPLATES: Record<SpaceRoomCategory, Omit<SpaceCategoryTemplate, 'category'>> = {
	[SpaceRoomCategory.LIVING_ROOM]: {
		icon: 'mdi:sofa-outline',
		description: 'Main living and entertainment area',
	},
	[SpaceRoomCategory.BEDROOM]: {
		icon: 'mdi:bed-outline',
		description: 'Sleeping and personal space',
	},
	[SpaceRoomCategory.BATHROOM]: {
		icon: 'mdi:shower',
		description: 'Bathroom and hygiene area',
	},
	[SpaceRoomCategory.TOILET]: {
		icon: 'mdi:toilet',
		description: 'Toilet or water closet',
	},
	[SpaceRoomCategory.KITCHEN]: {
		icon: 'mdi:stove',
		description: 'Food preparation and cooking area',
	},
	[SpaceRoomCategory.DINING_ROOM]: {
		icon: 'mdi:silverware-fork-knife',
		description: 'Dining and eating area',
	},
	[SpaceRoomCategory.OFFICE]: {
		icon: 'mdi:desk',
		description: 'Home office or work space',
	},
	[SpaceRoomCategory.ENTRYWAY]: {
		icon: 'mdi:door-open',
		description: 'Entry, foyer or vestibule',
	},
	[SpaceRoomCategory.GARAGE]: {
		icon: 'mdi:garage',
		description: 'Vehicle storage and workshop area',
	},
	[SpaceRoomCategory.HALLWAY]: {
		icon: 'mdi:door',
		description: 'Corridor and passage area',
	},
	[SpaceRoomCategory.LAUNDRY]: {
		icon: 'mdi:washing-machine',
		description: 'Laundry and utility area',
	},
	[SpaceRoomCategory.UTILITY_ROOM]: {
		icon: 'mdi:water-boiler',
		description: 'Utility room with mechanical systems',
	},
	[SpaceRoomCategory.STORAGE]: {
		icon: 'mdi:archive-outline',
		description: 'Storage and closet space',
	},
	[SpaceRoomCategory.CLOSET]: {
		icon: 'mdi:hanger',
		description: 'Walk-in closet or wardrobe room',
	},
	[SpaceRoomCategory.PANTRY]: {
		icon: 'mdi:fridge-outline',
		description: 'Food and supplies pantry',
	},
	[SpaceRoomCategory.NURSERY]: {
		icon: 'mdi:baby-carriage',
		description: 'Baby or child room',
	},
	[SpaceRoomCategory.GUEST_ROOM]: {
		icon: 'mdi:account-multiple-outline',
		description: 'Guest bedroom or accommodation',
	},
	[SpaceRoomCategory.GYM]: {
		icon: 'mdi:dumbbell',
		description: 'Home gym or exercise area',
	},
	[SpaceRoomCategory.MEDIA_ROOM]: {
		icon: 'mdi:television',
		description: 'Home theater or media room',
	},
	[SpaceRoomCategory.WORKSHOP]: {
		icon: 'mdi:hammer-wrench',
		description: 'DIY workshop or hobby area',
	},
	[SpaceRoomCategory.OTHER]: {
		icon: 'mdi:home-outline',
		description: 'Other or custom room',
	},
};

/**
 * Default templates for zone categories
 */
export const SPACE_ZONE_CATEGORY_TEMPLATES: Record<SpaceZoneCategory, Omit<SpaceCategoryTemplate, 'category'>> = {
	// Floor zones
	[SpaceZoneCategory.FLOOR_GROUND]: {
		icon: 'mdi:home-floor-0',
		description: 'Ground floor level',
	},
	[SpaceZoneCategory.FLOOR_FIRST]: {
		icon: 'mdi:home-floor-1',
		description: 'First floor level',
	},
	[SpaceZoneCategory.FLOOR_SECOND]: {
		icon: 'mdi:home-floor-2',
		description: 'Second floor level',
	},
	[SpaceZoneCategory.FLOOR_BASEMENT]: {
		icon: 'mdi:home-floor-b',
		description: 'Basement level',
	},
	[SpaceZoneCategory.FLOOR_ATTIC]: {
		icon: 'mdi:home-roof',
		description: 'Attic level',
	},
	// Outdoor areas
	[SpaceZoneCategory.OUTDOOR_FRONT_YARD]: {
		icon: 'mdi:home-import-outline',
		description: 'Front yard area',
	},
	[SpaceZoneCategory.OUTDOOR_BACKYARD]: {
		icon: 'mdi:home-export-outline',
		description: 'Backyard area',
	},
	[SpaceZoneCategory.OUTDOOR_DRIVEWAY]: {
		icon: 'mdi:road-variant',
		description: 'Driveway and parking area',
	},
	[SpaceZoneCategory.OUTDOOR_GARDEN]: {
		icon: 'mdi:flower-outline',
		description: 'Garden and landscaped area',
	},
	[SpaceZoneCategory.OUTDOOR_TERRACE]: {
		icon: 'mdi:balcony',
		description: 'Terrace or patio area',
	},
	[SpaceZoneCategory.OUTDOOR_BALCONY]: {
		icon: 'mdi:balcony',
		description: 'Balcony area',
	},
	[SpaceZoneCategory.OUTDOOR_WALKWAY]: {
		icon: 'mdi:walk',
		description: 'Outdoor walkway or path',
	},
	// Security
	[SpaceZoneCategory.SECURITY_PERIMETER]: {
		icon: 'mdi:shield-home-outline',
		description: 'Security perimeter zone',
	},
	// Utility
	[SpaceZoneCategory.UTILITY]: {
		icon: 'mdi:tools',
		description: 'Utility and service zone',
	},
	// Other
	[SpaceZoneCategory.OTHER]: {
		icon: 'mdi:map-marker-outline',
		description: 'Other or custom zone',
	},
};

/**
 * Merged room + zone category templates (computed once)
 */
export const SPACE_ALL_CATEGORY_TEMPLATES: Record<string, Omit<SpaceCategoryTemplate, 'category'>> = {
	...SPACE_ROOM_CATEGORY_TEMPLATES,
	...SPACE_ZONE_CATEGORY_TEMPLATES,
};

/**
 * Get templates for a given space type
 */
export function getTemplatesForType(type: SpaceType): Record<string, Omit<SpaceCategoryTemplate, 'category'>> {
	if (type === SpaceType.ROOM) {
		return SPACE_ROOM_CATEGORY_TEMPLATES;
	}
	if (type === SpaceType.ZONE) {
		return SPACE_ZONE_CATEGORY_TEMPLATES;
	}
	// Synthetic singletons (master, entry) and plugin-contributed types
	// (signage_info_panel, etc.) don't accept categories — return no templates
	// so UI wizard pickers don't surface invalid options. Mirrors
	// `getCategoriesForType` / `isValidCategoryForType`.
	return {};
}

/**
 * Get an icon for a space based on its custom icon, category template, or type default.
 * Mirrors the per-type icon mapping in `view-space-edit.vue` so the iconography
 * is consistent across the admin (this helper is also consumed from the scenes
 * module for cross-module space references).
 */
export function getSpaceIcon(space: { icon: string | null; category: SpaceRoomCategory | SpaceZoneCategory | null; type: SpaceType }): string {
	if (space.icon) {
		return space.icon;
	}
	const categoryTemplate = space.category ? SPACE_ALL_CATEGORY_TEMPLATES[space.category] : undefined;
	if (categoryTemplate) {
		return categoryTemplate.icon;
	}
	switch (space.type) {
		case SpaceType.ROOM:
			return 'mdi:door';
		case SpaceType.ZONE:
			return 'mdi:map-marker-radius-outline';
		case SpaceType.MASTER:
			return 'mdi:home-outline';
		case SpaceType.ENTRY:
			return 'mdi:shield-home-outline';
		case SpaceType.SIGNAGE_INFO_PANEL:
			return 'mdi:monitor-dashboard';
		default:
			// Plugin-contributed space types fall through. Plugins should set
			// `space.icon` to override; this fallback keeps the UI from breaking.
			return 'mdi:shape-outline';
	}
}

// Re-export role enums from OpenAPI-generated types (single source of truth)
export {
	SpacesModuleLightingRole as LightingRole,
	SpacesModuleClimateRole as ClimateRole,
	SpacesModuleCoversRole as CoversRole,
} from '../../openapi.constants';

// Sensor domain roles (not yet present in OpenAPI generator)
export enum SensorRole {
	ENVIRONMENT = 'environment',
	SAFETY = 'safety',
	SECURITY = 'security',
	AIR_QUALITY = 'air_quality',
	ENERGY = 'energy',
	OTHER = 'other',
	HIDDEN = 'hidden',
}

// Helper arrays for role categorization
export const CLIMATE_CONTROL_ROLES = [
	SpacesModuleClimateRole.heating_only,
	SpacesModuleClimateRole.cooling_only,
	SpacesModuleClimateRole.auto,
	SpacesModuleClimateRole.auxiliary,
] as const;

export const CLIMATE_SENSOR_ROLES = [SpacesModuleClimateRole.sensor] as const;

// Climate device category classifications
export const CLIMATE_PRIMARY_CATEGORIES = [
	DevicesModuleDeviceCategory.thermostat,
	DevicesModuleDeviceCategory.heating_unit,
	DevicesModuleDeviceCategory.air_conditioner,
] as const;

export const CLIMATE_AUXILIARY_CATEGORIES = [
	DevicesModuleDeviceCategory.air_dehumidifier,
	DevicesModuleDeviceCategory.air_humidifier,
	DevicesModuleDeviceCategory.air_purifier,
	DevicesModuleDeviceCategory.fan,
] as const;

// Sensor role ordering for consistent UI presentation
export const SENSOR_ROLE_ORDER: SensorRole[] = [
	SensorRole.ENVIRONMENT,
	SensorRole.SAFETY,
	SensorRole.SECURITY,
	SensorRole.AIR_QUALITY,
	SensorRole.ENERGY,
	SensorRole.OTHER,
	SensorRole.HIDDEN,
];

export { DevicesModuleDeviceCategory as DeviceCategory } from '../../openapi.constants';

export enum StatusWidgetType {
	ENERGY = 'energy',
}

export enum EnergyWidgetRange {
	TODAY = 'today',
	WEEK = 'week',
	MONTH = 'month',
}

export interface IStatusWidget {
	type: string;
	order: number;
	settings: Record<string, unknown>;
}

export interface IEnergyWidgetSettings {
	range: EnergyWidgetRange;
	showProduction: boolean;
}

export const ENERGY_WIDGET_DEFAULTS: IEnergyWidgetSettings = {
	range: EnergyWidgetRange.TODAY,
	showProduction: true,
};

export enum FormResult {
	NONE = 'none',
	WORKING = 'working',
	ERROR = 'error',
	OK = 'ok',
}

export type FormResultType = FormResult.NONE | FormResult.WORKING | FormResult.ERROR | FormResult.OK;
