import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError, DEVICE_OPERATION_REQUEST_TIMEOUT_MS, isApiRequestTimeout } from '../../../common';
import { DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX } from '../devices-home-assistant.constants';

import { useMappingPreview } from './useMappingPreview';

const backendClient = { POST: vi.fn() };
const flashMessage = { error: vi.fn(), success: vi.fn() };

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: backendClient }),
		useFlashMessage: () => flashMessage,
		useLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
	};
});

describe('useMappingPreview', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		backendClient.POST.mockResolvedValue({ data: undefined, error: { error: { message: 'Failed' } }, response: { status: 500 } });
	});

	it('gives a helper mapping preview up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		await expect(useMappingPreview().fetchPreview('sensor.helper', undefined, 'helper')).rejects.toThrow();

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX}/discovered-helpers/{entityId}/preview-mapping`,
			expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS })
		);
	});

	it('gives a device mapping preview up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		await expect(useMappingPreview().fetchPreview('device-1', undefined, 'device')).rejects.toThrow();

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX}/discovered-devices/{id}/preview-mapping`,
			expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS })
		);
	});

	it('flashes and stores the translated timeout message when the preview times out', async () => {
		backendClient.POST.mockRejectedValue(new ApiRequestTimeoutError(30_000));
		const mappingPreview = useMappingPreview();

		await expect(mappingPreview.fetchPreview('device-1', undefined, 'device')).rejects.toBeInstanceOf(ApiRequestTimeoutError);

		expect(flashMessage.error).toHaveBeenCalledWith('application.messages.requestTimedOut');
		expect(mappingPreview.error.value?.message).toBe('application.messages.requestTimedOut');
		expect(isApiRequestTimeout(mappingPreview.error.value?.cause)).toBe(true);
	});

	it('keeps the generic preview error for other failures', async () => {
		backendClient.POST.mockRejectedValue(new Error('Backend unreachable'));
		const mappingPreview = useMappingPreview();

		await expect(mappingPreview.fetchPreview('device-1', undefined, 'device')).rejects.toThrow('Backend unreachable');

		expect(flashMessage.error).toHaveBeenCalledWith('devicesHomeAssistantPlugin.messages.mapping.previewError');
		expect(mappingPreview.error.value?.message).toBe('Backend unreachable');
	});
});
