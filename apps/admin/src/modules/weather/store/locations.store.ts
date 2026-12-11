import { ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { isEqual, isUndefined, omitBy, once } from 'lodash';

import {
	createListReadBack,
	createReadBackRetry,
	createRecordLocks,
	createRecordOrder,
	createWriteRequest,
	uniqueIds,
	useBackend,
	useLogger,
} from '../../../common';
import { MODULES_PREFIX } from '../../../app.constants';
import { WEATHER_MODULE_PREFIX } from '../weather.constants';
import { WeatherApiException, WeatherValidationException } from '../weather.exceptions';

import {
	WeatherLocationSchema,
	WeatherLocationsAddActionPayloadSchema,
	WeatherLocationsBulkResultSchema,
	WeatherLocationsEditActionPayloadSchema,
} from './locations.store.schemas';
import type {
	IWeatherLocation,
	IWeatherLocationRes,
	IWeatherLocationsStateSemaphore,
	IWeatherLocationsOnEventActionPayload,
	IWeatherLocationsSetActionPayload,
	IWeatherLocationsUnsetActionPayload,
	IWeatherLocationsGetActionPayload,
	IWeatherLocationsAddActionPayload,
	IWeatherLocationsEditActionPayload,
	IWeatherLocationsSaveActionPayload,
	IWeatherLocationsRemoveActionPayload,
	IWeatherLocationsBulkRemoveActionPayload,
	IWeatherLocationsBulkResult,
	IWeatherLocationsStoreState,
	IWeatherLocationsStoreActions,
	WeatherLocationsStoreSetup,
} from './locations.store.types';
import {
	transformLocationResponse,
	transformLocationCreateRequest,
	transformLocationUpdateRequest,
} from './locations.transformers';

const extractErrorMessage = (error: unknown, fallback: string): string => {
	if (error instanceof Error) {
		return error.message;
	}
	if (typeof error === 'object' && error !== null && 'message' in error && typeof (error as { message: unknown }).message === 'string') {
		return (error as { message: string }).message;
	}
	return fallback;
};

const createDefaultSemaphore = (): IWeatherLocationsStateSemaphore => ({
	fetching: {
		items: false,
		item: [],
	},
	creating: [],
	updating: [],
	deleting: [],
});

export const useWeatherLocations = defineStore<'weather_module-locations', WeatherLocationsStoreSetup>(
	'weather_module-locations',
	(): WeatherLocationsStoreSetup => {
		const backend = useBackend();
		const logger = useLogger();

		const semaphore = ref<IWeatherLocationsStateSemaphore>(createDefaultSemaphore());

		const firstLoad = ref<boolean>(false);

		const data = ref<Record<IWeatherLocation['id'], IWeatherLocation>>({});

		const firstLoadFinished = (): boolean => firstLoad.value;

		const getting = (id: IWeatherLocation['id']): boolean => semaphore.value.fetching.item.includes(id);

		const fetching = (): boolean => semaphore.value.fetching.items;

		const findAll = (): IWeatherLocation[] => Object.values(data.value);

		const findById = (id: IWeatherLocation['id']): IWeatherLocation | null => data.value[id] ?? null;

		const pendingGetPromises: Record<string, Promise<IWeatherLocation>> = {};

		const pendingFetchPromises: Record<string, Promise<IWeatherLocation[]>> = {};

		// Orders every write and read of a location: a response is applied only when nothing newer touched the
		// location since its request started, so a slow read neither undoes a local change or an event nor restores
		// a deletion
		const order = createRecordOrder<IWeatherLocation['id']>();

		// One mutation lock per location, held by its create, update, save or removal from the first request until
		// the read after a failure has finished. Any other write of the location is refused meanwhile, so a failed
		// removal always puts back the record it took and a failed update rolls back its own change
		const locks = createRecordLocks<IWeatherLocation['id'], 'create' | 'update' | 'save' | 'remove'>();

		const busyReasons = {
			create: 'Location is already being created.',
			update: 'Location is already being updated.',
			save: 'Location is already being saved.',
			remove: 'Location is already being deleted.',
		} as const;

		// Why a write of the location is refused now, or null when no other write holds its lock
		const busy = (id: IWeatherLocation['id']): string | null => {
			const kind = locks.holder(id);

			return kind === null ? null : busyReasons[kind];
		};

		const toApiException = (error: unknown, fallback: string): WeatherApiException => {
			if (error instanceof WeatherApiException) {
				return error;
			}

			const apiError = error as { status?: number; message?: string };

			const errorReason = extractErrorMessage(error, fallback);

			if (apiError.status && [401, 403, 404, 422, 500].includes(Number(apiError.status))) {
				return new WeatherApiException(errorReason, Number(apiError.status));
			}

			return new WeatherApiException(errorReason);
		};

		const onEvent = (payload: IWeatherLocationsOnEventActionPayload): IWeatherLocation => {
			return set({
				id: payload.id,
				data: transformLocationResponse(payload.data as IWeatherLocationRes),
			});
		};

		const set = (payload: IWeatherLocationsSetActionPayload): IWeatherLocation => {
			const location = store(payload);

			order.write(location.id);

			return location;
		};

		// Puts a location into the store without marking it written: the callers decide how it is ordered
		const store = (payload: IWeatherLocationsSetActionPayload): IWeatherLocation => {
			if (payload.id && data.value && payload.id in data.value) {
				const parsed = WeatherLocationSchema.safeParse({ ...data.value[payload.id], ...payload.data });

				if (!parsed.success) {
					logger.error('[WEATHER_MODULE] Schema validation failed:', parsed.error);

					throw new WeatherValidationException('Failed to insert location.');
				}

				return (data.value[parsed.data.id] = parsed.data);
			}

			const parsed = WeatherLocationSchema.safeParse({ ...payload.data, id: payload.id });

			if (!parsed.success) {
				logger.error('[WEATHER_MODULE] Schema validation failed:', parsed.error);

				throw new WeatherValidationException('Failed to insert location.');
			}

			data.value = data.value ?? {};

			return (data.value[parsed.data.id] = parsed.data);
		};

		const unset = (payload: IWeatherLocationsUnsetActionPayload): void => {
			if (!data.value) {
				return;
			}

			delete data.value[payload.id];
			order.remove(payload.id);
		};

		// One GET of a location, never shared with another and never served from the cache. Its response is applied
		// only when nothing touched the location since it was sent. With `dropMissing`, a 404 drops the location
		// under the same rule. Resolves with the location and whether the response was applied to the cache
		const read = async (
			id: IWeatherLocation['id'],
			options: { dropMissing?: boolean } = {}
		): Promise<{ location: IWeatherLocation; applied: boolean }> => {
			semaphore.value.fetching.item.push(id);

			const mark = order.mark();

			try {
				const { data: responseData, response } = await backend.client.GET(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations/{id}`, {
					params: {
						path: { id },
					},
				});

				if (typeof responseData !== 'undefined') {
					const transformed = transformLocationResponse(responseData.data);

					const applied = order.read(transformed.id, mark);

					if (applied) {
						return { location: store({ id: transformed.id, data: transformed }), applied };
					}

					const known = findById(transformed.id);

					// Refused because the location was removed, or a newer list no longer had it: it is gone
					if (known === null && (order.removedSince(transformed.id, mark) || order.omittedSince(transformed.id, mark))) {
						throw new WeatherApiException('Location not found.', 404);
					}

					return { location: known ?? transformed, applied };
				}

				if (options.dropMissing && response?.status === 404 && order.read(id, mark, true)) {
					delete data.value[id];
				}

				// Keeps the status, so a caller can tell a location that is gone (404) from one that did not load
				throw new WeatherApiException('Received invalid response', response?.status ?? null);
			} catch (error: unknown) {
				throw toApiException(error, 'Failed to fetch location');
			} finally {
				// Only this read's entry: a fresh recovery read may run beside a deduplicated one
				const index = semaphore.value.fetching.item.indexOf(id);

				if (index !== -1) {
					semaphore.value.fetching.item.splice(index, 1);
				}
			}
		};

		// A write the server confirmed whose result a write made during the request blocked (an event renaming the
		// location before the server deleted or edited it), or a failed write whose outcome is unknown: read each one back,
		// settled first so the read is newer than the write. A 404 drops it, a location that is there is stored as the
		// server holds it. A read that failed, or was refused because an event arrived meanwhile, is sent again later, so
		// a stale or deleted location does not stay cached. A draft is read back only after its save may have gone through
		// (see confirmDraft), and a 404 leaves it as it is
		const worthReading = (id: IWeatherLocation['id']): boolean => findById(id)?.draft === false;

		// Locations removed here whose removal failed and is still being read back. One that goes missing meanwhile stays
		// listed: its deletion is the one asked for here, not one made elsewhere
		const unconfirmedRemovals = new Set<IWeatherLocation['id']>();

		const removedHere = (id: IWeatherLocation['id']): boolean => unconfirmedRemovals.has(id);

		const readBacks = createReadBackRetry<IWeatherLocation['id']>(
			async (id) => {
				const draft = findById(id)?.draft === true;

				try {
					return (await read(id, { dropMissing: !draft })).applied;
				} catch (error: unknown) {
					// Gone from the server, and nothing but a draft is cached here
					if (error instanceof WeatherApiException && error.code === 404 && (draft || findById(id) === null)) {
						return true;
					}

					throw error;
				}
			},
			{
				needed: worthReading,
				ended: (id) => {
					if (findById(id) !== null) {
						unconfirmedRemovals.delete(id);
					}
				},
			}
		);

		// A create that failed, yet may have gone through: nothing is cached for it, so it is worth reading until a draft
		// takes its ID
		const confirmCreate = (id: IWeatherLocation['id']): Promise<boolean> =>
			readBacks.confirm([id], (known) => findById(known)?.draft !== true);

		// A draft whose save failed, yet may have gone through under the draft's ID: read back until it is found saved or
		// missing, or the draft is changed or dropped. Found, it takes the draft's place
		const confirmDraft = (id: IWeatherLocation['id']): Promise<boolean> => {
			const draft = findById(id);

			return readBacks.confirm([id], (known) => draft !== null && findById(known) === draft);
		};

		// A bulk removal whose outcome is unknown: one list read tells what the server still holds
		const listReadBacks = createListReadBack<IWeatherLocation['id']>(
			async () => {
				try {
					return (await readList()).refused;
				} catch (error: unknown) {
					if (error instanceof WeatherValidationException) {
						return null;
					}

					throw error;
				}
			},
			readBacks,
			{ needed: worthReading }
		);

		// Applies the response of a create, edit or save the server confirmed, started at `mark`. An event written after the
		// request was sent keeps its version, but it may predate the change, so unless it says the same the location is read
		// back once the write has settled. A location an event deleted meanwhile stays deleted
		const applyConfirmed = async (location: IWeatherLocation, mark: number, settle: () => void): Promise<IWeatherLocation> => {
			if (order.result(location.id, mark)) {
				return store({ id: location.id, data: location });
			}

			const known = findById(location.id);

			if (known !== null && !isEqual(known, location)) {
				settle();

				await readBacks.confirm([location.id]);
			}

			return findById(location.id) ?? location;
		};

		const get = async (payload: IWeatherLocationsGetActionPayload): Promise<IWeatherLocation> => {
			const existingPromise = pendingGetPromises[payload.id];
			if (existingPromise) {
				return existingPromise;
			}

			const getPromise = (async (): Promise<IWeatherLocation> => {
				if (semaphore.value.fetching.item.includes(payload.id)) {
					throw new WeatherApiException('Already fetching location.');
				}

				const location = findById(payload.id);

				if (location && !location.draft) {
					return location;
				}

				return (await read(payload.id)).location;
			})();

			pendingGetPromises[payload.id] = getPromise;

			try {
				return await getPromise;
			} finally {
				delete pendingGetPromises[payload.id];
			}
		};

		// One read of the whole list, never shared with another. Resolves with the cached locations it returned and those
		// whose entry was refused because something touched them since it was sent
		const readList = async (): Promise<{ locations: IWeatherLocation[]; refused: Set<IWeatherLocation['id']> }> => {
			const mark = order.mark();

			const { data: responseData } = await backend.client.GET(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations`);

			if (typeof responseData === 'undefined') {
				throw new WeatherApiException('Received invalid response');
			}

			const locations: IWeatherLocation[] = [];
			const returned = new Set<IWeatherLocation['id']>();
			const refused = new Set<IWeatherLocation['id']>();

			// Every location is read before any is applied: one the store cannot read fails the whole list and
			// leaves the cache as it was
			const transformedLocations = responseData.data.map((item) => transformLocationResponse(item));

			for (const transformed of transformedLocations) {
				returned.add(transformed.id);

				if (order.read(transformed.id, mark)) {
					locations.push(store({ id: transformed.id, data: transformed }));

					continue;
				}

				refused.add(transformed.id);

				if (transformed.id in data.value) {
					locations.push(data.value[transformed.id]);
				}
			}

			// The response is the whole collection, so a location it does not have is gone - unless it is a
			// draft, which lives only here, or something touched it after the request started
			for (const [id, known] of Object.entries(data.value)) {
				if (returned.has(id) || known.draft) {
					continue;
				}

				if (order.read(id, mark, true)) {
					delete data.value[id];
				} else {
					refused.add(id);
				}
			}

			// A single read sent before this list cannot bring back a location the list did not have
			order.collection(mark, returned);

			firstLoad.value = true;

			return { locations, refused };
		};

		const fetch = async (): Promise<IWeatherLocation[]> => {
			const cacheKey = 'all';

			const existingPromise = pendingFetchPromises[cacheKey];
			if (existingPromise) {
				return existingPromise;
			}

			const fetchPromise = (async (): Promise<IWeatherLocation[]> => {
				if (semaphore.value.fetching.items) {
					throw new WeatherApiException('Already fetching locations.');
				}

				semaphore.value.fetching.items = true;

				firstLoad.value = false;

				try {
					return (await readList()).locations;
				} catch (error: unknown) {
					const apiError = error as { status?: number; message?: string };

					const errorReason = extractErrorMessage(error, 'Failed to fetch locations');

					if (apiError.status && [401, 403, 404, 422, 500].includes(Number(apiError.status))) {
						throw new WeatherApiException(errorReason, Number(apiError.status));
					}

					throw new WeatherApiException(errorReason);
				} finally {
					semaphore.value.fetching.items = false;
				}
			})();

			pendingFetchPromises[cacheKey] = fetchPromise;

			try {
				return await fetchPromise;
			} finally {
				delete pendingFetchPromises[cacheKey];
			}
		};

		const add = async (payload: IWeatherLocationsAddActionPayload): Promise<IWeatherLocation> => {
			const parsed = WeatherLocationsAddActionPayloadSchema.safeParse(payload);

			if (!parsed.success) {
				logger.error('[WEATHER_MODULE] Schema validation failed:', parsed.error);

				throw new WeatherValidationException('Failed to add location.');
			}

			const parsedPayload = parsed.data;

			// The location is cached, locked and sent under the top-level ID: a different one in its data would split
			// the record from its lock
			if (parsedPayload.data.id !== undefined && parsedPayload.data.id !== parsedPayload.id) {
				logger.error('[WEATHER_MODULE] Location data names another ID than the location');

				throw new WeatherValidationException('Failed to add location.');
			}

			const newLocation = WeatherLocationSchema.safeParse({
				...parsedPayload.data,
				id: parsedPayload.id,
				draft: parsedPayload.draft,
				createdAt: new Date(),
				updatedAt: null,
			});

			if (!newLocation.success) {
				throw new WeatherValidationException('Failed to add location.');
			}

			const busyReason = busy(newLocation.data.id);

			if (busyReason !== null) {
				throw new WeatherApiException(busyReason);
			}

			data.value[newLocation.data.id] = newLocation.data;

			if (parsedPayload.draft) {
				order.write(parsedPayload.id);

				return newLocation.data;
			}

			// Held until the request settles, so the location cannot be edited or removed before it exists on the server
			const token = locks.acquire(parsedPayload.id, 'create') as symbol;

			semaphore.value.creating.push(parsedPayload.id);

			const mark = order.begin(parsedPayload.id);
			const settle = once(() => order.settle(parsedPayload.id));

			const request = createWriteRequest();

			try {
				const createReq = transformLocationCreateRequest({
					type: parsedPayload.data.type,
					name: parsedPayload.data.name,
					...omitBy(parsedPayload.data, isUndefined),
					id: parsedPayload.id,
				});

				const {
					data: responseData,
				} = await request.send(
					backend.client.POST(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations`, {
						body: { data: createReq },
					})
				);

				if (typeof responseData !== 'undefined') {
					const transformed = transformLocationResponse(responseData.data);

					return await applyConfirmed(transformed, mark, settle);
				}

				throw new WeatherApiException('Received invalid response');
			} catch (error: unknown) {
				if (order.result(parsedPayload.id, mark, true)) {
					delete data.value[parsedPayload.id];
				}

				// The server may have created it all the same
				if (request.unresolved()) {
					settle();

					await confirmCreate(parsedPayload.id);
				}

				const apiError = error as { status?: number; message?: string };

				const errorReason = extractErrorMessage(error, 'Failed to add location');

				if (apiError.status && [401, 403, 404, 422, 500].includes(Number(apiError.status))) {
					throw new WeatherApiException(errorReason, Number(apiError.status));
				}

				throw new WeatherApiException(errorReason);
			} finally {
				semaphore.value.creating = semaphore.value.creating.filter((item) => item !== parsedPayload.id);
				settle();
				locks.release(parsedPayload.id, token);
			}
		};

		const edit = async (payload: IWeatherLocationsEditActionPayload): Promise<IWeatherLocation> => {
			const parsed = WeatherLocationsEditActionPayloadSchema.safeParse(payload);

			if (!parsed.success) {
				logger.error('[WEATHER_MODULE] Schema validation failed:', parsed.error);

				throw new WeatherValidationException('Failed to edit location.');
			}

			const parsedPayload = parsed.data;

			const busyReason = busy(parsedPayload.id);

			if (busyReason !== null) {
				throw new WeatherApiException(busyReason);
			}

			const existing = findById(parsedPayload.id);

			if (!existing) {
				throw new WeatherApiException('Location not found.');
			}

			const updatedData = { ...existing, ...omitBy(parsedPayload.data, isUndefined) };

			data.value[parsedPayload.id] = updatedData;

			if (existing.draft) {
				order.write(parsedPayload.id);

				return updatedData;
			}

			const token = locks.acquire(parsedPayload.id, 'update') as symbol;

			semaphore.value.updating.push(parsedPayload.id);

			const mark = order.begin(parsedPayload.id);
			const settle = once(() => order.settle(parsedPayload.id));

			const request = createWriteRequest();

			try {
				const updateReq = transformLocationUpdateRequest({
					type: parsedPayload.data.type,
					...omitBy(parsedPayload.data, isUndefined),
				});

				const {
					data: responseData,
				} = await request.send(
					backend.client.PATCH(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations/{id}`, {
						params: {
							path: { id: parsedPayload.id },
						},
						body: { data: updateReq },
					})
				);

				if (typeof responseData !== 'undefined') {
					const transformed = transformLocationResponse(responseData.data);

					return await applyConfirmed(transformed, mark, settle);
				}

				throw new WeatherApiException('Received invalid response');
			} catch (error: unknown) {
				// Undo the rejected change, unless an event wrote a newer version meanwhile
				if (order.result(parsedPayload.id, mark)) {
					data.value[parsedPayload.id] = existing;
				}

				// The server may have saved the change all the same: read the location back, settled first so the read is
				// newer than the change. A 404 says it is gone, so it is dropped
				if (request.unresolved()) {
					settle();

					await readBacks.confirm([parsedPayload.id]);
				}

				const apiError = error as { status?: number; message?: string };

				const errorReason = extractErrorMessage(error, 'Failed to edit location');

				if (apiError.status && [401, 403, 404, 422, 500].includes(Number(apiError.status))) {
					throw new WeatherApiException(errorReason, Number(apiError.status));
				}

				throw new WeatherApiException(errorReason);
			} finally {
				settle();
				semaphore.value.updating = semaphore.value.updating.filter((item) => item !== parsedPayload.id);
				locks.release(parsedPayload.id, token);
			}
		};

		const save = async (payload: IWeatherLocationsSaveActionPayload): Promise<IWeatherLocation> => {
			const existing = findById(payload.id);

			if (!existing) {
				throw new WeatherApiException('Location not found.');
			}

			if (!existing.draft) {
				return existing;
			}

			const busyReason = busy(payload.id);

			if (busyReason !== null) {
				throw new WeatherApiException(busyReason);
			}

			const token = locks.acquire(payload.id, 'save') as symbol;

			semaphore.value.updating.push(payload.id);

			const mark = order.begin(payload.id);
			const settle = once(() => order.settle(payload.id));

			const request = createWriteRequest();

			try {
				const createReq = transformLocationCreateRequest({
					id: existing.id,
					type: existing.type,
					name: existing.name,
				});

				const {
					data: responseData,
				} = await request.send(
					backend.client.POST(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations`, {
						body: { data: createReq },
					})
				);

				if (typeof responseData !== 'undefined') {
					const transformed = transformLocationResponse(responseData.data);

					return await applyConfirmed(transformed, mark, settle);
				}

				throw new WeatherApiException('Received invalid response');
			} catch (error: unknown) {
				// The server may have saved it all the same. Otherwise the draft keeps its data for another try
				if (request.unresolved()) {
					settle();

					await confirmDraft(payload.id);

					const saved = findById(payload.id);

					if (saved !== null && !saved.draft) {
						return saved;
					}
				}

				const apiError = error as { status?: number; message?: string };

				const errorReason = extractErrorMessage(error, 'Failed to save location');

				if (apiError.status && [401, 403, 404, 422, 500].includes(Number(apiError.status))) {
					throw new WeatherApiException(errorReason, Number(apiError.status));
				}

				throw new WeatherApiException(errorReason);
			} finally {
				settle();
				semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.id);
				locks.release(payload.id, token);
			}
		};

		const remove = async (payload: IWeatherLocationsRemoveActionPayload): Promise<boolean> => {
			const busyReason = busy(payload.id);

			if (busyReason !== null) {
				throw new WeatherApiException(busyReason);
			}

			const existing = findById(payload.id);

			if (!existing) {
				return true;
			}

			if (existing.draft) {
				unset({ id: payload.id });

				return true;
			}

			// Held through the read after a failure too, so a second removal of this ID cannot start meanwhile
			const token = locks.acquire(payload.id, 'remove') as symbol;

			semaphore.value.deleting.push(payload.id);

			delete data.value[payload.id];

			// While the request is on its way no read may put the location back
			const mark = order.begin(payload.id);

			const settle = once(() => order.settle(payload.id));

			try {
				let failure: WeatherApiException;

				try {
					const { response } = await backend.client.DELETE(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations/{id}`, {
						params: {
							path: { id: payload.id },
						},
					});

					// A 404 says the location is already gone (its deletion event was missed): the removal is done as well
					if (response.status === 204 || response.status === 404) {
						// Recorded as a deletion, so no read sent before this point can bring the location back - unless an
						// event wrote the location after the request was sent: that recreated or updated location is newer
						if (order.result(payload.id, mark, true)) {
							delete data.value[payload.id];
						} else if (payload.id in data.value) {
							settle();

							await readBacks.confirm([payload.id]);
						}

						return true;
					}

					throw new WeatherApiException('Failed to delete location');
				} catch (error: unknown) {
					const apiError = error as { status?: number; message?: string };

					const errorReason = extractErrorMessage(error, 'Failed to delete location');

					failure =
						apiError.status && [401, 403, 404, 422, 500].includes(Number(apiError.status))
							? new WeatherApiException(errorReason, Number(apiError.status))
							: new WeatherApiException(errorReason);
				}

				// A deletion event arrived while the request was pending: the location is gone whatever the request said
				if (order.removedSince(payload.id, mark)) {
					delete data.value[payload.id];

					return true;
				}

				// A full list sent after the request no longer had the location and nothing wrote it since: the delete went
				// through though its response was lost, so the location is not put back
				if (order.omittedSince(payload.id, mark)) {
					delete data.value[payload.id];

					return true;
				}

				// Deleting failed: put the record back, unless an event wrote a newer one meanwhile, so the detail and
				// its open form stay even when the refresh below gets no response either
				if (order.result(payload.id, mark)) {
					data.value[payload.id] = existing;
				}

				// Then read it back with a fresh request (not the cache, not an older pending read), settled first so the
				// read is newer than the removal. A 404 says the location is gone, which completes the removal
				settle();

				const confirmed = await readBacks.confirm([payload.id]);

				// Gone: the read found it missing, or a deletion event arrived while the read was pending
				if (!(payload.id in data.value) && order.removedSince(payload.id, mark)) {
					return true;
				}

				// The read is sent again later and may still find the location gone
				if (!confirmed) {
					unconfirmedRemovals.add(payload.id);
				}

				throw failure;
			} finally {
				settle();

				semaphore.value.deleting = semaphore.value.deleting.filter((item) => item !== payload.id);
				locks.release(payload.id, token);
			}
		};

		/**
		 * Removes a selection in one request.
		 *
		 * The per-location alternative was one request each, which the backend's
		 * shared rate limit rejects past thirty - so a large selection failed
		 * halfway through with no way to tell which half. The outcome is reported
		 * per location because the backend still refuses individual locations for
		 * individual reasons, the configured primary one above all.
		 */
		const bulkRemove = async (
			payload: IWeatherLocationsBulkRemoveActionPayload
		): Promise<IWeatherLocationsBulkResult> => {
			// Drafts were never sent to the backend, so they are dropped here and
			// counted as done rather than handed to an endpoint that would correctly
			// report them as unknown.
			const drafts: string[] = [];
			const persisted: string[] = [];
			// A location already being created, updated or removed is left to that operation, which owns its lock, and
			// reported as not removed: that removal may still fail, and any other write must finish before it can go
			const refused: { id: string; reason: string }[] = [];

			// An ID named twice would be locked twice and released once
			for (const id of uniqueIds(payload.ids)) {
				const busyReason = busy(id);

				if (busyReason !== null) {
					refused.push({ id, reason: busyReason });

					continue;
				}

				const record = data.value[id];

				if (typeof record === 'undefined') {
					continue;
				}

				(record.draft ? drafts : persisted).push(id);
			}

			for (const id of drafts) {
				unset({ id });
			}

			if (persisted.length === 0) {
				return { succeeded: drafts, failed: refused };
			}

			// Each ID is free (checked above) and named once, so every lock is taken
			const tokens = locks.acquireAll(persisted, 'remove') as Map<string, symbol>;

			semaphore.value.deleting.push(...persisted);

			const marks = order.beginAll(persisted);

			const settledIds = new Set<string>();

			const request = createWriteRequest();

			try {
				const { data: responseBody, error } = await request.send(
					backend.client.POST(`/${MODULES_PREFIX}/${WEATHER_MODULE_PREFIX}/locations/bulk-remove`, {
						body: { data: { ids: persisted } },
					})
				);

				if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
					throw new WeatherApiException('Received unexpected response.');
				}

				const result = WeatherLocationsBulkResultSchema.parse(responseBody.data);

				const blocked: string[] = [];

				for (const id of result.succeeded) {
					const mark = marks.get(id);

					if (mark === undefined) {
						continue;
					}

					// An event written after the request was sent (a recreated or updated location) is newer than this outcome
					if (order.result(id, mark, true)) {
						delete data.value[id];
					} else if (id in data.value) {
						blocked.push(id);
					}
				}

				// Those are read back once their own write has settled, with one list read: one request each would be throttled
				for (const id of blocked) {
					order.settle(id);
					settledIds.add(id);
				}

				await listReadBacks.confirm(blocked);

				return { succeeded: [...drafts, ...result.succeeded], failed: [...refused, ...result.failed] };
			} catch (error: unknown) {
				// The outcome of each one is unknown: read them back, settled first so the read is newer than the write
				if (request.unresolved()) {
					for (const id of persisted) {
						if (!settledIds.has(id)) {
							order.settle(id);
							settledIds.add(id);
						}
					}

					await listReadBacks.confirm(persisted);
				}

				throw new WeatherApiException('Failed to remove locations.', null, error as Error);
			} finally {
				for (const [id, token] of tokens) {
					if (!settledIds.has(id)) {
						order.settle(id);
					}

					locks.release(id, token);
				}

				semaphore.value.deleting = semaphore.value.deleting.filter((item) => !persisted.includes(item));
			}
		};

		// Reconnect refresh contract: the store itself says whether it holds anything worth
		// re-reading, so the caller never has to guess from a flag it does not maintain.
		const isLoaded = (): boolean => firstLoadFinished() || findAll().length > 0;

		const refresh = (): Promise<unknown> => fetch();

		return {
			isLoaded,
			refresh,
			data,
			semaphore,
			firstLoad,
			firstLoadFinished,
			getting,
			fetching,
			findAll,
			findById,
			removedHere,
			onEvent,
			set,
			unset,
			get,
			fetch,
			add,
			edit,
			save,
			remove,
			bulkRemove,
		};
	}
);

export const registerWeatherLocationsStore = (
	pinia: Pinia
): Store<string, IWeatherLocationsStoreState, object, IWeatherLocationsStoreActions> => {
	return useWeatherLocations(pinia);
};
