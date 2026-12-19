import { ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { DisplaySchema } from '../store/displays.store.schemas';

import DisplayOverview from './display-overview.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', () => ({
	KvGrid: { name: 'KvGrid', props: ['items'], template: '<div />' },
}));

vi.mock('../../dashboard/composables/composables', () => ({
	usePages: () => ({ pages: ref([]) }),
}));

vi.mock('../../spaces/composables', () => ({
	useSpaces: () => ({ findById: () => null }),
}));

describe('DisplayOverview', () => {
	it.each([
		{ doorbellOverlay: true, value: 'displaysModule.detail.values.enabled' },
		{ doorbellOverlay: false, value: 'displaysModule.detail.values.disabled' },
	])('lists the doorbell overlay setting: $doorbellOverlay', ({ doorbellOverlay, value }) => {
		const wrapper = mount(DisplayOverview, {
			props: {
				display: DisplaySchema.parse({
					id: '00000000-0000-4000-8000-00000000d001',
					macAddress: 'aa:bb:cc:dd:ee:ff',
					version: '1.0.0',
					createdAt: '2026-12-01T10:00:00Z',
					doorbellOverlay,
				}),
			},
		});

		const settings = wrapper.get('[data-test-id="display-overview-settings"]').getComponent({ name: 'KvGrid' });

		expect(settings.props('items')).toContainEqual({ label: 'displaysModule.detail.settings.doorbellOverlay', value });
	});
});
