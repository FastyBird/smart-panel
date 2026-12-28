import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, mount } from '@vue/test-utils';

import { AUTOMATION_NODE_DRAG_MIME, AutomationNodeKind } from '../../automations.constants';
import type { IAutomationNodeType } from '../../store/node-types.store.types';

import type { IAutomationPaletteProps } from './automation-palette.types';
import AutomationPalette from './automation-palette.vue';

const translated: Record<string, string> = {
	'automations.editor.nodeTypes.flow.delay.name': 'Wait a while',
};

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string) => translated[key] ?? key,
		te: (key: string) => key in translated,
	}),
}));

const nodeType = (type: string, kind: AutomationNodeKind, name: string): IAutomationNodeType => ({
	type,
	kind,
	name,
	description: `About ${name}`,
	ports: { inputs: [], outputs: [] },
	configSchema: {},
});

// In the order the backend lists them: by type
const nodeTypes: IAutomationNodeType[] = [
	nodeType('device.property.changed', AutomationNodeKind.trigger, 'Device value changes'),
	nodeType('device.property.compare', AutomationNodeKind.condition, 'Device value is'),
	nodeType('device.property.set', AutomationNodeKind.action, 'Set device value'),
	nodeType('flow.delay', AutomationNodeKind.flow, 'Delay'),
	nodeType('manual.start', AutomationNodeKind.trigger, 'Manual start'),
	nodeType('notification.send', AutomationNodeKind.action, 'Send notification'),
	nodeType('plugin.card', AutomationNodeKind.action, 'A plugin card'),
];

