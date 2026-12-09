import { createPinia, setActivePinia } from 'pinia';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EventType } from './scenes.constants';
import { handleScenesSocketEvent } from './scenes.events';
import { useScenesActionsStore } from './store/scenes.actions.store';
import { useScenesStore } from './store/scenes.store';

vi.mock('../../common', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	useBackend: vi.fn(() => ({ client: { GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() } })),
	useLogger: vi.fn(() => ({ error: vi.fn(), warning: vi.fn(), info: vi.fn(), debug: vi.fn() })),
	useSockets: vi.fn(() => ({ sendCommand: vi.fn() })),
}));

const SCENE_ID = '5f1c2a3b-4d5e-4f60-8a71-9b8c7d6e5f40';
const ACTION_ID = '7b3e4c5d-6f70-4b82-8c93-1d0e9f8a7b62';
const OTHER_ACTION_ID = '8c4f5d6e-7081-4c93-8da4-2e1f0a9b8c73';

const actionRes = (id: string, order = 0, enabled = true) => ({
	id,
	type: 'local',
	configuration: {},
	order,
	enabled,
	scene: SCENE_ID,
	created_at: '2026-12-01T10:00:00Z',
	updated_at: null,
});

describe('Scenes socket events', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
	});

	it('follows actions another admin creates, updates and deletes, so the scene action count stays current', () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const emit = (event: string, payload: Record<string, unknown>): void =>
			handleScenesSocketEvent({ event, payload, metadata: {} }, scenesStore, actionsStore);

		emit(EventType.SCENE_ACTION_CREATED, actionRes(ACTION_ID));
		emit(EventType.SCENE_ACTION_CREATED, actionRes(OTHER_ACTION_ID, 1));

		expect(actionsStore.findForScene(SCENE_ID)).toHaveLength(2);

		emit(EventType.SCENE_ACTION_UPDATED, actionRes(ACTION_ID, 0, false));

		expect(actionsStore.findById(ACTION_ID)?.enabled).toBe(false);

		emit(EventType.SCENE_ACTION_DELETED, { id: OTHER_ACTION_ID });

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([ACTION_ID]);
	});

	it('ignores an action event it cannot read', () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.spyOn(console, 'error').mockImplementation(() => undefined);

		handleScenesSocketEvent({ event: EventType.SCENE_ACTION_CREATED, payload: { id: ACTION_ID }, metadata: {} }, scenesStore, actionsStore);

		expect(actionsStore.findForScene(SCENE_ID)).toHaveLength(0);
		expect(warn).toHaveBeenCalled();
	});
});
