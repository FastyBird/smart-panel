import { useCookies } from 'vue3-cookies';

import { createPinia, setActivePinia } from 'pinia';

import { jwtDecode } from 'jwt-decode';
import { v4 as uuid } from 'uuid';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { API_REQUEST_TIMEOUT_MS, ApiRequestTimeoutError, type IUseBackend, getErrorReason, isApiRequestTimeout, useBackend } from '../../../common';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { ACCESS_TOKEN_COOKIE_NAME, REFRESH_TOKEN_COOKIE_NAME, SESSION_REFRESH_TIMEOUT_MS } from '../auth.constants';
import { AuthException, AuthLoginException } from '../auth.exceptions';

import { useSession } from './session.store';

const backendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
};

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
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		})),
		getErrorReason: vi.fn(),
	};
});

const cookies = {
	get: vi.fn(),
	set: vi.fn(),
	remove: vi.fn(),
};

vi.mock('vue3-cookies', () => ({
	useCookies: vi.fn(() => ({
		cookies,
	})),
}));

vi.mock('jwt-decode', () => ({
	jwtDecode: vi.fn(),
}));

describe('Session Store', (): void => {
	let sessionStore: ReturnType<typeof useSession>;
	let backendMock: IUseBackend;
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let cookiesMock: any;

	beforeEach((): void => {
		setActivePinia(createPinia());

		backendMock = useBackend();
		cookiesMock = useCookies().cookies;

		sessionStore = useSession();

		vi.clearAllMocks();
	});

	it('should initialize store with default values', (): void => {
		expect(sessionStore.tokenPair).toBeNull();
		expect(sessionStore.profile).toBeNull();
		expect(sessionStore.semaphore.fetching).toBe(false);
		expect(sessionStore.semaphore.creating).toBe(false);
		expect(sessionStore.semaphore.updating).toBe(false);
	});

	it('should return null when no access token is set', (): void => {
		expect(sessionStore.accessToken()).toBeNull();
	});

	it('should return null when no refresh token is set', (): void => {
		expect(sessionStore.refreshToken()).toBeNull();
	});

	it('should return false when session is not signed in', (): void => {
		expect(sessionStore.isSignedIn()).toBe(false);
	});

	it('should return false when session is not expired', (): void => {
		expect(sessionStore.isExpired()).toBe(false);
	});

	it('should clear session data', (): void => {
		sessionStore.clear();

		expect(sessionStore.tokenPair).toBeNull();
		expect(sessionStore.profile).toBeNull();

		expect(cookiesMock.remove).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE_NAME);
		expect(cookiesMock.remove).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME);
	});

	it('should initialize session if access token exists', async (): Promise<void> => {
		cookiesMock.get.mockImplementation((name: string) => (name === ACCESS_TOKEN_COOKIE_NAME ? 'mockAccessToken' : 'mockRefreshToken'));

		(jwtDecode as Mock).mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 3600 });

		(backendMock.client.GET as Mock).mockResolvedValue({
			data: { data: { id: uuid(), username: 'tester', role: UsersModuleUserRole.user, created_at: '2024-03-01T12:00:00Z' } },
		});

		const result = await sessionStore.initialize();

		expect(result).toBe(true);
		expect(sessionStore.tokenPair).not.toBeNull();
		expect(sessionStore.profile).not.toBeNull();
	});

	it('should throw error when initializing session fails', async (): Promise<void> => {
		cookiesMock.get.mockImplementation((name: string) => (name === ACCESS_TOKEN_COOKIE_NAME ? 'mockAccessToken' : 'mockRefreshToken'));

		(jwtDecode as Mock).mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 3600 });

		(backendMock.client.GET as Mock).mockResolvedValue({ error: new Error('Failed to initialize session.') });

		await expect(sessionStore.initialize()).rejects.toThrow(AuthException);
	});

	it('propagates a refresh timeout during initialization without signing out', async (): Promise<void> => {
		cookiesMock.get.mockImplementation((name: string) => (name === REFRESH_TOKEN_COOKIE_NAME ? 'mockRefreshToken' : undefined));

		const timeout = new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS);

		(backendMock.client.POST as Mock).mockRejectedValue(timeout);

		await expect(sessionStore.initialize()).rejects.toBe(timeout);

		expect(cookiesMock.remove).not.toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME);
		expect(sessionStore.tokenPair).toBeNull();
	});

	it('propagates a timeout while loading the profile during initialization without signing out', async (): Promise<void> => {
		cookiesMock.get.mockImplementation((name: string) => (name === ACCESS_TOKEN_COOKIE_NAME ? 'mockAccessToken' : 'mockRefreshToken'));

		(jwtDecode as Mock).mockReturnValue({ exp: Math.floor(Date.now() / 1000) - 60 });

		const timeout = new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS);

		(backendMock.client.GET as Mock).mockRejectedValue(timeout);

		await expect(sessionStore.initialize()).rejects.toBe(timeout);

		expect(cookiesMock.remove).not.toHaveBeenCalled();
		expect(sessionStore.profile).toBeNull();
	});

	it('still signs out when the initialization refresh fails with another error', async (): Promise<void> => {
		cookiesMock.get.mockImplementation((name: string) => (name === REFRESH_TOKEN_COOKIE_NAME ? 'mockRefreshToken' : undefined));

		(backendMock.client.POST as Mock).mockRejectedValue(new TypeError('network down'));

		await expect(sessionStore.initialize()).rejects.toThrow(AuthException);

		expect(cookiesMock.remove).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME);
	});

	it('should create a session on login', async (): Promise<void> => {
		const payload = { data: { username: 'test', password: 'password' } };

		const userId = uuid();

		(backendMock.client.POST as Mock).mockResolvedValue({
			data: {
				data: {
					access_token: 'mockAccessToken',
					refresh_token: 'mockRefreshToken',
					type: 'Bearer',
					expiration: Math.floor(Date.now() / 1000) + 3600,
				},
			},
		});

		(backendMock.client.GET as Mock).mockResolvedValue({
			data: { data: { id: userId, username: 'tester', role: UsersModuleUserRole.user, created_at: '2024-03-01T12:00:00Z' } },
		});

		const user = await sessionStore.create(payload);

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

		expect(cookiesMock.set).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE_NAME, 'mockAccessToken', expect.any(String), '/');
		expect(cookiesMock.set).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME, 'mockRefreshToken', expect.any(String), '/');
	});

	it('should throw error when session creation fails', async (): Promise<void> => {
		(backendMock.client.POST as Mock).mockResolvedValue({ data: undefined, error: new Error('Failed to create user session.') });

		(getErrorReason as Mock).mockReturnValue('Failed to create user session.');

		await expect(sessionStore.create({ data: { username: 'test', password: 'wrong-password' } })).rejects.toThrow(AuthException);
	});

	it('preserves throttle metadata and permits a subsequent successful login', async () => {
		const payload = { data: { username: 'test', password: 'password' } };
		(backendMock.client.POST as Mock).mockResolvedValueOnce({
			error: { message: 'Too many requests' },
			response: new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
		});
		await expect(sessionStore.create(payload)).rejects.toMatchObject({ status: 429, retryAfterSeconds: 60 });
		expect(sessionStore.semaphore.creating).toBe(false);
		expect(sessionStore.tokenPair).toBeNull();
		(backendMock.client.POST as Mock).mockResolvedValueOnce({
			data: {
				data: {
					access_token: 'mockAccessToken',
					refresh_token: 'mockRefreshToken',
					type: 'Bearer',
					expiration: Math.floor(Date.now() / 1000) + 3600,
				},
			},
		});
		(backendMock.client.GET as Mock).mockResolvedValueOnce({
			data: {
				data: {
					id: uuid(),
					username: 'tester',
					role: UsersModuleUserRole.user,
					created_at: '2024-03-01T12:00:00Z',
				},
			},
		});
		await expect(sessionStore.create(payload)).resolves.toMatchObject({ username: 'tester' });
		expect(sessionStore.semaphore.creating).toBe(false);
	});

	it('identifies rejected credentials without classifying profile failures as login failures', async () => {
		const payload = { data: { username: 'test', password: 'password' } };
		(backendMock.client.POST as Mock).mockResolvedValueOnce({
			error: { message: 'Invalid email or password' },
			response: new Response(null, { status: 404 }),
		});
		await expect(sessionStore.create(payload)).rejects.toBeInstanceOf(AuthLoginException);
		(backendMock.client.POST as Mock).mockResolvedValueOnce({
			data: {
				data: {
					access_token: 'mockAccessToken',
					refresh_token: 'mockRefreshToken',
					type: 'Bearer',
					expiration: Math.floor(Date.now() / 1000) + 3600,
				},
			},
		});
		(backendMock.client.GET as Mock).mockResolvedValueOnce({ error: { message: 'Profile failed' } });
		await expect(sessionStore.create(payload)).rejects.not.toBeInstanceOf(AuthLoginException);
		expect(sessionStore.semaphore.creating).toBe(false);
	});

	it('should refresh the session when refresh token exists', async (): Promise<void> => {
		cookiesMock.get.mockReturnValue('mockRefreshToken');

		(backendMock.client.POST as Mock).mockResolvedValue({
			data: {
				data: {
					access_token: 'mockNewAccessToken',
					refresh_token: 'mockNewRefreshToken',
					type: 'Bearer',
					expiration: Math.floor(Date.now() / 1000) + 3600,
				},
			},
		});

		const result = await sessionStore.refresh();

		expect(result).toBe(true);

		expect(cookiesMock.set).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE_NAME, 'mockNewAccessToken', expect.any(String), '/');
		expect(cookiesMock.set).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME, 'mockNewRefreshToken', expect.any(String), '/');
	});

	it('should fail refresh when no refresh token is available', async (): Promise<void> => {
		cookiesMock.get.mockReturnValue(null);
		await expect(sessionStore.refresh()).resolves.toBe(false);
	});

	it('should throw an error if refreshing session fails', async (): Promise<void> => {
		cookiesMock.get.mockReturnValue('mockRefreshToken');

		(backendMock.client.POST as Mock).mockResolvedValue({ error: new Error('Refresh session failed.') });

		await expect(sessionStore.refresh()).resolves.toBe(false);
	});

	// The backend revokes the presented refresh token before it issues the new pair, so a refresh that completed on the
	// server must still be saved when its answer arrives after the caller gave up.
	describe('a refresh that answers after its callers gave up', (): void => {
		const refreshedPair = {
			data: {
				data: {
					access_token: 'mockNewAccessToken',
					refresh_token: 'mockNewRefreshToken',
					type: 'Bearer',
					expiration: Math.floor(Date.now() / 1000) + 3600,
				},
			},
		};

		let answer: (value: unknown) => void;

		beforeEach((): void => {
			vi.useFakeTimers();

			cookiesMock.get.mockReturnValue('mockRefreshToken');
			(jwtDecode as Mock).mockReturnValue({ exp: Math.floor(Date.now() / 1000) + 3600 });

			(backendMock.client.POST as Mock).mockReturnValue(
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

			const options = (backendMock.client.POST as Mock).mock.lastCall?.[1] as { requestTimeoutMs?: number };

			expect(options.requestTimeoutMs ?? API_REQUEST_TIMEOUT_MS).toBe(API_REQUEST_TIMEOUT_MS);
		});

		it('saves the token pair and cookies of a late successful answer', async (): Promise<void> => {
			await refreshThatTimesOut();

			expect(cookiesMock.set).not.toHaveBeenCalled();

			answer(refreshedPair);
			await vi.advanceTimersByTimeAsync(0);

			expect(sessionStore.tokenPair?.accessToken).toBe('mockNewAccessToken');
			expect(sessionStore.tokenPair?.refreshToken).toBe('mockNewRefreshToken');
			expect(cookiesMock.set).toHaveBeenCalledWith(ACCESS_TOKEN_COOKIE_NAME, 'mockNewAccessToken', expect.any(String), '/');
			expect(cookiesMock.set).toHaveBeenCalledWith(REFRESH_TOKEN_COOKIE_NAME, 'mockNewRefreshToken', expect.any(String), '/');
		});

		it('joins the pending request instead of presenting the rotated refresh token again', async (): Promise<void> => {
			await refreshThatTimesOut();

			const joined = sessionStore.refresh();

			answer(refreshedPair);

			await expect(joined).resolves.toBe(true);

			expect(backendMock.client.POST).toHaveBeenCalledTimes(1);
			expect(sessionStore.tokenPair?.accessToken).toBe('mockNewAccessToken');
		});

		it('also bounds a caller that joins the pending request', async (): Promise<void> => {
			await refreshThatTimesOut();

			const joined = sessionStore.refresh().catch((error: unknown) => error);

			await vi.advanceTimersByTimeAsync(SESSION_REFRESH_TIMEOUT_MS);

			expect(isApiRequestTimeout(await joined)).toBe(true);
			expect(backendMock.client.POST).toHaveBeenCalledTimes(1);
		});

		it('discards a late answer once the session has changed', async (): Promise<void> => {
			await refreshThatTimesOut();

			sessionStore.clear();
			cookiesMock.set.mockClear();

			answer(refreshedPair);
			await vi.advanceTimersByTimeAsync(0);

			expect(sessionStore.tokenPair).toBeNull();
			expect(cookiesMock.set).not.toHaveBeenCalled();
		});
	});
});
