import type { RouteLocationNormalized, RouteLocationRaw, RouteRecordRaw } from 'vue-router';

import type { IStoresManager } from '../../../../common';
import { RouteNames } from '../../auth.constants';
import { sessionStoreKey } from '../../store/keys';

export const GUARD_NAME = 'authenticated';

export const routeRequiresAuthentication = (to: Pick<RouteRecordRaw, 'meta'>): boolean => {
	const toGuards: string[] | Record<string, unknown> | null =
		to.meta && 'guards' in to.meta ? (to.meta.guards as string[] | Record<string, unknown>) : [];

	return !!toGuards && ((Array.isArray(toGuards) && toGuards.includes(GUARD_NAME)) || (typeof toGuards === 'object' && GUARD_NAME in toGuards));
};

/** Whether the page is of no use without a session. The lock screen has no guard, but only a session can be unlocked. */
export const pageRequiresSession = (page: Pick<RouteLocationNormalized, 'matched'>): boolean =>
	page.matched.some((route) => routeRequiresAuthentication(route) || route.name === RouteNames.LOCK);

const authenticatedGuard = (storesManager: IStoresManager, to: RouteRecordRaw): Error | boolean | RouteLocationRaw => {
	const sessionStore = storesManager.getStore(sessionStoreKey);

	if (!sessionStore.isSignedIn() && routeRequiresAuthentication(to)) {
		const fullPath = 'fullPath' in to && typeof to.fullPath === 'string' ? to.fullPath : undefined;

		return {
			name: RouteNames.SIGN_IN,
			...(fullPath?.startsWith('/mcp-oauth-consent?') ? { query: { redirect: fullPath } } : {}),
		};
	}

	return true;
};

export default authenticatedGuard;
