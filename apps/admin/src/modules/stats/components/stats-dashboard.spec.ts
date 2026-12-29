import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { shallowMount } from '@vue/test-utils';

import StatsDashboard from './stats-dashboard.vue';

const mocks = vi.hoisted(() => ({ pages: [] as { displays: string[] | null }[] }));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string, params?: { count: number }) => (params ? `${key}|${params.count}` : key) }),
}));

vi.mock('../../dashboard', () => ({ RouteNames: { PAGES: 'pages' }, usePages: () => ({ pages: ref(mocks.pages), loaded: ref(true) }) }));

vi.mock('../../displays', () => ({ useDisplays: () => ({ displays: ref([{ id: 'hall' }, { id: 'kitchen' }]), isLoaded: ref(true) }) }));

vi.mock('./stat-tile.vue', () => ({ default: { name: 'StatTile', props: ['hint'], render: () => null } }));

const hint = (props = {}): unknown =>
	shallowMount(StatsDashboard, { props: { dashboardModuleSection: undefined, loading: false, ...props } })
		.findComponent({ name: 'StatTile' })
		.props('hint');

describe('StatsDashboard', () => {
	beforeEach(() => {
		mocks.pages = [];
	});

	it('counts the displays that show at least one page', () => {
		expect(hint()).toBe('statsModule.fields.dashboard.displays|0');

		mocks.pages = [{ displays: ['hall'] }];
		expect(hint()).toBe('statsModule.fields.dashboard.displays|1');

		mocks.pages = [{ displays: ['hall'] }, { displays: null }];
		expect(hint()).toBe('statsModule.fields.dashboard.displays|2');
	});

	it('counts nothing when the pages or the displays could not be read again', () => {
		mocks.pages = [{ displays: ['hall'] }];

		expect(hint({ failed: true })).toBeUndefined();
	});

	it('shows a page on every display once the one it was chosen on is gone', () => {
		mocks.pages = [{ displays: ['removed'] }];

		expect(hint()).toBe('statsModule.fields.dashboard.displays|2');
	});
});
