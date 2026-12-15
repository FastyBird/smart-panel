import { ref } from 'vue';

import { createPinia, setActivePinia } from 'pinia';

import { v4 as uuid } from 'uuid';
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IPlugin } from '../../../common';
import { DASHBOARD_MODULE_NAME } from '../dashboard.constants';
import { DashboardApiException } from '../dashboard.exceptions';

import { usePages } from './pages.store';
import type { IPage, IPagesSetActionPayload } from './pages.store.types';

const pageId = uuid();
const displayId = uuid();

const mockBackendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
	PATCH: vi.fn(),
	DELETE: vi.fn(),
};

const mockDataSourcesStore = {
	firstLoad: [],
	set: vi.fn(),
	unset: vi.fn(),
};

const mockTilesStore = {
	firstLoad: [],
	set: vi.fn(),
	unset: vi.fn(),
	findForParent: vi.fn((): { id: string }[] => []),
};

const mockGetStore = vi.fn((key: symbol) => {
	switch (key.description) {
		case 'FB-Module-Dashboard-DataSourcesStore':
			return mockDataSourcesStore;
		case 'FB-Module-Dashboard-TilesStore':
			return mockTilesStore;
		case 'FB-Module-Dashboard-PagesStore':
			return {
				firstLoad: [],
				set: vi.fn(),
				unset: vi.fn(),
			};
		default:
			throw new Error(`Unknown store key requested: ${key.description}`);
	}
});

const mockGetPlugins = vi.fn().mockReturnValue([
	{
		type: 'some-page',
		modules: [DASHBOARD_MODULE_NAME],
	} as IPlugin,
]);

vi.mock('../../../common', async () => {
	const utils = await vi.importActual('../../../common/utils/utils');
	const composables = await vi.importActual('../../../common/composables/composables');
	const services = await vi.importActual('../../../common/services/services');
	const store = await vi.importActual('../../../common/store/stores');
	const constants = await vi.importActual('../../../common/common.constants');

	return {
		...utils,
		...composables,
		...services,
		...store,
		...constants,
		useBackend: vi.fn(() => ({
			client: mockBackendClient,
		})),
		useLogger: vi.fn(() => ({
			error: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		})),
		getErrorReason: vi.fn(() => 'Some error'),
		injectStoresManager: vi.fn(() => ({
			getStore: mockGetStore,
		})),
		injectPluginsManager: vi.fn(() => ({
			getPlugins: mockGetPlugins,
		})),
	};
});

vi.mock('../../config', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../config')>()),
	useConfigPlugins: () => ({
		enabled: () => true,
		loaded: ref(true),
	}),
}));

