import { validate } from 'class-validator';
import { randomUUID } from 'node:crypto';

import { toInstance } from '../../../common/utils/transform.utils';

import { REORDER_PAGES_MAX_ITEMS, ReorderPagesDto, ReqReorderPagesDto } from './reorder-pages.dto';

describe('ReorderPagesDto', () => {
	const items = (count: number) =>
		Array.from({ length: count }, (_, index) => ({ id: randomUUID(), order: index + 1, revision: 1 }));

	const errorsFor = async (count: number) => validate(toInstance(ReorderPagesDto, { items: items(count) }));

	it('takes more pages than the bulk cap of 500, up to its own cap', async () => {
		expect(await errorsFor(501)).toHaveLength(0);
		expect(await errorsFor(REORDER_PAGES_MAX_ITEMS)).toHaveLength(0);
	});

	it('refuses more pages than its cap', async () => {
		const errors = await errorsFor(REORDER_PAGES_MAX_ITEMS + 1);

		expect(errors.map((error) => error.property)).toEqual(['items']);
		expect(errors[0]?.constraints).toHaveProperty('arrayMaxSize');
	});

	it('refuses an array where the data or an item must be an object', async () => {
		expect(await validate(toInstance(ReqReorderPagesDto, { data: { items: items(1) } }))).toHaveLength(0);
		expect(await validate(toInstance(ReqReorderPagesDto, { data: [] }))).toHaveLength(1);
		expect(await validate(toInstance(ReqReorderPagesDto, { data: { items: [[]] } }))).toHaveLength(1);
	});

	it('validates the order and revision as sent, before implicit conversion', async () => {
		const errorsOf = async (item: object) =>
			validate(
				toInstance(
					ReqReorderPagesDto,
					{ data: { items: [{ ...items(1)[0], ...item }] } },
					{ enableImplicitConversion: true },
				),
			);

		expect(await errorsOf({ order: -1.5 })).toHaveLength(0);
		expect(await errorsOf({ order: true })).toHaveLength(1);
		expect(await errorsOf({ order: '5' })).toHaveLength(1);
		expect(await errorsOf({ revision: true })).toHaveLength(1);
		expect(await errorsOf({ revision: 1.5 })).toHaveLength(1);
	});
});
