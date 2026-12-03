/**
 * The example's connection test: a GET of the endpoint, with the API token as a bearer token. It holds no Nest
 * decorators, so `node --test` runs it from source (see test/connection-test.test.ts).
 */

export const EXAMPLE_CONNECTION_TEST_TIMEOUT_MS = 5000;

export type ExampleConnectionTestFailure = 'no_endpoint' | 'token_required' | 'unreachable' | 'rejected';

export interface ExampleConnectionTestResult {
	ok: boolean;
	reason?: ExampleConnectionTestFailure;
	// The endpoint's HTTP status, when it answered
	status?: number;
}

// What the form shows: `apiToken` undefined means the token was not retyped, so the stored one applies
export interface ExampleConnectionCandidate {
	endpoint: string | null;
	apiToken?: string | null;
}

export interface ExampleStoredConnection {
	endpoint: string | null;
	apiToken: string | null;
}

type FetchFn = (input: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status'>>;

const sameEndpoint = (a: string, b: string | null): boolean => {
	if (b === null) {
		return false;
	}

	try {
		return new URL(a).href === new URL(b).href;
	} catch {
		return false;
	}
};

export const testExampleConnection = async (
	candidate: ExampleConnectionCandidate,
	stored: ExampleStoredConnection,
	fetchFn: FetchFn = fetch,
	timeoutMs: number = EXAMPLE_CONNECTION_TEST_TIMEOUT_MS,
): Promise<ExampleConnectionTestResult> => {
	const endpoint = candidate.endpoint?.trim() || null;

	if (endpoint === null) {
		return { ok: false, reason: 'no_endpoint' };
	}

	let token: string | null;

	if (candidate.apiToken !== undefined) {
		token = candidate.apiToken;
	} else if (stored.apiToken === null) {
		token = null;
	} else if (sameEndpoint(endpoint, stored.endpoint)) {
		token = stored.apiToken;
	} else {
		// The stored token is only ever sent to the stored endpoint: testing another address needs the token typed again
		return { ok: false, reason: 'token_required' };
	}

	let response: Pick<Response, 'ok' | 'status'>;

	try {
		response = await fetchFn(endpoint, {
			method: 'GET',
			headers: token !== null ? { Authorization: `Bearer ${token}` } : {},
			// A redirect is a failed test, not a hop that would take the token to another address
			redirect: 'manual',
			signal: AbortSignal.timeout(timeoutMs),
		});
	} catch {
		return { ok: false, reason: 'unreachable' };
	}

	if (response.ok) {
		return { ok: true, status: response.status };
	}

	return { ok: false, reason: 'rejected', status: response.status };
};
