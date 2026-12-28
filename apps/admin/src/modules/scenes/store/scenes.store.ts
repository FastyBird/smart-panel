import { ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { isEqual, once } from 'lodash';

import { MODULES_PREFIX } from '../../../app.constants';
import {
	createListReadBack,
	createReadBackRetry,
	createReadPacer,
	createRecordLocks,
	createRecordOrder,
	createWriteRequest,
	retryAfterSeconds,
	SocketDisconnectedError,
	uniqueIds,
	useBackend,
	useLogger,
	useSockets,
} from '../../../common';
import { CommandHandlerName, CommandType, SCENES_MODULE_PREFIX, SCENE_TRIGGER_ANSWER_TIMEOUT } from '../scenes.constants';
import { ScenesApiException, ScenesException, ScenesUnconfirmedException, ScenesValidationException } from '../scenes.exceptions';
import { SceneExecutionResultStatus } from '../../../openapi.constants';

import { useScenesActionsStore } from './scenes.actions.store';
import type { ISceneAction, ISceneActionRes } from './scenes.actions.store.types';
import { transformSceneActionResponse } from './scenes.actions.transformers';
import {
	SceneCreateReqSchema,
	ScenesAddActionPayloadSchema,
	ScenesBulkResultSchema,
	SceneSchema,
	ScenesEditActionPayloadSchema,
	SceneUpdateReqSchema,
} from './scenes.store.schemas';
import type {
	IScene,
	ISceneExecutionResult,
	ISceneRes,
	IScenesAddActionPayload,
	IScenesBulkRemoveActionPayload,
	IScenesBulkResult,
	IScenesBulkSetEnabledActionPayload,
	IScenesEditActionPayload,
	IScenesGetActionPayload,
	IScenesOnEventActionPayload,
	IScenesRemoveActionPayload,
	IScenesSaveActionPayload,
	IScenesSetActionPayload,
	IScenesStateSemaphore,
	IScenesStoreActions,
	IScenesStoreState,
	IScenesTriggerActionPayload,
	IScenesUnsetActionPayload,
} from './scenes.store.types';
import { transformSceneCreateRequest, transformSceneResponse, transformSceneUpdateRequest } from './scenes.transformers';

export type ScenesStoreSetup = IScenesStoreState & IScenesStoreActions;

const createDefaultSemaphore = (): IScenesStateSemaphore => ({
	fetching: {
		items: false,
		item: [],
	},
	creating: [],
	updating: [],
	deleting: [],
	triggering: [],
});

export const useScenesStore = defineStore<'scenes_module-scenes', ScenesStoreSetup>('scenes_module-scenes', (): ScenesStoreSetup => {
	const backend = useBackend();
	const actionsStore = useScenesActionsStore();
	const logger = useLogger();

	// A scene response carries the scene's whole action list: store it, and drop the cached actions it no
	// longer has, so a deletion missed while the socket was down does not linger in counts and lists. An action
	// written after the request started (created, edited, removed or an event) is newer than the response: it
	// stays as the store has it. Null when an entry does not even name its action: the list then cannot tell which
	// cached actions are gone
	const readSceneActions = (
		sceneId: IScene['id'],
		actionsData: ISceneActionRes[]
	): { sceneId: IScene['id']; actions: ISceneAction[]; unreadableIds: ISceneAction['id'][] } | null => {
		const actions: ISceneAction[] = [];
		const unreadable: ISceneAction['id'][] = [];

		for (const actionData of actionsData) {
			try {
				actions.push(transformSceneActionResponse(actionData));
			} catch (e) {
				logger.error('Failed to transform scene action:', e);

				const id: unknown = (actionData as Partial<ISceneActionRes> | null)?.id;

				if (typeof id !== 'string') {
					return null;
				}

				unreadable.push(id);
			}
		}

		return { sceneId, actions, unreadableIds: unreadable };
	};

	const syncSceneActions = (sceneId: IScene['id'], actionsData: ISceneActionRes[], startMark: number): void => {
		const snapshot = readSceneActions(sceneId, actionsData);

		if (snapshot !== null) {
			actionsStore.reconcileScene(sceneId, snapshot.actions, startMark, snapshot.unreadableIds);
		}
	};

	const { sendCommand } = useSockets();

	const semaphore = ref<IScenesStateSemaphore>(createDefaultSemaphore());

	const firstLoad = ref<boolean>(false);

	const data = ref<Map<IScene['id'], IScene>>(new Map());

	const firstLoadFinished = (): boolean => firstLoad.value;

	const getting = (id: IScene['id']): boolean => semaphore.value.fetching.item.includes(id);

	const fetching = (): boolean => semaphore.value.fetching.items;

	const findAll = (): IScene[] => Array.from(data.value.values());

	// Orders every write and read of a scene (see createRecordOrder): a list or detail response is applied to a
	// scene, or drops it, only when nothing newer touched the scene since its request started - neither a local
	// write, an event, a deletion, nor a newer read. A scene's actions are ordered by the actions store
	const order = createRecordOrder<IScene['id']>();

	// One mutation lock per scene, held by its create, update, save or removal until the request settles. Any other
	// write of the scene is refused meanwhile, so a failed edit always rolls back to the version it replaced, never to
	// another pending edit's unsaved change, and bulk operations leave busy scenes out
	const locks = createRecordLocks<IScene['id'], 'create' | 'update' | 'save' | 'remove'>();

	const busyReasons = {
		create: 'Scene is already being created.',
		update: 'Scene is already being updated.',
		save: 'Scene is already being saved.',
		remove: 'Scene is already being removed.',
	} as const;

	// Why a write of the scene is refused now, or null when no other write holds its lock
	const busy = (id: IScene['id']): string | null => {
		const kind = locks.holder(id);

		return kind === null ? null : busyReasons[kind];
	};

	const findById = (id: IScene['id']): IScene | null => data.value.get(id) ?? null;

	const findBySpace = (primarySpaceId: IScene['primarySpaceId']): IScene[] => {
		return Array.from(data.value.values()).filter((scene) => scene.primarySpaceId === primarySpaceId);
	};

	const pendingGetPromises: Record<string, Promise<IScene>> = {};

	const pendingFetchPromises: Record<string, Promise<IScene[]>> = {};

	const onEvent = (payload: IScenesOnEventActionPayload): IScene => {
		const scene = set({
			id: payload.id,
			data: transformSceneResponse(payload.data as ISceneRes, SceneSchema),
		});

		// The backend sends no event of their own for the actions created with a scene: the scene's event is their
		// only report, so its action list is reconciled as the newest snapshot of them
		if (payload.withActions && Array.isArray(payload.data.actions)) {
			syncSceneActions(scene.id, payload.data.actions as ISceneActionRes[], actionsStore.changeMark());
		}

		return scene;
	};

	const set = (payload: IScenesSetActionPayload): IScene => {
		const scene = store(payload);

		order.write(scene.id);

		return scene;
	};

	// The newest trigger time seen per scene. A trigger is no write of the scene, so it does not order its reads: a
	// list, detail or edit response sent before the trigger carries an older time and must not replace it
	const triggeredAt = new Map<IScene['id'], Date>();

	const withNewestTrigger = (scene: IScene): IScene => {
		const seen = triggeredAt.get(scene.id);
		const incoming = scene.lastTriggeredAt;

		if (seen !== undefined && (incoming === null || seen.getTime() > incoming.getTime())) {
			return { ...scene, lastTriggeredAt: seen };
		}

		if (incoming !== null) {
			triggeredAt.set(scene.id, incoming);
		}

		return scene;
	};

	const store = (payload: IScenesSetActionPayload): IScene => {
		const existingScene = data.value.get(payload.id);

		if (existingScene) {
			const parsed = SceneSchema.safeParse({ ...existingScene, ...payload.data });

			if (!parsed.success) {
				logger.error('Schema validation failed with:', parsed.error);

				throw new ScenesValidationException('Failed to insert scene.');
			}

			const scene = withNewestTrigger(parsed.data);

			data.value.set(scene.id, scene);
			return scene;
		}

		const parsed = SceneSchema.safeParse({ ...payload.data, id: payload.id });

		if (!parsed.success) {
			logger.error('Schema validation failed with:', parsed.error);

			throw new ScenesValidationException('Failed to insert scene.');
		}

		const scene = withNewestTrigger(parsed.data);

		data.value.set(scene.id, scene);
		return scene;
	};

	// The scene is gone - by its event, a list without it, or a removal the server confirmed: so are its actions, even
	// one whose write is still on its way, and an older read of the scene's actions cannot bring any of them back. Its
	// order is the caller's: each path records the deletion its own way
	// Drops the scenes with their actions, the actions of all of them in one pass
	const dropScenes = (ids: IScene['id'][]): void => {
		if (ids.length === 0) {
			return;
		}

		for (const id of ids) {
			data.value.delete(id);
			triggeredAt.delete(id);
		}

		actionsStore.unsetForScenes(ids);
	};

	const dropScene = (id: IScene['id']): void => {
		dropScenes([id]);
	};

	const unset = (payload: IScenesUnsetActionPayload): void => {
		dropScene(payload.id);
		order.remove(payload.id);
	};

	const markTriggered = (payload: { id: IScene['id']; at: Date }): IScene | null => {
		const current = data.value.get(payload.id);

		// Not cached yet (its list or detail read may still be on its way): keep the time, so the response that brings
		// the scene, sent before the trigger, takes it instead of its older one
		if (!current) {
			const seen = triggeredAt.get(payload.id);

			if (seen === undefined || payload.at.getTime() > seen.getTime()) {
				triggeredAt.set(payload.id, payload.at);
			}

			return null;
		}

		const scene = withNewestTrigger({ ...current, lastTriggeredAt: payload.at });

		data.value.set(payload.id, scene);

		return scene;
	};

	// Reads a scene back from the server, to learn what it really holds after a write whose outcome is unknown. The
	// caller settles its own write first, so the read is newer than it, while a write made during the read still wins.
	// A found scene is stored with its actions reconciled as `get` does, a 404 drops it with its actions; resolves whether
	// the response was applied, so false when the read itself failed or something newer touched the scene. Always a request of its own, never one sent before the caller's write
	const readBack = async (id: IScene['id']): Promise<boolean> => {
		const actionsMark = actionsStore.changeMark();
		const mark = order.mark();

		try {
			const { data: responseData, response } = await backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{id}`, {
				params: { path: { id } },
			});

			if (typeof responseData !== 'undefined') {
				const transformed = transformSceneResponse(responseData.data, SceneSchema);

				const applied = order.read(transformed.id, mark);

				if (applied) {
					store({ id: transformed.id, data: transformed });
				}

				// Its actions are ordered on their own, but a scene that is gone does not get them back
				if (data.value.has(transformed.id) && Array.isArray(responseData.data.actions)) {
					syncSceneActions(transformed.id, responseData.data.actions as ISceneActionRes[], actionsMark);
				}

				return applied;
			}

			if (response.status === 404 && order.read(id, mark, true)) {
				dropScene(id);

				return true;
			}

			// Throttled: the retry waits as long as the backend asked
			if (response.status === 429) {
				throw new ScenesApiException('Scene read back was throttled.', 429, null, retryAfterSeconds(response));
			}

			return false;
		} catch (e) {
			logger.error('Failed to read back a scene:', e);

			if (e instanceof ScenesApiException && e.code === 429) {
				throw e;
			}

			return false;
		}
	};

	// A write the server confirmed whose result a write made during the request blocked (an event renaming the scene
	// before the server deleted, edited, enabled or disabled it), or an edit whose outcome is unknown: read each one
	// back, settled first so the read is newer than the write. A 404 drops it with its actions, a scene that is there is
	// stored as the server holds it. A read that failed, or was refused because an event arrived meanwhile, is sent again
	// later, so a stale or deleted scene does not stay cached. A draft lives only here and is never read back
	const worthReading = (id: IScene['id']): boolean => findById(id)?.draft === false;

	// Every read-back of a scene goes through it, its retries too, so they share the backend's detail read limit
	const detailReads = createReadPacer();

	const readBacks = createReadBackRetry<IScene['id']>((id) => readBack(id), { needed: worthReading, pacer: detailReads });

	// A create that failed, yet may have gone through: nothing is cached for it, so it is worth reading until a draft
	// takes its ID
	const confirmCreate = (id: IScene['id']): Promise<boolean> => readBacks.confirm([id], (known) => findById(known)?.draft !== true);

	// A bulk write whose outcome is unknown: one list read tells what the server holds
	const listReadBacks = createListReadBack<IScene['id']>(
		async () => {
			try {
				return (await readList()).refused;
			} catch (e) {
				if (e instanceof ScenesValidationException) {
					return null;
				}

				throw e;
			}
		},
		readBacks,
		{ needed: worthReading, pacer: detailReads }
	);

	// Applies the response of a create, edit or save the server confirmed, started at `mark`. An event written after the
	// request was sent keeps its version, but it may predate the change, so unless it says the same the scene is read
	// back once the write has settled. A scene an event deleted meanwhile stays deleted
	const applyConfirmed = async (scene: IScene, mark: number, settle: () => void): Promise<IScene> => {
		if (order.result(scene.id, mark)) {
			return store({ id: scene.id, data: scene });
		}

		const known = findById(scene.id);

		if (known !== null && !isEqual(known, scene)) {
			settle();

			await readBacks.confirm([scene.id]);
		}

		return findById(scene.id) ?? scene;
	};

	const get = async (payload: IScenesGetActionPayload): Promise<IScene> => {
		const existingPromise = pendingGetPromises[payload.id];
		if (existingPromise) {
			return existingPromise;
		}

		const getPromise = (async (): Promise<IScene> => {
			if (semaphore.value.fetching.item.includes(payload.id)) {
				throw new ScenesApiException('Already fetching scene.');
			}

			semaphore.value.fetching.item.push(payload.id);

			const startMark = actionsStore.changeMark();
			const sceneReadMark = order.mark();

			// The scene was removed, or a newer list no longer had it, after this read was sent
			const gone = (): boolean => order.removedSince(payload.id, sceneReadMark) || order.omittedSince(payload.id, sceneReadMark);

			try {
				const { data: responseData, response } = await backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{id}`, {
					params: { path: { id: payload.id } },
				});

				if (typeof responseData === 'undefined') {
					// The status tells a scene that is gone from one that could not be read
					throw new ScenesApiException('Received unexpected response.', response?.status ?? null);
				}

				const sceneData = responseData.data;
				const transformed = transformSceneResponse(sceneData, SceneSchema);

				// A read, not a local write: applied only when nothing touched the scene since it was sent - an edit, an
				// event, a deletion or a newer list. Once applied, an older list neither drops nor overwrites the scene
				if (order.read(transformed.id, sceneReadMark)) {
					store({
						id: transformed.id,
						data: transformed,
					});
				}

				const scene = data.value.get(transformed.id);

				// Its actions are ordered on their own, but a scene that is gone does not get them back
				if (scene && sceneData.actions && Array.isArray(sceneData.actions)) {
					syncSceneActions(transformed.id, sceneData.actions as ISceneActionRes[], startMark);
				}

				// Refused because the scene was removed, or a newer list no longer had it
				if (!scene && gone()) {
					throw new ScenesApiException('Scene not found.', 404);
				}

				return scene ?? transformed;
			} catch (e) {
				// Also when the store holds the scene: the reader has to know that it was not read again
				throw e instanceof ScenesApiException && e.code === 404 ? e : new ScenesApiException('Failed to get scene.', null, e as Error);
			} finally {
				semaphore.value.fetching.item = semaphore.value.fetching.item.filter((id) => id !== payload.id);
			}
		})();

		pendingGetPromises[payload.id] = getPromise;

		try {
			return await getPromise;
		} finally {
			delete pendingGetPromises[payload.id];
		}
	};

	// One read of the whole list, never shared with another. Resolves with the cached scenes it returned and those whose
	// entry was refused because something touched them since it was sent
	const readList = async (): Promise<{ scenes: IScene[]; refused: Set<IScene['id']> }> => {
		const startMark = actionsStore.changeMark();
		const sceneStartMark = order.mark();

		const { data: responseData } = await backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes`);

		if (typeof responseData === 'undefined') {
			throw new ScenesApiException('Received unexpected response.');
		}

		const scenes: IScene[] = [];
		const fetched = new Set<IScene['id']>();
		const refused = new Set<IScene['id']>();
		const actionSnapshots: NonNullable<ReturnType<typeof readSceneActions>>[] = [];

		// Every scene is read before any is applied: one the store cannot read fails the whole list and leaves the
		// cache as it was
		const transformedScenes = responseData.data.map((sceneData) => ({ sceneData, transformed: transformSceneResponse(sceneData, SceneSchema) }));

		for (const { sceneData, transformed } of transformedScenes) {
			fetched.add(transformed.id);

			// Each returned scene is applied only when nothing touched it since the request started: an edit,
			// an event, a deletion or a newer single read keeps the store's version
			if (order.read(transformed.id, sceneStartMark)) {
				store({
					id: transformed.id,
					data: transformed,
				});
			} else {
				refused.add(transformed.id);
			}

			const scene = data.value.get(transformed.id);

			if (!scene) {
				continue;
			}

			scenes.push(scene);

			if (sceneData.actions && Array.isArray(sceneData.actions)) {
				const snapshot = readSceneActions(transformed.id, sceneData.actions as ISceneActionRes[]);

				if (snapshot !== null) {
					actionSnapshots.push(snapshot);
				}
			}
		}

		// The response is the whole collection, so anything missing from it is gone.
		// Merging alone would keep a deleted scene on screen whenever its event was
		// missed - which is exactly the case after the browser has been asleep.
		const missing: IScene['id'][] = [];

		for (const [knownId, known] of data.value.entries()) {
			// A draft lives only here, and a scene still being created, or written or read after the request
			// started, is newer than the response. The drop is recorded, so an older read does not restore it
			if (known.draft || fetched.has(knownId)) {
				continue;
			}

			if (order.read(knownId, sceneStartMark, true)) {
				missing.push(knownId);
			} else {
				refused.add(knownId);
			}
		}

		dropScenes(missing);

		// A detail read sent before this list cannot bring back a scene the list did not have, cached or not
		order.collection(sceneStartMark, fetched);

		// One pass over the cached actions for the whole list
		actionsStore.reconcileScenes(actionSnapshots, startMark);

		firstLoad.value = true;

		return { scenes, refused };
	};

	const fetch = async (): Promise<IScene[]> => {
		const cacheKey = 'all';

		const existingPromise = pendingFetchPromises[cacheKey];
		if (existingPromise) {
			return existingPromise;
		}

		const fetchPromise = (async (): Promise<IScene[]> => {
			if (semaphore.value.fetching.items) {
				throw new ScenesApiException('Already fetching scenes.');
			}

			semaphore.value.fetching.items = true;

			try {
				return (await readList()).scenes;
			} catch (e) {
				throw new ScenesApiException('Failed to fetch scenes.', null, e as Error);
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

	const add = async (payload: IScenesAddActionPayload): Promise<IScene> => {
		const parsedPayload = ScenesAddActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new ScenesValidationException('Failed to add scene.');
		}

		const { id, draft, data: sceneData } = parsedPayload.data;

		// The scene is cached, locked and sent under the top-level ID: a different one in its data would split the
		// record from its lock
		if (sceneData.id !== undefined && sceneData.id !== id) {
			logger.error('Scene data names another ID than the scene');

			throw new ScenesValidationException('Failed to add scene.');
		}

		const busyReason = busy(id);

		if (busyReason !== null) {
			throw new ScenesException(busyReason);
		}

		const scene = set({
			id,
			data: {
				...sceneData,
				id,
				draft,
				primarySpaceId: sceneData.primarySpaceId ?? null,
				enabled: sceneData.enabled ?? true,
				triggerable: true,
				editable: true,
				lastTriggeredAt: null,
				createdAt: new Date(),
				updatedAt: null,
			},
		});

		if (draft) {
			return scene;
		}

		// Held until the request settles, so the scene cannot be edited or removed before it exists on the server
		const token = locks.acquire(id, 'create') as symbol;

		semaphore.value.creating.push(id);

		// While the request is on its way no read may drop the new scene
		const mark = order.begin(id);
		const settle = once(() => order.settle(id));

		const request = createWriteRequest();

		try {
			const createData = transformSceneCreateRequest({ ...sceneData, id }, SceneCreateReqSchema);

			const { data: responseData } = await request.send(
				backend.client.POST(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes`, {
					body: { data: createData },
				})
			);

			if (typeof responseData === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const transformed = transformSceneResponse(responseData.data, SceneSchema);

			// Remove the temporary client-generated entry if server returned a different ID
			if (transformed.id !== id) {
				unset({ id });
			}

			return await applyConfirmed(transformed, mark, settle);
		} catch (e) {
			if (order.result(id, mark, true)) {
				data.value.delete(id);
			}

			// The server may have created it all the same
			if (request.unresolved()) {
				settle();

				await confirmCreate(id);
			}

			throw new ScenesApiException('Failed to create scene.', null, e as Error);
		} finally {
			semaphore.value.creating = semaphore.value.creating.filter((item) => item !== id);
			settle();
			locks.release(id, token);
		}
	};

	const edit = async (payload: IScenesEditActionPayload): Promise<IScene> => {
		const parsedPayload = ScenesEditActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new ScenesValidationException('Failed to edit scene.');
		}

		const { id, data: sceneData } = parsedPayload.data;

		const busyReason = busy(id);

		if (busyReason !== null) {
			throw new ScenesException(busyReason);
		}

		const existingRecord = data.value.get(id);

		if (!existingRecord) {
			throw new ScenesApiException('Scene not found.');
		}

		const scene = set({
			id,
			data: {
				...existingRecord,
				...sceneData,
			},
		});

		if (existingRecord.draft) {
			return scene;
		}

		const token = locks.acquire(id, 'update') as symbol;

		semaphore.value.updating.push(id);

		const mark = order.begin(id);

		const settle = once(() => order.settle(id));

		const request = createWriteRequest();

		try {
			const updateData = transformSceneUpdateRequest(sceneData, SceneUpdateReqSchema);

			const { data: responseData } = await request.send(
				backend.client.PATCH(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{id}`, {
					params: { path: { id } },
					body: { data: updateData },
				})
			);

			if (typeof responseData === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const transformed = transformSceneResponse(responseData.data, SceneSchema);

			// A list refused while the edit was on its way did not have the scene: it may have been deleted elsewhere since
			const omitted = order.missingSince(id, mark);

			const updated = await applyConfirmed(transformed, mark, settle);

			if (omitted && findById(id) !== null) {
				settle();

				await readBacks.confirm([id]);
			}

			return findById(id) ?? updated;
		} catch (e) {
			const omitted = order.missingSince(id, mark);

			// Undo the rejected change, unless an event wrote a newer version (or deleted the scene) meanwhile. A trigger
			// is no edit: storing keeps its newer trigger time
			if (order.result(id, mark)) {
				store({
					id,
					data: existingRecord,
				});
			}

			// The server may have saved the change all the same, or a list refused meanwhile no longer had the scene: read
			// it back, settled first so the read is newer than the change. A 404 says it is gone, so it is dropped
			if (request.unresolved() || (omitted && findById(id) !== null)) {
				settle();

				await readBacks.confirm([id]);
			}

			throw new ScenesApiException('Failed to update scene.', null, e as Error);
		} finally {
			semaphore.value.updating = semaphore.value.updating.filter((item) => item !== id);

			settle();
			locks.release(id, token);
		}
	};

	const save = async (payload: IScenesSaveActionPayload): Promise<IScene> => {
		const existingRecord = data.value.get(payload.id);

		if (!existingRecord) {
			throw new ScenesApiException('Scene not found.');
		}

		if (!existingRecord.draft) {
			throw new ScenesApiException('Scene is not a draft.');
		}

		const busyReason = busy(payload.id);

		if (busyReason !== null) {
			throw new ScenesException(busyReason);
		}

		const token = locks.acquire(payload.id, 'save') as symbol;

		semaphore.value.creating.push(payload.id);

		const mark = order.begin(payload.id);
		const settle = once(() => order.settle(payload.id));

		try {
			const createData = transformSceneCreateRequest(existingRecord, SceneCreateReqSchema);

			const { data: responseData } = await backend.client.POST(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes`, {
				body: { data: createData },
			});

			if (typeof responseData === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const transformed = transformSceneResponse(responseData.data, SceneSchema);

			// Remove the draft entry if server returned a different ID
			if (transformed.id !== payload.id) {
				unset({ id: payload.id });
			}

			return await applyConfirmed(transformed, mark, settle);
		} catch (e) {
			// The draft keeps its data for another try, so it is never read back
			throw new ScenesApiException('Failed to save scene.', null, e as Error);
		} finally {
			semaphore.value.creating = semaphore.value.creating.filter((item) => item !== payload.id);
			settle();
			locks.release(payload.id, token);
		}
	};

	const remove = async (payload: IScenesRemoveActionPayload): Promise<void> => {
		const busyReason = busy(payload.id);

		if (busyReason !== null) {
			throw new ScenesException(busyReason);
		}

		const existingRecord = data.value.get(payload.id);

		if (!existingRecord) {
			return;
		}

		if (existingRecord.draft) {
			unset({ id: payload.id });
			return;
		}

		const token = locks.acquire(payload.id, 'remove') as symbol;

		semaphore.value.deleting.push(payload.id);

		// While the request is on its way no read may overwrite the scene; its success is recorded as a deletion
		const mark = order.begin(payload.id);

		const settle = once(() => order.settle(payload.id));

		const request = createWriteRequest();

		try {
			const { error: apiError } = await request.send(
				backend.client.DELETE(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{id}`, {
					params: { path: { id: payload.id } },
				})
			);

			if (typeof apiError !== 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			// An event written after the request was sent (a recreated or updated scene) is newer than this response
			if (order.result(payload.id, mark, true)) {
				dropScene(payload.id);
			} else if (data.value.has(payload.id)) {
				settle();

				await readBacks.confirm([payload.id]);
			}
		} catch (e) {
			// The server may have deleted the scene all the same: read it back, settled first so the read is newer than
			// the removal. A 404 drops it
			if (request.unresolved()) {
				settle();

				await readBacks.confirm([payload.id]);
			}

			// Gone: the read found it missing, or a deletion event arrived meanwhile
			if (!data.value.has(payload.id) && order.removedSince(payload.id, mark)) {
				return;
			}

			throw new ScenesApiException('Failed to remove scene.', null, e as Error);
		} finally {
			settle();

			semaphore.value.deleting = semaphore.value.deleting.filter((item) => item !== payload.id);
			locks.release(payload.id, token);
		}
	};

	/**
	 * Removes a selection in one request.
	 *
	 * The per-scene alternative was one request each, which the backend's shared
	 * rate limit rejects past thirty - so a large selection failed halfway
	 * through with no way to tell which half. The outcome is reported per scene
	 * because the backend still refuses individual scenes for individual reasons,
	 * a non-editable one above all.
	 */
	const bulkRemove = async (payload: IScenesBulkRemoveActionPayload): Promise<IScenesBulkResult> => {
		// Drafts were never sent to the backend, so they are dropped here and
		// counted as done rather than handed to an endpoint that would correctly
		// report them as unknown.
		const drafts: string[] = [];
		const persisted: string[] = [];
		// A scene already being created, updated or removed is left to that operation, which owns its lock, and
		// reported as not removed: that removal may still fail, and any other write must finish before it can go
		const refused: IScenesBulkResult['failed'] = [];

		// An ID named twice would be locked twice and released once
		for (const id of uniqueIds(payload.ids)) {
			const busyReason = busy(id);

			if (busyReason !== null) {
				refused.push({ id, reason: busyReason });

				continue;
			}

			const record = data.value.get(id);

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
			const { data: responseBody, error } = await request.send(
				backend.client.POST(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/bulk-remove`, {
					body: { data: { ids: persisted } },
				})
			);

			if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const result = ScenesBulkResultSchema.parse(responseBody.data);

			const removed: IScene['id'][] = [];
			const blocked: string[] = [];

			for (const id of result.succeeded) {
				const mark = marks.get(id);

				if (mark === undefined) {
					continue;
				}

				// An event written after the request was sent (a recreated or updated scene) is newer than this outcome
				if (order.result(id, mark, true)) {
					removed.push(id);
				} else if (data.value.has(id)) {
					blocked.push(id);
				}
			}

			dropScenes(removed);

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

			throw new ScenesApiException('Failed to remove scenes.', null, e as Error);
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

	/**
	 * Enables or disables a selection in one request. Same reasoning as
	 * `bulkRemove`.
	 */
	const bulkSetEnabled = async (payload: IScenesBulkSetEnabledActionPayload): Promise<IScenesBulkResult> => {
		const persisted: string[] = [];
		// A scene another write holds is left to it and reported as not updated
		const refused: IScenesBulkResult['failed'] = [];

		// An ID named twice would be locked twice and released once
		for (const id of uniqueIds(payload.ids)) {
			const record = data.value.get(id);

			if (record === undefined || record.draft) {
				continue;
			}

			const busyReason = busy(id);

			if (busyReason !== null) {
				refused.push({ id, reason: busyReason });

				continue;
			}

			persisted.push(id);
		}

		if (persisted.length === 0) {
			return { succeeded: [], failed: refused };
		}

		// Each ID is free (checked above) and named once, so every lock is taken
		const tokens = locks.acquireAll(persisted, 'update') as Map<string, symbol>;

		semaphore.value.updating.push(...persisted);

		const marks = order.beginAll(persisted);

		// The writes settled early, before their read-back
		const settledIds = new Set<IScene['id']>();

		const request = createWriteRequest();

		try {
			const { data: responseBody, error } = await request.send(
				backend.client.POST(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/bulk-update`, {
					body: { data: { ids: persisted, enabled: payload.enabled } },
				})
			);

			if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const result = ScenesBulkResultSchema.parse(responseBody.data);

			// The response carries only the outcome, so the local records are nudged
			// to the state the backend just confirmed instead of being re-fetched one
			// by one - which would reintroduce the request storm this endpoint exists
			// to remove.
			const blocked: IScene['id'][] = [];

			for (const id of result.succeeded) {
				const record = data.value.get(id);

				if (record === undefined) {
					continue;
				}

				// An event written after the request was sent is newer than this outcome
				if (order.result(id, marks.get(id) ?? 0)) {
					data.value.set(id, { ...record, enabled: payload.enabled });
				} else {
					blocked.push(id);
				}
			}

			// The event may predate the change (a rename sent before the server enabled the scene), so the confirmed
			// value is not lost: they are read back with one list read once their own write has settled, newer than both
			for (const id of blocked) {
				order.settle(id);
				settledIds.add(id);
			}

			await listReadBacks.confirm(blocked);

			return { succeeded: result.succeeded, failed: [...refused, ...result.failed] };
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

			throw new ScenesApiException('Failed to update scenes.', null, e as Error);
		} finally {
			for (const [id, token] of tokens) {
				if (!settledIds.has(id)) {
					order.settle(id);
				}

				locks.release(id, token);
			}

			semaphore.value.updating = semaphore.value.updating.filter((item) => !persisted.includes(item));
		}
	};

	const trigger = async (payload: IScenesTriggerActionPayload): Promise<ISceneExecutionResult> => {
		const existingRecord = data.value.get(payload.id);

		if (!existingRecord) {
			throw new ScenesApiException('Scene not found.');
		}

		if (!existingRecord.triggerable) {
			throw new ScenesApiException('Scene is not triggerable.');
		}

		semaphore.value.triggering.push(payload.id);

		// The server also answers with success when only some of the actions failed
		let counts: Partial<Pick<ISceneExecutionResult, 'total_actions' | 'successful_actions' | 'failed_actions'>> = {};

		try {
			const result = await sendCommand(
				CommandType.TRIGGER_SCENE,
				{
					sceneId: payload.id,
				},
				CommandHandlerName.TRIGGER_SCENE,
				SCENE_TRIGGER_ANSWER_TIMEOUT,
				(data: unknown): void => {
					counts = data ?? {};
				}
			).catch((error: unknown) => {
				// Without a connection nothing was sent. Otherwise only the answer is missing, and the trigger time follows
				// with the SCENE_TRIGGERED event once the scene has finished
				throw error instanceof SocketDisconnectedError
					? error
					: new ScenesUnconfirmedException('The scene has not finished in time.', error as Error);
			});

			if (result !== true) {
				throw new ScenesApiException(typeof result === 'string' ? result : 'Failed to trigger scene.');
			}

			// The command reports no time and this browser's clock is no server time (the store keeps the newest one it
			// saw): read the scene back for the trigger time the server recorded, as its SCENE_TRIGGERED event also brings.
			// A fresh request: a pending `get` sent before the trigger would bring the older time.
			// It queues with the other read backs, so it waits out a throttled backend like them
			// Not for a scene no longer cached: a create that lost its answer may be reading it back, by a rule of its own
			// that this read would replace
			if (worthReading(payload.id)) {
				void readBacks.confirm([payload.id]);
			}

			const { total_actions = actionsStore.findForScene(payload.id).length, failed_actions = 0 } = counts;

			return {
				scene_id: payload.id,
				status: failed_actions > 0 ? SceneExecutionResultStatus.partially_completed : SceneExecutionResultStatus.completed,
				triggered_at: new Date().toISOString(),
				completed_at: new Date().toISOString(),
				triggered_by: payload.source || 'websocket',
				total_actions,
				successful_actions: counts.successful_actions ?? total_actions - failed_actions,
				failed_actions,
				action_results: [],
				error: null,
			};
		} catch (e) {
			if (e instanceof ScenesUnconfirmedException) {
				throw e;
			}

			throw new ScenesApiException('Failed to trigger scene.', null, e as Error);
		} finally {
			semaphore.value.triggering = semaphore.value.triggering.filter((item) => item !== payload.id);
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
		findBySpace,
		onEvent,
		set,
		unset,
		markTriggered,
		get,
		fetch,
		add,
		edit,
		save,
		remove,
		bulkRemove,
		bulkSetEnabled,
		trigger,
	};
});

export const registerScenesStore = (pinia: Pinia): Store<string, IScenesStoreState, object, IScenesStoreActions> => {
	return useScenesStore(pinia);
};
