import { describe, expect, it, vi } from 'vitest';

import { DevicesModuleChannelPropertyCategory } from '../../../openapi.constants';
import type { IChannelProperty } from '../store/channels.properties.store.types';

import { useChannelPropertyLabel } from './useChannelPropertyLabel';

const translated = new Set<string>([
	'devicesModule.categories.channelsProperties.brightness',
	'devicesModule.texts.channelsProperties.unknownCategory',
]);

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string) => `t:${key}`,
		te: (key: string) => translated.has(key),
	}),
}));

describe('useChannelPropertyLabel', () => {
	it('translates a known category', () => {
		const { categoryLabel } = useChannelPropertyLabel();

		expect(categoryLabel(DevicesModuleChannelPropertyCategory.brightness)).toBe('t:devicesModule.categories.channelsProperties.brightness');
	});

	it.each([undefined, null, ''])('falls back to the unknown label for a missing category (%s)', (category) => {
		const { categoryLabel } = useChannelPropertyLabel();

		expect(categoryLabel(category as IChannelProperty['category'] | null | undefined)).toBe(
			't:devicesModule.texts.channelsProperties.unknownCategory'
		);
	});

	it('shows the raw category value when it has no translation', () => {
		const { categoryLabel } = useChannelPropertyLabel();

		expect(categoryLabel('future_category' as IChannelProperty['category'])).toBe('future_category');
	});

	it('prefers the property name and falls back to its category', () => {
		const { propertyLabel } = useChannelPropertyLabel();

		expect(propertyLabel({ name: 'Ceiling', category: DevicesModuleChannelPropertyCategory.brightness })).toBe('Ceiling');
		expect(propertyLabel({ name: null, category: DevicesModuleChannelPropertyCategory.brightness })).toBe(
			't:devicesModule.categories.channelsProperties.brightness'
		);
	});

	it('labels a property that has not loaded yet without a raw key', () => {
		const { propertyLabel } = useChannelPropertyLabel();

		expect(propertyLabel(undefined)).toBe('t:devicesModule.texts.channelsProperties.unknownCategory');
		expect(propertyLabel(null)).toBe('t:devicesModule.texts.channelsProperties.unknownCategory');
	});
});
