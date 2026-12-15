import { ref } from 'vue';

import { type Pinia, defineStore } from 'pinia';

import { MODULES_PREFIX } from '../../../app.constants';
import { ApiRequestTimeoutError, getErrorReason, isApiRequestTimeout, useBackend, useLogger } from '../../../common';
import type { AuthModuleGetProfileOperation, AuthModuleRegisterOperation, UsersModuleUpdateUserOperation } from '../../../openapi.constants';
import { type IUser, USERS_MODULE_PREFIX, transformUserResponse } from '../../users';
import { AUTH_MODULE_PREFIX, SESSION_REFRESH_TIMEOUT_MS, SESSION_TRANSPORT_HEADER, SESSION_TRANSPORT_STORAGE } from '../auth.constants';
import { AuthApiException, AuthException, AuthLoginException, AuthPendingLogoutException, AuthSessionUnavailableException } from '../auth.exceptions';
import { createSessionLock } from '../utils/session-lock';
import {
	type SessionTransport,
	addUnrevokedRefreshToken,
	clearPendingLogout,
	ensureSignOutStamp,
	readLegacyRefreshToken,
	readPendingLogout,
	readSignOutStamp,
	readStoredRefreshToken,
	readUnrevokedRefreshTokens,
	removeLegacySessionCookies,
	removeStoredRefreshToken,
	removeUnrevokedRefreshToken,
	resolveSessionTransport,
	sessionRequestCredentials,
	writePendingLogout,
	writeSignOutStamp,
	writeStoredRefreshToken,
} from '../utils/session-transport';

import type {
	ISessionCreateActionPayload,
	ISessionEditActionPayload,
	ISessionRegisterActionPayload,
	ISessionStateSemaphore,
	ITokenPair,
	SessionRefreshResult,
	SessionStore,
	SessionStoreSetup,
} from './session.store.types';
import { transformTokenPairResponse } from './session.transformers';

const transportHeaders = (transport: SessionTransport): Record<string, string> =>
	transport === 'storage' ? { [SESSION_TRANSPORT_HEADER]: SESSION_TRANSPORT_STORAGE } : {};

// A refresh's result, with the sign-out stamp it read right before it selected the session to refresh
interface SessionRefreshOutcome {
	result: SessionRefreshResult;
	signOutStamp: string | null;
}

// The backend answers a refresh token it will not take with 403 (401 and 404 on older versions); 400 is a malformed one
const isRejection = (status: number): boolean => status === 400 || status === 401 || status === 403 || status === 404;

const defaultSemaphore: ISessionStateSemaphore = {
	fetching: false,
	creating: false,
	registering: false,
	updating: false,
};

