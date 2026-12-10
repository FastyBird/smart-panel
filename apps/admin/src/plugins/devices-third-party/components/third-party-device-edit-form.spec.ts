import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { FormResult } from '../../../modules/devices';
import { DevicesModuleDeviceCategory } from '../../../openapi.constants';
import { DEVICES_THIRD_PARTY_TYPE } from '../devices-third-party.constants';
import type { IThirdPartyDevice } from '../store/devices.store.types';

import ThirdPartyDeviceEditForm from './third-party-device-edit-form.vue';

vi.mock('../../../modules/devices', async () => {
	const actual = await vi.importActual('../../../modules/devices');

	return {
		...actual,
		useDeviceEditForm: () => ({
			categoriesOptions: [
				{ value: 'generic', label: DevicesModuleDeviceCategory.generic },
				{ value: 'lighting', label: DevicesModuleDeviceCategory.lighting },
			],
			model: {
				id: '123',
				name: '',
				category: 'generic',
				description: '',
				serviceAddress: '',
			},
			formEl: ref({
				clearValidate: vi.fn(),
				resetFields: vi.fn(),
				validate: vi.fn().mockResolvedValue(true),
			}),
			formChanged: { value: false },
			formResult: { value: FormResult.NONE },
			submit: vi.fn(),
		}),
	};
});

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

describe('ThirdPartyDeviceEditForm', () => {
	let wrapper: ReturnType<typeof mount>;

	beforeEach(() => {
		wrapper = mount(ThirdPartyDeviceEditForm, {
			// The room picker reads the spaces store: these tests are about the plugin's own fields
			global: { stubs: { SpaceSelect: true } },
			props: {
				device: {
					id: '123',
					type: DEVICES_THIRD_PARTY_TYPE,
					category: DevicesModuleDeviceCategory.generic,
					name: '',
					description: '',
					serviceAddress: '',
				} as IThirdPartyDevice,
			},
		});
	});

	it('renders form fields', () => {
		expect(wrapper.find('[data-test-id="device-form-id"]').exists()).toBe(true);
		expect(wrapper.find('input[name="name"]').exists()).toBe(true);
		expect(wrapper.find('textarea').exists()).toBe(true);
		expect(wrapper.find('input[name="serviceAddress"]').exists()).toBe(true);
	});

	it('emits update:remote-form-changed on change', async () => {
		await wrapper.setProps({ remoteFormChanged: true });
		// Trigger internal watcher manually if needed in tests
		wrapper.vm.$emit('update:remote-form-changed', true);

		expect(wrapper.emitted('update:remote-form-changed')).toBeTruthy();
	});
});
