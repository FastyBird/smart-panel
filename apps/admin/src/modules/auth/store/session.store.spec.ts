import { createPinia, setActivePinia } from 'pinia';

import { v4 as uuid } from 'uuid';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_REQUEST_TIMEOUT_MS, ApiRequestTimeoutError, getErrorReason, isApiRequestTimeout } from '../../../common';
import { UsersModuleUserRole } from '../../../openapi.constants';
import {
	PENDING_LOGOUT_COOKIE_NAME,
	PENDING_LOGOUT_STORAGE_KEY,
	PENDING_STORAGE_LOGOUT_STORAGE_KEY,
	REFRESH_TOKEN_STORAGE_KEY,
	SESSION_LOCK_LEASE_STORAGE_KEY,
	SESSION_REFRESH_TIMEOUT_MS,
	SESSION_TRANSPORT_HEADER,
	SESSION_TRANSPORT_STORAGE,
	SIGN_OUT_STAMP_STORAGE_KEY,
	STORAGE_SIGN_OUT_STAMP_STORAGE_KEY,
	UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX,
} from '../auth.constants';
import { AuthException, AuthLoginException, AuthPendingLogoutException, AuthSessionUnavailableException } from '../auth.exceptions';
import { fakeLockManager } from '../utils/fake-lock-manager.test-helper';
import {
	type SessionTransport,
	addUnrevokedRefreshToken,
	clearPendingLogout,
	readPendingLogout,
	readStoredRefreshToken,
	readUnrevokedRefreshTokens,
	removeStoredRefreshToken,
	removeUnrevokedRefreshToken,
	signOutStampCookieName,
	writePendingLogout,
	writeSignOutStamp,
	writeStoredRefreshToken,
} from '../utils/session-transport';

import { useSession } from './session.store';

const backendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
};

const transport = vi.hoisted(() => ({ current: 'cookie' as SessionTransport }));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: vi.fn(() => ({
			client: backendClient,
		})),
		useLogger: vi.fn(() => ({
			error: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		})),
		getErrorReason: vi.fn(),
	};
});

// The frame cannot be faked in jsdom (`window.top` is unforgeable), so the transport decision is
vi.mock('../utils/session-transport', async () => {
	const actual = await vi.importActual<typeof import('../utils/session-transport')>('../utils/session-transport');

	return {
		...actual,
		resolveSessionTransport: (): SessionTransport => transport.current,
	};
});

const REFRESH_PATH = '/modules/auth/auth/refresh';
const LOGIN_PATH = '/modules/auth/auth/login';
const LOGOUT_PATH = '/modules/auth/auth/logout';

const tokenPair = (accessToken: string, refreshToken: string) => ({
	data: {
		data: {
			access_token: accessToken,
			refresh_token: refreshToken,
			type: 'Bearer',
			expiration: new Date(Date.now() + 3_600_000).toISOString(),
		},
	},
	response: new Response(null, { status: 201 }),
});

const rejection = (status: number) => ({
	data: undefined,
	error: { message: 'Invalid or expired token' },
	response: new Response(null, { status }),
});

const profileResponse = (username = 'tester') => ({
	data: { data: { id: uuid(), username, role: UsersModuleUserRole.user, created_at: '2024-03-01T12:00:00Z' } },
});

const postsTo = (path: string): unknown[][] => backendClient.POST.mock.calls.filter((call) => call[0] === path);

const setCookie = (name: string, value: string): void => {
	document.cookie = `${name}=${value}; Path=/`;
};

const clearCookies = (): void => {
	for (const part of document.cookie.split(';')) {
		const name = part.split('=')[0]?.trim();

		if (name) document.cookie = `${name}=; Max-Age=0; Path=/`;
	}
};

