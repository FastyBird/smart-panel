import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { DEVICES_MODULE_NAME } from '../devices.constants';

import { IDevicePlatform, IDevicePropertyData } from './device.platform';

/** Longest time one HTTP command may take, including connection retries and reading the response body. */
export const HTTP_COMMAND_TIMEOUT_MS = 10_000;

const RETRY_DELAY_MS = 500;

const MAX_REDIRECTS = 5;

const NOT_CONNECTED_CODES = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT'];

type NetworkError = { code?: unknown; syscall?: unknown; cause?: unknown; errors?: unknown };

/** Whether the connection was never opened, so the device cannot have processed the request. */
const isNotConnectedError = (error: unknown): boolean => {
	if (typeof error !== 'object' || error === null) return false;

	const { code, syscall, cause, errors } = error as NetworkError;

	// Node reports one error per address when a host name resolves to more of them.
	if (Array.isArray(errors) && errors.length > 0) return errors.every(isNotConnectedError);

	return (
		syscall === 'connect' ||
		(typeof code === 'string' && NOT_CONNECTED_CODES.includes(code)) ||
		(cause !== undefined && isNotConnectedError(cause))
	);
};

/** Resolves after the time, or as soon as the signal aborts. */
const waitUnlessAborted = (ms: number, signal: AbortSignal): Promise<void> =>
	new Promise((resolve) => {
		const finish = (): void => {
			clearTimeout(timer);
			signal.removeEventListener('abort', finish);
			resolve();
		};
		const timer = setTimeout(finish, ms);

		signal.addEventListener('abort', finish);
		if (signal.aborted) finish();
	});

/** `fetch` that follows redirects itself, because the first server has received the command by then. */
const sendFollowingRedirects = async (
	endpoint: string,
	init: RequestInit,
	onReceived: () => void,
): Promise<Response> => {
	const headers = new Headers(init.headers);
	let target = new URL(endpoint);

	for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
		const response = await fetch(target, { ...init, headers, redirect: 'manual' });
		// Only these two repeat the method and the body; after the others the command would never be run.
		const location = [307, 308].includes(response.status) ? response.headers.get('location') : null;

		if (location === null) return response;

		onReceived();
		await response.body?.cancel();

		const next = new URL(location, target);

		// Credentials belong to the configured server only.
		if (next.origin !== target.origin) headers.delete('authorization');

		target = next;
	}

	throw new Error(`More than ${MAX_REDIRECTS} redirects`);
};

export abstract class HttpDevicePlatform implements IDevicePlatform {
	private readonly innerLogger = createExtensionLogger(DEVICES_MODULE_NAME, 'HttpDevicePlatform');

	protected readonly commandTimeoutMs: number = HTTP_COMMAND_TIMEOUT_MS;

	abstract getType(): string;

	abstract process({ device, channel, property, value }: IDevicePropertyData): Promise<boolean>;

	abstract processBatch(updates: Array<IDevicePropertyData>): Promise<boolean>;

	/** The properties of a batch normally share one request, so the time does not grow with their number. */
	getCommandTimeoutMs(commandCount: number): number {
		return commandCount > 0 ? this.commandTimeoutMs : 0;
	}

	/**
	 * Sends one command. It is sent again only when the connection could not be opened: after a timeout, a lost
	 * connection or an error response the device may have run it already. The time limit covers all attempts and
	 * stays active for the caller reading the body of the returned response.
	 */
	protected async sendCommand(
		endpoint: string,
		payload: Record<string, any>,
		method: 'POST' | 'PUT' | 'PATCH' = 'PUT',
		attempts = 3,
		options: RequestInit = {},
		timeoutMs = this.commandTimeoutMs,
	): Promise<Response | false> {
		this.innerLogger.log(`Sending command to ${endpoint}`);

		const controller = new AbortController();

		// Left running on purpose, it also limits reading of the body; aborting a finished request does nothing.
		setTimeout(() => controller.abort(), timeoutMs).unref();

		let received = false;

		for (let attempt = 1; attempt <= attempts; attempt++) {
			try {
				const response = await sendFollowingRedirects(
					endpoint,
					{
						method,
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(payload),
						...options,
						signal: controller.signal,
					},
					() => (received = true),
				);

				if (!response.ok) {
					const responseBody = await response.text();

					this.innerLogger.warn(`Failed request to ${endpoint} status=${response.status} response=${responseBody}`);

					return false;
				}

				this.innerLogger.log(`Successfully processed command to ${endpoint}`);

				return response;
			} catch (error) {
				if (controller.signal.aborted) {
					break;
				}

				if (received || !isNotConnectedError(error)) {
					const err = error as Error;

					this.innerLogger.error('Error processing command', { message: err.message, stack: err.stack });

					return false;
				}

				this.innerLogger.warn(`Connection attempt ${attempt} to ${endpoint} failed`);

				if (attempt < attempts) {
					await waitUnlessAborted(RETRY_DELAY_MS, controller.signal);
				}

				if (controller.signal.aborted) {
					break;
				}
			}
		}

		this.innerLogger.error(
			controller.signal.aborted
				? `Request to ${endpoint} timed out after ${timeoutMs}ms`
				: `Sending command failed after ${attempts} attempts`,
		);

		return false;
	}
}
