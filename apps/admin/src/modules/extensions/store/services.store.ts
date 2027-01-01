import { ref } from 'vue';

import { type Pinia, type Store, defineStore } from 'pinia';

import { getErrorReason, useBackend, useLogger } from '../../../common';
import type {
	ExtensionsModuleGetServiceOperation,
	ExtensionsModuleGetServicesOperation,
	ExtensionsModuleRestartServiceOperation,
	ExtensionsModuleStartServiceOperation,
	ExtensionsModuleStopServiceOperation,
} from '../../../openapi.constants';
import { ExtensionsApiException, ExtensionsValidationException } from '../extensions.exceptions';

import { ServiceSchema } from './services.store.schemas';
import type {
	IService,
	IServicesGetActionPayload,
	IServicesRestartActionPayload,
	IServicesSetActionPayload,
	IServicesStartActionPayload,
	IServicesStateSemaphore,
	IServicesStopActionPayload,
	IServicesStoreActions,
	IServicesStoreState,
	ServicesStoreSetup,
} from './services.store.types';
import { getServiceKey } from './services.store.types';
import { transformServiceResponse } from './services.transformers';

// Get-all checks service health sequentially, including both remote-access provider deadlines.
const SERVICE_STATUS_TIMEOUT_MS = 20_000;
// Restart waits for stop and start sequentially. Cloudflare stop allows 10s for the child,
// then refreshes requirements (15s CLI + 2s print-plan); start can run those checks again.
// Allow 60s including HTTP overhead; readiness's 60s grace runs asynchronously after start.
const SERVICE_ACTION_TIMEOUT_MS = 60_000;

// A signal alone cannot release requests blocked in openapi-fetch's asynchronous auth middleware.
// Race the whole client call, and abort so a late middleware continuation cannot send the request.
const withServiceRequestDeadline = async <T>(request: (signal: AbortSignal) => Promise<T>, timeoutMs: number, message: string): Promise<T> => {
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => {
			const error = new Error(message);
			reject(error);
			controller.abort(error);
		}, timeoutMs);
	});

	try {
		return await Promise.race([request(controller.signal), deadline]);
	} finally {
		clearTimeout(timer);
	}
};

