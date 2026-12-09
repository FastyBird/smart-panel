import type { Ref } from 'vue';

import { ElPagination, ElSelect } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ListFilterBar } from '../../../common';
import { UsersModuleUserRole } from '../../../openapi.constants';
import type { IUser } from '../store/users.store.types';

import ListUsersAdjust from './list-users-adjust.vue';
import type { IListUsersProps } from './list-users.types';
import ListUsers from './list-users.vue';
import UsersRowList from './users-row-list.vue';
import UsersTable from './users-table.vue';

enableAutoUnmount(afterEach);

const mocks = vi.hoisted(() => ({
	isPhone: null as unknown as Ref<boolean>,
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual<typeof import('../../../common')>('../../../common');
	const { ref: vueRef } = await import('vue');

	mocks.isPhone = vueRef(false);

	return {
		...actual,
		// jsdom reports a narrow viewport; the tests pick the size class themselves
		useSizeClass: () => ({
			isPhone: mocks.isPhone,
			isTabletPortrait: vueRef(false),
			isTabletLandscape: vueRef(false),
			isDesktop: vueRef(true),
			isTouch: vueRef(false),
			sizeClass: vueRef('dt'),
		}),
	};
});

const user = (id: string, role: UsersModuleUserRole): IUser => ({
	id,
	username: `user-${id}`,
	firstName: null,
	lastName: null,
	email: `${id}@example.com`,
	role,
	language: null,
	draft: false,
	isHidden: false,
	createdAt: new Date(),
	updatedAt: null,
});

const USERS = [user('1', UsersModuleUserRole.admin), user('2', UsersModuleUserRole.owner)];

const mountList = (props: Partial<IListUsersProps> = {}) =>
	mount(ListUsers, {
		props: {
			items: USERS,
			allItems: USERS,
			totalRows: USERS.length,
			filters: { search: undefined, roles: [] },
			filtersActive: false,
			paginateSize: 10,
			paginatePage: 1,
			sortBy: 'username',
			sortDir: 'ascending',
			loading: false,
			...props,
		},
	});

describe('ListUsers', (): void => {
	beforeEach((): void => {
		mocks.isPhone.value = false;

		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe(): void {}
				unobserve(): void {}
				disconnect(): void {}
			}
		);
	});

	afterEach((): void => {
		vi.unstubAllGlobals();
	});

	it('shows the filter bar and the table above phone width', (): void => {
		const wrapper = mountList();

		expect(wrapper.findComponent(ListFilterBar).exists()).toBe(true);
		expect(wrapper.findComponent(UsersTable).props('items')).toStrictEqual(USERS);
		expect(wrapper.findComponent(UsersRowList).exists()).toBe(false);
	});

	it('shows a row list instead of the table on phone', (): void => {
		mocks.isPhone.value = true;

		const wrapper = mountList({ currentUserId: '1' });

		expect(wrapper.findComponent(UsersTable).exists()).toBe(false);
		expect(wrapper.findComponent(UsersRowList).props('currentUserId')).toBe('1');
	});

	it('passes edit, remove and reset on from the table and from the rows', async (): Promise<void> => {
		const wrapper = mountList();

		wrapper.findComponent(UsersTable).vm.$emit('edit', '1');
		wrapper.findComponent(UsersTable).vm.$emit('remove', '1');
		wrapper.findComponent(UsersTable).vm.$emit('reset-filters');

		mocks.isPhone.value = true;
		await flushPromises();

		wrapper.findComponent(UsersRowList).vm.$emit('edit', '2');

		expect(wrapper.emitted('edit')).toEqual([['1'], ['2']]);
		expect(wrapper.emitted('remove')).toEqual([['1']]);
		expect(wrapper.emitted('reset-filters')).toHaveLength(1);
	});

	it('searches through the filter bar, and counts the role filter as active', async (): Promise<void> => {
		const filters = { search: undefined as string | undefined, roles: [] as UsersModuleUserRole[] };

		const wrapper = mountList({ filters });

		expect(wrapper.findComponent(ListFilterBar).props('activeCount')).toBe(0);

		wrapper.findComponent(ListFilterBar).vm.$emit('update:search', 'admin');
		await flushPromises();

		expect(filters.search).toBe('admin');

		await wrapper.setProps({ filters: { search: 'admin', roles: [UsersModuleUserRole.admin] } });

		expect(wrapper.findComponent(ListFilterBar).props('search')).toBe('admin');
		expect(wrapper.findComponent(ListFilterBar).props('activeCount')).toBe(1);
	});

	it('filters by role through the quick filter, and clears it again', async (): Promise<void> => {
		const filters = { search: undefined as string | undefined, roles: [] as UsersModuleUserRole[] };

		const wrapper = mountList({ filters });

		const quickFilter = (): { id: string; value?: string | null; options: { value: string }[] } =>
			(wrapper.findComponent(ListFilterBar).props('quickFilters') as { id: string; value?: string | null; options: { value: string }[] }[])[0]!;

		expect(quickFilter().id).toBe('role');
		expect(quickFilter().options.map((option) => option.value)).toEqual([
			UsersModuleUserRole.owner,
			UsersModuleUserRole.admin,
			UsersModuleUserRole.user,
		]);
		expect(quickFilter().value).toBeNull();

		wrapper.findComponent(ListFilterBar).vm.$emit('quick-filter', 'role', UsersModuleUserRole.admin);
		await flushPromises();

		expect(filters.roles).toEqual([UsersModuleUserRole.admin]);

		await wrapper.setProps({ filters: { search: undefined, roles: [UsersModuleUserRole.admin] } });

		expect(quickFilter().value).toBe(UsersModuleUserRole.admin);

		wrapper.findComponent(ListFilterBar).vm.$emit('quick-filter', 'role', null);
		await flushPromises();

		expect(wrapper.props('filters').roles).toEqual([]);
	});

	it('keeps filtering by several roles through the filters drawer', async (): Promise<void> => {
		const filters = { search: undefined as string | undefined, roles: [] as UsersModuleUserRole[] };

		const wrapper = mountList({ filters });

		// The role checkboxes live in the bar's filters drawer
		await wrapper.find('[data-test-id="list-filter-bar-filters"]').trigger('click');
		await flushPromises();

		const drawer = wrapper.findComponent(ListUsersAdjust);

		expect(drawer.exists()).toBe(true);

		drawer.vm.$emit('update:filters', { search: undefined, roles: [UsersModuleUserRole.admin, UsersModuleUserRole.user] });
		await flushPromises();

		expect(wrapper.emitted('update:filters')?.at(-1)?.[0]).toEqual({
			search: undefined,
			roles: [UsersModuleUserRole.admin, UsersModuleUserRole.user],
		});

		await wrapper.setProps({ filters: { search: undefined, roles: [UsersModuleUserRole.admin, UsersModuleUserRole.user] } });

		// Two roles read as "Several roles" in the single-value quick filter, not All, and count as an active filter
		const quickFilter = (
			wrapper.findComponent(ListFilterBar).props('quickFilters') as { value?: string | null; options: { value: string; label: string }[] }[]
		)[0]!;
		const several = quickFilter.options.find((option) => option.value === quickFilter.value);

		expect(quickFilter.value).not.toBeNull();
		expect(several?.label).toBe('usersModule.fields.role.several');
		expect(wrapper.findComponent(ListFilterBar).props('activeCount')).toBe(1);

		// Choosing "Several roles" again keeps the roles
		wrapper.findComponent(ListFilterBar).vm.$emit('quick-filter', 'role', quickFilter.value);
		await flushPromises();

		expect(wrapper.props('filters').roles).toEqual([UsersModuleUserRole.admin, UsersModuleUserRole.user]);
	});

	it('clears several roles when All is chosen in the phone drawer', async (): Promise<void> => {
		mocks.isPhone.value = true;

		const wrapper = mountList({ filters: { search: undefined, roles: [UsersModuleUserRole.admin, UsersModuleUserRole.user] } });

		await wrapper.find('[data-test-id="list-filter-bar-filters"]').trigger('click');
		await flushPromises();

		// The drawer's role select shows the several-roles state, so picking All is a change it emits
		const select = wrapper.findComponent<typeof ElSelect>('[data-test-id="list-filter-bar-drawer-quick-filter"]');

		expect(select.props('modelValue')).not.toBe('');

		select.vm.$emit('update:modelValue', '');
		await flushPromises();

		expect(wrapper.props('filters').roles).toEqual([]);
	});

	it('deletes the selected rows in bulk', async (): Promise<void> => {
		const wrapper = mountList();

		wrapper.findComponent(UsersTable).vm.$emit('selected-changes', [USERS[0]]);
		await flushPromises();

		expect(wrapper.findComponent(ListFilterBar).props('selectedCount')).toBe(1);

		await wrapper.get('[data-test-id="bulk-delete"]').trigger('click');

		expect(wrapper.emitted('bulk-action')).toEqual([['delete', [USERS[0]]]]);
	});

	it('passes sorting and pagination on', async (): Promise<void> => {
		const wrapper = mountList();

		wrapper.findComponent(UsersTable).vm.$emit('update:sort-by', 'email');
		await flushPromises();

		expect(wrapper.emitted('update:sort-by')).toEqual([['email']]);

		const pagination = wrapper.findComponent(ElPagination);

		pagination.vm.$emit('current-change', 2);
		pagination.vm.$emit('size-change', 20);

		expect(wrapper.emitted('update:paginate-page')![0]).toEqual([2]);
		expect(wrapper.emitted('update:paginate-size')![0]).toEqual([20]);
	});

	it('keeps the sorting in step with the page', async (): Promise<void> => {
		const wrapper = mountList();

		await wrapper.setProps({ sortDir: 'descending' });

		expect(wrapper.findComponent(UsersTable).props('sortDir')).toBe('descending');
	});
});
