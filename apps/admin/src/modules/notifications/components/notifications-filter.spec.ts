import { type ComponentPublicInstance, type Ref, reactive } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import type { INotificationsFilter } from '../schemas/list.schemas';

import NotificationsFilter from './notifications-filter.vue';

vi.mock('vue-i18n', () => ({
	// `common`'s index pulls in the app's locale setup, which builds a real i18n instance.
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, locale: { value: 'en-US' } }),
}));

const mocks = vi.hoisted(() => ({ isPhone: null as unknown as Ref<boolean> }));

vi.mock('../../../common', async () => {
	const { ref } = await import('vue');

	mocks.isPhone = ref(false);

	return { useSizeClass: () => ({ isPhone: mocks.isPhone }) };
});

const mountFilter = async (
	props: Partial<{ filters: INotificationsFilter; filtersActive: boolean; selectedCount: number; selecting: boolean; unreadCount: number }> = {}
): Promise<VueWrapper<ComponentPublicInstance>> => {
	const wrapper = mount(NotificationsFilter, {
		props: {
			filters: reactive<INotificationsFilter>({ status: 'all', severity: [], source: undefined, unread: false }),
			filtersActive: false,
			...props,
		},
		global: {
			// The drawer's body is only rendered while it is open
			stubs: {
				ElDrawer: { name: 'ElDrawer', props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
				ListNotificationsAdjust: { name: 'ListNotificationsAdjust', props: ['filters', 'filtersActive'], template: '<div />' },
				ElDropdown: { name: 'ElDropdown', emits: ['command'], template: '<div><slot /><slot name="dropdown" /></div>' },
				ElDropdownMenu: { template: '<ul><slot /></ul>' },
				ElDropdownItem: { template: '<li><slot /></li>' },
			},
		},
	});

	await flushPromises();

	return wrapper;
};

describe('NotificationsFilter', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.isPhone.value = false;
	});

	it('opens the drawer that holds status, severity and source', async () => {
		const wrapper = await mountFilter();

		expect(wrapper.findComponent({ name: 'ListNotificationsAdjust' }).exists()).toBe(false);

		await wrapper.find('[data-test-id="adjust-notifications-filters"]').trigger('click');

		expect(wrapper.findComponent({ name: 'ListNotificationsAdjust' }).exists()).toBe(true);
	});

	it('switches between all and unread in the row', async () => {
		const filters = reactive<INotificationsFilter>({ status: 'all', severity: [], source: undefined, unread: false });
		const wrapper = await mountFilter({ filters });

		wrapper.findComponent({ name: 'ElSegmented' }).vm.$emit('update:modelValue', true);

		expect(filters.unread).toBe(true);
	});

	it('has chips on phone, with the number of unread ones', async () => {
		mocks.isPhone.value = true;

		const filters = reactive<INotificationsFilter>({ status: 'all', severity: [], source: undefined, unread: false });
		const wrapper = await mountFilter({ filters, unreadCount: 3 });
		const chips = wrapper.findAll('[data-test-id="notifications-filter-chip"]');

		expect(chips.map((chip) => chip.attributes('aria-pressed'))).toEqual(['true', 'false']);
		expect(chips[1].text()).toBe('notificationsModule.fields.filters.unread.options.unread · 3');

		await chips[1].trigger('click');

		expect(filters.unread).toBe(true);
	});

	it('counts the filters only the drawer shows', async () => {
		const wrapper = await mountFilter({ filters: { status: 'active', severity: [], source: 'system-module', unread: true } });

		expect(wrapper.findComponent({ name: 'ElBadge' }).props('value')).toBe(2);
	});

	it('turns picking rows on and off', async () => {
		const wrapper = await mountFilter();
		const toggle = wrapper.find('[data-test-id="select-notifications"]');

		await toggle.trigger('click');
		await wrapper.setProps({ selecting: true });

		expect(toggle.attributes('aria-pressed')).toBe('true');

		await toggle.trigger('click');

		expect(wrapper.emitted('update:selecting')).toEqual([[true], [false]]);
	});

	it('shows the bulk bar once rows are selected, Delete in the more menu, and forwards its actions', async () => {
		const wrapper = await mountFilter({ selectedCount: 0 });

		expect(wrapper.find('[data-test-id="notifications-filter-bulk"]').exists()).toBe(false);

		await wrapper.setProps({ selectedCount: 2 });

		expect(wrapper.text()).toContain('application.bulkActions.selected');

		const buttons = wrapper.findAll('button[data-test-id^="bulk-"]').map((button) => button.attributes('data-test-id'));

		expect(buttons).toEqual(['bulk-mark-read', 'bulk-mark-unread', 'bulk-dismiss', 'bulk-more']);
		expect(wrapper.find('[data-test-id="bulk-delete"]').classes()).toContain('text-danger!');

		await wrapper.find('[data-test-id="bulk-dismiss"]').trigger('click');
		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'delete');
		await wrapper.find('[data-test-id="notifications-clear-selection"]').trigger('click');

		expect(wrapper.emitted('bulk-action')).toEqual([['dismiss'], ['delete']]);
		expect(wrapper.emitted('clear-selection')).toHaveLength(1);
	});
});
