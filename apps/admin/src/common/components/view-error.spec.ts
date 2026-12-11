import { defineComponent, h, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import enUS from '../../locales/en-US.json';

import ViewError from './view-error.vue';

vi.mock('../composables/useLogger', () => ({ useLogger: () => ({ error: vi.fn() }) }));

const i18n = createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': enUS } });

const render = async (content: () => unknown) => {
	const Content = defineComponent({ render: content as () => ReturnType<typeof h> });

	const wrapper = mount(ViewError, {
		slots: { default: () => h(Content), icon: '<svg data-test-id="icon" />', message: 'Try it again later' },
		global: { plugins: [i18n] },
	});

	await nextTick();

	return wrapper;
};

const throwing = (message: string) => (): never => {
	throw new Error(message);
};

describe('ViewError.vue', () => {
	it('shows its content while nothing fails', async () => {
		const wrapper = await render(() => h('form'));

		expect(wrapper.find('form').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="state-view"]').exists()).toBe(false);
	});

	it('shows an error state with the icon and the message of the view', async () => {
		const wrapper = await render(throwing('Boom'));
		const state = wrapper.find('[data-test-id="state-view"]');

		expect(state.attributes('role')).toBe('alert');
		expect(state.find('h2').text()).toBe('An error occurred');
		expect(state.find('p').text()).toBe('Try it again later');
		expect(state.find('[data-test-id="icon"]').exists()).toBe(true);
	});

	it('shows a missing record as not found', async () => {
		const state = (await render(throwing('Device not found'))).find('[data-test-id="state-view"]');

		expect(state.attributes('role')).toBe('status');
		expect(state.find('h2').text()).toBe('Page not found');
	});
});
