import { ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { isEqual, isUndefined, omitBy, once } from 'lodash';

import {
	createListReadBack,
	createReadBackRetry,
	createReadPacer,
	createRecordLocks,
	createRecordOrder,
	createWriteRequest,
	retryAfterSeconds,
	uniqueIds,
	useBackend,
	useLogger,
} from '../../../common';
import { MODULES_PREFIX } from '../../../app.constants';
import { DISPLAYS_MODULE_PREFIX } from '../displays.constants';
import { DisplaysApiException, DisplaysException, DisplaysValidationException } from '../displays.exceptions';

import { DisplaySchema, DisplaysAddActionPayloadSchema, DisplaysBulkResultSchema, DisplaysEditActionPayloadSchema } from './displays.store.schemas';
import type {
	DisplaysStoreSetup,
	IDisplay,
	IDisplayRes,
	IDisplayToken,
	IDisplaysAddActionPayload,
	IDisplaysBulkRemoveActionPayload,
	IDisplaysBulkResult,
	IDisplaysEditActionPayload,
	IDisplaysGetActionPayload,
	IDisplaysOnEventActionPayload,
	IDisplaysRemoveActionPayload,
	IDisplaysRevokeTokenActionPayload,
	IDisplaysSaveActionPayload,
	IDisplaysSetActionPayload,
	IDisplaysStateSemaphore,
	IDisplaysStoreActions,
	IDisplaysStoreState,
	IDisplaysUnsetActionPayload,
} from './displays.store.types';
import { transformDisplayCreateRequest, transformDisplayResponse, transformDisplayUpdateRequest } from './displays.transformers';

const defaultSemaphore: IDisplaysStateSemaphore = {
	fetching: {
		items: false,
		item: [],
	},
	creating: [],
	updating: [],
	deleting: [],
};

export const useDisplays = defineStore<'displays_module-displays', DisplaysStoreSetup>('displays_module-displays', (): DisplaysStoreSetup => {
	const backend = useBackend();
	const logger = useLogger();

	const semaphore = ref<IDisplaysStateSemaphore>(defaultSemaphore);

	const firstLoad = ref<boolean>(false);

	const data = ref<{ [key: IDisplay['id']]: IDisplay }>({});

	const tokenRefreshTriggers = ref<{ [key: IDisplay['id']]: number }>({});

	const pendingGetPromises: Record<IDisplay['id'], Promise<IDisplay>> = {};

	const pendingFetchPromises: Record<string, Promise<IDisplay[]>> = {};

	// Orders every write and read of a display: a response is applied only when nothing newer touched the display
	// since its request started, so a slow read neither undoes a local change or an event nor restores a deletion
	const order = createRecordOrder<IDisplay['id']>();

	// One mutation lock per display, held by its create, update, save or removal from the first request until the
	// read after a failure has finished. Any other write of the display is refused meanwhile, so a failed removal
	// always puts back the record it took and a failed update rolls back its own change
	const locks = createRecordLocks<IDisplay['id'], 'create' | 'update' | 'save' | 'remove'>();

	const busyReasons = {
		create: 'Display is already being created.',
		update: 'Display is already being updated.',
		save: 'Display is already being saved.',
		remove: 'Display is already being removed.',
	} as const;

	// Why a write of the display is refused now, or null when no other write holds its lock
	const busy = (id: IDisplay['id']): string | null => {
		const kind = locks.holder(id);

		return kind === null ? null : busyReasons[kind];
	};

	// The server knows a display by its MAC address and registers it under an ID of its own. Registering one again
	// revokes the tokens of the display already there, so only one registration of a MAC address runs at a time
	const registrationLocks = createRecordLocks<string>();

	// Registrations whose outcome is unknown, by MAC address: the displays cached with it before the request, and the
	// draft being registered. The next registration of that MAC address resolves with the display the server has for it,
	// if any, instead of sending another request; one after that is a new decision
	const lostRegistrations = new Map<string, { known: Set<IDisplay['id']>; draft: IDisplay['id'] | null }>();

	const macKey = (macAddress: string): string => {
		const digits = macAddress.toLowerCase().replace(/[^0-9a-f]/g, '');

		return digits.length === 12 ? digits : macAddress.trim().toLowerCase();
	};

	const idsWithMac = (mac: string): Set<IDisplay['id']> =>
		new Set(
			findAll()
				.filter((display) => !display.draft && macKey(display.macAddress) === mac)
				.map((display) => display.id)
		);

	// The display a registration sent again would register again, so its tokens would be revoked: one with the MAC
	// address, also when it was known before the lost registration, which may have gone through without showing it
	const findWithMac = (mac: string, requestedId: IDisplay['id']): IDisplay | null => {
		const id = [...idsWithMac(mac)].find((known) => known !== requestedId);

		return id === undefined ? null : findById(id);
	};

	// The display a lost registration of the MAC address created, once one that was not cached before it shows up
	const findRegistered = (mac: string, requestedId: IDisplay['id']): IDisplay | null => {
		const lost = lostRegistrations.get(mac);

		if (lost === undefined) {
			return null;
		}

		for (const id of idsWithMac(mac)) {
			if (id !== requestedId && !lost.known.has(id)) {
				return findById(id);
			}
		}

		return null;
	};

	const firstLoadFinished = (): boolean => firstLoad.value;

	const getting = (id: IDisplay['id']): boolean => semaphore.value.fetching.item.includes(id);

	const fetching = (): boolean => semaphore.value.fetching.items;

	const findAll = (): IDisplay[] => Object.values(data.value);

	const findById = (id: IDisplay['id']): IDisplay | null => data.value[id] ?? null;

	const onEvent = (payload: IDisplaysOnEventActionPayload): IDisplay => {
		return set({
			id: payload.id,
			data: transformDisplayResponse(payload.data as IDisplayRes),
		});
	};

	const set = (payload: IDisplaysSetActionPayload): IDisplay => {
		const display = store(payload);

		order.write(display.id);

		return display;
	};

	const store = (payload: IDisplaysSetActionPayload): IDisplay => {
		if (payload.id && data.value && payload.id in data.value) {
			const parsed = DisplaySchema.safeParse({ ...data.value[payload.id], ...payload.data });

			if (!parsed.success) {
				logger.error('Schema validation failed with:', parsed.error);

				throw new DisplaysValidationException('Failed to insert display.');
			}

			return (data.value[parsed.data.id] = parsed.data);
		}

		const parsed = DisplaySchema.safeParse({ ...payload.data, id: payload.id });

		if (!parsed.success) {
			logger.error('Schema validation failed with:', parsed.error);

			throw new DisplaysValidationException('Failed to insert display.');
		}

		data.value = data.value ?? {};

		return (data.value[parsed.data.id] = parsed.data);
	};

	const unset = (payload: IDisplaysUnsetActionPayload): void => {
		if (!data.value) {
			return;
		}

		delete data.value[payload.id];
		order.remove(payload.id);

		return;
	};

	// One GET of a display, never shared with another. Its response is applied only when nothing touched the
	// display since it was sent. With `dropMissing`, a 404 drops the display under the same rule. Resolves with the display read
	// and whether its response was applied to the cache
	const read = async (id: IDisplay['id'], options: { dropMissing?: boolean } = {}): Promise<{ display: IDisplay; applied: boolean }> => {
		semaphore.value.fetching.item.push(id);

		const mark = order.mark();

		try {
			const {
				data: responseData,
				error,
				response,
			} = await backend.client.GET(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/displays/{id}`, {
				params: {
					path: { id },
				},
			});

			if (typeof responseData !== 'undefined') {
				const display = transformDisplayResponse(responseData.data as IDisplayRes);

				const applied = order.read(display.id, mark);

				if (applied) {
					data.value[display.id] = display;
				}

				const known = findById(display.id);

				// Refused because the display was removed, or a newer list no longer had it: it is gone
				if (known === null && (order.removedSince(display.id, mark) || order.omittedSince(display.id, mark))) {
					throw new DisplaysApiException('Display not found.', 404);
				}

				return { display: known ?? display, applied };
			}

			if (options.dropMissing && response.status === 404 && order.read(id, mark, true)) {
				delete data.value[id];
			}

			const errorReason: string | null = error ? 'Failed to fetch display.' : 'Failed to fetch display.';

			throw new DisplaysApiException(errorReason, response.status, null, retryAfterSeconds(response));
		} finally {
			// Only this read's entry: a fresh recovery read may run beside a deduplicated one
			const index = semaphore.value.fetching.item.indexOf(id);

			if (index !== -1) {
				semaphore.value.fetching.item.splice(index, 1);
			}
		}
	};

	// A write the server confirmed whose result a write made during the request blocked (an event renaming the
	// display before the server deleted or edited it), or a failed write whose outcome is unknown: read each one back,
	// settled first so the read is newer than the write. A 404 drops it, a display that is there is stored as the
	// server holds it. A read that failed, or was refused because an event arrived meanwhile, is sent again later, so
	// a stale or deleted display does not stay cached. A draft lives only here and is never read back
	const worthReading = (id: IDisplay['id']): boolean => findById(id)?.draft === false;

	// Every read-back of a display goes through it, its retries too, so they share the backend's detail read limit
	const detailReads = createReadPacer();

	const readBacks = createReadBackRetry<IDisplay['id']>(async (id) => (await read(id, { dropMissing: true })).applied, {
		needed: worthReading,
		pacer: detailReads,
	});

	// A bulk removal or a registration whose outcome is unknown: one list read finds what the server holds. A create cannot be
	// read back by its ID, because the server registers the display under an ID of its own
	const listReadBacks = createListReadBack<IDisplay['id']>(
		async () => {
			try {
				return await readList();
			} catch (e) {
				if (e instanceof DisplaysValidationException) {
					return null;
				}

				throw e;
			}
		},
		readBacks,
		{ needed: worthReading, pacer: detailReads }
	);

	// Applies the response of a create, edit or save the server confirmed, started at `mark`. An event written after the
	// request was sent keeps its version, but it may predate the change, so unless it says the same the display is read
	// back once the write has settled. A display an event deleted meanwhile stays deleted
	const applyConfirmed = async (display: IDisplay, mark: number, settle: () => void): Promise<IDisplay> => {
		if (order.result(display.id, mark)) {
			data.value[display.id] = display;
		} else {
			const known = findById(display.id);

			if (known !== null && !isEqual(known, display)) {
				settle();

				await readBacks.confirm([display.id]);
			}
		}

		return findById(display.id) ?? display;
	};

	const get = async (payload: IDisplaysGetActionPayload): Promise<IDisplay> => {
		const existingPromise = pendingGetPromises[payload.id];
		if (existingPromise) {
			return existingPromise;
		}

		const getPromise = (async (): Promise<IDisplay> => {
			if (semaphore.value.fetching.item.includes(payload.id)) {
				throw new DisplaysApiException('Already fetching display.');
			}

			return (await read(payload.id)).display;
		})();

		pendingGetPromises[payload.id] = getPromise;

		try {
			return await getPromise;
		} finally {
			delete pendingGetPromises[payload.id];
		}
	};

	// One read of the whole list, never shared with another. Resolves with the displays whose entry was refused because
	// something touched them since it was sent
	const readList = async (): Promise<Set<IDisplay['id']>> => {
		const mark = order.mark();

		const { data: responseData, response } = await backend.client.GET(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/displays`);

		if (typeof responseData === 'undefined') {
			throw new DisplaysApiException('Failed to fetch displays.', response.status);
		}

		const returned = new Set<IDisplay['id']>();
		const refused = new Set<IDisplay['id']>();

		// Every display is read before any is applied: one the store cannot read fails the whole list and
		// leaves the cache as it was
		const displays = responseData.data.map((item) => transformDisplayResponse(item as IDisplayRes));

		for (const display of displays) {
			returned.add(display.id);

			if (order.read(display.id, mark)) {
				data.value[display.id] = display;
			} else {
				refused.add(display.id);
			}
		}

		// The response is the whole collection, so a display it does not have is gone - unless it is a draft,
		// which lives only here, or something touched it after the request started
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

		// A single read sent before this list cannot bring back a display the list did not have
		order.collection(mark, returned);

		// The display a lost registration created takes the place of its draft, unless the draft is being written now
		for (const [mac, { draft }] of lostRegistrations) {
			const known = draft === null ? null : findById(draft);

			if (known?.draft && !locks.held(known.id) && macKey(known.macAddress) === mac && findRegistered(mac, known.id) !== null) {
				unset({ id: known.id });
				lostRegistrations.delete(mac);
			}
		}

		firstLoad.value = true;

		return refused;
	};

	const fetch = async (): Promise<IDisplay[]> => {
		if ('all' in pendingFetchPromises) {
			return pendingFetchPromises['all'];
		}

		const fetchPromise = (async (): Promise<IDisplay[]> => {
			if (semaphore.value.fetching.items) {
				throw new DisplaysApiException('Already fetching displays.');
			}

			semaphore.value.fetching.items = true;

			try {
				await readList();

				return Object.values(data.value);
			} finally {
				semaphore.value.fetching.items = false;
			}
		})();

		pendingFetchPromises['all'] = fetchPromise;

		try {
			return await fetchPromise;
		} finally {
			delete pendingFetchPromises['all'];
		}
	};

	// A registration whose outcome is unknown: reads the list for the display it may have created. One that was cached
	// before the request is not taken for it. Resolves with the display found, or null when there is none or the list
	// did not load; the registration is remembered then, so the next one looks again first
	const recoverRegistration = async (
		mac: string,
		requestedId: IDisplay['id'],
		known: Set<IDisplay['id']>,
		draft: IDisplay['id'] | null,
		settle: () => void
	): Promise<IDisplay | null> => {
		lostRegistrations.set(mac, { known: lostRegistrations.get(mac)?.known ?? known, draft });

		settle();

		await listReadBacks.confirm([requestedId]);

		const registered = findRegistered(mac, requestedId);

		if (registered !== null) {
			lostRegistrations.delete(mac);
		}

		return registered;
	};

	const add = async (payload: IDisplaysAddActionPayload): Promise<IDisplay> => {
		const parsedPayload = DisplaysAddActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new DisplaysValidationException('Failed to add display.');
		}

		const parsedNewDisplay = DisplaySchema.safeParse({
			...parsedPayload.data.data,
			id: parsedPayload.data.id,
			draft: parsedPayload.data.draft,
			createdAt: new Date(),
		});

		if (!parsedNewDisplay.success) {
			logger.error('Schema validation failed with:', parsedNewDisplay.error);

			throw new DisplaysValidationException('Failed to add display.');
		}

		const id = parsedNewDisplay.data.id;

		const busyReason = busy(id);

		if (busyReason !== null) {
			throw new DisplaysException(busyReason);
		}

		if (parsedNewDisplay.data.draft) {
			data.value[id] = parsedNewDisplay.data;

			order.write(id);

			return parsedNewDisplay.data;
		}

		const mac = macKey(parsedNewDisplay.data.macAddress);

		const registrationToken = registrationLocks.acquire(mac);

		if (registrationToken === null) {
			throw new DisplaysException(busyReasons.create);
		}

		const known = idsWithMac(mac);

		data.value[id] = parsedNewDisplay.data;

		// Held until the request settles, so the display cannot be edited or removed before it exists on the server
		const token = locks.acquire(id, 'create') as symbol;

		semaphore.value.creating.push(id);

		const mark = order.begin(id);
		const settle = once(() => order.settle(id));

		const request = createWriteRequest();

		try {
			// An earlier registration of this MAC address may have gone through: its display is the one to add
			if (lostRegistrations.has(mac)) {
				await readList();

				const registered = findWithMac(mac, id);

				if (registered !== null) {
					if (order.result(id, mark, true)) {
						delete data.value[id];
					}

					lostRegistrations.delete(mac);

					return registered;
				}
			}

			const {
				data: responseData,
				error,
				response,
			} = await request.send(backend.client.POST(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/register`, {
				params: {
					header: {
						'user-agent': 'FastyBird Smart Panel Admin',
					},
				},
				body: {
					data: transformDisplayCreateRequest({ ...parsedNewDisplay.data, ...{ id: payload.id } }),
				},
			}));

			if (typeof responseData !== 'undefined') {
				const display = transformDisplayResponse(responseData.data.display as IDisplayRes);

				lostRegistrations.delete(mac);

				// The server gave the display an ID of its own: the local entry goes
				if (display.id !== id) {
					unset({ id });
				}

				return await applyConfirmed(display, mark, settle);
			}

			const errorReason: string | null = error ? 'Failed to create display.' : 'Failed to create display.';

			throw new DisplaysApiException(errorReason, response.status);
		} catch (e) {
			// Record could not be created on api, we have to remove it from database
			if (order.result(id, mark, true)) {
				delete data.value[id];
			}

			// The server may have created it all the same: the list shows it under the ID the server gave it
			if (request.unresolved()) {
				const registered = await recoverRegistration(mac, id, known, null, settle);

				if (registered !== null) {
					return registered;
				}
			}

			throw e;
		} finally {
			semaphore.value.creating = semaphore.value.creating.filter((item) => item !== id);
			settle();
			locks.release(id, token);
			registrationLocks.release(mac, registrationToken);
		}
	};

	const edit = async (payload: IDisplaysEditActionPayload): Promise<IDisplay> => {
		const parsedPayload = DisplaysEditActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new DisplaysValidationException('Failed to edit display.');
		}

		const busyReason = busy(payload.id);

		if (busyReason !== null) {
			throw new DisplaysException(busyReason);
		}

		if (!(payload.id in data.value)) {
			throw new DisplaysException('Failed to get display data to update.');
		}

		const parsedEditedDisplay = DisplaySchema.safeParse({
			...data.value[payload.id],
			...omitBy(parsedPayload.data.data, isUndefined),
		});

		if (!parsedEditedDisplay.success) {
			logger.error('Schema validation failed with:', parsedEditedDisplay.error);

			throw new DisplaysValidationException('Failed to edit display.');
		}

		const previous = data.value[payload.id];

		data.value[parsedEditedDisplay.data.id] = parsedEditedDisplay.data;

		if (parsedEditedDisplay.data.draft) {
			order.write(payload.id);

			return parsedEditedDisplay.data;
		}

		const token = locks.acquire(payload.id, 'update') as symbol;

		semaphore.value.updating.push(payload.id);

		const mark = order.begin(payload.id);

		const settle = once(() => order.settle(payload.id));

		try {
			let failure: DisplaysApiException;

			try {
				const { data: responseData, response } = await backend.client.PATCH(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/displays/{id}`, {
					params: {
						path: {
							id: payload.id,
						},
					},
					body: {
						data: transformDisplayUpdateRequest(parsedEditedDisplay.data) as Record<string, unknown>,
					},
				});

				if (typeof responseData !== 'undefined') {
					const display = transformDisplayResponse(responseData.data as IDisplayRes);

					// A list refused while the edit was on its way did not have the display: it may have been deleted
					// elsewhere since. A failed edit is always read back below
					const omitted = order.missingSince(payload.id, mark);

					const updated = await applyConfirmed(display, mark, settle);

					if (omitted && findById(payload.id) !== null) {
						settle();

						await readBacks.confirm([payload.id]);
					}

					return findById(payload.id) ?? updated;
				}

				failure = new DisplaysApiException('Failed to update display.', response.status);
			} catch (e) {
				// The request never got a response (network error): the change may not have been saved
				failure = new DisplaysApiException('Failed to update display.', null, e as Error);
			}

			// Updating the record on api failed: put back the version from before the change, unless an event wrote a
			// newer version meanwhile
			if (order.result(payload.id, mark)) {
				data.value[payload.id] = previous;
			}

			// Then read the server version, settled first so the read is newer than the failed change, while a write made
			// during the read still wins over it. A 404 says the display is gone (removed elsewhere), so it is dropped
			settle();

			await readBacks.confirm([payload.id]);

			throw failure;
		} finally {
			settle();

			semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.id);
			locks.release(payload.id, token);
		}
	};

	const save = async (payload: IDisplaysSaveActionPayload): Promise<IDisplay> => {
		const busyReason = busy(payload.id);

		if (busyReason !== null) {
			throw new DisplaysException(busyReason);
		}

		if (!(payload.id in data.value)) {
			throw new DisplaysException('Failed to get display data to save.');
		}

		const parsedSaveDisplay = DisplaySchema.safeParse(data.value[payload.id]);

		if (!parsedSaveDisplay.success) {
			logger.error('Schema validation failed with:', parsedSaveDisplay.error);

			throw new DisplaysValidationException('Failed to save display.');
		}

		const isDraft = parsedSaveDisplay.data.draft;

		const mac = macKey(parsedSaveDisplay.data.macAddress);

		const registrationToken = registrationLocks.acquire(mac);

		if (registrationToken === null) {
			throw new DisplaysException(busyReasons.create);
		}

		const known = idsWithMac(mac);

		const token = locks.acquire(payload.id, 'save') as symbol;

		semaphore.value.updating.push(payload.id);

		const mark = order.begin(payload.id);
		const settle = once(() => order.settle(payload.id));

		const request = createWriteRequest();

		try {
			// An earlier registration of this draft may have gone through: its display takes the draft's place
			if (isDraft && lostRegistrations.has(mac)) {
				await readList();

				const registered = findWithMac(mac, payload.id);

				if (registered !== null) {
					unset({ id: payload.id });
					lostRegistrations.delete(mac);

					return registered;
				}
			}

			const {
				data: responseData,
				error,
				response,
			} = await request.send(backend.client.POST(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/register`, {
				params: {
					header: {
						'user-agent': 'FastyBird Smart Panel Admin',
					},
				},
				body: {
					data: transformDisplayCreateRequest({ ...parsedSaveDisplay.data, ...{ id: payload.id } }),
				},
			}));

			if (typeof responseData !== 'undefined') {
				const display = transformDisplayResponse(responseData.data.display as IDisplayRes);

				lostRegistrations.delete(mac);

				// The server gave the display an ID of its own: the local entry goes
				if (display.id !== payload.id) {
					unset({ id: payload.id });
				}

				return await applyConfirmed(display, mark, settle);
			}

			const errorReason: string | null = error ? 'Failed to create display.' : 'Failed to create display.';

			throw new DisplaysApiException(errorReason, response.status);
		} catch (e) {
			if (request.unresolved()) {
				if (isDraft) {
					// The server may have created it under an ID of its own, which then takes the draft's place. Otherwise
					// the draft keeps its data for another try
					const registered = await recoverRegistration(mac, payload.id, known, payload.id, settle);

					if (registered !== null) {
						unset({ id: payload.id });

						return registered;
					}
				} else {
					// A display that was cached as saved may have been written
					settle();

					await readBacks.confirm([payload.id]);
				}
			}

			throw e;
		} finally {
			settle();
			semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.id);
			locks.release(payload.id, token);
			registrationLocks.release(mac, registrationToken);
		}
	};

	const remove = async (payload: IDisplaysRemoveActionPayload): Promise<boolean> => {
		const busyReason = busy(payload.id);

		if (busyReason !== null) {
			throw new DisplaysException(busyReason);
		}

		if (!Object.keys(data.value).includes(payload.id)) {
			return true;
		}

		const recordToRemove = data.value[payload.id];

		if (recordToRemove?.draft) {
			unset({ id: payload.id });

			return true;
		}

		// Held through the read after a failure too, so a second removal of this ID cannot start meanwhile
		const token = locks.acquire(payload.id, 'remove') as symbol;

		semaphore.value.deleting.push(payload.id);

		delete data.value[payload.id];

		// While the request is on its way no read may put the display back
		const mark = order.begin(payload.id);

		const settle = once(() => order.settle(payload.id));

		try {
			let failure: DisplaysApiException;

			try {
				const { response } = await backend.client.DELETE(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/displays/{id}`, {
					params: {
						path: {
							id: payload.id,
						},
					},
				});

				if (response.status === 204) {
					// Recorded as a deletion, so no read sent before this point can bring the display back - unless an
					// event wrote the display after the request was sent: that recreated or updated display is newer
					if (order.result(payload.id, mark, true)) {
						delete data.value[payload.id];
					} else if (payload.id in data.value) {
						settle();

						await readBacks.confirm([payload.id]);
					}

					return true;
				}

				failure = new DisplaysApiException('Remove display failed.', response.status);
			} catch (e) {
				// The request never got a response (network error): the display may well still exist
				failure = new DisplaysApiException('Remove display failed.', null, e as Error);
			}

			// A deletion event arrived while the request was pending: the display is gone whatever the request said
			if (order.removedSince(payload.id, mark)) {
				delete data.value[payload.id];

				return true;
			}

			// Deleting failed: put the record back, unless an event wrote a newer one meanwhile
			if (recordToRemove && order.result(payload.id, mark)) {
				data.value[payload.id] = recordToRemove;
			}

			// Then read it back with a fresh request, settled first so the read is newer than the removal. A 404
			// says the display is gone, which completes the removal; any other failure keeps the restored record
			settle();

			await readBacks.confirm([payload.id]);

			// Gone: the read found it missing, or a deletion event arrived while the read was pending
			if (!(payload.id in data.value) && order.removedSince(payload.id, mark)) {
				return true;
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
	 * The per-display alternative was one request each, which the backend's shared
	 * rate limit rejects past thirty - so a large selection failed halfway through
	 * with no way to tell which half. The outcome is reported per display because
	 * the backend still refuses individual displays for individual reasons.
	 */
	const bulkRemove = async (payload: IDisplaysBulkRemoveActionPayload): Promise<IDisplaysBulkResult> => {
		// Drafts were never sent to the backend, so they are dropped here and
		// counted as done rather than handed to an endpoint that would correctly
		// report them as unknown.
		const drafts: string[] = [];
		const persisted: string[] = [];
		// A display already being created, updated or removed is left to that operation, which owns its lock, and
		// reported as not removed: that removal may still fail, and any other write must finish before it can go
		const refused: IDisplaysBulkResult['failed'] = [];

		// An ID named twice would be locked twice and released once
		for (const id of uniqueIds(payload.ids)) {
			const busyReason = busy(id);

			if (busyReason !== null) {
				refused.push({ id, reason: busyReason });

				continue;
			}

			const record = data.value[id];

			if (record === undefined) {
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
			const { data: responseData, error } = await request.send(
				backend.client.POST(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/displays/bulk-remove`, {
					body: { data: { ids: persisted } },
				})
			);

			if (typeof error !== 'undefined' || typeof responseData === 'undefined') {
				throw new DisplaysApiException('Received unexpected response.');
			}

			const result = DisplaysBulkResultSchema.parse(responseData.data);

			const blocked: string[] = [];

			for (const id of result.succeeded) {
				const mark = marks.get(id);

				if (mark === undefined) {
					continue;
				}

				// An event written after the request was sent (a recreated or updated display) is newer than this outcome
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
		} catch (e) {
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

			throw new DisplaysApiException('Failed to remove displays.', null, e as Error);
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

	const getTokens = async (payload: IDisplaysGetActionPayload): Promise<IDisplayToken[]> => {
		try {
			const {
				data: responseData,
				error,
				response,
			} = await backend.client.GET(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/displays/{id}/tokens`, {
				params: {
					path: { id: payload.id },
				},
			});

			if (typeof responseData !== 'undefined') {
				// Transform the response to match our token type
				return responseData.data.map((token: unknown) => {
					const t = token as Record<string, unknown>;
					return {
						id: t.id as string,
						owner_type: t.owner_type as string,
						owner_id: t.owner_id as string | null,
						name: t.name as string,
						description: t.description as string | null,
						expires_at: t.expires_at as string | null,
						last_used_at: (t.last_used_at as string | null) ?? null,
						revoked: t.revoked as boolean,
						created_at: t.created_at as string,
						updated_at: (t.updated_at as string | null) ?? null,
					};
				});
			}

			const errorReason: string | null = error ? 'Failed to fetch display tokens.' : 'Failed to fetch display tokens.';

			throw new DisplaysApiException(errorReason, response.status);
		} catch (e) {
			if (e instanceof DisplaysApiException) {
				throw e;
			}
			throw new DisplaysApiException('Failed to fetch display tokens.');
		}
	};

	const revokeToken = async (payload: IDisplaysRevokeTokenActionPayload): Promise<boolean> => {
		try {
			const { response } = await backend.client.POST(`/${MODULES_PREFIX}/${DISPLAYS_MODULE_PREFIX}/displays/{id}/revoke-token`, {
				params: {
					path: { id: payload.id },
				},
			});

			if (response.status === 204) {
				// Trigger token refresh for this display
				refreshTokensForDisplay({ id: payload.id });
				return true;
			}

			throw new DisplaysApiException('Failed to revoke display token.', response.status);
		} catch (e) {
			if (e instanceof DisplaysApiException) {
				throw e;
			}
			throw new DisplaysApiException('Failed to revoke display token.');
		}
	};

	const refreshTokensForDisplay = (payload: IDisplaysGetActionPayload): void => {
		// Update the refresh trigger to notify composables that tokens need to be refreshed
		tokenRefreshTriggers.value = {
			...tokenRefreshTriggers.value,
			[payload.id]: (tokenRefreshTriggers.value[payload.id] ?? 0) + 1,
		};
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
		tokenRefreshTriggers,
		firstLoadFinished,
		getting,
		fetching,
		findAll,
		findById,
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
		getTokens,
		revokeToken,
		refreshTokensForDisplay,
	};
});

export const registerDisplaysStore = (pinia: Pinia): Store<string, IDisplaysStoreState, object, IDisplaysStoreActions> => {
	return useDisplays(pinia);
};
