import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import StatTile from './stat-tile.vue';

const mocks = vi.hoisted(() => ({ admin: true }));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string, params?: { time: string }) => (params ? `${key}|${params.time}` : key), locale: { value: 'en-US' } }),
}));

vi.mock('../composables/useIsAdmin', async () => {
	const { ref } = await import('vue');

	return { useIsAdmin: () => ({ isAdmin: ref(mocks.admin) }) };
});

const render = (props: Record<string, unknown> = {}) =>
	mount(StatTile, {
		props: { icon: 'mdi:cpu-64-bit', label: 'CPU', value: '12 %', ...props },
		global: {
			stubs: {
				ElTooltip: { template: '<div><slot /></div>' },
				RouterLink: { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' },
			},
		},
	});

describe('StatTile', () => {
	beforeEach(() => {
		mocks.admin = true;
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('shows the figure with its label and hint', () => {
		const wrapper = render({ hint: 'Temp 48 °C' });

		expect(wrapper.text()).toContain('CPU');
		expect(wrapper.get('[data-test-id="stat-tile-value"]').text()).toBe('12 %');
		expect(wrapper.text()).toContain('Temp 48 °C');
	});

	it('keeps the full figure in reach when a narrow tile cuts it', () => {
		const wrapper = render({ value: '15.6', unit: 'GB' });

		expect(wrapper.get('[data-test-id="stat-tile-value"]').text()).toBe('15.6 GB');
		expect(wrapper.get('[data-test-id="stat-tile-value"]').attributes('title')).toBe('15.6 GB');
	});

	it('says when the figure was measured, and warns once it is stale', () => {
		expect(render().find('[data-test-id="stat-tile-updated"]').exists()).toBe(false);

		const fresh = render({ lastUpdated: new Date(), stale: false });

		expect(fresh.get('[data-test-id="stat-tile-updated"]').classes()).toContain('text-muted');

		const stale = render({ lastUpdated: new Date(0), stale: true });

		expect(stale.get('[data-test-id="stat-tile-updated"]').classes()).toContain('text-warning');
	});

	it('counts the age of the figure on while no newer one comes', async () => {
		vi.useFakeTimers();

		const wrapper = render({ lastUpdated: new Date() });
		const age = (): string | undefined => wrapper.get('[data-test-id="stat-tile-updated"]').attributes('aria-label');

		expect(age()).toBe('statsModule.texts.updated|now');

		await vi.advanceTimersByTimeAsync(120_000);

		expect(age()).toBe('statsModule.texts.updated|2 minutes ago');

		wrapper.unmount();
	});

	it('draws a usage bar only for a figure that has one, kept between 0 and 100', () => {
		expect(render().findComponent({ name: 'ElProgress' }).exists()).toBe(false);

		expect(render({ progress: 140 }).findComponent({ name: 'ElProgress' }).props('percentage')).toBe(100);
		expect(render({ progress: -5 }).findComponent({ name: 'ElProgress' }).props('percentage')).toBe(0);
	});

	it.each([
		[74, 'primary'],
		[75, 'warning'],
		[89, 'warning'],
		[90, 'danger'],
		[100, 'danger'],
	])('colours a usage of %i %% as %s', (progress, colour) => {
		expect(render({ progress }).get('.el-progress-bar__inner').attributes('style')).toContain(`var(--el-color-${colour})`);
	});

	it('shows a skeleton until its figure arrives, and a dash when none came', () => {
		const loading = render({ value: '', loading: true });

		expect(loading.findComponent({ name: 'ElSkeleton' }).exists()).toBe(true);
		expect(loading.find('[data-test-id="stat-tile-value"]').exists()).toBe(false);

		expect(render({ value: '', loading: false }).get('[data-test-id="stat-tile-value"]').text()).toBe('—');
	});

	it('marks a note that says something is wrong', () => {
		const hint = (props: Record<string, unknown>) =>
			render({ hint: '2 offline', ...props })
				.get('[data-test-id="stat-tile-hint"]')
				.classes();

		expect(hint({ hintDanger: true })).toContain('text-danger');
		expect(hint({ stale: true })).toContain('text-warning');
		expect(hint({})).toContain('text-secondary');
	});

	it('links the screen behind the figure for admins and owners only', () => {
		const to = { name: 'devices' };

		const tile = (props: Record<string, unknown>) => render(props).get('[data-test-id="stat-tile-mdi:cpu-64-bit"]');

		expect(tile({ to }).attributes('data-to')).toBe(JSON.stringify(to));
		expect(tile({}).element.tagName).toBe('DIV');

		mocks.admin = false;

		expect(tile({ to }).element.tagName).toBe('DIV');
	});
});
