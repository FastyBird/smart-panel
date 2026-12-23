import type { IAuthenticatedSocket } from '../types';

type Listener = (...args: unknown[]) => void;

/**
 * Stands in for the socket.io client in tests. `connect()` settles the handshake asynchronously,
 * the way the real client does, so tests never depend on listeners being attached synchronously.
 */
export class FakeSocket implements IAuthenticatedSocket {
	public connected = false;

	/** `true` from `connect()` until the server refuses or ends the connection, or `disconnect()`. */
	public active = false;

	public auth: IAuthenticatedSocket['auth'] = {};

	/** What each handshake authenticated with, in order. */
	public handshakes: object[] = [];

	public connectCalls = 0;

	public disconnectCalls = 0;

	/**
	 * What the next handshake should do.
	 *
	 * `silent` never settles, for the timeout case. `rejected_after_connect` reproduces the real
	 * server behaviour for an unauthorised token: the namespace sends CONNECT before the gateway
	 * authorises the client, so the client sees `connect` and only then `disconnect`. `refused` is a
	 * CONNECT_ERROR packet, after which socket.io gives up; on `connect_error` it goes on by itself.
	 */
	public handshake: 'connect' | 'connect_error' | 'refused' | 'rejected_after_connect' | 'silent' = 'connect';

	private listeners: Map<string, Set<Listener>> = new Map();

	public connect(): void {
		this.connectCalls += 1;
		this.active = true;

		if (typeof this.auth === 'function') {
			this.auth((data) => this.handshakes.push(data));
		} else {
			this.handshakes.push(this.auth);
		}

		if (this.handshake === 'silent') {
			return;
		}

		queueMicrotask(() => {
			if (this.handshake === 'refused') {
				this.refuse();

				return;
			}

			if (this.handshake === 'connect_error') {
				this.emit('connect_error', new Error('backend unreachable'));

				return;
			}

			this.connected = true;

			this.emit('connect');

			if (this.handshake === 'rejected_after_connect') {
				queueMicrotask(() => {
					this.end();
				});
			}
		});
	}

	/** The server answers a handshake with a CONNECT_ERROR packet. */
	public refuse(message = 'Unauthorized'): void {
		this.active = false;

		this.emit('connect_error', new Error(message));
	}

	/** The server ends the connection. */
	public end(): void {
		this.connected = false;
		this.active = false;

		this.emit('disconnect', 'io server disconnect');
	}

	public disconnect(): void {
		this.disconnectCalls += 1;
		this.connected = false;
		this.active = false;
	}

	public on(event: string, listener: Listener): void {
		if (!this.listeners.has(event)) {
			this.listeners.set(event, new Set());
		}

		this.listeners.get(event)!.add(listener);
	}

	public off(event: string, listener: Listener): void {
		this.listeners.get(event)?.delete(listener);
	}

	public emit(event: string, ...args: unknown[]): void {
		[...(this.listeners.get(event) ?? [])].forEach((listener) => listener(...args));
	}

	public listenerCount(event: string): number {
		return this.listeners.get(event)?.size ?? 0;
	}
}
