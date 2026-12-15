import { ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { isUndefined, omit, omitBy } from 'lodash';

import { MODULES_PREFIX } from '../../../app.constants';
import { createRecordOrder, getErrorReason, injectStoresManager, markFirstLoad, uniqueIds, useBackend, useLogger } from '../../../common';
import type {
	DashboardModuleCreatePageOperation,
	DashboardModuleCreatePagesReorderOperation,
	DashboardModuleDeletePageOperation,
	DashboardModuleGetPageOperation,
	DashboardModuleGetPagesOperation,
	DashboardModuleUpdatePageOperation,
} from '../../../openapi.constants';
import { useDataSourcesPlugins } from '../composables/useDataSourcesPlugins';
import { usePagesPlugins } from '../composables/usePagesPlugins';
import { useTilesPlugins } from '../composables/useTilesPlugins';
import { DASHBOARD_MODULE_PREFIX } from '../dashboard.constants';
import { DashboardApiException, DashboardException, DashboardValidationException } from '../dashboard.exceptions';

import { DataSourceSchema } from './data-sources.store.schemas';
import type { IDataSourceRes } from './data-sources.store.types';
import { transformDataSourceResponse } from './data-sources.transformers';
import { dataSourcesStoreKey, tilesStoreKey } from './keys';
import {
	PageCreateReqSchema,
	PageSchema,
	PageUpdateReqSchema,
	PagesAddActionPayloadSchema,
	PagesBulkResultSchema,
	PagesEditActionPayloadSchema,
	PagesReorderActionPayloadSchema,
} from './pages.store.schemas';
import type {
	IPage,
	IPageCreateReq,
	IPageRes,
	IPageUpdateReq,
	IPagesAddActionPayload,
	IPagesBulkRemoveActionPayload,
	IPagesBulkResult,
	IPagesEditActionPayload,
	IPagesFetchActionPayload,
	IPagesGetActionPayload,
	IPagesOnEventActionPayload,
	IPagesRemoveActionPayload,
	IPagesReorderActionPayload,
	IPagesSaveActionPayload,
	IPagesSetActionPayload,
	IPagesStateSemaphore,
	IPagesStoreActions,
	IPagesStoreState,
	IPagesUnsetActionPayload,
	PagesStoreSetup,
} from './pages.store.types';
import { transformPageCreateRequest, transformPageResponse, transformPageUpdateRequest } from './pages.transformers';
import { TileSchema } from './tiles.store.schemas';
import type { ITileRes } from './tiles.store.types';
import { transformTileResponse } from './tiles.transformers';

const defaultSemaphore: IPagesStateSemaphore = {
	fetching: {
		items: false,
		item: [],
	},
	creating: [],
	updating: [],
	deleting: [],
};

export const usePages = defineStore<'dashboard_module-pages', PagesStoreSetup>('dashboard_module-pages', (): PagesStoreSetup => {
	const backend = useBackend();
	const logger = useLogger();

	const { getElement: getPluginElement } = usePagesPlugins();
	const { getElement: getTilePluginElement } = useTilesPlugins();
	const { getElement: getDataSourcePluginElement } = useDataSourcesPlugins();

	const storesManager = injectStoresManager();

	const semaphore = ref<IPagesStateSemaphore>(defaultSemaphore);

	const firstLoad = ref<boolean>(false);

	const data = ref<{ [key: IPage['id']]: IPage }>({});

	const firstLoadFinished = (): boolean => firstLoad.value;

	const getting = (id: IPage['id']): boolean => semaphore.value.fetching.item.includes(id);

	const fetching = (): boolean => semaphore.value.fetching.items;

	const findAll = (): IPage[] => Object.values(data.value);

	const findById = (id: IPage['id']): IPage | null => data.value[id] ?? null;

	const pendingGetPromises: Record<string, Promise<IPage>> = {};

	const pendingFetchPromises: Record<string, Promise<IPage[]>> = {};

	/*
	 * Orders every write and read of a page (see createRecordOrder). A local change or a page event is a write when it
	 * is applied; a create, edit, order change or removal is a write request from when it is sent until it settles, and
	 * its response is applied only when nothing touched the page after it was sent. A read is applied to a page only
	 * when nothing touched the page after the read was sent, and a list records which pages it returned, so an older
	 * read of a single page can never bring back a page the list no longer has. The read after a failed write is always
	 * a request of its own, sent once the write settled, so it is newer than the failed change.
	 */
	const order = createRecordOrder<IPage['id']>();

	// The pages exactly as a page event left them: any other write replaces the object, and it is no longer in here
	const fromEvents = new WeakSet<IPage>();

	// Whether a create, edit, order change or removal of the page is on its way, the read after a failure included: until
	// it ends the store may show the page as this client changed it, not as the backend holds it
	const saving = (id: IPage['id']): boolean =>
		semaphore.value.creating.includes(id) || semaphore.value.updating.includes(id) || semaphore.value.deleting.includes(id);

	/*
	 * The backend announces a saved page only after loading its relations, so events can arrive out of the order their
	 * writes were committed in: an update can come after the page's removal, or after a newer update. An update event
	 * for a page the store saw removed is ignored (the removal is its tombstone: page ids are never reused), and so is
	 * any event carrying an older revision than the page holds. Returns null for an ignored event.
	 */
	const onEvent = (payload: IPagesOnEventActionPayload): IPage | null => {
		if (payload.update === true && !(payload.id in data.value) && order.removedSince(payload.id, 0)) {
			logger.log(`Ignoring an update event of the removed page ${payload.id}`);

			return null;
		}

		const stored = data.value[payload.id];
		const revision = payload.data.revision;

		if (stored !== undefined && typeof revision === 'number' && revision < stored.revision) {
			logger.log(`Ignoring an event of the page ${payload.id} with the older revision ${revision}`);

			return null;
		}

		const element = getPluginElement(payload.type);

		const page = set({
			id: payload.id,
			data: transformPageResponse(payload.data as IPageRes, element?.schemas?.pageSchema || PageSchema),
		});

		fromEvents.add(data.value[page.id]!);

		return page;
	};

	const set = (payload: IPagesSetActionPayload): IPage => {
		const page = store(payload);

		order.write(page.id);

		return page;
	};

	const store = (payload: IPagesSetActionPayload): IPage => {
		const element = getPluginElement(payload.data.type);

		if (payload.id && data.value && payload.id in data.value) {
			const parsed = (element?.schemas?.pageSchema || PageSchema).safeParse({ ...data.value[payload.id], ...payload.data });

			if (!parsed.success) {
				logger.error('Schema validation failed with:', parsed.error);

				throw new DashboardValidationException('Failed to insert page.');
			}

			return (data.value[parsed.data.id] = parsed.data);
		}

		const parsed = (element?.schemas?.pageSchema || PageSchema).safeParse({ ...payload.data, id: payload.id });

		if (!parsed.success) {
			logger.error('Schema validation failed with:', parsed.error);

			throw new DashboardValidationException('Failed to insert page.');
		}

		data.value = data.value ?? {};

		return (data.value[parsed.data.id] = parsed.data);
	};

	const unset = (payload: IPagesUnsetActionPayload): void => {
		if (!data.value) {
			return;
		}

		delete data.value[payload.id];
		order.remove(payload.id);

		return;
	};

	// Put a page the backend answered into the store, with the data sources and tiles the answer carries
	const applyPage = (page: IPage, res: object): void => {
		data.value[page.id] = page;

		if ('data_source' in res && Array.isArray(res.data_source)) {
			insertDataSourceRelations(page, res.data_source);
		}

		if ('tiles' in res && Array.isArray(res.tiles)) {
			insertTilesRelations(page, res.tiles);
		}
	};

	// The page is gone (removed here or elsewhere): drop it with the tiles and data sources that hang off it. Every path
	// that finds a page gone goes through here, so none leaves its relations behind
	const drop = (id: IPage['id']): void => {
		delete data.value[id];

		purgeLocally(id);
	};

	// The error of a request the backend refused, with its status and, on throttling, the Retry-After that tells the
	// caller's retry how long to wait
	const apiFailure = (reason: string, response: Response): DashboardApiException =>
		new DashboardApiException(reason, response.status, null, response.headers?.get('Retry-After') ?? null);

	/*
	 * One GET of a page, never shared with another. Its answer is applied only when nothing touched the page since it
	 * was sent (see `order`); the page read is returned either way. With `dropMissing`, a 404 drops the page under the
	 * same rule.
	 */
	const read = async (id: IPage['id'], options: { dropMissing?: boolean } = {}): Promise<IPage> => {
		const mark = order.mark();

		const {
			data: responseData,
			error,
			response,
		} = await backend.client.GET(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages/{id}`, {
			params: {
				path: { id },
			},
		});

		if (typeof responseData !== 'undefined') {
			const element = getPluginElement(responseData.data.type);

			const transformed = transformPageResponse(responseData.data, element?.schemas?.pageSchema || PageSchema);

			if (order.read(transformed.id, mark)) {
				applyPage(transformed, responseData.data);
			}

			return transformed;
		}

		if (options.dropMissing && response.status === 404 && order.read(id, mark, true)) {
			drop(id);
		}

		let errorReason: string | null = 'Failed to fetch page.';

		if (error) {
			errorReason = getErrorReason<DashboardModuleGetPageOperation>(error, errorReason);
		}

		throw apiFailure(errorReason, response);
	};

	// Read back a page whose removal the backend confirmed but a write made during the request kept (an event updating
	// it before the backend removed it): a 404 drops it, a page really there (recreated) stays, a failed read keeps it
	const confirmRemoved = async (id: IPage['id']): Promise<void> => {
		try {
			await read(id, { dropMissing: true });
		} catch {
			// Dropped when missing; any other failure keeps the cached page
		}
	};

	const get = async (payload: IPagesGetActionPayload): Promise<IPage> => {
		const existingPromise = pendingGetPromises[payload.id];
		if (existingPromise) {
			return existingPromise;
		}

		const getPromise = (async (): Promise<IPage> => {
			if (semaphore.value.fetching.item.includes(payload.id)) {
				throw new DashboardApiException('Already fetching page.');
			}

			semaphore.value.fetching.item.push(payload.id);

			try {
				return await read(payload.id);
			} finally {
				semaphore.value.fetching.item = semaphore.value.fetching.item.filter((item) => item !== payload.id);
			}
		})();

		pendingGetPromises[payload.id] = getPromise;

		try {
			return await getPromise;
		} finally {
			delete pendingGetPromises[payload.id];
		}
	};

	// The mark the list read on its way was sent with
	let pendingFetchSent = 0;

	/*
	 * Read every page. A list read already on its way is shared, unless `fresh` asks for one sent after this call: the
	 * one on its way is then waited out and a new one sent (or shared, when another caller sent it after this call).
	 * Every page of the answer is read before any is applied, so a page the store cannot read fails the whole list and
	 * leaves the store as it was. Then each page is taken, and each page the answer does not list is dropped, only when
	 * nothing touched it after the read was sent (see `order`): a page changed or created since keeps what it holds, and
	 * a draft lives only here. The pages the list returned are recorded, so a read of a single page sent before the list
	 * cannot bring back a page it no longer has.
	 */
	const fetch = async (payload?: IPagesFetchActionPayload): Promise<IPage[]> => {
		if (payload?.fresh) {
			const calledAt = order.mark();

			for (;;) {
				const pending = pendingFetchPromises['all'];

				if (pending === undefined) {
					break;
				}

				if (pendingFetchSent > calledAt) {
					return pending;
				}

				await pending.catch((): void => undefined);

				if (pendingFetchPromises['all'] === pending) {
					break;
				}
			}
		} else if ('all' in pendingFetchPromises) {
			return pendingFetchPromises['all'];
		}

		const fetchPromise = (async (): Promise<IPage[]> => {
			if (semaphore.value.fetching.items) {
				throw new DashboardApiException('Already fetching pages.');
			}

			semaphore.value.fetching.items = true;

			firstLoad.value = false;

			const mark = order.mark();

			pendingFetchSent = mark;

			try {
				const { data: responseData, error, response } = await backend.client.GET(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages`);

				if (typeof responseData !== 'undefined') {
					const pages = responseData.data.map((res) => {
						const element = getPluginElement(res.type);

						return { res, page: transformPageResponse(res, element?.schemas?.pageSchema || PageSchema) };
					});

					const returned = new Set<IPage['id']>(pages.map(({ page }) => page.id));

					for (const { res, page } of pages) {
						if (order.read(page.id, mark)) {
							applyPage(page, res);
						}
					}

					for (const [id, known] of Object.entries(data.value)) {
						if (!returned.has(id) && !known.draft && order.read(id, mark, true)) {
							drop(id);
						}
					}

					order.collection(mark, returned);

					// Only once every page was read: a page that fails to read leaves the list unloaded, not stale
					firstLoad.value = true;

					return Object.values(data.value);
				}

				let errorReason: string | null = 'Failed to fetch pages.';

				if (error) {
					errorReason = getErrorReason<DashboardModuleGetPagesOperation>(error, errorReason);
				}

				throw apiFailure(errorReason, response);
			} finally {
				semaphore.value.fetching.items = false;
			}
		})();

		pendingFetchPromises['all'] = fetchPromise;

		try {
			return await fetchPromise;
		} finally {
			if (pendingFetchPromises['all'] === fetchPromise) {
				delete pendingFetchPromises['all'];
			}
		}
	};

	const add = async (payload: IPagesAddActionPayload): Promise<IPage> => {
		const parsedPayload = PagesAddActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new DashboardValidationException('Failed to add page.');
		}

		const element = getPluginElement(payload.data.type);

		const parsedNewItem = (element?.schemas?.pageSchema || PageSchema).safeParse({
			...payload.data,
			id: parsedPayload.data.id,
			draft: parsedPayload.data.draft,
			createdAt: new Date(),
		});

		if (!parsedNewItem.success) {
			logger.error('Schema validation failed with:', parsedNewItem.error);

			throw new DashboardValidationException('Failed to add page.');
		}

		const id = parsedNewItem.data.id;

		data.value[id] = parsedNewItem.data;

		if (parsedNewItem.data.draft) {
			order.write(id);

			return parsedNewItem.data;
		}

		semaphore.value.creating.push(id);

		const mark = order.begin(id);

		let settled = false;

		try {
			let failure: DashboardApiException;

			try {
				const {
					data: responseData,
					error,
					response,
				} = await backend.client.POST(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages`, {
					body: {
						data: transformPageCreateRequest<IPageCreateReq>(parsedNewItem.data, element?.schemas?.pageCreateReqSchema || PageCreateReqSchema),
					},
				});

				if (typeof responseData !== 'undefined' && responseData.data.id === payload.id) {
					const transformed = transformPageResponse(responseData.data, element?.schemas?.pageSchema || PageSchema);

					// An event written after the request was sent is newer than this answer
					if (order.result(transformed.id, mark)) {
						applyPage(transformed, responseData.data);
					}

					return data.value[transformed.id] ?? transformed;
				}

				// Record could not be created on api, we have to remove it from a database
				if (order.result(id, mark, true)) {
					drop(id);
				}

				let errorReason: string | null = 'Failed to create page.';

				if (error) {
					errorReason = getErrorReason<DashboardModuleCreatePageOperation>(error, errorReason);
				}

				throw apiFailure(errorReason, response);
			} catch (e) {
				if (e instanceof DashboardException) {
					throw e;
				}

				// The request never got an answer (network error): the page may have been created or not
				failure = new DashboardApiException('Failed to create page.', null, e as Error);
			}

			// Settle first, so a fresh read of the backend is newer than the create and decides it, while a write made
			// during that read still wins over it: a page the backend holds is kept (the create went through), a 404
			// drops it
			order.settle(id);
			settled = true;

			try {
				const created = await read(id, { dropMissing: true });

				return data.value[id] ?? created;
			} catch (refreshError: unknown) {
				logger.error('Failed to refresh page after a failed create:', refreshError);

				// Neither confirmed nor read back: the page was never seen on the backend, so it is dropped, unless the read
				// dropped it already or an event wrote it meanwhile
				if (id in data.value && order.result(id, mark, true)) {
					drop(id);
				}
			}

			throw failure;
		} finally {
			if (!settled) {
				order.settle(id);
			}

			semaphore.value.creating = semaphore.value.creating.filter((item) => item !== id);
		}
	};

	const edit = async (payload: IPagesEditActionPayload): Promise<IPage> => {
		if (semaphore.value.updating.includes(payload.id)) {
			throw new DashboardException('Page is already being updated.');
		}

		const previous = data.value[payload.id];

		if (previous === undefined) {
			throw new DashboardException('Failed to get page data to update.');
		}

		const parsedPayload = PagesEditActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new DashboardValidationException('Failed to edit page.');
		}

		const element = getPluginElement(payload.data.type);

		const parsedEditedItem = (element?.schemas?.pageSchema || PageSchema).safeParse({
			...previous,
			...omitBy(payload.data, isUndefined),
		});

		if (!parsedEditedItem.success) {
			logger.error('Schema validation failed with:', parsedEditedItem.error);

			throw new DashboardValidationException('Failed to edit page.');
		}

		data.value[parsedEditedItem.data.id] = parsedEditedItem.data;

		if (parsedEditedItem.data.draft) {
			order.write(payload.id);

			return parsedEditedItem.data;
		}

		semaphore.value.updating.push(payload.id);

		const mark = order.begin(payload.id);

		let settled = false;

		try {
			let failure: DashboardApiException;

			try {
				const {
					data: responseData,
					error,
					response,
				} = await backend.client.PATCH(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages/{id}`, {
					params: {
						path: {
							id: payload.id,
						},
					},
					body: {
						data: transformPageUpdateRequest<IPageUpdateReq>(
							// An order the caller did not give is not sent: the cached one may predate a reorder made elsewhere
							typeof payload.data.order === 'undefined' ? omit(parsedEditedItem.data, 'order') : parsedEditedItem.data,
							element?.schemas?.pageUpdateReqSchema || PageUpdateReqSchema
						),
					},
				});

				if (typeof responseData !== 'undefined') {
					const transformed = transformPageResponse(responseData.data, element?.schemas?.pageSchema || PageSchema);

					// An event written after the request was sent (a reorder made elsewhere) is newer than this answer
					if (order.result(transformed.id, mark)) {
						data.value[transformed.id] = transformed;
					}

					return data.value[transformed.id] ?? transformed;
				}

				let errorReason: string | null = 'Failed to update page.';

				if (error) {
					errorReason = getErrorReason<DashboardModuleUpdatePageOperation>(error, errorReason);
				}

				failure = apiFailure(errorReason, response);
			} catch (e) {
				if (e instanceof DashboardException) {
					throw e;
				}

				// The request never got an answer (network error): the change may not have been saved
				failure = new DashboardApiException('Failed to update page.', null, e as Error);
			}

			// Updating the record on api failed: settle first, so a fresh read of the backend version is newer than the
			// rejected change and replaces it, while a write made during that read still wins over it. A 404 says the page
			// is gone (removed elsewhere), so it is dropped instead of keeping the unsaved change
			order.settle(payload.id);
			settled = true;

			try {
				await read(payload.id, { dropMissing: true });
			} catch (refreshError: unknown) {
				logger.error('Failed to refresh page after a failed update:', refreshError);

				// The read failed too: put back the page from before the change, unless the read dropped it or an event
				// wrote a newer version meanwhile
				if (order.result(payload.id, mark)) {
					data.value[payload.id] = previous;
				}
			}

			throw failure;
		} finally {
			if (!settled) {
				order.settle(payload.id);
			}

			semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.id);
		}
	};

	/*
	 * Save the order of several pages in one request. The backend saves all of them or none, and refuses the whole
	 * reorder (409) when any page no longer holds the revision the caller based it on, so a page changed elsewhere is
	 * never overwritten. The new orders show at once; when the request fails they are put back to what the pages held
	 * (unless something newer, such as a page event, replaced a page meanwhile) and the error is thrown, so the caller
	 * can reload the pages. A draft only changes here: it was never sent to the backend, but it is put back with the
	 * others when the request fails, unless it was changed since.
	 */
	const reorder = async (payload: IPagesReorderActionPayload): Promise<IPage[]> => {
		const parsedPayload = PagesReorderActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new DashboardValidationException('Failed to reorder pages.');
		}

		const items = parsedPayload.data.items;

		if (new Set(items.map((item) => item.id)).size !== items.length) {
			throw new DashboardValidationException('Failed to reorder pages.');
		}

		const previous = new Map<IPage['id'], IPage>();

		for (const item of items) {
			if (semaphore.value.updating.includes(item.id)) {
				throw new DashboardException('Page is already being updated.');
			}

			const page = data.value[item.id];

			if (!page) {
				throw new DashboardException('Failed to get page data to reorder.');
			}

			previous.set(item.id, page);
		}

		// What each page holds once the new order shows: a draft still holding it when the request fails is put back
		const written = new Map<IPage['id'], IPage>();

		for (const item of items) {
			data.value[item.id] = { ...previous.get(item.id)!, order: item.order };

			// Read back: the store hands out its reactive copy, and that is what a later check compares
			written.set(item.id, data.value[item.id]!);
		}

		const drafts = items.filter((item) => previous.get(item.id)!.draft);
		const persisted = items.filter((item) => !previous.get(item.id)!.draft);

		for (const item of drafts) {
			order.write(item.id);
		}

		if (persisted.length === 0) {
			return items.map((item) => data.value[item.id]!);
		}

		const ids = persisted.map((item) => item.id);

		semaphore.value.updating.push(...ids);

		const marks = order.beginAll(ids);

		let settled = false;

		const settle = (): void => {
			if (!settled) {
				ids.forEach((id) => order.settle(id));

				settled = true;
			}
		};

		try {
			let failure: unknown;

			try {
				const {
					data: responseData,
					error,
					response,
				} = await backend.client.POST(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages/reorder`, {
					body: {
						data: {
							items: persisted.map((item) => ({ id: item.id, order: item.order, revision: item.revision })),
						},
					},
				});

				if (typeof responseData !== 'undefined') {
					let answer: IPage[];

					try {
						// Every page of the answer is read before any is applied, so an answer the store cannot read applies nothing
						answer = responseData.data.map((pageRes) => {
							const element = getPluginElement(pageRes.type);

							return transformPageResponse(pageRes, element?.schemas?.pageSchema || PageSchema);
						});
					} catch (e: unknown) {
						logger.error('Failed to read the reordered pages:', e);

						// The reorder was saved but its answer cannot be read, so the store cannot tell the orders it holds: the
						// caller reloads the pages, as after an answer that never came
						throw new DashboardApiException('Failed to reorder pages.', null, e as Error);
					}

					for (const transformed of answer) {
						const mark = marks.get(transformed.id);

						if (mark === undefined) {
							continue;
						}

						// A write after the request was sent (a page event, an edit, a removal) is newer than the answer
						if (order.result(transformed.id, mark)) {
							data.value[transformed.id] = transformed;

							continue;
						}

						// Except a page event of a write from before the reorder that came late: its revision tells it is older
						const stored = data.value[transformed.id];

						if (
							stored !== undefined &&
							fromEvents.has(stored) &&
							stored.revision < transformed.revision &&
							!semaphore.value.deleting.includes(transformed.id)
						) {
							data.value[transformed.id] = transformed;

							order.write(transformed.id);
						}
					}

					// A page removed while the request was on its way is not brought back
					return items.map((item) => data.value[item.id]).filter((page): page is IPage => page !== undefined);
				}

				let errorReason: string | null = 'Failed to reorder pages.';

				if (error) {
					errorReason = getErrorReason<DashboardModuleCreatePagesReorderOperation>(error, errorReason);
				}

				failure = apiFailure(errorReason, response);
			} catch (e: unknown) {
				// The request never got an answer (network error), or its answer could not be read: whether the reorder was
				// saved is unknown, so the caller reloads the pages
				failure = e instanceof DashboardException ? e : new DashboardApiException('Failed to reorder pages.', null, e as Error);
			}

			// Nothing was saved (or it is unknown): put back the orders the pages had, except on a page something newer
			// replaced meanwhile
			settle();

			for (const item of persisted) {
				if (order.result(item.id, marks.get(item.id)!)) {
					data.value[item.id] = previous.get(item.id)!;
				}
			}

			// A draft took its new order with the others, so it goes back with them, unless it was changed since
			for (const item of drafts) {
				if (data.value[item.id] === written.get(item.id)) {
					data.value[item.id] = previous.get(item.id)!;

					order.write(item.id);
				}
			}

			throw failure;
		} finally {
			settle();

			semaphore.value.updating = semaphore.value.updating.filter((item) => !ids.includes(item));
		}
	};

	const save = async (payload: IPagesSaveActionPayload): Promise<IPage> => {
		if (semaphore.value.updating.includes(payload.id)) {
			throw new DashboardException('Page is already being saved.');
		}

		const pageToSave = data.value[payload.id];
		if (!pageToSave) {
			throw new DashboardException('Failed to get page data to save.');
		}

		const element = getPluginElement(pageToSave.type);

		const parsedSaveItem = (element?.schemas?.pageSchema || PageSchema).safeParse(pageToSave);

		if (!parsedSaveItem.success) {
			logger.error('Schema validation failed with:', parsedSaveItem.error);

			throw new DashboardValidationException('Failed to save page.');
		}

		semaphore.value.updating.push(payload.id);

		const mark = order.begin(payload.id);

		try {
			const {
				data: responseData,
				error,
				response,
			} = await backend.client.POST(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages`, {
				body: {
					data: transformPageCreateRequest<IPageCreateReq>(parsedSaveItem.data, element?.schemas?.pageCreateReqSchema || PageCreateReqSchema),
				},
			});

			if (typeof responseData !== 'undefined' && responseData.data.id === payload.id) {
				const transformed = transformPageResponse(responseData.data, element?.schemas?.pageSchema || PageSchema);

				// An event written after the request was sent is newer than this answer
				if (order.result(transformed.id, mark)) {
					applyPage(transformed, responseData.data);
				}

				return data.value[transformed.id] ?? transformed;
			}

			let errorReason: string | null = 'Failed to create page.';

			if (error) {
				errorReason = getErrorReason<DashboardModuleCreatePageOperation>(error, errorReason);
			}

			throw apiFailure(errorReason, response);
		} finally {
			order.settle(payload.id);
			semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.id);
		}
	};

	const remove = async (payload: IPagesRemoveActionPayload): Promise<boolean> => {
		if (semaphore.value.deleting.includes(payload.id)) {
			throw new DashboardException('Page is already being removed.');
		}

		const recordToRemove = data.value[payload.id];

		if (recordToRemove === undefined) {
			return true;
		}

		if (recordToRemove.draft) {
			unset({ id: payload.id });

			return true;
		}

		semaphore.value.deleting.push(payload.id);

		delete data.value[payload.id];

		// While the request is on its way no read may put the page back
		const mark = order.begin(payload.id);

		let settled = false;

		try {
			let failure: DashboardApiException;

			try {
				const { error, response } = await backend.client.DELETE(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages/{id}`, {
					params: {
						path: {
							id: payload.id,
						},
					},
				});

				if (response.status === 204) {
					// Recorded as a removal, so no read sent before this point can bring the page back - unless an event wrote
					// the page after the request was sent: that recreated or updated page is newer, so it is read back
					if (order.result(payload.id, mark, true)) {
						drop(payload.id);
					} else if (payload.id in data.value) {
						order.settle(payload.id);
						settled = true;

						await confirmRemoved(payload.id);
					}

					return true;
				}

				let errorReason: string | null = 'Remove page failed.';

				if (error) {
					errorReason = getErrorReason<DashboardModuleDeletePageOperation>(error, errorReason);
				}

				failure = apiFailure(errorReason, response);
			} catch (e) {
				if (e instanceof DashboardException) {
					throw e;
				}

				// The request never got an answer (network error): the page may well still exist
				failure = new DashboardApiException('Remove page failed.', null, e as Error);
			}

			// A removal event arrived while the request was pending: the page is gone whatever the request said
			if (order.removedSince(payload.id, mark)) {
				drop(payload.id);

				return true;
			}

			// Removing failed: put the page back, unless an event wrote a newer one meanwhile
			if (order.result(payload.id, mark)) {
				data.value[payload.id] = recordToRemove;
			}

			// Then read it back with a request of its own, sent once the removal settled so it is newer than the removal
			// (a read already on its way predates it and would be refused). A 404 says the page is gone, which completes
			// the removal; any other failure keeps the page put back
			order.settle(payload.id);
			settled = true;

			try {
				await read(payload.id, { dropMissing: true });
			} catch {
				// Handled below from what the store holds
			}

			// Gone: the read found it missing, or a removal event arrived while the read was on its way
			if (!(payload.id in data.value) && order.removedSince(payload.id, mark)) {
				drop(payload.id);

				return true;
			}

			throw failure;
		} finally {
			if (!settled) {
				order.settle(payload.id);
			}

			semaphore.value.deleting = semaphore.value.deleting.filter((item) => item !== payload.id);
		}
	};

	/**
	 * Drops the tiles and data sources that hang off a page.
	 *
	 * `remove` did this inline; the bulk path needs the same cascade for each
	 * page the backend confirmed, so it lives here rather than being written out
	 * twice with a chance of drifting apart.
	 */
	const purgeLocally = (id: IPage['id']): void => {
		const tilesStore = storesManager.getStore(tilesStoreKey);
		const dataSourcesStore = storesManager.getStore(dataSourcesStoreKey);

		dataSourcesStore.unset({ parent: { type: 'page', id } });

		const tiles = tilesStore.findForParent('page', id);

		tiles.forEach((tile) => {
			dataSourcesStore.unset({ parent: { type: 'tile', id: tile.id } });
		});

		tilesStore.unset({ parent: { type: 'page', id } });
	};

	/**
	 * Removes a selection in one request.
	 *
	 * The per-page alternative was one request each, which the backend's shared
	 * rate limit rejects past thirty - so a large selection failed halfway
	 * through with no way to tell which half. The outcome is reported per page
	 * because the backend still refuses individual pages for individual reasons.
	 */
	const bulkRemove = async (payload: IPagesBulkRemoveActionPayload): Promise<IPagesBulkResult> => {
		// Drafts were never sent to the backend, so they are dropped here and
		// counted as done rather than handed to an endpoint that would correctly
		// report them as unknown.
		const drafts: string[] = [];
		const persisted: string[] = [];

		// An ID named twice would be begun twice and settled once
		for (const id of uniqueIds(payload.ids)) {
			const record = data.value[id];

			if (record === undefined) {
				continue;
			}

			(record.draft ? drafts : persisted).push(id);
		}

		for (const id of drafts) {
			unset({ id });
			purgeLocally(id);
		}

		if (persisted.length === 0) {
			return { succeeded: drafts, failed: [] };
		}

		semaphore.value.deleting.push(...persisted);

		// While the request is on its way no read may change the pages it removes
		const marks = order.beginAll(persisted);

		const settledIds = new Set<IPage['id']>();

		try {
			const {
				data: responseBody,
				error,
				response,
			} = await backend.client.POST(`/${MODULES_PREFIX}/${DASHBOARD_MODULE_PREFIX}/pages/bulk-remove`, {
				body: { data: { ids: persisted } },
			});

			if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
				throw apiFailure('Failed to remove pages.', response);
			}

			const result = PagesBulkResultSchema.parse(responseBody.data);

			const blocked: IPage['id'][] = [];

			// Removing a page cascades to its tiles and data sources on the backend,
			// so the same cascade is applied locally for every page it confirmed.
			for (const id of result.succeeded) {
				const mark = marks.get(id);

				if (mark === undefined) {
					continue;
				}

				// An event written after the request was sent (a recreated or updated page) is newer than this outcome
				if (order.result(id, mark, true)) {
					drop(id);
				} else if (id in data.value) {
					blocked.push(id);
				}
			}

			// Those are read back once their own write has settled
			for (const id of blocked) {
				order.settle(id);
				settledIds.add(id);
			}

			await Promise.all(blocked.map((id) => confirmRemoved(id)));

			return { succeeded: [...drafts, ...result.succeeded], failed: result.failed };
		} catch (e) {
			if (e instanceof DashboardApiException) {
				throw e;
			}

			throw new DashboardApiException('Failed to remove pages.', null, e as Error);
		} finally {
			for (const id of persisted) {
				if (!settledIds.has(id)) {
					order.settle(id);
				}
			}

			semaphore.value.deleting = semaphore.value.deleting.filter((item) => !persisted.includes(item));
		}
	};

	const insertDataSourceRelations = (page: IPage, dataSources: IDataSourceRes[]): void => {
		const dataSourcesStore = storesManager.getStore(dataSourcesStoreKey);

		dataSources.forEach((dataSource) => {
			const element = getDataSourcePluginElement(dataSource.type);

			dataSourcesStore.set({
				id: dataSource.id,
				parent: { type: 'page', id: page.id },
				data: transformDataSourceResponse(dataSource, element?.schemas?.dataSourceSchema || DataSourceSchema),
			});
		});

		markFirstLoad(dataSourcesStore.firstLoad, page.id);
	};

	const insertTilesRelations = (page: IPage, tiles: ITileRes[]): void => {
		const tilesStore = storesManager.getStore(tilesStoreKey);
		const dataSourcesStore = storesManager.getStore(dataSourcesStoreKey);

		tiles.forEach((tile) => {
			const element = getTilePluginElement(tile.type);

			tilesStore.set({
				id: tile.id,
				parent: { type: 'page', id: page.id },
				data: transformTileResponse(tile, element?.schemas?.tileSchema || TileSchema),
			});

			tile.data_source.forEach((dataSource) => {
				const element = getDataSourcePluginElement(dataSource.type);

				dataSourcesStore.set({
					id: dataSource.id,
					parent: { type: 'tile', id: tile.id },
					data: transformDataSourceResponse(dataSource, element?.schemas?.dataSourceSchema || DataSourceSchema),
				});
			});

			markFirstLoad(dataSourcesStore.firstLoad, tile.id);
		});

		markFirstLoad(tilesStore.firstLoad, page.id);
	};

	// Reconnect refresh contract: the store itself says whether it holds anything worth
	// re-reading, so the caller never has to guess from a flag it does not maintain.
	const isLoaded = (): boolean => firstLoadFinished() || findAll().length > 0;

	const refresh = (): Promise<unknown> => fetch();

	return {
		isLoaded,
		refresh,
		semaphore,
		firstLoad,
		data,
		firstLoadFinished,
		getting,
		fetching,
		saving,
		findAll,
		findById,
		onEvent,
		set,
		unset,
		get,
		fetch,
		add,
		edit,
		reorder,
		save,
		remove,
		bulkRemove,
	};
});

export const registerPagesStore = (pinia: Pinia): Store<string, IPagesStoreState, object, IPagesStoreActions> => {
	return usePages(pinia);
};
