/*
eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access
*/
import { useContainer } from 'class-validator';
import request from 'supertest';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import {
	ChannelCategory,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../src/modules/devices/devices.constants';
import { StorageService } from '../src/modules/storage/services/storage.service';
import {
	DEVICES_THIRD_PARTY_PLUGIN_PREFIX,
	DEVICES_THIRD_PARTY_TYPE,
} from '../src/plugins/devices-third-party/devices-third-party.constants';
import { DevicesThirdPartyPlugin } from '../src/plugins/devices-third-party/devices-third-party.plugin';

describe('Property Timeseries (e2e)', () => {
	let app: INestApplication;
	let accessToken: string;
	let channelId: string;
	let propertyId: string;
	let storageMock: Record<string, jest.Mock>;

	const observeDownsamplingFailure = (response: { status: number; body: unknown }): void => {
		try {
			if (response.status === 200) return;
			const body = response.body as { error?: unknown } | null;
			const source = body?.error && typeof body.error === 'object' ? body.error : body;
			const errors: Record<string, string | string[]> = {};
			const safe = (s: string) => (/bearer|eyJ|password|authorization|token/i.test(s) ? '[redacted]' : s.slice(0, 200));
			const isString = (value: unknown): value is string => typeof value === 'string';
			if (source && typeof source === 'object') {
				for (const field of ['statusCode', 'code', 'message', 'error']) {
					const value = (source as Record<string, unknown>)[field];
					if (typeof value === 'string') errors[field] = safe(value);
					else if (Array.isArray(value)) errors[field] = value.slice(0, 3).filter(isString).map(safe);
				}
			}
			console.error('[timeseries-downsampling-response]', { channelId, propertyId, status: response.status, errors });
		} catch {
			// Observation must never replace the original status assertion.
		}
	};

	beforeAll(async () => {
		// Create a proxy-based mock that auto-stubs any method accessed on StorageService
		const mockFns = new Map<string, jest.Mock>();

		storageMock = new Proxy({} as Record<string, jest.Mock>, {
			get(_target, prop: string | symbol) {
				// Return undefined for symbols and special Promise-detection props
				if (typeof prop === 'symbol' || prop === 'then') {
					return undefined;
				}

				if (!mockFns.has(prop)) {
					mockFns.set(prop, jest.fn().mockResolvedValue(undefined));
				}

				return mockFns.get(prop);
			},
			has() {
				return true;
			},
		});

		// Set specific return values for methods used in tests
		storageMock.query.mockResolvedValue([]);
		mockFns.set('queryStrict', storageMock.query);
		storageMock.readStrict.mockImplementation((read: (query: jest.Mock) => unknown) => read(storageMock.query));
		storageMock.queryRaw.mockResolvedValue({ results: [] });
		storageMock.isConnected.mockReturnValue(false);

		const dynamicAppModule = AppModule.register({
			moduleExtensions: [],
			pluginExtensions: [
				{
					routePrefix: DEVICES_THIRD_PARTY_PLUGIN_PREFIX,
					extensionClass: DevicesThirdPartyPlugin,
				},
			],
		});

		const moduleFixture = await Test.createTestingModule({
			imports: [dynamicAppModule],
		})
			.overrideProvider(StorageService)
			.useValue(storageMock)
			.compile();

		app = moduleFixture.createNestApplication();

		app.useGlobalPipes(
			new ValidationPipe({
				whitelist: true,
				forbidNonWhitelisted: true,
				transform: true,
				// As in main.ts
				transformOptions: { enableImplicitConversion: true },
			}),
		);

		useContainer(moduleFixture, { fallbackOnErrors: true });

		await app.init();

		// Wait for all modules to initialize
		await new Promise((resolve) => setTimeout(resolve, 100));

		// Register and login to obtain an access token
		await request(app.getHttpServer())
			.post('/modules/auth/auth/register')
			.send({
				data: {
					username: 'timeseriestest',
					password: 'securePassword123!',
					email: 'timeseriestest@example.com',
				},
			});

		const loginResponse = await request(app.getHttpServer())
			.post('/modules/auth/auth/login')
			.send({
				data: {
					username: 'timeseriestest',
					password: 'securePassword123!',
				},
			});

		const loginBody = loginResponse.body as { data?: { access_token?: string } };

		if (!loginBody.data?.access_token) {
			throw new Error(
				`E2E setup failed: login returned status ${loginResponse.status} — ${JSON.stringify(loginResponse.body)}`,
			);
		}

		accessToken = loginBody.data.access_token;

		// Create a device with a channel and property for timeseries tests
		const deviceResponse = await request(app.getHttpServer())
			.post('/modules/devices/devices')
			.set('Authorization', `Bearer ${accessToken}`)
			.send({
				data: {
					type: DEVICES_THIRD_PARTY_TYPE,
					category: DeviceCategory.GENERIC,
					name: 'Timeseries Test Device',
					service_address: 'http://127.0.0.1:9999',
					channels: [
						{
							type: DEVICES_THIRD_PARTY_TYPE,
							category: ChannelCategory.GENERIC,
							name: 'Timeseries Test Channel',
							properties: [
								{
									type: DEVICES_THIRD_PARTY_TYPE,
									category: PropertyCategory.GENERIC,
									identifier: 'temperature',
									name: 'Temperature',
									permissions: [PermissionType.READ_ONLY],
									data_type: DataTypeType.FLOAT,
								},
							],
						},
					],
				},
			});

		const deviceBody = deviceResponse.body as {
			data?: { channels?: Array<{ id: string; properties?: Array<{ id: string }> }> };
		};

		if (!deviceBody.data?.channels?.[0]?.id || !deviceBody.data?.channels?.[0]?.properties?.[0]?.id) {
			throw new Error(
				`E2E setup failed: device creation returned status ${deviceResponse.status} — ${JSON.stringify(deviceResponse.body)}`,
			);
		}

		channelId = deviceBody.data.channels[0].id;
		propertyId = deviceBody.data.channels[0].properties[0].id;
	}, 60_000);

	afterAll(async () => {
		await app.close();
	});

	beforeEach(() => {
		storageMock.query.mockReset();
		storageMock.query.mockResolvedValue([]);
	});

	// Helper to make authenticated GET requests
	function authGet(path: string) {
		return request(app.getHttpServer()).get(path).set('Authorization', `Bearer ${accessToken}`);
	}

	// ─── Timeseries endpoint ────────────────────────────────────────

	function timeseriesUrl(chId: string = channelId, propId: string = propertyId): string {
		return `/modules/devices/channels/${chId}/properties/${propId}/timeseries`;
	}

	describe('GET /modules/devices/channels/:channelId/properties/:id/timeseries', () => {
		it('should return correct response format with empty data', async () => {
			storageMock.query.mockResolvedValue([]);

			const response = await authGet(timeseriesUrl()).expect(200);

			expect(response.body).toHaveProperty('data');
			expect(response.body.data).toHaveProperty('property', propertyId);
			expect(response.body.data).toHaveProperty('from');
			expect(response.body.data).toHaveProperty('to');
			expect(response.body.data).toHaveProperty('bucket');
			expect(response.body.data).toHaveProperty('points');
			expect(response.body.data.points).toBeInstanceOf(Array);
			expect(response.body.data.points).toHaveLength(0);
		});

		it('should return timeseries data with points', async () => {
			storageMock.query.mockResolvedValue([
				{
					time: { _nanoISO: '2025-01-01T10:00:00Z' },
					numberValue: 21.4,
					propertyId,
				},
				{
					time: { _nanoISO: '2025-01-01T10:05:00Z' },
					numberValue: 21.6,
					propertyId,
				},
			]);

			const response = await authGet(timeseriesUrl())
				.query({
					from: '2025-01-01T00:00:00Z',
					to: '2025-01-02T00:00:00Z',
					bucket: '5m',
				})
				.expect(200);

			expect(response.body.data.points).toHaveLength(2);
			expect(response.body.data.points[0]).toHaveProperty('time', '2025-01-01T10:00:00Z');
			expect(response.body.data.points[0]).toHaveProperty('value', 21.4);
			expect(response.body.data.points[1]).toHaveProperty('time', '2025-01-01T10:05:00Z');
			expect(response.body.data.points[1]).toHaveProperty('value', 21.6);
			expect(response.body.data.bucket).toBe('5m');
		});

		it('should support time range filtering with from/to parameters', async () => {
			storageMock.query.mockResolvedValue([]);

			const from = '2025-06-01T00:00:00Z';
			const to = '2025-06-01T12:00:00Z';
			const fromMs = new Date(from).getTime().toString();
			const toMs = new Date(to).getTime().toString();

			await authGet(timeseriesUrl()).query({ from, to }).expect(200);

			expect(storageMock.query).toHaveBeenCalled();

			// Find the timeseries query by matching both time boundaries
			// (entity subscriber queries won't contain these timestamps)
			const calls = storageMock.query.mock.calls;
			const query = calls.map((c) => c[0] as string).find((q) => q.includes(fromMs) && q.includes(toMs));

			expect(query).toBeDefined();
		});

		it('should support bucket size downsampling', async () => {
			storageMock.query.mockResolvedValue([]);

			const response = await authGet(timeseriesUrl())
				.query({
					from: '2025-01-01T00:00:00Z',
					to: '2025-01-02T00:00:00Z',
					bucket: '15m',
				})
				.expect(observeDownsamplingFailure)
				.expect(200);

			expect(response.body.data.bucket).toBe('15m');

			const query = storageMock.query.mock.calls
				.map((c) => c[0] as string)
				.find((q) => q.includes('GROUP BY time(15m)'));

			expect(query).toBeDefined();
		});

		it('should use default time range when from/to are not provided', async () => {
			storageMock.query.mockResolvedValue([]);

			const response = await authGet(timeseriesUrl()).expect(200);

			// Default is last 24 hours, so bucket should be '5m'
			expect(response.body.data.bucket).toBe('5m');
			expect(response.body.data).toHaveProperty('from');
			expect(response.body.data).toHaveProperty('to');
		});

		it('should handle empty data gracefully when storage returns no results', async () => {
			storageMock.query.mockResolvedValue([]);

			const response = await authGet(timeseriesUrl())
				.query({
					from: '2025-01-01T00:00:00Z',
					to: '2025-01-02T00:00:00Z',
				})
				.expect(200);

			expect(response.body.data.points).toEqual([]);
			expect(response.body.data.property).toBe(propertyId);
		});

		it('should return every point and the value before the range on request', async () => {
			storageMock.query.mockImplementation((query: string) =>
				Promise.resolve(
					query.includes('DESC LIMIT 1')
						? [{ time: '2024-12-20T08:00:00Z', numberValue: 19 }]
						: [{ time: '2025-01-01T10:00:00.250Z', numberValue: 21 }],
				),
			);

			const range = { from: '2025-01-01T00:00:00Z', to: '2025-01-02T00:00:00Z' };
			const response = await authGet(timeseriesUrl())
				.query({ ...range, bucket: 'raw', include_previous: 'true' })
				.expect(200);

			expect(response.body.data.bucket).toBe('raw');
			expect(response.body.data.points).toEqual([{ time: '2025-01-01T10:00:00.250Z', value: 21 }]);
			expect(response.body.data.previous).toEqual({ time: '2024-12-20T08:00:00Z', value: 19 });

			const without = await authGet(timeseriesUrl())
				.query({ ...range, include_previous: 'false' })
				.expect(200);

			expect(without.body.data).not.toHaveProperty('previous');
		});

		it('should reject an unknown bucket and an include_previous that is not a boolean', async () => {
			await authGet(timeseriesUrl()).query({ bucket: '2m' }).expect(400);
			await authGet(timeseriesUrl()).query({ include_previous: 'maybe' }).expect(400);
		});

		it('should report storage errors instead of an empty history', async () => {
			storageMock.query.mockRejectedValue(new Error('Storage connection failed'));

			await authGet(timeseriesUrl())
				.query({
					from: '2025-01-01T00:00:00Z',
					to: '2025-01-02T00:00:00Z',
				})
				.expect(500);
		});

		it('should return 404 for non-existent channel', async () => {
			await authGet(timeseriesUrl('00000000-0000-4000-a000-000000000000', propertyId)).expect(404);
		});

		it('should return 404 for non-existent property', async () => {
			await authGet(timeseriesUrl(channelId, '00000000-0000-4000-a000-000000000000')).expect(404);
		});

		it('should return 400 for invalid UUID format', async () => {
			await authGet(timeseriesUrl('not-a-uuid', propertyId)).expect(400);
		});

		it('should return 401 for unauthenticated requests', async () => {
			await request(app.getHttpServer()).get(timeseriesUrl()).expect(401);
		});
	});
});
