export class WeatherException extends Error {
	public exception: Error | null;

	constructor(message: string, exception: Error | null = null) {
		super(message);
		this.name = 'WeatherException';
		this.exception = exception;
	}
}

export class WeatherApiException extends WeatherException {
	public code: number | null;

	/** On a 429, the seconds its Retry-After asked to wait, when it said */
	public retryAfterSeconds: number | null;

	constructor(message: string, code: number | null = null, exception: Error | null = null, retryAfterSeconds: number | null = null) {
		super(message, exception);
		this.name = 'WeatherApiException';
		this.code = code;
		this.retryAfterSeconds = retryAfterSeconds;
	}
}

export class WeatherValidationException extends WeatherException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'WeatherValidationException';
	}
}
