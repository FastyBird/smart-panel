import { BUDDY_MESSAGE_REQUEST_FAILED_CODE } from '../buddy.constants';

/**
 * What the answer to a posted message says about its send:
 * - `stored`: the message and its reply are stored
 * - `failed`: the backend ended the send with an error
 * - `refused`: the backend did not get to the send; an earlier post of it may still run
 * - `running`: the send runs, or a gateway gave up waiting for it
 */
export type SendOutcome = 'stored' | 'failed' | 'refused' | 'running';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

// The backend's own answer that the send has ended
const isEndedSend = (body: unknown): boolean => isObject(body) && body.code === BUDDY_MESSAGE_REQUEST_FAILED_CODE;

/** The send failed after it started an action, so sending the text again may repeat it */
export const mayHaveRunActions = (body: unknown): boolean => isEndedSend(body) && isObject(body) && body.actions_may_have_run === true;

// The error envelope of the backend. A gateway answers with a page or JSON of its own
const isBackendError = (body: unknown): boolean => isObject(body) && body.status === 'error' && isObject(body.error);

export const getSendOutcome = (status: number, error: unknown): SendOutcome => {
	if (status < 400) {
		return 'stored';
	}

	if (isEndedSend(error)) {
		return 'failed';
	}

	if (status >= 500) {
		// A send that ended says so above. This one failed before it, as when the key could not be looked up
		return isBackendError(error) ? 'refused' : 'running';
	}

	if (status === 409 || status === 408) {
		return 'running';
	}

	return status === 401 || status === 403 || status === 429 ? 'refused' : 'failed';
};
