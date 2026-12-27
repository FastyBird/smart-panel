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
	const { displayValue, exactValue, isOn } = useChannelPropertyValue();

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

	it('does not round a small reading without a step to zero', () => {
		const item = property(DevicesModuleChannelPropertyDataType.float, 0.0042, 'A');

		expect(displayValue(item)).toBe('0,0042 A');
		expect(displayValue(item, 1234.5678)).toBe('1.234,57 A');
		expect(displayValue(item, 21.299999237)).toBe('21,3 A');
	});

	it('has the exact reading for the tooltip', () => {
		const item = property(DevicesModuleChannelPropertyDataType.float, 20.4567, '°C');

		expect(displayValue(item)).toBe('20,46 °C');
		expect(exactValue(item)).toBe('20.4567 °C');
		expect(exactValue(property(DevicesModuleChannelPropertyDataType.string, null))).toBe('—');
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
