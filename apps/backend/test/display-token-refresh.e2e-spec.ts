import { useContainer } from 'class-validator';
import { Server } from 'http';
import { AddressInfo } from 'net';
import request from 'supertest';
import { DataSource } from 'typeorm';
import WebSocket from 'ws';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { REFRESH_TOKEN_REUSE_GRACE_MS } from '../src/modules/auth/auth.constants';
import { LongLiveTokenEntity, TokenEntity } from '../src/modules/auth/entities/auth.entity';
import { DisplayAwareThrottlerGuard } from '../src/modules/auth/guards/display-aware-throttler.guard';
import { hashToken } from '../src/modules/auth/utils/token.utils';
import { DisplayEntity } from '../src/modules/displays/entities/displays.entity';
import { UserRole } from '../src/modules/users/users.constants';
import { WebsocketGateway } from '../src/modules/websocket/gateway/websocket.gateway';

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

	const previousSecret = process.env.FB_TOKEN_SECRET;

	beforeAll(async () => {
		// Without one the auth module signs with a random secret, which the WebSocket module does not know
		process.env.FB_TOKEN_SECRET = 'display-token-refresh-e2e-secret';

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

		if (previousSecret === undefined) {
			delete process.env.FB_TOKEN_SECRET;
		} else {
			process.env.FB_TOKEN_SECRET = previousSecret;
		}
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

	describe('when the display is deleted', () => {
		// Needs a valid token only and does not look the display up, so a live token of a deleted display would pass.
		const read = (token: string) =>
			request(server).get('/modules/devices/devices').set('Authorization', `Bearer ${token}`);

		const displayIdOf = async (token: string): Promise<string> =>
			(
				(await request(server).get(ME).set('Authorization', `Bearer ${token}`).expect(200)).body as {
					data: { id: string };
				}
			).data.id;

		let ownerToken: string;

		beforeAll(async () => {
			const credentials = { username: 'displayowner', password: 'securePassword123!' };

			await request(server)
				.post('/modules/auth/auth/register')
				.send({ data: { ...credentials, email: 'displayowner@example.com' } })
				.expect(204);

			const login = await request(server).post('/modules/auth/auth/login').send({ data: credentials }).expect(201);

			ownerToken = (login.body as { data: { access_token: string } }).data.access_token;
		});

		it('rejects its tokens after an admin deletes it, including one within its grace period', async () => {
			const original = await register('0A:1B:2C:3D:4E:04');
			const rotated = ((await refresh(original).expect(201)).body as RefreshBody).data.access_token;
			const id = await displayIdOf(rotated);

			await read(rotated).expect(200);
			await request(server)
				.delete(`/modules/displays/displays/${id}`)
				.set('Authorization', `Bearer ${ownerToken}`)
				.expect(204);

			await read(rotated).expect(401);
			await refresh(rotated).expect(401);
			await refresh(original).expect(401);
			expect(await dataSource.getRepository(LongLiveTokenEntity).countBy({ tokenOwnerId: id, revoked: false })).toBe(0);
		});

		describe('with an open WebSocket connection', () => {
			const sockets: WebSocket[] = [];

			// Speaks the Socket.IO protocol by hand, because the backend has no Socket.IO client among its dependencies
			const connect = (token: string): Promise<{ socket: WebSocket; log: string[]; closed: Promise<void> }> =>
				new Promise((resolve, reject) => {
					const { port } = server.address() as AddressInfo;
					const socket = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
					const log: string[] = [];
					const closed = new Promise<void>((done) => socket.on('close', () => done()));

					sockets.push(socket);
					socket.on('error', reject);
					socket.on('message', (data: Buffer) => {
						const packet = data.toString();

						if (packet.startsWith('0')) {
							socket.send(`40${JSON.stringify({ token })}`);
						} else if (packet === '2') {
							socket.send('3');
						} else if (packet.startsWith('40')) {
							resolve({ socket, log, closed });
						} else if (packet.startsWith('44')) {
							reject(new Error(packet));
						} else if (packet.startsWith('41')) {
							log.push('disconnect');
						} else if (packet.startsWith('43')) {
							log.push('answer');
							socket.emit('answer');
						} else if (packet.startsWith('42')) {
							const [, { event }] = JSON.parse(packet.slice(2)) as [string, { event: string }];

							if (/(Display\.(Deleted|TokenRevoked)|User\.Created)$/.test(event)) {
								log.push(event);
							}
						}
					});
				});

			beforeAll(async () => {
				await app.listen(0, '127.0.0.1');
				app.get(WebsocketGateway).enable();
			});

			afterAll(() => {
				sockets.forEach((socket) => socket.terminate());
			});

			it.each([
				['deleted', 'Deleted', '0A:1B:2C:3D:4E:11', '0A:1B:2C:3D:4E:12'],
				['revoked', 'TokenRevoked', '0A:1B:2C:3D:4E:13', '0A:1B:2C:3D:4E:14'],
			])('closes it after the event when the display is %s, and keeps others', async (_case, event, mac, otherMac) => {
				const token = await register(mac);
				const other = await connect(await register(otherMac));
				const display = await connect(token);
				const id = await displayIdOf(token);
				const call =
					event === 'Deleted'
						? request(server).delete(`/modules/displays/displays/${id}`)
						: request(server).post(`/modules/displays/displays/${id}/revoke-token`);

				await call.set('Authorization', `Bearer ${ownerToken}`).expect(204);
				await display.closed;

				expect(display.log).toEqual([`DisplaysModule.Display.${event}`, 'disconnect']);
				expect(other.socket.readyState).toBe(WebSocket.OPEN);
				await expect(connect(token)).rejects.toThrow('Unauthorized');
			});

			it.each(['access', 'refresh'])('closes the connection of a session whose %s token is revoked', async (type) => {
				const credentials = { username: `session${type}`, password: 'securePassword123!' };

				await request(server)
					.post('/modules/users/users')
					.set('Authorization', `Bearer ${ownerToken}`)
					.send({ data: { ...credentials, role: UserRole.USER } })
					.expect(201);

				const logIn = async (): Promise<{ access_token: string; refresh_token: string }> =>
					(
						(await request(server).post('/modules/auth/auth/login').send({ data: credentials }).expect(201)).body as {
							data: { access_token: string; refresh_token: string };
						}
					).data;
				const session = await logIn();
				const revoked = await connect(session.access_token);
				const kept = await connect((await logIn()).access_token);

				// The connection was opened with the access token before the refresh
				const refreshed = (
					(
						await request(server)
							.post('/modules/auth/auth/refresh')
							.send({ data: { token: session.refresh_token } })
							.expect(201)
					).body as { data: { access_token: string; refresh_token: string } }
				).data;

				expect(revoked.socket.readyState).toBe(WebSocket.OPEN);

				const value = type === 'access' ? refreshed.access_token : refreshed.refresh_token;
				const { id } = await dataSource.getRepository(TokenEntity).findOneByOrFail({ hashedToken: hashToken(value) });

				await request(server)
					.delete(`/modules/auth/tokens/${id}`)
					.set('Authorization', `Bearer ${ownerToken}`)
					.expect(204);
				await revoked.closed;

				expect(kept.socket.readyState).toBe(WebSocket.OPEN);
			});

			it('applies a changed role of its user without closing it', async () => {
				const createUser = async (username: string, role: UserRole): Promise<string> =>
					(
						(
							await request(server)
								.post('/modules/users/users')
								.set('Authorization', `Bearer ${ownerToken}`)
								.send({ data: { username, password: 'securePassword123!', role } })
								.expect(201)
						).body as { data: { id: string } }
					).data.id;
				const id = await createUser('rolechange', UserRole.ADMIN);
				const { access_token: token, refresh_token: refreshToken } = (
					(
						await request(server)
							.post('/modules/auth/auth/login')
							.send({ data: { username: 'rolechange', password: 'securePassword123!' } })
							.expect(201)
					).body as { data: { access_token: string; refresh_token: string } }
				).data;
				const { socket, log, closed } = await connect(token);
				// The answer comes over the same connection, so every event sent before it has arrived
				const send = async (event: string): Promise<void> => {
					const answered = new Promise((resolve) => socket.once('answer', resolve));

					socket.send(`421${JSON.stringify([event, { event: 'unknown', payload: {} }])}`);
					await answered;
				};
				const setRole = (role: UserRole) =>
					request(server)
						.patch(`/modules/users/users/${id}`)
						.set('Authorization', `Bearer ${ownerToken}`)
						.send({ data: { role } })
						.expect(200);

				await send('subscribe-exchange');
				await createUser('whileadmin', UserRole.USER);
				await send('command');

				expect(log).toEqual(['answer', 'UsersModule.User.Created', 'answer']);

				await setRole(UserRole.USER);
				await createUser('whileuser', UserRole.USER);
				await send('command');

				expect(log.slice(3)).toEqual(['answer']);

				await setRole(UserRole.ADMIN);
				await createUser('whileadminagain', UserRole.USER);
				await send('command');

				expect(log.slice(4)).toEqual(['UsersModule.User.Created', 'answer']);
				expect(socket.readyState).toBe(WebSocket.OPEN);

				// The connection outlives a logout, but it gets no new rights after it
				await setRole(UserRole.USER);
				await request(server)
					.post('/modules/auth/auth/logout')
					.send({ data: { token: refreshToken } });
				await send('command');

				expect(socket.readyState).toBe(WebSocket.OPEN);

				await setRole(UserRole.ADMIN);
				await closed;
			});

			it('closes it when the token the display refreshed to is revoked', async () => {
				const token = await register('0A:1B:2C:3D:4E:16');
				const display = await connect(token);
				const other = await connect(await register('0A:1B:2C:3D:4E:17'));
				const refreshed = ((await refresh(token).expect(201)).body as RefreshBody).data.access_token;
				const { id } = await dataSource
					.getRepository(TokenEntity)
					.findOneByOrFail({ hashedToken: hashToken(refreshed) });

				await request(server)
					.delete(`/modules/auth/tokens/${id}`)
					.set('Authorization', `Bearer ${ownerToken}`)
					.expect(204);
				await display.closed;

				expect(other.socket.readyState).toBe(WebSocket.OPEN);
			});

			it('stays open when the display refreshes its token', async () => {
				const token = await register('0A:1B:2C:3D:4E:15');
				const display = await connect(token);

				await refresh(token).expect(201);
				// A round trip over the same connection, so a close sent before it would have arrived
				const answered = new Promise((resolve) => display.socket.once('answer', resolve));

				display.socket.send(`421${JSON.stringify(['command', { event: 'unknown', payload: {} }])}`);
				await answered;

				expect(display.log).toEqual(['answer']);
				expect(display.socket.readyState).toBe(WebSocket.OPEN);
			});
		});

		it('rejects the tokens of displays deleted in bulk and leaves other displays alone', async () => {
			const deleted = [await register('0A:1B:2C:3D:4E:05'), await register('0A:1B:2C:3D:4E:06')];
			const kept = await register('0A:1B:2C:3D:4E:07');
			const ids = [await displayIdOf(deleted[0]), await displayIdOf(deleted[1])];

			await request(server)
				.post('/modules/displays/displays/bulk-remove')
				.set('Authorization', `Bearer ${ownerToken}`)
				.send({ data: { ids } })
				.expect(200);

			await read(deleted[0]).expect(401);
			await read(deleted[1]).expect(401);
			await read(kept).expect(200);
		});

		it('rejects its token after it unregisters itself', async () => {
			const token = await register('0A:1B:2C:3D:4E:08');

			await request(server).delete(ME).set('Authorization', `Bearer ${token}`).expect(204);
			await read(token).expect(401);
		});

		it('rejects a token that was left live when its display was deleted earlier', async () => {
			const token = await register('0A:1B:2C:3D:4E:09');
			const id = await displayIdOf(token);

			// What deleting a display used to leave behind: no display, and a token that is not revoked.
			await dataSource.getRepository(DisplayEntity).delete(id);

			expect(await dataSource.getRepository(LongLiveTokenEntity).countBy({ tokenOwnerId: id, revoked: false })).toBe(1);
			await read(token).expect(401);
			await refresh(token).expect(401);
		});
	});
});