describe('Pages Store', () => {
	let store: ReturnType<typeof usePages>;

	beforeEach(() => {
		setActivePinia(createPinia());

		store = usePages();

		vi.clearAllMocks();
	});

	it('should fetch pages', async () => {
		(mockBackendClient.GET as Mock).mockResolvedValue({
			data: {
				data: [
					{
						id: pageId,
						type: 'some-page',
						title: 'Page title',
						displays: [displayId],
						created_at: new Date().toISOString(),
						updated_at: new Date().toISOString(),
					},
				],
			},
		});

		const result = await store.fetch();

		expect(store.findAll()).toHaveLength(1);
		expect(result[0]?.id).toBe(pageId);
		expect(store.firstLoadFinished()).toBe(true);
		expect(store.findById(pageId)).not.toBeNull();
	});

	it('leaves the pages unloaded when a fetched page cannot be read', async () => {
		(mockBackendClient.GET as Mock).mockResolvedValue({
			data: {
				data: [
					{
						id: pageId,
						type: 'some-page',
						title: 'Page title',
						displays: [displayId],
						created_at: new Date().toISOString(),
						updated_at: new Date().toISOString(),
					},
				],
			},
		});

		await store.fetch();

		(mockBackendClient.GET as Mock).mockResolvedValue({
			data: { data: [{ id: pageId, type: 'some-page', title: 42 }] },
		});

		await expect(store.fetch()).rejects.toThrow();
		expect(store.firstLoadFinished()).toBe(false);
	});

	it('should throw when API fails to fetch', async () => {
		(mockBackendClient.GET as Mock).mockResolvedValue({
			error: new Error('API failed'),
			response: { status: 500 },
		});

		await expect(store.fetch()).rejects.toThrow(DashboardApiException);
	});

	it('should get page by id', async () => {
		const testPage = {
			id: pageId,
			type: 'some-page',
			title: 'Page title',
			displays: [displayId],
			created_at: new Date().toISOString(),
			updatedAt: null,
		};

		store.data[pageId] = testPage as unknown as IPage;

		const found = store.findById(pageId);
		expect(found).toEqual(testPage);
	});

	it('should set a page manually', () => {
		const dummy: IPagesSetActionPayload = {
			id: pageId,
			data: {
				type: 'some-page',
				title: 'Page title',
				order: 0,
				showTopBar: true,
				displays: [displayId],
				createdAt: new Date(),
			},
		};

		const page = store.set(dummy);

		expect(page.id).toBe(pageId);
		expect(store.findById(pageId)).toEqual(page);
	});

	it('should unset pages for a page', () => {
		const dummy: IPagesSetActionPayload = {
			id: pageId,
			data: {
				type: 'some-page',
				title: 'Page title',
				order: 0,
				showTopBar: true,
				displays: [displayId],
				createdAt: new Date(),
			},
		};

		const added = store.set(dummy);
		expect(store.data[pageId]).toEqual(added);

		store.unset({ id: pageId });

		expect(store.findAll()).toHaveLength(0);
	});

	describe('page events that arrive out of commit order', () => {
		const eventRes = (revision: number, title: string) => ({
			id: pageId,
			type: 'some-page',
			title,
			order: 1,
			revision,
			show_top_bar: true,
			displays: [displayId],
			created_at: new Date().toISOString(),
			updated_at: new Date().toISOString(),
		});

		it('does not bring back a removed page with an update event that arrives after its removal', () => {
			store.onEvent({ id: pageId, type: 'some-page', data: eventRes(1, 'Page title') });

			store.unset({ id: pageId });

			const applied = store.onEvent({ id: pageId, type: 'some-page', data: eventRes(2, 'Edited before removal'), update: true });

			expect(applied).toBeNull();
			expect(store.findById(pageId)).toBeNull();
		});

		it('still adds a page announced as created', () => {
			const applied = store.onEvent({ id: pageId, type: 'some-page', data: eventRes(1, 'Created elsewhere') });

			expect(applied?.id).toBe(pageId);
			expect(store.findById(pageId)?.title).toBe('Created elsewhere');
		});

		it('ignores an event carrying an older revision than the page holds', () => {
			store.onEvent({ id: pageId, type: 'some-page', data: eventRes(3, 'Newer edit'), update: true });

			const applied = store.onEvent({ id: pageId, type: 'some-page', data: eventRes(2, 'Older edit'), update: true });

			expect(applied).toBeNull();
			expect(store.findById(pageId)?.title).toBe('Newer edit');
			expect(store.findById(pageId)?.revision).toBe(3);
		});

		it('applies an event carrying a newer revision', () => {
			store.onEvent({ id: pageId, type: 'some-page', data: eventRes(2, 'First edit'), update: true });
			store.onEvent({ id: pageId, type: 'some-page', data: eventRes(3, 'Second edit'), update: true });

			expect(store.findById(pageId)?.title).toBe('Second edit');
			expect(store.findById(pageId)?.revision).toBe(3);
		});
	});

	describe('reorder', () => {
		const otherId = uuid();

		const pageRes = (id: string, order: number, revision: number, title = 'Page title') => ({
			id,
			type: 'some-page',
			title,
			order,
			revision,
			show_top_bar: true,
			displays: [],
			created_at: new Date().toISOString(),
			updated_at: new Date().toISOString(),
		});

		beforeEach(() => {
			store.set({
				id: pageId,
				data: { type: 'some-page', title: 'Stale title', order: 1, revision: 3, showTopBar: true, displays: [displayId], createdAt: new Date() },
			});
			store.set({
				id: otherId,
				data: { type: 'some-page', title: 'Other', order: 2, revision: 5, showTopBar: true, displays: [], createdAt: new Date() },
			});
		});

		it('saves the orders in one request with the revisions given, and takes the pages it answers', async () => {
			(mockBackendClient.POST as Mock).mockResolvedValue({
				data: { data: [pageRes(pageId, 2, 4, 'Title set by another client'), pageRes(otherId, 1, 6, 'Other')] },
			});

			const result = await store.reorder({
				items: [
					{ id: pageId, order: 2, revision: 3 },
					{ id: otherId, order: 1, revision: 5 },
				],
			});

			expect(mockBackendClient.POST).toHaveBeenCalledWith(expect.stringContaining('/pages/reorder'), {
				body: {
					data: {
						items: [
							{ id: pageId, order: 2, revision: 3 },
							{ id: otherId, order: 1, revision: 5 },
						],
					},
				},
			});
			expect(mockBackendClient.PATCH).not.toHaveBeenCalled();
			expect(result.map((page) => page.id)).toEqual([pageId, otherId]);
			expect(store.findById(pageId)).toMatchObject({ order: 2, revision: 4, title: 'Title set by another client' });
			expect(store.findById(otherId)).toMatchObject({ order: 1, revision: 6 });
		});

		it('shows the new orders while the request is on its way', async () => {
			let answer!: (value: unknown) => void;

			(mockBackendClient.POST as Mock).mockReturnValue(new Promise((resolve) => (answer = resolve)));

			const saving = store.reorder({ items: [{ id: pageId, order: 7, revision: 3 }] });

			expect(store.findById(pageId)?.order).toBe(7);
			expect(store.saving(pageId)).toBe(true);

			answer({ data: { data: [pageRes(pageId, 7, 4)] } });

			await saving;

			expect(store.saving(pageId)).toBe(false);
		});

		it('puts every page back and throws the conflict when the backend refuses a stale reorder', async () => {
			(mockBackendClient.POST as Mock).mockResolvedValue({
				error: { message: 'The page was changed' },
				response: { status: 409, headers: new Headers() },
			});

			const error = await store
				.reorder({
					items: [
						{ id: pageId, order: 2, revision: 3 },
						{ id: otherId, order: 1, revision: 4 },
					],
				})
				.catch((caught: unknown) => caught);

			expect(error).toBeInstanceOf(DashboardApiException);
			expect((error as DashboardApiException).code).toBe(409);
			expect(store.findById(pageId)?.order).toBe(1);
			expect(store.findById(otherId)?.order).toBe(2);
		});

		it('puts the pages back when the request itself throws', async () => {
			(mockBackendClient.POST as Mock).mockRejectedValue(new Error('offline'));

			await expect(store.reorder({ items: [{ id: pageId, order: 3, revision: 3 }] })).rejects.toThrow(DashboardApiException);

			expect(store.findById(pageId)?.order).toBe(1);
		});

		it('carries the Retry-After of a throttled reorder', async () => {
			(mockBackendClient.POST as Mock).mockResolvedValue({
				error: { message: 'Too many requests' },
				response: { status: 429, headers: new Headers({ 'Retry-After': '42' }) },
			});

			const error = await store.reorder({ items: [{ id: pageId, order: 3, revision: 3 }] }).catch((caught: unknown) => caught);

			expect((error as DashboardApiException).code).toBe(429);
			expect((error as DashboardApiException).retryAfterSeconds).toBe(42);
		});

		it('sends negative and fractional orders, as older installs may hold them', async () => {
			(mockBackendClient.POST as Mock).mockResolvedValue({ data: { data: [pageRes(pageId, -1, 4), pageRes(otherId, 2.5, 6)] } });

			await store.reorder({
				items: [
					{ id: pageId, order: -1, revision: 3 },
					{ id: otherId, order: 2.5, revision: 5 },
				],
			});

			expect(mockBackendClient.POST).toHaveBeenCalledWith(expect.any(String), {
				body: {
					data: {
						items: [
							{ id: pageId, order: -1, revision: 3 },
							{ id: otherId, order: 2.5, revision: 5 },
						],
					},
				},
			});
		});

		it('orders a draft only in the store', async () => {
			const draftId = uuid();

			await store.add({ id: draftId, draft: true, data: { type: 'some-page', title: 'Draft', order: 9 } });

			const result = await store.reorder({ items: [{ id: draftId, order: 4, revision: 1 }] });

			expect(mockBackendClient.POST).not.toHaveBeenCalled();
			expect(result[0]?.order).toBe(4);
			expect(store.findById(draftId)?.order).toBe(4);
		});

		it('puts a draft back with the other pages when the request fails', async () => {
			const draftId = uuid();

			await store.add({ id: draftId, draft: true, data: { type: 'some-page', title: 'Draft', order: 9 } });

			(mockBackendClient.POST as Mock).mockRejectedValue(new Error('offline'));

			await expect(
				store.reorder({
					items: [
						{ id: draftId, order: 1, revision: 1 },
						{ id: pageId, order: 9, revision: 3 },
					],
				})
			).rejects.toThrow(DashboardApiException);

			expect(store.findById(draftId)?.order).toBe(9);
			expect(store.findById(pageId)?.order).toBe(1);
		});

		it('keeps a draft changed while the request was on its way', async () => {
			const draftId = uuid();

			await store.add({ id: draftId, draft: true, data: { type: 'some-page', title: 'Draft', order: 9 } });

			let answer!: (value: unknown) => void;

			(mockBackendClient.POST as Mock).mockReturnValue(new Promise((resolve) => (answer = resolve)));

			const saving = store
				.reorder({
					items: [
						{ id: draftId, order: 1, revision: 1 },
						{ id: pageId, order: 9, revision: 3 },
					],
				})
				.catch((caught: unknown) => caught);

			store.set({ id: draftId, data: { ...store.findById(draftId)!, title: 'Draft renamed', order: 5 } });

			answer({ error: { message: 'The page was changed' }, response: { status: 409, headers: new Headers() } });

			await saving;

			expect(store.findById(draftId)).toMatchObject({ title: 'Draft renamed', order: 5 });
			expect(store.findById(pageId)?.order).toBe(1);
		});

		it('puts the pages back and throws an unknown result when the answer cannot be read', async () => {
			(mockBackendClient.POST as Mock).mockResolvedValue({
				data: { data: [pageRes(pageId, 2, 4), { ...pageRes(otherId, 1, 6), title: 42 }] },
			});

			const error = await store
				.reorder({
					items: [
						{ id: pageId, order: 2, revision: 3 },
						{ id: otherId, order: 1, revision: 5 },
					],
				})
				.catch((caught: unknown) => caught);

			expect(error).toBeInstanceOf(DashboardApiException);
			expect((error as DashboardApiException).code).toBeNull();
			expect(store.findById(pageId)).toMatchObject({ order: 1, revision: 3 });
			expect(store.findById(otherId)).toMatchObject({ order: 2, revision: 5 });
			expect(store.saving(pageId)).toBe(false);
		});

		it('refuses a page listed twice without sending anything', async () => {
			await expect(
				store.reorder({
					items: [
						{ id: pageId, order: 2, revision: 3 },
						{ id: pageId, order: 3, revision: 3 },
					],
				})
			).rejects.toThrow();

			expect(mockBackendClient.POST).not.toHaveBeenCalled();
			expect(store.findById(pageId)?.order).toBe(1);
		});
	});

	it('does not send the cached order on an edit that leaves the order out, so a reorder made elsewhere is kept', async () => {
		const now = new Date().toISOString();

		store.set({
			id: pageId,
			data: { type: 'some-page', title: 'Old title', order: 1, showTopBar: true, displays: [displayId], createdAt: new Date() },
		});

		(mockBackendClient.PATCH as Mock).mockResolvedValue({
			data: {
				data: {
					id: pageId,
					type: 'some-page',
					title: 'New title',
					order: 4,
					show_top_bar: true,
					displays: [displayId],
					created_at: now,
					updated_at: now,
				},
			},
		});

		await store.edit({ id: pageId, data: { type: 'some-page', title: 'New title', order: undefined } });

		const body = (mockBackendClient.PATCH as Mock).mock.calls[0]![1].body.data;

		expect(body).toMatchObject({ type: 'some-page', title: 'New title' });
		expect(body).not.toHaveProperty('order');
		expect(store.findById(pageId)?.order).toBe(4);
	});

	it('sends the order an edit gives', async () => {
		const now = new Date().toISOString();

		store.set({
			id: pageId,
			data: { type: 'some-page', title: 'Title', order: 1, showTopBar: true, displays: [displayId], createdAt: new Date() },
		});

		(mockBackendClient.PATCH as Mock).mockResolvedValue({
			data: {
				data: {
					id: pageId,
					type: 'some-page',
					title: 'Title',
					order: 3,
					show_top_bar: true,
					displays: [displayId],
					created_at: now,
					updated_at: now,
				},
			},
		});

		await store.edit({ id: pageId, data: { type: 'some-page', order: 3 } });

		expect((mockBackendClient.PATCH as Mock).mock.calls[0]![1].body.data).toMatchObject({ type: 'some-page', order: 3 });
	});

	describe('answers to a reorder that arrive after a newer page update', () => {
		const pageRes = (order: number, title = 'Page title') => ({
			id: pageId,
			type: 'some-page',
			title,
			order,
			show_top_bar: true,
			displays: [displayId],
			created_at: new Date().toISOString(),
		});

		const deferred = <T>() => {
			let resolve!: (value: T) => void;
			const promise = new Promise<T>((done) => {
				resolve = done;
			});

			return { promise, resolve };
		};

		beforeEach(() => {
			store.set({
				id: pageId,
				data: { type: 'some-page', title: 'Page title', order: 1, showTopBar: true, displays: [displayId], createdAt: new Date() },
			});
		});

		it('keeps a page event received while the order change was saving', async () => {
			const patch = deferred<unknown>();

			(mockBackendClient.POST as Mock).mockReturnValue(patch.promise);

			const saving = store.reorder({ items: [{ id: pageId, order: 2, revision: 1 }] });

			store.onEvent({ id: pageId, type: 'some-page', data: pageRes(9, 'Edited elsewhere') });

			patch.resolve({ data: { data: [pageRes(2)] } });

			await saving;

			expect(store.findById(pageId)?.order).toBe(9);
			expect(store.findById(pageId)?.title).toBe('Edited elsewhere');
		});

		it('takes the saved order over a late page event of a write from before the order change', async () => {
			const patch = deferred<unknown>();

			(mockBackendClient.POST as Mock).mockReturnValue(patch.promise);

			const saving = store.reorder({ items: [{ id: pageId, order: 2, revision: 3 }] });

			store.onEvent({ id: pageId, type: 'some-page', data: { ...pageRes(1), revision: 3 } });

			patch.resolve({ data: { data: [{ ...pageRes(2), revision: 4 }] } });

			expect((await saving)[0]?.order).toBe(2);
			expect(store.findById(pageId)?.order).toBe(2);
			expect(store.findById(pageId)?.revision).toBe(4);
		});

		it('keeps a page event newer than the saved order, and a local change made while it saves', async () => {
			const patch = deferred<unknown>();

			(mockBackendClient.POST as Mock).mockReturnValue(patch.promise);

			const saving = store.reorder({ items: [{ id: pageId, order: 2, revision: 3 }] });

			store.onEvent({ id: pageId, type: 'some-page', data: { ...pageRes(1), revision: 3 } });
			store.set({
				id: pageId,
				data: { type: 'some-page', title: 'Changed here', order: 1, showTopBar: true, displays: [displayId], createdAt: new Date() },
			});

			patch.resolve({ data: { data: [{ ...pageRes(2), revision: 4 }] } });
			await saving;

			expect(store.findById(pageId)?.title).toBe('Changed here');

			const second = deferred<unknown>();

			(mockBackendClient.POST as Mock).mockReturnValue(second.promise);

			const savingAgain = store.reorder({ items: [{ id: pageId, order: 2, revision: 4 }] });

			store.onEvent({ id: pageId, type: 'some-page', data: { ...pageRes(9), revision: 6 } });
			second.resolve({ data: { data: [{ ...pageRes(2), revision: 5 }] } });
			await savingAgain;

			expect(store.findById(pageId)?.order).toBe(9);
		});

		it('keeps the saved order when a page read sent before the order change answers while it saves', async () => {
			const earlierRead = deferred<unknown>();
			const patch = deferred<unknown>();

			(mockBackendClient.GET as Mock).mockReturnValue(earlierRead.promise);
			(mockBackendClient.POST as Mock).mockReturnValue(patch.promise);

			const reading = store.get({ id: pageId });

			const saving = store.reorder({ items: [{ id: pageId, order: 2, revision: 1 }] });

			earlierRead.resolve({ data: { data: pageRes(1) } });

			await reading;

			expect(store.findById(pageId)?.order).toBe(2);

			patch.resolve({ data: { data: [pageRes(2)] } });

			expect((await saving)[0]?.order).toBe(2);
			expect(store.findById(pageId)?.order).toBe(2);
		});

		it('keeps the saved order when a list read sent before the order change answers while it saves', async () => {
			const earlierList = deferred<unknown>();
			const patch = deferred<unknown>();

			(mockBackendClient.GET as Mock).mockReturnValue(earlierList.promise);
			(mockBackendClient.POST as Mock).mockReturnValue(patch.promise);

			const listing = store.fetch();

			const saving = store.reorder({ items: [{ id: pageId, order: 2, revision: 1 }] });

			earlierList.resolve({ data: { data: [pageRes(1)] } });

			await listing;

			expect(store.findById(pageId)?.order).toBe(2);

			patch.resolve({ data: { data: [pageRes(2)] } });

			expect((await saving)[0]?.order).toBe(2);
			expect(store.findById(pageId)?.order).toBe(2);
		});

		it('keeps a page event over a read sent before it, and takes a read sent after it', async () => {
			const earlierRead = deferred<unknown>();

			(mockBackendClient.GET as Mock).mockReturnValueOnce(earlierRead.promise);

			const reading = store.get({ id: pageId });

			store.onEvent({ id: pageId, type: 'some-page', data: pageRes(9, 'Edited elsewhere') });

			earlierRead.resolve({ data: { data: pageRes(1) } });

			await reading;

			expect(store.findById(pageId)?.title).toBe('Edited elsewhere');

			(mockBackendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [pageRes(4, 'Reloaded')] } });

			await store.fetch();

			expect(store.findById(pageId)?.order).toBe(4);
			expect(store.findById(pageId)?.title).toBe('Reloaded');
		});

		it('keeps a page created while a list read was on its way that the list does not hold', async () => {
			const earlierList = deferred<unknown>();
			const otherId = uuid();

			(mockBackendClient.GET as Mock).mockReturnValue(earlierList.promise);

			const listing = store.fetch();

			store.onEvent({ id: otherId, type: 'some-page', data: { ...pageRes(5, 'Created elsewhere'), id: otherId } });

			earlierList.resolve({ data: { data: [pageRes(1)] } });

			await listing;

			expect(store.findById(otherId)?.title).toBe('Created elsewhere');
		});

		it('sends a fresh list read of its own rather than sharing one already on its way', async () => {
			const earlierList = deferred<unknown>();

			(mockBackendClient.GET as Mock).mockReturnValueOnce(earlierList.promise).mockResolvedValueOnce({ data: { data: [pageRes(3, 'Fresh')] } });

			const listing = store.fetch();

			expect(store.fetch()).toStrictEqual(expect.any(Promise));

			const fresh = store.fetch({ fresh: true });

			earlierList.resolve({ data: { data: [pageRes(1)] } });

			await listing;
			await fresh;

			expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
			expect(store.findById(pageId)?.title).toBe('Fresh');
		});

		it('restores a page whose removal failed with a read of its own, not a read sent before the removal', async () => {
			const earlierRead = deferred<unknown>();

			(mockBackendClient.GET as Mock).mockReturnValueOnce(earlierRead.promise).mockResolvedValueOnce({ data: { data: pageRes(1) } });
			(mockBackendClient.DELETE as Mock).mockResolvedValue({ error: { message: 'nope' }, response: { status: 500 } });

			const reading = store.get({ id: pageId });

			const removing = store.remove({ id: pageId }).catch((caught: unknown) => caught);

			await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

			expect(await removing).toBeInstanceOf(DashboardApiException);
			expect(store.findById(pageId)?.order).toBe(1);

			earlierRead.resolve({ data: { data: pageRes(1) } });

			await reading;

			expect(store.findById(pageId)).not.toBeNull();
		});

		it('takes a page read once a list read sent after it failed on a malformed page', async () => {
			const earlierRead = deferred<unknown>();

			(mockBackendClient.GET as Mock)
				.mockReturnValueOnce(earlierRead.promise)
				.mockResolvedValueOnce({ data: { data: [pageRes(5, 'Listed'), { id: uuid(), type: 'some-page', title: 42 }] } });

			const reading = store.get({ id: pageId });

			await expect(store.fetch()).rejects.toThrow();

			earlierRead.resolve({ data: { data: pageRes(3, 'Read') } });

			await reading;

			expect(store.findById(pageId)?.title).toBe('Read');
			expect(store.findById(pageId)?.order).toBe(3);
		});

		it('does not bring back a page removed while its order was saving', async () => {
			const patch = deferred<unknown>();

			(mockBackendClient.POST as Mock).mockReturnValue(patch.promise);

			const saving = store.reorder({ items: [{ id: pageId, order: 2, revision: 1 }] });

			store.unset({ id: pageId });

			patch.resolve({ data: { data: [pageRes(2)] } });

			expect(await saving).toEqual([]);
			expect(store.findById(pageId)).toBeNull();
		});

		it('does not bring back a page a newer list no longer has when an older page read answers', async () => {
			const cachedRead = deferred<unknown>();
			const uncachedRead = deferred<unknown>();
			const uncachedId = uuid();

			(mockBackendClient.GET as Mock)
				.mockReturnValueOnce(cachedRead.promise)
				.mockReturnValueOnce(uncachedRead.promise)
				.mockResolvedValueOnce({ data: { data: [] } });

			const readingCached = store.get({ id: pageId });
			const readingUncached = store.get({ id: uncachedId });

			await store.fetch();

			expect(store.findById(pageId)).toBeNull();

			cachedRead.resolve({ data: { data: pageRes(1) } });
			uncachedRead.resolve({ data: { data: { ...pageRes(2, 'Removed elsewhere'), id: uncachedId } } });

			await readingCached;
			await readingUncached;

			expect(store.findById(pageId)).toBeNull();
			expect(store.findById(uncachedId)).toBeNull();
		});

		it('keeps a page event received while an edit was saving over the edit answer', async () => {
			const patch = deferred<unknown>();

			(mockBackendClient.PATCH as Mock).mockReturnValue(patch.promise);

			const editing = store.edit({ id: pageId, data: { type: 'some-page', title: 'New title' } });

			store.onEvent({ id: pageId, type: 'some-page', data: pageRes(9, 'Reordered elsewhere') });

			patch.resolve({ data: { data: pageRes(1, 'New title') } });

			expect((await editing).order).toBe(9);
			expect(store.findById(pageId)?.order).toBe(9);
			expect(store.findById(pageId)?.title).toBe('Reordered elsewhere');
		});

		it('refreshes a failed edit with a read of its own, not a read sent before the edit', async () => {
			const earlierRead = deferred<unknown>();

			(mockBackendClient.GET as Mock).mockReturnValueOnce(earlierRead.promise).mockResolvedValueOnce({ data: { data: pageRes(1, 'Page title') } });
			(mockBackendClient.PATCH as Mock).mockResolvedValue({ error: { message: 'nope' }, response: { status: 500 } });

			const reading = store.get({ id: pageId });

			const editing = store.edit({ id: pageId, data: { type: 'some-page', title: 'Rejected title' } }).catch((caught: unknown) => caught);

			await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

			expect(await editing).toBeInstanceOf(DashboardApiException);
			expect(store.findById(pageId)?.title).toBe('Page title');

			earlierRead.resolve({ data: { data: pageRes(1, 'Page title') } });

			await reading;
		});
	});

	describe('a page found gone drops its tiles and data sources', () => {
		it('purges the relations of a page a list no longer has', async () => {
			const tileId = uuid();

			store.set({
				id: pageId,
				data: { type: 'some-page', title: 'Page title', order: 1, showTopBar: true, displays: [displayId], createdAt: new Date() },
			});

			mockTilesStore.findForParent.mockReturnValue([{ id: tileId }]);
			(mockBackendClient.GET as Mock).mockResolvedValue({ data: { data: [] } });

			await store.fetch();

			expect(store.findById(pageId)).toBeNull();
			expect(mockDataSourcesStore.unset).toHaveBeenCalledWith({ parent: { type: 'page', id: pageId } });
			expect(mockDataSourcesStore.unset).toHaveBeenCalledWith({ parent: { type: 'tile', id: tileId } });
			expect(mockTilesStore.unset).toHaveBeenCalledWith({ parent: { type: 'page', id: pageId } });
		});
	});

	describe('a create whose request never got an answer', () => {
		const createdRes = () => ({
			id: pageId,
			type: 'some-page',
			title: 'New page',
			order: 1,
			show_top_bar: true,
			displays: [],
			created_at: new Date().toISOString(),
		});

		const create = () => store.add({ id: pageId, draft: false, data: { type: 'some-page', title: 'New page', order: 1 } as never });

		it('keeps the page when a fresh read finds the backend created it', async () => {
			(mockBackendClient.POST as Mock).mockRejectedValue(new Error('offline'));
			(mockBackendClient.GET as Mock).mockResolvedValue({ data: { data: createdRes() } });

			const created = await create();

			expect(created.id).toBe(pageId);
			expect(store.findById(pageId)).not.toBeNull();
		});

		it('drops the page when a fresh read answers 404', async () => {
			(mockBackendClient.POST as Mock).mockRejectedValue(new Error('offline'));
			(mockBackendClient.GET as Mock).mockResolvedValue({ data: undefined, error: { message: 'missing' }, response: { status: 404 } });

			await expect(create()).rejects.toThrow(DashboardApiException);

			expect(store.findById(pageId)).toBeNull();
		});

		it('drops the page when the fresh read fails too', async () => {
			(mockBackendClient.POST as Mock).mockRejectedValue(new Error('offline'));
			(mockBackendClient.GET as Mock).mockRejectedValue(new Error('still offline'));

			await expect(create()).rejects.toThrow(DashboardApiException);

			expect(store.findById(pageId)).toBeNull();
		});

		it('keeps the page an event wrote while the fresh read was failing', async () => {
			(mockBackendClient.POST as Mock).mockRejectedValue(new Error('offline'));
			(mockBackendClient.GET as Mock).mockImplementation(async () => {
				store.onEvent({ id: pageId, type: 'some-page', data: { ...createdRes(), title: 'From event' } });

				throw new Error('still offline');
			});

			await expect(create()).rejects.toThrow(DashboardApiException);

			expect(store.findById(pageId)?.title).toBe('From event');
		});
	});

	describe('a throttled request carries its Retry-After', () => {
		const throttled = {
			data: undefined,
			error: { message: 'Too many requests' },
			response: { status: 429, headers: new Headers({ 'Retry-After': '42' }) },
		};

		const expectThrottled = (error: unknown): void => {
			expect(error).toBeInstanceOf(DashboardApiException);
			expect((error as DashboardApiException).code).toBe(429);
			expect((error as DashboardApiException).retryAfterSeconds).toBe(42);
		};

		const seed = (): void => {
			store.set({
				id: pageId,
				data: { type: 'some-page', title: 'Page title', order: 1, showTopBar: true, displays: [displayId], createdAt: new Date() },
			});
		};

		it('on a list read', async () => {
			(mockBackendClient.GET as Mock).mockResolvedValue(throttled);

			expectThrottled(await store.fetch().catch((caught: unknown) => caught));
		});

		it('on a page read', async () => {
			(mockBackendClient.GET as Mock).mockResolvedValue(throttled);

			expectThrottled(await store.get({ id: pageId }).catch((caught: unknown) => caught));
		});

		it('on a create', async () => {
			(mockBackendClient.POST as Mock).mockResolvedValue(throttled);

			expectThrottled(
				await store
					.add({ id: pageId, draft: false, data: { type: 'some-page', title: 'New page', order: 1 } as never })
					.catch((caught: unknown) => caught)
			);
		});

		it('on an edit', async () => {
			seed();

			(mockBackendClient.PATCH as Mock).mockResolvedValue(throttled);
			(mockBackendClient.GET as Mock).mockResolvedValue(throttled);

			expectThrottled(await store.edit({ id: pageId, data: { type: 'some-page', title: 'New title' } }).catch((caught: unknown) => caught));
		});

		it('on a save', async () => {
			seed();

			(mockBackendClient.POST as Mock).mockResolvedValue(throttled);

			expectThrottled(await store.save({ id: pageId }).catch((caught: unknown) => caught));
		});

		it('on a removal', async () => {
			seed();

			(mockBackendClient.DELETE as Mock).mockResolvedValue(throttled);
			(mockBackendClient.GET as Mock).mockResolvedValue(throttled);

			expectThrottled(await store.remove({ id: pageId }).catch((caught: unknown) => caught));
		});

		it('on a bulk removal', async () => {
			seed();

			(mockBackendClient.POST as Mock).mockResolvedValue(throttled);

			expectThrottled(await store.bulkRemove({ ids: [pageId] }).catch((caught: unknown) => caught));
		});
	});
});
