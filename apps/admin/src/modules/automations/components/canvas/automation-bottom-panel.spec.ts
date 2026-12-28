import { afterEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, mount } from '@vue/test-utils';

import type { IAutomationGraphIssue } from '../../store/automations.store.types';

import AutomationBottomPanel from './automation-bottom-panel.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
		te: () => false,
	}),
}));

const issues: IAutomationGraphIssue[] = [{ severity: 'error', code: 'no_trigger', message: 'Nothing starts it.', blocking: true }];

describe('AutomationBottomPanel', (): void => {
	let wrapper: VueWrapper;

	const createWrapper = (props: Partial<{ issues: IAutomationGraphIssue[]; open: boolean; tab: 'problems' | 'runs' }> = {}): void => {
		wrapper = mount(AutomationBottomPanel, {
			props: {
				issues,
				runs: [],
				graph: { version: 1, nodes: [], edges: [] },
				nodeTypes: [],
				open: false,
				tab: 'problems',
				'onUpdate:open': (open: boolean) => wrapper.setProps({ open }),
				'onUpdate:tab': (tab: 'problems' | 'runs') => wrapper.setProps({ tab }),
				...props,
			},
		}) as unknown as VueWrapper;
	};

	afterEach((): void => {
		wrapper.unmount();
	});

	it('counts the problems and the runs while it is closed', (): void => {
		createWrapper();

		expect(wrapper.get('[data-test-id="panel-tab-problems"]').text()).toBe('automations.editor.texts.problemsTab {"count":1}');
		expect(wrapper.get('[data-test-id="panel-tab-runs"]').text()).toBe('automations.editor.texts.runsTab {"count":0}');
		expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false);
	});

	it('opens on the tab picked and closes with its button', async (): Promise<void> => {
		createWrapper();

		await wrapper.get('[data-test-id="panel-tab-problems"]').trigger('click');

		expect(wrapper.findAll('[data-test-issue]')).toHaveLength(1);
		expect(wrapper.find('[data-test-id="reload-runs"]').exists()).toBe(false);

		await wrapper.get('[data-test-id="panel-tab-runs"]').trigger('click');

		expect(wrapper.findAll('[data-test-issue]')).toHaveLength(0);

		await wrapper.get('[data-test-id="reload-runs"]').trigger('click');

		expect(wrapper.emitted('reload')).toHaveLength(1);

		await wrapper.get('[data-test-id="toggle-panel"]').trigger('click');

		expect(wrapper.find('[role="tabpanel"]').exists()).toBe(false);
	});

	it('is one Tab stop, with the arrow keys moving between the tabs', async (): Promise<void> => {
		createWrapper({ open: true });
		document.body.appendChild(wrapper.element);

		const [problems, runs] = [wrapper.get('[data-test-id="panel-tab-problems"]'), wrapper.get('[data-test-id="panel-tab-runs"]')];

		expect([problems.attributes('tabindex'), runs.attributes('tabindex')]).toEqual(['0', '-1']);

		await problems.trigger('keydown', { key: 'ArrowRight' });

		expect([problems.attributes('tabindex'), runs.attributes('tabindex')]).toEqual(['-1', '0']);
		expect(runs.attributes('aria-selected')).toBe('true');
		expect(document.activeElement).toBe(runs.element);

		await runs.trigger('keydown', { key: 'ArrowLeft' });

		expect(document.activeElement).toBe(problems.element);
	});

	it('says so when nothing is wrong', (): void => {
		createWrapper({ issues: [], open: true });

		expect(wrapper.find('[data-test-id="no-problems"]').exists()).toBe(true);
	});
});
