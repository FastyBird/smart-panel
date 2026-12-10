import type { RouteLocationRaw } from 'vue-router';

import type { ISpace } from '../store/spaces.store.types';

import { useSpacesPlugins } from './useSpacesPlugins';

export interface IUseSpaceConfigureRoute {
	// The space's configure page, or null when its type has none
	configureRoute: (space: ISpace) => RouteLocationRaw | null;
}

/*
 * A space's primary view is the configure page its plugin registers. The list row opens it, and the row actions show
 * a Configure button for it.
 */
export const useSpaceConfigureRoute = (): IUseSpaceConfigureRoute => {
	const { getByType } = useSpacesPlugins();

	const configureRoute = (space: ISpace): RouteLocationRaw | null => {
		const route = getByType(space.type)?.routes?.configure;

		if (!route) {
			return null;
		}

		return typeof route === 'function' ? route(space.id) : route;
	};

	return { configureRoute };
};
