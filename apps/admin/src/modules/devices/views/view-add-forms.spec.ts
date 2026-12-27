import { type Component, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { type VueWrapper, mount } from '@vue/test-utils';

import { ViewHeader } from '../../../common';
import SelectChannelPlugin from '../components/channels/select-channel-plugin.vue';
import SelectDevicePlugin from '../components/devices/select-device-plugin.vue';

import ViewChannelAdd from './view-channel-add.vue';
import ViewDeviceAdd from './view-device-add.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));
vi.mock('vue-meta', () => ({ useMeta: vi.fn() }));
vi.mock('vue-router', async (importOriginal) => ({
	...(await importOriginal<object>()),
	useRoute: () => ({ matched: [], params: {}, query: {} }),
	useRouter: () => ({ resolve: () => ({}), push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('../../../common', async (importOriginal) => ({
	...(await importOriginal<object>()),
	useEditDrawer: () => ({ inDrawer: ref(true) }),
	useSizeClass: () => ({ isPhone: ref(false) }),
}));
vi.mock('../components/components', () => ({ ChannelAddForm: { template: '<form />' }, DeviceAddForm: { template: '<form />' } }));
vi.mock('../composables/useChannelsPlugins', () => ({ useChannelsPlugins: () => ({ plugins: ref([]) }) }));
vi.mock('../composables/composables', () => ({
	useDevicesPlugins: () => ({ plugins: ref([]) }),
	provideDeviceFormHost: () => ({ stepped: ref(false) }),
}));

const render = (view: Component, props: Record<string, unknown> = {}): VueWrapper =>
	mount(view, { props, global: { stubs: { ViewHeader: true, AppBreadcrumbs: true, SelectChannelPlugin: true, SelectDevicePlugin: true } } });

// The footer's Save and the one in the phone bar
const canSave = (wrapper: VueWrapper): [boolean, boolean] => [
	wrapper.find('button.el-button--primary').attributes('disabled') === undefined,
	wrapper.findComponent(ViewHeader).props('primary') !== undefined,
];

describe('adding a device or a channel', () => {
	it.each([
		['device', ViewDeviceAdd, SelectDevicePlugin],
		['channel', ViewChannelAdd, SelectChannelPlugin],
	])('offers Save for a %s once its type is selected', async (_name, view, select) => {
		const wrapper = render(view as Component);

		expect(canSave(wrapper)).toEqual([false, false]);

		await wrapper.findComponent(select as Component).vm.$emit('update:modelValue', 'shelly');

		expect(canSave(wrapper)).toEqual([true, true]);
	});

	it('offers Save for a channel of a device, which already has a type', () => {
		const wrapper = render(ViewChannelAdd, { device: { id: 'device-1', type: 'shelly' } });

		expect(wrapper.findComponent(SelectChannelPlugin).exists()).toBe(false);
		expect(canSave(wrapper)).toEqual([true, true]);
	});
});
