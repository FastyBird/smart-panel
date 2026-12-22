/** Clients stop waiting for a command after 30 seconds, so its requests must have ended before that. */
export const MAX_SEQUENTIAL_COMMAND_MS = 20_000;

/** Longest time of a command whose requests are sent one after another; at most one request per property. */
export const sequentialCommandTimeoutMs = (requestTimeoutMs: number, commandCount: number): number =>
	commandCount > 0 ? Math.min(requestTimeoutMs * commandCount, MAX_SEQUENTIAL_COMMAND_MS) : 0;

/**
 * Decides whether the next request of one command is still worth sending. A device that answers slowly gets all of
 * them. After a request that ran into its own time limit the rest is skipped: they would only prolong the failure.
 */
export class SequentialRequests {
	private readonly startedAt = Date.now();
	private unanswered = false;

	constructor(
		private readonly requestTimeoutMs: number,
		private readonly totalMs: number,
	) {}

	canSend(): boolean {
		return !this.unanswered && Date.now() - this.startedAt < this.totalMs;
	}

	async send<T>(request: () => Promise<T>): Promise<T> {
		const sentAt = Date.now();

		try {
			return await request();
		} finally {
			if (Date.now() - sentAt >= this.requestTimeoutMs) this.unanswered = true;
		}
	}
}