export const useSession = defineStore<'auth_module-session', SessionStoreSetup>('auth_module-session', (): SessionStoreSetup => {
	const backend = useBackend();
	const logger = useLogger();

	const semaphore = ref<ISessionStateSemaphore>({ ...defaultSemaphore });

	const sessionGeneration = ref(0);
	const tokenPair = ref<ITokenPair | null>(null);
	const profile = ref<IUser | null>(null);

	const accessToken = (): string | null => tokenPair.value?.accessToken ?? null;

	const isSignedIn = (): boolean => tokenPair.value !== null && profile.value !== null;

	const isExpired = (): boolean => {
		if (tokenPair.value === null) {
			return false;
		}

		const expiration = tokenPair.value.expiration;

		return expiration === null || expiration.getTime() < new Date().getTime();
	};

	let pendingGetPromise: Promise<IUser> | undefined;
	let pendingRefreshPromise: Promise<SessionRefreshOutcome> | undefined;
	// Whether `pendingRefreshPromise` migrates a legacy token; only a caller that asked for the same kind may join it
	let pendingRefreshMigrates = false;
	let pendingLogoutPromise: Promise<boolean> | undefined;

	// Held by every request that changes the session (sign-in, refresh, sign-out), across the tabs of the browser
	const sessionLock = createSessionLock();

	/**
	 * Restores the session after a page load. The access token only ever lives in memory, so this always refreshes: from the
	 * HttpOnly cookie, or from the stored refresh token inside a frame. A refresh token left in the script-readable cookies
	 * of an earlier admin version is used once instead, so an upgrade does not sign anybody out; that cookie goes once the
	 * backend has answered. After a sign-out the backend never confirmed, nothing is restored: the sign-out is sent again.
	 */
	const initialize = async (): Promise<boolean> => {
		if (tokenPair.value !== null) {
			return false;
		}

		const generation = sessionGeneration.value;

		// Sessions still to revoke: earlier ones a sign-in replaced before their sign-out was confirmed, and sign-ins that
		// answered after a sign-out. Revoked before the refresh, which could otherwise restore a late sign-in from the
		// refresh cookie it set. Nothing is sent when none is listed; a backend that does not answer holds the page load
		// back no longer than a refresh would.
		await withinRefreshDeadline(retryUnrevokedRefreshTokens());
		if (generation !== sessionGeneration.value) return false;

		const transport = resolveSessionTransport();

		// A revocation of a cookie-transport sign-in the backend has not confirmed: the refresh cookie may still hold that
		// late sign-in, so like an unconfirmed sign-out nothing is restored from it. The backend confirms the sign-out of
		// any token it can read (an unknown, expired or revoked one included), so this lasts only while it cannot be
		// reached. A storage-transport entry (a framed admin sharing this storage) never stood for the refresh cookie.
		if (transport === 'cookie' && readUnrevokedRefreshTokens('cookie').length > 0) {
			clear();

			return false;
		}

		const pending = readPendingLogout(transport);

		if (pending !== null) {
			removeLegacySessionCookies();

			const confirmed = await retryPendingLogout();
			if (generation !== sessionGeneration.value) return false;

			// A framed sign-in that answered while that sign-out was pending stored its own refresh token: once the
			// sign-out is confirmed, that newer session is restored. Never the signed-out token, and nothing while any
			// sign-out is still unconfirmed. A refresh cookie may still hold the signed-out session, so it is not tried.
			const storedRefreshToken = transport === 'storage' ? readStoredRefreshToken() : null;

			if (!confirmed || readPendingLogout(transport) !== null || storedRefreshToken === null || storedRefreshToken === pending.token) {
				clear();

				return false;
			}
		}

		removeLegacySessionCookies({ keepRefreshToken: true });

		// The sign-out stamp the refresh that restored the session read right before it was sent: a sign-out in another
		// tab since then changes it, also once its pending marker is gone again. Sign-outs that came before that refresh
		// ended an earlier session, not the one it restored.
		let signOutStamp: string | null = null;

		try {
			// Only a hint: the cookie is read again once the session lock is held, as another tab may move it over first
			const legacyOutcome = readLegacyRefreshToken() !== null ? await refreshWithStamp(true) : null;
			if (generation !== sessionGeneration.value) return false;

			const legacyResult = legacyOutcome?.result ?? null;

			// The legacy token may still hold a session: restoring the one of the refresh cookie now would keep the legacy
			// cookie, and a later page load could bring that older session back over it. Tried again on the next load.
			if (legacyResult === 'unavailable') {
				throw new AuthSessionUnavailableException('The session could not be restored right now.');
			}

			const outcome = legacyOutcome !== null && legacyOutcome.result === 'refreshed' ? legacyOutcome : await refreshWithStamp();
			if (generation !== sessionGeneration.value) return false;

			const { result } = outcome;

			signOutStamp = outcome.signOutStamp;

			if (result !== 'refreshed') {
				// The backend could not answer: the refresh cookie (or stored token) is kept for a later attempt
				if (result === 'unavailable') {
					throw new AuthSessionUnavailableException('The session could not be restored right now.');
				}

				// No session to restore: no cookie, no stored token, or the backend rejected it
				clear();

				return false;
			}
		} catch (error: unknown) {
			if (generation !== sessionGeneration.value) return false;

			// A timed-out or unavailable refresh says nothing about the session: the refresh cookie (or stored token) is
			// kept for a later attempt
			if (isApiRequestTimeout(error) || error instanceof AuthSessionUnavailableException) {
				throw error;
			}

			clear();

			if (error instanceof AuthApiException) {
				throw error;
			}

			throw new AuthException('Failed to initialize session.', error instanceof Error ? error : undefined);
		}

		// Another tab may have signed out while the refresh was in flight: its marker is written before it waits for the
		// session lock, and the refresh checked it only before it was sent. The restored session must not outlive it.
		if (signedOutMeanwhile(transport, signOutStamp)) return false;

		try {
			// Get user profile info
			await get();

			if (generation !== sessionGeneration.value) return false;

			return !signedOutMeanwhile(transport, signOutStamp);
		} catch (error: unknown) {
			if (generation !== sessionGeneration.value) return false;

			// A sign-out came during the profile load: whatever its error was, the restored session ends with it
			if (signedOutMeanwhile(transport, signOutStamp)) return false;

			// A timeout or an unavailable backend (also in a refresh the auth middleware ran for this request) says nothing
			// about the tokens: keep them
			if (isApiRequestTimeout(error) || error instanceof AuthSessionUnavailableException || error instanceof AuthApiException) {
				throw error;
			}

			throw new AuthException('Failed to initialize session.', error instanceof Error ? error : undefined);
		}
	};

	/**
	 * Whether a sign-out - also another tab's - is pending, or came since the restoring refresh read `signOutStamp`: another tab's
	 * sign-out can be confirmed, and its marker dropped, before the restore checks it. When it is, the session this tab
	 * holds is cleared: it must not come back after that sign-out.
	 */
	const signedOutMeanwhile = (transport: SessionTransport, signOutStamp: string | null): boolean => {
		if (readPendingLogout(transport) === null && readSignOutStamp(transport) === signOutStamp) {
			return false;
		}

		clear();

		return true;
	};

	/**
	 * Ends the session in this tab only. The refresh cookie is HttpOnly and the backend drops it once it rejects it; the
	 * stored refresh token of the storage transport is removed by `logout` and by a refresh the backend rejected, not here,
	 * so a failed profile load or an unreachable backend does not lose a session a reload could restore.
	 */
	const clear = (): void => {
		sessionGeneration.value++;
		pendingGetPromise = undefined;
		pendingRefreshPromise = undefined;
		semaphore.value = { ...defaultSemaphore };

		tokenPair.value = null;
		profile.value = null;
	};

	/**
	 * Asks the backend to revoke a login session and clear the refresh cookie: the one of `token` (storage transport), or
	 * the one of the refresh cookie the browser sends along. Resolves whether the backend confirmed it; the pending
	 * sign-out marker is dropped only then.
	 */
	const postLogout = async (transport: SessionTransport, token: string | null): Promise<boolean> => {
		try {
			// The cookie endpoints need a JSON body, and Fastify rejects an empty one
			const response = await sessionLock(async (): Promise<Response | null> => {
				// A sign-out of the refresh cookie is sent only while its pending marker is still there. A sign-in another
				// tab ran meanwhile drops the marker: the cookie the browser would send now holds that new session, and the
				// one this sign-out meant was replaced with it. Another tab confirming the sign-out drops it too.
				if (token === null && readPendingLogout(transport)?.token !== null) {
					return null;
				}

				const result = await backend.client.POST(`/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/logout`, {
					body: token !== null ? { data: { token } } : {},
					// A body token must not take an unrelated refresh cookie down with it (see `sessionRequestCredentials`)
					...(token !== null ? sessionRequestCredentials(transport) : {}),
				});

				return result.response;
			});

			if (response === null) {
				return true;
			}

			if (!response.ok) {
				logger.warn(`Sign-out was not confirmed by the backend (HTTP ${response.status}).`);

				return false;
			}

			return true;
		} catch (error: unknown) {
			logger.warn('Sign-out could not reach the backend:', error);

			return false;
		}
	};

	const sendLogout = (transport: SessionTransport, token: string | null): Promise<boolean> => {
		const logoutPromise = (async (): Promise<boolean> => {
			const confirmed = await postLogout(transport, token);

			if (confirmed) {
				clearPendingLogout(transport, token);
			}

			return confirmed;
		})();

		pendingLogoutPromise = logoutPromise;

		const settle = (): void => {
			if (pendingLogoutPromise === logoutPromise) pendingLogoutPromise = undefined;
		};

		logoutPromise.then(settle, settle);

		return logoutPromise;
	};

	/**
	 * Sends a sign-out the backend has not confirmed yet again, joining one still running. Resolves whether no sign-out is
	 * pending any more.
	 */
	const retryPendingLogout = async (): Promise<boolean> => {
		if (typeof pendingLogoutPromise !== 'undefined') {
			await pendingLogoutPromise;
		}

		const transport = resolveSessionTransport();
		const pending = readPendingLogout(transport);

		if (pending === null) {
			return true;
		}

		return sendLogout(transport, pending.token);
	};

	let pendingUnrevokedRetry: Promise<void> | undefined;

	/**
	 * Revokes the refresh tokens of earlier sessions that a sign-in replaced before their sign-out was confirmed, and of
	 * sign-ins that answered only after a sign-out. They stay listed until the backend confirms. One after another: each
	 * waits for the session lock, and waiting for all of it at once could run out the lock's wait limit.
	 */
	const retryUnrevokedRefreshTokens = (): Promise<void> => {
		if (typeof pendingUnrevokedRetry !== 'undefined') {
			return pendingUnrevokedRetry;
		}

		const tokens = readUnrevokedRefreshTokens();

		if (tokens.length === 0) {
			return Promise.resolve();
		}

		const retry = (async (): Promise<void> => {
			for (const token of tokens) {
				if (await postLogout('storage', token)) {
					removeUnrevokedRefreshToken(token);
				}
			}
		})();

		pendingUnrevokedRetry = retry;

		const settle = (): void => {
			if (pendingUnrevokedRetry === retry) pendingUnrevokedRetry = undefined;
		};

		retry.then(settle, settle);

		return retry;
	};

	/**
	 * Revokes a session whose sign-in answered only after the session changed. Revoked by its own refresh token: the
	 * backend then clears the refresh cookie only while it still holds that token, so a newer session keeps its cookie.
	 * Listed first, so a reload before the backend confirms still revokes it.
	 *
	 * When storage cannot keep the entry (quota) a reload would forget it, and restore the late session from the refresh
	 * cookie it set. A cookie-transport revocation then also leaves a pending sign-out of the refresh cookie, which falls
	 * back to a cookie of its own: until a sign-out is confirmed nothing is restored, and the next page load sends it.
	 */
	const revokeLateSession = (transport: SessionTransport, token: string): void => {
		const guarded = !addUnrevokedRefreshToken(token, transport) && transport === 'cookie';

		if (guarded) writePendingLogout(transport, null);

		void postLogout(transport, token).then((confirmed): void => {
			if (!confirmed) return;

			removeUnrevokedRefreshToken(token);

			// The backend cleared the refresh cookie while it held this token: it holds no session left to revoke
			if (guarded) clearPendingLogout(transport, null);
		});
	};

	/**
	 * Before a sign-in replaces it, hands an unconfirmed sign-out over: the stored refresh token of a storage-transport
	 * session moves to the background revocation list, so the new session is not held back and the old one is still
	 * revoked. A cookie-transport sign-out cannot be handed over - the new refresh cookie replaces the only copy of the
	 * old one - so it is left in place and the caller holds the sign-in back. Neither can a stored refresh token storage
	 * refuses to list (quota): the pending marker is its only durable copy, so it is kept too.
	 */
	const handOverPendingLogout = (transport: SessionTransport): boolean => {
		const pending = readPendingLogout(transport);

		if (pending === null) {
			return true;
		}

		if (pending.token === null) {
			if (transport === 'cookie') {
				return false;
			}

			clearPendingLogout(transport, null);

			return true;
		}

		if (!addUnrevokedRefreshToken(pending.token, transport)) {
			// Listed in memory only: a reload would forget it, so the marker stays until the backend confirms the sign-out
			removeUnrevokedRefreshToken(pending.token);

			return false;
		}

		clearPendingLogout(transport, pending.token);

		return true;
	};

	/**
	 * Signs out: ends the session locally first, so nothing uses its tokens any more, then asks the backend to revoke the
	 * whole login session and clear the refresh cookie. Until the backend confirms that, a marker keeps the session from
	 * coming back by itself (see `readPendingLogout`) and the sign-out is sent again on the next page load. Resolves whether
	 * the backend confirmed it.
	 */
	const logout = async (): Promise<boolean> => {
		const transport = resolveSessionTransport();
		const storedRefreshToken = transport === 'storage' ? readStoredRefreshToken() : null;

		clear();
		removeLegacySessionCookies();

		// Before the stamp: a session other tabs share is stored here, and the space its token frees lets a full storage
		// keep the stamp, also in a frame whose cookies are blocked
		if (transport === 'storage') removeStoredRefreshToken();

		// Before the marker: a restore in another tab must see this sign-out even once the marker is dropped again
		writeSignOutStamp(transport);

		void retryUnrevokedRefreshTokens();

		if (transport === 'storage') {
			if (storedRefreshToken === null) {
				// No refresh token: nothing to revoke here, but an earlier unconfirmed sign-out may still be pending
				return retryPendingLogout();
			}
		}

		writePendingLogout(transport, storedRefreshToken);

		return sendLogout(transport, storedRefreshToken);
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
		const transport = resolveSessionTransport();
		semaphore.value.creating = true;

		try {
			// Revoke the session of an unconfirmed sign-out first: the new sign-in replaces its refresh cookie, and after
			// that it could not be revoked from here any more. A stored refresh token is handed over to the background
			// revocation instead; a refresh cookie cannot be, so the sign-in waits until the backend confirms the sign-out.
			if (readPendingLogout(transport) !== null) {
				const confirmed = await retryPendingLogout();

				if (generation !== sessionGeneration.value) throw new AuthException('Session changed.');

				if (!confirmed && !handOverPendingLogout(transport)) {
					throw new AuthPendingLogoutException('The sign-out of the previous session is not confirmed yet.');
				}
			}

			// The session lock holds the sign-in back until an earlier refresh or sign-out, also another tab's, has been
			// answered: arriving after this sign-in's answer, either would replace or clear the new session's cookie.
			const {
				data: responseData,
				error,
				response,
			} = await sessionLock(async () => {
				// Another tab signed out meanwhile and the backend has not confirmed it: the refresh cookie this sign-in
				// replaces is the only way left to revoke that session, and a stored refresh token storage cannot list is
				// kept only by its pending marker
				if (readPendingLogout(transport) !== null && !handOverPendingLogout(transport)) {
					throw new AuthPendingLogoutException('The sign-out of the previous session is not confirmed yet.');
				}

				if (generation !== sessionGeneration.value) throw new AuthException('Session changed.');

				const result = await backend.client.POST(`/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/login`, {
					body: {
						data: {
							username: payload.data.username,
							password: payload.data.password,
						},
					},
					headers: transportHeaders(transport),
					...sessionRequestCredentials(transport),
				});

				if (generation !== sessionGeneration.value) {
					// A sign-out (or another session change) came while the sign-in was in flight, and the backend may
					// already have set the refresh cookie of the new session: it is revoked, in the background and until
					// confirmed (queued behind this lock).
					if (typeof result.data !== 'undefined') revokeLateSession(transport, result.data.data.refresh_token);

					throw new AuthException('Session changed.');
				}

				if (typeof result.data !== 'undefined') {
					clear();
					generation = sessionGeneration.value;
					semaphore.value.creating = true;
					tokenPair.value = transformTokenPairResponse(result.data.data);

					// A new session: an unconfirmed sign-out of an earlier one must not end it, but a stored refresh token
					// it held is still revoked in the background. Old cookies are of no use. A stored token storage cannot
					// list (another tab signed out during this sign-in) keeps its marker and is sent at once: until the
					// backend confirms it, the new session is not refreshed.
					if (handOverPendingLogout(transport) || transport === 'cookie') {
						clearPendingLogout(transport);
					} else {
						void retryPendingLogout();
					}
					removeLegacySessionCookies();
					void retryUnrevokedRefreshTokens();

					// Top level, the backend has set the HttpOnly cookie and the refresh token in the body is dropped here
					if (transport === 'storage') {
						// Before the token takes the space: a later sign-out then has a stamp to change, also once storage is full
						ensureSignOutStamp(transport);
						writeStoredRefreshToken(result.data.data.refresh_token);
					}
				}

				return result;
			});

			if (typeof responseData !== 'undefined') {
				// Outside the lock: a profile request the auth middleware has to refresh for takes the lock itself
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

	/** Waits for `work` at most SESSION_REFRESH_TIMEOUT_MS; it keeps running after that. */
	const withinRefreshDeadline = (work: Promise<void>): Promise<void> =>
		new Promise<void>((resolve) => {
			const timer = setTimeout(resolve, SESSION_REFRESH_TIMEOUT_MS);

			const done = (): void => {
				clearTimeout(timer);
				resolve();
			};

			work.then(done, done);
		});

	/**
	 * Each caller gives up on a refresh after SESSION_REFRESH_TIMEOUT_MS; the request itself does not. The backend revokes the
	 * presented refresh token before it issues the new pair, so aborting the request could lose a refresh the server already
	 * completed and leave only a revoked refresh cookie behind.
	 */
	const withRefreshDeadline = <T>(request: Promise<T>): Promise<T> =>
		new Promise<T>((resolve, reject) => {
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

	/**
	 * Rotates the session's refresh token for a new token pair. Only one refresh runs per tab at a time: parallel callers -
	 * every request the auth middleware saw rejected, the socket, the router - share it.
	 *
	 * - Cookie transport: the body carries no token (`{}`, the backend needs JSON); the browser sends the HttpOnly cookie.
	 * - Storage transport: the stored refresh token is read afresh for every refresh, never from a copy kept in memory.
	 *   Other tabs of the same framed admin share it and rotate it too, and the backend takes a rotated token only within
	 *   a short grace window; after that, presenting it counts as reuse and ends the whole session.
	 * - `migrateLegacy`: the token from an earlier version's cookies is sent in the body once to move the session over. It
	 *   is read once the session lock is held: another tab may have moved it over meanwhile, and the rotated token it
	 *   presented would count as reuse. The cookie is deleted once the backend answers - with a new pair or a rejection -
	 *   and kept when the request fails, so a later page load can try again.
	 */
	const runRefresh = async (migrateLegacy = false): Promise<SessionRefreshResult> => (await refreshWithStamp(migrateLegacy)).result;

	/**
	 * `runRefresh`, also resolving the sign-out stamp the refresh read once the session lock was held, right before it
	 * selected the session to refresh (the stored token, or the refresh cookie the request carries). A restore compares
	 * it with the stamp after the refresh: a sign-out since then may have ended the restored session.
	 */
	const refreshWithStamp = async (migrateLegacy = false): Promise<SessionRefreshOutcome> => {
		// The sign-in page loads right after a sign-out, while the backend is still revoking the session. A refresh sent now
		// would still carry the refresh cookie and could bring the session back.
		if (typeof pendingLogoutPromise !== 'undefined') {
			return pendingLogoutPromise.then((): SessionRefreshOutcome => ({ result: 'rejected', signOutStamp: null }));
		}

		// A refresh still running - also one its earlier callers gave up on - is joined, never sent again: its refresh token
		// may already be rotated, and presenting it again would only be rejected.
		if (typeof pendingRefreshPromise !== 'undefined') {
			if (pendingRefreshMigrates === migrateLegacy) {
				return withRefreshDeadline(pendingRefreshPromise);
			}

			return refreshAfterOtherKind(pendingRefreshPromise, migrateLegacy);
		}

		const generation = sessionGeneration.value;
		const refreshPromise = sessionLock(async (): Promise<SessionRefreshOutcome> => {
			const transport = resolveSessionTransport();

			// So that a sign-out in another tab always has a stamp to change or remove, which a full storage allows too
			if (transport === 'storage') ensureSignOutStamp(transport);

			// Read before the pending marker is checked: a sign-out writes its stamp before its marker, so one that comes
			// after this read changes the stamp the restore compares with
			const signOutStamp = readSignOutStamp(transport);

			const outcome = (result: SessionRefreshResult): SessionRefreshOutcome => ({ result, signOutStamp });

			// Checked once the lock is held: the request a refresh waited for may have been another tab's sign-out
			if (generation !== sessionGeneration.value) return outcome('rejected');

			// A sign-out the backend has not confirmed: the session must not come back, in this tab or any other
			if (readPendingLogout(transport) !== null) {
				return outcome('rejected');
			}

			// No place the tabs share takes a sign-out stamp (storage full, cookies blocked), so a sign-out in another tab could
			// not be seen while this restores the session. Decided before the token is sent: a full storage could refuse its
			// successor, and the stored token stays good for a load that finds room again. A session this tab already holds
			// goes on.
			if (transport === 'storage' && signOutStamp === null && tokenPair.value === null) {
				logger.warn('The session is not restored: the browser keeps no record that would show a sign-out in another tab.');

				return outcome('rejected');
			}

			const legacyRefreshToken = migrateLegacy ? (readLegacyRefreshToken() ?? undefined) : undefined;

			// Another tab moved the session over while this one waited, and deleted the cookie: there is nothing to migrate
			if (migrateLegacy && legacyRefreshToken === undefined) {
				return outcome('rejected');
			}

			if (semaphore.value.updating) {
				return outcome('unavailable');
			}

			const bodyToken = legacyRefreshToken ?? (transport === 'storage' ? readStoredRefreshToken() : null);

			if (transport === 'storage' && bodyToken === null) {
				return outcome('rejected');
			}

			semaphore.value.updating = true;

			try {
				let answer;

				try {
					answer = await backend.client.POST(`/${MODULES_PREFIX}/${AUTH_MODULE_PREFIX}/auth/refresh`, {
						body: bodyToken !== null ? { data: { token: bodyToken } } : {},
						headers: transportHeaders(transport),
						...sessionRequestCredentials(transport),
						// No tighter limit than the client's default: a late answer still has to be saved (see `withRefreshDeadline`)
					});
				} catch (error: unknown) {
					if (isApiRequestTimeout(error)) throw error;

					// No answer at all - offline, connection refused: like a server error, it says nothing about the refresh
					// token, which is kept for a later attempt
					logger.warn('Session refresh could not reach the backend:', error);

					return outcome('unavailable');
				}

				const { data: responseData, response } = answer;

				// The backend has taken the legacy token (rotated, so it is spent) or refused it: either way it is of no use
				// again. Done here, where the request settles, not where a caller may already have given up on it.
				if (legacyRefreshToken !== undefined && (typeof responseData !== 'undefined' || isRejection(response.status))) {
					removeLegacySessionCookies();
				}

				// Another tab signed out of the session it shares with this one while the request was on its way: the new
				// token must not be stored. When that sign-out could not know the presented token (a legacy one, or one only
				// this tab held), it did not revoke it either, so that is done here.
				if (
					typeof responseData !== 'undefined' &&
					transport === 'storage' &&
					(readPendingLogout(transport) !== null || readSignOutStamp(transport) !== signOutStamp)
				) {
					const unknownToSignOut = legacyRefreshToken !== undefined || readStoredRefreshToken() === bodyToken;

					if (bodyToken !== null) removeStoredRefreshToken(bodyToken);
					if (unknownToSignOut) revokeLateSession(transport, responseData.data.refresh_token);

					return outcome('rejected');
				}

				// The presented token is rotated now, so its successor is stored - but only while the key still holds the
				// presented token. Another tab may have stored its own successor already (both are valid), and a sign-out
				// meanwhile removed the key, which a late answer must not bring back.
				if (
					typeof responseData !== 'undefined' &&
					transport === 'storage' &&
					(legacyRefreshToken === undefined ? readStoredRefreshToken() === bodyToken : generation === sessionGeneration.value)
				) {
					writeStoredRefreshToken(responseData.data.refresh_token);
				}

				if (generation !== sessionGeneration.value) return outcome('rejected');

				if (typeof responseData !== 'undefined') {
					tokenPair.value = transformTokenPairResponse(responseData.data);

					return outcome('refreshed');
				}

				// A server error says nothing about the refresh token: the session is kept for a later attempt
				if (!isRejection(response.status)) {
					return outcome('unavailable');
				}

				// The backend rejected the stored token: it is revoked, expired or was reused. Keep a newer one another tab
				// may have stored meanwhile.
				if (transport === 'storage' && legacyRefreshToken === undefined && bodyToken !== null) {
					removeStoredRefreshToken(bodyToken);
				}

				return outcome('rejected');
			} finally {
				if (generation === sessionGeneration.value) semaphore.value.updating = false;
			}
		});

		pendingRefreshPromise = refreshPromise;
		pendingRefreshMigrates = migrateLegacy;

		// Kept until the request itself settles, not until its callers give up. The handlers also keep a failure nobody waits
		// for any more from surfacing as an unhandled rejection.
		const settle = (): void => {
			if (pendingRefreshPromise === refreshPromise) pendingRefreshPromise = undefined;
		};

		refreshPromise.then(settle, settle);

		return withRefreshDeadline(refreshPromise);
	};

	/**
	 * A refresh asked for while one of the other kind runs. The running one answers for another token - a migration for the
	 * legacy one, an ordinary refresh for the session's own - so its result does not stand for this one, which runs once
	 * it settled. Only a migration's new session, or its temporary failure, also answers an ordinary refresh: the first
	 * is the session by then, and after the second nothing else may be restored (see `initialize`).
	 */
	const refreshAfterOtherKind = async (running: Promise<SessionRefreshOutcome>, migrateLegacy: boolean): Promise<SessionRefreshOutcome> => {
		const generation = sessionGeneration.value;

		let settled: SessionRefreshOutcome | null = null;

		try {
			settled = await withRefreshDeadline(running);
		} catch (error: unknown) {
			// Still running, or no answer in time: a later attempt can try again. A failed ordinary refresh says nothing
			// about the legacy token.
			if (!migrateLegacy || isApiRequestTimeout(error)) throw error;
		}

		if (generation !== sessionGeneration.value) {
			return { result: 'rejected', signOutStamp: null };
		}

		if (!migrateLegacy && settled !== null && settled.result !== 'rejected') {
			return settled;
		}

		return refreshWithStamp(migrateLegacy);
	};

	const refreshSession = (): Promise<SessionRefreshResult> => runRefresh();

	/**
	 * Resolves whether the session was refreshed. A server error rejects with `AuthSessionUnavailableException` instead
	 * of resolving `false`: callers end the session on `false`, and a server error says nothing about it.
	 */
	const refresh = async (): Promise<boolean> => {
		const result = await runRefresh();

		if (result === 'unavailable') {
			throw new AuthSessionUnavailableException('The session could not be refreshed right now.');
		}

		return result === 'refreshed';
	};

	return {
		sessionGeneration,
		semaphore,
		tokenPair,
		profile,
		accessToken,
		isSignedIn,
		isExpired,
		initialize,
		clear,
		get,
		create,
		edit,
		register,
		refresh,
		refreshSession,
		logout,
	};
});

export const registerSessionStore = (pinia: Pinia): SessionStore => {
	return useSession(pinia);
};
