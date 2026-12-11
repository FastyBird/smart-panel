import { createPinia, setActivePinia } from 'pinia';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EventType } from './scenes.constants';
import { handleScenesSocketEvent } from './scenes.events';
import { useScenesActionsStore } from './store/scenes.actions.store';
import { useScenesStore } from './store/scenes.store';

const client = { GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() };

vi.mock('../../common', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	useBackend: vi.fn(() => ({ client })),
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

const sceneRes = (lastTriggeredAt: string | null = null) => ({
	id: SCENE_ID,
	primary_space_id: null,
	category: 'generic',
	name: 'Morning',
	description: null,
	icon: null,
	order: 0,
	enabled: true,
	triggerable: true,
	editable: true,
	last_triggered_at: lastTriggeredAt,
	created_at: '2026-12-01T10:00:00Z',
	updated_at: null,
	actions: [],
});

describe('Scenes socket events', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		vi.clearAllMocks();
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

	it('stores the actions bundled with a scene another admin created, so the scene action count is right', () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		handleScenesSocketEvent(
			{ event: EventType.SCENE_CREATED, payload: { ...sceneRes(), actions: [actionRes(ACTION_ID), actionRes(OTHER_ACTION_ID, 1)] }, metadata: {} },
			scenesStore,
			actionsStore
		);

		expect(scenesStore.findById(SCENE_ID)).not.toBeNull();
		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([ACTION_ID, OTHER_ACTION_ID]);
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

	it.each([
		['updates', EventType.SCENE_ACTION_UPDATED],
		['deletes', EventType.SCENE_ACTION_DELETED],
	])('keeps it when another admin %s an action after this edit was sent but before its response arrives', async (_, event) => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const emit = (name: string, payload: Record<string, unknown>): void =>
			handleScenesSocketEvent({ event: name, payload, metadata: {} }, scenesStore, actionsStore);

		emit(EventType.SCENE_ACTION_CREATED, actionRes(ACTION_ID, 0, true));

		let respond: (value: unknown) => void = () => undefined;

		client.PATCH.mockReturnValueOnce(
			new Promise((resolve) => {
				respond = resolve;
			})
		);

		const edit = actionsStore.edit({ id: ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', order: 5 } });

		// The server applied this edit, then another admin's change, whose event lands before the edit's response
		emit(event, event === EventType.SCENE_ACTION_DELETED ? { id: ACTION_ID } : actionRes(ACTION_ID, 7, false));

		respond({ data: { data: actionRes(ACTION_ID, 5, true) }, response: { status: 200 } });
		await edit;

		if (event === EventType.SCENE_ACTION_DELETED) {
			expect(actionsStore.findById(ACTION_ID)).toBeNull();
		} else {
			expect(actionsStore.findById(ACTION_ID)).toMatchObject({ order: 7, enabled: false });
		}
	});

	it('keeps a deletion event that lands before the response to the create that made the action', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		let respond: (value: unknown) => void = () => undefined;

		client.POST.mockReturnValueOnce(
			new Promise((resolve) => {
				respond = resolve;
			})
		);

		const add = actionsStore.add({ id: ACTION_ID, sceneId: SCENE_ID, draft: false, data: { type: 'local', order: 0, enabled: true } } as never);

		handleScenesSocketEvent({ event: EventType.SCENE_ACTION_DELETED, payload: { id: ACTION_ID }, metadata: {} }, scenesStore, actionsStore);

		respond({ data: { data: actionRes(ACTION_ID, 0, true) }, response: { status: 201 } });
		await add;

		expect(actionsStore.findById(ACTION_ID)).toBeNull();
	});
	it('drops the cached actions of a scene another admin deletes', () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const emit = (event: string, payload: Record<string, unknown>): void =>
			handleScenesSocketEvent({ event, payload, metadata: {} }, scenesStore, actionsStore);

		emit(EventType.SCENE_ACTION_CREATED, actionRes(ACTION_ID));
		emit(EventType.SCENE_ACTION_CREATED, actionRes(OTHER_ACTION_ID, 1));

		// The backend deletes the actions with their scene and sends only the scene's event
		emit(EventType.SCENE_DELETED, { id: SCENE_ID });

		expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
	});

	it('records a trigger without counting it as an edit, so a rejected edit still rolls back', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		scenesStore.set({
			id: SCENE_ID,
			data: {
				id: SCENE_ID,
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
			} as never,
		});

		let respond: (value: unknown) => void = () => undefined;

		client.PATCH.mockReturnValueOnce(
			new Promise((resolve) => {
				respond = resolve;
			})
		);

		const edit = scenesStore.edit({ id: SCENE_ID, data: { name: 'Unsaved' } });

		handleScenesSocketEvent(
			{ event: EventType.SCENE_TRIGGERED, payload: { id: SCENE_ID, result: { completedAt: '2026-12-09T08:00:00.000Z' } }, metadata: {} },
			scenesStore,
			actionsStore
		);

		expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00.000Z'));

		respond({ data: undefined, error: { message: 'Rejected' }, response: { status: 422 } });

		await expect(edit).rejects.toThrow();

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Morning');
		expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00.000Z'));
	});

	it('takes the trigger time from the server, not this browser clock running ahead, so a newer server time still replaces it', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));

		try {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			client.GET.mockResolvedValueOnce({ data: { data: [sceneRes()] } });
			await scenesStore.fetch();

			handleScenesSocketEvent(
				{ event: EventType.SCENE_TRIGGERED, payload: { id: SCENE_ID, result: { completedAt: '2026-12-09T08:00:00.000Z' } }, metadata: {} },
				scenesStore,
				actionsStore
			);

			expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00.000Z'));

			client.GET.mockResolvedValueOnce({ data: { data: [sceneRes('2026-12-09T09:00:00.000Z')] } });
			await scenesStore.fetch();

			expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T09:00:00.000Z'));
		} finally {
			vi.useRealTimers();
		}
	});

	it('reads the scene back for its trigger time when the event carries none', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		client.GET.mockResolvedValueOnce({ data: { data: [sceneRes()] } });
		await scenesStore.fetch();

		client.GET.mockResolvedValueOnce({ data: { data: sceneRes('2026-12-09T08:00:00.000Z') } });

		handleScenesSocketEvent({ event: EventType.SCENE_TRIGGERED, payload: { id: SCENE_ID, result: {} }, metadata: {} }, scenesStore, actionsStore);

		await vi.waitFor(() => expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00.000Z')));
		expect(client.GET).toHaveBeenCalledTimes(2);
	});

	it('keeps the trigger time of an event that lands before the first list response brings the scene', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		let respond: (value: unknown) => void = () => undefined;

		client.GET.mockReturnValueOnce(
			new Promise((resolve) => {
				respond = resolve;
			})
		);

		const listing = scenesStore.fetch();

		handleScenesSocketEvent(
			{ event: EventType.SCENE_TRIGGERED, payload: { id: SCENE_ID, result: { completedAt: '2026-12-09T08:00:00.000Z' } }, metadata: {} },
			scenesStore,
			actionsStore
		);

		// The list was sent before the trigger and carries the older time
		respond({ data: { data: [sceneRes('2026-12-09T07:00:00.000Z')] } });
		await listing;

		expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00.000Z'));
	});
});
