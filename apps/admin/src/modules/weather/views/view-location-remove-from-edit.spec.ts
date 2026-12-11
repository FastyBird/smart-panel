import { computed, defineComponent, h, ref } from 'vue';
import { type Router, RouterView, createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../weather.constants';

import ViewLocationEdit from './view-location-edit.vue';
import ViewLocation from './view-location.vue';

// The detail page with the real edit form open: the form watches its location and leaves with a warning when it
// is deleted, so it must tell a removal started from the detail page from a deletion made elsewhere

const confirm = vi.fn();
const fetchLocationWeather = vi.fn();
const fetchLocation = vi.fn();

const LOCATION = { id: 'location-1', name: 'Prague', type: 'weather-open-meteo' };

const location = ref<typeof LOCATION | null>(LOCATION);
const weather = ref<unknown>(null);
const hasError = ref<boolean>(false);
const inDrawer = ref<boolean>(true);
const primaryLocationId = ref<string | null>('location-1');
const remove = vi.fn();

// Whether a removal made from here, first reported as failed, took the record after all
const removedHere = ref<boolean>(false);
const warning = vi.fn();
const removing = ref<boolean>(false);
const loading = ref<boolean>(false);

// Holds unsaved input of its own, like a provider form: it is lost only when the form is unmounted
const { LocationEditForm } = vi.hoisted(() => ({
	LocationEditForm: {
		name: 'LocationEditForm',
		data: () => ({ draft: '' }),
		template: '<form><input v-model="draft" data-test-id="draft" /></form>',
	},
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({ meta: {} }),
}));

vi.mock('element-plus', () => ({
	ElButton: { name: 'ElButton', template: '<button v-bind="$attrs"><slot /></button>' },
	ElCard: { name: 'ElCard', template: '<div v-bind="$attrs"><slot /></div>' },
	ElTooltip: { name: 'ElTooltip', template: '<div><slot /></div>' },
	ElDropdown: { name: 'ElDropdown', emits: ['command'], template: '<div><slot /><slot name="dropdown" /></div>' },
	ElDropdownMenu: { name: 'ElDropdownMenu', template: '<div><slot /></div>' },
	ElDropdownItem: { name: 'ElDropdownItem', props: ['command', 'disabled'], template: '<div v-bind="$attrs"><slot /></div>' },
	ElAlert: { name: 'ElAlert', template: '<div />' },
	ElScrollbar: { name: 'ElScrollbar', template: '<div><slot /></div>' },
	ElSkeleton: { name: 'ElSkeleton', template: '<div />' },
	ElMessageBox: { confirm: (...args: unknown[]) => confirm(...args) },
}));

vi.mock('@iconify/vue', () => ({
	Icon: { name: 'Icon', template: '<i />' },
}));

vi.mock('../../../common', () => ({
	AppBreadcrumbs: { name: 'AppBreadcrumbs', template: '<div />' },
	ViewHeader: { name: 'ViewHeader', props: ['actions', 'title'], template: '<div><slot name="actions" /></div>' },
	ViewError: { name: 'ViewError', template: '<div><slot /></div>' },
	StateView: { name: 'StateView', props: ['kind', 'title'], template: '<div :data-kind="kind"><slot name="action" /></div>' },
	EditDrawerLayout: { name: 'EditDrawerLayout', props: ['open'], template: '<div><slot /><slot v-if="open" name="form" /></div>' },
	FormFooter: { name: 'FormFooter', template: '<div />' },
	provideEditDrawer: () => ({ inDrawer: computed<boolean>(() => inDrawer.value) }),
	useEditDrawer: () => ({ inDrawer: computed<boolean>(() => inDrawer.value) }),
	useSizeClass: () => ({ isPhone: computed<boolean>(() => false) }),
	useFlashMessage: () => ({ success: vi.fn(), error: vi.fn(), warning }),
}));

vi.mock('../../config', () => ({
	useConfigModule: () => ({ configModule: computed(() => ({ primaryLocationId: primaryLocationId.value })) }),
}));

vi.mock('../composables/useLocation', () => ({
	useLocation: () => ({ location, isLoading: loading, isRemoving: removing, wasRemovedHere: (): boolean => removedHere.value, fetchLocation }),
}));

vi.mock('../composables', () => ({
	useLocation: () => ({ location, isLoading: loading, isRemoving: removing, wasRemovedHere: (): boolean => removedHere.value, fetchLocation }),
}));

vi.mock('../composables/useLocationWeather', () => ({
	useLocationWeather: () => ({ weather, isLoading: ref(false), hasError, fetchLocationWeather }),
}));

vi.mock('../composables/useLocationsActions', () => ({
	useLocationsActions: () => ({ remove }),
}));

vi.mock('../composables/useWeatherLocationsPlugins', () => ({
	useWeatherLocationsPlugins: () => ({
		options: ref([{ value: 'weather-open-meteo', label: 'Open-Meteo' }]),
		getElement: () => ({ components: { locationEditForm: LocationEditForm } }),
	}),
}));

vi.mock('../components/location-summary.vue', () => ({
	default: { name: 'LocationSummary', props: ['location', 'primary', 'providerName'], template: '<div />' },
}));

vi.mock('../components/location-detail.vue', () => ({
	default: { name: 'LocationDetail', template: '<div />' },
}));

vi.mock('../components/location-forecast.vue', () => ({
	default: { name: 'LocationForecast', template: '<div />' },
}));

vi.mock('../components/location-hourly-forecast.vue', () => ({
	default: { name: 'LocationHourlyForecast', template: '<div />' },
}));

const makeRouter = (): Router =>
	createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/weather/locations', name: RouteNames.WEATHER_LOCATIONS, component: { template: '<div />' } },
			{
				path: '/weather/location/:id',
				name: RouteNames.WEATHER_LOCATION,
				component: ViewLocation,
				props: true,
				children: [{ path: 'edit', name: RouteNames.WEATHER_LOCATION_DETAIL_EDIT, component: ViewLocationEdit, props: true }],
			},
		],
	});

