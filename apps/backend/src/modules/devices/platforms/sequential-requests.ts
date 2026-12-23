import { performance } from 'node:perf_hooks';

/** Clients stop waiting for a command after 30 seconds, so its requests must have ended before that. */
export const MAX_SEQUENTIAL_COMMAND_MS = 20_000;

/** With less time than this left, a request would only risk being run by the device and reported as failed. */
const MIN_REQUEST_MS = 1_000;

/**
 * How much a request with a fixed time limit may exceed the time of the command. The time of a single request is all
 * the command has, so without this the work before it would already leave too little. The dispatcher waits longer.
 */
const FIXED_TIMEOUT_OVERRUN_MS = 1_000;

/** A timer can fire slightly before the clock shows its whole delay. */
const TIMER_TOLERANCE_MS = 20;

/**
 * Longest time of a command whose requests are sent one after another; at most one request per property.
 * `preparationMs` is what the platform may need before the first one.
 */
export const sequentialCommandTimeoutMs = (
	requestTimeoutMs: number,
	commandCount: number,
	preparationMs = 0,
): number =>
	commandCount > 0 ? Math.min(preparationMs + requestTimeoutMs * commandCount, MAX_SEQUENTIAL_COMMAND_MS) : 0;

/**
 * Time budget of the requests one command sends one after another. A device that answers slowly gets all of them.
 * After a request that ran into its own time limit the rest is skipped: they would only prolong the failure.
 */
export class SequentialRequests {
	// Not the time of day: that jumps when a device without a clock battery gets it from the network.
	private readonly startedAt = performance.now();
	private unanswered = false;

	/** `fixedTimeout`: the transport cannot shorten a request, so one is sent only when it fits as a whole. */
	constructor(
		private readonly requestTimeoutMs: number,
		private readonly totalMs: number,
		private readonly fixedTimeout = false,
	) {}

	/**
	 * Sends one request and passes it the longest time it may take. Resolves `false` without sending when no time is
	 * left. Wrap only the request itself: preparation around it says nothing about the device.
	 */
	async send<T>(request: (timeoutMs: number) => Promise<T>): Promise<T | false> {
		const timeoutMs = this.nextTimeoutMs();

		if (timeoutMs === null) return false;

		const sentAt = performance.now();
		let answered = false;

		try {
			const result = await request(timeoutMs);

			answered = result !== false;

			return result;
		} finally {
			if (!answered && performance.now() - sentAt >= timeoutMs - TIMER_TOLERANCE_MS) this.unanswered = true;
		}
	}

	private nextTimeoutMs(): number | null {
		if (this.unanswered) return null;

		const remainingMs = Math.floor(this.totalMs - (performance.now() - this.startedAt));

		if (this.fixedTimeout)
			return remainingMs + FIXED_TIMEOUT_OVERRUN_MS >= this.requestTimeoutMs ? this.requestTimeoutMs : null;

		return remainingMs >= Math.min(MIN_REQUEST_MS, this.requestTimeoutMs)
			? Math.min(this.requestTimeoutMs, remainingMs)
			: null;
	}
}