describe('Session Store', (): void => {
	let sessionStore: ReturnType<typeof useSession>;

	beforeEach((): void => {
		vi.clearAllMocks();
		backendClient.GET.mockReset();
		backendClient.POST.mockReset();

		transport.current = 'cookie';
		localStorage.clear();
		clearCookies();

		// The transport keeps what storage refused in memory for the page; drop what an earlier test left there
		removeStoredRefreshToken();
		clearPendingLogout('cookie');
		clearPendingLogout('storage');
		readUnrevokedRefreshTokens().forEach((token) => removeUnrevokedRefreshToken(token));

		setActivePinia(createPinia());

		sessionStore = useSession();
	});

	afterEach((): void => {});

	it('should initialize store with default values', (): void => {
		expect(sessionStore.tokenPair).toBeNull();
		expect(sessionStore.profile).toBeNull();
		expect(sessionStore.semaphore.fetching).toBe(false);
		expect(sessionStore.semaphore.creating).toBe(false);
		expect(sessionStore.semaphore.updating).toBe(false);
	});

	it('exposes no refresh token getter', (): void => {
		expect('refreshToken' in sessionStore).toBe(false);
	});

	it('should return null when no access token is set', (): void => {
		expect(sessionStore.accessToken()).toBeNull();
	});

	it('should return false when session is not signed in', (): void => {
		expect(sessionStore.isSignedIn()).toBe(false);
	});

	it('should return false when session is not expired', (): void => {
		expect(sessionStore.isExpired()).toBe(false);
	});

	it('clears the in-memory session but leaves the stored refresh token to logout and rejected refreshes', (): void => {
		localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored');

		sessionStore.clear();

		expect(sessionStore.tokenPair).toBeNull();
		expect(sessionStore.profile).toBeNull();
		expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored');
	});

	describe('top level (cookie transport)', (): void => {
		it('restores the session on reload from the refresh cookie, then loads the profile', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);

			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			// No token in the body (the browser sends the HttpOnly cookie), but a JSON body: Fastify rejects an empty one
			expect(postsTo(REFRESH_PATH)[0][1]).toEqual({ body: {}, headers: {} });
			expect(sessionStore.accessToken()).toBe('access-1');
			expect(sessionStore.isSignedIn()).toBe(true);
		});

		it('keeps the refresh token out of script-reachable state and storage', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-secret'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await sessionStore.initialize();
			await sessionStore.create({ data: { username: 'test', password: 'password' } });

			expect(JSON.stringify(sessionStore.$state)).not.toContain('refresh-secret');
			expect(localStorage.length).toBe(0);
			expect(document.cookie).not.toContain('refresh-secret');
		});

		it('signs out locally when there is no session to restore', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(rejection(403));

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(backendClient.GET).not.toHaveBeenCalled();
			expect(sessionStore.tokenPair).toBeNull();
		});

		// A 500 or 503 says nothing about the refresh cookie: the page load fails for now instead of signing the user out
		it('keeps the session for a later attempt when the server cannot answer the restoring refresh', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(rejection(503));

			await expect(sessionStore.initialize()).rejects.toBeInstanceOf(AuthSessionUnavailableException);
			expect(backendClient.GET).not.toHaveBeenCalled();

			backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);
		});

		it('holds a sign-in back until a refresh a sign-out left on the wire has answered', async (): Promise<void> => {
			let answerRefresh!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answerRefresh = resolve)));

			const refreshing = sessionStore.refreshSession();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));

			// The tab forgets the refresh, but its answer can still set a refresh cookie
			sessionStore.clear();

			backendClient.POST.mockResolvedValueOnce(tokenPair('access-new', 'refresh-new'));
			backendClient.GET.mockResolvedValue(profileResponse());

			const signingIn = sessionStore.create({ data: { username: 'test', password: 'password' } });

			await Promise.resolve();
			await Promise.resolve();
			expect(postsTo(LOGIN_PATH)).toHaveLength(0);

			answerRefresh(tokenPair('access-old', 'refresh-old'));

			await expect(refreshing).resolves.toBe('rejected');
			await signingIn;

			expect(postsTo(LOGIN_PATH)).toHaveLength(1);
			expect(sessionStore.accessToken()).toBe('access-new');
		});

		it('sends login without the transport header', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await sessionStore.create({ data: { username: 'test', password: 'password' } });

			// Exactly no headers: `toMatchObject({ headers: {} })` would also pass with the storage transport header
			expect((postsTo(LOGIN_PATH)[0][1] as { headers: Record<string, string> }).headers).toEqual({});
		});

		it('refreshes from the cookie and reports a rejected refresh', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(tokenPair('access-2', 'refresh-2'));

			await expect(sessionStore.refresh()).resolves.toBe(true);
			expect(sessionStore.accessToken()).toBe('access-2');

			backendClient.POST.mockResolvedValueOnce(rejection(403));

			await expect(sessionStore.refresh()).resolves.toBe(false);
		});

		it('tells a rejected refresh apart from a server error', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(rejection(503));
			await expect(sessionStore.refreshSession()).resolves.toBe('unavailable');

			backendClient.POST.mockResolvedValueOnce(rejection(401));
			await expect(sessionStore.refreshSession()).resolves.toBe('rejected');

			backendClient.POST.mockResolvedValueOnce(tokenPair('access-2', 'refresh-2'));
			await expect(sessionStore.refreshSession()).resolves.toBe('refreshed');
		});

		it('shares one refresh between parallel callers in a tab', async (): Promise<void> => {
			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValue(new Promise((resolve) => (answer = resolve)));

			const callers = Promise.all([sessionStore.refresh(), sessionStore.refresh(), sessionStore.refresh()]);

			answer(tokenPair('access-2', 'refresh-2'));

			await expect(callers).resolves.toEqual([true, true, true]);
			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
		});

		// Each tab has its own store. Both reloads present the same cookie; the backend's rotation grace window answers the
		// second one too, and neither tab may treat the other's rotation as a failed session.
		it('keeps two tabs signed in when they reload together', async (): Promise<void> => {
			const otherTab = useSession(createPinia());
			const answers: ((value: unknown) => void)[] = [];

			backendClient.POST.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
			backendClient.GET.mockResolvedValue(profileResponse());

			const reloads = Promise.all([sessionStore.initialize(), otherTab.initialize()]);

			// The session lock lets one refresh out at a time
			await vi.waitFor(() => expect(answers).toHaveLength(1));
			answers[0](tokenPair('access-a', 'refresh-a'));

			await vi.waitFor(() => expect(answers).toHaveLength(2));
			answers[1](tokenPair('access-b', 'refresh-b'));

			await expect(reloads).resolves.toEqual([true, true]);
			expect(postsTo(REFRESH_PATH)).toHaveLength(2);
			expect(postsTo(REFRESH_PATH).every((call) => JSON.stringify((call[1] as { body: unknown }).body) === '{}')).toBe(true);
			expect(sessionStore.isSignedIn()).toBe(true);
			expect(otherTab.isSignedIn()).toBe(true);
		});

		it('logs out on the backend with the cookie and clears the session first', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());
			await sessionStore.initialize();

			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

			const loggingOut = sessionStore.logout();

			// Synchronously: the router moves to sign-in without awaiting
			expect(sessionStore.tokenPair).toBeNull();
			expect(sessionStore.profile).toBeNull();

			// Sent once the session lock is held
			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));
			expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: {} });

			answer({ response: new Response(null, { status: 204 }) });
			await expect(loggingOut).resolves.toBe(true);
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBeNull();
		});

		it('still signs out locally when the backend cannot be reached, and reports it', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());
			await sessionStore.initialize();

			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));

			await expect(sessionStore.logout()).resolves.toBe(false);
			expect(sessionStore.isSignedIn()).toBe(false);
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).not.toBeNull();
		});

		it('keeps an unconfirmed sign-out pending when the backend answers with an error', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 500 }) });

			await expect(sessionStore.logout()).resolves.toBe(false);
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).not.toBeNull();
		});

		it('does not restore the session on reload after an unconfirmed sign-out, but sends the sign-out again', async (): Promise<void> => {
			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));
			await sessionStore.logout();

			// Reload while the backend is still unreachable: the refresh cookie is never presented
			setActivePinia(createPinia());
			backendClient.POST.mockReset().mockRejectedValueOnce(new TypeError('network down'));

			await expect(useSession().initialize()).resolves.toBe(false);
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
			expect(postsTo(LOGOUT_PATH)).toHaveLength(1);
			expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: {} });
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).not.toBeNull();

			// The next reload reaches it: the sign-out is confirmed, and still nothing is restored
			setActivePinia(createPinia());
			backendClient.POST.mockReset().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			await expect(useSession().initialize()).resolves.toBe(false);
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBeNull();
		});

		it('refuses to refresh in another tab while a sign-out is unconfirmed', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());
			await sessionStore.initialize();

			setActivePinia(createPinia());
			const otherTab = useSession();

			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));
			await otherTab.logout();
			backendClient.POST.mockClear();

			await expect(sessionStore.refresh()).resolves.toBe(false);
			expect(backendClient.POST).not.toHaveBeenCalled();
		});

		it('sends an unconfirmed sign-out again before the next sign-in, which ends the pending state', async (): Promise<void> => {
			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));
			await sessionStore.logout();

			backendClient.POST.mockReset()
				.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
				.mockResolvedValueOnce(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await sessionStore.create({ data: { username: 'tester', password: 'secret' } });

			expect(backendClient.POST.mock.calls.map((call) => call[0])).toEqual([LOGOUT_PATH, LOGIN_PATH]);
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBeNull();
			expect(sessionStore.isSignedIn()).toBe(true);
		});

		// The new refresh cookie would replace the old one, and the old session could never be revoked from here
		it('holds the sign-in back while the sign-out of the previous session stays unconfirmed', async (): Promise<void> => {
			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));
			await sessionStore.logout();

			backendClient.POST.mockReset().mockResolvedValueOnce({ response: new Response(null, { status: 500 }) });

			await expect(sessionStore.create({ data: { username: 'tester', password: 'secret' } })).rejects.toBeInstanceOf(AuthPendingLogoutException);

			expect(backendClient.POST.mock.calls.map((call) => call[0])).toEqual([LOGOUT_PATH]);
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBe('cookie');
			expect(sessionStore.semaphore.creating).toBe(false);
			expect(sessionStore.isSignedIn()).toBe(false);
		});

		it('does not refresh while a sign-out is still revoking the session', async (): Promise<void> => {
			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

			const loggingOut = sessionStore.logout();
			// The sign-in page loads and initializes right away; the refresh cookie is still there
			const restoring = sessionStore.initialize();

			answer({ response: new Response(null, { status: 204 }) });

			await loggingOut;
			await expect(restoring).resolves.toBe(false);
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
		});

		it('restores nothing when another tab signs out while the restoring refresh is in flight', async (): Promise<void> => {
			backendClient.POST.mockImplementationOnce(async () => {
				// Another tab's logout writes its marker before it waits for the session lock this refresh holds
				writePendingLogout('cookie', null);

				return tokenPair('access-1', 'refresh-1');
			});
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(backendClient.GET).not.toHaveBeenCalled();
			expect(sessionStore.tokenPair).toBeNull();
			expect(sessionStore.isSignedIn()).toBe(false);
			expect(readPendingLogout('cookie')).not.toBeNull();
		});

		it('restores nothing when another tab signs out while the profile is loading', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockImplementationOnce(async () => {
				writePendingLogout('cookie', null);

				return profileResponse();
			});

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(sessionStore.tokenPair).toBeNull();
			expect(sessionStore.profile).toBeNull();
			expect(sessionStore.isSignedIn()).toBe(false);
		});

		it('ends the restored session instead of reporting a failed profile load when another tab signed out', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockImplementationOnce(async () => {
				writePendingLogout('cookie', null);

				throw new ApiRequestTimeoutError(API_REQUEST_TIMEOUT_MS);
			});

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(sessionStore.tokenPair).toBeNull();
		});

		it('restores nothing when another tab signs out and the backend confirms it while the refresh is in flight', async (): Promise<void> => {
			backendClient.POST.mockImplementationOnce(async () => {
				// The whole sign-out of another tab: stamp and marker written, then the marker dropped once confirmed
				writeSignOutStamp('cookie');
				writePendingLogout('cookie', null);
				clearPendingLogout('cookie', null);

				return tokenPair('access-1', 'refresh-1');
			});
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(backendClient.GET).not.toHaveBeenCalled();
			expect(sessionStore.tokenPair).toBeNull();
			expect(readPendingLogout('cookie')).toBeNull();
		});

		it('restores nothing when another tab signs out and the backend confirms it while the profile is loading', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockImplementationOnce(async () => {
				writeSignOutStamp('cookie');
				writePendingLogout('cookie', null);
				clearPendingLogout('cookie', null);

				return profileResponse();
			});

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(sessionStore.tokenPair).toBeNull();
			expect(sessionStore.profile).toBeNull();
		});

		it('restores nothing when storage refuses the stamp of another tab signing out during the profile load', async (): Promise<void> => {
			const write = Storage.prototype.setItem;

			// Storage refuses the stamp in every tab (full), so only the cookie carries the other tab's sign-out here
			const refused = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string): void {
				if (key === SIGN_OUT_STAMP_STORAGE_KEY) throw new DOMException('full', 'QuotaExceededError');

				write.call(this, key, value);
			});

			try {
				backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
				backendClient.GET.mockImplementationOnce(() => {
					// The whole sign-out of another tab, its marker dropped once the backend confirmed it. The profile answers
					// at once, with no time for a message to arrive
					document.cookie = `${signOutStampCookieName('cookie')}=other-tab-stamp; Path=/`;
					writePendingLogout('cookie', null);
					clearPendingLogout('cookie', null);

					return Promise.resolve(profileResponse());
				});

				await expect(sessionStore.initialize()).resolves.toBe(false);

				expect(sessionStore.tokenPair).toBeNull();
				expect(sessionStore.profile).toBeNull();
			} finally {
				refused.mockRestore();
				document.cookie = `${signOutStampCookieName('cookie')}=; Max-Age=0; Path=/`;
			}
		});

		it('ends the restored session when a confirmed sign-out of another tab came during a failed profile load', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockImplementationOnce(async () => {
				writeSignOutStamp('cookie');

				throw new ApiRequestTimeoutError(API_REQUEST_TIMEOUT_MS);
			});

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(sessionStore.tokenPair).toBeNull();
		});

		it('restores the session again after an earlier confirmed sign-out', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue({ response: new Response(null, { status: 204 }) });

			await expect(sessionStore.logout()).resolves.toBe(true);

			backendClient.POST.mockReset();
			backendClient.POST.mockResolvedValue(tokenPair('access-2', 'refresh-2'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);

			expect(sessionStore.accessToken()).toBe('access-2');
		});
	});

	describe('across tabs (Web Locks)', (): void => {
		let otherTab: ReturnType<typeof useSession>;

		const pending = (): { promise: Promise<unknown>; answer: (value: unknown) => void } => {
			let answer!: (value: unknown) => void;
			const promise = new Promise<unknown>((resolve) => (answer = resolve));

			return { promise, answer };
		};

		beforeEach((): void => {
			vi.stubGlobal('navigator', { ...navigator, locks: fakeLockManager() });

			// Each tab has its own store; they share the browser's storage, cookies and locks
			setActivePinia(createPinia());
			sessionStore = useSession();
			setActivePinia(createPinia());
			otherTab = useSession();
		});

		afterEach((): void => {
			vi.unstubAllGlobals();
		});

		it("holds a sign-in back until another tab's sign-out has answered, so it cannot clear the new cookie", async (): Promise<void> => {
			const signOut = pending();

			backendClient.POST.mockReturnValueOnce(signOut.promise)
				.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
				.mockResolvedValueOnce(tokenPair('access-new', 'refresh-new'));
			backendClient.GET.mockResolvedValue(profileResponse());

			const signingOut = sessionStore.logout();
			const signingIn = otherTab.create({ data: { username: 'test', password: 'password' } });

			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));
			await new Promise((resolve) => setTimeout(resolve, 0));
			// Nothing of the sign-in, and no second sign-out, goes out while the first one is on the wire
			expect(backendClient.POST).toHaveBeenCalledTimes(1);

			signOut.answer({ response: new Response(null, { status: 204 }) });

			await expect(signingOut).resolves.toBe(true);
			await signingIn;

			expect(postsTo(LOGIN_PATH)).toHaveLength(1);
			expect(backendClient.POST.mock.calls.map((call) => call[0]).at(-1)).toBe(LOGIN_PATH);
			expect(otherTab.accessToken()).toBe('access-new');
		});

		it('reads the legacy cookie once it holds the lock, so it does not present a token another tab moved over', async (): Promise<void> => {
			setCookie('refresh_token', 'legacy-refresh');

			const migration = pending();

			backendClient.POST.mockReturnValueOnce(migration.promise).mockResolvedValueOnce(tokenPair('access-2', 'refresh-2'));
			backendClient.GET.mockResolvedValue(profileResponse());

			const restoringFirst = sessionStore.initialize();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));

			// The second tab still sees the legacy cookie, and waits for the lock
			const restoringSecond = otherTab.initialize();

			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(postsTo(REFRESH_PATH)).toHaveLength(1);

			migration.answer(tokenPair('access-1', 'refresh-1'));

			await expect(restoringFirst).resolves.toBe(true);
			await expect(restoringSecond).resolves.toBe(true);

			// The rotated legacy token went out once; the second tab refreshed from the HttpOnly cookie
			expect(postsTo(REFRESH_PATH).map((call) => (call[1] as { body: unknown }).body)).toEqual([{ data: { token: 'legacy-refresh' } }, {}]);
			expect(otherTab.accessToken()).toBe('access-2');
		});

		it("holds a sign-in back until another tab's refresh has answered, so it cannot restore an older cookie", async (): Promise<void> => {
			const refresh = pending();

			backendClient.POST.mockReturnValueOnce(refresh.promise).mockResolvedValueOnce(tokenPair('access-new', 'refresh-new'));
			backendClient.GET.mockResolvedValue(profileResponse());

			const refreshing = sessionStore.refreshSession();
			const signingIn = otherTab.create({ data: { username: 'test', password: 'password' } });

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));
			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(postsTo(LOGIN_PATH)).toHaveLength(0);

			refresh.answer(tokenPair('access-old', 'refresh-old'));

			await refreshing;
			await signingIn;

			expect(postsTo(LOGIN_PATH)).toHaveLength(1);
			expect(otherTab.accessToken()).toBe('access-new');
		});

		it("does not refresh once the request it waited for was another tab's unconfirmed sign-out", async (): Promise<void> => {
			const signOut = pending();

			backendClient.POST.mockReturnValueOnce(signOut.promise);

			const signingOut = sessionStore.logout();

			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));

			const refreshing = otherTab.refreshSession();

			signOut.answer({ response: new Response(null, { status: 503 }) });

			await expect(signingOut).resolves.toBe(false);
			await expect(refreshing).resolves.toBe('rejected');
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
		});

		it("refuses a sign-in that waited behind another tab's unconfirmed sign-out", async (): Promise<void> => {
			const signOut = pending();

			backendClient.POST.mockReturnValueOnce(signOut.promise);

			const signingOut = sessionStore.logout();

			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));

			// The other tab started before it could see the pending marker
			clearPendingLogout('cookie');
			const signingIn = otherTab.create({ data: { username: 'test', password: 'password' } });
			writePendingLogout('cookie', null);

			signOut.answer({ response: new Response(null, { status: 503 }) });

			await expect(signingOut).resolves.toBe(false);
			await expect(signingIn).rejects.toBeInstanceOf(AuthPendingLogoutException);
			expect(postsTo(LOGIN_PATH)).toHaveLength(0);
		});
		it("does not revoke the new session with another tab's sign-out queued behind the sign-in", async (): Promise<void> => {
			const signIn = pending();

			backendClient.POST.mockReturnValueOnce(signIn.promise);
			backendClient.GET.mockResolvedValue(profileResponse());

			const signingIn = otherTab.create({ data: { username: 'test', password: 'password' } });

			await vi.waitFor(() => expect(postsTo(LOGIN_PATH)).toHaveLength(1));

			// This tab signs out while the sign-in is on the wire: its sign-out of the refresh cookie waits for the lock
			const signingOut = sessionStore.logout();

			await new Promise((resolve) => setTimeout(resolve, 0));
			expect(readPendingLogout('cookie')).not.toBeNull();

			signIn.answer(tokenPair('access-new', 'refresh-new'));

			await signingIn;
			// The sign-in replaced the cookie the sign-out meant: sending it now would revoke the new session
			await expect(signingOut).resolves.toBe(true);

			expect(postsTo(LOGOUT_PATH)).toHaveLength(0);
			expect(readPendingLogout('cookie')).toBeNull();
			expect(otherTab.accessToken()).toBe('access-new');
		});

		it('still sends a queued sign-out of the refresh cookie while its marker is there', async (): Promise<void> => {
			const refresh = pending();

			backendClient.POST.mockReturnValueOnce(refresh.promise).mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			const refreshing = otherTab.refreshSession();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));

			const signingOut = sessionStore.logout();

			refresh.answer({ error: { message: 'unauthorized' }, response: new Response(null, { status: 401 }) });

			await refreshing;
			await expect(signingOut).resolves.toBe(true);

			expect(postsTo(LOGOUT_PATH)).toHaveLength(1);
			expect(readPendingLogout('cookie')).toBeNull();
		});
	});

	describe('inside a frame (storage transport)', (): void => {
		const storageHeaders = { [SESSION_TRANSPORT_HEADER]: SESSION_TRANSPORT_STORAGE };

		beforeEach((): void => {
			transport.current = 'storage';
		});

		it('restores the session from the stored refresh token and stores its successor', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'stored-2'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);

			expect(postsTo(REFRESH_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-1' } }, headers: storageHeaders, credentials: 'omit' });
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-2');
			expect(JSON.stringify(sessionStore.$state)).not.toContain('stored-2');
		});

		it('restores nothing when another tab signs out while the restoring refresh is in flight', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockImplementationOnce(async () => {
				// Another tab's logout removes the stored token and writes its marker before it waits for the lock
				removeStoredRefreshToken();
				writePendingLogout('storage', 'stored-1');

				return tokenPair('access-1', 'stored-2');
			});
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(backendClient.GET).not.toHaveBeenCalled();
			expect(sessionStore.tokenPair).toBeNull();
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
		});

		it('restores nothing when another tab signs out and the backend confirms it while the profile is loading', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'stored-2'));
			backendClient.GET.mockImplementationOnce(async () => {
				removeStoredRefreshToken();
				writeSignOutStamp('storage');
				writePendingLogout('storage', 'stored-2');
				clearPendingLogout('storage', 'stored-2');

				return profileResponse();
			});

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(sessionStore.tokenPair).toBeNull();
			expect(readPendingLogout('storage')).toBeNull();
		});

		it('restores the newer session another tab signed in to while listed revocations were sent', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-a');
			addUnrevokedRefreshToken('stored-old', 'storage');

			backendClient.POST.mockImplementationOnce(async () => {
				// Another tab signs out of session A, the backend confirms it, and it signs in to session B
				removeStoredRefreshToken();
				writeSignOutStamp('storage');
				writePendingLogout('storage', 'stored-a');
				clearPendingLogout('storage', 'stored-a');
				localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-b');

				return { response: new Response(null, { status: 204 }) };
			}).mockResolvedValueOnce(tokenPair('access-b', 'stored-b2'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);
			expect(sessionStore.accessToken()).toBe('access-b');
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-b2');
		});

		it('shares its sign-out with other tabs when storage is full and cookies are blocked', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-refresh-token'.repeat(10));

			const write = Storage.prototype.setItem;

			// Full: nothing fits until the refresh token is gone
			const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string): void {
				if (this.getItem(REFRESH_TOKEN_STORAGE_KEY) !== null) throw new DOMException('full', 'QuotaExceededError');

				write.call(this, key, value);
			});
			const cookies = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => undefined);

			try {
				backendClient.POST.mockResolvedValue({ response: new Response(null, { status: 204 }) });

				await expect(sessionStore.logout()).resolves.toBe(true);

				expect(localStorage.getItem(STORAGE_SIGN_OUT_STAMP_STORAGE_KEY)).not.toBeNull();
			} finally {
				full.mockRestore();
				cookies.mockRestore();
			}
		});

		describe('when storage is full and cookies are blocked', (): void => {
			let full: { mockRestore: () => void };
			let cookies: { mockRestore: () => void };

			const block = (): void => {
				const write = Storage.prototype.setItem;

				full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string): void {
					// The session lock keeps its entry, so the test does not wait for the lock's limit
					if (!key.startsWith(SESSION_LOCK_LEASE_STORAGE_KEY)) throw new DOMException('full', 'QuotaExceededError');

					write.call(this, key, value);
				});
				cookies = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => undefined);
			};

			afterEach((): void => {
				full.mockRestore();
				cookies.mockRestore();
			});

			it('restores nothing when another tab without a stored token signs out while the profile is loading', async (): Promise<void> => {
				localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
				backendClient.POST.mockResolvedValue(tokenPair('access-1', 'stored-2'));
				backendClient.GET.mockImplementationOnce(async () => {
					block();
					// No token to free and no marker to leave: all the other tab's sign-out can do is remove the stamp
					localStorage.removeItem(STORAGE_SIGN_OUT_STAMP_STORAGE_KEY);

					return profileResponse();
				});

				await expect(sessionStore.initialize()).resolves.toBe(false);
				expect(sessionStore.tokenPair).toBeNull();
			});

			it('restores nothing when no sign-out stamp can be shared at all', async (): Promise<void> => {
				localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
				block();
				backendClient.POST.mockResolvedValue(tokenPair('access-1', 'stored-2'));

				await expect(sessionStore.initialize()).resolves.toBe(false);

				expect(backendClient.GET).not.toHaveBeenCalled();
				expect(sessionStore.tokenPair).toBeNull();

				// The stored token was not spent: a load that finds room again restores the session
				expect(postsTo(REFRESH_PATH)).toHaveLength(0);
				expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');

				full.mockRestore();
				cookies.mockRestore();
				backendClient.GET.mockResolvedValue(profileResponse());

				await expect(sessionStore.initialize()).resolves.toBe(true);
			});
		});

		it('keeps a restore apart from a sign-out of the cookie transport', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'stored-2'));
			backendClient.GET.mockImplementationOnce(async () => {
				writeSignOutStamp('cookie');

				return profileResponse();
			});

			await expect(sessionStore.initialize()).resolves.toBe(true);
		});

		it('does not call the backend on reload without a stored refresh token', async (): Promise<void> => {
			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(backendClient.POST).not.toHaveBeenCalled();
		});

		it('logs in with the transport header and stores the refresh token', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'stored-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await sessionStore.create({ data: { username: 'test', password: 'password' } });

			expect(postsTo(LOGIN_PATH)[0][1]).toMatchObject({ headers: storageHeaders, credentials: 'omit' });
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');
		});

		// Another tab of the same framed admin shares the stored token. A copy older than the backend's grace window counts as
		// reuse and ends the whole session, so every refresh must present what is stored now.
		it('reads the stored refresh token afresh for every refresh', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'stored-2'));

			await sessionStore.refresh();

			// The other tab rotates the token meanwhile
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-3-from-other-tab');
			backendClient.POST.mockResolvedValueOnce(tokenPair('access-2', 'stored-4'));

			await sessionStore.refresh();

			expect(postsTo(REFRESH_PATH).map((call) => (call[1] as { body: { data: { token: string } } }).body.data.token)).toEqual([
				'stored-1',
				'stored-3-from-other-tab',
			]);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-4');
		});

		it("keeps another tab's newer token when both tabs rotated the same one", async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');

			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

			const refreshing = sessionStore.refresh();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-2-from-other-tab');
			answer(tokenPair('access-1', 'stored-2-from-this-tab'));

			await expect(refreshing).resolves.toBe(true);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-2-from-other-tab');
		});

		it('removes a stored token the backend rejected, but not a newer one another tab stored', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValueOnce(rejection(403));

			await expect(sessionStore.refresh()).resolves.toBe(false);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();

			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-2');

			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

			const refreshing = sessionStore.refresh();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(2));
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-3-from-other-tab');
			answer(rejection(403));

			await expect(refreshing).resolves.toBe(false);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-3-from-other-tab');
		});

		it('keeps the stored token when the backend fails for another reason', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValueOnce(rejection(502));

			// Not `false`: callers end the session on that, and a server error says nothing about it
			await expect(sessionStore.refresh()).rejects.toBeInstanceOf(AuthSessionUnavailableException);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');
		});

		it('logs out with the stored token and removes it', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			await sessionStore.logout();

			expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-1' } }, credentials: 'omit' });
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
		});

		it('hands an unconfirmed sign-out over to the background revocation instead of dropping it on sign-in', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-old');
			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));
			await expect(sessionStore.logout()).resolves.toBe(false);

			// The retry before the sign-in fails too; the sign-in goes ahead, and the old token is revoked right after it
			let answerRevocation!: (value: unknown) => void;

			backendClient.POST.mockReset()
				.mockResolvedValueOnce({ response: new Response(null, { status: 500 }) })
				.mockResolvedValueOnce(tokenPair('access-1', 'stored-new'))
				.mockReturnValueOnce(new Promise((resolve) => (answerRevocation = resolve)));
			backendClient.GET.mockResolvedValue(profileResponse());

			await sessionStore.create({ data: { username: 'tester', password: 'secret' } });

			expect(sessionStore.isSignedIn()).toBe(true);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-new');
			expect(localStorage.getItem(PENDING_STORAGE_LOGOUT_STORAGE_KEY)).toBeNull();
			expect(readUnrevokedRefreshTokens()).toEqual(['stored-old']);
			await vi.waitFor(() => expect(backendClient.POST.mock.calls.map((call) => call[0])).toEqual([LOGOUT_PATH, LOGIN_PATH, LOGOUT_PATH]));
			expect(postsTo(LOGOUT_PATH)[1][1]).toEqual({ body: { data: { token: 'stored-old' } }, credentials: 'omit' });

			// The backend is still down: the token stays listed, and the new session is not held back by it
			answerRevocation({ response: new Response(null, { status: 503 }) });
			await vi.waitFor(() => expect(readUnrevokedRefreshTokens()).toEqual(['stored-old']));

			backendClient.POST.mockReset().mockResolvedValueOnce(tokenPair('access-2', 'stored-newer'));
			await expect(sessionStore.refresh()).resolves.toBe(true);

			// The next page load revokes it in the background, next to restoring the new session
			setActivePinia(createPinia());
			backendClient.POST.mockReset().mockImplementation((path: string) =>
				Promise.resolve(path === LOGOUT_PATH ? { response: new Response(null, { status: 204 }) } : tokenPair('access-3', 'stored-newest'))
			);

			await expect(useSession().initialize()).resolves.toBe(true);
			await vi.waitFor(() => expect(readUnrevokedRefreshTokens()).toEqual([]));
			expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-old' } }, credentials: 'omit' });
		});

		describe('when storage cannot list the token of an unconfirmed sign-out', (): void => {
			const refuseUnrevokedEntries = (): void => {
				const setItem = Storage.prototype.setItem;

				vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string): void {
					if (key.startsWith(UNREVOKED_REFRESH_TOKEN_STORAGE_KEY_PREFIX)) {
						throw new DOMException('Full', 'QuotaExceededError');
					}

					setItem.call(this, key, value);
				});
			};

			afterEach((): void => {
				vi.restoreAllMocks();
			});

			it('keeps the pending marker and holds the sign-in back', async (): Promise<void> => {
				writePendingLogout('storage', 'stored-old');
				refuseUnrevokedEntries();
				backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 503 }) });

				await expect(sessionStore.create({ data: { username: 'tester', password: 'secret' } })).rejects.toBeInstanceOf(AuthPendingLogoutException);

				expect(readPendingLogout('storage')).toEqual({ token: 'stored-old' });
				expect(readUnrevokedRefreshTokens()).toEqual([]);
				expect(postsTo(LOGIN_PATH)).toHaveLength(0);
			});

			it("keeps the marker of another tab's sign-out that came during the sign-in and sends it at once", async (): Promise<void> => {
				let answerLogin!: (value: unknown) => void;

				backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answerLogin = resolve))).mockResolvedValueOnce({
					response: new Response(null, { status: 503 }),
				});
				backendClient.GET.mockResolvedValue(profileResponse());

				const signingIn = sessionStore.create({ data: { username: 'tester', password: 'secret' } });

				await vi.waitFor(() => expect(postsTo(LOGIN_PATH)).toHaveLength(1));

				// Another tab signs out while the sign-in is in flight, and storage cannot list its token
				writePendingLogout('storage', 'stored-old');
				refuseUnrevokedEntries();

				answerLogin(tokenPair('access-1', 'stored-new'));
				await signingIn;

				expect(readPendingLogout('storage')).toEqual({ token: 'stored-old' });
				await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));
				expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-old' } }, credentials: 'omit' });

				// Not confirmed: the marker stays, the only copy of the old token across a reload
				await vi.waitFor(() => expect(readPendingLogout('storage')).toEqual({ token: 'stored-old' }));
			});
		});

		it('keeps its pending sign-out apart from the top-level admin sharing the same storage', async (): Promise<void> => {
			// The top-level admin of the same origin signed out without confirmation
			localStorage.setItem(PENDING_LOGOUT_STORAGE_KEY, 'cookie');
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'stored-2'));
			backendClient.GET.mockResolvedValue(profileResponse());

			// The frame restores its own session, and leaves the top-level marker in place
			await expect(sessionStore.initialize()).resolves.toBe(true);
			expect(postsTo(LOGOUT_PATH)).toHaveLength(0);

			backendClient.POST.mockResolvedValueOnce(tokenPair('access-2', 'stored-3'));
			await sessionStore.create({ data: { username: 'tester', password: 'secret' } });

			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBe('cookie');
		});

		it('sends the cookies along behind Home Assistant ingress, which needs its own session cookie', async (): Promise<void> => {
			window.history.replaceState(null, '', '/api/hassio_ingress/abc123/devices');

			try {
				writeStoredRefreshToken('stored-1');
				backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'stored-2'));

				await expect(sessionStore.refresh()).resolves.toBe(true);

				expect(postsTo(REFRESH_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-1' } }, headers: storageHeaders });
				expect(readStoredRefreshToken()).toBe('stored-2');
				// Scoped to this installation: another Smart Panel behind the same Home Assistant keeps its own
				expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();

				removeStoredRefreshToken();
			} finally {
				window.history.replaceState(null, '', '/');
			}
		});

		it('logs out without a backend call when nothing is stored', async (): Promise<void> => {
			await expect(sessionStore.logout()).resolves.toBe(true);

			expect(backendClient.POST).not.toHaveBeenCalled();
		});

		it('keeps the token of an unconfirmed sign-out to revoke it on the next load', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));

			await expect(sessionStore.logout()).resolves.toBe(false);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
			expect(localStorage.getItem(PENDING_STORAGE_LOGOUT_STORAGE_KEY)).toBe('stored-1');
			expect(localStorage.getItem(PENDING_LOGOUT_STORAGE_KEY)).toBeNull();

			setActivePinia(createPinia());
			backendClient.POST.mockReset().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			await expect(useSession().initialize()).resolves.toBe(false);
			expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-1' } }, credentials: 'omit' });
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
			expect(localStorage.getItem(PENDING_STORAGE_LOGOUT_STORAGE_KEY)).toBeNull();
		});

		it('restores a sign-in that answered while an earlier sign-out was pending, once that sign-out is confirmed', async (): Promise<void> => {
			localStorage.setItem(PENDING_STORAGE_LOGOUT_STORAGE_KEY, 'stored-old');
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-new');

			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) }).mockResolvedValueOnce(
				tokenPair('access-new', 'stored-newer')
			);
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);
			expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-old' } }, credentials: 'omit' });
			expect(postsTo(REFRESH_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-new' } }, headers: storageHeaders, credentials: 'omit' });
			expect(sessionStore.accessToken()).toBe('access-new');
			expect(localStorage.getItem(PENDING_STORAGE_LOGOUT_STORAGE_KEY)).toBeNull();
		});

		it('restores nothing while the earlier sign-out stays unconfirmed, nor the signed-out token itself', async (): Promise<void> => {
			localStorage.setItem(PENDING_STORAGE_LOGOUT_STORAGE_KEY, 'stored-old');
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-new');

			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 503 }) });

			await expect(sessionStore.initialize()).resolves.toBe(false);
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-new');

			setActivePinia(createPinia());
			sessionStore = useSession();
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-old');
			backendClient.POST.mockReset().mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			await expect(sessionStore.initialize()).resolves.toBe(false);
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
		});

		it('keeps a session working for the page when storage is blocked', async (): Promise<void> => {
			const denied = (): never => {
				throw new DOMException('denied', 'SecurityError');
			};

			vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
			vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
			vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(denied);

			// Restored even when an assertion fails, so the next test can seed storage
			try {
				backendClient.POST.mockResolvedValueOnce(tokenPair('access-1', 'stored-1')).mockResolvedValueOnce(tokenPair('access-2', 'stored-2'));
				backendClient.GET.mockResolvedValue(profileResponse());

				await sessionStore.create({ data: { username: 'tester', password: 'secret' } });

				// The access token expires: the refresh presents the token kept in memory, not nothing
				await expect(sessionStore.refresh()).resolves.toBe(true);
				expect(postsTo(REFRESH_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-1' } }, headers: storageHeaders, credentials: 'omit' });
				expect(sessionStore.accessToken()).toBe('access-2');

				backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

				await expect(sessionStore.logout()).resolves.toBe(true);
				expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-2' } }, credentials: 'omit' });
			} finally {
				vi.restoreAllMocks();
			}
		});

		it('does not bring a signed-out session back with a late refresh answer', async (): Promise<void> => {
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');

			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			const refreshing = sessionStore.refresh();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));

			// The sign-out waits for the session lock the refresh holds
			const loggingOut = sessionStore.logout();

			answer(tokenPair('access-1', 'stored-2'));

			await expect(loggingOut).resolves.toBe(true);
			await expect(refreshing).resolves.toBe(false);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
			expect(sessionStore.tokenPair).toBeNull();
		});
	});

	describe('upgrade from the script-readable cookies of earlier versions', (): void => {
		beforeEach((): void => {
			setCookie('token', 'legacy-access');
			setCookie('refresh_token', 'legacy-refresh');
		});

		it('moves the session onto the HttpOnly cookie with the legacy refresh token once, and deletes both cookies', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);

			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(postsTo(REFRESH_PATH)[0][1]).toEqual({ body: { data: { token: 'legacy-refresh' } }, headers: {} });
			expect(document.cookie).not.toContain('legacy-');
		});

		it('falls back to the refresh cookie when the legacy token is rejected', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(rejection(403)).mockResolvedValueOnce(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);

			expect(postsTo(REFRESH_PATH).map((call) => (call[1] as { body: unknown }).body)).toEqual([{ data: { token: 'legacy-refresh' } }, {}]);
			expect(document.cookie).not.toContain('legacy-');
		});

		it('keeps the legacy cookie for a later load when the migration cannot reach the backend', async (): Promise<void> => {
			backendClient.POST.mockRejectedValueOnce(new TypeError('network down'));

			// A temporary failure, and the refresh cookie is not tried meanwhile
			await expect(sessionStore.initialize()).rejects.toBeInstanceOf(AuthSessionUnavailableException);

			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(document.cookie).toContain('refresh_token=legacy-refresh');
			expect(document.cookie).not.toContain('legacy-access');

			// The next load tries the legacy token again
			setActivePinia(createPinia());
			backendClient.POST.mockReset().mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(useSession().initialize()).resolves.toBe(true);
			expect(postsTo(REFRESH_PATH)[0][1]).toEqual({ body: { data: { token: 'legacy-refresh' } }, headers: {} });
			expect(document.cookie).not.toContain('legacy-');
		});

		it('keeps the legacy cookie when the backend fails the migration for another reason', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(rejection(500)).mockResolvedValueOnce(rejection(403));

			// The legacy token may still hold the session: the page load fails for now, and the next one tries it again
			await expect(sessionStore.initialize()).rejects.toBeInstanceOf(AuthSessionUnavailableException);

			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(document.cookie).toContain('refresh_token=legacy-refresh');
		});

		it('restores nothing from the refresh cookie while the migration is unavailable, so an older session cannot return later', async (): Promise<void> => {
			backendClient.POST.mockResolvedValueOnce(rejection(503)).mockResolvedValueOnce(tokenPair('access-cookie', 'refresh-cookie'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).rejects.toBeInstanceOf(AuthSessionUnavailableException);

			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(sessionStore.tokenPair).toBeNull();
			expect(document.cookie).toContain('refresh_token=legacy-refresh');

			// The next load settles it with the legacy token first, and drops the legacy cookie once answered
			setActivePinia(createPinia());
			backendClient.POST.mockReset().mockResolvedValueOnce(rejection(403)).mockResolvedValueOnce(tokenPair('access-cookie', 'refresh-cookie'));

			await expect(useSession().initialize()).resolves.toBe(true);
			expect(postsTo(REFRESH_PATH).map((call) => (call[1] as { body: unknown }).body)).toEqual([{ data: { token: 'legacy-refresh' } }, {}]);
			expect(document.cookie).not.toContain('legacy-');
		});

		it('deletes the legacy cookie once a migration its caller gave up on is answered', async (): Promise<void> => {
			vi.useFakeTimers();

			try {
				let answer!: (value: unknown) => void;

				backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

				const restoring = sessionStore.initialize();
				const outcome = expect(restoring).rejects.toBeInstanceOf(ApiRequestTimeoutError);

				await vi.advanceTimersByTimeAsync(SESSION_REFRESH_TIMEOUT_MS);
				await outcome;

				expect(document.cookie).toContain('refresh_token=legacy-refresh');

				answer(tokenPair('access-1', 'refresh-1'));
				await vi.runAllTimersAsync();

				expect(document.cookie).not.toContain('legacy-');
			} finally {
				vi.useRealTimers();
			}
		});

		it('drops the legacy cookies after an unconfirmed sign-out instead of migrating', async (): Promise<void> => {
			localStorage.setItem(PENDING_LOGOUT_STORAGE_KEY, 'cookie');
			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
			expect(document.cookie).not.toContain('legacy-');
		});

		it('moves a framed session into storage', async (): Promise<void> => {
			transport.current = 'storage';
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'stored-1'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);

			expect(postsTo(REFRESH_PATH)[0][1]).toEqual({
				body: { data: { token: 'legacy-refresh' } },
				headers: { [SESSION_TRANSPORT_HEADER]: SESSION_TRANSPORT_STORAGE },
				credentials: 'omit',
			});
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');
			expect(document.cookie).not.toContain('legacy-');
		});

		it('stores no migrated token, and revokes it, when another tab signs out while the migration is in flight', async (): Promise<void> => {
			transport.current = 'storage';
			backendClient.POST.mockImplementationOnce(async () => {
				writeSignOutStamp('storage');

				return tokenPair('access-1', 'stored-1');
			}).mockResolvedValue({ response: new Response(null, { status: 204 }) });

			await expect(sessionStore.initialize()).resolves.toBe(false);

			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBeNull();
			expect(sessionStore.tokenPair).toBeNull();
			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));
			expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'stored-1' } }, credentials: 'omit' });
		});

		it('migrates the legacy token after an ordinary refresh that was already running', async (): Promise<void> => {
			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve))).mockResolvedValueOnce(
				tokenPair('access-legacy', 'refresh-legacy')
			);
			backendClient.GET.mockResolvedValue(profileResponse());

			const refreshing = sessionStore.refreshSession();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));

			const restoring = sessionStore.initialize();

			answer(tokenPair('access-cookie', 'refresh-cookie'));

			await expect(refreshing).resolves.toBe('refreshed');
			await expect(restoring).resolves.toBe(true);
			expect(postsTo(REFRESH_PATH).map((call) => (call[1] as { body: unknown }).body)).toEqual([{}, { data: { token: 'legacy-refresh' } }]);
			expect(sessionStore.accessToken()).toBe('access-legacy');
			expect(document.cookie).not.toContain('legacy-');
		});

		it('refreshes the session itself when a migration it waited for is rejected', async (): Promise<void> => {
			let answer!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answer = resolve))).mockResolvedValue(
				tokenPair('access-cookie', 'refresh-cookie')
			);
			backendClient.GET.mockResolvedValue(profileResponse());

			const restoring = sessionStore.initialize();

			await vi.waitFor(() => expect(postsTo(REFRESH_PATH)).toHaveLength(1));

			const refreshing = sessionStore.refreshSession();

			answer(rejection(403));

			await expect(refreshing).resolves.toBe('refreshed');
			await expect(restoring).resolves.toBe(true);
			// Both joined the one ordinary refresh that followed
			expect(postsTo(REFRESH_PATH)).toHaveLength(2);
		});
	});

	describe('initialization failures', (): void => {
		it('propagates a refresh timeout without signing out', async (): Promise<void> => {
			const timeout = new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS);

			backendClient.POST.mockRejectedValue(timeout);

			await expect(sessionStore.initialize()).rejects.toBe(timeout);
			expect(sessionStore.tokenPair).toBeNull();
		});

		it('keeps the stored refresh token when the refresh times out inside a frame', async (): Promise<void> => {
			transport.current = 'storage';
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockRejectedValue(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS));

			await expect(sessionStore.initialize()).rejects.toBeInstanceOf(ApiRequestTimeoutError);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');
		});

		it('propagates a timeout while loading the profile without signing out', async (): Promise<void> => {
			const timeout = new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS);

			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockRejectedValue(timeout);

			await expect(sessionStore.initialize()).rejects.toBe(timeout);
			expect(sessionStore.accessToken()).toBe('access-1');
			expect(sessionStore.profile).toBeNull();
		});

		it('keeps the session when the refresh behind the profile request finds the backend unavailable', async (): Promise<void> => {
			const unavailable = new AuthSessionUnavailableException('The session could not be refreshed right now.');

			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockRejectedValue(unavailable);

			await expect(sessionStore.initialize()).rejects.toBe(unavailable);
			expect(sessionStore.accessToken()).toBe('access-1');
		});

		it('throws when the profile cannot be loaded', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue(tokenPair('access-1', 'refresh-1'));
			backendClient.GET.mockResolvedValue({ error: new Error('Failed to initialize session.') });

			await expect(sessionStore.initialize()).rejects.toThrow(AuthException);
		});

		it('reports a refresh that cannot reach the backend as a temporary failure', async (): Promise<void> => {
			backendClient.POST.mockRejectedValue(new TypeError('Failed to fetch'));

			await expect(sessionStore.initialize()).rejects.toBeInstanceOf(AuthSessionUnavailableException);
			expect(sessionStore.tokenPair).toBeNull();
			await expect(sessionStore.refreshSession()).resolves.toBe('unavailable');
			await expect(sessionStore.refresh()).rejects.toBeInstanceOf(AuthSessionUnavailableException);
		});

		it('keeps the stored refresh token when the refresh cannot reach the backend inside a frame', async (): Promise<void> => {
			transport.current = 'storage';
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');
			backendClient.POST.mockRejectedValue(new TypeError('Failed to fetch'));

			await expect(sessionStore.initialize()).rejects.toBeInstanceOf(AuthSessionUnavailableException);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-1');

			// Once the backend is back, the kept token restores the session
			backendClient.POST.mockReset().mockResolvedValue(tokenPair('access-1', 'stored-2'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);
			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-2');
		});
	});

	describe('login', (): void => {
		it('should create a session on login', async (): Promise<void> => {
			const userId = uuid();

			backendClient.POST.mockResolvedValue(tokenPair('mockAccessToken', 'mockRefreshToken'));
			backendClient.GET.mockResolvedValue({
				data: { data: { id: userId, username: 'tester', role: UsersModuleUserRole.user, created_at: '2024-03-01T12:00:00Z' } },
			});

			const user = await sessionStore.create({ data: { username: 'test', password: 'password' } });

			expect(user).toEqual({
				id: userId,
				draft: false,
				username: 'tester',
				email: null,
				firstName: null,
				lastName: null,
				isHidden: false,
				role: UsersModuleUserRole.user,
				language: null,
				createdAt: new Date('2024-03-01T12:00:00Z'),
				updatedAt: null,
			});
			expect(sessionStore.accessToken()).toBe('mockAccessToken');
		});

		it('revokes a session whose sign-in answers after a sign-out', async (): Promise<void> => {
			let answerLogin!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answerLogin = resolve)))
				// The sign-out of the (not yet existing) session, then the revocation of the late one
				.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
				.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) });

			const signingIn = sessionStore.create({ data: { username: 'tester', password: 'secret' } });

			await vi.waitFor(() => expect(postsTo(LOGIN_PATH)).toHaveLength(1));

			// The sign-out waits for the session lock the sign-in holds, so it is answered after the sign-in
			const loggingOut = sessionStore.logout();

			// Handled before the sign-out is awaited: the sign-in rejects while the sign-out still waits for the lock
			const signInRejected = expect(signingIn).rejects.toBeInstanceOf(AuthException);

			answerLogin(tokenPair('access-late', 'refresh-late'));
			await loggingOut;

			await signInRejected;
			expect(sessionStore.isSignedIn()).toBe(false);

			// Revoked by its own token: the backend clears the refresh cookie only while it still holds this session
			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(2));
			expect(postsTo(LOGOUT_PATH)[1][1]).toEqual({ body: { data: { token: 'refresh-late' } } });
			await vi.waitFor(() => expect(readUnrevokedRefreshTokens()).toEqual([]));
		});

		it('keeps revoking a late sign-in session the backend has not confirmed', async (): Promise<void> => {
			let answerLogin!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answerLogin = resolve)))
				.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
				.mockResolvedValueOnce({ response: new Response(null, { status: 503 }) });

			const signingIn = sessionStore.create({ data: { username: 'tester', password: 'secret' } });

			await vi.waitFor(() => expect(postsTo(LOGIN_PATH)).toHaveLength(1));

			// The sign-out waits for the session lock the sign-in holds, so it is answered after the sign-in
			const loggingOut = sessionStore.logout();

			// Handled before the sign-out is awaited: the sign-in rejects while the sign-out still waits for the lock
			const signInRejected = expect(signingIn).rejects.toBeInstanceOf(AuthException);

			answerLogin(tokenPair('access-late', 'refresh-late'));
			await loggingOut;

			await signInRejected;
			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(2));
			expect(readUnrevokedRefreshTokens()).toEqual(['refresh-late']);
		});

		// Storage is full: the revocation entry lives in memory only, and a reload must still not restore the late session
		it.each([
			['keeps a durable guard while', 503, true],
			['drops the guard once', 204, false],
		])(
			'%s the backend has not confirmed a late sign-in revocation storage could not list',
			async (_title: string, revocationStatus: number, guarded: boolean): Promise<void> => {
				let answerLogin!: (value: unknown) => void;

				backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answerLogin = resolve))).mockResolvedValueOnce({
					response: new Response(null, { status: revocationStatus }),
				});

				const signingIn = sessionStore.create({ data: { username: 'tester', password: 'secret' } });

				await vi.waitFor(() => expect(postsTo(LOGIN_PATH)).toHaveLength(1));

				const write = Storage.prototype.setItem;

				// Only the small session lock lease still fits: with it refused too, the revocation waits for the lock
				const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string): void {
					if (key !== SESSION_LOCK_LEASE_STORAGE_KEY) throw new DOMException('full', 'QuotaExceededError');

					write.call(this, key, value);
				});

				try {
					// The session changes without a sign-out of its own (it expired), while the sign-in is in flight
					sessionStore.clear();
					answerLogin(tokenPair('access-late', 'refresh-late'));

					await expect(signingIn).rejects.toBeInstanceOf(AuthException);
					await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));
					expect(postsTo(LOGOUT_PATH)[0][1]).toEqual({ body: { data: { token: 'refresh-late' } } });

					await vi.waitFor(() => expect(readUnrevokedRefreshTokens()).toEqual(guarded ? ['refresh-late'] : []));
					expect(localStorage.length).toBe(0);
					expect(readPendingLogout('cookie')).toEqual(guarded ? { token: null } : null);
					expect(document.cookie.includes(`${PENDING_LOGOUT_COOKIE_NAME}=`)).toBe(guarded);
				} finally {
					setItem.mockRestore();
				}
			}
		);

		it('revokes a listed late sign-in before a page load refreshes its cookie', async (): Promise<void> => {
			addUnrevokedRefreshToken('refresh-late', 'cookie');

			let answerRevocation!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answerRevocation = resolve))).mockResolvedValueOnce(rejection(403));

			const restoring = sessionStore.initialize();

			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));
			// The refresh would restore the late session from the refresh cookie it set
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);

			answerRevocation({ response: new Response(null, { status: 204 }) });

			await expect(restoring).resolves.toBe(false);
			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(readUnrevokedRefreshTokens()).toEqual([]);
		});

		it('holds a page load back no longer than a refresh, and then restores nothing while the revocation is unanswered', async (): Promise<void> => {
			vi.useFakeTimers();

			try {
				addUnrevokedRefreshToken('refresh-late', 'cookie');

				backendClient.POST.mockReturnValueOnce(new Promise(() => undefined));

				const restoring = sessionStore.initialize();

				await vi.advanceTimersByTimeAsync(SESSION_REFRESH_TIMEOUT_MS - 1);
				expect(postsTo(REFRESH_PATH)).toHaveLength(0);

				await vi.advanceTimersByTimeAsync(1);

				await expect(restoring).resolves.toBe(false);
				// The refresh cookie may still hold the late session
				expect(postsTo(REFRESH_PATH)).toHaveLength(0);
				expect(sessionStore.isSignedIn()).toBe(false);
				expect(readUnrevokedRefreshTokens()).toEqual(['refresh-late']);
			} finally {
				vi.useRealTimers();
			}
		});

		it('restores nothing from the cookie while the backend refuses a listed revocation, and again once it confirms', async (): Promise<void> => {
			addUnrevokedRefreshToken('refresh-late', 'cookie');

			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 503 }) });

			await expect(sessionStore.initialize()).resolves.toBe(false);
			expect(postsTo(REFRESH_PATH)).toHaveLength(0);
			expect(readUnrevokedRefreshTokens()).toEqual(['refresh-late']);

			// The next page load, with the backend healthy again: it confirms the sign-out of any token it reads
			setActivePinia(createPinia());
			sessionStore = useSession();

			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) }).mockResolvedValueOnce(
				tokenPair('access-token', 'refresh-token')
			);
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);
			expect(readUnrevokedRefreshTokens()).toEqual([]);
		});

		it('restores a newer session when another tab signed out and in again while listed revocations were sent', async (): Promise<void> => {
			addUnrevokedRefreshToken('refresh-late', 'cookie');

			backendClient.POST.mockImplementationOnce(async () => {
				// Another tab signs out of session A, the backend confirms it, and it signs in to session B
				writeSignOutStamp('cookie');
				writePendingLogout('cookie', null);
				clearPendingLogout('cookie', null);

				return { response: new Response(null, { status: 204 }) };
			}).mockResolvedValueOnce(tokenPair('access-b', 'refresh-b'));
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);
			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(sessionStore.accessToken()).toBe('access-b');
		});

		it('still ends the newer session when another tab signs out while it is refreshed', async (): Promise<void> => {
			addUnrevokedRefreshToken('refresh-late', 'cookie');

			backendClient.POST.mockImplementationOnce(async () => {
				writeSignOutStamp('cookie');

				return { response: new Response(null, { status: 204 }) };
			}).mockImplementationOnce(async () => {
				writeSignOutStamp('cookie');
				writePendingLogout('cookie', null);
				clearPendingLogout('cookie', null);

				return tokenPair('access-b', 'refresh-b');
			});
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(false);
			expect(backendClient.GET).not.toHaveBeenCalled();
			expect(sessionStore.tokenPair).toBeNull();
		});

		it("restores the cookie session while a framed admin's revocation is still unconfirmed", async (): Promise<void> => {
			addUnrevokedRefreshToken('stored-framed', 'storage');

			backendClient.POST.mockResolvedValueOnce({ response: new Response(null, { status: 503 }) }).mockResolvedValueOnce(
				tokenPair('access-token', 'refresh-token')
			);
			backendClient.GET.mockResolvedValue(profileResponse());

			await expect(sessionStore.initialize()).resolves.toBe(true);
			expect(postsTo(LOGOUT_PATH)).toHaveLength(1);
			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			// Still revoked again later
			expect(readUnrevokedRefreshTokens()).toEqual(['stored-framed']);
		});

		it('revokes several listed sessions one after another, each holding the session lock', async (): Promise<void> => {
			addUnrevokedRefreshToken('refresh-late-1', 'cookie');
			addUnrevokedRefreshToken('refresh-late-2', 'cookie');

			let answerFirst!: (value: unknown) => void;

			backendClient.POST.mockReturnValueOnce(new Promise((resolve) => (answerFirst = resolve)))
				.mockResolvedValueOnce({ response: new Response(null, { status: 204 }) })
				.mockResolvedValueOnce(rejection(403));

			const restoring = sessionStore.initialize();

			await vi.waitFor(() => expect(postsTo(LOGOUT_PATH)).toHaveLength(1));
			await Promise.resolve();
			expect(postsTo(LOGOUT_PATH)).toHaveLength(1);

			answerFirst({ response: new Response(null, { status: 204 }) });

			await expect(restoring).resolves.toBe(false);
			expect(postsTo(LOGOUT_PATH)).toHaveLength(2);
			expect(postsTo(REFRESH_PATH)).toHaveLength(1);
			expect(readUnrevokedRefreshTokens()).toEqual([]);
		});

		it('should throw error when session creation fails', async (): Promise<void> => {
			backendClient.POST.mockResolvedValue({ data: undefined, error: new Error('Failed to create user session.') });

			(getErrorReason as Mock).mockReturnValue('Failed to create user session.');

			await expect(sessionStore.create({ data: { username: 'test', password: 'wrong-password' } })).rejects.toThrow(AuthException);
		});

		it('preserves throttle metadata and permits a subsequent successful login', async () => {
			const payload = { data: { username: 'test', password: 'password' } };

			backendClient.POST.mockResolvedValueOnce({
				error: { message: 'Too many requests' },
				response: new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
			});

			await expect(sessionStore.create(payload)).rejects.toMatchObject({ status: 429, retryAfterSeconds: 60 });
			expect(sessionStore.semaphore.creating).toBe(false);
			expect(sessionStore.tokenPair).toBeNull();

			backendClient.POST.mockResolvedValueOnce(tokenPair('mockAccessToken', 'mockRefreshToken'));
			backendClient.GET.mockResolvedValueOnce(profileResponse());

			await expect(sessionStore.create(payload)).resolves.toMatchObject({ username: 'tester' });
			expect(sessionStore.semaphore.creating).toBe(false);
		});

		it('identifies rejected credentials without classifying profile failures as login failures', async () => {
			const payload = { data: { username: 'test', password: 'password' } };

			backendClient.POST.mockResolvedValueOnce({
				error: { message: 'Invalid email or password' },
				response: new Response(null, { status: 404 }),
			});

			await expect(sessionStore.create(payload)).rejects.toBeInstanceOf(AuthLoginException);

			backendClient.POST.mockResolvedValueOnce(tokenPair('mockAccessToken', 'mockRefreshToken'));
			backendClient.GET.mockResolvedValueOnce({ error: { message: 'Profile failed' } });

			await expect(sessionStore.create(payload)).rejects.not.toBeInstanceOf(AuthLoginException);
			expect(sessionStore.semaphore.creating).toBe(false);
		});
	});

	// The backend revokes the presented refresh token before it issues the new pair, so a refresh that completed on the
	// server must still be saved when its answer arrives after the caller gave up.
	describe('a refresh that answers after its callers gave up', (): void => {
		let answer: (value: unknown) => void;

		beforeEach((): void => {
			vi.useFakeTimers();

			backendClient.POST.mockReturnValue(
				new Promise((resolve) => {
					answer = resolve;
				})
			);
		});

		afterEach((): void => {
			vi.useRealTimers();
		});

		const refreshThatTimesOut = async (): Promise<void> => {
			const outcome = sessionStore.refresh().catch((error: unknown) => error);

			await vi.advanceTimersByTimeAsync(SESSION_REFRESH_TIMEOUT_MS);

			const error = await outcome;

			expect(isApiRequestTimeout(error)).toBe(true);
			expect((error as ApiRequestTimeoutError).timeoutMs).toBe(SESSION_REFRESH_TIMEOUT_MS);
		};

		it('reports the timeout to the caller but keeps the request running under the default transport limit', async (): Promise<void> => {
			await refreshThatTimesOut();

			const options = backendClient.POST.mock.lastCall?.[1] as { requestTimeoutMs?: number };

			expect(options.requestTimeoutMs ?? API_REQUEST_TIMEOUT_MS).toBe(API_REQUEST_TIMEOUT_MS);
		});

		it('saves the token pair of a late successful answer', async (): Promise<void> => {
			await refreshThatTimesOut();

			answer(tokenPair('mockNewAccessToken', 'mockNewRefreshToken'));
			await vi.advanceTimersByTimeAsync(0);

			expect(sessionStore.tokenPair?.accessToken).toBe('mockNewAccessToken');
		});

		it('saves the stored refresh token of a late successful answer inside a frame', async (): Promise<void> => {
			transport.current = 'storage';
			localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, 'stored-1');

			await refreshThatTimesOut();

			answer(tokenPair('mockNewAccessToken', 'stored-2'));
			await vi.advanceTimersByTimeAsync(0);

			expect(localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)).toBe('stored-2');
		});

		it('joins the pending request instead of presenting the rotated refresh token again', async (): Promise<void> => {
			await refreshThatTimesOut();

			const joined = sessionStore.refresh();

			answer(tokenPair('mockNewAccessToken', 'mockNewRefreshToken'));

			await expect(joined).resolves.toBe(true);

			expect(backendClient.POST).toHaveBeenCalledTimes(1);
			expect(sessionStore.tokenPair?.accessToken).toBe('mockNewAccessToken');
		});

		it('also bounds a caller that joins the pending request', async (): Promise<void> => {
			await refreshThatTimesOut();

			const joined = sessionStore.refresh().catch((error: unknown) => error);

			await vi.advanceTimersByTimeAsync(SESSION_REFRESH_TIMEOUT_MS);

			expect(isApiRequestTimeout(await joined)).toBe(true);
			expect(backendClient.POST).toHaveBeenCalledTimes(1);
		});

		it('discards a late answer once the session has changed', async (): Promise<void> => {
			await refreshThatTimesOut();

			sessionStore.clear();

			answer(tokenPair('mockNewAccessToken', 'mockNewRefreshToken'));
			await vi.advanceTimersByTimeAsync(0);

			expect(sessionStore.tokenPair).toBeNull();
		});
	});
});
