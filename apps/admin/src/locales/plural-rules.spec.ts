import { createI18n } from 'vue-i18n';

import { describe, expect, it } from 'vitest';

import csScenes from '../modules/scenes/locales/cs-CZ.json';

import i18n from './index';
import { pluralRules } from './plural-rules';

const makeI18n = (locale: 'cs-CZ' | 'sk-SK' | 'pl-PL') =>
	createI18n({
		legacy: false,
		locale,
		pluralRules,
		messages: {
			'cs-CZ': {
				four: 'Žádné akce | {count} akce | {count} akce | {count} akcí',
				three: 'Žádná | {count} jedna | {count} více',
			},
			'sk-SK': { four: 'Žiadne akcie | {count} akcia | {count} akcie | {count} akcií' },
			'pl-PL': { four: 'Brak akcji | {count} akcja | {count} akcje | {count} akcji' },
		},
	}).global;

describe('pluralRules', () => {
	it('picks the Czech few form for 2 to 4', () => {
		const { t } = makeI18n('cs-CZ');

		expect([0, 1, 2, 4, 5, 22].map((n) => t('four', n))).toEqual(['Žádné akce', '1 akce', '2 akce', '4 akce', '5 akcí', '22 akcí']);
	});

	it('picks the Slovak few form for 2 to 4', () => {
		const { t } = makeI18n('sk-SK');

		expect([1, 3, 5].map((n) => t('four', n))).toEqual(['1 akcia', '3 akcie', '5 akcií']);
	});

	it('picks the Polish few form for numbers ending in 2 to 4 but not 12 to 14', () => {
		const { t } = makeI18n('pl-PL');

		expect([1, 2, 5, 12, 22, 25].map((n) => t('four', n))).toEqual(['1 akcja', '2 akcje', '5 akcji', '12 akcji', '22 akcje', '25 akcji']);
	});

	it('keeps the default selection for messages with three forms', () => {
		const { t } = makeI18n('cs-CZ');

		expect([0, 1, 7].map((n) => t('three', n))).toEqual(['Žádná', '1 jedna', '7 více']);
	});

	it('is what the app i18n uses, so the scene action count reads "2 akce" in Czech', () => {
		const message = csScenes.scenes.texts.actionsCount;

		i18n.global.mergeLocaleMessage('cs-CZ', { pluralSpec: { actionsCount: message } });
		expect([1, 2, 5].map((n) => i18n.global.t('pluralSpec.actionsCount', n, { locale: 'cs-CZ' }))).toEqual(['1 akce', '2 akce', '5 akcí']);
	});
});
