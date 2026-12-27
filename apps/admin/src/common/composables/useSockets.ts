import { getCurrentScope, ref } from 'vue';

import { v4 as uuid } from 'uuid';

import { tryOnMounted, tryOnScopeDispose } from '@vueuse/core';

import { injectSockets } from '../services/sockets';

import type { IUseSockets } from './types';

/** The command was not sent, because the websocket is down. */
export class SocketDisconnectedError extends Error {
	constructor() {
		super('The command was not sent: there is no connection to the server.');

		this.name = 'SocketDisconnectedError';
	}
}

/** The server took the command, but does not say what became of it: it may have been carried out. */
export class CommandUnconfirmedError extends Error {
	constructor() {
		super('The server did not say whether the command was carried out.');

		this.name = 'CommandUnconfirmedError';
	}
}

interface ICommandHandlerResult {
	handler: string;
	success: boolean;
	reason?: string;
	/** What the handler reports: a scene has its own `error`, a property command a result per device. */
	data?: { error?: string; results?: { reason?: string }[] };
}

interface ICommandResponse {
	status: 'ok' | 'error';
	message: string;
	/** Left out when the command did not reach any handler. */
	results?: ICommandHandlerResult[];
}

const failureReason = ({ reason, data }: ICommandHandlerResult): string =>
	reason ?? data?.results?.find((result) => result.reason)?.reason ?? data?.error ?? 'err';

export const useSockets = (): IUseSockets => {
	const sockets = injectSockets();

	const connected = ref<boolean>(sockets.connected);
	const active = ref<boolean>(sockets.active);

	const onConnect = (): void => {
		connected.value = true;
		active.value = true;
	};

	const onDisconnect = (): void => {
		connected.value = false;
		active.value = false;
	};

	// Captured at call time — the same condition `tryOnScopeDispose` keys off. Without a
	// scope the dispose hook is a silent no-op, so attaching listeners here would leak them
	// on the app-lifetime socket.
	const canDispose = getCurrentScope() !== undefined;

	// `tryOnMounted`, not `onMounted`: this composable is also called from a Pinia store setup
	// (`scenes_module-scenes`) and from composables that stores reach through, none of which run
	// with an active component instance. Plain `onMounted` only warns and declines to register
	// there, so the listeners were never attached and `connected` / `active` stayed frozen at
	// their initial values. `tryOnMounted` runs the callback immediately when there is no
	// instance to defer to.
	tryOnMounted(() => {
		// Sync initial state (may have changed since ref was created)
		connected.value = sockets.connected;
		active.value = sockets.active;

		if (canDispose) {
			sockets.on('connect', onConnect);
			sockets.on('disconnect', onDisconnect);
		}
	});

	// Scope-based rather than `onBeforeUnmount` for the same reason, and because it is the
	// correct counterpart: a store's effect scope outlives every component, so its listeners are
	// released when the scope is disposed instead of when some unrelated component unmounts.
	tryOnScopeDispose(() => {
		sockets.off('connect', onConnect);
		sockets.off('disconnect', onDisconnect);
	});

	const sendCommand = async <Payload extends object>(
		event: string,
		payload: Payload | null,
		handler: string,
		timeout = 1000,
		onData?: (data: unknown) => void
	): Promise<true | string> => {
		// socket.io would keep the command and send it whenever the connection is back, long after the user gave up on it
		if (!sockets.connected) {
			throw new SocketDisconnectedError();
		}

		// Generate a unique request ID for tracking this command through the intent system
		const requestId = uuid();

		const response: ICommandResponse | undefined = await sockets.timeout(timeout).emitWithAck('command', {
			event,
			payload: payload !== null ? { ...payload, request_id: requestId } : { request_id: requestId },
		});

		if (!response || response.status !== 'ok') {
			return response?.message ?? 'err';
		}

		const result = response.results?.find((result) => result.handler === handler);

		// The gateway leaves out a handler that ran and returned nothing, so this is no proof that nothing was done
		if (!result) {
			throw new CommandUnconfirmedError();
		}

		if (!result.success) {
			return failureReason(result);
		}

		onData?.(result.data);

		return true;
	};

	return {
		sockets,
		connected,
		active,
		sendCommand,
	};
};
