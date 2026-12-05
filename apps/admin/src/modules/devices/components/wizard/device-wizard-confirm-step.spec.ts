import { computed, ref } from 'vue';

import { ElSelect } from 'element-plus';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { SizeClass } from '../../../../common/composables/types';
import { DevicesModuleDeviceCategory } from '../../../../openapi.constants';

import DeviceWizardConfirmStep from './device-wizard-confirm-step.vue';
import type { IWizardRow, IWizardRowOption } from './device-wizard.types';

const sizeClass = ref<SizeClass>('dt');

const elementWidth = vi.hoisted(() => ({ value: 0 }));

vi.mock('@vueuse/core', async (importOriginal) => {
	const actual = await importOriginal<typeof import('@vueuse/core')>();
	const { ref } = await import('vue');

	return { ...actual, useElementSize: () => ({ width: ref(elementWidth.value), height: ref(0), stop: () => undefined }) };
});

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}));

vi.mock('../../../../common', async () => ({
	StatusTag: (await import('../../../../common/components/status-tag.vue')).default,
	useSizeClass: () => ({
		sizeClass,
		isPhone: computed(() => sizeClass.value === 'phone'),
		isTabletPortrait: computed(() => sizeClass.value === 'tp'),
		isTabletLandscape: computed(() => sizeClass.value === 'tl'),
		isDesktop: computed(() => sizeClass.value === 'dt' || sizeClass.value === 'wd'),
		isTouch: computed(() => false),
	}),
}));

const row = (overrides: Partial<IWizardRow> = {}): IWizardRow => ({
	key: 'shelly-1.local',
	label: 'Living room switch',
	subLabel: null,
	identifier: 'shelly-1.local',
	status: 'ready',
	adoptable: true,
	willUpdate: false,
	suggestedName: 'Living room switch',
	suggestedCategory: DevicesModuleDeviceCategory.lighting,
	categoryOptions: [
		{ value: DevicesModuleDeviceCategory.lighting, label: 'Lighting' },
		{ value: DevicesModuleDeviceCategory.switcher, label: 'Switcher' },
	],
	...overrides,
});

const streamOptions: IWizardRowOption[] = [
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
];

const mountStep = (rows: IWizardRow[] = [row()], props: Record<string, unknown> = {}) =>
	mount(DeviceWizardConfirmStep, {
		props: {
			rows,
			nameByKey: Object.fromEntries(rows.map((item) => [item.key, item.suggestedName])),
			categoryByKey: Object.fromEntries(rows.map((item) => [item.key, item.suggestedCategory])),
			identifierLabel: 'Hostname',
			confirmationMode: 'editable',
			optionsByKey: Object.fromEntries(rows.map((item) => [item.key, Object.fromEntries((item.options ?? []).map((o) => [o.key, o.default]))])),
			...props,
		},
	});

