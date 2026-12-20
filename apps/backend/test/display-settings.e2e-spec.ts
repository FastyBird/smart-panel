import { useContainer } from 'class-validator';
import { Server } from 'http';
import request from 'supertest';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { DisplayAwareThrottlerGuard } from '../src/modules/auth/guards/display-aware-throttler.guard';

const ME = '/modules/displays/displays/me';

interface DisplayBody {
	data: { id: string; screen_saver: boolean; doorbell_overlay: boolean };
}

describe('Display settings (e2e)', () => {
	let app: INestApplication;
	let server: Server;
	let displayToken: string;
	let ownerToken: string;

	beforeAll(async () => {
		// Throttling has its own e2e spec.
		jest
			.spyOn(DisplayAwareThrottlerGuard.prototype as unknown as { shouldSkip: () => Promise<boolean> }, 'shouldSkip')
			.mockResolvedValue(true);

		const moduleFixture: TestingModule = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		}).compile();

		app = moduleFixture.createNestApplication();
		// Same options as the global pipe registered in main.ts.
		app.useGlobalPipes(
			new ValidationPipe({
				whitelist: true,
				forbidNonWhitelisted: true,
				transform: true,
				transformOptions: { enableImplicitConversion: true },
			}),
		);
		useContainer(moduleFixture, { fallbackOnErrors: true });

		await app.init();

		server = app.getHttpServer() as Server;

		const registration = await request(server)
			.post('/modules/displays/register')
			.set('User-Agent', 'FastyBird Smart Panel')
			.send({
				data: {
					mac_address: '0A:1B:2C:3D:4F:01',
					version: '1.0.0',
					build: '42',
					screen_width: 1280,
					screen_height: 800,
				},
			})
			.expect(201);

		displayToken = (registration.body as { data: { access_token: string } }).data.access_token;

		const credentials = { username: 'settingsowner', password: 'securePassword123!' };

		await request(server)
			.post('/modules/auth/auth/register')
			.send({ data: { ...credentials, email: 'settingsowner@example.com' } })
			.expect(204);

		const login = await request(server).post('/modules/auth/auth/login').send({ data: credentials }).expect(201);

		ownerToken = (login.body as { data: { access_token: string } }).data.access_token;
	}, 60_000);

	afterAll(async () => {
		jest.restoreAllMocks();
		await app.close();
	});

	const readOwn = async (): Promise<DisplayBody['data']> =>
		((await request(server).get(ME).set('Authorization', `Bearer ${displayToken}`).expect(200)).body as DisplayBody)
			.data;

	const patch = async (id: string, data: Record<string, unknown>): Promise<DisplayBody['data']> =>
		(
			(
				await request(server)
					.patch(`/modules/displays/displays/${id}`)
					.set('Authorization', `Bearer ${ownerToken}`)
					.send({ data })
					.expect(200)
			).body as DisplayBody
		).data;

	it('shows doorbell rings on a new display, and stores and returns the change', async () => {
		const registered = await readOwn();

		expect(registered.doorbell_overlay).toBe(true);

		expect((await patch(registered.id, { doorbell_overlay: false })).doorbell_overlay).toBe(false);
		expect((await readOwn()).doorbell_overlay).toBe(false);

		// A client that does not know the setting leaves it as it is.
		expect((await patch(registered.id, { screen_saver: false })).doorbell_overlay).toBe(false);
		expect(await readOwn()).toMatchObject({ screen_saver: false, doorbell_overlay: false });

		expect((await patch(registered.id, { doorbell_overlay: true })).doorbell_overlay).toBe(true);
		expect((await readOwn()).doorbell_overlay).toBe(true);
	});

	const patchOwn = async (data: Record<string, unknown>): Promise<Record<string, unknown>> =>
		(
			(await request(server).patch(ME).set('Authorization', `Bearer ${displayToken}`).send({ data }).expect(200))
				.body as { data: Record<string, unknown> }
		).data;

	const overrides = {
		number_format: 'comma_dot',
		temperature_unit: 'fahrenheit',
		wind_speed_unit: 'knots',
		pressure_unit: 'mbar',
		precipitation_unit: 'inches',
		distance_unit: 'miles',
		weather_location_id: 'a3f1c1de-5d0f-4a35-9d8f-0d6d6f2f2b11',
	};

	it('changes only the settings a request names', async () => {
		const settings = { ...overrides, name: 'Hall', brightness: 80 };

		expect(await patchOwn(settings)).toMatchObject(settings);

		expect(await patchOwn({ doorbell_overlay: false })).toMatchObject({ ...settings, doorbell_overlay: false });
		expect(await readOwn()).toMatchObject({ ...settings, doorbell_overlay: false });
	});

	it.each([...Object.keys(overrides), 'name'])('sets %s back to its default', async (field) => {
		const settings = { ...overrides, name: 'Hall' };

		await patchOwn(settings);

		expect(await patchOwn({ [field]: null })).toMatchObject({ ...settings, [field]: null });
		expect(await readOwn()).toMatchObject({ ...settings, [field]: null });
	});

	it('keeps every setting of requests that arrive together', async () => {
		await patchOwn({ dark_mode: false, brightness: 100, screen_lock_duration: 30, speaker: false, name: 'Hall' });

		const { id } = await readOwn();

		await Promise.all([
			patchOwn({ dark_mode: true }),
			patchOwn({ brightness: 40 }),
			patchOwn({ screen_lock_duration: 60 }),
			patchOwn({ speaker: true }),
			patch(id, { name: 'Kitchen' }),
		]);

		expect(await readOwn()).toMatchObject({
			dark_mode: true,
			brightness: 40,
			screen_lock_duration: 60,
			speaker: true,
			name: 'Kitchen',
		});
	});
});
