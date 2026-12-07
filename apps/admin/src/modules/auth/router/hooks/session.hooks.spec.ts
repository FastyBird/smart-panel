import { type ConsolaInstance } from 'consola';
import { jwtDecode } from 'jwt-decode';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as Sentry from '@sentry/vue';

import { ApiRequestTimeoutError, type IStoresManager } from '../../../../common';
import { RouteNames, SESSION_REFRESH_TIMEOUT_MS } from '../../auth.constants';
import type { SessionStore } from '../../store/session.store.types';

import sessionHook, { type ISessionHookNavigation } from './session.hook';

vi.mock('jwt-decode', () => ({
	jwtDecode: vi.fn(),
}));

vi.mock('@sentry/vue', () => ({
	captureException: vi.fn(),
}));

describe('sessionHook', (): void => {
	let mockStoresManager: IStoresManager;
	let mockLogger: ConsolaInstance;

	const mockSessionStore: SessionStore = {
		initialize: vi.fn().mockResolvedValue(true),
		accessToken: vi.fn().mockReturnValue(null),
		refreshToken: vi.fn().mockReturnValue(null),
		clear: vi.fn(),
		refresh: vi.fn(),
		get: vi.fn(),
		isSignedIn: vi.fn().mockReturnValue(false),
		profile: null,
	} as SessionStore;

	let isProd: boolean | undefined;

	beforeEach((): void => {
		vi.clearAllMocks();

		mockStoresManager = {
			getStore: vi.fn().mockReturnValue(mockSessionStore),
		} as unknown as IStoresManager;

		mockLogger = {
			error: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		} as unknown as ConsolaInstance;

		// Store original env value
		isProd = import.meta.env.PROD;
	});

	afterEach((): void => {
		// Restore original env value
		import.meta.env.PROD = isProd || false;

		vi.clearAllMocks();
	});

	it('should call sessionStore.initialize()', async (): Promise<void> => {
		await sessionHook(mockStoresManager, mockLogger);

		expect(mockSessionStore.initialize).toHaveBeenCalled();
	});

	it('should clear session and return undefined if refresh token is expired', async (): Promise<void> => {
		(mockSessionStore.accessToken as Mock).mockReturnValue('valid_access_token');
		(mockSessionStore.refreshToken as Mock).mockReturnValue('expired_refresh_token');

		vi.mocked(jwtDecode).mockImplementation(
			(token) =>
				token === 'expired_refresh_token'
					? { exp: Math.floor(Date.now() / 1000) - 1000 } // Expired
					: { exp: Math.floor(Date.now() / 1000) + 1000 } // Valid
		);

		expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();

		expect(mockSessionStore.clear).toHaveBeenCalled();
	});

	it('should refresh session if access token is expired', async (): Promise<void> => {
		(mockSessionStore.accessToken as Mock).mockReturnValue('expired_access_token');
		(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');

		vi.mocked(jwtDecode).mockImplementation(
			(token) =>
				token === 'expired_access_token'
					? { exp: Math.floor(Date.now() / 1000) - 1000 } // Expired
					: { exp: Math.floor(Date.now() / 1000) + 1000 } // Valid
		);

		(mockSessionStore.refresh as Mock).mockResolvedValue(true);

		await sessionHook(mockStoresManager, mockLogger);

		expect(mockSessionStore.refresh).toHaveBeenCalled();
	});

	it('should clear session and return undefined if session refresh fails', async (): Promise<void> => {
		(mockSessionStore.accessToken as Mock).mockReturnValue('expired_access_token');
		(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');
		(mockSessionStore.refresh as Mock).mockResolvedValue(false);

		vi.mocked(jwtDecode).mockImplementation(() => ({ exp: Math.floor(Date.now() / 1000) - 1000 }));

		expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();

		expect(mockSessionStore.clear).toHaveBeenCalled();
	});

	it('should fetch profile if not loaded', async (): Promise<void> => {
		(mockSessionStore.accessToken as Mock).mockReturnValue('valid_access_token');
		(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');

		vi.mocked(jwtDecode).mockImplementation(() => ({ exp: Math.floor(Date.now() / 1000) + 1000 }));

		mockSessionStore.profile = null;

		(mockSessionStore.get as Mock).mockResolvedValue(true);

		await sessionHook(mockStoresManager, mockLogger);

		expect(mockSessionStore.get).toHaveBeenCalled();
	});

	it('should clear session and return undefined if fetching profile fails', async (): Promise<void> => {
		(mockSessionStore.accessToken as Mock).mockReturnValue('valid_access_token');
		(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');

		vi.mocked(jwtDecode).mockImplementation(() => ({ exp: Math.floor(Date.now() / 1000) + 1000 }));

		mockSessionStore.profile = null;

		(mockSessionStore.get as Mock).mockResolvedValue(false);

		expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();

		expect(mockSessionStore.clear).toHaveBeenCalled();
	});

	it('should refresh session if only refresh token is available', async (): Promise<void> => {
		(mockSessionStore.accessToken as Mock).mockReturnValue(null);
		(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');

		vi.mocked(jwtDecode).mockImplementation(() => ({ exp: Math.floor(Date.now() / 1000) + 1000 }));

		(mockSessionStore.refresh as Mock).mockResolvedValue(true);

		await sessionHook(mockStoresManager, mockLogger);

		expect(mockSessionStore.refresh).toHaveBeenCalled();
	});

	it('should clear session if both tokens are missing', async (): Promise<void> => {
		(mockSessionStore.accessToken as Mock).mockReturnValue(null);
		(mockSessionStore.refreshToken as Mock).mockReturnValue(null);

		vi.mocked(jwtDecode).mockImplementation(() => ({ exp: Math.floor(Date.now() / 1000) + 1000 }));

		await sessionHook(mockStoresManager, mockLogger);

		expect(mockSessionStore.clear).toHaveBeenCalled();
	});

	it('should capture exceptions in Sentry when in production mode', async (): Promise<void> => {
		import.meta.env.PROD = true;

		(mockSessionStore.accessToken as Mock).mockReturnValue('expired_access_token');
		(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');

		vi.mocked(jwtDecode).mockImplementation(
			(token) =>
				token === 'expired_access_token'
					? { exp: Math.floor(Date.now() / 1000) - 1000 } // Expired
					: { exp: Math.floor(Date.now() / 1000) + 1000 } // Valid
		);

		(mockSessionStore.refresh as Mock).mockRejectedValue(new Error('Refresh failed'));

		expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();
		expect(mockSessionStore.clear).toHaveBeenCalled();

		expect(Sentry.captureException).toHaveBeenCalledWith(new Error('Refresh failed'));
	});

	describe.each([
		['access token expired', 'expired_access_token'],
		['access token missing', null],
	])('refresh timeout (%s)', (_name, accessToken): void => {
		const arrange = (): void => {
			(mockSessionStore.accessToken as Mock).mockReturnValue(accessToken);
			(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');

			vi.mocked(jwtDecode).mockImplementation(
				(token) =>
					token === 'expired_access_token'
						? { exp: Math.floor(Date.now() / 1000) - 1000 } // Expired
						: { exp: Math.floor(Date.now() / 1000) + 1000 } // Valid
			);
		};

		it('keeps the session when the refresh times out', async (): Promise<void> => {
			import.meta.env.PROD = true;

			arrange();

			(mockSessionStore.refresh as Mock).mockRejectedValue(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS));

			expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();

			expect(mockSessionStore.clear).not.toHaveBeenCalled();
			expect(Sentry.captureException).not.toHaveBeenCalled();
		});

		it('still clears the session when the refresh fails with another error', async (): Promise<void> => {
			arrange();

			(mockSessionStore.refresh as Mock).mockRejectedValue(new Error('Refresh failed'));

			expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();

			expect(mockSessionStore.clear).toHaveBeenCalled();
		});
	});
	describe('initialization timeout', (): void => {
		it('keeps the session when initialization times out', async (): Promise<void> => {
			import.meta.env.PROD = true;

			(mockSessionStore.initialize as Mock).mockRejectedValue(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS));

			expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();

			expect(mockSessionStore.clear).not.toHaveBeenCalled();
			expect(mockSessionStore.refresh).not.toHaveBeenCalled();
			expect(Sentry.captureException).not.toHaveBeenCalled();
		});

		it('still clears the session when initialization fails with another error', async (): Promise<void> => {
			(mockSessionStore.initialize as Mock).mockRejectedValue(new Error('Initialization failed'));

			expect(await sessionHook(mockStoresManager, mockLogger)).toBeUndefined();

			expect(mockSessionStore.clear).toHaveBeenCalled();
		});
	});

	describe('navigation after a timeout leaves no usable session', (): void => {
		const protectedRoute = {
			fullPath: '/devices/abc?tab=channels',
			meta: { guards: ['authenticated'] },
		};

		const navigation = (from: 'current' | 'initial', to: object = protectedRoute): ISessionHookNavigation => ({
			to: to as ISessionHookNavigation['to'],
			from: { fullPath: from === 'current' ? '/spaces' : '/', matched: from === 'current' ? [{}] : [] } as unknown as ISessionHookNavigation['from'],
			onTimeout: vi.fn(),
		});

		beforeEach((): void => {
			// Earlier cases leave a rejecting implementation behind
			(mockSessionStore.initialize as Mock).mockResolvedValue(true);
		});

		const arrangeInitializationTimeout = (): void => {
			(mockSessionStore.initialize as Mock).mockRejectedValueOnce(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS));
			(mockSessionStore.isSignedIn as Mock).mockReturnValue(false);
		};

		it('stays on the current route and reports the timeout', async (): Promise<void> => {
			arrangeInitializationTimeout();

			const nav = navigation('current');

			expect(await sessionHook(mockStoresManager, mockLogger, nav)).toBe(false);

			expect(nav.onTimeout).toHaveBeenCalledTimes(1);
			expect(mockSessionStore.clear).not.toHaveBeenCalled();
		});

		it('sends the first navigation to sign-in with the destination preserved, keeping the refresh token', async (): Promise<void> => {
			arrangeInitializationTimeout();

			const nav = navigation('initial');

			expect(await sessionHook(mockStoresManager, mockLogger, nav)).toEqual({
				name: RouteNames.SIGN_IN,
				query: { redirect: '/devices/abc?tab=channels' },
			});

			expect(nav.onTimeout).toHaveBeenCalledTimes(1);
			expect(mockSessionStore.clear).not.toHaveBeenCalled();
		});

		it('drops a destination that is not a path inside the app', async (): Promise<void> => {
			arrangeInitializationTimeout();

			const nav = navigation('initial', { fullPath: '//attacker.example/', meta: { guards: ['authenticated'] } });

			expect(await sessionHook(mockStoresManager, mockLogger, nav)).toEqual({ name: RouteNames.SIGN_IN });
		});

		it('continues to a route that does not require a session', async (): Promise<void> => {
			arrangeInitializationTimeout();

			const nav = navigation('initial', { fullPath: '/sign/in', meta: { guards: ['anonymous'] } });

			expect(await sessionHook(mockStoresManager, mockLogger, nav)).toBeUndefined();

			expect(nav.onTimeout).not.toHaveBeenCalled();
			expect(mockSessionStore.clear).not.toHaveBeenCalled();
		});

		it('continues when the session is still signed in', async (): Promise<void> => {
			arrangeInitializationTimeout();
			(mockSessionStore.isSignedIn as Mock).mockReturnValue(true);
			(mockSessionStore.accessToken as Mock).mockReturnValue('valid_access_token');
			vi.mocked(jwtDecode).mockImplementation(() => ({ exp: Math.floor(Date.now() / 1000) + 1000 }));

			const nav = navigation('current');

			expect(await sessionHook(mockStoresManager, mockLogger, nav)).toBeUndefined();

			expect(nav.onTimeout).not.toHaveBeenCalled();
		});

		it('handles a refresh timeout with only the refresh token the same way', async (): Promise<void> => {
			(mockSessionStore.accessToken as Mock).mockReturnValue(null);
			(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');
			(mockSessionStore.refresh as Mock).mockRejectedValueOnce(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS));
			(mockSessionStore.isSignedIn as Mock).mockReturnValue(false);

			const nav = navigation('current');

			expect(await sessionHook(mockStoresManager, mockLogger, nav)).toBe(false);

			expect(nav.onTimeout).toHaveBeenCalledTimes(1);
			expect(mockSessionStore.clear).not.toHaveBeenCalled();
		});

		describe('refresh timeout of a signed-in session whose access token has expired', (): void => {
			const arrangeExpiredSessionRefreshTimeout = (): void => {
				(mockSessionStore.accessToken as Mock).mockReturnValue('expired_access_token');
				(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');
				vi.mocked(jwtDecode).mockImplementation(
					(token: string) =>
						token === 'expired_access_token'
							? { exp: Math.floor(Date.now() / 1000) - 1000 } // Expired
							: { exp: Math.floor(Date.now() / 1000) + 1000 } // Valid
				);
				(mockSessionStore.refresh as Mock).mockRejectedValueOnce(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS));
				// A token pair and a profile are loaded, but the access token can no longer be used
				(mockSessionStore.isSignedIn as Mock).mockReturnValue(true);
			};

			it('stays on the current route and reports the timeout', async (): Promise<void> => {
				arrangeExpiredSessionRefreshTimeout();

				const nav = navigation('current');

				expect(await sessionHook(mockStoresManager, mockLogger, nav)).toBe(false);

				expect(nav.onTimeout).toHaveBeenCalledTimes(1);
				expect(mockSessionStore.clear).not.toHaveBeenCalled();
			});

			it('sends the first navigation to sign-in with the destination preserved', async (): Promise<void> => {
				arrangeExpiredSessionRefreshTimeout();

				const nav = navigation('initial');

				expect(await sessionHook(mockStoresManager, mockLogger, nav)).toEqual({
					name: RouteNames.SIGN_IN,
					query: { redirect: '/devices/abc?tab=channels' },
				});

				expect(nav.onTimeout).toHaveBeenCalledTimes(1);
				expect(mockSessionStore.clear).not.toHaveBeenCalled();
			});
		});

		it('keeps the session when loading the profile times out', async (): Promise<void> => {
			(mockSessionStore.accessToken as Mock).mockReturnValue('valid_access_token');
			(mockSessionStore.refreshToken as Mock).mockReturnValue('valid_refresh_token');
			vi.mocked(jwtDecode).mockImplementation(() => ({ exp: Math.floor(Date.now() / 1000) + 1000 }));
			mockSessionStore.profile = null;
			(mockSessionStore.get as Mock).mockRejectedValueOnce(new ApiRequestTimeoutError(SESSION_REFRESH_TIMEOUT_MS));
			(mockSessionStore.isSignedIn as Mock).mockReturnValue(false);

			const nav = navigation('current');

			expect(await sessionHook(mockStoresManager, mockLogger, nav)).toBe(false);

			expect(nav.onTimeout).toHaveBeenCalledTimes(1);
			expect(mockSessionStore.clear).not.toHaveBeenCalled();
		});
	});
});
