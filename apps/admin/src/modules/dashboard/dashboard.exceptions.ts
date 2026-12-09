export class DashboardException extends Error {
	public exception: Error | null;

	constructor(message: string, exception: Error | null = null) {
		super(message);
		this.name = 'DashboardException';
		this.exception = exception;
	}
}

export class DashboardApiException extends DashboardException {
	public code: number | null;

	// Seconds the backend asks to wait before trying again, read from a throttled (429) answer's Retry-After header
	public readonly retryAfterSeconds: number | null;

	constructor(message: string, code: number | null = null, exception: Error | null = null, retryAfter: string | null = null) {
		super(message, exception);
		this.name = 'DashboardApiException';
		this.code = code;

		const seconds = retryAfter && /^[0-9]{1,4}$/.test(retryAfter) ? Number(retryAfter) : 0;

		this.retryAfterSeconds = code === 429 && seconds > 0 && seconds <= 3600 ? seconds : null;
	}
}

export class DashboardValidationException extends DashboardException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'DashboardValidationException';
	}
}
