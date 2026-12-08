import { ElDialog } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IDevice } from '../../../modules/devices';
import { DevicesApiException } from '../../../modules/devices/devices.exceptions';
import { channelsPropertiesStoreKey, channelsStoreKey, devicesStoreKey } from '../../../modules/devices/store/keys';
import { DevicesModuleDeviceCategory } from '../../../openapi.constants';

import VirtualThermostatRemoveDialog from './virtual-thermostat-remove-dialog.vue';

const DEVICE_ID = '0d5c8d7e-4d0e-4b8a-9d38-0d2f5a6f0b11';
const RELAY_DEVICE_ID = '9a2b8c7d-6e5f-4a3b-8c2d-1e0f9a8b7c6d';
const RELAY_CHANNEL_ID = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
const RELAY_PROPERTY_ID = '7e8f9a0b-1c2d-4e3f-8a4b-5c6d7e8f9a0b';

const backendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
};

const flashMessage = {
	error: vi.fn(),
	warning: vi.fn(),
	success: vi.fn(),
	info: vi.fn(),
};

const devicesStore = {
	findById: (id: string) => (id === RELAY_DEVICE_ID ? { id, name: 'Boiler relay' } : null),
	remove: vi.fn(),
};

const channelsStore = {
	findById: (id: string) => (id === RELAY_CHANNEL_ID ? { id, name: 'Switch 0', device: RELAY_DEVICE_ID } : null),
};

const propertiesStore = {
	findById: (id: string) => (id === RELAY_PROPERTY_ID ? { id, channel: RELAY_CHANNEL_ID } : null),
};

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params === undefined ? key : `${key}:${JSON.stringify(params)}`),
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({
			getStore: (key: symbol) => {
				if (key === devicesStoreKey) {
					return devicesStore;
				}

				if (key === channelsStoreKey) {
					return channelsStore;
				}

				if (key === channelsPropertiesStoreKey) {
					return propertiesStore;
				}

				throw new Error('Unexpected store requested by the thermostat remove dialog');
			},
		}),
		useBackend: () => ({ client: backendClient }),
		useFlashMessage: () => flashMessage,
	};
});

const device = { id: DEVICE_ID, name: 'Living room', category: DevicesModuleDeviceCategory.thermostat } as IDevice;

const claim = (state: string) => ({
	id: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e',
	role: 'heating',
	state,
	source_property: RELAY_PROPERTY_ID as string | null,
	source_identity: 'shelly-ng:A8032ABE5084:switch:0:output',
});

const configuration = (revision: number, actuators: ReturnType<typeof claim>[]) => ({
	data: { data: { revision, actuators } },
	error: undefined,
	response: { status: 200 },
});

const body = (): string => document.body.textContent ?? '';

const button = (testId: string): HTMLButtonElement | null => document.body.querySelector(`[data-test-id="${testId}"]`);

const mountDialog = () => mount(VirtualThermostatRemoveDialog, { props: { device }, attachTo: document.body });

