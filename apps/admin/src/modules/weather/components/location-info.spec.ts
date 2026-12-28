import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IWeatherLocation } from '../store/locations.store.types';

import LocationInfo from './location-info.vue';

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string, params?: { count: number }) => (params ? `${key}|${params.count}` : key) }),
}));

vi.mock('../../../common', () => ({ KvGrid: { name: 'KvGrid', props: ['items'], render: () => null } }));

vi.mock('../../displays', () => ({
	useDisplays: () => ({
		displays: ref([{ weatherLocationId: 'home' }, { weatherLocationId: null }, { weatherLocationId: 'cabin' }]),
		isLoaded: ref(true),
		fetchDisplays: mocks.fetch,
	}),
}));

const usedBy = async (primary: boolean): Promise<unknown> => {
	const wrapper = mount(LocationInfo, {
		props: { location: { id: 'home' } as unknown as IWeatherLocation, primary, providerName: 'Open-Meteo' },
	});

	await flushPromises();

	const items = wrapper.findComponent({ name: 'KvGrid' }).props('items') as { label: string; value: unknown }[];

	return items.find(({ label }) => label === 'weatherModule.texts.locationDetail.usedBy')?.value;
};

describe('LocationInfo', () => {
	beforeEach(() => {
		mocks.fetch.mockReset().mockResolvedValue(undefined);
	});

	it('counts the displays of the location, for the primary one also those without their own', async () => {
		expect(await usedBy(false)).toBe('weatherModule.texts.locationDetail.displays|1');
		expect(await usedBy(true)).toBe('weatherModule.texts.locationDetail.displays|2');
	});

	it('does not count the displays of an earlier read when they could not be read again', async () => {
		mocks.fetch.mockRejectedValue(new Error('offline'));

		expect(await usedBy(true)).toBeNull();
	});
});
