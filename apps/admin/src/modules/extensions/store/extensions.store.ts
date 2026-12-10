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
		// A read compares the numbers to tell whether a state is newer than its own request.
		const enabledChanges: Record<IExtension['type'], { sequence: number; enabled: boolean }> = {};

		let enabledSequence = 0;

		const recordEnabled = (type: IExtension['type'], enabled: boolean): void => {
			enabledChanges[type] = { sequence: ++enabledSequence, enabled };
		};

		/**
		 * Stores what a read answered. When the enabled state changed after the read started (`startedAt`), the answer may
		 * predate the change, so the newer state is kept and only the other fields are taken from the answer.
		 */
		const applyRead = (answer: IExtension, startedAt: number): IExtension => {
			const change = enabledChanges[answer.type];

			const extension = typeof change !== 'undefined' && change.sequence > startedAt ? { ...answer, enabled: change.enabled } : answer;

			return (data.value[extension.type] = extension);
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
		 * Deliberately ignores `semaphore.updating` - an in-flight update ends with the server's own answer, which
		 * carries the same or a later committed value.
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

				const startedAt = enabledSequence;

				try {
					const {
						data: responseData,
						error,
						response,
					} = await backend.client.GET('/modules/extensions/extensions/{type}', {
						params: {
							path: { type: payload.type },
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

				const startedAt = enabledSequence;

				try {
					let responseData;
					let error;
					let response;

					if (payload?.kind === ExtensionKind.module) {
						({ data: responseData, error, response } = await backend.client.GET('/modules/extensions/extensions/modules'));
					} else if (payload?.kind === ExtensionKind.plugin) {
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
					const extension = transformExtensionResponse(responseData.data);

					recordEnabled(extension.type, extension.enabled);

					data.value[extension.type] = extension;

					return extension;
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

			try {
				const { data: responseBody, error } = await backend.client.POST('/modules/extensions/extensions/bulk-update', {
					body: { data: { types, enabled: payload.enabled } },
				});

				if (typeof error !== 'undefined' || typeof responseBody === 'undefined') {
					throw new ExtensionsApiException('Received unexpected response.');
				}

				const result = ExtensionsBulkResultSchema.parse(responseBody.data);

				// The response carries only the outcome, so the local records are
				// nudged to the state the backend just confirmed instead of being
				// re-fetched one by one - which would reintroduce the request storm
				// this endpoint exists to remove.
				for (const type of result.succeeded) {
					recordEnabled(type, payload.enabled);

					const record = data.value[type];

					if (typeof record !== 'undefined') {
						data.value[type] = { ...record, enabled: payload.enabled };
					}
				}

				return result;
			} finally {
				semaphore.value.updating = semaphore.value.updating.filter((item) => !types.includes(item));
			}
		};

		// Reconnect refresh contract: the store says whether it holds anything worth re-reading.
		const isLoaded = (): boolean => firstLoadFinished() || findAll().length > 0;

		const refresh = (): Promise<unknown> => fetch();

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
