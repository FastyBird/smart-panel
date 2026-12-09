import { ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { MODULES_PREFIX } from '../../../app.constants';
import { useBackend, useLogger, useSockets } from '../../../common';
import { CommandHandlerName, CommandType, SCENES_MODULE_PREFIX } from '../scenes.constants';
import { ScenesApiException, ScenesValidationException } from '../scenes.exceptions';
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
	// stays as the store has it
	const readSceneActions = (
		sceneId: IScene['id'],
		actionsData: ISceneActionRes[]
	): { sceneId: IScene['id']; actions: ISceneAction[]; unreadableIds: ISceneAction['id'][] } => {
		const actions: ISceneAction[] = [];
		const unreadable: ISceneAction['id'][] = [];

		for (const actionData of actionsData) {
			try {
				actions.push(transformSceneActionResponse(actionData));
			} catch (e) {
				unreadable.push(actionData.id);

				logger.error('Failed to transform scene action:', e);
			}
		}

		return { sceneId, actions, unreadableIds: unreadable };
	};

	const syncSceneActions = (sceneId: IScene['id'], actionsData: ISceneActionRes[], startMark: number): void => {
		const { actions, unreadableIds } = readSceneActions(sceneId, actionsData);

		actionsStore.reconcileScene(sceneId, actions, startMark, unreadableIds);
	};

	const { sendCommand } = useSockets();

	const semaphore = ref<IScenesStateSemaphore>(createDefaultSemaphore());

	const firstLoad = ref<boolean>(false);

	const data = ref<Map<IScene['id'], IScene>>(new Map());

	const firstLoadFinished = (): boolean => firstLoad.value;

	const getting = (id: IScene['id']): boolean => semaphore.value.fetching.item.includes(id);

	const fetching = (): boolean => semaphore.value.fetching.items;

	const findAll = (): IScene[] => Array.from(data.value.values());

	// Every write to a scene takes the next number, and a list read takes one when it starts. The list response
	// drops only the scenes it does not have that were last written before it started: a scene created (or
	// otherwise written) while it was on its way is newer than it
	let sceneSeq = 0;

	const sceneChangedAt = new Map<IScene['id'], number>();

	// Reads are ordered apart from writes: a single scene read is not a local write. Holds the start mark of the
	// newest read applied to each scene, so a list that started before that read leaves the scene in place, while
	// a list that started after it may still drop it
	const sceneReadAt = new Map<IScene['id'], number>();

	// The start mark of the newest list read that dropped each scene: a single scene read started before it is
	// older than that removal and does not bring the scene back
	const sceneListRemovedAt = new Map<IScene['id'], number>();

	const findById = (id: IScene['id']): IScene | null => data.value.get(id) ?? null;

	const findBySpace = (primarySpaceId: IScene['primarySpaceId']): IScene[] => {
		return Array.from(data.value.values()).filter((scene) => scene.primarySpaceId === primarySpaceId);
	};

	const pendingGetPromises: Record<string, Promise<IScene>> = {};

	const pendingFetchPromises: Record<string, Promise<IScene[]>> = {};

	const onEvent = (payload: IScenesOnEventActionPayload): IScene => {
		return set({
			id: payload.id,
			data: transformSceneResponse(payload.data as ISceneRes, SceneSchema),
		});
	};

	const set = (payload: IScenesSetActionPayload): IScene => {
		const scene = store(payload);

		sceneChangedAt.set(scene.id, ++sceneSeq);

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

			data.value.set(parsed.data.id, parsed.data);
			return parsed.data;
		}

		const parsed = SceneSchema.safeParse({ ...payload.data, id: payload.id });

		if (!parsed.success) {
			logger.error('Schema validation failed with:', parsed.error);

			throw new ScenesValidationException('Failed to insert scene.');
		}

		data.value.set(parsed.data.id, parsed.data);
		return parsed.data;
	};

	const unset = (payload: IScenesUnsetActionPayload): void => {
		data.value.delete(payload.id);
		sceneChangedAt.set(payload.id, ++sceneSeq);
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

			const existingRecord = data.value.get(payload.id);

			const startMark = actionsStore.changeMark();
			const sceneReadMark = ++sceneSeq;

			try {
				const { data: responseData } = await backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{id}`, {
					params: { path: { id: payload.id } },
				});

				if (typeof responseData === 'undefined') {
					throw new ScenesApiException('Received unexpected response.');
				}

				const sceneData = responseData.data;
				const transformed = transformSceneResponse(sceneData, SceneSchema);

				// A newer list already found the scene gone: this older read does not restore it
				if ((sceneListRemovedAt.get(transformed.id) ?? 0) > sceneReadMark) {
					return transformed;
				}

				// A read, not a local write: a list that started before it keeps the scene, a newer list may drop it
				const scene = store({
					id: transformed.id,
					data: transformed,
				});

				sceneReadAt.set(scene.id, Math.max(sceneReadAt.get(scene.id) ?? 0, sceneReadMark));

				if (sceneData.actions && Array.isArray(sceneData.actions)) {
					syncSceneActions(transformed.id, sceneData.actions as ISceneActionRes[], startMark);
				}

				return scene;
			} catch (e) {
				if (existingRecord) {
					return existingRecord;
				}

				throw new ScenesApiException('Failed to get scene.', null, e as Error);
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

			const startMark = actionsStore.changeMark();
			const sceneStartMark = ++sceneSeq;

			try {
				const { data: responseData } = await backend.client.GET(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes`);

				if (typeof responseData === 'undefined') {
					throw new ScenesApiException('Received unexpected response.');
				}

				const scenes: IScene[] = [];
				const fetched = new Set<IScene['id']>();
				const actionSnapshots: ReturnType<typeof readSceneActions>[] = [];

				for (const sceneData of responseData.data) {
					const transformed = transformSceneResponse(sceneData, SceneSchema);

					set({
						id: transformed.id,
						data: transformed,
					});

					fetched.add(transformed.id);
					scenes.push(transformed);

					if (sceneData.actions && Array.isArray(sceneData.actions)) {
						actionSnapshots.push(readSceneActions(transformed.id, sceneData.actions as ISceneActionRes[]));
					}
				}

				// The response is the whole collection, so anything missing from it is gone.
				// Merging alone would keep a deleted scene on screen whenever its event was
				// missed - which is exactly the case after the browser has been asleep.
				for (const [knownId, known] of [...data.value.entries()]) {
					// A draft lives only here, and a scene written or read after the request started is newer than the response
					if (
						known.draft ||
						semaphore.value.creating.includes(knownId) ||
						(sceneChangedAt.get(knownId) ?? 0) > sceneStartMark ||
						(sceneReadAt.get(knownId) ?? 0) > sceneStartMark
					) {
						continue;
					}

					if (!fetched.has(knownId)) {
						data.value.delete(knownId);
						sceneListRemovedAt.set(knownId, Math.max(sceneListRemovedAt.get(knownId) ?? 0, sceneStartMark));

						// Actions written after the request started (a scene created meanwhile) are newer than it
						actionSnapshots.push({ sceneId: knownId, actions: [], unreadableIds: [] });
					}
				}

				// One pass over the cached actions for the whole list
				actionsStore.reconcileScenes(actionSnapshots, startMark);

				firstLoad.value = true;

				return scenes;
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

		let scene = set({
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

		semaphore.value.creating.push(id);

		try {
			const createData = transformSceneCreateRequest(sceneData, SceneCreateReqSchema);

			const { data: responseData } = await backend.client.POST(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes`, {
				body: { data: createData },
			});

			if (typeof responseData === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const transformed = transformSceneResponse(responseData.data, SceneSchema);

			// Remove the temporary client-generated entry if server returned a different ID
			if (transformed.id !== id) {
				unset({ id });
			}

			scene = set({
				id: transformed.id,
				data: transformed,
			});

			return scene;
		} catch (e) {
			unset({ id });

			throw new ScenesApiException('Failed to create scene.', null, e as Error);
		} finally {
			semaphore.value.creating = semaphore.value.creating.filter((item) => item !== id);
		}
	};

	const edit = async (payload: IScenesEditActionPayload): Promise<IScene> => {
		const parsedPayload = ScenesEditActionPayloadSchema.safeParse(payload);

		if (!parsedPayload.success) {
			logger.error('Schema validation failed with:', parsedPayload.error);

			throw new ScenesValidationException('Failed to edit scene.');
		}

		const { id, data: sceneData } = parsedPayload.data;

		const existingRecord = data.value.get(id);

		if (!existingRecord) {
			throw new ScenesApiException('Scene not found.');
		}

		let scene = set({
			id,
			data: {
				...existingRecord,
				...sceneData,
			},
		});

		if (existingRecord.draft) {
			return scene;
		}

		semaphore.value.updating.push(id);

		try {
			const updateData = transformSceneUpdateRequest(sceneData, SceneUpdateReqSchema);

			const { data: responseData } = await backend.client.PATCH(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{id}`, {
				params: { path: { id } },
				body: { data: updateData },
			});

			if (typeof responseData === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const transformed = transformSceneResponse(responseData.data, SceneSchema);

			scene = set({
				id: transformed.id,
				data: transformed,
			});

			return scene;
		} catch (e) {
			set({
				id,
				data: existingRecord,
			});

			throw new ScenesApiException('Failed to update scene.', null, e as Error);
		} finally {
			semaphore.value.updating = semaphore.value.updating.filter((item) => item !== id);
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

		semaphore.value.creating.push(payload.id);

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

			const scene = set({
				id: transformed.id,
				data: transformed,
			});

			return scene;
		} catch (e) {
			throw new ScenesApiException('Failed to save scene.', null, e as Error);
		} finally {
			semaphore.value.creating = semaphore.value.creating.filter((item) => item !== payload.id);
		}
	};

	const remove = async (payload: IScenesRemoveActionPayload): Promise<void> => {
		const existingRecord = data.value.get(payload.id);

		if (!existingRecord) {
			return;
		}

		if (existingRecord.draft) {
			unset({ id: payload.id });
			return;
		}

		semaphore.value.deleting.push(payload.id);

		try {
			const { error: apiError } = await backend.client.DELETE(`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/{id}`, {
				params: { path: { id: payload.id } },
			});

			if (typeof apiError !== 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			unset({ id: payload.id });
		} catch (e) {
			throw new ScenesApiException('Failed to remove scene.', null, e as Error);
		} finally {
			semaphore.value.deleting = semaphore.value.deleting.filter((item) => item !== payload.id);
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

		for (const id of payload.ids) {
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
			return { succeeded: drafts, failed: [] };
		}

		semaphore.value.deleting.push(...persisted);

		try {
			const { data: responseBody, error } = await backend.client.POST(
				`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/bulk-remove`,
				{ body: { data: { ids: persisted } } }
			);

			if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const result = ScenesBulkResultSchema.parse(responseBody.data);

			for (const id of result.succeeded) {
				unset({ id });
			}

			return { succeeded: [...drafts, ...result.succeeded], failed: result.failed };
		} catch (e) {
			throw new ScenesApiException('Failed to remove scenes.', null, e as Error);
		} finally {
			semaphore.value.deleting = semaphore.value.deleting.filter((item) => !persisted.includes(item));
		}
	};

	/**
	 * Enables or disables a selection in one request. Same reasoning as
	 * `bulkRemove`.
	 */
	const bulkSetEnabled = async (payload: IScenesBulkSetEnabledActionPayload): Promise<IScenesBulkResult> => {
		const persisted = payload.ids.filter((id) => {
			const record = data.value.get(id);

			return record !== undefined && !record.draft;
		});

		if (persisted.length === 0) {
			return { succeeded: [], failed: [] };
		}

		semaphore.value.updating.push(...persisted);

		try {
			const { data: responseBody, error } = await backend.client.POST(
				`/${MODULES_PREFIX}/${SCENES_MODULE_PREFIX}/scenes/bulk-update`,
				{ body: { data: { ids: persisted, enabled: payload.enabled } } }
			);

			if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
				throw new ScenesApiException('Received unexpected response.');
			}

			const result = ScenesBulkResultSchema.parse(responseBody.data);

			// The response carries only the outcome, so the local records are nudged
			// to the state the backend just confirmed instead of being re-fetched one
			// by one - which would reintroduce the request storm this endpoint exists
			// to remove.
			for (const id of result.succeeded) {
				const record = data.value.get(id);

				if (record !== undefined) {
					data.value.set(id, { ...record, enabled: payload.enabled });
				}
			}

			return result;
		} catch (e) {
			throw new ScenesApiException('Failed to update scenes.', null, e as Error);
		} finally {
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

		try {
			const result = await sendCommand(
				CommandType.TRIGGER_SCENE,
				{
					sceneId: payload.id,
				},
				CommandHandlerName.TRIGGER_SCENE
			);

			if (result !== true) {
				throw new ScenesApiException(typeof result === 'string' ? result : 'Failed to trigger scene.');
			}

			// Update lastTriggeredAt
			set({
				id: payload.id,
				data: {
					...existingRecord,
					lastTriggeredAt: new Date(),
				},
			});

			const actions = actionsStore.findForScene(payload.id);

			return {
				scene_id: payload.id,
				status: SceneExecutionResultStatus.completed,
				triggered_at: new Date().toISOString(),
				completed_at: new Date().toISOString(),
				triggered_by: payload.source || 'websocket',
				total_actions: actions.length,
				successful_actions: actions.length,
				failed_actions: 0,
				action_results: [],
				error: null,
			};
		} catch (e) {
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
