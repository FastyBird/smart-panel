import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../../common';
import type { IUseModbusDeviceWizard } from '../../composables/useModbusDeviceWizard';

import ModbusWizardEndpointStep from './modbus-wizard-endpoint-step.vue';

const flashError = vi.hoisted(() => vi.fn());
const endpointsStore = { findAll: vi.fn((): unknown[] => []), fetch: vi.fn() };

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});
vi.mock('vue-router', async () => {
	const actual = await vi.importActual('vue-router');

	return { ...actual, useRouter: () => ({ resolve: () => ({ href: '/endpoints' }) }) };
});
vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return {
		...actual,
		useFlashMessage: () => ({ error: flashError }),
		injectStoresManager: () => ({ getStore: () => endpointsStore }),
	};
});

describe('ModbusWizardEndpointStep', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('flashes the translated timeout message when loading endpoints times out', async () => {
		endpointsStore.fetch.mockRejectedValue(new ApiRequestTimeoutError(30_000));

		const wizard = {
			state: { endpointMode: 'existing', endpointId: null, newEndpoint: {} },
			savingEndpoint: { value: false },
			setEndpointMode: vi.fn(),
		} as unknown as IUseModbusDeviceWizard;

		shallowMount(ModbusWizardEndpointStep, { props: { wizard } });
		await flushPromises();

		expect(flashError).toHaveBeenCalledWith('application.messages.requestTimedOut');
	});
});
