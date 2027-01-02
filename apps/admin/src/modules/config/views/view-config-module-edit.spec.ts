import { computed, defineComponent, h, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, mount } from '@vue/test-utils';

import { PluginFormSection } from '../../../common';

import ViewConfigModuleEdit from './view-config-module-edit.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({ phone: false, failed: false, components: {} as Record<string, unknown> }));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({ useMeta: () => ({ meta: {} }) }));

vi.mock('../../../common', async () => ({
	...(await vi.importActual('../../../common')),
	ViewHeader: { template: '<header />' },
	useSizeClass: () => ({
		isPhone: computed(() => mocks.phone),
		isTabletPortrait: computed(() => false),
		isTouch: computed(() => false),
	}),
}));

vi.mock('../composables/useConfigModule', () => ({ useConfigModule: () => ({ configModule: ref({}), fetchConfigModule: vi.fn() }) }));

vi.mock('../composables/useModule', () => ({
	useModule: () => ({ module: ref({ name: 'Cameras' }), element: computed(() => ({ components: mocks.components })) }),
}));

vi.mock('../composables/useConfigFormHost', () => ({
	useConfigFormHost: () => ({
		formConfig: ref({}),
		formVersion: ref(0),
		loadError: ref(mocks.failed),
		remoteFormSubmit: ref(false),
		remoteFormResult: ref('none'),
		remoteFormReset: ref(false),
		remoteFormChanged: ref(false),
		saving: ref(false),
		canSave: ref(false),
		onSave: vi.fn(),
		onDiscard: vi.fn(),
		onClose: vi.fn(),
		load: vi.fn(),
	}),
}));

const form = (sections: number) =>
	defineComponent(() => () => Array.from({ length: sections }, (_, index) => h(PluginFormSection, { title: `Section ${index}` })));

const Status = { template: '<div data-test-id="status" />' };

const render = async () => {
	const wrapper = mount(ViewConfigModuleEdit, { props: { module: 'cameras-module' }, attachTo: document.body, global: { stubs: { Icon: true } } });

	await wrapper.vm.$nextTick();

	return wrapper;
};

describe('ViewConfigModuleEdit', () => {
	beforeEach(() => {
		mocks.phone = false;
		mocks.failed = false;
	});

	it('offers a way to the sections only when there are more than two', async () => {
		mocks.components = { moduleConfigEditForm: form(2) };
		expect((await render()).find('[data-test-id="config-sections-nav"]').exists()).toBe(false);

		mocks.components = { moduleConfigEditForm: form(3) };
		expect((await render()).findAll('[data-test-id="config-sections-link"]')).toHaveLength(3);
	});

	it('shows how the module is doing over its settings, on phone in the page that scrolls', async () => {
		mocks.components = { moduleConfigEditForm: form(1), moduleConfigStatus: Status };

		for (const phone of [false, true]) {
			mocks.phone = phone;

			const wrapper = await render();

			expect(wrapper.findAll('[data-test-id="status"]')).toHaveLength(1);
			expect(wrapper.find('[data-test-id="config-form-scroll"] [data-test-id="status"]').exists()).toBe(false);
			expect(wrapper.find('[data-test-id="config-form-scroll"]').classes('overflow-y-auto')).toBe(!phone);
		}
	});

	it.each([false, true])('keeps the status when the settings could not be read (phone: %s)', async (phone) => {
		mocks.phone = phone;
		mocks.failed = true;
		mocks.components = { moduleConfigEditForm: form(1), moduleConfigStatus: Status };

		const wrapper = await render();

		expect(wrapper.find('[data-test-id="config-module-load-error"]').exists()).toBe(true);
		expect(wrapper.findAll('[data-test-id="status"]')).toHaveLength(1);
	});
});
