import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { DEVICES_MODULE_NAME } from '../devices.constants';

import { IDevicePlatform, IDevicePropertyData } from './device.platform';

/** Longest time one HTTP command may take, including connection retries and reading the response body. */
export const HTTP_COMMAND_TIMEOUT_MS = 10_000;

const RETRY_DELAY_MS = 500;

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
	): Promise<Response | false> {
		this.innerLogger.log(`Sending command to ${endpoint}`);

		const controller = new AbortController();

		// Left running on purpose, it also limits reading of the body; aborting a finished request does nothing.
		setTimeout(() => controller.abort(), this.commandTimeoutMs).unref();

		for (let attempt = 1; attempt <= attempts; attempt++) {
			try {
				const response = await fetch(endpoint, {
					method,
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(payload),
					...options,
					signal: controller.signal,
				});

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

				if (!isNotConnectedError(error)) {
					const err = error as Error;

					this.innerLogger.error('Error processing command', { message: err.message, stack: err.stack });

					return false;
				}

				this.innerLogger.warn(`Connection attempt ${attempt} to ${endpoint} failed`);

				if (attempt < attempts) {
					await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
				}

				if (controller.signal.aborted) {
					break;
				}
			}
		}

		this.innerLogger.error(
			controller.signal.aborted
				? `Request to ${endpoint} timed out after ${this.commandTimeoutMs}ms`
				: `Sending command failed after ${attempts} attempts`,
		);

		return false;
	}
}
