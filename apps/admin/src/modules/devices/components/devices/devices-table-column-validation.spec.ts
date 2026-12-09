import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { IDevice } from '../../store/devices.store.types';

import DevicesTableColumnValidation from './devices-table-column-validation.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') }),
}));

const fetching = ref(false);
const result = ref<{ isValid: boolean; issues: { type: string; severity: string; message: string }[] } | null>(null);

vi.mock('../../../../common', () => ({
	injectStoresManager: () => ({
		getStore: () => ({
			findById: () => result.value,
			fetching: () => fetching.value,
			getting: () => false,
		}),
	}),
}));

const device = { id: 'device-1' } as unknown as IDevice;

const stubs = {
	ElPopover: { template: '<div class="popover-stub"><slot name="reference" /></div>' },
	ElTag: { template: '<span class="tag-stub"><slot /></span>' },
	ElIcon: true,
	ElTable: true,
	ElTableColumn: true,
	Icon: true,
};

describe('DevicesTableColumnValidation', () => {
	beforeEach(() => {
		fetching.value = false;
		result.value = { isValid: false, issues: [{ type: 'missing', severity: 'error', message: 'Broken' }] };
	});

	it('shows Invalid for an invalid device when only issues are listed', () => {
		const wrapper = mount(DevicesTableColumnValidation, { props: { device, issuesOnly: true }, global: { stubs } });

		expect(wrapper.find('.popover-stub').exists()).toBe(true);
		expect(wrapper.text()).toContain('devicesModule.validation.status.invalid');
	});

	// The store keeps the previous result until the reload answers, so a device fixed in the meantime
	// kept reading Invalid while the validation reloaded.
	it('hides a stale Invalid while the validation reloads and only issues are listed', () => {
		fetching.value = true;

		const wrapper = mount(DevicesTableColumnValidation, { props: { device, issuesOnly: true }, global: { stubs } });

		expect(wrapper.find('.popover-stub').exists()).toBe(false);
		expect(wrapper.text()).not.toContain('devicesModule.validation.status.invalid');
	});
});
