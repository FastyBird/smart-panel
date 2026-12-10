import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { ApiRequestTimeoutError } from '../../../common';
import { DEVICES_SHELLY_V1_TYPE } from '../devices-shelly-v1.constants';

import ShellyV1DeviceAddForm from './shelly-v1-device-add-form.vue';

vi.mock('../../../modules/devices', async () => {
	const actual = await vi.importActual('../../../modules/devices');

	return {
		...actual,
		useDevices: () => ({
			devices: ref([]),
			loaded: ref(true),
			fetchDevices: vi.fn(),
		}),
	};
});

const state = vi.hoisted(() => ({
	deviceInfo: undefined as unknown as { value: Record<string, unknown> | null },
	supportedLoaded: undefined as unknown as { value: boolean },
	categories: undefined as unknown as { value: { value: string; label: string }[] },
	model: {} as Record<string, unknown>,
}));

const mockLoadSupported = vi.fn().mockResolvedValue(undefined);
const mockSubmit = vi.fn().mockResolvedValue(undefined);
const mockCheck = vi.fn();

vi.mock('../composables/useDeviceAddForm', async () => {
	const { reactive, ref } = await import('vue');

	return {
		useDeviceAddForm: () => {
			state.model = reactive({ id: 'abc123', name: '', category: '', description: '', identifier: 'shelly-device', hostname: '', password: '' });
			state.deviceInfo = ref(null);
			state.supportedLoaded = ref(true);
			state.categories = ref([
				{ value: 'generic', label: 'Generic' },
				{ value: 'lighting', label: 'Lighting' },
			]);

			return {
				categoriesOptions: state.categories,
				model: state.model,
				formEl: ref({
					clearValidate: vi.fn(),
					resetFields: vi.fn(),
					validate: vi.fn().mockResolvedValue(true),
				}),
				deviceInfo: state.deviceInfo,
				supportedDevices: ref([{ name: 'Shelly Plus 1', models: ['SHELLY-MODEL'], categories: [] }]),
				supportedDevicesLoaded: state.supportedLoaded,
				loadSupportedDevices: mockLoadSupported,
				findRegistered: () => undefined,
				formChanged: { value: false },
				formResult: { value: 'none' },
				submit: mockSubmit,
				checkDevice: mockCheck,
			};
		},
	};
});

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

describe('ShellyV1DeviceAddForm.vue', () => {
	let wrapper: ReturnType<typeof mount>;

	beforeEach(() => {
		vi.clearAllMocks();

		wrapper = mount(ShellyV1DeviceAddForm, {
			props: {
				id: 'abc123',
				type: DEVICES_SHELLY_V1_TYPE,
			},
		});
	});

	it('shows the model and firmware as the connection test result', async () => {
		mockCheck.mockImplementationOnce(async () => {
			state.deviceInfo.value = { id: 'shelly-id', model: 'shelly-model', firmware: '1.0.0', name: null };

			return state.deviceInfo.value;
		});

		await wrapper.get('[data-test-id="test-connection-button"]').trigger('click');
		await flushPromises();

		expect(mockCheck).toHaveBeenCalledTimes(1);
		expect(wrapper.get('[data-test-id="test-connection-result"]').text()).toContain('Shelly Plus 1');
		expect(wrapper.get('[data-test-id="test-connection-result"]').text()).toContain('1.0.0');
	});

	it('shows why the device could not be read', async () => {
		mockCheck.mockRejectedValueOnce(new Error('Invalid password'));

		await wrapper.get('[data-test-id="test-connection-button"]').trigger('click');
		await flushPromises();

		expect(wrapper.get('[data-test-id="test-connection-result"]').text()).toContain('Invalid password');
	});

	it('returns the translated timeout message when the connection test times out', async () => {
		mockCheck.mockRejectedValueOnce(new ApiRequestTimeoutError(30_000));

		await wrapper.get('[data-test-id="test-connection-button"]').trigger('click');
		await flushPromises();

		expect(wrapper.get('[data-test-id="test-connection-result"]').text()).toContain('application.messages.requestTimedOut');
	});
});
