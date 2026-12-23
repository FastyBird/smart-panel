import { DEFAULT_AUTH_GRACE, connectSocket } from './socket-connection';
import type { IConnectionRecovery, IConnectionRecoveryOptions, SocketConnectionResult } from './types';

/** The wait before the first retry; it doubles with every further one up to the maximum. */
export const RECONNECT_DELAY_MIN = 1_000;
export const RECONNECT_DELAY_MAX = 30_000;

/** What the gateway answers to a token it does not accept; a check that failed for another reason says something else. */
const TOKEN_REFUSED_MESSAGE = 'Unauthorized';

/**
 * Keeps the websocket alive across browser suspensions, network failures and backend restarts.
 *
 * The access token expires while the socket is up, or unnoticed while the machine sleeps. Once the
 * transport dies the client reconnects with the stale token, the backend refuses the handshake, and
 * `socket.io-client` stops reconnecting for good. Until this service existed the only thing that
 * brought the socket back was a route change, because the router guard is what refreshes the session
 * and calls `connect()`.
 *
 * As long as the socket is `active`, socket.io reconnects it and this service stays out of the way.
 * Three things are watched:
 *
 *  - a socket the server refused or ended is reconnected with a growing delay, until it is up again
 *    or the session has ended
 *  - wake signals (`visibilitychange`, `focus`, `online`) reconnect a socket that is down at once
 *  - every reconnect triggers `onReconnected`, so the stores can re-fetch what they missed. It
 *    hangs off the socket's own `connect` event, which also covers reconnects socket.io managed
 *    on its own without any wake signal.
 */
export const createConnectionRecovery = (options: IConnectionRecoveryOptions): IConnectionRecovery => {
	const { socket, session, onReconnected, onFailure, onSessionEnded, timeout, authGrace } = options;

	const connectionOptions = {
		...(timeout !== undefined ? { timeout } : {}),
		...(authGrace !== undefined ? { authGrace } : {}),
	};

	let listening = false;
	let recovering = false;
	// The first connect is the app start-up one - views fetch their own data on mount, so there is
	// nothing to reconcile yet. Only later connects mean we missed events.
	let hasConnected = false;

	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	let retries = 0;
	let connectedAt = 0;
	// The user is told once per outage, not on every retry
	let failureReported = false;
	// The token the server refused; it is worth a refresh even when this browser's clock calls it valid
	let refusedToken: string | null = null;

	const reportFailure = (): void => {
		failureReported = true;

		onFailure?.();
	};

	const cancelRetry = (): void => {
		clearTimeout(retryTimer);
		retryTimer = undefined;
	};

	const scheduleRetry = (): void => {
		// Signed out means the socket is down on purpose; an active one is reconnected by socket.io
		if (!listening || retryTimer !== undefined || socket.connected || socket.active || session.accessToken() === null) {
			return;
		}

		retryTimer = setTimeout(
			() => {
				retryTimer = undefined;

				void recover();
			},
			Math.min(RECONNECT_DELAY_MIN * 2 ** retries, RECONNECT_DELAY_MAX)
		);

		retries += 1;
	};

	const recover = async (woken = false): Promise<void> => {
		// A wake fires focus, online and visibilitychange in quick succession. One attempt is enough.
		if (recovering || socket.connected) {
			return;
		}

		// Signed out, so the socket is down on purpose and there is nothing to recover. Without
		// this, every focus on the login page would raise a "could not be restored" toast.
		//
		// A session that slept past its refresh token still has its stale access token here, so
		// that case is not caught by this and ends the session below.
		if (session.accessToken() === null) {
			return;
		}

		cancelRetry();

		recovering = true;

		let result: SocketConnectionResult = 'failed';

		try {
			result = await connectSocket(socket, session, {
				...connectionOptions,
				refresh: refusedToken !== null && refusedToken === session.accessToken(),
			});
		} catch {
			// Nothing awaits this, so anything escaping here would become an unhandled rejection
			// and the user would be left with a silent, permanently disconnected panel.
		} finally {
			recovering = false;
		}

		// Signed out while the attempt was running: not a failure
		if (result === 'connected' || !listening || session.accessToken() === null) {
			return;
		}

		if (result === 'session_ended') {
			onSessionEnded?.();

			return;
		}

		if (woken || !failureReported) {
			reportFailure();
		}

		scheduleRetry();
	};

	const onWake = (): void => {
		void recover(true);
	};

	const onVisibilityChange = (): void => {
		if (document.visibilityState === 'visible') {
			onWake();
		}
	};

	/**
	 * The server refused the handshake, or the transport failed. After a refusal socket.io gives up, so
	 * the socket is no longer active and the retry is ours.
	 */
	const onConnectError = (error?: Error): void => {
		if (error?.message === TOKEN_REFUSED_MESSAGE) {
			refusedToken = session.accessToken();
		}

		if (!recovering) {
			scheduleRetry();
		}
	};

	/**
	 * The gateway ends a client by calling `disconnect()` on it, which is the only reason this server
	 * sends `io server disconnect`. That can come at any time - this reports it whenever it arrives.
	 *
	 * While an attempt is in flight it reports its own verdict, so this stays quiet to avoid
	 * raising the same failure twice. A sign-out ends the connection too, and is no failure.
	 */
	const onDisconnect = (reason: string): void => {
		// Not on `connect`: a server that ends every connection right away must not be retried in a tight loop
		if (Date.now() - connectedAt >= RECONNECT_DELAY_MAX) {
			retries = 0;
			failureReported = false;
		}

		// Ended right after it was accepted: the server may have refused the token only then
		if (reason === 'io server disconnect' && Date.now() - connectedAt < (authGrace ?? DEFAULT_AUTH_GRACE)) {
			refusedToken = session.accessToken();
		}

		if (reason !== 'io server disconnect' || recovering || session.accessToken() === null) {
			return;
		}

		if (!failureReported) {
			reportFailure();
		}

		scheduleRetry();
	};

	const onConnect = (): void => {
		cancelRetry();

		connectedAt = Date.now();
		refusedToken = null;

		if (!hasConnected) {
			hasConnected = true;

			return;
		}

		// The gateway can still end a client right after accepting it. Confirm we are still up before
		// re-fetching everything over a socket that is already on its way out.
		setTimeout(() => {
			if (socket.connected) {
				void onReconnected?.();
			}
		}, authGrace ?? DEFAULT_AUTH_GRACE);
	};

	return {
		start: (): void => {
			if (listening) {
				return;
			}

			listening = true;

			document.addEventListener('visibilitychange', onVisibilityChange);
			window.addEventListener('focus', onWake);
			window.addEventListener('online', onWake);

			socket.on('connect', onConnect);
			socket.on('connect_error', onConnectError);
			socket.on('disconnect', onDisconnect);
		},

		stop: (): void => {
			if (!listening) {
				return;
			}

			listening = false;

			cancelRetry();

			document.removeEventListener('visibilitychange', onVisibilityChange);
			window.removeEventListener('focus', onWake);
			window.removeEventListener('online', onWake);

			socket.off('connect', onConnect);
			socket.off('connect_error', onConnectError);
			socket.off('disconnect', onDisconnect);
		},
	};
};
