/* eslint-disable vue/one-component-per-file */
import { computed, defineComponent, h, ref } from 'vue';
import { type Router, RouterView, createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../displays.constants';

import ViewDisplay from './view-display.vue';

const confirm = vi.fn();
const warning = vi.fn();

const displayRef = ref<{ id: string; name: string; macAddress: string } | null>(null);

const remove = vi.fn();

// Ends once the live settings are saved
const settled = vi.fn(() => Promise.resolve());

// A removal of the display, started anywhere, is on its way
const storeRemoving = ref<boolean>(false);

// IDs the store has no display for, whatever `displayRef` holds
const missingIds = new Set<string>();

const ID = '00000000-0000-4000-8000-00000000d001';
const OTHER_ID = '00000000-0000-4000-8000-00000000d002';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({ meta: {} }),
}));

vi.mock('element-plus', () => ({
	ElButton: { name: 'ElButton', template: '<button v-bind="$attrs"><slot /></button>' },
	ElTooltip: { name: 'ElTooltip', template: '<div><slot /></div>' },
	ElTabs: { name: 'ElTabs', props: ['modelValue'], emits: ['tab-change'], template: '<div><slot /></div>' },
	ElTabPane: { name: 'ElTabPane', props: ['name'], template: '<section><slot /></section>' },
	ElDropdown: { name: 'ElDropdown', emits: ['command'], template: '<div><slot /><slot name="dropdown" /></div>' },
	ElDropdownMenu: { name: 'ElDropdownMenu', template: '<div><slot /></div>' },
	ElDropdownItem: { name: 'ElDropdownItem', props: ['command'], template: '<div v-bind="$attrs"><slot /></div>' },
	ElMessageBox: { confirm: (...args: unknown[]) => confirm(...args) },
}));

vi.mock('@iconify/vue', () => ({
	Icon: { name: 'Icon', template: '<i />' },
}));

vi.mock('../../../common', () => ({
	AppBreadcrumbs: { name: 'AppBreadcrumbs', props: ['items'], template: '<div />' },
	ViewHeader: { name: 'ViewHeader', props: ['actions'], template: '<div><slot name="actions" /></div>' },
	ViewError: { name: 'ViewError', template: '<div><slot /></div>' },
	StateView: { name: 'StateView', props: ['kind'], template: '<div />' },
	EditDrawerLayout: { name: 'EditDrawerLayout', props: ['open'], template: '<div><slot /><slot name="form" /></div>' },
	provideEditDrawer: () => ({ inDrawer: computed<boolean>(() => true) }),
	useFlashMessage: () => ({ success: vi.fn(), error: vi.fn(), warning }),
}));

vi.mock('../../dashboard/composables/composables', () => ({
	usePages: () => ({ pages: ref([]), fetchPages: vi.fn(), loaded: ref(true) }),
}));

vi.mock('../../spaces/composables', () => ({
	useSpaces: () => ({ fetchSpaces: vi.fn(), firstLoadFinished: ref(true) }),
}));

vi.mock('../composables/composables', () => ({
	useDisplay: (id: { value: string }) => ({
		display: computed(() => (missingIds.has(id.value) ? null : displayRef.value)),
		isLoading: ref(false),
		isRemoving: storeRemoving,
	}),
	useDisplaysActions: () => ({ remove }),
}));

vi.mock('../components/display-summary.vue', () => ({ default: { name: 'DisplaySummary', template: '<div />' } }));
vi.mock('../components/display-overview.vue', () => ({
	default: { name: 'DisplayOverview', props: ['disabled'], template: '<div />', methods: { settled: () => settled() } },
}));
vi.mock('../components/display-tokens.vue', () => ({ default: { name: 'DisplayTokens', template: '<div />' } }));

// The routed edit form: records the dirty state it was mounted with
const mountedWith: boolean[] = [];

const RoutedForm = defineComponent({
	name: 'RoutedForm',
	props: { remoteFormChanged: { type: Boolean, default: false } },
	emits: ['update:remote-form-changed'],
	setup(props) {
		mountedWith.push(props.remoteFormChanged);

		return (): ReturnType<typeof h> => h('form');
	},
});

const makeRouter = (): Router =>
	createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/displays', name: RouteNames.DISPLAYS, component: { render: () => null } },
			{ path: '/elsewhere', name: 'elsewhere', component: { render: () => null } },
			{
				path: '/display/:id',
				name: RouteNames.DISPLAY,
				component: ViewDisplay,
				props: true,
				children: [
					{ path: 'edit', name: RouteNames.DISPLAY_EDIT, component: RoutedForm, props: true },
					{ path: 'tokens', name: RouteNames.DISPLAY_TOKENS, component: { render: () => null } },
				],
			},
		],
	});

