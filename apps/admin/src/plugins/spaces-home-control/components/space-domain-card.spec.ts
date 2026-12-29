import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import type { ISpaceDomainCardProps } from './space-domain-card.types';
import SpaceDomainCard from './space-domain-card.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', () => ({
	DomainIcon: { name: 'DomainIcon', props: ['domain'], template: '<span />' },
	StatusTag: { name: 'StatusTag', props: ['status', 'label'], template: '<span>{{ label }}</span>' },
}));

const render = (props: Partial<ISpaceDomainCardProps> = {}) =>
	mount(SpaceDomainCard, {
		props: {
			domain: 'lights',
			title: 'Lighting',
			summary: '3 lights · 2 roles',
			status: { status: 'ok', label: 'On display' },
			rows: [
				{ key: 'main', label: 'Main', devices: ['Ceiling', 'Wall'] },
				{ key: 'accent', label: 'Accent', devices: [] },
			],
			emptyText: 'No lights',
			actionLabel: 'Assign roles',
			...props,
		},
	});

describe('SpaceDomainCard', () => {
	it('lists the devices of each role and says which roles nobody has', () => {
		const wrapper = render();

		expect(wrapper.findComponent({ name: 'DomainIcon' }).props('domain')).toBe('lights');
		expect(wrapper.find('[data-test-id="space-domain-summary"]').text()).toBe('3 lights · 2 roles');
		expect(wrapper.findAll('[data-test-id="space-domain-row"]').map((row) => row.findAll('dt, dd').map((cell) => cell.text()))).toEqual([
			['Main', 'Ceiling, Wall'],
			['Accent', 'spacesHomeControlPlugin.configure.notAssigned'],
		]);
	});

	it('offers the action with the domain in its name', async () => {
		const wrapper = render({ note: '1 without a role', noteWarn: true });
		const action = wrapper.find('[data-test-id="space-domain-action"]');

		expect(action.attributes('aria-label')).toBe('Lighting: Assign roles');
		expect(wrapper.find('[data-test-id="space-domain-note"]').text()).toBe('1 without a role');

		await action.trigger('click');

		expect(wrapper.emitted('action')).toHaveLength(1);
	});

	it('says that a space has nothing for the domain, without an action', () => {
		const wrapper = render({ rows: [], summary: undefined, status: undefined });

		expect(wrapper.find('[data-test-id="space-domain-empty"]').text()).toBe('No lights');
		expect(wrapper.find('[data-test-id="space-domain-action"]').exists()).toBe(false);
	});

	it('offers another try instead of calling a space it could not read empty', async () => {
		const wrapper = render({ rows: [], failed: true });

		expect(wrapper.find('[data-test-id="space-domain-empty"]').exists()).toBe(false);

		await wrapper.find('[data-test-id="space-domain-retry"]').trigger('click');

		expect(wrapper.emitted('retry')).toHaveLength(1);
	});
});
