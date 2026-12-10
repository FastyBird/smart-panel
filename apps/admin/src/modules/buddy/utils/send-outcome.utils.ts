/**
 * What the answer to a posted message says about its send:
 * - `stored`: the message and its reply are stored
 * - `failed`: the backend ended the send with an error
 * - `refused`: answered before the backend looked at the key; an earlier post of it may still run
 * - `running`: the send runs, or a gateway gave up waiting for it
 */
export type SendOutcome = 'stored' | 'failed' | 'refused' | 'running';

// The backend answers an error as JSON: its envelope, or the bare exception. A gateway answers with a page or its own body
const isBackendError = (body: unknown): boolean => {
	if (typeof body !== 'object' || body === null) {
		return false;
	}

	const { status, error, statusCode } = body as { status?: unknown; error?: unknown; statusCode?: unknown };

	return typeof statusCode === 'number' || (status === 'error' && typeof error === 'object' && error !== null);
};

export const getSendOutcome = (status: number, error: unknown): SendOutcome => {
	if (status < 400) {
		return 'stored';
	}

	if (status === 409 || status === 408 || (status >= 500 && !isBackendError(error))) {
		return 'running';
	}

	return status === 401 || status === 403 || status === 429 ? 'refused' : 'failed';
};
