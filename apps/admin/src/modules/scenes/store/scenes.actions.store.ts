import { computed, ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { isEqual, isUndefined, omitBy, once } from 'lodash';

import {
	createReadBackRetry,
	createRecordLocks,
	createRecordOrder,
	createWriteRequest,
	useBackend,
	useLogger,
} from '../../../common';
import { MODULES_PREFIX } from '../../../app.constants';
import { SCENES_MODULE_PREFIX } from '../scenes.constants';
import { ScenesApiException, ScenesException, ScenesValidationException } from '../scenes.exceptions';

import {
	SceneActionCreateReqSchema,
	SceneActionSchema,
	SceneActionUpdateReqSchema,
	ScenesActionsAddActionPayloadSchema,
	ScenesActionsEditActionPayloadSchema,
} from './scenes.actions.store.schemas';
import type {
	ScenesActionsStoreSetup,
	ISceneAction,
	ISceneActionCreateReq,
	ISceneActionRes,
	ISceneActionUpdateReq,
	IScenesActionsAddActionPayload,
	IScenesActionsEditActionPayload,
	IScenesActionsFetchActionPayload,
	IScenesActionsGetActionPayload,
	IScenesActionsOnEventActionPayload,
	IScenesActionsRemoveActionPayload,
	IScenesActionsSaveActionPayload,
	IScenesActionsSetActionPayload,
	IScenesActionsStateSemaphore,
	IScenesActionsStoreActions,
	IScenesActionsStoreState,
	IScenesActionsUnsetActionPayload,
} from './scenes.actions.store.types';
import { transformSceneActionResponse } from './scenes.actions.transformers';
import type { IScene } from './scenes.store.types';

const createDefaultSemaphore = (): IScenesActionsStateSemaphore => ({
	fetching: {
		items: [],
		item: [],
	},
	creating: [],
	updating: [],
	deleting: [],
});

export const useScenesActionsStore = defineStore<'scenes_module-scenes_actions', ScenesActionsStoreSetup>(
	'scenes_module-scenes_actions',
	(): ScenesActionsStoreSetup => {
		const backend = useBackend();
		const logger = useLogger();

		const semaphore = ref<IScenesActionsStateSemaphore>(createDefaultSemaphore());

		const firstLoad = ref<IScene['id'][]>([]);

		const data = ref<{ [key: ISceneAction['id']]: ISceneAction }>({});

		const firstLoadFinished = (sceneId: IScene['id']): boolean => firstLoad.value.includes(sceneId);

		const getting = (id: ISceneAction['id']): boolean => semaphore.value.fetching.item.includes(id);

		const fetching = (sceneId: IScene['id']): boolean => semaphore.value.fetching.items.includes(sceneId);

		const findAll = (): ISceneAction[] => Object.values(data.value);

		// Cached actions grouped by scene and sorted, rebuilt once per change of the cache rather than on every lookup,
		// so a list asking for each row's actions does not walk and sort the whole cache once per row
		const byScene = computed<Map<IScene['id'], ISceneAction[]>>(() => {
			const groups = new Map<IScene['id'], ISceneAction[]>();

			for (const action of Object.values(data.value ?? {})) {
				const group = groups.get(action.scene);

				if (group) {
					group.push(action);
				} else {
					groups.set(action.scene, [action]);
				}
			}

			for (const group of groups.values()) {
				group.sort((a, b) => a.order - b.order);
			}

			return groups;
		});

		// A copy, so a caller sorting or splicing it never changes the shared index
		const findForScene = (sceneId: IScene['id']): ISceneAction[] => [...(byScene.value.get(sceneId) ?? [])];

		const countForScene = (sceneId: IScene['id']): number => byScene.value.get(sceneId)?.length ?? 0;

		const findById = (id: ISceneAction['id']): ISceneAction | null => data.value[id] ?? null;

		// Orders every write and read of an action (see createRecordOrder): a response is applied to an action only
		// when nothing newer touched it since its request started. A response that holds a scene's whole action list
		// therefore neither drops a just-created action nor brings back a just-removed one
		const order = createRecordOrder<string>();

		// A scene's whole action list is ordered as a record of its own, so an older list or single read leaves alone
		// an action a newer list no longer had, even one that was never cached
		const sceneKey = (sceneId: IScene['id']): string => `scene:${sceneId}`;

		// When each scene was last dropped. Kept when a scene comes back under the same ID: that one is another scene
		const sceneDroppedAt = new Map<IScene['id'], number>();

		// Whether the scene was dropped (its deletion confirmed, see unset) after `mark`, also when it was recreated since.
		// A response to a request sent before then belongs to a scene that is gone, so none of its actions may come back
		// from it, not even one that was never cached or that the server gave a new ID
		const sceneDroppedSince = (sceneId: IScene['id'], mark: number): boolean => (sceneDroppedAt.get(sceneId) ?? 0) > mark;

		// Actions a scene snapshot no longer had while their edit was on its way: read back once the edit has settled
		const omittedWhileEdited = new Set<ISceneAction['id']>();

		// Asks to apply the response of an action's own write request (create, update, save, removal), started at
		// `mark`, or the rollback after its failure: refused once the action's scene was dropped after the request was
		// sent, otherwise ordered like any write result (see createRecordOrder)
		const writeResult = (sceneId: IScene['id'], id: ISceneAction['id'], mark: number, removal = false): boolean =>
			!sceneDroppedSince(sceneId, mark) && order.result(id, mark, removal);

		// Asks to apply a read of one action, sent at `mark`, to the cache - its record or, with `removal`, a 404 that
		// drops it. Refused when anything newer touched the action (a write, an applied read) or any of `sceneIds`:
		// a newer snapshot of the scene's whole action list may hold the action as unreadable, which keeps it without
		// touching its own mark. A response that keeps the action is refused too once one of those scenes was dropped
		// after `since` (the mark of the write request a recovery read follows)
		const readResult = (
			sceneIds: IScene['id'][],
			id: ISceneAction['id'],
			mark: number,
			options: { since?: number; removal?: boolean } = {}
		): boolean => {
			const since = Math.min(mark, options.since ?? mark);

			const sceneAllows = (sceneId: IScene['id']): boolean =>
				!order.newer(sceneKey(sceneId), mark) && (options.removal === true || !sceneDroppedSince(sceneId, since));

			return sceneIds.every(sceneAllows) && order.read(id, mark, options.removal);
		};

		const changeMark = (): number => order.mark();

		const changedSince = (id: ISceneAction['id'], mark: number): boolean => order.newer(id, mark);

		// One mutation lock per action, held by its create, update, save or removal until it has read the server
		// version back after a failure. Any other write of the action is refused meanwhile, so a failed removal always
		// puts back the record it took and a failed edit rolls back its own change. Each lock is owned by the
		// operation that took it
		const locks = createRecordLocks<ISceneAction['id'], 'create' | 'update' | 'save' | 'remove'>();

		const busyReasons = {
			create: 'Action is already being created.',
			update: 'Action is already being updated.',
			save: 'Action is already being saved.',
			remove: 'Action is already being removed.',
		} as const;

		// Why a write of the action is refused now, or null when no other write holds its lock
		const busy = (id: ISceneAction['id']): string | null => {
			const kind = locks.holder(id);

			return kind === null ? null : busyReasons[kind];
		};

		// Applies several scene snapshots taken by one read in a single pass: the cached actions are grouped by scene
		// once, so a scenes list does not walk the whole cache for each of its scenes
		const reconcileScenes = (
			snapshots: { sceneId: IScene['id']; actions: ISceneAction[]; unreadableIds?: ISceneAction['id'][] }[],
			mark: number
		): void => {
			// A snapshot started earlier than the one already applied holds nothing newer than it
			const applicable = snapshots.filter((snapshot) => order.read(sceneKey(snapshot.sceneId), mark));

			if (applicable.length === 0) {
				return;
			}

			const next = { ...(data.value ?? {}) };

			const cachedByScene = new Map<IScene['id'], ISceneAction['id'][]>(applicable.map((snapshot) => [snapshot.sceneId, []]));

			for (const [id, action] of Object.entries(next)) {
				cachedByScene.get(action.scene)?.push(id);
			}

			for (const { sceneId, actions, unreadableIds = [] } of applicable) {
				const returned = new Set<ISceneAction['id']>([...actions.map((action) => action.id), ...unreadableIds]);

				// The response is the scene's whole action list: drop its cached actions that are gone, except those
				// touched after it started. A draft lives only here: the backend never returns it, so it stays until
				// it is saved or discarded
				for (const id of cachedByScene.get(sceneId) ?? []) {
					if (next[id]?.draft || returned.has(id)) {
						continue;
					}

					if (order.read(id, mark, true)) {
						delete next[id];
					} else if (locks.holder(id) === 'update') {
						omittedWhileEdited.add(id);
					}
				}

				for (const action of actions) {
					if (order.read(action.id, mark)) {
						next[action.id] = action;
					}
				}

				// The snapshot has these too, only not in a form the store can read: the cached action stays, ordered like
				// any other the snapshot returned
				for (const id of unreadableIds) {
					order.read(id, mark);
				}
			}

			data.value = next;
		};

		const reconcileScene = (sceneId: IScene['id'], actions: ISceneAction[], mark: number, unreadableIds: ISceneAction['id'][] = []): void => {
			reconcileScenes([{ sceneId, actions, unreadableIds }], mark);
		};

		const pendingGetPromises: Record<string, Promise<ISceneAction>> = {};

		const pendingFetchPromises: Record<string, Promise<ISceneAction[]>> = {};

		const onEvent = (payload: IScenesActionsOnEventActionPayload): ISceneAction => {
			return set({
				id: payload.id,
				data: transformSceneActionResponse(payload.data as ISceneActionRes),
			});
		};

		const set = (payload: IScenesActionsSetActionPayload): ISceneAction => {
			if (payload.id && data.value && payload.id in data.value) {
				const parsed = SceneActionSchema.safeParse({ ...data.value[payload.id], ...payload.data });

				if (!parsed.success) {
					logger.error('Schema validation failed with:', parsed.error);

					throw new ScenesValidationException('Failed to insert scene action.');
				}

				order.write(parsed.data.id);
				return (data.value[parsed.data.id] = parsed.data);
			}

			const parsed = SceneActionSchema.safeParse({ ...payload.data, id: payload.id });

			if (!parsed.success) {
				logger.error('Schema validation failed with:', parsed.error);

				throw new ScenesValidationException('Failed to insert scene action.');
			}

			data.value = data.value ?? {};

			order.write(parsed.data.id);
			return (data.value[parsed.data.id] = parsed.data);
		};

		const unset = (payload: IScenesActionsUnsetActionPayload): void => {
			if (!data.value) {
				return;
			}

			// Given an ID, only that action goes, even with its scene: replacing a saved draft must not drop the
			// scene's other actions
			if (payload.id !== undefined) {
				delete data.value[payload.id];
				order.remove(payload.id);

				return;
			} else if (payload.sceneId !== undefined) {
				unsetForScenes([payload.sceneId]);

				return;
			}

			throw new ScenesException('You have to provide at least scene or action id');
		};

		// The scenes are gone: drops all their actions in one pass over the cache, so dropping many scenes at once
		// (a list omitting them, a bulk removal) does not rebuild the per-scene index once per scene. An older list or
		// single read of their actions, sent before now, cannot insert any of them, not even one that was never cached
		const unsetForScenes = (sceneIds: Iterable<IScene['id']>): void => {
			const scenes = new Set(sceneIds);

			if (scenes.size === 0 || !data.value) {
				return;
			}

			for (const sceneId of scenes) {
				sceneDroppedAt.set(sceneId, order.remove(sceneKey(sceneId)));
			}

			for (const [id, action] of Object.entries(data.value)) {
				if (scenes.has(action.scene)) {
					delete data.value[id];
					order.remove(id);
				}
			}
		};

		// One GET of an action, never shared with another. It is applied only when nothing newer touched the action
		// since it was sent, neither a write nor a snapshot of its scene, and it never blocks a newer snapshot. With
		// `dropMissing`, a 404 drops the action under the same rule. A read recovering after a write request passes that
		// request's mark as `since`: its response is refused too when the scene was dropped after the request was sent.
		// Resolves with the action read and whether its response was applied to the cache
		const read = async (
			payload: IScenesActionsGetActionPayload,
			options: { dropMissing?: boolean; since?: number } = {}
		): Promise<{ action: ISceneAction; applied: boolean }> => {
			semaphore.value.fetching.item.push(payload.id);

			const mark = order.mark();

			try {
				const {
					data: responseData,
					error,
					response,
				} = await backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{sceneId}/actions/{id}`, {
					params: {
						path: { sceneId: payload.sceneId, id: payload.id },
					},
				});

				if (typeof responseData !== 'undefined') {
					const transformed = transformSceneActionResponse(responseData.data);

					const applied = readResult([payload.sceneId, transformed.scene], transformed.id, mark, { since: options.since });

					if (applied) {
						data.value[transformed.id] = transformed;
					}

					const known = findById(transformed.id);

					// Refused because the action was removed, or its scene was: it is gone
					if (known === null && (order.removedSince(transformed.id, mark) || sceneDroppedSince(transformed.scene, mark))) {
						throw new ScenesApiException('Scene action not found.', 404);
					}

					return { action: known ?? transformed, applied };
				}

				if (options.dropMissing && response.status === 404 && readResult([payload.sceneId], payload.id, mark, { removal: true })) {
					delete data.value[payload.id];
				}

				let errorReason: string | null = 'Failed to fetch scene action.';

				if (error) {
					if (typeof error === "object" && error !== null && "message" in error) { errorReason = String(error.message); }
				}

				throw new ScenesApiException(errorReason, response.status);
			} finally {
				// Only this read's entry: a fresh recovery read may run beside a deduplicated one
				const index = semaphore.value.fetching.item.indexOf(payload.id);

				if (index !== -1) {
					semaphore.value.fetching.item.splice(index, 1);
				}
			}
		};

		// The request each action's read-back follows: where to read the action, and the mark of the write it recovers from
		const readBackOrigins = new Map<ISceneAction['id'], { sceneId: IScene['id']; since: number; draft?: boolean }>();

		// A write the server confirmed whose result a write made during the request blocked (an event renaming the
		// action before the server deleted or edited it), or a failed write whose outcome is unknown: read each one back,
		// settled first so the read is newer than the write. A 404 drops it, an action that is there is stored as the
		// server holds it. A read that failed, or was refused because an event arrived meanwhile, is sent again later, so
		// a stale or deleted action does not stay cached. A draft is read back only after its save may have gone through
		// (see confirmDraft), and a 404 leaves it as it is
		const readBacks = createReadBackRetry<ISceneAction['id']>(
			async (id) => {
				const origin = readBackOrigins.get(id);

				if (origin === undefined) {
					return true;
				}

				try {
					return (await read({ id, sceneId: origin.sceneId }, { dropMissing: !origin.draft, since: origin.since })).applied;
				} catch (e) {
					// Not on the server, and nothing but a draft is cached here
					if (e instanceof ScenesApiException && e.code === 404 && (origin.draft || findById(id) === null)) {
						return true;
					}

					throw e;
				}
			},
			{ needed: (id) => findById(id)?.draft === false }
		);

		const confirmAction = (id: ISceneAction['id'], sceneId: IScene['id'], since: number): Promise<boolean> => {
			readBackOrigins.set(id, { sceneId, since });

			return readBacks.confirm([id]);
		};

		// A create that failed, yet may have gone through: nothing is cached for it, so it is worth reading until a draft
		// takes its ID or its scene is gone
		const confirmCreate = (id: ISceneAction['id'], sceneId: IScene['id'], since: number): Promise<boolean> => {
			readBackOrigins.set(id, { sceneId, since });

			return readBacks.confirm([id], (known) => findById(known)?.draft !== true && !sceneDroppedSince(sceneId, since));
		};

		// A draft whose save failed, yet may have gone through under the draft's ID: read back until it is found saved or
		// missing, the draft is changed or dropped, or its scene is gone. Found, it takes the draft's place
		const confirmDraft = (id: ISceneAction['id'], sceneId: IScene['id'], since: number): Promise<boolean> => {
			const draft = findById(id);

			readBackOrigins.set(id, { sceneId, since, draft: true });

			return readBacks.confirm([id], (known) => draft !== null && findById(known) === draft && !sceneDroppedSince(sceneId, since));
		};

		// Applies the response of a create, edit or save the server confirmed, started at `mark`. An event written after the
		// request was sent keeps its version, but it may predate the change, so unless it says the same the action is read
		// back once the write has settled. An action an event deleted meanwhile, or whose scene was dropped, stays gone.
		// Pass `requestedId` for a create or save: the local record goes when the server gave the action another ID
		const applyConfirmed = async (
			sceneId: IScene['id'],
			action: ISceneAction,
			mark: number,
			settle: () => void,
			requestedId: ISceneAction['id'] = action.id
		): Promise<ISceneAction> => {
			const blocked: ISceneAction['id'][] = [];

			if (requestedId !== action.id) {
				if (writeResult(sceneId, requestedId, mark, true)) {
					delete data.value[requestedId];
				} else if (requestedId in data.value) {
					blocked.push(requestedId);
				}
			}

			if (writeResult(sceneId, action.id, mark)) {
				data.value[action.id] = action;
			} else {
				const known = findById(action.id);

				if (known !== null && !isEqual(known, action)) {
					blocked.push(action.id);
				}
			}

			if (blocked.length > 0) {
				settle();

				await Promise.all(blocked.map((id) => confirmAction(id, sceneId, mark)));
			}

			return findById(action.id) ?? action;
		};

		const get = async (payload: IScenesActionsGetActionPayload): Promise<ISceneAction> => {
			const existingPromise = pendingGetPromises[payload.id];
			if (existingPromise) {
				return existingPromise;
			}

			const getPromise = (async (): Promise<ISceneAction> => {
				if (semaphore.value.fetching.item.includes(payload.id)) {
					throw new ScenesApiException('Already fetching scene action.');
				}

				return (await read(payload)).action;
			})();

			pendingGetPromises[payload.id] = getPromise;

			try {
				return await getPromise;
			} finally {
				delete pendingGetPromises[payload.id];
			}
		};

		const fetch = async (payload: IScenesActionsFetchActionPayload): Promise<ISceneAction[]> => {
			const existingPromise = pendingFetchPromises[payload.sceneId];
			if (payload.sceneId && existingPromise) {
				return existingPromise;
			}

			const fetchPromise = (async (): Promise<ISceneAction[]> => {
				if (semaphore.value.fetching.items.includes(payload.sceneId)) {
					throw new ScenesApiException('Already fetching actions.');
				}

				semaphore.value.fetching.items.push(payload.sceneId);

				firstLoad.value = firstLoad.value.filter((item) => item !== payload.sceneId);
				firstLoad.value = [...new Set(firstLoad.value)];

				const startMark = changeMark();

				try {
					const {
						data: responseData,
						error,
						response,
					} = await backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{sceneId}/actions`, {
						params: {
							path: { sceneId: payload.sceneId },
						},
					});

					if (typeof responseData !== 'undefined') {
						firstLoad.value.push(payload.sceneId);
						firstLoad.value = [...new Set(firstLoad.value)];

						reconcileScene(
							payload.sceneId,
							responseData.data.map((action) => transformSceneActionResponse(action)),
							startMark
						);

						return findForScene(payload.sceneId);
					}

					let errorReason: string | null = 'Failed to fetch scene actions.';

					if (error) {
						if (typeof error === "object" && error !== null && "message" in error) { errorReason = String(error.message); }
					}

					throw new ScenesApiException(errorReason, response.status);
				} finally {
					semaphore.value.fetching.items = semaphore.value.fetching.items.filter((item) => item !== payload.sceneId);
				}
			})();

			pendingFetchPromises[payload.sceneId] = fetchPromise;

			try {
				return await fetchPromise;
			} finally {
				delete pendingFetchPromises[payload.sceneId];
			}
		};

		const add = async (payload: IScenesActionsAddActionPayload): Promise<ISceneAction> => {
			const parsedPayload = ScenesActionsAddActionPayloadSchema.safeParse(payload);

			if (!parsedPayload.success) {
				logger.error('Schema validation failed with:', parsedPayload.error);

				throw new ScenesValidationException('Failed to add action.');
			}

			const parsedNewItem = SceneActionSchema.safeParse({
				...payload.data,
				id: parsedPayload.data.id,
				scene: parsedPayload.data.sceneId,
				draft: parsedPayload.data.draft,
				createdAt: new Date(),
			});

			if (!parsedNewItem.success) {
				logger.error('Schema validation failed with:', parsedNewItem.error);

				throw new ScenesValidationException('Failed to add scene action.');
			}

			const id = parsedNewItem.data.id;

			const busyReason = busy(id);

			if (busyReason !== null) {
				throw new ScenesException(busyReason);
			}

			data.value[id] = parsedNewItem.data;

			if (parsedNewItem.data.draft) {
				order.write(id);

				return parsedNewItem.data;
			}

			// Held until the request settles, so the action cannot be edited or removed before it exists on the server
			const token = locks.acquire(id, 'create') as symbol;

			semaphore.value.creating.push(id);

			// While the request is on its way no read may drop the new action
			const mark = order.begin(id);
			const settle = once(() => order.settle(id));

			const request = createWriteRequest();

			try {
				let failure: ScenesApiException;

				try {
					const {
						data: responseData,
						error,
						response,
					} = await request.send(
						backend.client.POST(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{sceneId}/actions`, {
							params: {
								path: { sceneId: payload.sceneId },
							},
							body: {
								data: transformSceneActionCreateRequest(parsedNewItem.data),
							},
						})
					);

					if (typeof responseData !== 'undefined') {
						const transformed = transformSceneActionResponse(responseData.data);

						return await applyConfirmed(payload.sceneId, transformed, mark, settle, id);
					}

					let errorReason: string | null = 'Failed to create scene action.';

					if (error) {
						if (typeof error === "object" && error !== null && "message" in error) { errorReason = String(error.message); }
					}

					failure = new ScenesApiException(errorReason, response.status);
				} catch (e) {
					// The request never got a response (network error): it failed like an error response does
					failure = new ScenesApiException('Failed to create scene action.', null, e as Error);
				}

				// Record could not be created on api, we have to remove it from a database, unless an event wrote a
				// newer version meanwhile
				if (order.result(id, mark, true)) {
					delete data.value[id];
				}

				// The server may have created it all the same
				if (request.unresolved()) {
					settle();

					await confirmCreate(id, payload.sceneId, mark);
				}

				throw failure;
			} finally {
				semaphore.value.creating = semaphore.value.creating.filter((item) => item !== id);
				settle();
				locks.release(id, token);
			}
		};

		const edit = async (payload: IScenesActionsEditActionPayload): Promise<ISceneAction> => {
			const busyReason = busy(payload.id);

			if (busyReason !== null) {
				throw new ScenesException(busyReason);
			}

			if (!(payload.id in data.value)) {
				throw new ScenesException('Failed to get scene action data to update.');
			}

			const parsedPayload = ScenesActionsEditActionPayloadSchema.safeParse(payload);

			if (!parsedPayload.success) {
				logger.error('Schema validation failed with:', parsedPayload.error);

				throw new ScenesValidationException('Failed to edit scene action.');
			}

			const parsedEditedItem = SceneActionSchema.safeParse({
				...data.value[payload.id],
				...omitBy(payload.data, isUndefined),
			});

			if (!parsedEditedItem.success) {
				logger.error('Schema validation failed with:', parsedEditedItem.error);

				throw new ScenesValidationException('Failed to edit scene action.');
			}

			const previous = data.value[payload.id];

			data.value[parsedEditedItem.data.id] = parsedEditedItem.data;

			if (parsedEditedItem.data.draft) {
				order.write(payload.id);

				return parsedEditedItem.data;
			}

			const token = locks.acquire(payload.id, 'update') as symbol;

			omittedWhileEdited.delete(payload.id);

			semaphore.value.updating.push(payload.id);

			const mark = order.begin(payload.id);

			const settle = once(() => order.settle(payload.id));

			try {
				let failure: ScenesApiException;

				try {
					const {
						data: responseData,
						error,
						response,
					} = await backend.client.PATCH(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{sceneId}/actions/{id}`, {
						params: {
							path: { sceneId: payload.sceneId, id: payload.id },
						},
						body: {
							data: transformSceneActionUpdateRequest(parsedEditedItem.data),
						},
					});

					if (typeof responseData !== 'undefined') {
						const transformed = transformSceneActionResponse(responseData.data);

						const updated = await applyConfirmed(payload.sceneId, transformed, mark, settle);

						// A scene snapshot refused during the edit did not have the action: the server may have deleted it since
						if (omittedWhileEdited.has(payload.id) && findById(payload.id) !== null) {
							settle();

							await confirmAction(payload.id, payload.sceneId, mark);
						}

						return findById(payload.id) ?? updated;
					}

					let errorReason: string | null = 'Failed to update scene action.';

					if (error) {
						if (typeof error === "object" && error !== null && "message" in error) { errorReason = String(error.message); }
					}

					failure = new ScenesApiException(errorReason, response.status);
				} catch (e) {
					// The request never got a response (network error): the change may not have been saved
					failure = new ScenesApiException('Failed to update scene action.', null, e as Error);
				}

				// Updating the record on api failed: put back the version from before the change, unless an event or a newer
				// snapshot wrote a newer version or its scene was dropped meanwhile
				if (writeResult(payload.sceneId, payload.id, mark)) {
					data.value[payload.id] = previous;
				}

				// Then read the server version, settled first so the read is newer than the failed change, while a write
				// made during the read still wins over it. A 404 says the action is gone (removed elsewhere), so it is dropped
				settle();

				await confirmAction(payload.id, payload.sceneId, mark);

				throw failure;
			} finally {
				settle();

				semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.id);
				locks.release(payload.id, token);
			}
		};

		const save = async (payload: IScenesActionsSaveActionPayload): Promise<ISceneAction> => {
			const busyReason = busy(payload.id);

			if (busyReason !== null) {
				throw new ScenesException(busyReason);
			}

			if (!(payload.id in data.value)) {
				throw new ScenesException('Failed to get scene action data to save.');
			}

			const parsedSaveItem = SceneActionSchema.safeParse(data.value[payload.id]);

			if (!parsedSaveItem.success) {
				logger.error('Schema validation failed with:', parsedSaveItem.error);

				throw new ScenesValidationException('Failed to save scene action.');
			}

			const token = locks.acquire(payload.id, 'save') as symbol;

			semaphore.value.updating.push(payload.id);

			const mark = order.begin(payload.id);
			const settle = once(() => order.settle(payload.id));

			const request = createWriteRequest();

			try {
				const {
					data: responseData,
					error,
					response,
				} = await request.send(
					backend.client.POST(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{sceneId}/actions`, {
						params: {
							path: { sceneId: parsedSaveItem.data.scene },
						},
						body: {
							data: transformSceneActionCreateRequest(parsedSaveItem.data),
						},
					})
				);

				if (typeof responseData !== 'undefined') {
					const transformed = transformSceneActionResponse(responseData.data);

					return await applyConfirmed(parsedSaveItem.data.scene, transformed, mark, settle, payload.id);
				}

				let errorReason: string | null = 'Failed to create scene action.';

				if (error) {
					if (typeof error === "object" && error !== null && "message" in error) { errorReason = String(error.message); }
				}

				throw new ScenesApiException(errorReason, response.status);
			} catch (e) {
				if (request.unresolved()) {
					settle();

					if (parsedSaveItem.data.draft) {
						// The server may have saved it all the same. Otherwise the draft keeps its data for another try
						await confirmDraft(payload.id, parsedSaveItem.data.scene, mark);

						const saved = findById(payload.id);

						if (saved !== null && !saved.draft) {
							return saved;
						}
					} else {
						// An action that was cached as saved may have been written
						await confirmAction(payload.id, parsedSaveItem.data.scene, mark);
					}
				}

				throw e;
			} finally {
				settle();
				semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.id);
				locks.release(payload.id, token);
			}
		};

		const remove = async (payload: IScenesActionsRemoveActionPayload): Promise<boolean> => {
			const busyReason = busy(payload.id);

			if (busyReason !== null) {
				throw new ScenesException(busyReason);
			}

			if (!Object.keys(data.value).includes(payload.id)) {
				return true;
			}

			const recordToRemove = data.value[payload.id];

			if (recordToRemove?.draft) {
				unset({ id: payload.id });

				return true;
			}

			// Held through the read after a failure too, so a second removal cannot report success meanwhile
			const token = locks.acquire(payload.id, 'remove') as symbol;

			semaphore.value.deleting.push(payload.id);

			delete data.value[payload.id];

			// While the request is on its way no read may put the action back
			const mark = order.begin(payload.id);

			const settle = once(() => order.settle(payload.id));

			try {
				let failure: ScenesApiException;

				try {
					const { error, response } = await backend.client.DELETE(
						`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{sceneId}/actions/{id}`,
						{
							params: {
								path: { sceneId: payload.sceneId, id: payload.id },
							},
						}
					);

					if (response.status === 204) {
						// Recorded as a deletion, so no read sent before this point can bring the action back - unless an
						// event wrote the action after the request was sent: that recreated or updated action is newer
						if (writeResult(payload.sceneId, payload.id, mark, true)) {
							delete data.value[payload.id];
						} else if (payload.id in data.value) {
							// A write made during the request blocked the eviction (an event editing the action before the
							// server deleted it): read it back, settled first so the read is newer than the removal. A 404
							// drops it, an action that is really there (recreated) stays
							settle();

							await confirmAction(payload.id, payload.sceneId, mark);
						}

						return true;
					}

					let errorReason: string | null = 'Remove action failed.';

					if (error) {
						if (typeof error === "object" && error !== null && "message" in error) { errorReason = String(error.message); }
					}

					failure = new ScenesApiException(errorReason, response.status);
				} catch (e) {
					// The request never got a response (network error): the action may well still exist
					failure = new ScenesApiException('Remove action failed.', null, e as Error);
				}

				// A deletion event arrived while the request was pending, or the action's scene was dropped: the action
				// is gone whatever the request said. One cached since the scene was dropped belongs to its recreation
				if (order.removedSince(payload.id, mark)) {
					delete data.value[payload.id];

					return true;
				}

				if (sceneDroppedSince(payload.sceneId, mark)) {
					return true;
				}

				// Deleting failed: put the record back, unless an event wrote a newer one meanwhile
				if (recordToRemove && writeResult(payload.sceneId, payload.id, mark)) {
					data.value[payload.id] = recordToRemove;
				}

				// Then read the server version back with a fresh request, settled first so the read is newer than the
				// removal. A 404 says the action is gone, which completes the removal
				settle();

				await confirmAction(payload.id, payload.sceneId, mark);

				// Gone: the read found it missing, or a deletion event or its scene's drop arrived while the read was pending.
				// One cached since the scene was dropped belongs to its recreation
				if (sceneDroppedSince(payload.sceneId, mark) || (!(payload.id in data.value) && order.removedSince(payload.id, mark))) {
					return true;
				}

				throw failure;
			} finally {
				settle();

				semaphore.value.deleting = semaphore.value.deleting.filter((item) => item !== payload.id);
				locks.release(payload.id, token);
			}
		};

		return {
			semaphore,
			firstLoad,
			data,
			firstLoadFinished,
			getting,
			fetching,
			findAll,
			findForScene,
			countForScene,
			findById,
			changeMark,
			changedSince,
			reconcileScene,
			reconcileScenes,
			onEvent,
			set,
			unset,
			unsetForScenes,
			get,
			fetch,
			add,
			edit,
			save,
			remove,
		};
	}
);

export const registerScenesActionsStore = (pinia: Pinia): Store<string, IScenesActionsStoreState, object, IScenesActionsStoreActions> => {
	return useScenesActionsStore(pinia);
};

// Known fields that should not be sent as plugin-specific fields
const INTERNAL_ACTION_FIELDS = new Set(['id', 'draft', 'scene', 'createdAt', 'updatedAt']);

// Convert camelCase to snake_case
const camelToSnake = (str: string): string => str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

// Helper functions for API request transformation
const transformSceneActionCreateRequest = (action: ISceneAction): ISceneActionCreateReq => {
	// Extract plugin-specific fields and convert to snake_case
	const extraFields: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(action)) {
		if (!INTERNAL_ACTION_FIELDS.has(key) && !['type', 'configuration', 'order', 'enabled'].includes(key)) {
			extraFields[camelToSnake(key)] = value;
		}
	}

	const parsed = SceneActionCreateReqSchema.safeParse({
		id: action.id,
		type: action.type,
		configuration: action.configuration,
		order: action.order,
		enabled: action.enabled,
		...extraFields,
	});

	if (!parsed.success) {
		throw new ScenesValidationException('Failed to transform scene action create request.');
	}

	return parsed.data;
};

const transformSceneActionUpdateRequest = (action: ISceneAction): ISceneActionUpdateReq => {
	// Extract plugin-specific fields and convert to snake_case
	const extraFields: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(action)) {
		if (!INTERNAL_ACTION_FIELDS.has(key) && !['type', 'configuration', 'order', 'enabled'].includes(key)) {
			extraFields[camelToSnake(key)] = value;
		}
	}

	const parsed = SceneActionUpdateReqSchema.safeParse({
		type: action.type,
		configuration: action.configuration,
		order: action.order,
		enabled: action.enabled,
		...extraFields,
	});

	if (!parsed.success) {
		throw new ScenesValidationException('Failed to transform scene action update request.');
	}

	return parsed.data;
};
