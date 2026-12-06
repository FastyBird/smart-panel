import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEVICE_OPERATION_REQUEST_TIMEOUT_MS } from '../../../common';
import { DEVICES_SHELLY_V1_PLUGIN_PREFIX } from '../devices-shelly-v1.constants';

import { useDeviceAddForm } from './useDeviceAddForm';

const backendClient = {
	POST: vi.fn(),
	GET: vi.fn(),
};

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({
			getStore: () => ({
				add: vi.fn(),
				findAll: vi.fn(() => []),
			}),
		}),
		useFlashMessage: () => ({
			success: vi.fn(),
			error: vi.fn(),
		}),
		useBackend: () => ({
			client: backendClient,
		}),
		useLogger: vi.fn(() => ({
			error: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		})),
	};
});

describe('useDeviceAddForm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		backendClient.GET.mockResolvedValue({ data: { data: [] }, error: undefined, response: { status: 200 } });
	});

	it('gives the device probe up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		backendClient.POST.mockResolvedValueOnce({ data: undefined, error: { error: { message: 'Not found' } }, response: { status: 404 } });

		const form = useDeviceAddForm({ id: 'device-1' });
		form.formEl.value = {
			clearValidate: vi.fn(),
			validate: vi.fn().mockResolvedValue(true),
			validateField: vi.fn().mockResolvedValue(true),
		} as never;
		form.model.name = 'New Device';
		form.model.hostname = '192.168.0.1';

		await expect(form.submit()).rejects.toThrow();

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_SHELLY_V1_PLUGIN_PREFIX}/devices/info`,
			expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS })
		);
	});
});