enableAutoUnmount(afterEach);

describe('ViewLocation removal with the edit form open', () => {
	beforeEach(() => {
		confirm.mockReset();
		warning.mockReset();
		fetchLocationWeather.mockReset().mockResolvedValue(undefined);
		fetchLocation.mockReset().mockResolvedValue(undefined);
		location.value = LOCATION;
		weather.value = null;
		hasError.value = false;
		inDrawer.value = true;
		primaryLocationId.value = 'location-2';
		removing.value = false;
		loading.value = false;
		remove.mockReset();
		removedHere.value = false;
	});

	it('keeps the user on the location, without the deleted warning, when the removal started from it fails', async () => {
		let failRequest: () => void = () => {};

		// As the store does: the location is dropped while the request is on its way and put back when it fails
		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					removing.value = true;
					location.value = null;
					failRequest = (): void => {
						location.value = LOCATION;
						removing.value = false;
						resolve(false);
					};
				})
		);

		const router = makeRouter();

		await router.push('/weather/location/location-1/edit');

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent(ViewLocationEdit).exists()).toBe(true);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		failRequest();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);
		expect(warning).not.toHaveBeenCalled();
	});

	it('warns and leaves once a removal started elsewhere settles with the location gone', async () => {
		// The form in the list page's drawer: the list's row menu removes the location, not this page
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/weather/locations',
					name: RouteNames.WEATHER_LOCATIONS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.WEATHER_LOCATION_EDIT, component: ViewLocationEdit, props: true }],
				},
			],
		});

		await router.push('/weather/locations/location-1');

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent(ViewLocationEdit).exists()).toBe(true);

		// A removal started outside this page drops the location while its request is on its way
		removing.value = true;
		location.value = null;
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();

		// It fails, and the refresh after it finds the location gone: the removal settles with nothing to put back
		removing.value = false;
		await flushPromises();

		expect(warning).toHaveBeenCalledWith('weatherModule.messages.locations.deletedWhileEditing', { duration: 0 });
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATIONS);
	});

	it('warns and leaves once a list that was loading when a removal settled finishes without the location', async () => {
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/weather/locations',
					name: RouteNames.WEATHER_LOCATIONS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.WEATHER_LOCATION_EDIT, component: ViewLocationEdit, props: true }],
				},
			],
		});

		await router.push('/weather/locations/location-1');

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent(ViewLocationEdit).exists()).toBe(true);

		// A removal started elsewhere, then a reconnect refresh starts loading
		removing.value = true;
		location.value = null;
		await flushPromises();

		loading.value = true;
		await flushPromises();

		// The delete settles while the list is still loading: nothing is decided yet
		removing.value = false;
		await flushPromises();

		expect(warning).not.toHaveBeenCalled();

		// The list settles without the location
		loading.value = false;
		await flushPromises();

		expect(warning).toHaveBeenCalledWith('weatherModule.messages.locations.deletedWhileEditing', { duration: 0 });
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATIONS);
	});

	it('keeps the form and its unsaved input while a removal started elsewhere is pending, and after it fails', async () => {
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/weather/locations',
					name: RouteNames.WEATHER_LOCATIONS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.WEATHER_LOCATION_EDIT, component: ViewLocationEdit, props: true }],
				},
			],
		});

		await router.push('/weather/locations/location-1');

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		await wrapper.find('[data-test-id="draft"]').setValue('Unsaved name');

		// A removal started outside this page drops the location while its request is on its way
		removing.value = true;
		location.value = null;
		await flushPromises();

		expect(wrapper.findComponent({ name: 'LocationEditForm' }).exists()).toBe(true);

		// It fails and the store puts the location back
		location.value = LOCATION;
		removing.value = false;
		await flushPromises();

		expect((wrapper.find('[data-test-id="draft"]').element as HTMLInputElement).value).toBe('Unsaved name');
		expect(warning).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION_EDIT);
	});

	it('does not show the previous location under the route of another one that is being removed', async () => {
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [
				{
					path: '/weather/locations',
					name: RouteNames.WEATHER_LOCATIONS,
					component: { render: () => h(RouterView) },
					children: [{ path: ':id', name: RouteNames.WEATHER_LOCATION_EDIT, component: ViewLocationEdit, props: true }],
				},
			],
		});

		await router.push('/weather/locations/location-1');

		const wrapper = mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		expect(wrapper.findComponent({ name: 'LocationEditForm' }).exists()).toBe(true);

		// The router reuses the view for the other location, which a removal has already dropped from the store
		removing.value = true;
		location.value = null;

		await router.push('/weather/locations/location-2');
		await flushPromises();

		expect(wrapper.findComponent(ViewLocationEdit).props('id')).toBe('location-2');
		expect(wrapper.findComponent({ name: 'LocationEditForm' }).exists()).toBe(false);
		expect(warning).not.toHaveBeenCalled();
	});

	it('leaves without the deleted warning once a removal made here, reported as failed, took the location after all', async () => {
		const router = makeRouter();

		await router.push('/weather/location/location-1/edit');

		mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		await flushPromises();

		removedHere.value = true;
		location.value = null;
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATIONS);
		expect(warning).not.toHaveBeenCalled();
	});
});