describe('DeviceWizardConfirmStep', () => {
	beforeEach(() => {
		sizeClass.value = 'dt';
	});

	it('lists the selected devices in a table from tablet landscape up', async () => {
		const wrapper = mountStep([row(), row({ key: 'b', identifier: 'b', suggestedName: 'Kitchen', willUpdate: true })]);
		await flushPromises();

		expect(wrapper.find('[data-test-id="wizard-confirm-table"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="wizard-confirm-cards"]').exists()).toBe(false);
		expect(wrapper.findAll('tbody tr')).toHaveLength(2);
		expect(wrapper.text()).toContain('devicesModule.wizard.statuses.willCreate');
		expect(wrapper.text()).toContain('devicesModule.wizard.statuses.willUpdate');
	});

	it.each<SizeClass>(['tp', 'phone'])('shows one card per device on %s', async (size) => {
		sizeClass.value = size;

		const wrapper = mountStep([row(), row({ key: 'b', identifier: 'b', suggestedName: 'Kitchen' })]);
		await flushPromises();

		expect(wrapper.find('[data-test-id="wizard-confirm-table"]').exists()).toBe(false);

		const cards = wrapper.findAll('[data-test-id="wizard-confirm-card"]');

		expect(cards).toHaveLength(2);
		expect(cards[0].text()).toContain('Hostname');
		expect(cards[0].find('input[type="text"]').exists()).toBe(true);
		expect(cards[0].findComponent(ElSelect).exists()).toBe(true);
	});

	it('emits the edited name and category with the device key', async () => {
		const wrapper = mountStep();
		await flushPromises();

		await wrapper.get('tbody input[type="text"]').setValue('Renamed');
		await wrapper.findComponent(ElSelect).setValue(DevicesModuleDeviceCategory.switcher);

		expect(wrapper.emitted('update-name')?.[0]).toEqual(['shelly-1.local', 'Renamed']);
		expect(wrapper.emitted('update-category')?.[0]).toEqual(['shelly-1.local', DevicesModuleDeviceCategory.switcher]);
	});

	it('keeps the order while a name is typed', async () => {
		const wrapper = mountStep([
			row({ key: 'a', identifier: 'a', suggestedName: 'Apple' }),
			row({ key: 'b', identifier: 'b', suggestedName: 'Zebra' }),
		]);
		await flushPromises();

		await wrapper.setProps({ nameByKey: { a: 'Zzz', b: 'Zebra' } });

		expect(wrapper.findAll('tbody tr').map((tr) => tr.find('code').text())).toEqual(['a', 'b']);
	});

	it.each<SizeClass>(['dt', 'tp'])('shows automatic names and categories read-only in selection-only mode (%s)', async (size) => {
		sizeClass.value = size;

		const wrapper = mountStep([row()], { confirmationMode: 'selection-only' });
		await flushPromises();

		expect(wrapper.find('input[type="text"]').exists()).toBe(false);
		expect(wrapper.findComponent(ElSelect).exists()).toBe(false);
		expect(wrapper.text()).toContain('Living room switch');
		expect(wrapper.text()).toContain('Lighting');
	});

	it('renders no options column when no selected row has options', async () => {
		const wrapper = mountStep();
		await flushPromises();

		expect(wrapper.find('thead').text()).not.toContain('devicesModule.wizard.columns.options');
	});

	it.each<SizeClass>(['dt', 'tp'])('renders a row switch and its dependent select on %s', async (size) => {
		sizeClass.value = size;

		const wrapper = mountStep([row({ options: streamOptions })]);
		await flushPromises();

		expect(wrapper.find('[data-test-id="wizard-row-option-streamEnabled"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="wizard-row-option-streamQuality"]').exists()).toBe(true);

		if (size === 'dt') {
			expect(wrapper.find('thead').text()).toContain('devicesModule.wizard.columns.options');
		}
	});

	it('hides the dependent select and shows the off hint while the switch is off', async () => {
		const wrapper = mountStep([row({ options: streamOptions })], {
			optionsByKey: { 'shelly-1.local': { streamEnabled: false, streamQuality: 'medium' } },
		});
		await flushPromises();

		expect(wrapper.find('[data-test-id="wizard-row-option-streamQuality"]').exists()).toBe(false);
		expect(wrapper.get('[data-test-id="wizard-row-option-hint"]').text()).toBe('Snapshots only');
	});

	it('emits update-option with the row key, option key and value', async () => {
		const wrapper = mountStep([row({ key: 'cam', identifier: 'cam', options: streamOptions })]);
		await flushPromises();

		await wrapper.get('[data-test-id="wizard-row-option-streamEnabled"] input').setValue(false);

		expect(wrapper.emitted('update-option')?.[0]).toEqual(['cam', 'streamEnabled', false]);
	});

	it('keeps options editable in selection-only mode', async () => {
		const wrapper = mountStep([row({ options: streamOptions })], { confirmationMode: 'selection-only' });
		await flushPromises();

		expect(wrapper.get('[data-test-id="wizard-row-option-streamEnabled"] input').attributes('disabled')).toBeUndefined();
		expect(wrapper.find('input[placeholder="devicesModule.fields.devices.name.placeholder"]').exists()).toBe(false);
	});

	it('shows which device is being added while an adoption runs', async () => {
		const wrapper = mountStep([row()], { progress: { total: 2, completed: 1, current: 'Garden' } });
		await flushPromises();

		expect(wrapper.get('[data-test-id="wizard-adoption-progress-label"]').text()).toBe(
			'devicesModule.wizard.texts.adoptingDevice:{"position":2,"total":2,"name":"Garden"}'
		);
	});

	it('shows no progress while no adoption runs', async () => {
		const wrapper = mountStep();
		await flushPromises();

		expect(wrapper.find('[data-test-id="wizard-adoption-progress"]').exists()).toBe(false);
	});

	it('folds a low-priority identifier under the name when the options column does not leave room for it', async () => {
		elementWidth.value = 900;

		try {
			const wrapper = mountStep([row({ options: streamOptions })], { identifierPriority: 'low' });
			await flushPromises();

			expect(wrapper.find('thead').text()).not.toContain('Hostname');
			expect(wrapper.get('[data-test-id="wizard-confirm-inline-identifier"]').text()).toBe(wrapper.get('tbody code').text());
		} finally {
			elementWidth.value = 0;
		}
	});
});
