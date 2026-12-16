/*
eslint-disable @typescript-eslint/no-unsafe-argument
*/
import { useContainer } from 'class-validator';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { AppModule } from '../src/app.module';
import { ValidationExceptionFactory } from '../src/common/validation/validation-exception-factory';
import { PagesService } from '../src/modules/dashboard/services/pages.service';
import { TilesService } from '../src/modules/dashboard/services/tiles.service';
import { CardsService } from '../src/plugins/pages-cards/services/cards.service';

describe('Dashboard nested children (e2e)', () => {
	let app: INestApplication;
	let token: string;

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
		await request(app.getHttpServer())
			.post('/modules/auth/auth/register')
			.send({ data: { username: 'nestedowner', password: 'securePassword123!', email: 'nestedowner@example.com' } })
			.expect(204);

		const login = await request(app.getHttpServer())
			.post('/modules/auth/auth/login')
			.send({ data: { username: 'nestedowner', password: 'securePassword123!' } })
			.expect(201);

		token = (login.body as { data: { access_token: string } }).data.access_token;
	}, 60_000);

	afterAll(async () => {
		await app.close();
	});

	const post = async (path: string, data: object): Promise<{ status: number; body: unknown }> => {
		const { status, body } = (await request(app.getHttpServer())
			.post(path)
			.set('Authorization', `Bearer ${token}`)
			.send({ data })) as { status: number; body: unknown };

		return { status, body };
	};

	const PAGES = '/modules/dashboard/pages';
	const TILES = '/modules/dashboard/tiles';
	const CARDS = '/plugins/pages-cards/cards';

	const tile = { type: 'tiles-time', row: 1, col: 1, row_span: 1, col_span: 1 };
	const card = { title: 'Card', order: 1 };
	const children = { tiles: [tile], data_source: [{ type: 'data-source-weather-current' }] };

	it.each([
		['a tiles page', 'tiles', PAGES, { type: 'pages-tiles', title: 'Tiles', order: 1, tiles: children.tiles }],
		[
			'a tiles page',
			'data_source',
			PAGES,
			{ type: 'pages-tiles', title: 'Tiles', order: 1, data_source: children.data_source },
		],
		[
			'a card of a cards page',
			'tiles',
			PAGES,
			{ type: 'pages-cards', title: 'Cards', order: 1, cards: [{ ...card, tiles: children.tiles }] },
		],
		[
			'a card of a cards page',
			'data_source',
			PAGES,
			{ type: 'pages-cards', title: 'Cards', order: 1, cards: [{ ...card, data_source: children.data_source }] },
		],
	])('refuses %s created with %s and saves nothing', async (_parent, field, path, data) => {
		const id = randomUUID();

		const { status, body } = await post(path, { ...data, id });

		expect(status).toBe(400);
		expect(JSON.stringify(body)).toContain(`Unexpected property '${field}' is not allowed.`);
		expect(await app.get(PagesService).findOne(id)).toBeNull();
	});

	it('refuses a card or a tile created with children and saves nothing', async () => {
		const id = randomUUID();

		const page = await post(PAGES, { id, type: 'pages-cards', title: 'Cards', order: 2, cards: [card] });

		// Cards are still created together with their page
		expect(page.status).toBe(201);

		const cards = await app.get(CardsService).findAll(id);

		expect(cards.map(({ title }) => title)).toEqual([card.title]);

		const parent = { type: 'card', id: cards[0].id };

		for (const [field, value] of Object.entries(children)) {
			const { status, body } = await post(CARDS, { ...card, page: id, [field]: value });

			expect(status).toBe(400);
			expect(JSON.stringify(body)).toContain(`Unexpected property '${field}' is not allowed.`);
		}

		const { status, body } = await post(TILES, { ...tile, parent, data_source: children.data_source });

		expect(status).toBe(400);
		expect(JSON.stringify(body)).toContain("Unexpected property 'data_source' is not allowed.");

		expect(await app.get(CardsService).findAll(id)).toHaveLength(1);
		expect(await app.get(TilesService).findAll({ parentType: 'card', parentId: cards[0].id })).toEqual([]);

		expect((await post(TILES, { ...tile, parent })).status).toBe(201);
	});
});
