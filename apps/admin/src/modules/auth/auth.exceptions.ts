export class AuthException extends Error {
	public exception: Error | null;

	constructor(message: string, exception: Error | null = null) {
		super(message);
		this.name = 'AuthException';
		this.exception = exception;
	}
}

export class AuthApiException extends AuthException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'AuthApiException';
	}
}

export class AuthValidationException extends AuthException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'AuthValidationException';
	}
}

/** Metadata from a rejected login only; profile and transport errors remain distinct. */
export class AuthLoginException extends AuthException {
	public readonly status: number | undefined;
	public readonly retryAfterSeconds: number | null;

	constructor(message: string, status?: number, retryAfter?: string | null) {
		super(message);
		this.name = 'AuthLoginException';
		this.status = status;
		const seconds = retryAfter && /^[0-9]{1,4}$/.test(retryAfter) ? Number(retryAfter) : 0;
		this.retryAfterSeconds = status === 429 && seconds > 0 && seconds <= 3600 ? seconds : null;
	}
}

/**
 * A sign-in held back because the sign-out of the earlier session is still unconfirmed: the new sign-in would replace the
 * refresh cookie, and the earlier session could not be revoked from here any more.
 */
export class AuthPendingLogoutException extends AuthException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'AuthPendingLogoutException';
	}
}

/**
 * The backend answered a refresh with a server error: it says nothing about the session, which is kept for a later
 * attempt, so nobody is sent to sign-in for it.
 */
export class AuthSessionUnavailableException extends AuthException {
	constructor(message: string, exception: Error | null = null) {
		super(message, exception);
		this.name = 'AuthSessionUnavailableException';
	}
}