describe('VirtualThermostatRemoveDialog', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		devicesStore.remove.mockResolvedValue(true);
	});

	afterEach(() => {
		vi.useRealTimers();
		document.body.innerHTML = '';
	});

	it('offers a plain delete when the thermostat reserves nothing', async () => {
		backendClient.GET.mockResolvedValue(configuration(2, []));

		const wrapper = mountDialog();

		await flushPromises();

		expect(body()).toContain('devicesVirtualPlugin.thermostatRemoval.confirm');
		expect(button('thermostat-remove-release')).toBeNull();

		button('thermostat-remove-delete')!.click();
		await flushPromises();

		expect(backendClient.POST).not.toHaveBeenCalled();
		expect(devicesStore.remove).toHaveBeenCalledWith({ id: DEVICE_ID });
		expect(wrapper.emitted('removed')).toHaveLength(1);
		expect(flashMessage.success).toHaveBeenCalled();

		wrapper.unmount();
	});

	it('explains the release, releases and deletes once it is proven', async () => {
		backendClient.GET.mockResolvedValueOnce(configuration(4, [claim('reserved')]))
			.mockResolvedValueOnce(configuration(4, [claim('reserved')]))
			.mockResolvedValueOnce(configuration(5, [claim('releasing')]))
			.mockResolvedValue(configuration(5, []));
		backendClient.POST.mockResolvedValue(configuration(5, [claim('releasing')]));

		const wrapper = mountDialog();

		await flushPromises();

		expect(body()).toContain('devicesVirtualPlugin.thermostatRemoval.explain');
		expect(body()).toContain('Boiler relay · Switch 0');
		expect(button('thermostat-remove-delete')).toBeNull();

		button('thermostat-remove-release')!.click();
		await flushPromises();

		expect(backendClient.POST).toHaveBeenCalledWith('/plugins/devices-virtual/producers/thermostats/{id}/release', {
			params: { path: { id: DEVICE_ID } },
			body: { expected_revision: 4 },
		});
		expect(body()).toContain('devicesVirtualPlugin.thermostatRemoval.releasing');
		expect(devicesStore.remove).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(2000);
		await flushPromises();

		expect(devicesStore.remove).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(2000);
		await flushPromises();

		expect(devicesStore.remove).toHaveBeenCalledWith({ id: DEVICE_ID });
		expect(wrapper.emitted('removed')).toHaveLength(1);

		wrapper.unmount();
	});

	it('shows the backend reason when the delete is refused', async () => {
		backendClient.GET.mockResolvedValue(configuration(2, []));
		devicesStore.remove.mockRejectedValue(
			new DevicesApiException('Thermostat actuator is reserved: request release and establish qualified OFF.', 422)
		);

		const wrapper = mountDialog();

		await flushPromises();

		button('thermostat-remove-delete')!.click();
		await flushPromises();

		expect(button('thermostat-remove-error')?.textContent ?? body()).toContain('Thermostat actuator is reserved');
		expect(wrapper.emitted('removed')).toBeUndefined();

		wrapper.unmount();
	});

	it('shows the backend reason when the release is refused', async () => {
		backendClient.GET.mockResolvedValue(configuration(4, [claim('reserved')]));
		backendClient.POST.mockResolvedValue({
			data: undefined,
			error: { error: { message: 'Unprocessable', details: { reason: 'Thermostat revision changed or overflowed.' } } },
			response: { status: 422 },
		});

		const wrapper = mountDialog();

		await flushPromises();

		button('thermostat-remove-release')!.click();
		await flushPromises();

		expect(body()).toContain('Thermostat revision changed or overflowed.');
		expect(devicesStore.remove).not.toHaveBeenCalled();

		wrapper.unmount();
	});

	// `closed` only fires after the leave transition. A request answered in between must not release or delete.
	it('neither releases nor deletes once the user starts closing the dialog', async () => {
		let answerRelease!: (value: unknown) => void;

		backendClient.GET.mockResolvedValue(configuration(4, [claim('reserved')]));
		backendClient.POST.mockReturnValue(
			new Promise((resolve) => {
				answerRelease = resolve;
			})
		);

		const wrapper = mountDialog();

		await flushPromises();

		button('thermostat-remove-release')!.click();
		await flushPromises();

		expect(backendClient.POST).toHaveBeenCalledTimes(1);

		button('thermostat-remove-cancel')!.click();

		// The release answers with nothing left reserved before the leave transition has finished.
		answerRelease(configuration(5, []));
		await flushPromises();
		await vi.advanceTimersByTimeAsync(4000);
		await flushPromises();

		expect(devicesStore.remove).not.toHaveBeenCalled();
		expect(wrapper.emitted('removed')).toBeUndefined();

		wrapper.unmount();
	});

	// The X icon, Escape and the overlay hide the dialog internally and report the model change only after the
	// leave transition, so the removal must stop before the dialog hides, not when the model changes.
	it.each([
		['the close icon', (): void => (document.body.querySelector('.el-dialog__headerbtn') as HTMLButtonElement).click()],
		['Escape', (): void => void document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))],
	])('neither releases nor deletes once %s dismisses the dialog', async (_trigger, dismiss) => {
		let answerRelease!: (value: unknown) => void;

		backendClient.GET.mockResolvedValue(configuration(4, [claim('reserved')]));
		backendClient.POST.mockReturnValue(
			new Promise((resolve) => {
				answerRelease = resolve;
			})
		);

		const wrapper = mountDialog();

		await flushPromises();

		button('thermostat-remove-release')!.click();
		await flushPromises();

		expect(backendClient.POST).toHaveBeenCalledTimes(1);

		dismiss();

		answerRelease(configuration(5, []));
		await flushPromises();
		await vi.advanceTimersByTimeAsync(4000);
		await flushPromises();

		expect(devicesStore.remove).not.toHaveBeenCalled();
		expect(wrapper.emitted('removed')).toBeUndefined();

		wrapper.unmount();
	});

	// Dismissed while the release request is in flight: the phase never reached `releasing`, but the backend may
	// already hold the demand, so the user learns the release goes on and to delete again later.
	it('tells the user the release continues when dismissed while it is being requested', async () => {
		backendClient.GET.mockResolvedValue(configuration(4, [claim('reserved')]));
		backendClient.POST.mockReturnValue(new Promise(() => {}));

		const wrapper = mountDialog();

		await flushPromises();

		button('thermostat-remove-release')!.click();
		await flushPromises();

		button('thermostat-remove-cancel')!.click();
		wrapper.findComponent(ElDialog).vm.$emit('closed');
		await flushPromises();

		expect(flashMessage.info).toHaveBeenCalledWith(expect.stringContaining('devicesVirtualPlugin.thermostatRemoval.continues'));
		expect(wrapper.emitted('close')).toHaveLength(1);

		wrapper.unmount();
	});

	it('does not claim a background release when canceled before any release was requested', async () => {
		backendClient.GET.mockResolvedValue(configuration(4, [claim('reserved')]));

		const wrapper = mountDialog();

		await flushPromises();

		button('thermostat-remove-cancel')!.click();
		wrapper.findComponent(ElDialog).vm.$emit('closed');
		await flushPromises();

		expect(flashMessage.info).not.toHaveBeenCalled();
		expect(wrapper.emitted('close')).toHaveLength(1);

		wrapper.unmount();
	});

	it('warns that a missing endpoint blocks the delete', async () => {
		backendClient.GET.mockResolvedValue(configuration(4, [{ ...claim('missing'), source_property: null }]));

		const wrapper = mountDialog();

		await flushPromises();

		expect(body()).toContain('devicesVirtualPlugin.thermostatRemoval.missing');
		expect(body()).toContain('shelly-ng:A8032ABE5084:switch:0:output');

		wrapper.unmount();
	});
});