export const useServices = defineStore<'extensions_module-services', ServicesStoreSetup>('extensions_module-services', (): ServicesStoreSetup => {
	const backend = useBackend();
	const logger = useLogger();

	const semaphore = ref<IServicesStateSemaphore>({
		fetching: { items: false, item: [] },
		acting: [],
	});

	const firstLoad = ref<boolean>(false);

	const fetchFailed = ref<boolean>(false);

	const data = ref<{ [key: string]: IService }>({});

	const pendingGetPromises: Record<string, Promise<IService>> = {};

	const pendingFetchPromises: Record<string, Promise<IService[]>> = {};

	const firstLoadFinished = (): boolean => firstLoad.value;

	const getting = (extensionKind: IService['extensionKind'], extensionType: string, serviceId: string): boolean =>
		semaphore.value.fetching.item.includes(getServiceKey(extensionKind, extensionType, serviceId));

	const fetching = (): boolean => semaphore.value.fetching.items;

	const acting = (extensionKind: IService['extensionKind'], extensionType: string, serviceId: string): boolean =>
		semaphore.value.acting.includes(getServiceKey(extensionKind, extensionType, serviceId));

	const findAll = (): IService[] => Object.values(data.value);

	const findByKey = (extensionKind: IService['extensionKind'], extensionType: string, serviceId: string): IService | null => {
		const key = getServiceKey(extensionKind, extensionType, serviceId);
		return data.value[key] ?? null;
	};

	const set = (payload: IServicesSetActionPayload): IService => {
		const key = getServiceKey(payload.extensionKind, payload.extensionType, payload.serviceId);

		if (key in data.value) {
			const parsed = ServiceSchema.safeParse({ ...data.value[key], ...payload.data });

			if (!parsed.success) {
				logger.error('Schema validation failed with:', parsed.error);

				throw new ExtensionsValidationException('Failed to update service.');
			}

			return (data.value[key] = parsed.data);
		}

		const parsed = ServiceSchema.safeParse(payload.data);

		if (!parsed.success) {
			logger.error('Schema validation failed with:', parsed.error);

			throw new ExtensionsValidationException('Failed to insert service.');
		}

		data.value = data.value ?? {};

		return (data.value[key] = parsed.data);
	};

	const get = async (payload: IServicesGetActionPayload): Promise<IService> => {
		const key = getServiceKey(payload.extensionKind, payload.extensionType, payload.serviceId);

		const existingPromise = pendingGetPromises[key];
		if (existingPromise) {
			return existingPromise;
		}

		const getPromise = (async (): Promise<IService> => {
			if (semaphore.value.fetching.item.includes(key)) {
				throw new ExtensionsApiException('Already fetching service.');
			}

			semaphore.value.fetching.item.push(key);

			try {
				const {
					data: responseData,
					error,
					response,
				} = await withServiceRequestDeadline(
					(signal) =>
						backend.client.GET('/modules/extensions/services/{extensionKind}/{extensionType}/{serviceId}', {
							signal,
							params: {
								path: {
									extensionKind: payload.extensionKind,
									extensionType: payload.extensionType,
									serviceId: payload.serviceId,
								},
							},
						}),
					SERVICE_STATUS_TIMEOUT_MS,
					'Service status request timed out.'
				);

				if (typeof responseData !== 'undefined') {
					const service = transformServiceResponse(responseData.data);

					data.value[key] = service;

					return service;
				}

				let errorReason: string | null = 'Failed to fetch service.';

				if (error) {
					errorReason = getErrorReason<ExtensionsModuleGetServiceOperation>(error, errorReason);
				}

				throw new ExtensionsApiException(errorReason, response.status);
			} finally {
				semaphore.value.fetching.item = semaphore.value.fetching.item.filter((item) => item !== key);
			}
		})();

		pendingGetPromises[key] = getPromise;

		try {
			return await getPromise;
		} finally {
			delete pendingGetPromises[key];
		}
	};

	const fetch = async (): Promise<IService[]> => {
		const cacheKey = 'all';

		if (cacheKey in pendingFetchPromises) {
			return pendingFetchPromises[cacheKey];
		}

		const fetchPromise = (async (): Promise<IService[]> => {
			if (semaphore.value.fetching.items) {
				throw new ExtensionsApiException('Already fetching services.');
			}

			semaphore.value.fetching.items = true;

			try {
				const {
					data: responseData,
					error,
					response,
				} = await withServiceRequestDeadline(
					(signal) =>
						backend.client.GET('/modules/extensions/services', {
							signal,
						}),
					SERVICE_STATUS_TIMEOUT_MS,
					'Service status request timed out.'
				);

				if (responseData?.data) {
					const services = responseData.data.map((svc) => transformServiceResponse(svc));

					// Update store data
					for (const service of services) {
						const key = getServiceKey(service.extensionKind, service.extensionType, service.serviceId);
						data.value[key] = service;
					}

					firstLoad.value = true;
					// Only now: until they are replaced, the states held are still the old ones
					fetchFailed.value = false;

					return services;
				}

				let errorReason: string | null = 'Failed to fetch services.';

				if (error) {
					errorReason = getErrorReason<ExtensionsModuleGetServicesOperation>(error, errorReason);
				}

				throw new ExtensionsApiException(errorReason, response?.status);
			} catch (error: unknown) {
				fetchFailed.value = true;

				throw error;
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

	const start = async (payload: IServicesStartActionPayload): Promise<IService> => {
		const key = getServiceKey(payload.extensionKind, payload.extensionType, payload.serviceId);

		if (semaphore.value.acting.includes(key)) {
			throw new ExtensionsApiException('Action is already in progress for this service.');
		}

		semaphore.value.acting.push(key);

		try {
			const {
				data: responseData,
				error,
				response,
			} = await withServiceRequestDeadline(
				(signal) =>
					backend.client.POST('/modules/extensions/services/{extensionKind}/{extensionType}/{serviceId}/start', {
						signal,
						requestTimeoutMs: SERVICE_ACTION_TIMEOUT_MS,
						params: {
							path: {
								extensionKind: payload.extensionKind,
								extensionType: payload.extensionType,
								serviceId: payload.serviceId,
							},
						},
					}),
				SERVICE_ACTION_TIMEOUT_MS,
				'Service action request timed out.'
			);

			if (typeof responseData !== 'undefined') {
				const service = transformServiceResponse(responseData.data);

				data.value[key] = service;

				return service;
			}

			let errorReason: string | null = 'Failed to start service.';

			if (error) {
				errorReason = getErrorReason<ExtensionsModuleStartServiceOperation>(error, errorReason);
			}

			throw new ExtensionsApiException(errorReason, response.status);
		} finally {
			semaphore.value.acting = semaphore.value.acting.filter((item) => item !== key);
		}
	};

	const stop = async (payload: IServicesStopActionPayload): Promise<IService> => {
		const key = getServiceKey(payload.extensionKind, payload.extensionType, payload.serviceId);

		if (semaphore.value.acting.includes(key)) {
			throw new ExtensionsApiException('Action is already in progress for this service.');
		}

		semaphore.value.acting.push(key);

		try {
			const {
				data: responseData,
				error,
				response,
			} = await withServiceRequestDeadline(
				(signal) =>
					backend.client.POST('/modules/extensions/services/{extensionKind}/{extensionType}/{serviceId}/stop', {
						signal,
						requestTimeoutMs: SERVICE_ACTION_TIMEOUT_MS,
						params: {
							path: {
								extensionKind: payload.extensionKind,
								extensionType: payload.extensionType,
								serviceId: payload.serviceId,
							},
						},
					}),
				SERVICE_ACTION_TIMEOUT_MS,
				'Service action request timed out.'
			);

			if (typeof responseData !== 'undefined') {
				const service = transformServiceResponse(responseData.data);

				data.value[key] = service;

				return service;
			}

			let errorReason: string | null = 'Failed to stop service.';

			if (error) {
				errorReason = getErrorReason<ExtensionsModuleStopServiceOperation>(error, errorReason);
			}

			throw new ExtensionsApiException(errorReason, response.status);
		} finally {
			semaphore.value.acting = semaphore.value.acting.filter((item) => item !== key);
		}
	};

	const restart = async (payload: IServicesRestartActionPayload): Promise<IService> => {
		const key = getServiceKey(payload.extensionKind, payload.extensionType, payload.serviceId);

		if (semaphore.value.acting.includes(key)) {
			throw new ExtensionsApiException('Action is already in progress for this service.');
		}

		semaphore.value.acting.push(key);

		try {
			const {
				data: responseData,
				error,
				response,
			} = await withServiceRequestDeadline(
				(signal) =>
					backend.client.POST('/modules/extensions/services/{extensionKind}/{extensionType}/{serviceId}/restart', {
						signal,
						requestTimeoutMs: SERVICE_ACTION_TIMEOUT_MS,
						params: {
							path: {
								extensionKind: payload.extensionKind,
								extensionType: payload.extensionType,
								serviceId: payload.serviceId,
							},
						},
					}),
				SERVICE_ACTION_TIMEOUT_MS,
				'Service action request timed out.'
			);

			if (typeof responseData !== 'undefined') {
				const service = transformServiceResponse(responseData.data);

				data.value[key] = service;

				return service;
			}

			let errorReason: string | null = 'Failed to restart service.';

			if (error) {
				errorReason = getErrorReason<ExtensionsModuleRestartServiceOperation>(error, errorReason);
			}

			throw new ExtensionsApiException(errorReason, response.status);
		} finally {
			semaphore.value.acting = semaphore.value.acting.filter((item) => item !== key);
		}
	};

	return {
		semaphore,
		firstLoad,
		fetchFailed,
		data,
		firstLoadFinished,
		getting,
		fetching,
		acting,
		findAll,
		findByKey,
		set,
		get,
		fetch,
		start,
		stop,
		restart,
	};
});

export const registerServicesStore = (pinia: Pinia): Store<'extensions_module-services', IServicesStoreState, object, IServicesStoreActions> => {
	return useServices(pinia);
};
