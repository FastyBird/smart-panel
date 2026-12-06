import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../common';

import ThermostatMemberInstallation from './thermostat-member-installation.vue';

const client = { GET: vi.fn(), PUT: vi.fn() };
const flashMessage = { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() };

vi.mock('vue-i18n', async (original) => ({
	...(await original<typeof import('vue-i18n')>()),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async (original) => ({
	...(await original<typeof import('../../../common')>()),
	useBackend: () => ({ client }),
	useFlashMessage: () => flashMessage,
}));

vi.mock('../utils/thermostat-member-installation', async (original) => ({
	...(await original<typeof import('../utils/thermostat-member-installation')>()),
	memberInstallationBlocker: () => null,
	memberInstallationRequest: () => ({ staged: true }),
}));

const claim = { id: 'claim', revision: 1, qualification_generation: null, protection: { source_property: 'p' } };

const mountComponent = () =>
	shallowMount(ThermostatMemberInstallation, {
		props: { claim: claim as never, configurationRevision: 3, requestedLimit: 25, disabled: false },
	});

describe('thermostat member installation', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		client.GET.mockImplementation(async (path: string) =>
			path.includes('thermostat-installations')
				? { data: undefined, response: { status: 404 } }
				: { data: { data: { configuration_revision: 3, claim_revision: 1, reasons: [] } }, response: { status: 200 } }
		);
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('shows the translated timeout message, not the English one, when staging times out', async () => {
		client.PUT.mockRejectedValue(new ApiRequestTimeoutError(30_000));
		const wrapper = mountComponent();
		await flushPromises();

		await (wrapper.vm as unknown as { stage: () => Promise<void> }).stage();
		await flushPromises();

		expect(client.PUT).toHaveBeenCalledTimes(1);
		expect(flashMessage.error).toHaveBeenCalledWith('application.messages.requestTimedOut');
		expect(flashMessage.error.mock.calls.flat().join(' ')).not.toContain('The request timed out.');
	});

	it('keeps the technical text for other staging failures', async () => {
		client.PUT.mockRejectedValue(new Error('revision_conflict'));
		const wrapper = mountComponent();
		await flushPromises();

		await (wrapper.vm as unknown as { stage: () => Promise<void> }).stage();
		await flushPromises();

		expect(flashMessage.error).toHaveBeenCalledWith(expect.stringContaining('revision_conflict'));
	});
});
