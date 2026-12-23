import { computed } from 'vue';

import { ElInputNumber, ElSlider } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { DevicesModuleChannelPropertyDataType } from '../../../../openapi.constants';
import type { IPropertyCommandResult, IUseDeviceControl } from '../../composables/types';
import type { IChannelProperty } from '../../store/channels.properties.store.types';
import type { IChannel } from '../../store/channels.store.types';

import DeviceControlForm from './device-control-form.vue';

const flashMessage = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn(), exception: vi.fn() }));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key), te: () => true }),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return { ...actual, useFlashMessage: () => flashMessage };
});

const channel = { id: 'channel-a', name: 'Light', category: 'light' } as unknown as IChannel;

const property = {
	id: 'property-a',
	name: 'Brightness',
	category: 'brightness',
	channel: channel.id,
	dataType: DevicesModuleChannelPropertyDataType.uchar,
	format: [1, 100],
	step: 1,
	unit: '%',
} as unknown as IChannelProperty;

const setPropertyValue = vi.fn<IUseDeviceControl['setPropertyValue']>();

const mountForm = (value: number | null, controlled: IChannelProperty = property) =>
	mount(DeviceControlForm, {
		props: {
			deviceControl: {
				controllableChannels: computed(() => [channel]),
				getPropertiesForChannel: () => [controlled],
				isPropertyWritable: () => true,
				getPropertyValue: () => value,
				isPropertyLoading: () => false,
				setPropertyValue,
			} as unknown as IUseDeviceControl,
		},
	});

describe('DeviceControlForm', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		setPropertyValue.mockResolvedValue({ status: 'confirmed' });
	});

	it.each([0, 150, null])('sends nothing by itself when the stored value %s is outside of the limits', async (value) => {
		const wrapper = mountForm(value);

		await flushPromises();

		expect(setPropertyValue).not.toHaveBeenCalled();
		// The stored value itself is still shown
		expect(wrapper.text()).toContain(value === null ? '- %' : `${value} %`);
	});

	it('sends the value the user moves the slider to', async () => {
		const wrapper = mountForm(0);

		await wrapper.findComponent(ElSlider).find('[role="slider"]').trigger('keydown', { code: 'ArrowRight' });
		await flushPromises();

		expect(setPropertyValue).toHaveBeenCalledTimes(1);
		expect(setPropertyValue).toHaveBeenCalledWith(channel.id, property.id, 2);
	});

	it('sends nothing when a number field is cleared and shows the current value again', async () => {
		const wrapper = mountForm(21, { ...property, format: null } as IChannelProperty);
		const input = wrapper.findComponent(ElInputNumber).find('input');

		await input.setValue('');
		await flushPromises();

		expect(setPropertyValue).not.toHaveBeenCalled();
		expect(wrapper.findComponent(ElInputNumber).find('input').element.value).toBe('21');

		await wrapper.findComponent(ElInputNumber).find('input').setValue('22');
		await flushPromises();

		expect(setPropertyValue).toHaveBeenCalledWith(channel.id, property.id, 22);
	});

	it.each<[IPropertyCommandResult, keyof typeof flashMessage, string]>([
		[{ status: 'offline' }, 'error', 'commandDeviceOffline {"property":"Brightness"}'],
		[{ status: 'disconnected' }, 'error', 'commandDisconnected {"property":"Brightness"}'],
		[{ status: 'superseded' }, 'info', 'commandSuperseded {"property":"Brightness"}'],
		[{ status: 'unconfirmed' }, 'warning', 'commandNotConfirmed {"property":"Brightness"}'],
		[{ status: 'failed' }, 'error', 'commandFailed {"property":"Brightness"}'],
		[
			{ status: 'failed', reason: 'Property is not writable' },
			'error',
			'commandFailedReason {"property":"Brightness","reason":"Property is not writable"}',
		],
	])('tells the user how a command ended: %o', async (result, kind, message) => {
		setPropertyValue.mockResolvedValue(result);

		const wrapper = mountForm(50);

		wrapper.findComponent(ElSlider).vm.$emit('input', 60);
		await flushPromises();

		expect(flashMessage[kind]).toHaveBeenCalledWith(`devicesModule.messages.channelsProperties.${message}`);
	});

	it.each<IPropertyCommandResult>([{ status: 'confirmed' }, { status: 'replaced' }])(
		'says nothing about a command that ended as %o',
		async (result) => {
			setPropertyValue.mockResolvedValue(result);

			const wrapper = mountForm(50);

			wrapper.findComponent(ElSlider).vm.$emit('input', 60);
			await flushPromises();

			for (const show of Object.values(flashMessage)) {
				expect(show).not.toHaveBeenCalled();
			}
		}
	);
});
