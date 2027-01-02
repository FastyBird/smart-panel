import { afterEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, enableAutoUnmount, mount } from '@vue/test-utils';

import ConfigModulesTable from './config-modules-table.vue';

enableAutoUnmount(afterEach);

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

const module = (id: string, enabled: boolean | null) => ({ id, name: id, icon: 'mdi:cog', enabled, canToggle: true, toggling: false });

const listed = (wrapper: VueWrapper): (string | undefined)[] =>
	wrapper.findAll('[data-test-id="config-modules-row"]').map((row) => row.attributes('data-item-id'));

describe('ConfigModulesTable.vue', (): void => {
	it('filters by a state that is known: a module whose state is not read is neither on nor off', async (): Promise<void> => {
		const wrapper = mount(ConfigModulesTable, {
			props: { items: [module('on', true), module('off', false), module('unknown', null)] },
			attachTo: document.body,
			global: { stubs: { Icon: true } },
		});

		const bar = wrapper.findComponent({ name: 'ListFilterBar' });

		await wrapper.vm.$nextTick();

		expect(listed(wrapper)).toEqual(['on', 'off', 'unknown']);

		bar.vm.$emit('quick-filter', 'show', 'enabled');
		await wrapper.vm.$nextTick();

		expect(listed(wrapper)).toEqual(['on']);

		bar.vm.$emit('quick-filter', 'show', 'disabled');
		await wrapper.vm.$nextTick();

		expect(listed(wrapper)).toEqual(['off']);
	});
});
