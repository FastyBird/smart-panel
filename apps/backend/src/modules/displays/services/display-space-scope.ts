import { SpaceEntity } from '../../spaces/entities/space.entity';
import { SpaceRoleType } from '../../spaces/spaces.constants';

import type { ResolvedHomePage } from './home-resolution.service';

export type DisplayDomain = 'lights' | 'climate' | 'shading' | 'media' | 'sensors' | 'room-energy';
export type DisplaySystemView = 'room' | DisplayDomain | 'master' | 'entry' | 'signage' | 'security' | 'energy';

export interface DisplayTarget {
	domain: SpaceRoleType.LIGHTING | SpaceRoleType.CLIMATE | SpaceRoleType.COVERS | SpaceRoleType.SENSOR;
	deviceId: string;
	channelId: string | null;
	role: { id: string; value: string; priority: number } | null;
}

export interface DisplayMediaBinding {
	id: string;
	activityKey: string;
	endpointIds: string[];
}

// Report the owning configuration, never the ID of an invisible device/channel or a private page.
export type UnavailableDisplayReference =
	| { kind: 'space' | 'home' | 'master-room' }
	| { kind: 'role' | 'media-binding'; id: string };

export type DisplayScenes = { kind: 'none' | 'triggerable' | 'house-modes' } | { kind: 'space'; spaceIds: string[] };

/** Input to content resolution. Page IDs are visible candidates in home resolution order, not a grant. */
export interface DisplayContentRequirements {
	pageIds: string[];
	home: ResolvedHomePage | null;
	scenes: DisplayScenes;
	automationSpaceIds: string[];
}

export interface DisplayDomainRequirements {
	spaceId: string;
	memberDeviceIds: string[];
	/** The overview pill can need a room summary even when energy is only a standalone home view. */
	energyWidgetRange: 'today' | 'week' | 'month' | null;
	targets: DisplayTarget[];
	mediaBindings: DisplayMediaBinding[];
	views: DisplayDomain[];
}

export interface DisplayBoardRequirements {
	spaceId: string;
	announcements: boolean;
	feed: boolean;
	weather: { locationId: string | null } | null;
}

/** The owning plugin contributes only the dependencies of its system surface. */
export interface DisplaySpaceContribution {
	views: DisplaySystemView[];
	spaceIds?: string[];
	domains?: DisplayDomainRequirements;
	unavailable?: UnavailableDisplayReference[];
	scenes?: DisplayScenes;
	automationSpaceIds?: string[];
	locks?: boolean;
	master?: boolean;
	board?: DisplayBoardRequirements;
}

export interface DisplaySpaceContributor {
	resolve(space: SpaceEntity): Promise<DisplaySpaceContribution> | DisplaySpaceContribution;
}

/** Server-internal delivery requirements. No device history, credentials, command or content authorization. */
export interface DisplaySpaceScope {
	displayId: string;
	assignment: { spaceId: string; type: string | null } | null;
	setupRoomIds: string[] | null;
	spaceIds: string[];
	deviceIds: string[];
	views: DisplaySystemView[];
	domains: DisplayDomainRequirements | null;
	board: DisplayBoardRequirements | null;
	summaries: {
		security: 'alerts' | 'overview-and-alerts';
		/** The standalone view is conditional on the existing home support probe. */
		energy: 'home' | 'room' | null;
		/** Whole-home online counts, per-room counts and temperature. Details only for the open room. */
		master: { roomIds: string[]; openRoomId: string | null } | null;
	};
	/** null disables ring delivery even for devices selected for another reason. */
	doorbellDeviceIds: string[] | null;
	content: DisplayContentRequirements;
	unavailable: UnavailableDisplayReference[];
}
