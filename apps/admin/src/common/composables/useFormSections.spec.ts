import { type Ref, defineComponent, h, nextTick, ref } from 'vue';

import { afterEach, describe, expect, it } from 'vitest';

import { enableAutoUnmount, mount } from '@vue/test-utils';

import PluginFormSection from '../components/plugin-form-section.vue';

import { type IFormSection, provideFormSections } from './useFormSections';

enableAutoUnmount(afterEach);

describe('useFormSections', () => {
	const render = (shown: Ref<{ title: string; isShown: boolean }[]>) => {
		let sections!: Readonly<Ref<IFormSection[]>>;

		mount(
			defineComponent({
				setup() {
					({ sections } = provideFormSections());

					return () =>
						h(
							'form',
							shown.value.map(({ title, isShown }, index) => (isShown ? h(PluginFormSection, { key: index, title }) : null))
						);
				},
			}),
			{ attachTo: document.body }
		);

		return { titles: () => sections.value.map((section) => section.title()) };
	};

	it('knows the sections in the order of the page, also one that comes later', async () => {
		const shown = ref([
			{ title: 'Connection', isShown: true },
			{ title: 'Security', isShown: false },
			{ title: 'Advanced', isShown: true },
		]);

		const { titles } = render(shown);

		expect(titles()).toEqual(['Connection', 'Advanced']);

		shown.value[1].isShown = true;
		await nextTick();
		expect(titles()).toEqual(['Connection', 'Security', 'Advanced']);

		shown.value[0].isShown = false;
		shown.value[2].title = 'More';
		await nextTick();
		expect(titles()).toEqual(['Security', 'More']);
	});

	it('leaves a section alone outside such a page', () => {
		expect(() => mount(PluginFormSection, { props: { title: 'Connection' } })).not.toThrow();
	});
});
