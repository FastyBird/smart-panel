/*
eslint-disable @typescript-eslint/no-unsafe-argument
*/
import { useContainer } from 'class-validator';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { ValidationExceptionFactory } from '../src/common/validation/validation-exception-factory';
import { PageEntity } from '../src/modules/dashboard/entities/dashboard.entity';
import { PagesService } from '../src/modules/dashboard/services/pages.service';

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
});
