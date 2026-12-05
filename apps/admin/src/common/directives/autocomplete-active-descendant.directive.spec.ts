import { defineComponent, h, withDirectives } from 'vue';

import { describe, expect, it } from 'vitest';

import { mount } from '@vue/test-utils';

import { vAutocompleteActiveDescendant } from './autocomplete-active-descendant.directive';

describe('vAutocompleteActiveDescendant', () => {
	const Host = defineComponent({
		props: { initial: { type: String, required: true } },
		setup(props) {
			return () =>
				withDirectives(h('div', [h('input', { 'aria-activedescendant': props.initial }), h('ul', [h('li', { id: 'list-item-0' })])]), [
					[vAutocompleteActiveDescendant],
				]);
		},
	});

	it('drops the "-item--1" id Element Plus writes while nothing is highlighted', () => {
		const wrapper = mount(Host, { props: { initial: 'list-item--1' }, attachTo: document.body });

		expect(wrapper.find('input').attributes('aria-activedescendant')).toBeUndefined();

		wrapper.unmount();
	});

	it('keeps an id that points at a suggestion, and drops one written later that points at nothing', async () => {
		const wrapper = mount(Host, { props: { initial: 'list-item-0' }, attachTo: document.body });

		const input = wrapper.find('input').element;

		expect(input.getAttribute('aria-activedescendant')).toBe('list-item-0');

		input.setAttribute('aria-activedescendant', 'list-item--1');

		// MutationObserver callbacks run as a microtask
		await Promise.resolve();

		expect(input.hasAttribute('aria-activedescendant')).toBe(false);

		wrapper.unmount();
	});
});
