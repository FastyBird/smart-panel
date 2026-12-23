/** Clients stop waiting for a command after 30 seconds, so its requests must have ended before that. */
export const MAX_SEQUENTIAL_COMMAND_MS = 20_000;

/** With less time than this left, a request would only risk being run by the device and reported as failed. */
const MIN_REQUEST_MS = 1_000;

/** A timer can fire slightly before the clock shows its whole delay. */
const TIMER_TOLERANCE_MS = 20;

/** Longest time of a command whose requests are sent one after another; at most one request per property. */
export const sequentialCommandTimeoutMs = (requestTimeoutMs: number, commandCount: number): number =>
	commandCount > 0 ? Math.min(requestTimeoutMs * commandCount, MAX_SEQUENTIAL_COMMAND_MS) : 0;

/**
 * Time budget of the requests one command sends one after another. A device that answers slowly gets all of them.
 * After a request that ran into its own time limit the rest is skipped: they would only prolong the failure.
 */
export class SequentialRequests {
	private readonly startedAt = Date.now();
	private sent = false;
	private unanswered = false;

	/** `fixedTimeout`: the transport cannot shorten a request, so a later one is sent only when it fits as a whole. */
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

		const sentAt = Date.now();
		let answered = false;

		this.sent = true;

		try {
			const result = await request(timeoutMs);

			answered = result !== false;

			return result;
		} finally {
			if (!answered && Date.now() - sentAt >= timeoutMs - TIMER_TOLERANCE_MS) this.unanswered = true;
		}
	}

	private nextTimeoutMs(): number | null {
		if (this.unanswered) return null;

		const elapsedMs = Date.now() - this.startedAt;
		const remainingMs = this.totalMs - elapsedMs;

		if (this.fixedTimeout) {
			// Preparation may take some of the time of the first request, as long as the client still gets the answer.
			const fits = this.sent
				? remainingMs >= this.requestTimeoutMs
				: remainingMs > 0 && elapsedMs <= Math.max(MAX_SEQUENTIAL_COMMAND_MS - this.requestTimeoutMs, MIN_REQUEST_MS);

			return fits ? this.requestTimeoutMs : null;
		}

		return remainingMs >= Math.min(MIN_REQUEST_MS, this.requestTimeoutMs)
			? Math.min(this.requestTimeoutMs, remainingMs)
			: null;
	}
}
