import { describe, expect, it } from 'vitest';

import { DevicesModuleDeviceCategory } from '../../../../openapi.constants';

import { rowOptionValue, visibleRowOptions } from './device-wizard-options';
import type { IWizardRow, IWizardRowOption } from './device-wizard.types';

const switchOpt = (key: string, def: boolean): IWizardRowOption => ({ kind: 'switch', key, label: key, default: def });

const selectOpt = (key: string, def: string, visibleWhen?: { key: string; equals: string | boolean }): IWizardRowOption => ({
	kind: 'select',
	key,
	label: key,
	default: def,
	choices: [{ value: def, label: def }],
	visibleWhen,
});

const rowWith = (options?: IWizardRowOption[]): IWizardRow => ({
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
	options,
});

describe('device wizard row options', () => {
	it('returns every option without a visibleWhen and hides one whose condition does not match', () => {
		const row = rowWith([switchOpt('streamEnabled', true), selectOpt('streamQuality', 'medium', { key: 'streamEnabled', equals: true })]);

		expect(visibleRowOptions(row, { streamEnabled: false }).map((o) => o.key)).toEqual(['streamEnabled']);
		expect(visibleRowOptions(row, undefined).map((o) => o.key)).toEqual(['streamEnabled', 'streamQuality']);
	});

	it('returns nothing for a row without options', () => {
		expect(visibleRowOptions(rowWith(), {})).toEqual([]);
	});

	it('falls back to the default only while no value was chosen', () => {
		const option = switchOpt('streamEnabled', true);

		expect(rowOptionValue(option, undefined)).toBe(true);
		expect(rowOptionValue(option, { streamEnabled: false })).toBe(false);
	});
});
