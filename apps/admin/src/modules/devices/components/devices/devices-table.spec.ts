import { computed, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { DevicesModuleDeviceConnectionStatus } from '../../../../openapi.constants';
import type { IDevice } from '../../store/devices.store.types';

import DevicesTable from './devices-table.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') }),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return {
		...actual,
		useSizeClass: () => ({
			sizeClass: ref('dt'),
			isPhone: computed(() => false),
			isTabletPortrait: computed(() => false),
			isTabletLandscape: computed(() => false),
			isDesktop: computed(() => true),
			isTouch: computed(() => false),
		}),
	};
});

const stubs = {
	DevicesTableColumnIcon: true,
	DevicesTableColumnPlugin: true,
	DevicesTableColumnValidation: true,
	DevicesTableColumnHidden: true,
	DevicesRowActions: true,
};

const offlineDevice = (lastChanged: Date): IDevice =>
	({
		id: 'device-1',
		type: 'shelly-ng',
		name: 'Relay board',
		description: null,
		category: 'generic',
		enabled: true,
		hidden: false,
		status: { online: false, status: DevicesModuleDeviceConnectionStatus.lost, lastChanged },
	}) as unknown as IDevice;

describe('DevicesTable', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	// The relative time used to be worked out only when the row rendered, so a device that went offline
	// a moment ago kept reading "now" for as long as the list stayed open.
	it('excludes display registrations from bulk changes while retaining their detail view', async () => {
		const regular = offlineDevice(new Date());
		const panel = { ...regular, id: 'panel', type: 'devices-display' };
		const wrapper = mount(DevicesTable, {
			props: { items: [panel, regular], totalRows: 2, sortBy: undefined, sortDir: null, loading: false, filtersActive: false },
			global: { stubs },
		});
		await vi.advanceTimersByTimeAsync(500);
		const rows = wrapper.findAll('.el-table__body tr');
		expect(rows[0].find('input[type="checkbox"]').attributes('disabled')).toBeDefined();
		expect(rows[1].find('input[type="checkbox"]').attributes('disabled')).toBeUndefined();
		await rows[0].trigger('click');
		expect(wrapper.emitted('detail')).toEqual([['panel']]);
		wrapper.unmount();
	});

	it('moves the Last seen time on while the list stays open', async () => {
		const wrapper = mount(DevicesTable, {
			props: {
				items: [offlineDevice(new Date('2026-12-08T10:00:00Z'))],
				totalRows: 1,
				sortBy: undefined,
				sortDir: null,
				loading: false,
				filtersActive: false,
			},
			global: { stubs },
		});

		// Let the table settle its own layout timers first, so only the list's clock can re-render the row
		await vi.advanceTimersByTimeAsync(5_000);

		const before = wrapper.get('[data-test-id="device-last-seen"]').text();

		vi.setSystemTime(new Date('2026-12-08T10:05:05Z'));
		await vi.advanceTimersByTimeAsync(30_000);

		const after = wrapper.get('[data-test-id="device-last-seen"]').text();

		expect(after).not.toBe(before);
		expect(after).toMatch(/5/);
	});
});
