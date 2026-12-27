import { ref } from 'vue';

import { ElDropdown } from 'element-plus';
import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { SUPPORTED_LOCALES } from '../../locales';

import LanguageSwitcher from './language-switcher.vue';

const currentLocale = ref('en-US');

vi.mock('../composables/useLanguage', () => ({
	useLanguage: () => ({ currentLocale, supportedLocales: ref(SUPPORTED_LOCALES) }),
}));

describe('LanguageSwitcher', () => {
	it('shows the code of the language and follows a change', async () => {
		const wrapper = mount(LanguageSwitcher);
		const trigger = wrapper.get('[data-test-id="language-switcher"]');

		expect(trigger.text()).toBe('EN');
		expect(trigger.attributes('aria-label')).toBe('EN, English');

		wrapper.findComponent(ElDropdown).vm.$emit('command', 'cs-CZ');
		await wrapper.vm.$nextTick();

		expect(trigger.text()).toBe('CS');
		expect(wrapper.emitted('change')).toEqual([['cs-CZ']]);
	});
});
