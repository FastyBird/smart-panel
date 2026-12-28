import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { configModulesStoreKey } from '../../modules/config/store/keys';
import { injectStoresManager } from '../services/store';

import type { IUseDayTime } from './types';

/** Times on the 12 or 24 hour clock the system configuration asks for; until it is known, on the one of the language */
export const useDayTime = (): IUseDayTime => {
	const { t, locale } = useI18n();

	const configModulesStore = injectStoresManager().getStore(configModulesStoreKey);

	const hourCycle = computed<'h12' | 'h23' | undefined>((): 'h12' | 'h23' | undefined => {
		const config = configModulesStore.findByType('system-module') as { timeFormat?: string } | null;

		return config?.timeFormat === '24h' ? 'h23' : config?.timeFormat === '12h' ? 'h12' : undefined;
	});

	const format = (date: Date, options: Intl.DateTimeFormatOptions): string =>
		new Intl.DateTimeFormat(locale.value, { ...options, hourCycle: hourCycle.value }).format(date);

	const formatTime = (date: Date): string => format(date, { hour: '2-digit', minute: '2-digit' });

	const formatDayTime = (date: Date): string =>
		date.toDateString() === new Date().toDateString()
			? t('application.dayTime.today', { time: formatTime(date) })
			: format(date, { dateStyle: 'medium', timeStyle: 'short' });

	return { formatDayTime, formatTime };
};
