import { describe, expect, it, vi } from 'vitest';

import { DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import type { IChannelProperty } from '../store/channels.properties.store.types';

import { useChannelPropertyValue } from './useChannelPropertyValue';

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('../../../common', () => ({
	useNumberFormat: () => ({ format: (value: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat('de-DE', options).format(value) }),
}));

const property = (dataType: DevicesModuleChannelPropertyDataType, value: unknown, unit: string | null = null): IChannelProperty =>
	({ dataType, unit, value: { value, lastUpdated: null, trend: null } }) as unknown as IChannelProperty;

describe('useChannelPropertyValue', () => {
	const { displayValue, isOn } = useChannelPropertyValue();

	it.each([
		[property(DevicesModuleChannelPropertyDataType.float, 20.456, '°C'), '20,46 °C'],
		[property(DevicesModuleChannelPropertyDataType.uchar, 0, '%'), '0 %'],
		[property(DevicesModuleChannelPropertyDataType.bool, false), 'devicesModule.buttons.no.title'],
		[property(DevicesModuleChannelPropertyDataType.string, 'heat'), 'heat'],
		[property(DevicesModuleChannelPropertyDataType.string, null, 'W'), '—'],
	])('shows the value of %o as "%s"', (item, expected) => {
		expect(displayValue(item)).toBe(expected);
	});

	it('keeps the decimals of a step finer than two', () => {
		const item = { ...property(DevicesModuleChannelPropertyDataType.float, 0.001, 'g'), step: 0.001 };

		expect(displayValue(item)).toBe('0,001 g');
		expect(displayValue(item, 0.0042)).toBe('0,004 g');
		expect(displayValue({ ...item, step: 0.5 }, 20.456)).toBe('20,46 g');
	});

	it('shows a value given to it instead of the stored one', () => {
		expect(displayValue(property(DevicesModuleChannelPropertyDataType.uchar, 10, '%'), 55)).toBe('55 %');
	});

	it.each([
		[true, true],
		[1, true],
		['ON', true],
		[0, false],
		['off', false],
		[null, false],
	])('reads %o as on: %s', (value, expected) => {
		expect(isOn(value)).toBe(expected);
	});
});
