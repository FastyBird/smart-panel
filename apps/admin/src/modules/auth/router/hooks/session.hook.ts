import { type RouteLocation } from 'vue-router';

import { type ConsolaInstance } from 'consola';
import { jwtDecode } from 'jwt-decode';

import * as Sentry from '@sentry/vue';

import { type IStoresManager, isApiRequestTimeout } from '../../../../common';
import { sessionStoreKey } from '../../store/keys';
import type { ITokenPayload } from '../../store/session.store.types';

const sessionHook = async (storesManager: IStoresManager, logger: ConsolaInstance): Promise<boolean | RouteLocation | undefined> => {
	const sessionStore = storesManager.getStore(sessionStoreKey);

	try {
		await sessionStore.initialize();
	} catch (error: unknown) {
		// A timed-out refresh says nothing about the tokens: keep the session, the next navigation initializes again
		if (isApiRequestTimeout(error)) {
			logger.debug('ROUTE GUARD: Session initialization timed out');

			return;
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
				// A timed-out refresh says nothing about the tokens: keep the session, later requests refresh again
				if (isApiRequestTimeout(error)) {
					logger.debug('ROUTE GUARD: Session refresh timed out');

					return;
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
			// A timed-out refresh says nothing about the tokens: keep the session, later requests refresh again
			if (isApiRequestTimeout(error)) {
				logger.debug('ROUTE GUARD: Session refresh timed out');

				return;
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
