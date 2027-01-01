import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, mount } from '@vue/test-utils';

import ConfigSectionsNav from './config-sections-nav.vue';

enableAutoUnmount(afterEach);

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

const TOPS = [0, 400, 700];

describe('ConfigSectionsNav', () => {
	let scroller: HTMLElement;
	let sections: { id: string; title: () => string; el: HTMLElement }[];

	// A form 1000 px tall in a window of 500 px: the last section never reaches the top
	const scrollTo = (top: number): void => {
		scroller.scrollTop = top;
		scroller.dispatchEvent(new Event('scroll'));
	};

	beforeEach(() => {
		scroller = document.createElement('div');
		document.body.append(scroller);

		Object.defineProperties(scroller, { scrollHeight: { value: 1000 }, clientHeight: { value: 500 } });

		sections = ['Units', 'Mode', 'Location'].map((title, index) => {
			const el = document.createElement('section');

			el.append(document.createElement('input'));
			el.getBoundingClientRect = () => ({ top: TOPS[index] - scroller.scrollTop }) as DOMRect;
			el.scrollIntoView = vi.fn();
			scroller.append(el);

			return { id: title, title: () => title, el };
		});

		window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
	});

	afterEach(() => scroller.remove());

	const render = () => {
		const wrapper = mount(ConfigSectionsNav, { props: { sections, scroller } });
		const links = () => wrapper.findAll('[data-test-id="config-sections-link"]');

		return {
			wrapper,
			links,
			current: async () => {
				await wrapper.vm.$nextTick();

				return links()
					.filter((link) => link.attributes('aria-current') === 'true')
					.map((link) => link.text());
			},
		};
	};

	it('lists the sections and marks the one being read', async () => {
		const { links, current } = render();

		expect(links().map((link) => link.text())).toEqual(['Units', 'Mode', 'Location']);
		expect(await current()).toEqual(['Units']);

		scrollTo(380);
		expect(await current()).toEqual(['Mode']);

		// The end of the form is the last section, which has no room to reach the top
		scrollTo(500);
		expect(await current()).toEqual(['Location']);
	});

	it('brings a picked section into view, goes on from it and keeps it marked while the form scrolls there', async () => {
		const { links, current } = render();

		await links()[1].trigger('click');

		expect(sections[1].el.scrollIntoView).toHaveBeenCalled();
		expect(document.activeElement).toBe(sections[1].el);

		scrollTo(500);
		expect(await current()).toEqual(['Mode']);

		// The user scrolls on
		scroller.dispatchEvent(new Event('wheel'));
		expect(await current()).toEqual(['Location']);
	});

	it('marks the section a field is worked in', async () => {
		const { current } = render();

		sections[1].el.querySelector('input')!.focus();

		expect(await current()).toEqual(['Mode']);
	});

	it('goes with the reading when a key pressed in a field scrolls the form', async () => {
		const { current } = render();
		const input = sections[1].el.querySelector('input')!;

		input.focus();

		// The field took the key, nothing scrolled
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
		expect(await current()).toEqual(['Mode']);

		scrollTo(500);
		expect(await current()).toEqual(['Location']);
	});

	it('stays on the field worked in when the form scrolls by itself', async () => {
		const { current } = render();
		const input = sections[1].el.querySelector('input')!;

		input.focus();
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
		scrollTo(500);

		expect(await current()).toEqual(['Mode']);
	});

	it('starts at the section a scrolled form shows', async () => {
		scrollTo(380);

		expect(await render().current()).toEqual(['Mode']);
	});

	it('marks a section again when the form is drawn anew', async () => {
		const { wrapper, current } = render();

		sections[0].el.querySelector('input')!.focus();
		scrollTo(380);
		expect(await current()).toEqual(['Units']);

		await wrapper.setProps({ sections: sections.map((section) => ({ ...section, id: `${section.id}-new` })) });
		expect(await current()).toEqual(['Mode']);
	});
});
