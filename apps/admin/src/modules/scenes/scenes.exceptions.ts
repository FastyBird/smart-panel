export class ScenesException extends Error {
	public exception: Error | null;

	constructor(message: string, exception: Error | null = null) {
		super(message);
		this.name = 'ScenesException';
		this.exception = exception;
	}
}

export class ScenesApiException extends ScenesException {
	public code: number | null;

	/** On a 429, the seconds its Retry-After asked to wait, when it said */
	public retryAfterSeconds: number | null;

	constructor(message: string, code: number | null = null, exception: Error | null = null, retryAfterSeconds: number | null = null) {
		super(message, exception);
		this.name = 'ScenesApiException';
		this.code = code;
		this.retryAfterSeconds = retryAfterSeconds;
	}
}

/** The scene was triggered, but its result did not arrive in time: it may still be running. */
export class ScenesUnconfirmedException extends ScenesException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'ScenesUnconfirmedException';
	}
}

export class ScenesValidationException extends ScenesException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'ScenesValidationException';
	}
}
