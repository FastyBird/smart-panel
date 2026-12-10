import { describe, expect, it } from 'vitest';

import { getSendOutcome } from './send-outcome.utils';

const envelope = { status: 'error', error: { code: 'InternalServerError', message: 'An unexpected error occurred.' } };
const bare = (statusCode: number): unknown => ({ statusCode, message: 'Gateway Timeout', error: 'Gateway Timeout' });
const ended = (statusCode: number): unknown => ({ statusCode, code: 'message-request-failed', message: 'AI provider timeout.' });

describe('getSendOutcome', () => {
	it.each([200, 201])('reads %i as stored', (status) => {
		expect(getSendOutcome(status, undefined)).toBe('stored');
	});

	it.each([
		[409, envelope],
		[408, ''],
		[500, '<html>Internal Server Error</html>'],
		[502, '<html>Bad Gateway</html>'],
		[503, { message: 'no healthy upstream' }],
		[504, undefined],
		[502, bare(502)],
		[504, bare(504)],
		[524, 'error code: 524'],
	])('reads %i that does not come from a finished send as running', (status, body) => {
		expect(getSendOutcome(status, body)).toBe('running');
	});

	it.each([
		[500, envelope],
		[500, ended(500)],
		[503, ended(503)],
		[504, ended(504)],
		[400, envelope],
		[404, envelope],
		[422, envelope],
	])('reads the backend answer %i as failed', (status, body) => {
		expect(getSendOutcome(status, body)).toBe('failed');
	});

	// Answered before the backend looks at the key: says nothing about a send that may still run
	it.each([401, 403, 429])('reads %i as refused', (status) => {
		expect(getSendOutcome(status, envelope)).toBe('refused');
	});
});
