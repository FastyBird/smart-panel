import { computed, defineComponent, h, ref } from 'vue';
import { type Router, RouterView, createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../displays.constants';

import ViewDisplayEdit from './view-display-edit.vue';
import ViewDisplay from './view-display.vue';

// The detail page with the real edit form open: the form watches its display and leaves with a warning when it
// is deleted, so it must tell a removal started from the detail page from a deletion made elsewhere

const warning = vi.fn();

const displayRef = ref<{ id: string; name: string; macAddress: string } | null>(null);
const removingRef = ref<boolean>(false);
const loadingRef = ref<boolean>(false);

const remove = vi.fn();

// Whether a removal made from here, first reported as failed, took the record after all
const removedHere = ref<boolean>(false);

const ID = '00000000-0000-4000-8000-00000000d001';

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
	ElScrollbar: { name: 'ElScrollbar', template: '<div><slot /></div>' },
	ElMessageBox: { confirm: vi.fn() },
	vLoading: {},
}));

vi.mock('@iconify/vue', () => ({
	Icon: { name: 'Icon', template: '<i />' },
}));

vi.mock('../../../common', () => ({
	AppBreadcrumbs: { name: 'AppBreadcrumbs', props: ['items'], template: '<div />' },
	ViewHeader: { name: 'ViewHeader', props: ['actions'], template: '<div><slot name="actions" /></div>' },
	ViewError: { name: 'ViewError', template: '<div><slot /></div>' },
	StateView: { name: 'StateView', template: '<div />' },
	FormFooter: { name: 'FormFooter', template: '<div />' },
	EditDrawerLayout: { name: 'EditDrawerLayout', props: ['open'], template: '<div><slot /><slot name="form" /></div>' },
	provideEditDrawer: () => ({ inDrawer: computed<boolean>(() => true) }),
	useEditDrawer: () => ({ inDrawer: computed<boolean>(() => true) }),
	useSizeClass: () => ({ isPhone: computed<boolean>(() => false) }),
	useUuid: () => ({ validate: () => true }),
	useFlashMessage: () => ({ success: vi.fn(), error: vi.fn(), warning }),
}));

vi.mock('../../dashboard/composables/composables', () => ({
	usePages: () => ({ pages: ref([]), fetchPages: vi.fn(), loaded: ref(true) }),
}));

vi.mock('../../spaces/composables', () => ({
	useSpaces: () => ({ fetchSpaces: vi.fn(), firstLoadFinished: ref(true) }),
}));

vi.mock('../../weather/composables/composables', () => ({
	useLocations: () => ({ fetchLocations: vi.fn(), loaded: ref(true) }),
}));

vi.mock('../composables/composables', () => ({
	useDisplay: () => ({
		display: displayRef,
		isLoading: loadingRef,
		isRemoving: removingRef,
		wasRemovedHere: (): boolean => removedHere.value,
		fetchDisplay: (): Promise<void> => Promise.resolve(),
	}),
	useDisplaysActions: () => ({ remove }),
}));

vi.mock('../components/components', () => ({
	// Holds unsaved input of its own, like the real form: it is lost only when the form is unmounted
	DisplayEditForm: { name: 'DisplayEditForm', data: () => ({ draft: '' }), template: '<form><input v-model="draft" data-test-id="draft" /></form>' },
}));
vi.mock('../components/display-summary.vue', () => ({ default: { name: 'DisplaySummary', template: '<div />' } }));
vi.mock('../components/display-overview.vue', () => ({ default: { name: 'DisplayOverview', template: '<div />' } }));
vi.mock('../components/display-tokens.vue', () => ({ default: { name: 'DisplayTokens', template: '<div />' } }));

const makeRouter = (): Router =>
	createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/displays', name: RouteNames.DISPLAYS, component: { render: () => null } },
			{
				path: '/display/:id',
				name: RouteNames.DISPLAY,
				component: ViewDisplay,
				props: true,
				children: [{ path: 'edit', name: RouteNames.DISPLAY_EDIT, component: ViewDisplayEdit, props: true }],
			},
		],
	});

enableAutoUnmount(afterEach);

