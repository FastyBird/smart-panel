import { ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { shallowMount } from '@vue/test-utils';

import StatsSpaces from './stats-spaces.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string, params?: { count: number }) => (params ? `${params.count}` : key) }),
}));

vi.mock('../../spaces', () => ({
	RouteNames: { SPACES: 'spaces' },
	SpaceType: { ROOM: 'room', ZONE: 'zone' },
	useSpaces: () => ({
		spaces: ref([
			{ type: 'room', draft: false },
			{ type: 'zone', draft: false },
			{ type: 'room', draft: true },
		]),
		firstLoadFinished: ref(true),
	}),
}));

vi.mock('./stat-tile.vue', () => ({ default: { name: 'StatTile', props: ['value', 'hint', 'loading'], render: () => null } }));

const tile = (failed: boolean) =>
	shallowMount(StatsSpaces, { props: { loading: false, failed } })
		.findComponent({ name: 'StatTile' })
		.props();

describe('StatsSpaces', () => {
	it('counts the saved rooms and zones', () => {
		expect(tile(false)).toEqual({ value: '2', hint: '1 · 1', loading: false });
	});

	it('does not count the spaces known before when they could not be read again', () => {
		expect(tile(true)).toEqual({ value: '—', hint: undefined, loading: false });
	});
});
