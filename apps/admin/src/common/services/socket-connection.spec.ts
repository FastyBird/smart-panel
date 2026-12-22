import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FakeSocket } from './__fixtures__/fake-socket';
import { ensureSocketConnection } from './socket-connection';
import type { ISocketSession } from './types';

const createSession = (overrides: Partial<ISocketSession> = {}): ISocketSession => ({
	sessionGeneration: 1,
	isExpired: (): boolean => false,
	refresh: async (): Promise<boolean> => true,
	accessToken: (): string | null => 'valid-token',
	...overrides,
});

describe('ensureSocketConnection', () => {
	let socket: FakeSocket;

	beforeEach(() => {
		socket = new FakeSocket();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('connects with the current access token', async () => {
		await expect(ensureSocketConnection(socket, createSession())).resolves.toBe(true);

		expect(socket.connectCalls).toBe(1);
		expect(socket.handshakes).toEqual([{ token: 'valid-token' }]);
	});

	it('presents the current token at a handshake socket.io starts by itself', async () => {
		let token = 'first-token';

		await ensureSocketConnection(socket, createSession({ accessToken: (): string | null => token }));

		// The session was refreshed over REST since; the transport drops and socket.io reconnects
		token = 'refreshed-token';
		socket.connected = false;
		socket.connect();

		expect(socket.handshakes).toEqual([{ token: 'first-token' }, { token: 'refreshed-token' }]);
	});

	it('keeps the connection when the token of its session was refreshed', async () => {
		let token = 'first-token';
		const session = createSession({ accessToken: (): string | null => token });

		await ensureSocketConnection(socket, session);

		token = 'refreshed-token';

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(true);

		expect(socket.connectCalls).toBe(1);
		expect(socket.disconnectCalls).toBe(0);
	});

	it('keeps a healthy connection although its token has expired and the backend cannot refresh it', async () => {
		let expired = false;
		const refresh = vi.fn(async (): Promise<boolean> => {
			throw new Error('backend unreachable');
		});
		const session = createSession({ isExpired: (): boolean => expired, refresh });

		await ensureSocketConnection(socket, session);

		expired = true;

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(true);

		expect(refresh).not.toHaveBeenCalled();
		expect(socket.disconnectCalls).toBe(0);
	});

	it('does not start a second handshake while one is running', async () => {
		const session = createSession();

		const results = await Promise.all([ensureSocketConnection(socket, session), ensureSocketConnection(socket, session)]);

		expect(results).toEqual([true, true]);
		expect(socket.connectCalls).toBe(1);
	});

	it('stops a socket that is still trying to connect once the session has ended', async () => {
		socket.active = true;

		await expect(ensureSocketConnection(socket, createSession({ accessToken: (): string | null => null }))).resolves.toBe(false);

		expect(socket.disconnectCalls).toBe(1);
	});

	it('does not drop the connection of a new session for the refused refresh of the previous one', async () => {
		const session = createSession({ isExpired: (): boolean => session.sessionGeneration === 1 });
		let answer!: (refreshed: boolean) => void;

		session.refresh = (): Promise<boolean> => new Promise((resolve) => (answer = resolve));

		const previous = ensureSocketConnection(socket, session);

		session.sessionGeneration = 2;

		await ensureSocketConnection(socket, session);

		answer(false);

		await expect(previous).resolves.toBe(true);

		expect(socket.connected).toBe(true);
		expect(socket.disconnectCalls).toBe(0);
	});

	it('refreshes an expired session before connecting', async () => {
		const refresh = vi.fn(async (): Promise<boolean> => true);
		let token = 'expired-token';

		const session = createSession({
			isExpired: (): boolean => true,
			refresh: async (): Promise<boolean> => {
				token = 'refreshed-token';

				return refresh();
			},
			accessToken: (): string | null => token,
		});

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(true);

		expect(refresh).toHaveBeenCalledTimes(1);
		expect(socket.handshakes).toEqual([{ token: 'refreshed-token' }]);
	});

	it('does not connect when the session refresh fails', async () => {
		const session = createSession({
			isExpired: (): boolean => true,
			refresh: async (): Promise<boolean> => false,
		});

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(false);

		expect(socket.connectCalls).toBe(0);
		expect(socket.auth).toEqual({});
	});

	it('reports failure when the session refresh throws', async () => {
		// The store awaits the refresh request inside a try/finally with no catch, so an
		// unreachable backend rejects instead of returning false.
		socket.connected = true;

		const session = createSession({
			isExpired: (): boolean => true,
			refresh: async (): Promise<boolean> => {
				throw new Error('backend unreachable');
			},
		});

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(false);

		expect(socket.connectCalls).toBe(0);
		expect(socket.disconnectCalls).toBe(1);
		expect(socket.auth).toEqual({});
	});

	it('drops an existing connection when there is no access token', async () => {
		socket.connected = true;

		const session = createSession({ accessToken: (): string | null => null });

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(false);

		expect(socket.disconnectCalls).toBe(1);
		expect(socket.connectCalls).toBe(0);
		expect(socket.auth).toEqual({});
	});

	it('reconnects when the socket is connected with another session', async () => {
		const session = createSession();

		await ensureSocketConnection(socket, session);

		await expect(
			ensureSocketConnection(socket, createSession({ sessionGeneration: 2, accessToken: (): string | null => 'other-token' }))
		).resolves.toBe(true);

		expect(socket.disconnectCalls).toBe(1);
		expect(socket.handshakes).toEqual([{ token: 'valid-token' }, { token: 'other-token' }]);
	});

	it('restarts a running handshake that presented the token of another session', async () => {
		socket.handshake = 'silent';

		const session = createSession({ accessToken: (): string | null => `token-${session.sessionGeneration}` });
		const previous = ensureSocketConnection(socket, session);

		session.sessionGeneration = 2;
		socket.handshake = 'connect';

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(true);
		await expect(previous).resolves.toBe(true);

		expect(socket.disconnectCalls).toBe(1);
		expect(socket.handshakes).toEqual([{ token: 'token-1' }, { token: 'token-2' }]);
	});

	it.each([
		{ label: 'stops a running handshake of another session', nextGeneration: 2, disconnects: 1 },
		{ label: 'keeps a running handshake of the same session', nextGeneration: 1, disconnects: 0 },
	])('$label when the refresh fails', async ({ nextGeneration, disconnects }) => {
		let expired = false;
		const session = createSession({
			isExpired: (): boolean => expired,
			refresh: async (): Promise<boolean> => {
				throw new Error('backend unreachable');
			},
		});

		socket.handshake = 'silent';
		void ensureSocketConnection(socket, session, { timeout: 20 });

		session.sessionGeneration = nextGeneration;
		expired = true;

		await expect(ensureSocketConnection(socket, session)).resolves.toBe(false);

		expect(socket.disconnectCalls).toBe(disconnects);
		expect(socket.active).toBe(disconnects === 0);
	});

	it('does not report the connection of a session that was replaced during its handshake', async () => {
		const session = createSession({ accessToken: (): string | null => `token-${session.sessionGeneration}` });
		const connecting = ensureSocketConnection(socket, session);

		session.sessionGeneration = 2;

		await expect(connecting).resolves.toBe(true);

		expect(socket.handshakes).toEqual([{ token: 'token-1' }, { token: 'token-2' }]);
	});

	it('drops the connection when the session ended during its handshake', async () => {
		const session = createSession({ accessToken: (): string | null => (session.sessionGeneration === 1 ? 'valid-token' : null) });
		const connecting = ensureSocketConnection(socket, session);

		session.sessionGeneration = 2;

		await expect(connecting).resolves.toBe(false);

		expect(socket.connected).toBe(false);
	});

	it('resolves false when the server rejects the token right after the handshake', async () => {
		// socket.io sends the namespace CONNECT packet before the gateway gets to authorise the
		// client, so an unauthorised token arrives as `connect` followed by `disconnect`.
		// Treating `connect` alone as success would skip the failure toast.
		socket.handshake = 'rejected_after_connect';

		await expect(ensureSocketConnection(socket, createSession(), { authGrace: 20 })).resolves.toBe(false);
	});

	it('resolves false when the connection attempt errors', async () => {
		socket.handshake = 'connect_error';

		await expect(ensureSocketConnection(socket, createSession())).resolves.toBe(false);
	});

	it('resolves false when the connection attempt times out', async () => {
		vi.useFakeTimers();

		socket.handshake = 'silent';

		const pending = ensureSocketConnection(socket, createSession(), { timeout: 5000 });

		await vi.advanceTimersByTimeAsync(5000);

		await expect(pending).resolves.toBe(false);
	});

	it('removes its listeners once the attempt settled', async () => {
		await ensureSocketConnection(socket, createSession());

		expect(socket.listenerCount('connect')).toBe(0);
		expect(socket.listenerCount('connect_error')).toBe(0);
	});
});
