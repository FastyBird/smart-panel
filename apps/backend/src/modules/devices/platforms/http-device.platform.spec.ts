import { createServer } from 'http';
import { AddressInfo } from 'net';

import { Logger } from '@nestjs/common';

import { HTTP_COMMAND_TIMEOUT_MS, HttpDevicePlatform } from './http-device.platform';

const realFetch = global.fetch;
const mockedFetch = jest.spyOn(global, 'fetch').mockImplementation();

class TestHttpDevicePlatform extends HttpDevicePlatform {
	getType(): string {
		return 'test-platform';
	}

	process(): Promise<boolean> {
		return Promise.resolve(true);
	}

	processBatch(): Promise<boolean> {
		return Promise.resolve(true);
	}
}

class ShortTimeoutHttpDevicePlatform extends TestHttpDevicePlatform {
	protected readonly commandTimeoutMs = 100;
}

const connectionRefused = (): Error =>
	new TypeError('fetch failed', {
		cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED', syscall: 'connect' }),
	});

const createMockResponse = (body: any, status = 200) => {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: () => body as unknown,
		text: () => JSON.stringify(body),
	} as unknown as Response;
};

const redirect = (status: number, location: string): Response => new Response(null, { status, headers: { location } });

describe('HttpDevicePlatform', () => {
	let platform: TestHttpDevicePlatform;
	let loggerErrorSpy: jest.SpiedFunction<any>;
	let loggerWarnSpy: jest.SpiedFunction<any>;
	let loggerLogSpy: jest.SpiedFunction<any>;

	beforeEach(() => {
		platform = new TestHttpDevicePlatform();

		loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
		loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
		loggerLogSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
	});

	afterEach(() => {
		jest.clearAllMocks();
	});

	describe('sendCommand', () => {
		const endpoint = 'http://example.com/api';
		const payload = { key: 'value' };
		const mockResponse = createMockResponse({ success: true }, 200);

		it('should successfully send command on first attempt', async () => {
			mockedFetch.mockResolvedValueOnce(mockResponse);

			const result = await platform['sendCommand'](endpoint, payload);

			expect(result).toEqual(mockResponse);
			expect(mockedFetch).toHaveBeenCalledTimes(1);
			expect(loggerLogSpy).toHaveBeenCalledWith(
				`[HttpDevicePlatform] Sending command to ${endpoint}`,
				expect.objectContaining({ tag: 'devices-module' }),
			);
			expect(loggerLogSpy).toHaveBeenCalledWith(
				`[HttpDevicePlatform] Successfully processed command to ${endpoint}`,
				expect.objectContaining({ tag: 'devices-module' }),
			);
		});

		it('should not retry an error response, the device may have run the command already', async () => {
			mockedFetch.mockResolvedValueOnce(createMockResponse('Error', 500));

			const result = await platform['sendCommand'](endpoint, payload, 'PUT', 3);

			expect(result).toBe(false);
			expect(mockedFetch).toHaveBeenCalledTimes(1);
			expect(loggerWarnSpy).toHaveBeenCalledWith(
				`[HttpDevicePlatform] Failed request to ${endpoint} status=500 response="Error"`,
				expect.objectContaining({ tag: 'devices-module' }),
			);
		});

		it('should retry when the connection could not be opened', async () => {
			mockedFetch.mockRejectedValueOnce(connectionRefused()).mockResolvedValueOnce(mockResponse);

			await expect(platform['sendCommand'](endpoint, payload)).resolves.toBe(mockResponse);

			expect(mockedFetch).toHaveBeenCalledTimes(2);
		});

		it('should give up after the last connection attempt', async () => {
			mockedFetch
				.mockRejectedValueOnce(connectionRefused())
				.mockRejectedValueOnce(connectionRefused())
				.mockRejectedValueOnce(connectionRefused());

			await expect(platform['sendCommand'](endpoint, payload, 'PUT', 3)).resolves.toBe(false);

			expect(mockedFetch).toHaveBeenCalledTimes(3);
			expect(loggerErrorSpy).toHaveBeenCalledWith(
				`[HttpDevicePlatform] Sending command failed after 3 attempts`,
				undefined,
				expect.objectContaining({ tag: 'devices-module' }),
			);
		});

		it('should not send the command again after its own timeout', async () => {
			mockedFetch.mockImplementationOnce(
				(_url, init) =>
					new Promise((_resolve, reject) => {
						init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
					}),
			);

			await expect(new ShortTimeoutHttpDevicePlatform()['sendCommand'](endpoint, payload)).resolves.toBe(false);

			expect(mockedFetch).toHaveBeenCalledTimes(1);
			expect(loggerErrorSpy).toHaveBeenCalledWith(
				`[HttpDevicePlatform] Request to ${endpoint} timed out after 100ms`,
				undefined,
				expect.objectContaining({ tag: 'devices-module' }),
			);
		});

		it('should not wait for the next connection attempt beyond its own timeout', async () => {
			mockedFetch.mockRejectedValue(connectionRefused());
			const startedAt = performance.now();

			await expect(new ShortTimeoutHttpDevicePlatform()['sendCommand'](endpoint, payload)).resolves.toBe(false);

			// The wait between two attempts alone is 500 ms.
			expect(performance.now() - startedAt).toBeLessThan(400);
			expect(mockedFetch).toHaveBeenCalledTimes(1);
			mockedFetch.mockReset();
		});

		it('should also limit reading of the response body', async () => {
			const server = createServer((_request, response) => {
				response.writeHead(207);
				response.write('{');
			});

			await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

			mockedFetch.mockImplementationOnce(realFetch);

			try {
				const response = await new ShortTimeoutHttpDevicePlatform()['sendCommand'](
					`http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
					payload,
				);

				expect(response).not.toBe(false);
				await expect((response as Response).text()).rejects.toThrow();
			} finally {
				server.closeAllConnections();
				await new Promise((resolve) => server.close(resolve));
			}
		});

		it('should follow a redirect that repeats the command, without credentials for another server', async () => {
			mockedFetch
				.mockResolvedValueOnce(redirect(307, 'http://other.example.com/api'))
				.mockResolvedValueOnce(mockResponse);

			await expect(
				platform['sendCommand'](endpoint, payload, 'POST', 3, { headers: { Authorization: 'Bearer secret' } }),
			).resolves.toBe(mockResponse);

			expect(mockedFetch).toHaveBeenCalledTimes(2);
			const [target, init] = mockedFetch.mock.calls[1];
			expect(target).toEqual(new URL('http://other.example.com/api'));
			expect(init).toMatchObject({ method: 'POST', body: JSON.stringify(payload) });
			expect(new Headers(init?.headers).has('authorization')).toBe(false);
		});

		it('should keep the credentials for a redirect on the same server', async () => {
			mockedFetch.mockResolvedValueOnce(redirect(308, '/moved')).mockResolvedValueOnce(mockResponse);

			await platform['sendCommand'](endpoint, payload, 'POST', 3, { headers: { Authorization: 'Bearer secret' } });

			const [target, init] = mockedFetch.mock.calls[1];
			expect(target).toEqual(new URL('http://example.com/moved'));
			expect(new Headers(init?.headers).get('authorization')).toBe('Bearer secret');
		});

		it('should not send the command to the first server again when the redirect target is unreachable', async () => {
			mockedFetch
				.mockResolvedValueOnce(redirect(307, 'http://other.example.com/api'))
				.mockRejectedValueOnce(connectionRefused());

			await expect(platform['sendCommand'](endpoint, payload)).resolves.toBe(false);

			expect(mockedFetch).toHaveBeenCalledTimes(2);
		});

		it('should apply the same rules to every further redirect', async () => {
			mockedFetch
				.mockResolvedValueOnce(redirect(307, 'http://other.example.com/api'))
				.mockResolvedValueOnce(redirect(308, 'http://example.com/moved'))
				.mockResolvedValueOnce(redirect(303, '/done'));

			await expect(
				platform['sendCommand'](endpoint, payload, 'POST', 3, { headers: { Authorization: 'Bearer secret' } }),
			).resolves.toBe(false);

			expect(mockedFetch).toHaveBeenCalledTimes(3);
			for (const [, init] of mockedFetch.mock.calls) expect(init?.redirect).toBe('manual');
			// Not even for the first server: another one chose this address.
			expect(new Headers(mockedFetch.mock.calls[2][1]?.headers).has('authorization')).toBe(false);
		});

		it('should give up on endless redirects', async () => {
			mockedFetch.mockImplementation(() => Promise.resolve(redirect(307, '/loop')));

			await expect(platform['sendCommand'](endpoint, payload)).resolves.toBe(false);

			expect(mockedFetch).toHaveBeenCalledTimes(6);
			mockedFetch.mockReset();
		});

		it('should fail on a redirect that would drop the command', async () => {
			mockedFetch.mockResolvedValueOnce(redirect(302, '/elsewhere'));

			await expect(platform['sendCommand'](endpoint, payload)).resolves.toBe(false);

			expect(mockedFetch).toHaveBeenCalledTimes(1);
		});

		it('should not retry if request fails with a non-retriable error (4xx)', async () => {
			const mockFailureResponse = createMockResponse('Unauthorized', 401);

			mockedFetch.mockResolvedValueOnce(mockFailureResponse);
			const result = await platform['sendCommand'](endpoint, payload, 'PUT', 3);

			expect(result).toBe(false);
			expect(mockedFetch).toHaveBeenCalledTimes(1);
			expect(loggerWarnSpy).toHaveBeenCalledWith(
				`[HttpDevicePlatform] Failed request to ${endpoint} status=401 response="Unauthorized"`,
				expect.objectContaining({ tag: 'devices-module' }),
			);
		});

		it('should log and return false if fetch throws an error', async () => {
			mockedFetch.mockRejectedValueOnce(new Error('Network error'));

			const result = await platform['sendCommand'](endpoint, payload);

			expect(result).toBe(false);
			expect(mockedFetch).toHaveBeenCalledTimes(1);
			expect(loggerErrorSpy).toHaveBeenCalledWith(
				expect.stringContaining('[HttpDevicePlatform] Error processing command'),
				undefined,
				expect.objectContaining({ tag: 'devices-module' }),
			);
		});
	});

	it('should declare the time limit of one command', () => {
		expect(platform.getCommandTimeoutMs(1)).toBe(HTTP_COMMAND_TIMEOUT_MS);
		expect(platform.getCommandTimeoutMs(5)).toBe(HTTP_COMMAND_TIMEOUT_MS);
		expect(platform.getCommandTimeoutMs(0)).toBe(0);
	});
});
