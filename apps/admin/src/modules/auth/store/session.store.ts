import { ref } from 'vue';
import { useCookies } from 'vue3-cookies';

import { type Pinia, defineStore } from 'pinia';

import { jwtDecode } from 'jwt-decode';

import { MODULES_PREFIX } from '../../../app.constants';
import { ApiRequestTimeoutError, getErrorReason, isApiRequestTimeout, useBackend, useLogger } from '../../../common';
import type { AuthModuleGetProfileOperation, AuthModuleRegisterOperation, UsersModuleUpdateUserOperation } from '../../../openapi.constants';
import { type IUser, USERS_MODULE_PREFIX, transformUserResponse } from '../../users';
import {
	ACCESS_TOKEN_COOKIE_NAME,
	AUTH_MODULE_PREFIX,
	AccessTokenType,
	REFRESH_TOKEN_COOKIE_NAME,
	SESSION_REFRESH_TIMEOUT_MS,
} from '../auth.constants';
import { AuthApiException, AuthException, AuthLoginException } from '../auth.exceptions';

import { TokenPairSchema } from './session.store.schemas';
import type {
	ISessionCreateActionPayload,
	ISessionEditActionPayload,
	ISessionRegisterActionPayload,
	ISessionStateSemaphore,
	ITokenPair,
	ITokenPayload,
	SessionStore,
	SessionStoreSetup,
} from './session.store.types';
import { transformTokenPairResponse } from './session.transformers';

const defaultSemaphore: ISessionStateSemaphore = {
	fetching: false,
	creating: false,
	registering: false,
	updating: false,
};

