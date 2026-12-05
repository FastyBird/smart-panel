import { useI18n } from 'vue-i18n';

import type { IChannelProperty } from '../store/channels.properties.store.types';

export interface IUseChannelPropertyLabel {
	categoryLabel: (category: IChannelProperty['category'] | null | undefined) => string;
	propertyLabel: (property: Pick<IChannelProperty, 'name' | 'category'> | null | undefined) => string;
}

export const useChannelPropertyLabel = (): IUseChannelPropertyLabel => {
	const { t, te } = useI18n();

	// A property that has not loaded yet, or a category this admin build has no translation for,
	// must never put the raw i18n key on screen
	const categoryLabel = (category: IChannelProperty['category'] | null | undefined): string => {
		if (typeof category !== 'string' || (category as string) === '') {
			return t('devicesModule.texts.channelsProperties.unknownCategory');
		}

		const key = `devicesModule.categories.channelsProperties.${category}`;

		return te(key) ? t(key) : category;
	};

	const propertyLabel = (property: Pick<IChannelProperty, 'name' | 'category'> | null | undefined): string => {
		if (property?.name) {
			return property.name;
		}

		return categoryLabel(property?.category);
	};

	return {
		categoryLabel,
		propertyLabel,
	};
};
