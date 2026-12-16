/*
eslint-disable @typescript-eslint/no-unsafe-argument
*/
import { useContainer } from 'class-validator';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, EntityManager } from 'typeorm';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { ValidationExceptionFactory } from '../src/common/validation/validation-exception-factory';
import { PageEntity, TileEntity } from '../src/modules/dashboard/entities/dashboard.entity';
import { DataSourcesService } from '../src/modules/dashboard/services/data-sources.service';
import { PagesService } from '../src/modules/dashboard/services/pages.service';
import { TilesService } from '../src/modules/dashboard/services/tiles.service';
import { CardsService } from '../src/plugins/pages-cards/services/cards.service';

interface PageBody {
	id: string;
	title: string;
	order: number;
	revision: number;
	updated_at: string | null;
}

describe('Dashboard page revisions (e2e)', () => {
	let app: INestApplication;
	let token: string;

	const api = () => request(app.getHttpServer());

	const createPage = async (title: string, order: number): Promise<PageBody> => {
		const response = await api()
			.post('/modules/dashboard/pages')
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { type: 'pages-tiles', title, order } })
			.expect(201);

		return (response.body as { data: PageBody }).data;
	};

	const getPage = async (id: string): Promise<PageBody> => {
		const response = await api()
			.get(`/modules/dashboard/pages/${id}`)
			.set('Authorization', `Bearer ${token}`)
			.expect(200);

		return (response.body as { data: PageBody }).data;
	};

	beforeAll(async () => {
		const moduleFixture: TestingModule = await Test.createTestingModule({
			imports: [AppModule.register({ moduleExtensions: [], pluginExtensions: [] })],
		}).compile();

		app = moduleFixture.createNestApplication();

		// The same pipe as src/main.ts
		app.useGlobalPipes(
			new ValidationPipe({
				whitelist: true,
				forbidNonWhitelisted: true,
				transform: true,
				transformOptions: { enableImplicitConversion: true },
				exceptionFactory: (validationErrors) => ValidationExceptionFactory.createException(validationErrors),
			}),
		);

		useContainer(moduleFixture, { fallbackOnErrors: true });

		await app.init();

		// Wait for all modules to initialize (especially module mappings)
		await new Promise((resolve) => setTimeout(resolve, 100));

		// The first registered account becomes the owner
		await api()
			.post('/modules/auth/auth/register')
			.send({ data: { username: 'pagesowner', password: 'securePassword123!', email: 'pagesowner@example.com' } })
			.expect(204);

		const login = await api()
			.post('/modules/auth/auth/login')
			.send({ data: { username: 'pagesowner', password: 'securePassword123!' } })
			.expect(201);

		token = (login.body as { data: { access_token: string } }).data.access_token;
	}, 60_000);

	afterAll(async () => {
		await app.close();
	});

	it('PATCH /modules/dashboard/pages/:id refuses a stale If-Match revision and changes nothing', async () => {
		const page = await createPage('Revision fixture', 1);

		expect(page.revision).toBe(1);

		const updated = await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.set('If-Match', '"1"')
			.send({ data: { type: 'pages-tiles', title: 'Renamed once' } })
			.expect(200);

		expect((updated.body as { data: PageBody }).data.revision).toBe(2);

		await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.set('If-Match', '"1"')
			.send({ data: { type: 'pages-tiles', title: 'Renamed from a stale copy' } })
			.expect(409);

		const stored = await getPage(page.id);

		expect(stored.title).toBe('Renamed once');
		expect(stored.revision).toBe(2);

		await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.set('If-Match', 'not-a-revision')
			.send({ data: { type: 'pages-tiles', title: 'Renamed with a broken header' } })
			.expect(400);

		// Without the header the update is unconditional, as before revisions existed
		const unconditional = await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { type: 'pages-tiles', title: 'Renamed without a revision' } })
			.expect(200);

		expect((unconditional.body as { data: PageBody }).data.revision).toBe(3);
	});

	it('PATCH /modules/dashboard/pages/:id refuses a stale revision also when the relations cannot be loaded', async () => {
		const page = await createPage('Failing relations fixture', 5);

		jest.spyOn(app.get(DataSourcesService), 'findAll').mockRejectedValue(new Error('Timed out'));

		await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.set('If-Match', '"9"')
			.send({ data: { type: 'pages-tiles', title: 'Stale' } })
			.expect(409);
	});

	it('POST /modules/dashboard/pages/reorder saves every page or none', async () => {
		const first = await createPage('Reorder first', 10);
		const second = await createPage('Reorder second', 11);
		const third = await createPage('Reorder third', 12);

		// Another client renames the third page: the reorder below still holds its first revision
		await api()
			.patch(`/modules/dashboard/pages/${third.id}`)
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { type: 'pages-tiles', title: 'Renamed elsewhere' } })
			.expect(200);

		await api()
			.post('/modules/dashboard/pages/reorder')
			.set('Authorization', `Bearer ${token}`)
			.send({
				data: {
					items: [
						{ id: first.id, order: 12, revision: first.revision },
						{ id: second.id, order: 10, revision: second.revision },
						{ id: third.id, order: 11, revision: third.revision },
					],
				},
			})
			.expect(409);

		// The pages listed before the stale one were not saved either
		expect(await getPage(first.id)).toMatchObject({ order: 10, revision: 1 });
		expect(await getPage(second.id)).toMatchObject({ order: 11, revision: 1 });
		expect(await getPage(third.id)).toMatchObject({ order: 12, revision: 2 });

		const reordered = await api()
			.post('/modules/dashboard/pages/reorder')
			.set('Authorization', `Bearer ${token}`)
			.send({
				data: {
					items: [
						{ id: first.id, order: 12, revision: 1 },
						{ id: second.id, order: 10, revision: 1 },
						{ id: third.id, order: 11, revision: 2 },
					],
				},
			})
			.expect(200);

		expect(
			(reordered.body as { data: PageBody[] }).data.map(({ id, order, revision }) => ({ id, order, revision })),
		).toEqual([
			{ id: first.id, order: 12, revision: 2 },
			{ id: second.id, order: 10, revision: 2 },
			{ id: third.id, order: 11, revision: 3 },
		]);
	});

	it('POST /modules/dashboard/pages/reorder takes back the pages already written when a later one fails', async () => {
		const pages = [await createPage('Rollback first', 13), await createPage('Rollback second', 14)];
		const service = app.get<
			PagesService,
			{ bumpRevision: (manager: EntityManager, id: string, ...rest: unknown[]) => Promise<number> }
		>(PagesService);
		const bumpRevision = service.bumpRevision.bind(service) as typeof service.bumpRevision;
		const written: number[] = [];

		// Both pages pass the checks; the second one moves on right before its own conditional write
		jest
			.spyOn(service, 'bumpRevision')
			.mockImplementationOnce(async (...args) => {
				written.push(await bumpRevision(...args));

				return written[0];
			})
			.mockImplementationOnce(async (manager, id, ...rest) => {
				await manager.increment(PageEntity, { id }, 'revision', 1);

				return bumpRevision(manager, id, ...rest);
			});

		await api()
			.post('/modules/dashboard/pages/reorder')
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { items: pages.map(({ id, revision }) => ({ id, revision, order: 15 })) } })
			.expect(409);

		expect(written).toEqual([2]);
		expect(await getPage(pages[0].id)).toMatchObject({ order: 13, revision: 1 });
		expect(await getPage(pages[1].id)).toMatchObject({ order: 14, revision: 1 });
	});

	it('POST /modules/dashboard/pages/reorder refuses a missing or repeated page and changes nothing', async () => {
		const page = await createPage('Reorder lone page', 20);

		await api()
			.post('/modules/dashboard/pages/reorder')
			.set('Authorization', `Bearer ${token}`)
			.send({
				data: {
					items: [
						{ id: page.id, order: 21, revision: 1 },
						{ id: '7f2c5e4a-6b1d-4c3e-9a8f-0d1e2f3a4b5c', order: 20, revision: 1 },
					],
				},
			})
			.expect(404);

		expect(await getPage(page.id)).toMatchObject({ order: 20, revision: 1 });

		await api()
			.post('/modules/dashboard/pages/reorder')
			.set('Authorization', `Bearer ${token}`)
			.send({
				data: {
					items: [
						{ id: page.id, order: 21, revision: 1 },
						{ id: page.id, order: 22, revision: 1 },
					],
				},
			})
			.expect(400);

		expect(await getPage(page.id)).toMatchObject({ order: 20, revision: 1 });
	});

	// Runs `meanwhile` right after the update read the page and before it writes, the window a concurrent request has
	const betweenReadAndWrite = (meanwhile: () => Promise<unknown>): void => {
		const pagesService: PagesService = app.get(PagesService);
		const original = (id: string): Promise<PageEntity> => pagesService.getOneOrThrow<PageEntity>(id);

		jest.spyOn(pagesService, 'getOneOrThrow').mockImplementationOnce(async (id: string) => {
			const page = await original(id);

			await meanwhile();

			return page as never;
		});
	};

	afterEach(() => {
		jest.restoreAllMocks();
	});

	it('PATCH /modules/dashboard/pages/:id without If-Match does not undo a reorder made while it ran', async () => {
		const page = await createPage('Race fixture', 30);

		betweenReadAndWrite(() => app.get(PagesService).reorder([{ id: page.id, order: 31, revision: 1 }]));

		const updated = await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { type: 'pages-tiles', title: 'Renamed during a reorder' } })
			.expect(200);

		expect((updated.body as { data: PageBody }).data).toMatchObject({
			title: 'Renamed during a reorder',
			order: 31,
			revision: 3,
		});
		expect(await getPage(page.id)).toMatchObject({ title: 'Renamed during a reorder', order: 31, revision: 3 });
	});

	it('PATCH /modules/dashboard/pages/:id keeps the time of the update', async () => {
		const page = await createPage('Update time fixture', 30);

		const first = await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { type: 'pages-tiles', title: 'Update time renamed once' } })
			.expect(200);

		const firstUpdatedAt = (first.body as { data: PageBody }).data.updated_at;

		expect(firstUpdatedAt).not.toBeNull();
		expect((await getPage(page.id)).updated_at).toBe(firstUpdatedAt);

		// The time is stored to the millisecond: a short pause gives the second update a later one
		await new Promise((resolve) => setTimeout(resolve, 20));

		await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { type: 'pages-tiles', title: 'Update time renamed twice' } })
			.expect(200);

		const stored = await getPage(page.id);

		expect(stored.updated_at).not.toBeNull();
		expect(new Date(stored.updated_at).getTime()).toBeGreaterThan(new Date(firstUpdatedAt).getTime());
	});

	it('PATCH /modules/dashboard/pages/:id that changes nothing writes nothing back', async () => {
		const page = await createPage('No-op fixture', 40);

		// A writer that does not move the revision changes the order while the update runs
		betweenReadAndWrite(() => app.get(DataSource).getRepository(PageEntity).update({ id: page.id }, { order: 41 }));

		await api()
			.patch(`/modules/dashboard/pages/${page.id}`)
			.set('Authorization', `Bearer ${token}`)
			.set('If-Match', '"1"')
			.send({ data: { type: 'pages-tiles', title: 'No-op fixture' } })
			.expect(200);

		expect(await getPage(page.id)).toMatchObject({ title: 'No-op fixture', order: 41, revision: 1 });
	});

	it('POST /modules/dashboard/pages/reorder takes more than 500 pages', async () => {
		const items = Array.from({ length: 501 }, (_, index) => ({ id: randomUUID(), order: index + 1, revision: 1 }));

		// Past the old cap of 500 the items are read (and here not found), not refused as too many
		await api()
			.post('/modules/dashboard/pages/reorder')
			.set('Authorization', `Bearer ${token}`)
			.send({ data: { items } })
			.expect(404);
	});

	const post = (data: object) =>
		api().post('/modules/dashboard/pages').set('Authorization', `Bearer ${token}`).send({ data });

	it('POST /modules/dashboard/pages/reorder refuses a boolean order or revision', async () => {
		const page = await createPage('Boolean fixture', 50);

		for (const item of [
			{ order: true, revision: 1 },
			{ order: 51, revision: true },
		]) {
			await api()
				.post('/modules/dashboard/pages/reorder')
				.set('Authorization', `Bearer ${token}`)
				.send({ data: { items: [{ id: page.id, ...item }] } })
				.expect(400);
		}

		expect(await getPage(page.id)).toMatchObject({ order: 50, revision: 1 });
	});

	it('POST /modules/dashboard/pages refuses the identifier of an existing page and keeps that page', async () => {
		const page = await createPage('Existing fixture', 60);

		await post({ id: page.id, type: 'pages-tiles', title: 'Overwritten', order: 61 }).expect(409);
		await post({ id: page.id, type: 'pages-cards', title: 'Overwritten', order: 61, cards: [] }).expect(409);

		expect(await getPage(page.id)).toMatchObject({ title: 'Existing fixture', order: 60, revision: 1 });
	});

	it('a page reusing the identifier of a removed one refuses the revisions of the removed page', async () => {
		const id = randomUUID();
		const create = async (): Promise<PageBody> =>
			((await post({ id, type: 'pages-tiles', title: 'Reused', order: 70 }).expect(201)).body as { data: PageBody })
				.data;
		const rename = (revision: number) =>
			api()
				.patch(`/modules/dashboard/pages/${id}`)
				.set('Authorization', `Bearer ${token}`)
				.set('If-Match', `"${revision}"`)
				.send({ data: { type: 'pages-tiles', title: 'Renamed' } });

		const removed = await create();

		await app.get(PagesService).remove(id);

		const replacement = await create();

		await rename(removed.revision).expect(409);

		const renamed = await rename(replacement.revision).expect(200);

		expect((renamed.body as { data: PageBody }).data.revision).toBe(replacement.revision + 1);
	});

	it('PATCH /modules/dashboard/pages/:id with the device the page has changes nothing', async () => {
		const addDevice = async (name: string): Promise<string> => {
			const response = await api()
				.post('/modules/devices/devices')
				.set('Authorization', `Bearer ${token}`)
				.send({
					data: {
						type: 'devices-third-party',
						category: 'generic',
						name,
						service_address: 'http://127.0.0.1:1/webhook',
					},
				})
				.expect(201);

			return (response.body as { data: { id: string } }).data.id;
		};
		const device = await addDevice('First device');
		const other = await addDevice('Second device');
		const created = await post({ type: 'pages-device-detail', title: 'Device', order: 80, device }).expect(201);
		const { id } = (created.body as { data: PageBody }).data;
		const patch = async (deviceId: string): Promise<number> => {
			const response = await api()
				.patch(`/modules/dashboard/pages/${id}`)
				.set('Authorization', `Bearer ${token}`)
				.send({ data: { type: 'pages-device-detail', device: deviceId } })
				.expect(200);

			return (response.body as { data: PageBody }).data.revision;
		};

		expect(await patch(device)).toBe(1);
		expect(await patch(other)).toBe(2);
	});

	describe('announcements', () => {
		type BusEvent = [string, { id: string; tiles?: { id: string }[] }];

		const emitted: BusEvent[] = [];
		const listener = (event: string | string[], payload: BusEvent[1]): void => {
			if (typeof event === 'string' && /^(DashboardModule|PagesCardsPlugin)\./.test(event)) {
				emitted.push([event, payload]);
			}
		};

		beforeEach(() => {
			emitted.length = 0;
			app.get(EventEmitter2).onAny(listener);
		});

		afterEach(() => {
			app.get(EventEmitter2).offAny(listener);
		});

		const tile = { type: 'tiles-time', row: 1, col: 1, row_span: 1, col_span: 1 };
		const addTile = (type: string, id: string, data: object = {}) =>
			app.get(TilesService).create({ ...tile, ...data } as never, { parentType: type, parentId: id });

		const settled = async (event: string): Promise<void> => {
			for (let i = 0; i < 100 && !emitted.some(([name]) => name === event); i++) {
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
		};

		// Fails the next load of relations and holds the retry back until the test runs it, however long that takes
		const holdLateAnnouncement = (): { retry?: () => void } => {
			const pages = app.get<PagesService, { announceLater: (...args: unknown[]) => void }>(PagesService);
			const announceLater = pages.announceLater.bind(pages) as (...args: unknown[]) => void;
			const late: { retry?: () => void } = {};

			jest.spyOn(app.get(DataSourcesService), 'findAll').mockRejectedValueOnce(new Error('Timed out'));
			jest.spyOn(pages, 'announceLater').mockImplementationOnce((...args) => {
				late.retry = () => announceLater(...args);
			});

			return late;
		};

		it('sends the children added before a late page creation again after it', async () => {
			const late = holdLateAnnouncement();
			const created = await post({ type: 'pages-cards', title: 'Late', order: 90, cards: [] }).expect(201);
			const { id } = (created.body as { data: PageBody }).data;

			expect(late.retry).toBeDefined();

			// A card, its tile and an unrelated page can all have the same identifier
			const sharedId = randomUUID();
			const card = await app.get(CardsService).create({ id: sharedId, page: id, title: 'Card', order: 1 } as never);
			const kept = await addTile('card', card.id, { id: sharedId });
			const dropped = await addTile('card', card.id);

			await app.get(TilesService).remove(dropped.id);

			expect(emitted.some(([name]) => name === 'DashboardModule.Page.Created')).toBe(false);

			emitted.length = 0;

			await post({ id: sharedId, type: 'pages-tiles', title: 'Unrelated', order: 92 }).expect(201);

			expect(emitted.map(([name, payload]) => [name, payload.id])).toEqual([
				['DashboardModule.Page.Created', sharedId],
			]);

			emitted.length = 0;
			late.retry();

			await settled('DashboardModule.Page.Created');

			expect(emitted.map(([name, payload]) => [name, payload.id])).toEqual([
				['DashboardModule.Page.Created', id],
				['PagesCardsPlugin.Card.Created', card.id],
				['DashboardModule.Tile.Created', kept.id],
			]);
		}, 15_000);

		// Renames a page and runs `meanwhile` right after the announcement read the page's tiles
		const renameWhileLoading = async (id: string, meanwhile: () => Promise<unknown>): Promise<void> => {
			const tiles = app.get(TilesService);
			const findAll = tiles.findAll.bind(tiles) as TilesService['findAll'];
			const loading = jest.spyOn(tiles, 'findAll');

			betweenReadAndWrite(() => {
				loading.mockImplementationOnce(async (...args) => {
					const found = await findAll(...args);

					await meanwhile();

					return found as never;
				});

				return Promise.resolve();
			});

			emitted.length = 0;

			await app.get(PagesService).update(id, { type: 'pages-tiles', title: 'Renamed' } as never);
		};

		it('announces no page with a child removed while its relations were loading', async () => {
			const page = await createPage('Loading fixture', 91);
			const removed = await addTile('page', page.id);
			const kept = await addTile('page', page.id);

			await renameWhileLoading(page.id, () => app.get(TilesService).remove(removed.id));

			expect(emitted.map(([name]) => name)).toEqual(['DashboardModule.Tile.Deleted', 'DashboardModule.Page.Updated']);
			expect(emitted[1][1].tiles.map(({ id }) => id)).toEqual([kept.id]);
		});

		it('announces a page although the children of another one keep changing', async () => {
			const page = await createPage('Quiet fixture', 94);
			const busy = await createPage('Busy fixture', 95);
			const tiles = app.get(TilesService);
			const findAll = tiles.findAll.bind(tiles) as TilesService['findAll'];

			emitted.length = 0;

			// Every load of relations meets a change of the other page
			const loading = jest.spyOn(tiles, 'findAll').mockImplementation(async (...args) => {
				const found = await findAll(...args);

				await addTile('page', busy.id);

				return found as never;
			});

			try {
				await app
					.get(PagesService)
					.reorder([page, busy].map(({ id, revision }) => ({ id, revision, order: 96 })) as never);
			} finally {
				loading.mockRestore();
			}

			const updated = emitted.filter(([name]) => name === 'DashboardModule.Page.Updated').map(([, { id }]) => id);

			expect(updated).toEqual([page.id]);

			// The busy one is announced once its children stop changing
			for (let i = 0; i < 100 && !emitted.some(([, { id }]) => id === busy.id); i++) {
				await new Promise((resolve) => setTimeout(resolve, 50));
			}

			expect(emitted.at(-1)).toMatchObject(['DashboardModule.Page.Updated', { id: busy.id }]);
		}, 15_000);

		it('holds only the events of the children of pages not announced yet', async () => {
			const other = await createPage('Announced fixture', 97);

			const late = holdLateAnnouncement();
			const created = await post({ type: 'pages-cards', title: 'Held', order: 98, cards: [] }).expect(201);
			const { id } = (created.body as { data: PageBody }).data;
			const { unannouncedCreations } = app.get<
				PagesService,
				{ unannouncedCreations: Map<string, { held: Map<string, unknown>; members: Map<string, unknown> }> }
			>(PagesService);
			const creation = unannouncedCreations.get(id);

			expect(late.retry).toBeDefined();

			const card = await app.get(CardsService).create({ page: id, title: 'Card', order: 1 } as never);
			const tileOfCard = await addTile('card', card.id);

			await addTile('page', other.id);

			expect([...creation.held.keys()]).toEqual([`card:${card.id}`, `tile:${tileOfCard.id}`]);

			// Removing the card drops its tile as well, which has no event of its own
			await app.get(CardsService).remove(card.id, id);

			expect(creation.held.size).toBe(0);
			expect([...creation.members.keys()]).toEqual([`page:${id}`]);

			await app.get(PagesService).remove(id);

			expect(unannouncedCreations.size).toBe(0);
		});

		it('drops the held events below a removed card also when its tile has none', async () => {
			const late = holdLateAnnouncement();
			const cards = [{ title: 'Nested', order: 1, tiles: [], data_source: [] }];
			const created = await post({ type: 'pages-cards', title: 'Nested', order: 99, cards }).expect(201);
			const { id } = (created.body as { data: PageBody }).data;
			const [card] = await app.get(CardsService).findAll(id);
			const { unannouncedCreations } = app.get<
				PagesService,
				{ unannouncedCreations: Map<string, { held: Map<string, unknown>; members: Map<string, unknown> }> }
			>(PagesService);
			const { held, members } = unannouncedCreations.get(id);
			const tileId = randomUUID();
			const sourceId = randomUUID();

			expect(members.get(`card:${card.id}`)).toBe(`page:${id}`);

			// A tile the page was created with: it is known, but no event of it was emitted
			members.set(`tile:${tileId}`, `card:${card.id}`);

			app
				.get(EventEmitter2)
				.emit('DashboardModule.DataSource.Created', { id: sourceId, parentType: 'tile', parentId: tileId });

			expect([...held.keys()]).toEqual([`datasource:${sourceId}`]);

			await app.get(CardsService).remove(card.id, id);

			expect(held.size).toBe(0);
			expect([...members.keys()]).toEqual([`page:${id}`]);

			emitted.length = 0;
			late.retry();

			await settled('DashboardModule.Page.Created');

			expect(emitted.map(([name]) => name)).toEqual(['DashboardModule.Page.Created']);
		}, 15_000);

		it('keeps the children of a page that takes the identifier of one whose removal is still queued', async () => {
			const service = app.get<PagesService, { enqueue: (task: () => Promise<void>) => Promise<void> }>(PagesService);
			const id = randomUUID();
			const data = { id, type: 'pages-tiles', order: 100 };

			await post({ ...data, title: 'Removed' }).expect(201);

			emitted.length = 0;

			let release: () => void;
			const blocked = service.enqueue(() => new Promise<void>((resolve) => (release = resolve)));
			const pages: PagesService = app.get(PagesService);
			const stored = async (title: string | null): Promise<void> => {
				const repository = app.get(DataSource).getRepository(PageEntity);

				for (let i = 0; i < 100 && ((await repository.findOneBy({ id }))?.title ?? null) !== title; i++) {
					await new Promise((resolve) => setTimeout(resolve, 20));
				}
			};

			// An update, the removal and the new page are all written while the queue is held up
			const updating = pages.update(id, { type: 'pages-tiles', title: 'Updated' } as never);
			await stored('Updated');
			const removing = pages.remove(id);
			await stored(null);
			const creating = pages.create({ ...data, title: 'Replacement' } as never);
			await stored('Replacement');

			const added = await addTile('page', id);

			emitted.length = 0;
			release();

			await Promise.all([blocked, updating, removing, creating]);

			expect(emitted.map(([name, payload]) => [name, payload.id])).toEqual([
				['DashboardModule.Page.Updated', id],
				['DashboardModule.Page.Deleted', id],
				['DashboardModule.Page.Created', id],
				['DashboardModule.Tile.Created', added.id],
			]);
		}, 15_000);

		it('ends the late announcement of a page whose removal is queued', async () => {
			const service = app.get<
				PagesService,
				{ enqueue: (task: () => Promise<void>) => Promise<void>; lateAnnouncements: Map<string, unknown> }
			>(PagesService);
			const late = holdLateAnnouncement();
			const created = await post({ type: 'pages-tiles', title: 'Never announced', order: 101 }).expect(201);
			const { id } = (created.body as { data: PageBody }).data;
			const pages: PagesService = app.get(PagesService);
			const findOne = pages.findOne.bind(pages) as PagesService['findOne'];
			const retried = jest.spyOn(pages, 'findOne');
			const removed = new Promise<void>((resolve) => {
				// The retry reads the page, and the removal commits before the retry goes on
				retried.mockImplementationOnce(async (pageId) => {
					const page = await findOne(pageId);

					void pages.remove(id).then(resolve);

					while (await app.get(DataSource).getRepository(PageEntity).existsBy({ id })) {
						await new Promise((next) => setTimeout(next, 20));
					}

					return page as never;
				});
			});

			emitted.length = 0;
			late.retry();

			await removed;

			expect(emitted.map(([name, payload]) => [name, payload.id])).toEqual([['DashboardModule.Page.Deleted', id]]);
			expect(service.lateAnnouncements.has(id)).toBe(false);
		}, 15_000);

		it('announces no page with children a reset deleted while its relations were loading', async () => {
			const page = await createPage('Reset fixture', 93);

			await addTile('page', page.id);

			// As the module reset does: the rows are deleted at once, with one event for all of them
			await renameWhileLoading(page.id, async () => {
				await app.get(DataSource).getRepository(TileEntity).delete({ parentId: page.id });

				app.get(EventEmitter2).emit('DashboardModule.Tile.Reset', null);
			});

			expect(emitted.map(([name]) => name)).toEqual(['DashboardModule.Tile.Reset', 'DashboardModule.Page.Updated']);
			expect(emitted[1][1].tiles).toEqual([]);
		});
	});
});
