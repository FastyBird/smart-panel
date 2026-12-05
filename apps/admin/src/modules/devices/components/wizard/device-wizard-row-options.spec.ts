import { ElSelect, ElSwitch } from 'element-plus';
import { describe, expect, it } from 'vitest';

import { mount } from '@vue/test-utils';

import { DevicesModuleDeviceCategory } from '../../../../openapi.constants';

import DeviceWizardRowOptions from './device-wizard-row-options.vue';
import type { IWizardOptionValue, IWizardRow } from './device-wizard.types';

const row: IWizardRow = {
	key: 'cam',
	label: 'Camera',
	subLabel: null,
	identifier: 'cam',
	status: 'ready',
	adoptable: true,
	willUpdate: false,
	suggestedName: 'Camera',
	suggestedCategory: DevicesModuleDeviceCategory.lighting,
	categoryOptions: [],
	options: [
		{ kind: 'switch', key: 'streamEnabled', label: 'Stream', default: true, offHint: 'Snapshots only' },
		{
			kind: 'select',
			key: 'streamQuality',
			label: 'Quality',
			default: 'medium',
			choices: [
				{ value: 'low', label: 'Low' },
				{ value: 'medium', label: 'Medium' },
			],
			visibleWhen: { key: 'streamEnabled', equals: true },
		},
	],
};

const mountOptions = (values: Record<string, IWizardOptionValue>, layout: 'table' | 'card' = 'table') =>
	mount(DeviceWizardRowOptions, { props: { row, values, layout } });

describe('DeviceWizardRowOptions', () => {
	it('renders the switch and its dependent select with defaults', () => {
		const wrapper = mountOptions({});

		expect(wrapper.find('[data-test-id="wizard-row-option-streamEnabled"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="wizard-row-option-streamQuality"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="wizard-row-option-hint"]').exists()).toBe(false);
		expect(wrapper.get('[data-test-id="wizard-row-option-streamEnabled"] input').attributes('aria-label')).toBe('Stream');
	});

	it('hides the dependent select and shows the off hint while the switch is off', () => {
		const wrapper = mountOptions({ streamEnabled: false });

		expect(wrapper.find('[data-test-id="wizard-row-option-streamQuality"]').exists()).toBe(false);
		expect(wrapper.get('[data-test-id="wizard-row-option-hint"]').text()).toBe('Snapshots only');
	});

	it('emits the option key and the new value', async () => {
		const wrapper = mountOptions({});

		await wrapper.findComponent(ElSwitch).vm.$emit('update:modelValue', false);
		await wrapper.findComponent(ElSelect).vm.$emit('update:modelValue', 'low');

		expect(wrapper.emitted('update')).toEqual([
			['streamEnabled', false],
			['streamQuality', 'low'],
		]);
	});

	it('passes filterable to the select option control', () => {
		expect(mountOptions({}).findComponent(ElSelect).props('filterable')).toBe(false);

		const filterableRow: IWizardRow = {
			...row,
			options: [{ kind: 'select', key: 'spaceId', label: 'Space', default: 'keep', filterable: true, choices: [{ value: 'keep', label: 'Keep' }] }],
		};
		const wrapper = mount(DeviceWizardRowOptions, { props: { row: filterableRow, values: {}, layout: 'table' } });

		expect(wrapper.findComponent(ElSelect).props('filterable')).toBe(true);
	});

	it('shows the select label in both the card and the table layout', () => {
		expect(mountOptions({}, 'card').get('[data-test-id="wizard-row-option-streamQuality"]').text()).toContain('Quality');
		expect(mountOptions({}, 'table').get('[data-test-id="wizard-row-option-streamQuality"]').text()).toContain('Quality');
	});
});
