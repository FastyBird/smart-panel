import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../common';

import ModbusTemplatesCatalog from './modbus-templates-catalog.vue';

const templatesStore = { catalog: null, fetch: vi.fn(), reload: vi.fn() };

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});
vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useFlashMessage: () => ({ success: vi.fn(), error: vi.fn() }),
		useLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
		injectStoresManager: () => ({ getStore: () => templatesStore }),
	};
});

describe('ModbusTemplatesCatalog', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('shows the translated timeout message when the catalog fails to load on a timeout', async () => {
		templatesStore.fetch.mockRejectedValue(new ApiRequestTimeoutError(30_000));

		const wrapper = shallowMount(ModbusTemplatesCatalog, { global: { directives: { loading: {} } } });
		await flushPromises();

		expect(wrapper.findComponent({ name: 'ElAlert' }).props('title')).toBe('application.messages.requestTimedOut');
	});
});