export const useSession = defineStore<'auth_module-session', SessionStoreSetup>('auth_module-session', (): SessionStoreSetup => {
	const backend = useBackend();
	const logger = useLogger();

	const { cookies } = useCookies();

	const semaphore = ref<ISessionStateSemaphore>({ ...defaultSemaphore });

	const sessionGeneration = ref(0);
	const tokenPair = ref<ITokenPair | null>(null);
	const profile = ref<IUser | null>(null);

	const accessToken = (): string | null => tokenPair.value?.accessToken ?? null;

	const refreshToken = (): string | null => tokenPair.value?.refreshToken ?? null;

	const isSignedIn = (): boolean => tokenPair.value !== null && profile.value !== null;

	const isExpired = (): boolean => {
		if (tokenPair.value === null) {
			return false;
		}

		const expiration = tokenPair.value.expiration;

		return expiration === null || expiration.getTime() < new Date().getTime();
	};

	let pendingGetPromise: Promise<IUser> | undefined;
	let pendingRefreshPromise: Promise<boolean> | undefined;

	const initialize = async (): Promise<boolean> => {
		if (tokenPair.value !== null) {
			return false;
		}

		const generation = sessionGeneration.value;
		const accessTokenCookie = readCookie(ACCESS_TOKEN_COOKIE_NAME);
		const refreshTokenCookie = readCookie(REFRESH_TOKEN_COOKIE_NAME);

		if (refreshTokenCookie === null) {
			// Refresh token is missing, user is considered as logged out
			clear();

			return false;
		}

		if (accessTokenCookie !== null) {
			const decodedAccessToken = jwtDecode<ITokenPayload>(accessTokenCookie);

			// Rebuild session instance from stored cookies
			const parsedSession = TokenPairSchema.safeParse({
				accessToken: accessTokenCookie,
				refreshToken: refreshTokenCookie,
				expiration: decodedAccessToken.exp ? decodedAccessToken.exp * 1000 : null,
				type: AccessTokenType.BEARER,
			});

			if (parsedSession.success) {
				tokenPair.value = parsedSession.data;
			} else {
				logger.error('Schema validation failed with:', parsedSession.error);

				clear();

				return false;
			}
		} else {
			try {
				// Access token is missing, need to refresh tokens
				const refreshed = await refresh();
				if (generation !== sessionGeneration.value) return false;

				if (!refreshed) {
					clear();

					return false;
				}
			} catch (error: unknown) {
				if (generation !== sessionGeneration.value) return false;

				// A timed-out refresh says nothing about the tokens: keep the refresh token so a later attempt can use it
				if (isApiRequestTimeout(error)) {
					throw error;
				}

				clear();

				if (error instanceof AuthApiException) {
					throw error;
				}

				throw new AuthException('Failed to initialize session.', error instanceof Error ? error : undefined);
			}
		}

		try {
			// Get user profile info
			await get();

			return generation === sessionGeneration.value;
		} catch (error: unknown) {
			if (generation !== sessionGeneration.value) return false;

			// A timeout (also of a refresh the auth middleware ran for this request) says nothing about the tokens: keep them
			if (isApiRequestTimeout(error) || error instanceof AuthApiException) {
				throw error;
			}

			throw new AuthException('Failed to initialize session.', error instanceof Error ? error : undefined);
		}
	};

	const clear = (): void => {
		sessionGeneration.value++;
		pendingGetPromise = undefined;
		pendingRefreshPromise = undefined;
		semaphore.value = { ...defaultSemaphore };

		tokenPair.value = null;
		profile.value = null;

		deleteCookie(ACCESS_TOKEN_COOKIE_NAME);
		deleteCookie(REFRESH_TOKEN_COOKIE_NAME);
	};

	const get = async (): Promise<IUser> => {
		if (typeof pendingGetPromise !== 'undefined') {
			return pendingGetPromise;
		}

		const generation = sessionGeneration.value;
		const getPromise = (async (): Promise<IUser> => {
			if (semaphore.value.fetching) {
				throw new AuthException('Already fetching profile.');
			}

			semaphore.value.fetching = true;

			try {
				const { data: responseData, error } = await backend.client.GET(`/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/profile`);

				if (generation !== sessionGeneration.value) throw new AuthException('Session changed.');
				if (typeof responseData !== 'undefined') {
					profile.value = transformUserResponse(responseData.data);

					return profile.value;
				}

				let errorReason: string | null = 'Failed to get profile.';

				if (error) {
					errorReason = getErrorReason<AuthModuleGetProfileOperation>(error, errorReason);
				}

				throw new AuthException(errorReason);
			} finally {
				if (generation === sessionGeneration.value) semaphore.value.fetching = false;
			}
		})();

		pendingGetPromise = getPromise;

		try {
			return await getPromise;
		} finally {
			if (pendingGetPromise === getPromise) pendingGetPromise = undefined;
		}
	};

	const create = async (payload: ISessionCreateActionPayload): Promise<IUser> => {
		if (semaphore.value.creating) {
			throw new AuthException('Already creating session.');
		}

		let generation = sessionGeneration.value;
		semaphore.value.creating = true;

		try {
			const {
				data: responseData,
				error,
				response,
			} = await backend.client.POST(`/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/login`, {
				body: {
					data: {
						username: payload.data.username,
						password: payload.data.password,
					},
				},
			});

			if (generation !== sessionGeneration.value) throw new AuthException('Session changed.');
			if (typeof responseData !== 'undefined') {
				clear();
				generation = sessionGeneration.value;
				semaphore.value.creating = true;
				tokenPair.value = transformTokenPairResponse(responseData.data);

				writeCookie(ACCESS_TOKEN_COOKIE_NAME, responseData.data.access_token);

				writeCookie(REFRESH_TOKEN_COOKIE_NAME, responseData.data.refresh_token);

				return await get();
			}

			let errorReason: string | null = 'Failed to create user session.';

			if (error) {
				errorReason = getErrorReason<AuthModuleRegisterOperation>(error, errorReason);
			}

			throw new AuthLoginException(errorReason, response?.status, response?.headers.get('Retry-After'));
		} finally {
			if (generation === sessionGeneration.value) semaphore.value.creating = false;
		}
	};

	const edit = async (payload: ISessionEditActionPayload): Promise<boolean> => {
		if (semaphore.value.updating) {
			throw new AuthException('Profile is already being updated.');
		}

		// Verify the user being edited is the current profile
		if (profile.value === null || profile.value.id !== payload.id) {
			throw new AuthException('Cannot edit profile for a different user.');
		}

		semaphore.value.updating = true;

		try {
			// Build the update request body
			const updateData: Record<string, unknown> = {};

			if (typeof payload.data.firstName !== 'undefined') {
				updateData.first_name = payload.data.firstName;
			}

			if (typeof payload.data.lastName !== 'undefined') {
				updateData.last_name = payload.data.lastName;
			}

			if (typeof payload.data.email !== 'undefined') {
				updateData.email = payload.data.email;
			}

			if (typeof payload.data.language !== 'undefined') {
				updateData.language = payload.data.language;
			}

			// Handle password change
			if (typeof payload.data.password !== 'undefined') {
				updateData.password = payload.data.password.new;
				updateData.current_password = payload.data.password.current;
			}

			const { data: responseData, error } = await backend.client.PATCH(`/${MODULES_PREFIX}/${USERS_MODULE_PREFIX}/users/{id}`, {
				params: {
					path: { id: payload.id },
				},
				body: {
					data: updateData,
				},
			});

			if (typeof responseData !== 'undefined') {
				// Update the local profile with the response
				profile.value = transformUserResponse(responseData.data);

				return true;
			}

			let errorReason: string | null = 'Failed to update profile.';

			if (error) {
				errorReason = getErrorReason<UsersModuleUpdateUserOperation>(error, errorReason);
			}

			throw new AuthApiException(errorReason);
		} finally {
			semaphore.value.updating = false;
		}
	};

	const register = async (payload: ISessionRegisterActionPayload): Promise<boolean> => {
		if (semaphore.value.registering) {
			throw new AuthException('Registration is already in progress.');
		}

		semaphore.value.registering = true;

		try {
			const { error, response } = await backend.client.POST(`/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/register`, {
				body: {
					data: {
						username: payload.data.username,
						password: payload.data.password,
						first_name: payload.data.firstName ?? undefined,
						last_name: payload.data.lastName ?? undefined,
						email: payload.data.email ?? undefined,
					},
				},
			});

			// Register endpoint returns 204 No Content on success
			if (response.ok) {
				return true;
			}

			let errorReason: string | null = 'Failed to register user.';

			if (error) {
				errorReason = getErrorReason<AuthModuleRegisterOperation>(error, errorReason);
			}

			throw new AuthApiException(errorReason);
		} finally {
			semaphore.value.registering = false;
		}
	};

	/**
	 * Each caller gives up on a refresh after SESSION_REFRESH_TIMEOUT_MS; the request itself does not. The backend revokes the
	 * presented refresh token before it issues the new pair, so aborting the request could lose a refresh the server already
	 * completed and leave only a revoked refresh cookie behind.
	 */
	const withRefreshDeadline = (request: Promise<boolean>): Promise<boolean> =>
		new Promise<boolean>((resolve, reject) => {
			const timer = setTimeout(() => reject(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS)), SESSION_REFRESH_TIMEOUT_MS);

			request.then(
				(refreshed) => {
					clearTimeout(timer);
					resolve(refreshed);
				},
				(error: unknown) => {
					clearTimeout(timer);
					reject(error);
				}
			);
		});

	const refresh = async (): Promise<boolean> => {
		// A refresh still running - also one its earlier callers gave up on - is joined, never sent again: its refresh token
		// may already be rotated, and presenting it again would only be rejected.
		if (typeof pendingRefreshPromise !== 'undefined') {
			return withRefreshDeadline(pendingRefreshPromise);
		}

		const generation = sessionGeneration.value;
		const refreshPromise = (async (): Promise<boolean> => {
			if (semaphore.value.updating) {
				return false;
			}

			deleteCookie(ACCESS_TOKEN_COOKIE_NAME);

			const refreshToken = readCookie(REFRESH_TOKEN_COOKIE_NAME);

			if (refreshToken === null) {
				deleteCookie(REFRESH_TOKEN_COOKIE_NAME);

				return false;
			}

			semaphore.value.updating = true;

			try {
				const { data: responseData } = await backend.client.POST(`/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/refresh`, {
					body: {
						data: {
							token: refreshToken,
						},
					},
					// No tighter limit than the client's default: a late answer still has to be saved (see `withRefreshDeadline`)
				});

				if (generation !== sessionGeneration.value) return false;
				if (typeof responseData !== 'undefined') {
					tokenPair.value = transformTokenPairResponse(responseData.data);

					writeCookie(ACCESS_TOKEN_COOKIE_NAME, responseData.data.access_token);

					writeCookie(REFRESH_TOKEN_COOKIE_NAME, responseData.data.refresh_token);

					return true;
				}

				deleteCookie(REFRESH_TOKEN_COOKIE_NAME);

				return false;
			} finally {
				if (generation === sessionGeneration.value) semaphore.value.updating = false;
			}
		})();

		pendingRefreshPromise = refreshPromise;

		// Kept until the request itself settles, not until its callers give up. The handlers also keep a failure nobody waits
		// for any more from surfacing as an unhandled rejection.
		const settle = (): void => {
			if (pendingRefreshPromise === refreshPromise) pendingRefreshPromise = undefined;
		};

		refreshPromise.then(settle, settle);

		return withRefreshDeadline(refreshPromise);
	};

	const readCookie = (name: string): string | null => {
		if (cookies.get(name) !== null && typeof cookies.get(name) !== 'undefined' && cookies.get(name) !== '') {
			return cookies.get(name);
		}

		return null;
	};

	const writeCookie = (name: string, value: string): void => {
		const decodedValue = jwtDecode<ITokenPayload>(value);

		cookies.set(name, value, new Date(decodedValue.exp * 1000).toUTCString(), '/');
	};

	const deleteCookie = (name: string): void => {
		cookies.remove(name);
	};

	return {
		sessionGeneration,
		semaphore,
		tokenPair,
		profile,
		accessToken,
		refreshToken,
		isSignedIn,
		isExpired,
		initialize,
		clear,
		get,
		create,
		edit,
		register,
		refresh,
	};
});

export const registerSessionStore = (pinia: Pinia): SessionStore => {
	return useSession(pinia);
};