describe('ViewDisplay removal with the edit form open', () => {
	beforeEach(() => {
		warning.mockReset();
		remove.mockReset();
		removedHere.value = false;
		removingRef.value = false;
		loadingRef.value = false;
		displayRef.value = { id: ID, name: 'Kitchen', macAddress: 'aa:bb' };
	});

	it('keeps the user on the display, without the deleted warning, when the removal started from it fails', async () => {
		let failRequest: () => void = () => {};

		// As the store does: the display is dropped while the request is on its way and put back when it fails
		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					removingRef.value = true;
					displayRef.value = null;
					failRequest = (): void => {
						displayRef.value = { id: ID, name: 'Kitchen', macAddress: 'aa:bb' };
						removingRef.value = false;
						resolve(false);
					};
				})
		);

		const router = makeRouter();

		await router.push(`/display/${ID}/edit`);

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent(ViewDisplayEdit).exists()).toBe(true);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		failRequest();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);
		expect(warning).not.toHaveBeenCalled();
	});

	it('leaves without the deleted warning when the removal started from the page succeeds before the edit form closes', async () => {
		// As the store does on success, but the request settles before the navigation closing the form has finished
		remove.mockImplementation((_id: string, options?: { onConfirmed?: () => void }) => {
			options?.onConfirmed?.();
			removingRef.value = true;
			displayRef.value = null;
			removingRef.value = false;

			return Promise.resolve(true);
		});

		const router = makeRouter();

		await router.push(`/display/${ID}/edit`);

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent(ViewDisplayEdit).exists()).toBe(true);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
	});

	it('warns and leaves once a removal started elsewhere settles with the display gone', async () => {
		// The form in the list page's drawer: the list's row menu removes the display, not this page
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/displays',
					name: RouteNames.DISPLAYS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.DISPLAYS_EDIT, component: ViewDisplayEdit, props: true }],
				},
			],
		});

		await router.push(`/displays/${ID}`);

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent(ViewDisplayEdit).exists()).toBe(true);

		// A removal started outside this page drops the display while its request is on its way
		removingRef.value = true;
		displayRef.value = null;
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();

		// It fails, and the refresh after it finds the display gone: the removal settles with nothing to put back
		removingRef.value = false;
		await flushPromises();

		expect(warning).toHaveBeenCalledWith('displaysModule.messages.deletedWhileEditing', { duration: 0 });
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
	});

	it('warns and leaves once a list that was loading when a removal settled finishes without the display', async () => {
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/displays',
					name: RouteNames.DISPLAYS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.DISPLAYS_EDIT, component: ViewDisplayEdit, props: true }],
				},
			],
		});

		await router.push(`/displays/${ID}`);

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent(ViewDisplayEdit).exists()).toBe(true);

		// A removal started elsewhere, then a reconnect refresh starts loading
		removingRef.value = true;
		displayRef.value = null;
		await flushPromises();

		loadingRef.value = true;
		await flushPromises();

		// The delete settles while the list is still loading: nothing is decided yet
		removingRef.value = false;
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();

		// The list settles without the display
		loadingRef.value = false;
		await flushPromises();

		expect(warning).toHaveBeenCalledWith('displaysModule.messages.deletedWhileEditing', { duration: 0 });
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
	});

	it('keeps the detail page and its edit form while a removal started elsewhere is pending, and after it fails', async () => {
		const router = makeRouter();

		await router.push(`/display/${ID}/edit`);

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		await wrapper.find('[data-test-id="draft"]').setValue('Unsaved name');

		// The list's row menu removes the display: the store drops it while the request is on its way
		removingRef.value = true;
		displayRef.value = null;
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_EDIT);

		// It fails and the store puts the display back
		displayRef.value = { id: ID, name: 'Kitchen', macAddress: 'aa:bb' };
		removingRef.value = false;
		await flushPromises();

		expect((wrapper.find('[data-test-id="draft"]').element as HTMLInputElement).value).toBe('Unsaved name');
		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY_EDIT);
	});

	it('warns and leaves the detail page once a removal started elsewhere settles with the display gone', async () => {
		const router = makeRouter();

		await router.push(`/display/${ID}`);

		mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		removingRef.value = true;
		displayRef.value = null;
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();

		removingRef.value = false;
		await flushPromises();

		expect(warning).toHaveBeenCalledWith('displaysModule.messages.deletedWhileEditing', { duration: 0 });
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
	});

	it('warns and leaves the detail page once a read that was pending when the display went missing settles without it', async () => {
		const router = makeRouter();

		await router.push(`/display/${ID}`);

		mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		// A read of the display is on its way when a removal started elsewhere settles
		loadingRef.value = true;
		await flushPromises();

		removingRef.value = true;
		displayRef.value = null;
		await flushPromises();

		removingRef.value = false;
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAY);

		// The read settles without the display
		loadingRef.value = false;
		await flushPromises();

		expect(warning).toHaveBeenCalledWith('displaysModule.messages.deletedWhileEditing', { duration: 0 });
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
	});

	it('keeps the form and its unsaved input while a removal started elsewhere is pending, and after it fails', async () => {
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/displays',
					name: RouteNames.DISPLAYS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.DISPLAYS_EDIT, component: ViewDisplayEdit, props: true }],
				},
			],
		});

		await router.push(`/displays/${ID}`);

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		await wrapper.find('[data-test-id="draft"]').setValue('Unsaved name');

		// A removal started outside this page drops the display while its request is on its way
		removingRef.value = true;
		displayRef.value = null;
		await flushPromises();

		expect(wrapper.findComponent({ name: 'DisplayEditForm' }).exists()).toBe(true);

		// It fails and the store puts the display back
		displayRef.value = { id: ID, name: 'Kitchen', macAddress: 'aa:bb' };
		removingRef.value = false;
		await flushPromises();

		expect((wrapper.find('[data-test-id="draft"]').element as HTMLInputElement).value).toBe('Unsaved name');
		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS_EDIT);
	});

	it('does not show the previous display under the route of another one that is being removed', async () => {
		const OTHER_ID = '00000000-0000-4000-8000-00000000d002';

		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/displays',
					name: RouteNames.DISPLAYS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.DISPLAYS_EDIT, component: ViewDisplayEdit, props: true }],
				},
			],
		});

		await router.push(`/displays/${ID}`);

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent({ name: 'DisplayEditForm' }).exists()).toBe(true);

		// The router reuses the view for the other display, which a removal has already dropped from the store
		removingRef.value = true;
		displayRef.value = null;

		await router.push(`/displays/${OTHER_ID}`);
		await flushPromises();

		expect(wrapper.findComponent(ViewDisplayEdit).props('id')).toBe(OTHER_ID);
		expect(wrapper.findComponent({ name: 'DisplayEditForm' }).exists()).toBe(false);
		expect(warning).not.toHaveBeenCalled();
	});

	it.each([
		['detail page', `/display/${ID}`],
		['edit form', `/display/${ID}/edit`],
	])('leaves the %s without the deleted warning once a removal made here, reported as failed, took the display after all', async (_, path) => {
		const router = makeRouter();

		await router.push(path);

		mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		removedHere.value = true;
		displayRef.value = null;
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.DISPLAYS);
		expect(warning).not.toHaveBeenCalled();
	});
});
