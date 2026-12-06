import { computed, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../../common';
import type { IUseModbusDeviceWizard } from '../../composables/useModbusDeviceWizard';

import ModbusWizardTemplateStep from './modbus-wizard-template-step.vue';

const apply = vi.fn(),
	startEmpty = vi.fn();
const flashError = vi.hoisted(() => vi.fn());
const catalog = {
	templates: [{ id: 'board', name: 'Specific board', manufacturer: 'Vendor', model: 'Board', source: 'builtin', channelCount: 1, pointCount: 8 }],
	files: [],
};
const templatesStore = { catalog: catalog as typeof catalog | null, fetch: vi.fn() };

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});
vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return {
		...actual,
		useFlashMessage: () => ({ error: flashError }),
		injectStoresManager: () => ({ getStore: () => templatesStore }),
	};
});
const render = () =>
	mount(ModbusWizardTemplateStep, {
		props: {
			wizard: {
				state: { template: null, startedEmpty: false },
				applyingTemplate: ref(false),
				endpointMismatch: computed(() => null),
				applyTemplate: apply,
				startEmpty,
			} as unknown as IUseModbusDeviceWizard,
		},
	});

describe('optional Modbus template catalog', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		templatesStore.catalog = catalog;
	});

	it('offers custom configuration immediately and opens the hardware catalog only on request', async () => {
		const wrapper = render();
		expect(wrapper.find('[data-test-id="template-start-empty"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="template-board"]').exists()).toBe(false);
		await wrapper.get('[data-test-id="template-browse"]').trigger('click');
		expect(wrapper.find('[data-test-id="template-board"]').exists()).toBe(true);
		await wrapper.get('[data-test-id="template-board"]').trigger('click');
		expect(apply).toHaveBeenCalledWith('board');
		wrapper.unmount();
	});

	it('shows the translated timeout message when loading templates times out', async () => {
		templatesStore.catalog = null;
		templatesStore.fetch.mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

		const wrapper = render();
		await flushPromises();

		expect(wrapper.findComponent({ name: 'ElAlert' }).props('title')).toBe('application.messages.requestTimedOut');
		wrapper.unmount();
	});

	it('flashes the translated timeout message when applying a template times out', async () => {
		apply.mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

		const wrapper = render();
		await wrapper.get('[data-test-id="template-browse"]').trigger('click');
		await wrapper.get('[data-test-id="template-board"]').trigger('click');
		await flushPromises();

		expect(flashError).toHaveBeenCalledWith('application.messages.requestTimedOut');
		wrapper.unmount();
	});
});
