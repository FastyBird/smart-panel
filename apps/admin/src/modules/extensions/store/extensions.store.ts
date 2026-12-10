import { ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { getErrorReason, useBackend, useLogger } from '../../../common';
import type {
	ExtensionsModuleGetExtensionOperation,
	ExtensionsModuleGetExtensionsOperation,
	ExtensionsModuleUpdateExtensionOperation,
} from '../../../openapi.constants';
import { ExtensionKind } from '../extensions.constants';
import { ExtensionsApiException, ExtensionsValidationException } from '../extensions.exceptions';

import { ExtensionSchema, ExtensionsBulkResultSchema, ExtensionsUpdateActionPayloadSchema } from './extensions.store.schemas';
import type {
	ExtensionsStoreSetup,
	IExtension,
	IExtensionsApplyEnabledActionPayload,
	IExtensionsBulkResult,
	IExtensionsBulkSetEnabledActionPayload,
	IExtensionsFetchActionPayload,
	IExtensionsGetActionPayload,
	IExtensionsSetActionPayload,
	IExtensionsStateSemaphore,
	IExtensionsStoreActions,
	IExtensionsStoreState,
	IExtensionsUpdateActionOptions,
	IExtensionsUpdateActionPayload,
} from './extensions.store.types';
import { transformExtensionResponse, transformExtensionUpdateRequest } from './extensions.transformers';

const defaultSemaphore: IExtensionsStateSemaphore = {
	fetching: {
		items: false,
		item: [],
	},
	updating: [],
};

export const useExtensions = defineStore<'extensions_module-extensions', ExtensionsStoreSetup>(
	'extensions_module-extensions',
	(): ExtensionsStoreSetup => {
		const backend = useBackend();
		const logger = useLogger();

		const semaphore = ref<IExtensionsStateSemaphore>(defaultSemaphore);

		const firstLoad = ref<boolean>(false);

		const data = ref<{ [key: IExtension['type']]: IExtension }>({});

		const pendingGetPromises: Record<IExtension['type'], Promise<IExtension>> = {};

		const pendingFetchPromises: Record<string, Promise<IExtension[]>> = {};

		// The latest enabled state of each type that came from an event or an answered update, numbered in order of arrival.
		// A request compares the numbers to tell whether a state arrived after it started.
		const enabledChanges: Record<IExtension['type'], { sequence: number; enabled: boolean }> = {};

		// The number of the latest started read that answered for each type. Reads are numbered in order of their start.
		const answeredReads: Record<IExtension['type'], number> = {};

		let enabledSequence = 0;

		const recordEnabled = (type: IExtension['type'], enabled: boolean): void => {
			enabledChanges[type] = { sequence: ++enabledSequence, enabled };
		};

		// The enabled state of a type after an answer to a request started at `startedAt`. A state that arrived after the start
		// may be newer than the answer, so it is kept.
		const resolveEnabled = (type: IExtension['type'], answered: boolean, startedAt: number): boolean => {
			const change = enabledChanges[type];

			return typeof change !== 'undefined' && change.sequence > startedAt ? change.enabled : answered;
		};

		// Stores the answer to a request started at `startedAt`
		const applyAnswer = (answer: IExtension, startedAt: number): IExtension =>
			(data.value[answer.type] = { ...answer, enabled: resolveEnabled(answer.type, answer.enabled, startedAt) });

		// Stores the answer to a read started at `startedAt`. A read that started later and has answered already knows the enabled
		// state better, so the stored one is kept.
		const applyRead = (answer: IExtension, startedAt: number): IExtension => {
			const stored = data.value[answer.type];

			if (typeof stored !== 'undefined' && (answeredReads[answer.type] ?? 0) > startedAt) {
				return (data.value[answer.type] = { ...answer, enabled: stored.enabled });
			}

			answeredReads[answer.type] = startedAt;

			return applyAnswer(answer, startedAt);
		};

		const requestItem = async (type: IExtension['type']): Promise<IExtension> => {
			const startedAt = ++enabledSequence;

			const {
				data: responseData,
				error,
				response,
			} = await backend.client.GET('/modules/extensions/extensions/{type}', {
				params: {
					path: { type },
				},
			});

			if (typeof responseData !== 'undefined') {
				return applyRead(transformExtensionResponse(responseData.data), startedAt);
			}

			let errorReason: string | null = 'Failed to fetch extension.';

			if (error) {
				errorReason = getErrorReason<ExtensionsModuleGetExtensionOperation>(error, errorReason);
			}

			throw new ExtensionsApiException(errorReason, response.status);
		};

		const requestList = async (kind?: ExtensionKind): Promise<IExtension[]> => {
			const startedAt = ++enabledSequence;

			let responseData;
			let error;
			let response;

			if (kind === ExtensionKind.module) {
				({ data: responseData, error, response } = await backend.client.GET('/modules/extensions/extensions/modules'));
			} else if (kind === ExtensionKind.plugin) {
				({ data: responseData, error, response } = await backend.client.GET('/modules/extensions/extensions/plugins'));
			} else {
				({ data: responseData, error, response } = await backend.client.GET('/modules/extensions/extensions'));
			}

			if (responseData?.data) {
				const extensions = responseData.data.map((ext) => applyRead(transformExtensionResponse(ext), startedAt));

				firstLoad.value = true;

				return extensions;
			}

			let errorReason: string | null = 'Failed to fetch extensions.';

			if (error) {
				errorReason = getErrorReason<ExtensionsModuleGetExtensionsOperation>(error, errorReason);
			}

			throw new ExtensionsApiException(errorReason, response?.status);
		};

		/**
		 * Settles an update that answered one state while an event announced the other: either may be the later one, so the
		 * event's state stays until `read` tells. `read` has to be a request of its own, because `get` and `fetch` can join
		 * one that started before the answer. Best effort: the update itself succeeded, so a failed read changes nothing.
		 */
		const settleConflict = async (read: () => Promise<unknown>): Promise<void> => {
			try {
				await read();
			} catch {
				// The event's state stays
			}
		};

		const firstLoadFinished = (): boolean => firstLoad.value;

		const getting = (type: IExtension['type']): boolean => semaphore.value.fetching.item.includes(type);

		const fetching = (): boolean => semaphore.value.fetching.items;

		const findAll = (): IExtension[] => Object.values(data.value);

		const findByKind = (kind: ExtensionKind): IExtension[] => Object.values(data.value).filter((ext) => ext.kind === kind);

		const findByType = (type: IExtension['type']): IExtension | null => data.value[type] ?? null;

		const set = (payload: IExtensionsSetActionPayload): IExtension => {
			if (payload.type && data.value && payload.type in data.value) {
				const parsed = ExtensionSchema.safeParse({ ...data.value[payload.type], ...payload.data });

				if (!parsed.success) {
					logger.error('Schema validation failed with:', parsed.error);

					throw new ExtensionsValidationException('Failed to update extension.');
				}

				return (data.value[parsed.data.type] = parsed.data);
			}

			const parsed = ExtensionSchema.safeParse({ ...payload.data, type: payload.type });

			if (!parsed.success) {
				logger.error('Schema validation failed with:', parsed.error);

				throw new ExtensionsValidationException('Failed to insert extension.');
			}

			data.value = data.value ?? {};

			return (data.value[parsed.data.type] = parsed.data);
		};

		/**
		 * Applies an enabled state announced by the backend (websocket event).
		 *
		 * Only an entry the store already holds is changed: the event lacks the fields needed to build a new one, and
		 * a list read brings it in. The state is recorded either way, so a read already in flight does not undo it.
		 * Deliberately ignores `semaphore.updating` - an in-flight update compares its answer with the recorded state, and
		 * reads the extension again when they differ.
		 */
		const applyEnabled = (payload: IExtensionsApplyEnabledActionPayload): IExtension | null => {
			recordEnabled(payload.type, payload.enabled);

			const existing = data.value[payload.type];

			if (typeof existing === 'undefined') {
				return null;
			}

			const parsed = ExtensionSchema.safeParse({ ...existing, enabled: payload.enabled });

			if (!parsed.success) {
				logger.error('Schema validation failed with:', parsed.error);

				return null;
			}

			return (data.value[parsed.data.type] = parsed.data);
		};

		const get = async (payload: IExtensionsGetActionPayload): Promise<IExtension> => {
			const existingPromise = pendingGetPromises[payload.type];
			if (existingPromise) {
				return existingPromise;
			}

			const getPromise = (async (): Promise<IExtension> => {
				if (semaphore.value.fetching.item.includes(payload.type)) {
					throw new ExtensionsApiException('Already fetching extension.');
				}

				semaphore.value.fetching.item.push(payload.type);

				try {
					return await requestItem(payload.type);
				} finally {
					semaphore.value.fetching.item = semaphore.value.fetching.item.filter((item) => item !== payload.type);
				}
			})();

			pendingGetPromises[payload.type] = getPromise;

			try {
				return await getPromise;
			} finally {
				delete pendingGetPromises[payload.type];
			}
		};

		const fetch = async (payload?: IExtensionsFetchActionPayload): Promise<IExtension[]> => {
			const cacheKey = payload?.kind ?? 'all';

			const existingPromise = pendingFetchPromises[cacheKey];
			if (existingPromise) {
				return existingPromise;
			}

			const fetchPromise = (async (): Promise<IExtension[]> => {
				if (semaphore.value.fetching.items) {
					throw new ExtensionsApiException('Already fetching extensions.');
				}

				semaphore.value.fetching.items = true;

				try {
					return await requestList(payload?.kind);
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

		const update = async (payload: IExtensionsUpdateActionPayload, options?: IExtensionsUpdateActionOptions): Promise<IExtension> => {
			const parsedPayload = ExtensionsUpdateActionPayloadSchema.safeParse(payload);

			if (!parsedPayload.success) {
				logger.error('Schema validation failed with:', parsedPayload.error);

				throw new ExtensionsValidationException('Failed to update extension.');
			}

			if (semaphore.value.updating.includes(payload.type)) {
				throw new ExtensionsApiException('Extension is already being updated.');
			}

			semaphore.value.updating.push(payload.type);

			const startedAt = enabledSequence;

			try {
				const {
					data: responseData,
					error,
					response,
				} = await backend.client.PATCH('/modules/extensions/extensions/{type}', {
					params: {
						path: {
							type: payload.type,
						},
					},
					body: {
						data: transformExtensionUpdateRequest(parsedPayload.data.data),
					},
					signal: options?.signal,
				});

				if (typeof responseData !== 'undefined') {
					const answer = transformExtensionResponse(responseData.data);
					const extension = applyAnswer(answer, startedAt);

					if (extension.enabled === answer.enabled) {
						recordEnabled(extension.type, extension.enabled);

						return extension;
					}

					await settleConflict(() => requestItem(extension.type));

					return data.value[extension.type] ?? extension;
				}

				// Updating failed, refresh to get current state
				await get({ type: payload.type });

				let errorReason: string | null = 'Failed to update extension.';

				if (error) {
					errorReason = getErrorReason<ExtensionsModuleUpdateExtensionOperation>(error, errorReason);
				}

				throw new ExtensionsApiException(errorReason, response.status);
			} finally {
				semaphore.value.updating = semaphore.value.updating.filter((item) => item !== payload.type);
			}
		};

		/**
		 * Enables or disables a selection in one request.
		 *
		 * The per-extension alternative was one request each, which the backend's
		 * shared rate limit rejects past thirty. The outcome is reported per
		 * extension because the backend still refuses individual ones for
		 * individual reasons - a core extension above all.
		 */
		const bulkSetEnabled = async (payload: IExtensionsBulkSetEnabledActionPayload): Promise<IExtensionsBulkResult> => {
			const types = payload.types.filter((type) => typeof data.value[type] !== 'undefined');

			if (types.length === 0) {
				return { succeeded: [], failed: [] };
			}

			semaphore.value.updating.push(...types);

			const startedAt = enabledSequence;

			try {
				const { data: responseBody, error } = await backend.client.POST('/modules/extensions/extensions/bulk-update', {
					body: { data: { types, enabled: payload.enabled } },
				});

				if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
					throw new ExtensionsApiException('Received unexpected response.');
				}

				const result = ExtensionsBulkResultSchema.parse(responseBody.data);

				let conflict = false;

				// The response carries only the outcome, so the local records are
				// nudged to the state the backend just confirmed instead of being
				// re-fetched one by one - which would reintroduce the request storm
				// this endpoint exists to remove.
				for (const type of result.succeeded) {
					if (resolveEnabled(type, payload.enabled, startedAt) !== payload.enabled) {
						conflict = true;

						continue;
					}

					recordEnabled(type, payload.enabled);

					const record = data.value[type];

					if (typeof record !== 'undefined') {
						data.value[type] = { ...record, enabled: payload.enabled };
					}
				}

				// One list read covers every conflicting type
				if (conflict) {
					await settleConflict(() => requestList());
				}

				return result;
			} finally {
				semaphore.value.updating = semaphore.value.updating.filter((item) => !types.includes(item));
			}
		};

		// Reconnect refresh contract: the store says whether it holds anything worth re-reading.
		const isLoaded = (): boolean => firstLoadFinished() || findAll().length > 0;

		// A request of its own: a list read already pending may have started before the events a reconnect makes up for.
		const refresh = (): Promise<unknown> => requestList();

		return {
			semaphore,
			firstLoad,
			data,
			firstLoadFinished,
			getting,
			fetching,
			findAll,
			findByKind,
			findByType,
			set,
			applyEnabled,
			get,
			fetch,
			update,
			bulkSetEnabled,
			isLoaded,
			refresh,
		};
	}
);

export const registerExtensionsStore = (
	pinia: Pinia
): Store<'extensions_module-extensions', IExtensionsStoreState, object, IExtensionsStoreActions> => {
	return useExtensions(pinia);
};
