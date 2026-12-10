import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError, DEVICE_OPERATION_REQUEST_TIMEOUT_MS } from '../../../common';
import { DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX } from '../devices-home-assistant.constants';

import { useDiscoveredInstances } from './useDiscoveredInstances';

const backendClient = { GET: vi.fn(), POST: vi.fn() };

const TIMEOUT_TEXT = 'application.messages.requestTimedOut';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: backendClient }),
	};
});

describe('useDiscoveredInstances', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		backendClient.POST.mockResolvedValue({ data: { data: [] }, error: undefined, response: { status: 200 } });
	});

	it('gives a discovery refresh up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		await useDiscoveredInstances().refreshInstances();

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_HOME_ASSISTANT_PLUGIN_PREFIX}/discovery/refresh`,
			expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS })
		);
	});

	it('sets the error to the translated timeout message when fetching instances times out', async () => {
		backendClient.GET.mockRejectedValue(new ApiRequestTimeoutError(30_000));
		const instances = useDiscoveredInstances();

		await instances.fetchInstances();

		expect(instances.error.value).toBe(TIMEOUT_TEXT);
	});

	it('sets the error to the translated timeout message when refreshing times out', async () => {
		backendClient.POST.mockRejectedValue(new ApiRequestTimeoutError(30_000));
		const instances = useDiscoveredInstances();

		await instances.refreshInstances();

		expect(instances.error.value).toBe(TIMEOUT_TEXT);
	});

	it('keeps the error message of other failures', async () => {
		backendClient.GET.mockRejectedValue(new Error('Backend unreachable'));
		const instances = useDiscoveredInstances();

		await instances.fetchInstances();

		expect(instances.error.value).toBe('Backend unreachable');
	});
});