const mountAt = async (path: string) => {
	const router = makeRouter();

	await router.push(path);

	const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

	await flushPromises();

	return { wrapper, router };
};

enableAutoUnmount(afterEach);

describe('ViewDisplay', () => {
	beforeEach(() => {
		mountedWith.length = 0;
		confirm.mockReset();
		warning.mockReset();
		remove.mockReset();
		storeRemoving.value = false;
		missingIds.clear();
		displayRef.value = { id: ID, name: 'Kitchen', macAddress: 'aa:bb' };
	});

	it('opens Access tokens from its own link and keeps the route in step with the tab', async () => {
		const { wrapper, router } = await mountAt(`/display/${ID}/tokens`);
		const tabs = wrapper.findComponent({ name: 'ElTabs' });

		expect(tabs.props('modelValue')).toBe('tokens');

		tabs.vm.$emit('tab-change', 'overview');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);
		expect(tabs.props('modelValue')).toBe('overview');
	});

	it('opens edit in the drawer and returns to the tab it was opened from', async () => {
		const { wrapper, router } = await mountAt(`/display/${ID}/tokens`);

		await wrapper.find('[data-test-id="display-edit"]').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_EDIT);
		expect(wrapper.findComponent({ name: 'EditDrawerLayout' }).props('open')).toBe(true);
		expect(wrapper.findComponent({ name: 'ElTabs' }).props('modelValue')).toBe('tokens');

		wrapper.findComponent({ name: 'EditDrawerLayout' }).vm.$emit('close');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_TOKENS);
	});

	it('returns to Access tokens when the edit form leaves on its own', async () => {
		const { wrapper, router } = await mountAt(`/display/${ID}/tokens`);

		await wrapper.find('[data-test-id="display-edit"]').trigger('click');
		await flushPromises();

		// The form's own Save, Close and Discard go to the display's base route
		await router.replace({ name: RouteNames.DISPLAY, params: { id: ID } });
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_TOKENS);
		expect(wrapper.findComponent({ name: 'ElTabs' }).props('modelValue')).toBe('tokens');
	});

	it('asks before closing a changed form, and keeps it when the discard is declined', async () => {
		const { wrapper, router } = await mountAt(`/display/${ID}/edit`);

		wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', true);
		confirm.mockRejectedValue('cancel');

		wrapper.findComponent({ name: 'EditDrawerLayout' }).vm.$emit('close');
		await flushPromises();

		expect(confirm).toHaveBeenCalledTimes(1);
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_EDIT);

		confirm.mockResolvedValue(true);

		wrapper.findComponent({ name: 'EditDrawerLayout' }).vm.$emit('close');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		// The next edit form starts clean
		await wrapper.find('[data-test-id="display-edit"]').trigger('click');
		await flushPromises();

		expect(mountedWith).toEqual([false, false]);
	});

	it('opens Access tokens from the header Manage tokens button', async () => {
		const { wrapper, router } = await mountAt(`/display/${ID}`);

		expect(wrapper.find('[data-test-id="display-edit"]').text()).toBe('displaysModule.buttons.edit.title');

		await wrapper.find('[data-test-id="display-manage-tokens"]').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_TOKENS);
		expect(wrapper.findComponent({ name: 'ElTabs' }).props('modelValue')).toBe('tokens');
	});

	it('removes the display from the more menu and goes back to the list without the deleted warning', async () => {
		let finishRequest: (removed: boolean) => void = () => {};

		// The store drops the display as soon as the request starts
		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					displayRef.value = null;
					finishRequest = resolve;
				})
		);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		expect(wrapper.find('[data-test-id="display-remove"]').exists()).toBe(true);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(remove).toHaveBeenCalledWith(ID, expect.objectContaining({ onConfirmed: expect.any(Function) }));

		// The request is still on its way: the page waits for it
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		finishRequest(true);
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
		expect(warning).not.toHaveBeenCalled();
	});

	it('does not send the user back to the list when they left before the remove request succeeded', async () => {
		let finishRequest: (removed: boolean) => void = () => {};

		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					displayRef.value = null;
					finishRequest = resolve;
				})
		);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		await router.push('/elsewhere');

		finishRequest(true);
		await flushPromises();

		expect(router.currentRoute.value.name).toBe('elsewhere');
	});

	it('shows the loading state while a removal started elsewhere is on its way', async () => {
		const { wrapper, router } = await mountAt(`/display/${ID}`);

		storeRemoving.value = true;
		displayRef.value = null;
		await flushPromises();

		expect(wrapper.findComponent({ name: 'StateView' }).props('kind')).toBe('loading');
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		// The request failed: the store puts the display back
		displayRef.value = { id: ID, name: 'Kitchen', macAddress: 'aa:bb' };
		storeRemoving.value = false;
		await flushPromises();

		expect(wrapper.findComponent({ name: 'StateView' }).exists()).toBe(false);
		expect(warning).not.toHaveBeenCalled();
	});

	it('stays on the display when the remove request fails and the store puts it back', async () => {
		let failRequest: () => void = () => {};

		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					displayRef.value = null;
					failRequest = (): void => {
						displayRef.value = { id: ID, name: 'Kitchen', macAddress: 'aa:bb' };
						resolve(false);
					};
				})
		);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		failRequest();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);
		expect(warning).not.toHaveBeenCalled();
	});

	it('asks before removing over a changed edit form, and does not remove when the discard is declined', async () => {
		const { wrapper, router } = await mountAt(`/display/${ID}/edit`);

		wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', true);
		confirm.mockRejectedValue('cancel');

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(confirm).toHaveBeenCalledTimes(1);
		expect(remove).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_EDIT);
	});

	it.each([true, false])(
		'closes the edit form before the removal is confirmed, so nothing typed meanwhile is lost (changed: %s)',
		async (changed) => {
			confirm.mockResolvedValue('confirm');

			// Still waiting for the removal to be confirmed
			remove.mockImplementation(() => new Promise<boolean>(() => {}));

			const { wrapper, router } = await mountAt(`/display/${ID}/edit`);

			wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', changed);
			await flushPromises();

			wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
			await flushPromises();

			expect(confirm).toHaveBeenCalledTimes(changed ? 1 : 0);
			expect(remove).toHaveBeenCalledTimes(1);
			expect(wrapper.findComponent(RoutedForm).exists()).toBe(false);
			expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);
		}
	);

	it('does not remove another display when the page moved on while the discard dialog was open', async () => {
		let acceptDiscard: () => void = () => {};

		confirm.mockReturnValueOnce(new Promise<void>((resolve) => (acceptDiscard = resolve)));

		const { wrapper, router } = await mountAt(`/display/${ID}/edit`);

		wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', true);
		await flushPromises();

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		await router.push(`/display/${OTHER_ID}`);
		await flushPromises();

		acceptDiscard();
		await flushPromises();

		expect(remove).not.toHaveBeenCalled();
		expect(router.currentRoute.value.fullPath).toBe(`/display/${OTHER_ID}`);
	});

	it('closes the edit form and keeps Edit off while the confirmed removal is on its way', async () => {
		let finishRequest: (removed: boolean) => void = () => {};

		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					finishRequest = resolve;
				})
		);

		const { wrapper, router } = await mountAt(`/display/${ID}/edit`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		// The request is pending: the form is closed and cannot be opened again to type into
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);
		expect(wrapper.find('[data-test-id="display-edit"]').attributes('disabled')).toBeDefined();

		const actions = (): { disabled?: boolean; handler: () => void }[] => wrapper.findComponent({ name: 'ViewHeader' }).props('actions');

		expect(actions()[0]?.disabled).toBe(true);

		actions()[0]!.handler();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		// The request failed: editing works again
		finishRequest(false);
		await flushPromises();

		expect(actions()[0]?.disabled).toBe(false);
	});

	it('ignores another Remove while the confirmed removal is on its way, so Edit stays off until it settles', async () => {
		let finishRequest: (removed: boolean) => void = () => {};

		remove.mockImplementationOnce(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					finishRequest = resolve;
				})
		);
		// A second flow would be confirmed too and then refused by the store's removal lock
		remove.mockImplementation((_id: string, options?: { onConfirmed?: () => void }) => {
			options?.onConfirmed?.();

			return Promise.resolve(false);
		});

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(remove).toHaveBeenCalledTimes(1);

		const actions = (): { disabled?: boolean; handler: () => void }[] => wrapper.findComponent({ name: 'ViewHeader' }).props('actions');

		expect(actions()[0]?.disabled).toBe(true);

		finishRequest(false);
		await flushPromises();

		expect(actions()[0]?.disabled).toBe(false);
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		// Settled: Remove works again
		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(remove).toHaveBeenCalledTimes(2);
	});

	it('does not close another display edit form when the removal is confirmed after the page moved on', async () => {
		let confirmRemoval: () => void = () => {};

		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					confirmRemoval = (): void => {
						options?.onConfirmed?.();
						resolve(false);
					};
				})
		);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		await router.push(`/display/${OTHER_ID}/edit`);
		await flushPromises();

		confirmRemoval();
		await flushPromises();

		expect(router.currentRoute.value.fullPath).toBe(`/display/${OTHER_ID}/edit`);
	});

	it('gives the phone app bar Edit and Remove', async () => {
		remove.mockResolvedValue(false);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		const actions = wrapper.findComponent({ name: 'ViewHeader' }).props('actions') as { label: string; handler: () => void }[];

		expect(actions.map((action) => action.label)).toEqual(['displaysModule.buttons.edit.title', 'displaysModule.buttons.remove.title']);

		actions[1]!.handler();
		await flushPromises();

		expect(remove).toHaveBeenCalledWith(ID, expect.anything());

		actions[0]!.handler();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_EDIT);
	});

	it('stays on the display when the removal is cancelled', async () => {
		remove.mockResolvedValue(false);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		// A deletion from elsewhere afterwards still warns
		displayRef.value = null;
		await flushPromises();

		expect(warning).toHaveBeenCalledTimes(1);
	});

	it('still warns when the display is deleted elsewhere while the remove confirmation is open', async () => {
		let resolveConfirm: () => void = () => {};

		// The dialog stays open, then the user cancels: onConfirmed never runs
		remove.mockImplementation(() => new Promise<boolean>((resolve) => (resolveConfirm = () => resolve(false))));

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		displayRef.value = null;
		await flushPromises();

		expect(warning).toHaveBeenCalledTimes(1);
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);

		resolveConfirm();
		await flushPromises();
	});

	it('leaves without the deleted warning when the remove request fails and the refresh after it finds the display gone', async () => {
		let failRequest: () => void = () => {};

		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					displayRef.value = null;
					// The refresh got a 404: the store keeps the display out and counts the removal as done
					failRequest = (): void => resolve(true);
				})
		);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		failRequest();
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
	});

	it('still warns about another display deleted elsewhere while this page removes the first one', async () => {
		const OTHER = '00000000-0000-4000-8000-00000000d002';
		let finishRequest: (removed: boolean) => void = () => {};

		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					displayRef.value = null;
					finishRequest = resolve;
				})
		);

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		// The router reuses the page for the other display while the first removal is pending
		displayRef.value = { id: OTHER, name: 'Hall', macAddress: 'cc:dd' };
		await router.push(`/display/${OTHER}`);
		await flushPromises();

		displayRef.value = null;
		await flushPromises();

		expect(warning).toHaveBeenCalledTimes(1);
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);

		finishRequest(true);
		await flushPromises();
	});

	it('opens the edit form only once the live settings are saved', async () => {
		let finish: () => void = () => {};

		settled.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));

		const { wrapper, router } = await mountAt(`/display/${ID}`);

		await wrapper.find('[data-test-id="display-edit"]').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		finish();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_EDIT);
	});

	it('locks the live settings while Edit waits, and does not open the form once the page was left', async () => {
		let finish: () => void = () => {};

		settled.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));

		const { wrapper, router } = await mountAt(`/display/${ID}`);
		const overview = wrapper.findComponent({ name: 'DisplayOverview' });

		expect(overview.props('disabled')).toBe(false);

		settled.mockClear();
		await wrapper.find('[data-test-id="display-edit"]').trigger('click');
		await wrapper.find('[data-test-id="display-edit"]').trigger('click');
		await flushPromises();

		expect(settled).toHaveBeenCalledTimes(1);
		expect(overview.props('disabled')).toBe(true);

		await router.push('/displays');
		await router.push(`/display/${OTHER_ID}`);
		await flushPromises();

		finish();
		await flushPromises();

		expect(router.currentRoute.value.fullPath).toBe(`/display/${OTHER_ID}`);
	});

	it('shows the not-found state, not the deleted warning, when the page moves on to a display ID that is missing', async () => {
		const { router } = await mountAt(`/display/${ID}`);

		// The router reuses this page: the next ID has no display, and its load settled without one
		missingIds.add(OTHER_ID);
		await router.push(`/display/${OTHER_ID}`);
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);
		expect(router.currentRoute.value.params.id).toBe(OTHER_ID);
	});
});