describe('AutomationPalette', (): void => {
	let wrapper: VueWrapper;

	const createWrapper = (props: Partial<IAutomationPaletteProps> = {}): void => {
		wrapper = mount(AutomationPalette, { props: { nodeTypes, ...props } });
	};

	afterEach((): void => {
		wrapper.unmount();
	});

	it('groups the catalogue as When / And / Then / Flow', (): void => {
		createWrapper();

		const groups = wrapper.findAll('[data-test-group]');

		expect(groups.map((group) => group.attributes('data-test-group'))).toEqual(['trigger', 'condition', 'action', 'flow']);
		expect(groups.map((group) => group.find('.automation-palette__label').text())).toEqual([
			'automations.editor.kinds.trigger.label',
			'automations.editor.kinds.condition.label',
			'automations.editor.kinds.action.label',
			'automations.editor.kinds.flow.label',
		]);
		expect(groups.map((group) => group.findAll('[data-test-palette]').map((item) => item.attributes('data-test-palette')))).toEqual([
			['device.property.changed', 'manual.start'],
			['device.property.compare'],
			['plugin.card', 'notification.send', 'device.property.set'],
			['flow.delay'],
		]);
	});

	it('names a card by its translation and falls back to the name the backend gives', (): void => {
		createWrapper();

		expect(wrapper.find('[data-test-palette="flow.delay"]').text()).toBe('Wait a while');
		expect(wrapper.find('[data-test-palette="plugin.card"]').text()).toBe('A plugin card');
		expect(wrapper.find('[data-test-palette="plugin.card"]').attributes('title')).toBe('About A plugin card');
	});

	it('opens When and Then first, and folds a group on its heading', async (): Promise<void> => {
		createWrapper();

		const open = (): (string | undefined)[] =>
			wrapper.findAll('[data-test-id="palette-group"]').map((heading) => heading.attributes('aria-expanded'));

		expect(open()).toEqual(['true', 'false', 'true', 'false']);

		await wrapper.get('[data-test-group="condition"] [data-test-id="palette-group"]').trigger('click');
		await wrapper.get('[data-test-group="trigger"] [data-test-id="palette-group"]').trigger('click');

		expect(open()).toEqual(['false', 'true', 'true', 'false']);
	});

	it('finds blocks by name in every group, open or not', async (): Promise<void> => {
		createWrapper();

		// There before it says anything, or a screen reader would not announce it
		expect(wrapper.get('[role="status"]').text()).toBe('');

		await wrapper.get('input').setValue('wait A');

		expect(wrapper.findAll('[data-test-palette]').map((item) => item.attributes('data-test-palette'))).toEqual(['flow.delay']);
		expect(wrapper.get('[data-test-id="palette-group"]').attributes('aria-expanded')).toBe('true');

		await wrapper.get('input').setValue('nothing like this');

		expect(wrapper.get('[role="status"]').text()).toBe('automations.editor.texts.noMatchingBlocks');
	});

	it('folds a group of results for that search only', async (): Promise<void> => {
		createWrapper();

		const heading = () => wrapper.get('[data-test-group="action"] [data-test-id="palette-group"]');

		await wrapper.get('input').setValue('send');
		await heading().trigger('click');

		expect(heading().attributes('aria-expanded')).toBe('false');

		await wrapper.get('input').setValue('');

		expect(heading().attributes('aria-expanded')).toBe('true');
	});

	it('leaves out a group nothing is offered for and says so when nothing is offered at all', async (): Promise<void> => {
		createWrapper({ nodeTypes: nodeTypes.filter((item) => item.kind !== AutomationNodeKind.flow) });

		expect(wrapper.findAll('[data-test-group]').map((group) => group.attributes('data-test-group'))).toEqual(['trigger', 'condition', 'action']);

		await wrapper.setProps({ nodeTypes: [] });

		expect(wrapper.findAll('[data-test-group]')).toHaveLength(0);
		expect(wrapper.text()).toContain('automations.editor.texts.noNodeTypes');
	});

	it('adds a card on a tap and from the keyboard, because a touch cannot drag', async (): Promise<void> => {
		createWrapper();

		await wrapper.find('[data-test-palette="manual.start"]').trigger('click');
		await wrapper.find('[data-test-palette="flow.delay"]').trigger('keydown', { key: 'Enter' });

		expect(wrapper.emitted('add')).toEqual([['manual.start'], ['flow.delay']]);
	});

	it('carries the type of the card when it is dragged', async (): Promise<void> => {
		createWrapper();

		const dataTransfer = { setData: vi.fn(), effectAllowed: '' };

		await wrapper.find('[data-test-palette="manual.start"]').trigger('dragstart', { dataTransfer });

		expect(wrapper.find('[data-test-palette="manual.start"]').attributes('draggable')).toBe('true');
		expect(dataTransfer.setData).toHaveBeenCalledWith(AUTOMATION_NODE_DRAG_MIME, 'manual.start');
		expect(dataTransfer.effectAllowed).toBe('copy');
		expect(wrapper.emitted('add')).toBeUndefined();
	});

	it('adds and drags nothing while it is disabled', async (): Promise<void> => {
		createWrapper({ disabled: true });

		const dataTransfer = { setData: vi.fn(), effectAllowed: '' };

		await wrapper.find('[data-test-palette="manual.start"]').trigger('click');
		await wrapper.find('[data-test-palette="manual.start"]').trigger('dragstart', { dataTransfer });

		expect(wrapper.emitted('add')).toBeUndefined();
		expect(dataTransfer.setData).not.toHaveBeenCalled();
		expect(wrapper.find('[data-test-palette="manual.start"]').attributes('draggable')).toBe('false');
	});

	describe('on touch', (): void => {
		const pointer = (type: string, x: number, y: number, pointerType = 'touch', pointerId = 1): PointerEvent =>
			Object.assign(new Event(type, { bubbles: true }), { clientX: x, clientY: y, pointerType, pointerId }) as unknown as PointerEvent;

		const item = (): HTMLElement => wrapper.get('[data-test-palette="notification.send"]').element as HTMLElement;

		beforeEach((): void => {
			vi.useFakeTimers();
		});

		afterEach((): void => {
			vi.useRealTimers();
		});

		it('picks a card up with a 400 ms long press and drops it where the finger lifts, without a tap after it', async (): Promise<void> => {
			createWrapper();

			item().dispatchEvent(pointer('pointerdown', 10, 10));
			vi.advanceTimersByTime(399);

			expect(wrapper.emitted('drag-start')).toBeUndefined();

			vi.advanceTimersByTime(1);
			await wrapper.vm.$nextTick();

			expect(wrapper.emitted('drag-start')).toEqual([['notification.send']]);
			expect(document.querySelector('[data-test-id="automation-palette-ghost"]')).not.toBeNull();

			window.dispatchEvent(pointer('pointermove', 300, 200));
			window.dispatchEvent(pointer('pointerup', 320, 240));
			item().click();

			expect(wrapper.emitted('drop')).toEqual([['notification.send', 320, 240]]);
			expect(wrapper.emitted('add')).toBeUndefined();
		});

		it('takes a finger that moves before the long press for a scroll, and a short press for a tap', async (): Promise<void> => {
			createWrapper();

			item().dispatchEvent(pointer('pointerdown', 10, 10));
			window.dispatchEvent(pointer('pointermove', 10, 40));
			vi.advanceTimersByTime(500);

			expect(wrapper.emitted('drag-start')).toBeUndefined();

			window.dispatchEvent(pointer('pointerup', 10, 40));

			item().dispatchEvent(pointer('pointerdown', 10, 10));
			vi.advanceTimersByTime(100);
			window.dispatchEvent(pointer('pointerup', 10, 10));
			item().click();

			expect(wrapper.emitted('drop')).toBeUndefined();
			expect(wrapper.emitted('add')).toEqual([['notification.send']]);
		});

		it('follows only the finger that picked the card up', async (): Promise<void> => {
			createWrapper();

			item().dispatchEvent(pointer('pointerdown', 10, 10, 'touch', 1));
			vi.advanceTimersByTime(400);
			await wrapper.vm.$nextTick();

			// A second finger neither takes the card over nor drops it
			item().dispatchEvent(pointer('pointerdown', 50, 50, 'touch', 2));
			window.dispatchEvent(pointer('pointermove', 500, 500, 'touch', 2));
			window.dispatchEvent(pointer('pointerup', 500, 500, 'touch', 2));

			expect(wrapper.emitted('drop')).toBeUndefined();

			window.dispatchEvent(pointer('pointerup', 120, 80, 'touch', 1));

			expect(wrapper.emitted('drop')).toEqual([['notification.send', 120, 80]]);
		});

		it('leaves a mouse to HTML5 drag', (): void => {
			createWrapper();

			item().dispatchEvent(pointer('pointerdown', 10, 10, 'mouse'));
			vi.advanceTimersByTime(500);

			expect(wrapper.emitted('drag-start')).toBeUndefined();
		});
	});
});
