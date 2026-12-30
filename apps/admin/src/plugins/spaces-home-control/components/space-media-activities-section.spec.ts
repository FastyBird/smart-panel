import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import { type IDerivedMediaEndpoint, type IMediaActivityBinding, MediaActivityKey, MediaEndpointType } from '../composables/useSpaceMedia';

import type { ISpaceMediaActivitiesSectionProps } from './space-media-activities-section.types';
import SpaceMediaActivitiesSection from './space-media-activities-section.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string) =>
			key.endsWith('mediaInputSources.hdmi1') ? 'HDMI 1' : key.includes('endpointTypes.') ? 'Display' : (key.split('.').pop() ?? key),
	}),
}));

vi.mock('../../../common', () => ({
	DomainIcon: { name: 'DomainIcon', props: ['domain'], template: '<span />' },
	useBackend: () => ({ client: {} }),
}));

const endpoints = [
	{ endpointId: 'tv', deviceId: 'device-1', type: MediaEndpointType.display, name: 'Television (Display)' },
	{ endpointId: 'speaker', deviceId: 'device-2', type: MediaEndpointType.audio_output, name: 'Soundbar' },
] as IDerivedMediaEndpoint[];

const bindings = [
	{ id: 'binding-1', activityKey: MediaActivityKey.watch, displayEndpointId: 'tv', displayInputId: 'hdmi1', audioEndpointId: 'speaker' },
] as unknown as IMediaActivityBinding[];

const render = async (props: Partial<ISpaceMediaActivitiesSectionProps> = {}) => {
	const wrapper = mount(SpaceMediaActivitiesSection, { props: { endpoints, bindings, ...props } });

	await flushPromises();

	return wrapper;
};

describe('SpaceMediaActivitiesSection', () => {
	it('says what each activity switches on, the input included', async () => {
		const wrapper = await render();
		const rows = wrapper.findAll('tbody tr').map((row) => row.findAll('td').map((cell) => cell.text()));

		expect(rows).toHaveLength(4);
		expect(rows[0].slice(0, 5)).toEqual(['watch', 'HDMI 1 · Television', 'Soundbar', 'unconfigured', 'unconfigured']);
		expect(rows[1].slice(0, 2)).toEqual(['listen', 'unconfigured']);
	});

	it('opens the editor of one activity', async () => {
		const wrapper = await render();

		await wrapper.find('[data-test-id="space-media-activities-edit-listen"]').trigger('click');

		expect(wrapper.emitted('edit')).toEqual([[MediaActivityKey.listen]]);
	});

	it('has no table in a space without media', async () => {
		const wrapper = await render({ endpoints: [], bindings: [] });

		expect(wrapper.find('[data-test-id="space-media-activities-table"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="space-media-activities-empty"]').exists()).toBe(true);
	});

	it('tells a device the space no longer has from a slot that was never set', async () => {
		const wrapper = await render({ endpoints: endpoints.slice(0, 1) });

		expect(
			wrapper
				.findAll('tbody tr')[0]
				.findAll('td')
				.slice(1, 4)
				.map((cell) => cell.text())
		).toEqual(['HDMI 1 · Television', 'missing', 'unconfigured']);
	});

	it('calls no device missing while the media is read again', async () => {
		const wrapper = await render({ endpoints: endpoints.slice(0, 1), loading: true });
		const audio = () => wrapper.findAll('tbody tr')[0].findAll('td')[2].text();

		expect(audio()).toBe('…');

		await wrapper.setProps({ loading: false });

		expect(audio()).toBe('missing');
	});

	it('waits for both the devices and the activities on the first read', async () => {
		const wrapper = await render({ endpoints: [], loading: true });

		expect(wrapper.find('[data-test-id="space-media-activities-table"]').exists()).toBe(false);

		await wrapper.setProps({ endpoints });

		expect(wrapper.find('[data-test-id="space-media-activities-table"]').exists()).toBe(true);
	});

	it('offers another try in place of the table when a read failed, even with data from before', async () => {
		const wrapper = await render({ failed: true });

		expect(wrapper.find('[data-test-id="space-media-activities-table"]').exists()).toBe(false);

		expect(wrapper.find('[data-test-id="space-media-activities-empty"]').exists()).toBe(false);

		await wrapper.find('[data-test-id="space-media-activities-retry"]').trigger('click');

		expect(wrapper.emitted('retry')).toHaveLength(1);
	});
});
