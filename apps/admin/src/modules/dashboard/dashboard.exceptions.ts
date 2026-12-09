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

		this.retryAfterSeconds = code === 429 ? parseRetryAfter(retryAfter) : null;
	}
}

/*
 * A Retry-After value in seconds: delay-seconds (any non-negative integer, however long, so the caller can refuse a
 * wait longer than it allows) or an HTTP-date (the seconds until then, 0 once passed). Anything else is null.
 */
export const parseRetryAfter = (retryAfter: string | null, now: number = Date.now()): number | null => {
	const value = retryAfter?.trim() ?? '';

	if (value === '') {
		return null;
	}

	if (/^[0-9]+$/.test(value)) {
		return Number(value);
	}

	// An HTTP-date names its weekday and time zone (e.g. "Wed, 21 Oct 2026 07:28:00 GMT"); a bare number or a stray
	// string is not one
	if (!/^[A-Za-z]{3}, .+ GMT$/.test(value)) {
		return null;
	}

	const date = Date.parse(value);

	return Number.isFinite(date) ? Math.max(0, Math.ceil((date - now) / 1000)) : null;
};

export class DashboardValidationException extends DashboardException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'DashboardValidationException';
	}
}
