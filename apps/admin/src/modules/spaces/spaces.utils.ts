import { SpaceType } from './spaces.constants';
import type { ISpace } from './store/spaces.store.types';

/**
 * Canonicalize a space name for comparison
 * - trim whitespace
 * - convert to lowercase
 * - collapse multiple spaces
 * - normalize separators (_, - → space)
 * - remove diacritics
 *
 * @param name - The space name to canonicalize
 * @returns The canonicalized name
 */
export function canonicalizeSpaceName(name: string): string {
	return name
		.trim()
		.toLowerCase()
		.replace(/[-_]/g, ' ')
		.replace(/\s+/g, ' ')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '');
}

/**
 * Check if two space names are equivalent when canonicalized
 *
 * @param name1 - First space name
 * @param name2 - Second space name
 * @returns True if the names are equivalent
 */
export function areSpaceNamesEquivalent(name1: string, name2: string): boolean {
	return canonicalizeSpaceName(name1) === canonicalizeSpaceName(name2);
}

/**
 * One group of the spaces list in its By zone view: the rooms of one zone, or every space that is in no zone
 * (rooms without a parent, the zones themselves and the other space types)
 */
export interface ISpacesZoneGroup {
	// `zone:<id>`, or `none` for the spaces in no zone
	id: string;
	// The zone the rooms belong to; null for the spaces in no zone
	zone: ISpace | null;
	// The spaces of this group in the list order
	spaceIds: ISpace['id'][];
}

export const SPACES_NO_ZONE_GROUP_ID = 'none';

/**
 * Reorder the list so each zone's rooms follow each other, zone by zone, and the spaces in no zone come last. The
 * order inside a group stays the list order (the chosen sort). Zones go in their display order, then by name.
 *
 * @param spaces - The listed spaces, filtered and sorted
 * @param allSpaces - Every space, to find the zones a listed room belongs to even when the zones are filtered out
 */
export function groupSpacesByZone(spaces: ISpace[], allSpaces: ISpace[]): { spaces: ISpace[]; groups: ISpacesZoneGroup[] } {
	const zones = allSpaces
		.filter((space) => space.type === SpaceType.ZONE && !space.draft)
		.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

	const zoneIds = new Set<string>(zones.map((zone) => zone.id));

	const groups: ISpacesZoneGroup[] = [];
	const ordered: ISpace[] = [];

	for (const zone of zones) {
		const members = spaces.filter((space) => space.type === SpaceType.ROOM && space.parentId === zone.id);

		if (members.length > 0) {
			groups.push({ id: `zone:${zone.id}`, zone, spaceIds: members.map((space) => space.id) });
			ordered.push(...members);
		}
	}

	const rest = spaces.filter((space) => !(space.type === SpaceType.ROOM && space.parentId !== null && zoneIds.has(space.parentId)));

	if (rest.length > 0) {
		groups.push({ id: SPACES_NO_ZONE_GROUP_ID, zone: null, spaceIds: rest.map((space) => space.id) });
		ordered.push(...rest);
	}

	return { spaces: ordered, groups };
}

/**
 * Cut the By zone list into list pages at group boundaries: a group that fits on the page it would start on stays
 * whole there, otherwise it starts a new page. A group longer than a page fills whole pages of its own and its last
 * rows share a page with the groups after it. The table repeats a group's header on every page it continues on.
 *
 * @param spaces - The grouped list, in group order (see groupSpacesByZone)
 * @param groups - Its groups
 * @param size - The page size
 * @returns The list pages; one empty page when there is nothing to list
 */
export function paginateSpacesByGroup(spaces: ISpace[], groups: ISpacesZoneGroup[], size: number): ISpace[][] {
	const byId = new Map<string, ISpace>(spaces.map((space) => [space.id, space]));
	const pageSize = Math.max(1, size);

	const pages: ISpace[][] = [];
	let current: ISpace[] = [];

	for (const group of groups) {
		const members = group.spaceIds.map((id) => byId.get(id)).filter((space): space is ISpace => space !== undefined);

		if (members.length === 0) {
			continue;
		}

		if (current.length > 0 && current.length + members.length > pageSize) {
			pages.push(current);
			current = [];
		}

		for (const space of members) {
			if (current.length === pageSize) {
				pages.push(current);
				current = [];
			}

			current.push(space);
		}
	}

	if (current.length > 0 || pages.length === 0) {
		pages.push(current);
	}

	return pages;
}
