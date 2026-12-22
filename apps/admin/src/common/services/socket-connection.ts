import type { IAuthenticatedSocket, ISocketConnectionOptions, ISocketSession, SocketConnectionResult } from './types';

/**
 * How long to wait for the handshake before treating the attempt as failed.
 */
const DEFAULT_CONNECTION_TIMEOUT = 10000;

/**
 * How long to wait after `connect` for a server side rejection to arrive before calling the
 * connection good. Covers one round trip plus the gateway's token verification.
 */
export const DEFAULT_AUTH_GRACE = 500;

/**
 * The session each socket last presented a token of. The backend ties a connection to the login
 * session, not to one access token, so a refreshed token is no reason to reconnect.
 */
const presentedSessions = new WeakMap<IAuthenticatedSocket, number>();

const isConnectedAs = (socket: IAuthenticatedSocket, session: ISocketSession): boolean =>
	socket.connected && session.accessToken() !== null && presentedSessions.get(socket) === session.sessionGeneration;

/** A running handshake that has presented the token of another session would connect as its user. */
const isConnectingAsAnother = (socket: IAuthenticatedSocket, session: ISocketSession): boolean => {
	const presented = presentedSessions.get(socket);

	return !socket.connected && socket.active && presented !== undefined && presented !== session.sessionGeneration;
};

const dropConnection = (socket: IAuthenticatedSocket): void => {
	// Also a socket that is only trying to connect: socket.io would go on without a token
	if (socket.connected || socket.active) {
		socket.disconnect();
	}

	socket.auth = {};
};

const waitForConnection = (socket: IAuthenticatedSocket, timeout: number, authGrace: number): Promise<boolean> =>
	new Promise<boolean>((resolve) => {
		let graceTimer: ReturnType<typeof setTimeout> | undefined;

		const settle = (result: boolean): void => {
			clearTimeout(timer);
			clearTimeout(graceTimer);

			socket.off('connect', onConnect);
			socket.off('connect_error', onError);
			socket.off('disconnect', onDisconnect);

			resolve(result);
		};

		// The gateway refuses a token during the handshake, but it can still end a client right after
		// admitting it, which reaches us as `connect` immediately followed by `disconnect` - hold the
		// verdict briefly to catch that.
		const onConnect = (): void => {
			graceTimer = setTimeout(() => settle(true), authGrace);
		};

		const onDisconnect = (): void => settle(false);
		const onError = (): void => settle(false);

		// Declared last so it can be a const - `settle` only ever runs after this line.
		const timer = setTimeout(() => settle(false), timeout);

		socket.on('connect', onConnect);
		socket.on('connect_error', onError);
		socket.on('disconnect', onDisconnect);
	});

/**
 * Brings the websocket up with a valid access token, refreshing the session first when needed.
 *
 * The backend validates the token during the handshake and answers a stale one with a CONNECT_ERROR
 * packet. `socket.io-client` treats that as a permanent stop - it tears down its manager subscriptions
 * so nothing reconnects afterwards. The token is therefore read at every handshake, also the ones
 * socket.io starts on its own.
 *
 * It never rejects - its callers fire it without awaiting, so a rejection would surface as an
 * unhandled one rather than as a failed recovery.
 */
export const connectSocket = async (
	socket: IAuthenticatedSocket,
	session: ISocketSession,
	options?: ISocketConnectionOptions
): Promise<SocketConnectionResult> => {
	if (isConnectedAs(socket, session)) {
		return 'connected';
	}

	if (options?.refresh || session.isExpired()) {
		const generation = session.sessionGeneration;

		let refreshed: boolean;

		try {
			refreshed = await session.refresh();
		} catch {
			// The backend could not be reached, which says nothing about the session. A socket that is still trying
			// to connect goes on; only one of another session has to go.
			if ((socket.connected && !isConnectedAs(socket, session)) || isConnectingAsAnother(socket, session)) {
				dropConnection(socket);
			}

			return 'failed';
		}

		// Of a session that ended meanwhile the answer says nothing about the one that followed it
		if (!refreshed && generation === session.sessionGeneration) {
			dropConnection(socket);

			return 'session_ended';
		}

		if (isConnectedAs(socket, session)) {
			return 'connected';
		}
	}

	if (session.accessToken() === null) {
		dropConnection(socket);

		return 'session_ended';
	}

	if (socket.connected || isConnectingAsAnother(socket, session)) {
		socket.disconnect();
	}

	const generation = session.sessionGeneration;

	socket.auth = (present: (data: object) => void): void => {
		const token = session.accessToken();

		presentedSessions.set(socket, session.sessionGeneration);

		present(token === null ? {} : { token });
	};

	const connected = waitForConnection(socket, options?.timeout ?? DEFAULT_CONNECTION_TIMEOUT, options?.authGrace ?? DEFAULT_AUTH_GRACE);

	// An active socket is already connecting; another connect() could send a second CONNECT packet
	if (!socket.active) {
		socket.connect();
	}

	const result = await connected;

	// The session was replaced or ended during the handshake, so its answer is about the previous one
	if (generation !== session.sessionGeneration && !isConnectedAs(socket, session)) {
		return connectSocket(socket, session, { ...options, refresh: false });
	}

	return result ? 'connected' : 'failed';
};

/** `connectSocket` for callers that only need to know whether the socket is up. */
export const ensureSocketConnection = async (
	socket: IAuthenticatedSocket,
	session: ISocketSession,
	options?: ISocketConnectionOptions
): Promise<boolean> => (await connectSocket(socket, session, options)) === 'connected';
