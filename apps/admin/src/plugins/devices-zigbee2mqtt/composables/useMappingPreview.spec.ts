import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEVICE_OPERATION_REQUEST_TIMEOUT_MS } from '../../../common';
import { DEVICES_ZIGBEE2MQTT_PLUGIN_PREFIX } from '../devices-zigbee2mqtt.constants';

import { useMappingPreview } from './useMappingPreview';

const backendClient = { POST: vi.fn() };

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: backendClient }),
		useFlashMessage: () => ({ error: vi.fn(), success: vi.fn() }),
		useLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
	};
});

describe('useMappingPreview', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		backendClient.POST.mockResolvedValue({ data: undefined, error: { error: { message: 'Failed' } }, response: { status: 500 } });
	});

	it('gives a mapping preview up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		await expect(useMappingPreview().fetchPreview('0x00158d0001a2b3c4')).rejects.toThrow();

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_ZIGBEE2MQTT_PLUGIN_PREFIX}/discovered-devices/{ieeeAddress}/preview-mapping`,
			expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS })
		);
	});
});
