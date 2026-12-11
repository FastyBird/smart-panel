/* eslint-disable vue/one-component-per-file */
import { defineComponent } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import ViewSpacesWizard from './view-spaces-wizard.vue';

const mocks = vi.hoisted(() => ({
	routerPush: vi.fn(),
}));

const OtherWizard = defineComponent({
	name: 'OtherWizard',
	template: '<div data-test-id="other-wizard" />',
});

const SpacesWizard = defineComponent({
	name: 'SpacesWizard',
	template: '<div data-test-id="spaces-wizard" />',
});

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('vue-router', () => ({
	useRouter: () => ({
		push: mocks.routerPush,
	}),
}));

vi.mock('../../../common', async () => {
	const { defineComponent: defineVueComponent } = await import('vue');

	return {
		StateView: defineVueComponent({
			name: 'StateView',
			props: { kind: { type: String, default: 'empty' }, title: { type: String, default: '' }, headingLevel: { type: Number, default: 2 } },
			template: '<div data-test-id="state-view" :data-heading-level="headingLevel">{{ kind }}: {{ title }}<slot name="action" /></div>',
		}),
	};
});

vi.mock('../composables', () => ({
	useSpacesPlugins: () => ({
		getByPluginType: (type: string) =>
			type === 'multi-module-plugin'
				? {
						type: 'multi-module-plugin',
						elements: [
							{
								type: 'other-module-wizard',
								modules: ['other-module'],
								components: {
									spaceWizard: OtherWizard,
								},
							},
							{
								type: 'spaces-module-wizard',
								modules: ['spaces-module'],
								components: {
									spaceWizard: SpacesWizard,
								},
							},
						],
					}
				: undefined,
	}),
}));

vi.mock('../spaces.constants', () => ({
	RouteNames: {
		SPACES: 'spaces',
	},
	SPACES_MODULE_NAME: 'spaces-module',
}));

describe('ViewSpacesWizard', () => {
	it('renders the spaces-scoped wizard element when plugin also has other module wizards', () => {
		const wrapper = mount(ViewSpacesWizard, {
			props: {
				type: 'multi-module-plugin',
			},
		});

		expect(wrapper.find('[data-test-id="spaces-wizard"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="other-wizard"]').exists()).toBe(false);
	});

	it('shows a not-found state with a way back when the space type has no wizard', async () => {
		const wrapper = mount(ViewSpacesWizard, { props: { type: 'unknown-plugin' } });

		expect(wrapper.find('[data-test-id="state-view"]').text()).toContain('not-found: spacesModule.texts.noWizardForSpaceType');
		// The spaces list drops its view header on the wizard route, so the state heads the page
		expect(wrapper.find('[data-test-id="state-view"]').attributes('data-heading-level')).toBe('1');

		await wrapper.find('button').trigger('click');

		expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'spaces' });
	});
});
