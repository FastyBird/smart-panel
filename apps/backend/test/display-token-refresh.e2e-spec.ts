import { useContainer } from 'class-validator';
import { Server } from 'http';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { REFRESH_TOKEN_REUSE_GRACE_MS } from '../src/modules/auth/auth.constants';
import { LongLiveTokenEntity } from '../src/modules/auth/entities/auth.entity';
import { DisplayAwareThrottlerGuard } from '../src/modules/auth/guards/display-aware-throttler.guard';
import { hashToken } from '../src/modules/auth/utils/token.utils';

const REGISTER = '/modules/displays/register';
const ME = '/modules/displays/displays/me';
const REFRESH = '/modules/displays/displays/me/refresh-token';

interface RefreshBody {
	data: { access_token: string; expires_at: string };
}

describe('Display token refresh (e2e)', () => {
	let app: INestApplication;
	let dataSource: DataSource;
	let server: Server;

	beforeAll(async () => {
		// Several refreshes in a row from one client; throttling has its own e2e spec.
		jest
			.spyOn(DisplayAwareThrottlerGuard.prototype as unknown as { shouldSkip: () => Promise<boolean> }, 'shouldSkip')
			.mockResolvedValue(true);

		const moduleFixture: TestingModule = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		}).compile();

		app = moduleFixture.createNestApplication();
		app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
		useContainer(moduleFixture, { fallbackOnErrors: true });

		await app.init();

		dataSource = app.get(DataSource);
		server = app.getHttpServer() as Server;
	}, 60_000);

	afterAll(async () => {
		jest.restoreAllMocks();
		await app.close();
	});

	const register = async (macAddress: string): Promise<string> => {
		const response = await request(server)
			.post(REGISTER)
			.set('User-Agent', 'FastyBird Smart Panel')
			.send({
				data: { mac_address: macAddress, version: '1.0.0', build: '42', screen_width: 1280, screen_height: 800 },
			})
			.expect(201);

		return (response.body as { data: { access_token: string } }).data.access_token;
	};

	const refresh = (token: string) => request(server).post(REFRESH).set('Authorization', `Bearer ${token}`).send({});

	const backdateRotation = (token: string, agoMs: number) =>
		dataSource
			.getRepository(LongLiveTokenEntity)
			.update({ hashedToken: hashToken(token) }, { rotatedAt: new Date(Date.now() - agoMs) });

	it('answers a repeated refresh with the same token during the grace period, and only the refresh route', async () => {
		const original = await register('0A:1B:2C:3D:4E:01');

		const first = await refresh(original).expect(201);
		const rotated = (first.body as RefreshBody).data.access_token;

		expect(rotated).not.toBe(original);

		// The previous token can no longer read anything, also within its grace period.
		await request(server).get(ME).set('Authorization', `Bearer ${original}`).expect(401);

		// A display whose refresh answer was lost repeats the refresh with its previous token.
		const repeated = await refresh(original).expect(201);

		expect((repeated.body as RefreshBody).data).toEqual((first.body as RefreshBody).data);

		await request(server).get(ME).set('Authorization', `Bearer ${rotated}`).expect(200);
	});

	it('rejects the previous token once its grace period has passed', async () => {
		const original = await register('0A:1B:2C:3D:4E:02');
		const rotated = ((await refresh(original).expect(201)).body as RefreshBody).data.access_token;

		await backdateRotation(original, REFRESH_TOKEN_REUSE_GRACE_MS + 1_000);

		await refresh(original).expect(401);
		await request(server).get(ME).set('Authorization', `Bearer ${rotated}`).expect(200);
	});

	it('rejects the previous token after the display was paired again', async () => {
		const original = await register('0A:1B:2C:3D:4E:03');

		await refresh(original).expect(201);

		const paired = await register('0A:1B:2C:3D:4E:03');

		await refresh(original).expect(401);
		await request(server).get(ME).set('Authorization', `Bearer ${paired}`).expect(200);
	});
});
