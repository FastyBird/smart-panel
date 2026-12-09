/* eslint-disable vue/one-component-per-file -- stubs of the dropdown parts */
import { defineComponent, h } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import DevicesRowActions from './devices-row-actions.vue';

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

const render = (props: { kind: 'device' | 'channel' | 'property'; name: string; withDetail?: boolean }) =>
	mount(DevicesRowActions, {
		props,
		global: {
			stubs: { ElDropdown: DropdownStub, ElDropdownItem: ItemStub, ElDropdownMenu: Passthrough, ElTooltip: Passthrough, Icon: true },
		},
	});

describe('DevicesRowActions', () => {
	it('offers Edit as an icon and Delete only in the more menu', async () => {
		const wrapper = render({ kind: 'device', name: 'Lamp' });

		expect(wrapper.get('[data-test-id="edit-device"]').attributes('aria-label')).toContain('Lamp');
		expect(wrapper.get('[data-test-id="more-device"]').attributes('aria-label')).toContain('Lamp');
		expect(wrapper.find('[data-test-id="detail-device"]').exists()).toBe(false);
		expect(wrapper.findAllComponents(ItemStub).map((item) => item.props('command'))).toEqual(['remove']);

		await wrapper.get('[data-test-id="edit-device"]').trigger('click');
		wrapper.findComponent(DropdownStub).vm.$emit('command', 'remove');

		expect(wrapper.emitted('edit')).toHaveLength(1);
		expect(wrapper.emitted('remove')).toHaveLength(1);
	});

	it('adds Detail above Delete for rows with a page of their own', () => {
		const wrapper = render({ kind: 'channel', name: 'Relay', withDetail: true });

		expect(wrapper.findAllComponents(ItemStub).map((item) => item.props('command'))).toEqual(['detail', 'remove']);

		wrapper.findComponent(DropdownStub).vm.$emit('command', 'detail');

		expect(wrapper.emitted('detail')).toHaveLength(1);
		expect(wrapper.emitted('remove')).toBeUndefined();
	});
});
