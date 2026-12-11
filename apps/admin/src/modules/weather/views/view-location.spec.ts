/* eslint-disable vue/one-component-per-file */
import { computed, defineComponent, h, ref } from 'vue';
import { type Router, RouterView, createMemoryHistory, createRouter } from 'vue-router';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { RouteNames } from '../weather.constants';

import ViewLocation from './view-location.vue';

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

// A removal of the location, started anywhere, is on its way
const storeRemoving = ref<boolean>(false);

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
	provideEditDrawer: () => ({ inDrawer: computed<boolean>(() => inDrawer.value) }),
}));

vi.mock('../../config', () => ({
	useConfigModule: () => ({ configModule: computed(() => ({ primaryLocationId: primaryLocationId.value })) }),
}));

vi.mock('../composables/useLocation', () => ({
	useLocation: () => ({ location, isLoading: ref(false), isRemoving: storeRemoving, fetchLocation }),
}));

vi.mock('../composables/useLocationWeather', () => ({
	useLocationWeather: () => ({ weather, isLoading: ref(false), hasError, fetchLocationWeather }),
}));

vi.mock('../composables/useLocationsActions', () => ({
	useLocationsActions: () => ({ remove }),
}));

vi.mock('../composables/useWeatherLocationsPlugins', () => ({
	useWeatherLocationsPlugins: () => ({ options: ref([{ value: 'weather-open-meteo', label: 'Open-Meteo' }]) }),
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

// Counts the editor's setups, so a test can tell a remount from a reused instance
const formMounts = vi.fn();

const RoutedForm = defineComponent({
	name: 'RoutedForm',
	props: { remoteFormChanged: { type: Boolean, default: false } },
	emits: ['update:remote-form-changed'],
	setup() {
		formMounts();

		return (): ReturnType<typeof h> => h('form');
	},
});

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
				children: [{ path: 'edit', name: RouteNames.WEATHER_LOCATION_DETAIL_EDIT, component: RoutedForm }],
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

const WEATHER = { current: {}, hourlyForecast: [{}], forecast: [] };

enableAutoUnmount(afterEach);

describe('ViewLocation', () => {
	beforeEach(() => {
		confirm.mockReset();
		fetchLocationWeather.mockReset().mockResolvedValue(undefined);
		fetchLocation.mockReset().mockResolvedValue(undefined);
		formMounts.mockReset();
		location.value = LOCATION;
		weather.value = WEATHER;
		hasError.value = false;
		inDrawer.value = true;
		primaryLocationId.value = 'location-1';
		remove.mockReset();
		storeRemoving.value = false;
	});

	it('shows the summary with the provider and the primary flag, then the current weather and the forecasts', async () => {
		const { wrapper } = await mountAt('/weather/location/location-1');
		const summary = wrapper.findComponent({ name: 'LocationSummary' });

		expect(summary.props('providerName')).toBe('Open-Meteo');
		expect(summary.props('primary')).toBe(true);
		expect(wrapper.find('[data-test-id="location-current-card"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="location-hourly-card"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="location-forecast-card"]').exists()).toBe(true);
	});

	it('keeps the location editable when its weather does not load, and retries on request', async () => {
		weather.value = null;
		hasError.value = true;

		const { wrapper, router } = await mountAt('/weather/location/location-1');

		expect(wrapper.find('[data-kind="error"]').exists()).toBe(true);
		expect(wrapper.findComponent({ name: 'LocationSummary' }).exists()).toBe(true);

		// The page load asked once; Retry asks again
		expect(fetchLocationWeather).toHaveBeenCalledTimes(1);

		await wrapper.get('[data-test-id="location-weather-retry"]').trigger('click');

		expect(fetchLocationWeather).toHaveBeenCalledTimes(2);
		expect(fetchLocationWeather).toHaveBeenLastCalledWith('location-1');

		await wrapper.get('[data-test-id="location-edit"]').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION_DETAIL_EDIT);
		expect(wrapper.findComponent(RoutedForm).exists()).toBe(true);
	});

	it('shows the loading state while a removal started elsewhere is on its way', async () => {
		const { wrapper } = await mountAt('/weather/location/location-1');

		storeRemoving.value = true;
		location.value = null;
		await flushPromises();

		expect(wrapper.findComponent({ name: 'StateView' }).props('kind')).toBe('loading');

		// The request succeeded: the location is gone
		storeRemoving.value = false;
		await flushPromises();

		expect(wrapper.findComponent({ name: 'StateView' }).props('kind')).toBe('not-found');
	});

	it('asks before the drawer closes a changed form, and returns to the detail', async () => {
		const { wrapper, router } = await mountAt('/weather/location/location-1/edit');

		wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', true);
		await flushPromises();

		confirm.mockRejectedValueOnce(new Error('cancel'));

		wrapper.findComponent({ name: 'EditDrawerLayout' }).vm.$emit('close');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION_DETAIL_EDIT);

		confirm.mockResolvedValueOnce(true);

		wrapper.findComponent({ name: 'EditDrawerLayout' }).vm.$emit('close');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);
	});

	it('opens Edit as its own page on phone, and Back from it returns to the detail', async () => {
		inDrawer.value = false;

		const { wrapper, router } = await mountAt('/weather/location/location-1');

		await wrapper.get('[data-test-id="location-edit"]').trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION_DETAIL_EDIT);
		expect(wrapper.findComponent({ name: 'LocationSummary' }).exists()).toBe(false);
		expect(wrapper.findComponent(RoutedForm).exists()).toBe(true);

		router.back();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);
	});

	it('says so when the location is not there', async () => {
		location.value = null;

		const { wrapper } = await mountAt('/weather/location/location-1');

		expect(wrapper.find('[data-kind="not-found"]').exists()).toBe(true);
	});

	it('loads the weather of the location it moved to, not of the one it left while loading', async () => {
		let finishFirst: () => void = () => {};

		fetchLocation.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finishFirst = resolve;
				})
		);

		const router = makeRouter();

		await router.push('/weather/location/location-1');

		mount(defineComponent({ render: () => h(RouterView) }), { global: { plugins: [router] } });

		// Location 1's record is still on its way when the page moves to location 2
		await router.push('/weather/location/location-2');
		await flushPromises();

		finishFirst();
		await flushPromises();

		expect(fetchLocationWeather.mock.calls.map((call) => call[0])).toEqual(['location-2']);
	});

	it('remounts the editor for another location, so its form does not save the values of one location to another', async () => {
		const { router } = await mountAt('/weather/location/location-1/edit');

		expect(formMounts).toHaveBeenCalledTimes(1);

		await router.push('/weather/location/location-2/edit');
		await flushPromises();

		expect(formMounts).toHaveBeenCalledTimes(2);
	});

	it('labels the header Edit and opens the edit form from it', async () => {
		const { wrapper, router } = await mountAt('/weather/location/location-1');

		const edit = wrapper.find('[data-test-id="location-edit"]');

		expect(edit.text()).toBe('weatherModule.buttons.edit.title');

		await edit.trigger('click');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION_DETAIL_EDIT);
	});

	it('keeps Remove disabled in the more menu for the primary location', async () => {
		const { wrapper } = await mountAt('/weather/location/location-1');

		const item = wrapper.findAllComponents({ name: 'ElDropdownItem' }).find((c) => c.props('command') === 'remove');

		expect(item?.props('disabled')).toBe(true);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(remove).not.toHaveBeenCalled();
	});

	it('removes another location from the more menu and goes back to the list', async () => {
		primaryLocationId.value = 'location-2';
		remove.mockImplementation(async () => {
			location.value = null;

			return true;
		});

		const { wrapper, router } = await mountAt('/weather/location/location-1');

		const item = wrapper.findAllComponents({ name: 'ElDropdownItem' }).find((c) => c.props('command') === 'remove');

		expect(item?.props('disabled')).toBe(false);

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(remove).toHaveBeenCalledWith('location-1', expect.objectContaining({ onConfirmed: expect.any(Function) }));
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATIONS);
	});

	it('does not send the user back to the list when they moved to another location before the remove succeeded', async () => {
		primaryLocationId.value = 'location-2';

		let finishRequest: (removed: boolean) => void = () => {};

		remove.mockImplementation(() => new Promise<boolean>((resolve) => (finishRequest = resolve)));

		const { wrapper, router } = await mountAt('/weather/location/location-1');

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		await router.push('/weather/location/location-2');

		finishRequest(true);
		await flushPromises();

		expect(router.currentRoute.value.fullPath).toBe('/weather/location/location-2');
	});

	it('stays on the location when the removal is cancelled', async () => {
		primaryLocationId.value = 'location-2';
		remove.mockResolvedValue(false);

		const { wrapper, router } = await mountAt('/weather/location/location-1');

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(remove).toHaveBeenCalledTimes(1);
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);
	});

	it('stays on the location when the remove request fails and the store puts it back', async () => {
		primaryLocationId.value = 'location-2';
		remove.mockImplementation(async () => {
			location.value = null;
			location.value = LOCATION;

			return false;
		});

		const { wrapper, router } = await mountAt('/weather/location/location-1');

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);
	});

	it('asks before removing over a changed edit form, and does not remove when the discard is declined', async () => {
		primaryLocationId.value = 'location-2';

		const { wrapper, router } = await mountAt('/weather/location/location-1/edit');

		wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', true);
		await flushPromises();

		confirm.mockRejectedValueOnce(new Error('cancel'));

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(confirm).toHaveBeenCalledTimes(1);
		expect(remove).not.toHaveBeenCalled();
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION_DETAIL_EDIT);
	});

	it('gives the phone app bar Edit and Remove, with Remove off for the primary location', async () => {
		const { wrapper } = await mountAt('/weather/location/location-1');

		const actions = (): { label: string; disabled?: boolean; handler: () => void }[] =>
			wrapper.findComponent({ name: 'ViewHeader' }).props('actions');

		expect(actions().map((action) => action.label)).toEqual(['weatherModule.buttons.edit.title', 'weatherModule.buttons.remove.title']);
		expect(actions()[1]?.disabled).toBe(true);

		primaryLocationId.value = 'location-2';
		remove.mockResolvedValue(false);
		await flushPromises();

		expect(actions()[1]?.disabled).toBe(false);

		actions()[1]!.handler();
		await flushPromises();

		expect(remove).toHaveBeenCalledWith('location-1', expect.objectContaining({ onConfirmed: expect.any(Function) }));
	});

	it.each([true, false])('closes the edit form before the removal is confirmed, so nothing typed meanwhile is lost (changed: %s)', async (changed) => {
		primaryLocationId.value = 'location-2';

		confirm.mockResolvedValue('confirm');

		// Still waiting for the removal to be confirmed
		remove.mockImplementation(() => new Promise<boolean>(() => {}));

		const { wrapper, router } = await mountAt('/weather/location/location-1/edit');

		wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', changed);
		await flushPromises();

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(confirm).toHaveBeenCalledTimes(changed ? 1 : 0);
		expect(remove).toHaveBeenCalledTimes(1);
		expect(wrapper.findComponent(RoutedForm).exists()).toBe(false);
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);
	});

	it('does not remove another location when the page moved on while the discard dialog was open', async () => {
		primaryLocationId.value = 'location-3';

		let acceptDiscard: () => void = () => {};

		confirm.mockReturnValueOnce(new Promise<void>((resolve) => (acceptDiscard = resolve)));

		const { wrapper, router } = await mountAt('/weather/location/location-1/edit');

		wrapper.findComponent(RoutedForm).vm.$emit('update:remote-form-changed', true);
		await flushPromises();

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		await router.push('/weather/location/location-2');
		await flushPromises();

		acceptDiscard();
		await flushPromises();

		expect(remove).not.toHaveBeenCalled();
		expect(router.currentRoute.value.fullPath).toBe('/weather/location/location-2');
	});

	it('closes the edit form and keeps Edit off while the confirmed removal is on its way', async () => {
		primaryLocationId.value = 'location-2';

		let finishRequest: (removed: boolean) => void = () => {};

		remove.mockImplementation(
			(_id: string, options?: { onConfirmed?: () => void }) =>
				new Promise<boolean>((resolve) => {
					options?.onConfirmed?.();
					finishRequest = resolve;
				})
		);

		const { wrapper, router } = await mountAt('/weather/location/location-1/edit');

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		// The request is pending: the form is closed and cannot be opened again to type into
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);

		const edit = wrapper.find('[data-test-id="location-edit"]');

		expect(edit.attributes('disabled')).toBeDefined();

		const actions = (): { label: string; disabled?: boolean; handler: () => void }[] =>
			wrapper.findComponent({ name: 'ViewHeader' }).props('actions');

		expect(actions()[0]?.disabled).toBe(true);

		actions()[0]!.handler();
		await flushPromises();

		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);

		// The request failed: editing works again
		finishRequest(false);
		await flushPromises();

		expect(actions()[0]?.disabled).toBe(false);
	});

	it('ignores another Remove while the confirmed removal is on its way, so Edit stays off until it settles', async () => {
		primaryLocationId.value = 'location-2';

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

		const { wrapper, router } = await mountAt('/weather/location/location-1');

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
		expect(router.currentRoute.value.name).toBe(RouteNames.WEATHER_LOCATION);

		// Settled: Remove works again
		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		expect(remove).toHaveBeenCalledTimes(2);
	});

	it('does not close another location edit form when the removal is confirmed after the page moved on', async () => {
		primaryLocationId.value = 'location-3';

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

		const { wrapper, router } = await mountAt('/weather/location/location-1');

		wrapper.findComponent({ name: 'ElDropdown' }).vm.$emit('command', 'remove');
		await flushPromises();

		await router.push('/weather/location/location-2/edit');
		await flushPromises();

		confirmRemoval();
		await flushPromises();

		expect(router.currentRoute.value.fullPath).toBe('/weather/location/location-2/edit');
	});
});
