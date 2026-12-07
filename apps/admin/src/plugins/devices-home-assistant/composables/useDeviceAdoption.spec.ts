import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEVICE_OPERATION_REQUEST_TIMEOUT_MS } from '../../../common';
import { DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX } from '../devices-home-assistant.constants';
import type { IAdoptDeviceRequest } from '../schemas/mapping-preview.types';

import { useDeviceAdoption } from './useDeviceAdoption';

const backendClient = { POST: vi.fn() };

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({ getStore: vi.fn(() => ({ set: vi.fn(), unset: vi.fn() })) }),
		useBackend: () => ({ client: backendClient }),
		useFlashMessage: () => ({ error: vi.fn(), success: vi.fn() }),
		useLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
	};
});

vi.mock('../../../modules/devices', async () => {
	const actual = await vi.importActual('../../../modules/devices');

	return {
		...actual,
		useDevicesPlugins: () => ({ getElement: vi.fn() }),
	};
});

const request = {
	haDeviceId: 'ha-device-1',
	name: 'Lamp',
	category: 'lighting',
	channels: [],
} as unknown as IAdoptDeviceRequest;

describe('useDeviceAdoption', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		backendClient.POST.mockResolvedValue({ data: undefined, error: { error: { message: 'Failed' } }, response: { status: 500 } });
	});

	it('gives a helper adoption up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		await expect(useDeviceAdoption().adoptDevice(request, 'helper')).rejects.toThrow();

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX}/discovered-helpers/adopt`,
			expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS })
		);
	});

	it('gives a device adoption up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		await expect(useDeviceAdoption().adoptDevice(request, 'device')).rejects.toThrow();

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX}/discovered-devices/adopt`,
			expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS })
		);
	});
});
