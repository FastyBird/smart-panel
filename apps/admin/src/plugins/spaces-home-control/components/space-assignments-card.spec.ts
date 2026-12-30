import { ElDropdown } from 'element-plus';
import { describe, expect, it, vi } from 'vitest';

import { RouterLinkStub, mount } from '@vue/test-utils';

import type { ISpaceAssignment, ISpaceAssignmentsCardProps } from './space-assignments-card.types';
import SpaceAssignmentsCard from './space-assignments-card.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${Object.values(params).join(' ')}` : key) }),
}));

const items = (count: number): ISpaceAssignment[] =>
	Array.from({ length: count }, (_, index) => ({
		id: `item-${index + 1}`,
		name: `Lamp ${index + 1}`,
		icon: 'mdi:lamp',
		meta: 'Shelly',
		route: { name: 'device', params: { id: `item-${index + 1}` } },
	}));

const render = (props: Partial<ISpaceAssignmentsCardProps> = {}) =>
	mount(SpaceAssignmentsCard, {
		props: {
			id: 'devices',
			title: 'Devices',
			items: items(2),
			emptyText: 'No devices',
			addLabel: 'Add device',
			reassignLabel: 'Reassign',
			removeLabel: 'Remove',
			...props,
		},
		global: { stubs: { RouterLink: RouterLinkStub } },
	});

const rows = (wrapper: ReturnType<typeof render>) => wrapper.findAll('[data-test-id="space-assignments-row"]');

describe('SpaceAssignmentsCard', () => {
	it('lists what belongs to the space, each with a way to its detail', () => {
		const wrapper = render();

		expect(wrapper.find('[data-test-id="space-assignments-count"]').text()).toBe('2');
		expect(rows(wrapper)).toHaveLength(2);
		expect(wrapper.findComponent(RouterLinkStub).props('to')).toEqual({ name: 'device', params: { id: 'item-1' } });
	});

	it('shows four rows whole, and from the fifth on three with the rest on demand', async () => {
		expect(rows(render({ items: items(4) }))).toHaveLength(4);

		const wrapper = render({ items: items(6) });
		const more = wrapper.find('[data-test-id="space-assignments-more"]');

		expect(rows(wrapper)).toHaveLength(3);
		expect(more.text()).toBe('spacesHomeControlPlugin.configure.showMore 3');

		await more.trigger('click');

		expect(rows(wrapper)).toHaveLength(6);
		expect(more.attributes('aria-expanded')).toBe('true');
	});

	it('passes on what the menu of a row asks for', () => {
		const wrapper = render();
		const menu = wrapper.findAllComponents(ElDropdown)[1];

		menu.vm.$emit('command', 'reassign');
		menu.vm.$emit('command', 'remove');

		expect(wrapper.emitted('reassign')).toEqual([['item-2']]);
		expect(wrapper.emitted('remove')).toEqual([['item-2']]);
	});

	it('says that nothing is assigned and still offers to add', async () => {
		const wrapper = render({ items: [] });

		expect(wrapper.find('[data-test-id="space-assignments-empty"]').text()).toBe('No devices');

		await wrapper.find('[data-test-id="space-assignments-add"]').trigger('click');

		expect(wrapper.emitted('add')).toHaveLength(1);
	});
});
