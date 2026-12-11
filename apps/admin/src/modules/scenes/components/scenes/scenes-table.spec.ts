import { afterEach, describe, expect, it, vi } from 'vitest';

import { VueWrapper, flushPromises, mount } from '@vue/test-utils';

import type { IScene } from '../../store/scenes.store.types';

import type { IScenesTableProps } from './scenes-table.types';
import ScenesTable from './scenes-table.vue';

const findForScene = vi.fn();
const countForScene = vi.fn();

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: unknown) => (typeof params === 'undefined' ? key : `${key} ${JSON.stringify(params)}`),
		locale: { value: 'en-US' },
	}),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual('../../../../common');

	return {
		...actual,
		injectStoresManager: () => ({ getStore: () => ({ findForScene, countForScene }) }),
		useSizeClass: () => ({ isTabletPortrait: false }),
	};
});

vi.mock('./scenes-row-actions.vue', () => ({ default: { name: 'ScenesRowActions', template: '<div />' } }));
vi.mock('./scenes-table-column-icon.vue', () => ({ default: { name: 'ScenesTableColumnIcon', template: '<div />' } }));

const scene = (overrides: Partial<IScene>): IScene =>
	({
		id: 'scene-1',
		draft: false,
		primarySpaceId: null,
		category: 'generic',
		name: 'Morning',
		description: null,
		icon: null,
		order: 0,
		enabled: true,
		triggerable: true,
		editable: true,
		lastTriggeredAt: null,
		createdAt: new Date(),
		updatedAt: null,
		...overrides,
	}) as IScene;

describe('ScenesTable', (): void => {
	let wrapper: VueWrapper;

	const items: IScene[] = [
		scene({ id: 'scene-1', name: 'Morning', description: 'Wake up gently', lastTriggeredAt: new Date('2026-03-12T07:00:00Z') }),
		scene({ id: 'scene-2', name: 'Movie night', category: 'entertainment' as IScene['category'] }),
	];

	const createWrapper = (): void => {
		wrapper = mount(ScenesTable, {
			props: {
				items,
				totalRows: items.length,
				filters: {} as IScenesTableProps['filters'],
				filtersActive: false,
				tableHeight: 400,
				loading: false,
				triggering: [],
				sortBy: undefined,
				sortDir: null,
			} as IScenesTableProps,
		});
	};

	afterEach((): void => {
		wrapper.unmount();
		findForScene.mockReset();
		countForScene.mockReset();
	});

	// Canvas: Scene · Space · Actions (count) · Enabled
	it('shows the scene, space, actions and enabled columns, without category and last triggered', async (): Promise<void> => {
		countForScene.mockReturnValue(0);

		createWrapper();
		await flushPromises();

		const labels = wrapper.findAll('th').map((th) => th.text().trim());

		expect(labels).toEqual(expect.arrayContaining(['scenes.fields.scene', 'scenes.fields.space', 'scenes.fields.actions', 'scenes.fields.enabled']));
		expect(labels).not.toContain('scenes.fields.category');
		expect(labels).not.toContain('scenes.fields.lastTriggered');
	});

	it('counts each scene its actions from the per-scene index, without listing them', async (): Promise<void> => {
		countForScene.mockImplementation((id: string) => (id === 'scene-1' ? 3 : 0));

		createWrapper();
		await flushPromises();

		const counts = wrapper.findAll('[data-test-id="scene-actions-count"]').map((cell) => cell.text());

		expect(counts).toEqual(['scenes.texts.actionsCount 3', 'scenes.texts.actionsCount 0']);
		expect(findForScene).not.toHaveBeenCalled();
	});

	it('keeps the description or the category, and the last run, under the name', async (): Promise<void> => {
		countForScene.mockReturnValue(0);

		createWrapper();
		await flushPromises();

		const subLines = wrapper.findAll('[data-test-id="scene-sub-line"]').map((cell) => cell.text());

		expect(subLines[0]).toMatch(/^Wake up gently\s*· scenes\.fields\.lastTriggeredAt \{"time":".+"\}$/);
		expect(subLines[1]).toBe('scenes.categories.entertainment');
	});

	it('wraps the last run onto its own line instead of cutting it when the column is narrow, and gives the full line as the title', async (): Promise<void> => {
		countForScene.mockReturnValue(0);

		createWrapper();
		await flushPromises();

		const subLine = wrapper.findAll('[data-test-id="scene-sub-line"]')[0];
		const lastTriggered = subLine.find('[data-test-id="scene-last-triggered"]');

		// Only the description truncates. The cell clips overflow, so the last run must not keep a fixed width:
		// the line wraps it below the description, and it wraps within itself when even that line is too narrow
		expect(lastTriggered.exists()).toBe(true);
		expect(subLine.classes()).toContain('flex-wrap');
		expect(lastTriggered.classes()).toEqual(expect.arrayContaining(['min-w-0', 'max-w-full', 'break-words']));
		expect(lastTriggered.classes()).not.toContain('shrink-0');
		expect(lastTriggered.classes()).not.toContain('whitespace-nowrap');
		expect(lastTriggered.element.closest('.truncate')).toBeNull();
		expect(subLine.attributes('title')).toMatch(/^Wake up gently · scenes\.fields\.lastTriggeredAt \{"time":".+"\}$/);

		// A scene that never ran has no last-run part
		expect(wrapper.findAll('[data-test-id="scene-sub-line"]')[1].find('[data-test-id="scene-last-triggered"]').exists()).toBe(false);
	});
});
