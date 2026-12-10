import { defineComponent, ref } from 'vue';

import { createPinia, setActivePinia } from 'pinia';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';

import DeviceProperties from './device-properties.vue';

const store = {
	firstLoad: ref<string[]>([]),
	semaphore: ref({ fetching: { items: [] as string[] } }),
	items: [] as IChannelProperty[],
	findAll: vi.fn(() => store.items),
	findById: vi.fn((id: string) => store.items.find((item) => item.id === id) ?? null),
	fetch: vi.fn(),
};

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('pinia', async () => {
	const actual = await vi.importActual<typeof import('pinia')>('pinia');

	return { ...actual, storeToRefs: () => ({ firstLoad: store.firstLoad, semaphore: store.semaphore }) };
});

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return { ...actual, injectStoresManager: () => ({ getStore: () => store }) };
});

vi.mock('../channels/channels-properties-table.vue', () => ({
	default: defineComponent({
		name: 'ChannelsPropertiesTable',
		props: { items: { type: Array, required: true }, withSelection: { type: Boolean, default: true }, sortBy: { type: String, default: undefined }, sortDir: { type: String, default: null } },
		emits: ['update:sort-by', 'update:sort-dir'],
		template: '<div data-test-id="properties-table" />',
	}),
}));

const channel = (id: string): IChannel => ({ id }) as IChannel;

const property = (id: string, value: string | number | null): IChannelProperty =>
	({ id, name: id, category: 'generic', channel: 'channel-a', draft: false, value: { value, lastUpdated: null, trend: null } }) as unknown as IChannelProperty;

const deferred = () => {
	let resolve!: () => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});

	return { promise, resolve, reject };
};

describe('DeviceProperties', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		vi.clearAllMocks();
		store.firstLoad.value = [];
		store.items = [];
	});

	// A request for a channel the device no longer lists used to set the error over a table whose
	// channels had all loaded.
	it('ignores a failure answered for a channel list that has since changed', async () => {
		const removed = deferred();
		const kept = deferred();
		const keptAgain = deferred();

		store.fetch.mockImplementation(({ channelId }: { channelId: string }) => {
			if (channelId === 'channel-b') {
				return removed.promise;
			}

			return store.fetch.mock.calls.filter(([args]) => (args as { channelId: string }).channelId === 'channel-a').length === 1
				? kept.promise
				: keptAgain.promise;
		});

		const wrapper = mount(DeviceProperties, { props: { channels: [channel('channel-a'), channel('channel-b')] } });

		await flushPromises();

		await wrapper.setProps({ channels: [channel('channel-a')] });
		await flushPromises();

		keptAgain.resolve();
		await flushPromises();

		kept.resolve();
		removed.reject(new Error('gone'));
		await flushPromises();

		expect(wrapper.find('[data-test-id="device-properties-error"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="properties-table"]').exists()).toBe(true);
	});

	it('shows the error when the current channel list fails to load', async () => {
		store.fetch.mockRejectedValue(new Error('down'));

		const wrapper = mount(DeviceProperties, { props: { channels: [channel('channel-a')] } });

		await flushPromises();

		expect(wrapper.find('[data-test-id="device-properties-error"]').exists()).toBe(true);
	});

	// The device Properties tab has no bulk actions, so selecting rows led nowhere
	it('leaves the selection checkboxes out of the table', async () => {
		store.fetch.mockResolvedValue(undefined);

		const wrapper = mount(DeviceProperties, { props: { channels: [channel('channel-a')] } });
		await flushPromises();

		expect(wrapper.findComponent({ name: 'ChannelsPropertiesTable' }).props('withSelection')).toBe(false);
	});

	// The Value column used to sort the whole value object, so the rows kept their order
	it('sorts by the value each row shows', async () => {
		store.firstLoad.value = ['channel-a'];
		store.items = [property('p-1', 20), property('p-2', 5), property('p-3', 12)];

		const wrapper = mount(DeviceProperties, { props: { channels: [channel('channel-a')] } });

		await flushPromises();

		const table = wrapper.findComponent({ name: 'ChannelsPropertiesTable' });

		table.vm.$emit('update:sort-by', 'value');
		table.vm.$emit('update:sort-dir', 'asc');
		await flushPromises();

		expect((table.props('items') as IChannelProperty[]).map((item) => item.id)).toEqual(['p-2', 'p-3', 'p-1']);

		table.vm.$emit('update:sort-dir', 'desc');
		await flushPromises();

		expect((table.props('items') as IChannelProperty[]).map((item) => item.id)).toEqual(['p-1', 'p-3', 'p-2']);
	});
});
