import { type RouteLocationNormalized, type RouteLocationRaw } from 'vue-router';

import { type ConsolaInstance } from 'consola';
import { jwtDecode } from 'jwt-decode';

import * as Sentry from '@sentry/vue';

import { type IStoresManager, isApiRequestTimeout } from '../../../../common';
import { RouteNames } from '../../auth.constants';
import { sessionStoreKey } from '../../store/keys';
import type { ITokenPayload, SessionStore } from '../../store/session.store.types';
import { resolveSignInRedirect } from '../../utils/sign-in-redirect';
import { routeRequiresAuthentication } from '../guards/authenticated.guard';

export interface ISessionHookNavigation {
	to: RouteLocationNormalized;
	from: RouteLocationNormalized;
	// Tell the user the server did not answer in time (translated message)
	onTimeout: () => void;
}

const isTokenExpired = (token: string): boolean => {
	try {
		return new Date().getTime() / 1000 >= jwtDecode<ITokenPayload>(token).exp;
	} catch {
		return true;
	}
};

// Signed in with an access token that can still be used for requests
const hasUsableSession = (sessionStore: SessionStore): boolean => {
	const accessToken = sessionStore.accessToken();

	return sessionStore.isSignedIn() && accessToken !== null && !isTokenExpired(accessToken);
};

/**
 * A timed-out request says nothing about the tokens, so the session (and its refresh cookie) is kept.
 * When it left no usable session for a route that needs one - nothing loaded, or a loaded session whose
 * access token has expired - the authenticated guard must not let the user through: stay on the current
 * route, or - on the very first navigation, when there is no route to stay on - open sign-in with the
 * destination preserved. The next navigation initializes again.
 */
const timedOut = (
	sessionStore: SessionStore,
	logger: ConsolaInstance,
	stage: string,
	navigation: ISessionHookNavigation | undefined
): false | RouteLocationRaw | undefined => {
	logger.debug(`ROUTE GUARD: ${stage} timed out`);

	if (typeof navigation === 'undefined' || hasUsableSession(sessionStore) || !routeRequiresAuthentication(navigation.to)) {
		return;
	}

	navigation.onTimeout();

	if (navigation.from.matched.length > 0) {
		return false;
	}

	const redirect = resolveSignInRedirect(navigation.to.fullPath);

	return { name: RouteNames.SIGN_IN, ...(redirect !== null ? { query: { redirect } } : {}) };
};

const sessionHook = async (
	storesManager: IStoresManager,
	logger: ConsolaInstance,
	navigation?: ISessionHookNavigation
): Promise<boolean | RouteLocationRaw | undefined> => {
	const sessionStore = storesManager.getStore(sessionStoreKey);

	try {
		await sessionStore.initialize();
	} catch (error: unknown) {
		if (isApiRequestTimeout(error)) {
			return timedOut(sessionStore, logger, 'Session initialization', navigation);
		}

		sessionStore.clear();

		if (import.meta.env.PROD) {
			Sentry.captureException(error);
		} else {
			logger.debug('ROUTE GUARD: Session initialization failed');
		}

		return;
	}

	// ///////////////////////////////
	// Both tokens cookies are present
	// ///////////////////////////////
	if (sessionStore.accessToken() && sessionStore.refreshToken()) {
		const decodedAccessToken = jwtDecode<ITokenPayload>(sessionStore.accessToken()!);
		const decodedRefreshToken = jwtDecode<ITokenPayload>(sessionStore.refreshToken()!);

		// Check if the refresh token is expired
		if (new Date().getTime() / 1000 >= new Date(decodedRefreshToken.exp * 1000).getTime() / 1000) {
			sessionStore.clear();

			logger.debug('ROUTE GUARD: Refresh token is expired');

			return;
		}

		// Check if access token is expired
		if (new Date().getTime() / 1000 >= new Date(decodedAccessToken.exp * 1000).getTime() / 1000) {
			// ///////////////////////////////
			// Perform session refresh process
			// ///////////////////////////////
			try {
				if (!(await sessionStore.refresh())) {
					// Session refreshing failed
					sessionStore.clear();

					logger.debug('ROUTE GUARD: Session refresh failed');

					return;
				}
			} catch (error: unknown) {
				if (isApiRequestTimeout(error)) {
					return timedOut(sessionStore, logger, 'Session refresh', navigation);
				}

				// Session refreshing failed
				sessionStore.clear();

				if (import.meta.env.PROD) {
					Sentry.captureException(error);
				} else {
					logger.debug('ROUTE GUARD: Session refresh failed with unknown error');
				}

				return;
			}
		}

		if (sessionStore.profile === null) {
			// ///////////////////////////////////////
			// Session profile is not loaded in store
			// Try to load session profile from server
			// ///////////////////////////////////////
			try {
				if (!(await sessionStore.get())) {
					// Fetching profile failed
					sessionStore.clear();

					logger.debug('ROUTE GUARD: User fetch failed');

					return;
				}
			} catch (error: unknown) {
				if (isApiRequestTimeout(error)) {
					return timedOut(sessionStore, logger, 'User fetch', navigation);
				}

				// Fetching user failed
				sessionStore.clear();

				if (import.meta.env.PROD) {
					Sentry.captureException(error);
				} else {
					logger.debug('ROUTE GUARD: User fetch failed with unknown error');
				}
			}
		}

		// /////////////////////////////////////////
		// Try to refresh session with refresh token
		// /////////////////////////////////////////
	} else if (sessionStore.refreshToken() !== null) {
		try {
			if (!(await sessionStore.refresh())) {
				// Session refreshing failed
				sessionStore.clear();

				logger.debug('ROUTE GUARD: Session refresh failed');

				return;
			}
		} catch (error: unknown) {
			if (isApiRequestTimeout(error)) {
				return timedOut(sessionStore, logger, 'Session refresh', navigation);
			}

			// Session refreshing failed
			sessionStore.clear();

			if (import.meta.env.PROD) {
				Sentry.captureException(error);
			} else {
				logger.debug('ROUTE GUARD: Session refresh failed with unknown error');
			}
		}

		// ///////////////////////////////////////////////////////////////////////
		// Both tokens are missing, we could not continue with authenticated user
		// ///////////////////////////////////////////////////////////////////////
	} else {
		sessionStore.clear();
	}
};

export default sessionHook;
