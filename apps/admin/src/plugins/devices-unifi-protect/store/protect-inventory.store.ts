import { ref } from 'vue';

import { type Pinia, defineStore } from 'pinia';

import { PLUGINS_PREFIX } from '../../../app.constants';
import { getErrorReason, useBackend } from '../../../common';
import type {
	DevicesUnifiProtectPluginAdoptBatchOperation,
	DevicesUnifiProtectPluginAdoptDeviceSchema,
	DevicesUnifiProtectPluginGetDevicesOperation,
	DevicesUnifiProtectPluginPreviewMappingOperation,
} from '../../../openapi.constants';
import {
	DEVICES_UNIFI_PROTECT_PLUGIN_PREFIX,
	PROTECT_ADOPT_CHUNK_SIZE,
	PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS,
	PROTECT_INVENTORY_DEADLINE_MS,
	PROTECT_PREVIEW_DEADLINE_MS,
} from '../devices-unifi-protect.constants';
import { ProtectApiException, ProtectTimeoutException } from '../devices-unifi-protect.exceptions';

import { startProtectDeadline } from './protect.deadline';
import { transformProtectAdoptionResult, transformProtectInventoryDevice, transformProtectMappingPreview } from './protect.transformers';
import type { IProtectAdoptItem, IProtectAdoptionResult, IProtectInventoryDevice, IProtectMappingPreview } from './protect.types';

const BASE = `/${PLUGINS_PREFIX}/${DEVICES_UNIFI_PROTECT_PLUGIN_PREFIX}`;

const toRequestDevice = (item: IProtectAdoptItem): DevicesUnifiProtectPluginAdoptDeviceSchema => ({
	device_id: item.deviceId,
	model_key: item.modelKey,
	...(item.spaceId ? { space_id: item.spaceId } : {}),
	...(item.stream ? { stream: item.stream } : {}),
});

export const useProtectInventory = defineStore('devices_unifi_protect_plugin-inventory', () => {
	const backend = useBackend();

	const data = ref<Record<string, IProtectInventoryDevice>>({});
	const previews = ref<Record<string, IProtectMappingPreview>>({});
	const adoptionResults = ref<IProtectAdoptionResult[]>([]);
	const fetching = ref(false);
	const adopting = ref(false);

	const findAll = (): IProtectInventoryDevice[] => Object.values(data.value);
	const findById = (id: string): IProtectInventoryDevice | null => data.value[id] ?? null;

	/**
	 * Runs a request under a deadline that also follows the caller's signal. A deadline that expired is reported as a
	 * `ProtectTimeoutException`; a caller's abort is rethrown as it is. Nothing is published after the caller aborted.
	 */
	const withDeadline = async <T>(
		ms: number,
		timeoutMessage: string,
		signal: AbortSignal | undefined,
		run: (signal: AbortSignal) => Promise<T>
	): Promise<T> => {
		signal?.throwIfAborted();

		const deadline = startProtectDeadline(ms, signal);

		try {
			const result = await run(deadline.signal);

			signal?.throwIfAborted();

			return result;
		} catch (error) {
			if (deadline.expired()) {
				throw new ProtectTimeoutException(timeoutMessage);
			}

			throw error;
		} finally {
			deadline.clear();
		}
	};

	const fetch = async (signal?: AbortSignal): Promise<IProtectInventoryDevice[]> => {
		fetching.value = true;

		try {
			const devices = await withDeadline(PROTECT_INVENTORY_DEADLINE_MS, 'UniFi Protect did not answer in time.', signal, async (requestSignal) => {
				const {
					data: responseData,
					error,
					response,
				} = await backend.client.GET(`${BASE}/devices`, {
					signal: requestSignal,
					requestTimeoutMs: PROTECT_INVENTORY_DEADLINE_MS,
				});

				if (!responseData) {
					throw new ProtectApiException(
						getErrorReason<DevicesUnifiProtectPluginGetDevicesOperation>(error, 'Failed to load the UniFi Protect devices.'),
						response?.status
					);
				}

				return responseData.data.map(transformProtectInventoryDevice);
			});

			data.value = Object.fromEntries(devices.map((device) => [device.id, device]));
			previews.value = {};

			return devices;
		} finally {
			fetching.value = false;
		}
	};

	const preview = async (device: Pick<IProtectInventoryDevice, 'id' | 'modelKey'>, signal?: AbortSignal): Promise<IProtectMappingPreview> => {
		const result = await withDeadline(
			PROTECT_PREVIEW_DEADLINE_MS,
			'UniFi Protect did not answer the preview in time.',
			signal,
			async (requestSignal) => {
				const {
					data: responseData,
					error,
					response,
				} = await backend.client.POST(`${BASE}/mapping-preview`, {
					body: { data: { device_id: device.id, model_key: device.modelKey } },
					signal: requestSignal,
					requestTimeoutMs: PROTECT_PREVIEW_DEADLINE_MS,
				});

				if (!responseData) {
					throw new ProtectApiException(
						getErrorReason<DevicesUnifiProtectPluginPreviewMappingOperation>(error, 'Failed to preview the UniFi Protect device mapping.'),
						response?.status
					);
				}

				return transformProtectMappingPreview(responseData.data);
			}
		);

		previews.value = { ...previews.value, [device.id]: result };

		return result;
	};

	/**
	 * Adopts the items in chunks of `PROTECT_ADOPT_CHUNK_SIZE`, in order, each under its own deadline. The results are
	 * published after every chunk, so a failing chunk rejects but leaves the results of the earlier ones in the store;
	 * the caller marks the devices that got no answer.
	 */
	const adoptBatch = async (items: IProtectAdoptItem[], signal?: AbortSignal): Promise<IProtectAdoptionResult[]> => {
		signal?.throwIfAborted();
		adopting.value = true;
		adoptionResults.value = [];

		const results: IProtectAdoptionResult[] = [];

		try {
			for (let offset = 0; offset < items.length; offset += PROTECT_ADOPT_CHUNK_SIZE) {
				const chunk = items.slice(offset, offset + PROTECT_ADOPT_CHUNK_SIZE);

				const chunkResults = await withDeadline(
					PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS * chunk.length,
					'UniFi Protect did not finish the adoption in time.',
					signal,
					async (requestSignal) => {
						const {
							data: responseData,
							error,
							response,
						} = await backend.client.POST(`${BASE}/adopt/batch`, {
							body: { data: { devices: chunk.map(toRequestDevice) } },
							signal: requestSignal,
							requestTimeoutMs: PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS * chunk.length,
						});

						if (!responseData) {
							throw new ProtectApiException(
								getErrorReason<DevicesUnifiProtectPluginAdoptBatchOperation>(error, 'Failed to adopt the selected UniFi Protect devices.'),
								response?.status
							);
						}

						return responseData.data.results.map(transformProtectAdoptionResult);
					}
				);

				results.push(...chunkResults);
				adoptionResults.value = [...results];
			}

			return results;
		} finally {
			adopting.value = false;
		}
	};

	return { data, previews, adoptionResults, fetching, adopting, findAll, findById, fetch, preview, adoptBatch };
});

export const registerProtectInventoryStore = (pinia: Pinia): ReturnType<typeof useProtectInventory> => useProtectInventory(pinia);
