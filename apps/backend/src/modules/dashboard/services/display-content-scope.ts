import type { AutomationSummaryModel } from '../../automations/models/automations.model';
import type { DisplaySpaceScope } from '../../displays/services/display-space-scope';
import type { ResolvedHomePage } from '../../displays/services/home-resolution.service';
import type { SceneEntity } from '../../scenes/entities/scenes.entity';

type DisplayDevice = { kind: 'device'; deviceId: string };
type DisplayWeather = { kind: 'weather'; locationId: string | null };
export type DisplayChannel = { kind: 'channel'; deviceId: string; channelId: string; propertyId: string };

export type DisplayPageDependency = { kind: 'cards' | 'tiles' } | DisplayDevice;
export type DisplayTileDependency =
	| { kind: 'none' }
	| DisplayDevice
	| DisplayWeather
	| { kind: 'scene'; sceneId: string };
export type DisplaySourceDependency = DisplayChannel | DisplayWeather;

/**
 * Registered alongside the dashboard type. One synchronous declaration per row, with no recursive
 * expansion or access to the caller's scope. Only the resolver can admit a reference or its children.
 */
export interface DisplayContributor<T, R> {
	plugin: string;
	resolve(entity: T): R;
}

export interface DisplaySceneSummary extends Omit<SceneEntity, 'actions'> {
	/** Use composite dispatch. An acknowledgement without action results cannot confirm the scene. */
	requiresActionResults: boolean;
}

/** Internal selection only. DDS-4 consumes the union in deviceIds. The snapshot must respect the child IDs too. */
export interface DisplayContentScope extends Omit<DisplaySpaceScope, 'content' | 'unavailable'> {
	content: {
		pageIds: string[];
		home: ResolvedHomePage | null;
		cardIds: string[];
		tileIds: string[];
		dataSourceIds: string[];
		channels: DisplayChannel[];
		/** A null entry requests the configured default location. */
		weatherLocationIds: (string | null)[];
		scenes: DisplaySceneSummary[];
		automations: AutomationSummaryModel[];
	};
	unavailable: (DisplaySpaceScope['unavailable'][number] | { kind: 'page' | 'tile' | 'data-source'; count: number })[];
}
