/* eslint-disable vue/one-component-per-file -- stubs of the dropdown parts */
import { defineComponent, h } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { IAutomation } from '../../store/automations.store.types';

import AutomationsRowActions from './automations-row-actions.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}));

// Renders its trigger and its menu, and re-emits a chosen command
const DropdownStub = defineComponent({
	name: 'ElDropdown',
	emits: ['command'],
	setup:
		(_, { slots }) =>
		() =>
			h('div', [slots.default?.(), slots.dropdown?.()]),
});

const ItemStub = defineComponent({
	name: 'ElDropdownItem',
	props: { command: { type: String, default: undefined } },
	setup:
		(_, { slots }) =>
		() =>
			h('div', slots.default?.()),
});

const Passthrough = defineComponent({
	setup:
		(_, { slots }) =>
		() =>
			h('div', slots.default?.()),
});

describe('AutomationsRowActions', () => {
	it('offers Edit as an icon and the rest, Remove last, in the more menu', async () => {
		const wrapper = mount(AutomationsRowActions, {
			props: { automation: { id: '1', name: 'Night mode' } as IAutomation },
			global: {
				stubs: { ElDropdown: DropdownStub, ElDropdownItem: ItemStub, ElDropdownMenu: Passthrough, ElTooltip: Passthrough, Icon: true },
			},
		});

		expect(wrapper.get('[data-test-id="edit-automation"]').attributes('aria-label')).toContain('Night mode');
		expect(wrapper.get('[data-test-id="more-automation"]').attributes('aria-label')).toContain('Night mode');
		expect(wrapper.findAllComponents(ItemStub).map((item) => item.props('command'))).toEqual(['flow', 'export', 'remove']);

		await wrapper.get('[data-test-id="edit-automation"]').trigger('click');

		const menu = wrapper.findComponent(DropdownStub);

		menu.vm.$emit('command', 'flow');
		menu.vm.$emit('command', 'export');
		menu.vm.$emit('command', 'remove');

		expect(wrapper.emitted('edit')).toEqual([['1']]);
		expect(wrapper.emitted('flow')).toEqual([['1']]);
		expect(wrapper.emitted('export')).toEqual([['1']]);
		expect(wrapper.emitted('remove')).toEqual([['1']]);
	});
});
