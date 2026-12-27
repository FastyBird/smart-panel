import { createI18n } from 'vue-i18n';

import { describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import enUS from '../../locales/en-US.json';

import type { AppBarProps } from './app-bar.types';
import AppBar from './app-bar.vue';

const i18n = createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': enUS } });

const render = (props: AppBarProps = {}, slots: Record<string, string> = {}) => mount(AppBar, { props, slots, global: { plugins: [i18n] } });

const find = (wrapper: ReturnType<typeof render>, id: string) => wrapper.find(`[data-test-id="app-bar-${id}"]`);

describe('AppBar.vue', () => {
	it('is a 56 px bar in the sidebar colour', () => {
		const wrapper = render({ title: 'Devices' });

		expect(wrapper.classes()).toEqual(expect.arrayContaining(['h-14', 'bg-[var(--fb-sidebar-bg)]']));
	});

	it('shows the title and the subtitle as written, without upper-casing them', () => {
		const wrapper = render({ title: 'Edit device', subtitle: 'Living room lamp' });

		expect(wrapper.find('h1').text()).toBe('Edit device');
		expect(find(wrapper, 'title').text()).toContain('Living room lamp');
		expect(wrapper.html()).not.toContain('uppercase');
	});

	it.each([
		['menu', 'Open menu'],
		['back', 'Back'],
		['close', 'Close'],
	] as const)('labels the %s button', async (left, label) => {
		const wrapper = render({ title: 'Devices', left });

		expect(find(wrapper, 'left').attributes('aria-label')).toBe(label);

		await find(wrapper, 'left').trigger('click');

		expect(wrapper.emitted('left')).toHaveLength(1);
	});

	it('has no left button when none is asked for', () => {
		expect(find(render({ title: 'Filters' }), 'left').exists()).toBe(false);
	});

	it('disables the left button while it has to wait', () => {
		expect(find(render({ title: 'Edit', left: 'close', leftDisabled: true }), 'left').attributes('disabled')).toBeDefined();
	});

	it('shows at most two labelled icon actions', async () => {
		const handler = vi.fn();
		const wrapper = render({
			title: 'Devices',
			actions: [
				{ icon: 'mdi:magnify', label: 'Search', handler },
				{ icon: 'mdi:plus', label: 'Add device', handler },
				{ icon: 'mdi:import', label: 'Import', handler },
			],
		});

		const actions = wrapper.findAll('[data-test-id="app-bar-action"]');

		expect(actions.map((action) => action.attributes('aria-label'))).toEqual(['Search', 'Add device']);

		await actions[1].trigger('click');

		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('draws the light header with the icon of the screen in a drawer, and no icon on a page', () => {
		const drawer = render({ variant: 'drawer', title: 'Edit device', icon: 'mdi:pencil-outline' });

		expect(find(drawer, 'icon').exists()).toBe(true);
		expect(drawer.find('[data-test-id="app-bar"]').classes()).toContain('bg-surface');

		const page = render({ title: 'Edit device', icon: 'mdi:pencil-outline' });

		expect(find(page, 'icon').exists()).toBe(false);
		expect(page.find('[data-test-id="app-bar"]').classes()).not.toContain('bg-surface');
	});

	it('shows one primary button in place of the actions', async () => {
		const handler = vi.fn();
		const wrapper = render({
			title: 'Edit device',
			actions: [{ icon: 'mdi:plus', label: 'Add', handler: vi.fn() }],
			primary: { label: 'Save', handler },
		});

		expect(wrapper.findAll('[data-test-id="app-bar-action"]')).toHaveLength(0);
		expect(find(wrapper, 'primary').text()).toBe('Save');

		await find(wrapper, 'primary').trigger('click');

		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('passes the loading and disabled state of the primary button on', () => {
		const wrapper = render({ title: 'Edit', primary: { label: 'Save', handler: vi.fn(), loading: true, disabled: true } });

		expect(find(wrapper, 'primary').classes()).toContain('is-loading');
		expect(find(wrapper, 'primary').attributes('disabled')).toBeDefined();
	});

	it('opens the menu of an action and runs the chosen entry', async () => {
		const first = vi.fn();
		const second = vi.fn();
		const wrapper = mount(AppBar, {
			props: {
				title: 'Automations',
				actions: [
					{
						icon: 'mdi:plus',
						label: 'Add',
						menu: [
							{ icon: 'mdi:plus', label: 'New automation', handler: first },
							{ icon: 'mdi:file-import-outline', label: 'Import YAML', handler: second },
						],
					},
				],
			},
			global: { plugins: [i18n] },
			attachTo: document.body,
		});

		const action = wrapper.find('[data-test-id="app-bar-action"]');

		expect(action.attributes('aria-label')).toBe('Add');
		expect(action.attributes('aria-haspopup')).toBe('menu');

		await action.trigger('click');
		await flushPromises();

		const items = Array.from(document.body.querySelectorAll<HTMLElement>('[data-test-id="app-bar-action-menu-item"]'));

		expect(items.map((item) => item.textContent?.trim())).toEqual(['New automation', 'Import YAML']);

		items[1].click();
		await flushPromises();

		expect(second).toHaveBeenCalledTimes(1);
		expect(first).not.toHaveBeenCalled();

		wrapper.unmount();
	});

	it('makes a loading action wait and spin its icon', async () => {
		const handler = vi.fn();
		const wrapper = render({ title: 'Overview', actions: [{ icon: 'mdi:refresh', label: 'Refresh', handler, loading: true }] });
		const action = wrapper.find('[data-test-id="app-bar-action"]');

		expect(action.attributes('disabled')).toBeDefined();
		expect(action.attributes('aria-busy')).toBe('true');
		expect(action.find('.animate-spin').exists()).toBe(true);

		await action.trigger('click');

		expect(handler).not.toHaveBeenCalled();
	});

	it('takes a custom title and something at the end', () => {
		const wrapper = render({}, { title: '<span data-test-id="logo" />', end: '<span data-test-id="bell" />' });

		expect(wrapper.find('[data-test-id="logo"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="bell"]').exists()).toBe(true);
	});
});
