import type { IPage } from './store/pages.store.types';

/*
 * The displays a page is chosen on that still exist. Removing a display drops it from the pages it was chosen on, but
 * the pages store keeps its ID until the pages load again, so IDs no longer among `knownDisplayIds` are left out. An
 * empty result means the page shows on every display. With `knownDisplayIds` null (the displays not loaded yet) the
 * chosen IDs are kept as they are.
 */
export const pageDisplayIds = (page: Pick<IPage, 'displays'>, knownDisplayIds: string[] | null): string[] => {
	const ids = page.displays ?? [];

	return knownDisplayIds === null ? ids : ids.filter((id) => knownDisplayIds.includes(id));
};
