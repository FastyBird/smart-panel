import { useI18n } from 'vue-i18n';

import { useNumberFormat } from '../../../common';
import { DevicesModuleChannelPropertyDataType } from '../../../openapi.constants';
import type { IChannelProperty } from '../store/channels.properties.store.types';

type PropertyValue = string | number | boolean | null | undefined;

export interface IUseChannelPropertyValue {
	/** Whether a value stands for on: devices report it as a boolean, a number or a word */
	isOn: (value: PropertyValue) => boolean;
	/** The value as people read it, with its unit; without the second argument the property's own value */
	displayValue: (property: IChannelProperty, value?: PropertyValue) => string;
	/** The same, but a number is not rounded: the tooltip of a value */
	exactValue: (property: IChannelProperty, value?: PropertyValue) => string;
}

const ON_VALUES = ['true', '1', 'on', 'yes'];

// Two decimals read well, a property with a finer step needs as many as the step has. Without a step nothing says how
// fine the value is: three significant digits keep a small one (0.004 A) from reading as zero
const fractionDigits = (step: number | null, value: number): number => {
	if (step) {
		return Math.max(2, step.toFixed(10).replace(/0+$/, '').split('.')[1].length);
	}

	return value === 0 ? 2 : Math.min(10, Math.max(2, 2 - Math.floor(Math.log10(Math.abs(value)))));
};

export const useChannelPropertyValue = (): IUseChannelPropertyValue => {
	const { t } = useI18n();
	const { format } = useNumberFormat();

	const isOn = (value: PropertyValue): boolean => (typeof value === 'number' ? value !== 0 : ON_VALUES.includes(String(value).toLowerCase()));

	const displayValue = (property: IChannelProperty, value: PropertyValue = property.value?.value): string => {
		if (value === null || value === undefined || value === '') {
			return '—';
		}

		if (property.dataType === DevicesModuleChannelPropertyDataType.bool) {
			return isOn(value) ? t('devicesModule.buttons.yes.title') : t('devicesModule.buttons.no.title');
		}

		const text = typeof value === 'number' ? format(value, { maximumFractionDigits: fractionDigits(property.step, value) }) : String(value);

		return property.unit ? `${text} ${property.unit}` : text;
	};

	const exactValue = (property: IChannelProperty, value: PropertyValue = property.value?.value): string =>
		typeof value === 'number' ? [value, property.unit].filter(Boolean).join(' ') : displayValue(property, value);

	return { isOn, displayValue, exactValue };
};
