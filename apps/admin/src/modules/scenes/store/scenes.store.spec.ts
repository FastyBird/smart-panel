import { createPinia, setActivePinia } from 'pinia';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SocketDisconnectedError } from '../../../common';
import { SceneCategory } from '../../../openapi.constants';
import { ScenesApiException, ScenesUnconfirmedException } from '../scenes.exceptions';

import { useScenesActionsStore } from './scenes.actions.store';
import { useScenesStore } from './scenes.store';

const mockBackendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
	PATCH: vi.fn(),
	DELETE: vi.fn(),
};

vi.mock('../../../common', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	useBackend: vi.fn(() => ({ client: mockBackendClient })),
	useLogger: vi.fn(() => ({ error: vi.fn(), warning: vi.fn(), info: vi.fn(), debug: vi.fn() })),
	useSockets: vi.fn(() => ({ sendCommand: (...args: unknown[]) => mockSendCommand(...args) })),
}));

const mockSendCommand = vi.fn();

const SCENE_ID = '5f1c2a3b-4d5e-4f60-8a71-9b8c7d6e5f40';
const GONE_SCENE_ID = '6a2d3b4c-5e6f-4a71-8b82-0c9d8e7f6a51';
const KEPT_ACTION_ID = '7b3e4c5d-6f70-4b82-8c93-1d0e9f8a7b62';
const DELETED_ACTION_ID = '8c4f5d6e-7081-4c93-8da4-2e1f0a9b8c73';
const GONE_SCENE_ACTION_ID = '9d506e7f-8192-4da4-8eb5-3f201b0c9d84';

const actionRes = (id: string, scene: string, order = 0) => ({
	id,
	type: 'local',
	configuration: {},
	order,
	enabled: true,
	scene,
	created_at: '2026-12-01T10:00:00Z',
	updated_at: null,
});

const sceneRes = (id: string, actions: ReturnType<typeof actionRes>[]) => ({
	id,
	primary_space_id: null,
	category: SceneCategory.generic,
	name: 'Morning',
	description: null,
	icon: null,
	order: 0,
	enabled: true,
	triggerable: true,
	editable: true,
	last_triggered_at: null,
	created_at: '2026-12-01T10:00:00Z',
	updated_at: null,
	actions,
});

const deferred = (): { promise: Promise<unknown>; resolve: (value: unknown) => void } => {
	let resolve: (value: unknown) => void = () => {};
	const promise = new Promise<unknown>((r) => (resolve = r));

	return { promise, resolve };
};

// A read-back that does not settle schedules retries: none may fire into a later test
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
	vi.useRealTimers();
});

describe('Scenes store', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		vi.clearAllMocks();
	});

	it('drops cached actions the refetched scene no longer has', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: {
				data: [
					sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]),
					sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID)]),
				],
			},
		});

		await scenesStore.fetch();

		expect(actionsStore.findForScene(SCENE_ID)).toHaveLength(2);

		// Another client deleted an action and a whole scene while this one missed the events
		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)])] },
		});

		await scenesStore.fetch();

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
		expect(actionsStore.findForScene(GONE_SCENE_ID)).toEqual([]);
	});

	it('drops cached actions the single scene response no longer has', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]) },
		});

		await scenesStore.get({ id: SCENE_ID });

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]) },
		});

		await scenesStore.get({ id: SCENE_ID });

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
	});

	it('says that a scene it holds could not be read again, and keeps it', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: sceneRes(SCENE_ID, []) } });

		await scenesStore.get({ id: SCENE_ID });

		mockBackendClient.GET.mockRejectedValueOnce(new Error('Unreachable'));

		await expect(scenesStore.get({ id: SCENE_ID })).rejects.toThrow('Failed to get scene.');
		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Morning');

		// Gone is not the same as unreadable
		mockBackendClient.GET.mockResolvedValueOnce({ error: {}, response: { status: 404 } });

		await expect(scenesStore.get({ id: SCENE_ID })).rejects.toMatchObject({ code: 404 });
	});

	it('drops cached actions the scene actions response no longer has', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)] },
		});

		await actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] },
		});

		await actionsStore.fetch({ sceneId: SCENE_ID });

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
	});

	// The scene request starts, then an action is created (its event lands) and another is removed before the
	// older response arrives: the response must neither drop the new action nor bring back the removed one
	const NEW_ACTION_ID = 'ae617f80-92a3-4eb5-8fc6-40312c1d0e95';

	const changeWhileInFlight = (actionsStore: ReturnType<typeof useScenesActionsStore>): void => {
		actionsStore.onEvent({ id: NEW_ACTION_ID, type: 'local', data: actionRes(NEW_ACTION_ID, SCENE_ID, 2) });
		actionsStore.unset({ id: DELETED_ACTION_ID });
	};

	it('keeps actions changed while the scenes fetch was on its way', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)])] },
		});

		await scenesStore.fetch();

		const response = deferred();

		mockBackendClient.GET.mockReturnValueOnce(response.promise);

		const refetch = scenesStore.fetch();

		changeWhileInFlight(actionsStore);

		response.resolve({
			data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)])] },
		});

		await refetch;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, NEW_ACTION_ID]);
	});

	it('keeps actions changed while the single scene request was on its way', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]) },
		});

		await scenesStore.get({ id: SCENE_ID });

		const response = deferred();

		mockBackendClient.GET.mockReturnValueOnce(response.promise);

		const reget = scenesStore.get({ id: SCENE_ID });

		changeWhileInFlight(actionsStore);

		response.resolve({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]) },
		});

		await reget;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, NEW_ACTION_ID]);
	});

	it('keeps actions changed while the scene actions request was on its way', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)] },
		});

		await actionsStore.fetch({ sceneId: SCENE_ID });

		const response = deferred();

		mockBackendClient.GET.mockReturnValueOnce(response.promise);

		const refetch = actionsStore.fetch({ sceneId: SCENE_ID });

		changeWhileInFlight(actionsStore);

		response.resolve({
			data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)] },
		});

		await refetch;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, NEW_ACTION_ID]);
	});

	it('does not bring back an action that a newer scene actions response dropped', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]) },
		});

		await scenesStore.get({ id: SCENE_ID });

		// The scene request starts, then a newer actions fetch returns without the action deleted meanwhile
		const sceneResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(sceneResponse.promise);

		const reget = scenesStore.get({ id: SCENE_ID });

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });

		await actionsStore.fetch({ sceneId: SCENE_ID });

		sceneResponse.resolve({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]) },
		});

		await reget;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
	});

	it('keeps a delete that is still on its way out of a scenes response that has the action', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const both = { data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)])] } };

		mockBackendClient.GET.mockResolvedValueOnce(both);

		await scenesStore.fetch();

		// The delete starts before the fetch and is still pending when the fetch returns
		const deleteResponse = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(deleteResponse.promise);

		const removing = actionsStore.remove({ id: DELETED_ACTION_ID, sceneId: SCENE_ID });

		mockBackendClient.GET.mockResolvedValueOnce(both);

		await scenesStore.fetch();

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);

		deleteResponse.resolve({ error: undefined, response: { status: 204 } });

		await removing;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
	});

	it('keeps a delete that settled while an older scenes request was on its way', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const both = { data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)])] } };

		mockBackendClient.GET.mockResolvedValueOnce(both);

		await scenesStore.fetch();

		const deleteResponse = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(deleteResponse.promise);

		const removing = actionsStore.remove({ id: DELETED_ACTION_ID, sceneId: SCENE_ID });

		// The fetch starts while the delete is pending, which settles before the fetch's response arrives
		const fetchResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(fetchResponse.promise);

		const refetch = scenesStore.fetch();

		deleteResponse.resolve({ error: undefined, response: { status: 204 } });

		await removing;

		fetchResponse.resolve(both);

		await refetch;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
	});

	it('keeps a create that is still on its way out of a scene actions response without it', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });

		await actionsStore.fetch({ sceneId: SCENE_ID });

		const createResponse = deferred();

		mockBackendClient.POST.mockReturnValueOnce(createResponse.promise);

		const adding = actionsStore.add({ id: NEW_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', configuration: {}, order: 1 } });

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });

		await actionsStore.fetch({ sceneId: SCENE_ID });

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, NEW_ACTION_ID]);

		createResponse.resolve({ data: { data: actionRes(NEW_ACTION_ID, SCENE_ID, 1) }, error: undefined, response: { status: 201 } });

		await adding;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, NEW_ACTION_ID]);
	});

	it('keeps the actions of a scene created while an older scenes fetch was on its way', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)])] } });

		await scenesStore.fetch();

		const fetchResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(fetchResponse.promise);

		const refetch = scenesStore.fetch();

		// The new scene and its action land by event before the older list returns
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID)]) } });

		await scenesStore.get({ id: GONE_SCENE_ID });

		fetchResponse.resolve({ data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)])] } });

		await refetch;

		expect(actionsStore.findForScene(GONE_SCENE_ID).map((action) => action.id)).toEqual([GONE_SCENE_ACTION_ID]);
	});

	it('lets a newer scene actions response drop an action an older scene response just stored', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]) },
		});

		await scenesStore.get({ id: SCENE_ID });

		// Both reads start with nothing written in between; the older one answers first
		const sceneResponse = deferred();
		const actionsResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(sceneResponse.promise);
		const reget = scenesStore.get({ id: SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(actionsResponse.promise);
		const refetch = actionsStore.fetch({ sceneId: SCENE_ID });

		sceneResponse.resolve({
			data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)]) },
		});
		await reget;

		actionsResponse.resolve({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await refetch;

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
	});

	it('lets a newer scene actions response update an action an older scene response just stored', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]) } });

		await scenesStore.get({ id: SCENE_ID });

		const sceneResponse = deferred();
		const actionsResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(sceneResponse.promise);
		const reget = scenesStore.get({ id: SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(actionsResponse.promise);
		const refetch = actionsStore.fetch({ sceneId: SCENE_ID });

		sceneResponse.resolve({ data: { data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]) } });
		await reget;

		actionsResponse.resolve({ data: { data: [{ ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false }] } });
		await refetch;

		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(false);
	});

	it('keeps an unsaved draft action out of reach of a scene actions response', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });

		await actionsStore.fetch({ sceneId: SCENE_ID });

		await actionsStore.add({ id: NEW_ACTION_ID, sceneId: SCENE_ID, draft: true, data: { type: 'local', configuration: {}, order: 1 } });

		// The draft was added before this read started, and the backend never returns it
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });

		await actionsStore.fetch({ sceneId: SCENE_ID });

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, NEW_ACTION_ID]);
	});

	it('lets a newer scene actions response update an action an older single action read just stored', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });

		await actionsStore.fetch({ sceneId: SCENE_ID });

		const actionResponse = deferred();
		const actionsResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(actionResponse.promise);
		const reget = actionsStore.get({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(actionsResponse.promise);
		const refetch = actionsStore.fetch({ sceneId: SCENE_ID });

		// The older read answers first and is applied; the newer list still applies over it
		actionResponse.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 5) }, response: { status: 200 } });
		await reget;

		expect(actionsStore.findById(KEPT_ACTION_ID)?.order).toBe(5);

		actionsResponse.resolve({ data: { data: [{ ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false }] } });
		await refetch;

		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(false);
	});

	it('does not let an older single action read overwrite a newer scene actions response', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });

		await actionsStore.fetch({ sceneId: SCENE_ID });

		const actionResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(actionResponse.promise);
		const reget = actionsStore.get({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [{ ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false }] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		actionResponse.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });
		await reget;

		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(false);
	});

	it('keeps a scene created while an older scenes fetch was on its way', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });

		await scenesStore.fetch();

		const fetchResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(fetchResponse.promise);

		const refetch = scenesStore.fetch();

		// The new scene lands by event before the older list returns
		scenesStore.onEvent({ id: GONE_SCENE_ID, data: sceneRes(GONE_SCENE_ID, []) });

		fetchResponse.resolve({ data: { data: [sceneRes(SCENE_ID, [])] } });

		await refetch;

		expect(scenesStore.findById(GONE_SCENE_ID)).not.toBeNull();
	});

	it('still drops a scene the scenes response no longer has when it was written before the request started', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, []), sceneRes(GONE_SCENE_ID, [])] } });

		await scenesStore.fetch();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });

		await scenesStore.fetch();

		expect(scenesStore.findById(GONE_SCENE_ID)).toBeNull();
	});

	it('drops a scene the scenes response no longer has when its single scene read started before the request', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, []), sceneRes(GONE_SCENE_ID, [])] } });

		await scenesStore.fetch();

		const sceneResponse = deferred();
		const fetchResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(sceneResponse.promise);
		const reget = scenesStore.get({ id: GONE_SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(fetchResponse.promise);
		const refetch = scenesStore.fetch();

		// The older detail read lands first, then the list that no longer has the scene
		sceneResponse.resolve({ data: { data: sceneRes(GONE_SCENE_ID, []) } });
		await reget;

		fetchResponse.resolve({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await refetch;

		expect(scenesStore.findById(GONE_SCENE_ID)).toBeNull();
	});

	it('keeps a scene that a single scene read started after the scenes request returned', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });

		await scenesStore.fetch();

		const fetchResponse = deferred();
		const sceneResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(fetchResponse.promise);
		const refetch = scenesStore.fetch();

		mockBackendClient.GET.mockReturnValueOnce(sceneResponse.promise);
		const reget = scenesStore.get({ id: GONE_SCENE_ID });

		sceneResponse.resolve({ data: { data: sceneRes(GONE_SCENE_ID, []) } });
		await reget;

		fetchResponse.resolve({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await refetch;

		expect(scenesStore.findById(GONE_SCENE_ID)).not.toBeNull();
	});

	it('restores the server version of an action after its update fails', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.PATCH.mockResolvedValueOnce({ data: undefined, error: { message: 'Rejected' }, response: { status: 422 } });
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

		await expect(actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } })).rejects.toThrow(
			'Rejected'
		);

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);
	});

	it('reads an action back after its update request throws instead of keeping the unsaved change', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

		await expect(actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } })).rejects.toThrow(
			'Failed to update scene action.'
		);

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);
		expect(actionsStore.semaphore.updating).toEqual([]);
	});

	it('puts back the previous action when its update request throws and the read back fails too', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await expect(actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } })).rejects.toThrow(
			'Failed to update scene action.'
		);

		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);
	});

	it('drops an action when the read after its failed update finds it gone', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.PATCH.mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });
		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

		await expect(actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } })).rejects.toThrow(
			'Not found'
		);

		expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
	});

	it('drops the optimistic action when its create request throws', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await expect(
			actionsStore.add({
				id: KEPT_ACTION_ID,
				sceneId: SCENE_ID,
				draft: false,
				data: { type: 'local', configuration: {}, order: 0, enabled: true },
			} as never)
		).rejects.toThrow('Failed to create scene action.');

		expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
		expect(actionsStore.semaphore.creating).toEqual([]);
	});

	it('restores an action after its delete fails', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.DELETE.mockResolvedValueOnce({ error: { message: 'Rejected' }, response: { status: 422 } });
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

		await expect(actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID })).rejects.toThrow('Rejected');

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);

		expect(actionsStore.findById(KEPT_ACTION_ID)).not.toBeNull();
	});

	it('does not bring back a scene when its single scene read started before a scenes request that returned first without it', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [sceneRes(SCENE_ID, []), sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID)])] },
		});

		await scenesStore.fetch();

		const sceneResponse = deferred();
		const fetchResponse = deferred();

		mockBackendClient.GET.mockReturnValueOnce(sceneResponse.promise);
		const reget = scenesStore.get({ id: GONE_SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(fetchResponse.promise);
		const refetch = scenesStore.fetch();

		// The newer list lands first and no longer has the scene, then the older detail read
		fetchResponse.resolve({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await refetch;

		sceneResponse.resolve({ data: { data: sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID)]) } });
		await expect(reget).rejects.toMatchObject({ code: 404 });

		expect(scenesStore.findById(GONE_SCENE_ID)).toBeNull();
		expect(actionsStore.findForScene(GONE_SCENE_ID)).toHaveLength(0);
	});

	it('does not bring back an uncached scene when its single scene read started before a scenes request without it', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const sceneResponse = deferred();
		const fetchResponse = deferred();

		// Never cached: the list has nothing of it to drop, so only its snapshot says it is gone
		mockBackendClient.GET.mockReturnValueOnce(sceneResponse.promise);
		const reget = scenesStore.get({ id: GONE_SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(fetchResponse.promise);
		const refetch = scenesStore.fetch();

		fetchResponse.resolve({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await refetch;

		sceneResponse.resolve({ data: { data: sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID)]) } });
		await expect(reget).rejects.toMatchObject({ code: 404 });

		expect(scenesStore.findById(GONE_SCENE_ID)).toBeNull();
		expect(actionsStore.findForScene(GONE_SCENE_ID)).toHaveLength(0);
	});

	it('indexes cached actions by scene, sorted, and keeps the index in step with the cache', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [actionRes(DELETED_ACTION_ID, SCENE_ID, 2), actionRes(KEPT_ACTION_ID, SCENE_ID, 1)] },
		});
		await actionsStore.fetch({ sceneId: SCENE_ID });

		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, DELETED_ACTION_ID]);
		expect(actionsStore.countForScene(SCENE_ID)).toBe(2);
		expect(actionsStore.countForScene(GONE_SCENE_ID)).toBe(0);

		// A caller changing its copy leaves the index alone
		actionsStore.findForScene(SCENE_ID).splice(0);
		expect(actionsStore.countForScene(SCENE_ID)).toBe(2);

		actionsStore.unset({ id: DELETED_ACTION_ID });

		expect(actionsStore.countForScene(SCENE_ID)).toBe(1);
	});

	it('reconciles the actions of the whole scenes list in one pass', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const perScene = vi.spyOn(actionsStore, 'reconcileScene');
		const batched = vi.spyOn(actionsStore, 'reconcileScenes');

		mockBackendClient.GET.mockResolvedValueOnce({
			data: {
				data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 1), actionRes(DELETED_ACTION_ID, SCENE_ID, 0)]), sceneRes(GONE_SCENE_ID, [])],
			},
		});

		await scenesStore.fetch();

		expect(perScene).not.toHaveBeenCalled();
		expect(batched).toHaveBeenCalledTimes(1);
		// Each scene keeps its own actions, in their order
		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([DELETED_ACTION_ID, KEPT_ACTION_ID]);
		expect(actionsStore.findForScene(GONE_SCENE_ID)).toHaveLength(0);
	});

	it('refuses a second edit of an action while the first one reads it back after failing, so neither clears the other', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		const recovery = deferred();

		mockBackendClient.PATCH.mockResolvedValueOnce({ data: undefined, error: { message: 'Rejected' }, response: { status: 422 } });
		mockBackendClient.GET.mockReturnValueOnce(recovery.promise);

		const first = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

		await expect(actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', order: 3 } })).rejects.toThrow(
			'Action is already being updated.'
		);
		expect(mockBackendClient.PATCH).toHaveBeenCalledTimes(1);

		recovery.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

		await expect(first).rejects.toThrow('Rejected');

		// The recovery read still restores the server version, and the action can be edited again
		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);
		expect(actionsStore.semaphore.updating).toEqual([]);
	});

	it('refuses a second removal of an action while the first one reads it back after failing', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		const recovery = deferred();

		mockBackendClient.DELETE.mockResolvedValueOnce({ error: { message: 'Rejected' }, response: { status: 422 } });
		mockBackendClient.GET.mockReturnValueOnce(recovery.promise);

		const first = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

		// The second removal must not start, nor report the action gone without a DELETE, while the read is pending
		await expect(actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID })).rejects.toThrow('Action is already being removed.');
		expect(mockBackendClient.DELETE).toHaveBeenCalledTimes(1);

		recovery.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

		await expect(first).rejects.toThrow('Rejected');

		expect(actionsStore.findById(KEPT_ACTION_ID)).not.toBeNull();
	});

	it('reads an action back with a fresh request after its update fails, not an older read still on its way', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		// A single action read is on its way when the edit starts
		const older = deferred();

		mockBackendClient.GET.mockReturnValueOnce(older.promise);
		const olderRead = actionsStore.get({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

		mockBackendClient.PATCH.mockResolvedValueOnce({ data: undefined, error: { message: 'Rejected' }, response: { status: 422 } });
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

		await expect(actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } })).rejects.toThrow(
			'Rejected'
		);

		// Its own request restored the server version, and the older read changes nothing when it lands
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);

		older.resolve({ data: { data: { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false } }, response: { status: 200 } });
		await olderRead;

		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);
	});

	it('completes an action removal when the read after a failed delete finds it gone', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

		await expect(actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID })).resolves.toBe(true);

		expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
	});

	it.each([
		['deleted by an event', 'delete'],
		['edited locally', 'edit'],
		['updated by an event', 'event'],
	])('does not let a single scene read sent before the scene was %s overwrite it', async (_, change) => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const detail = deferred();

		mockBackendClient.GET.mockReturnValueOnce(detail.promise);
		const read = scenesStore.get({ id: SCENE_ID });

		if (change === 'delete') {
			scenesStore.unset({ id: SCENE_ID });
		} else if (change === 'edit') {
			mockBackendClient.PATCH.mockResolvedValueOnce({ data: { data: { ...sceneRes(SCENE_ID, []), name: 'Evening' } } });
			await scenesStore.edit({ id: SCENE_ID, data: { name: 'Evening' } } as never);
		} else {
			scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Evening' } });
		}

		detail.resolve({ data: { data: sceneRes(SCENE_ID, []) } });

		if (change === 'delete') {
			await expect(read).rejects.toMatchObject({ code: 404 });
			expect(scenesStore.findById(SCENE_ID)).toBeNull();
		} else {
			await expect(read).resolves.toMatchObject({ name: 'Evening' });
			expect(scenesStore.findById(SCENE_ID)?.name).toBe('Evening');
		}
	});

	it('does not let a single scene read overwrite a newer list entry', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const detail = deferred();
		const list = deferred();

		mockBackendClient.GET.mockReturnValueOnce(detail.promise);
		const read = scenesStore.get({ id: SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(list.promise);
		const refetch = scenesStore.fetch();

		list.resolve({ data: { data: [{ ...sceneRes(SCENE_ID, []), name: 'Evening' }] } });
		await refetch;

		detail.resolve({ data: { data: sceneRes(SCENE_ID, []) } });
		await read;

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Evening');
	});

	it('does not let a scenes list sent before an edit or a deletion overwrite or restore the scene', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, []), sceneRes(GONE_SCENE_ID, [])] } });
		await scenesStore.fetch();

		const list = deferred();

		mockBackendClient.GET.mockReturnValueOnce(list.promise);
		const refetch = scenesStore.fetch();

		// While the list is on its way, one scene is renamed and the other deleted by another admin
		scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Evening' } });
		scenesStore.unset({ id: GONE_SCENE_ID });

		list.resolve({ data: { data: [sceneRes(SCENE_ID, []), sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID)])] } });
		const scenes = await refetch;

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Evening');
		expect(scenesStore.findById(GONE_SCENE_ID)).toBeNull();
		expect(actionsStore.findForScene(GONE_SCENE_ID)).toHaveLength(0);
		expect(scenes.map((scene) => scene.id)).toEqual([SCENE_ID]);
	});

	it('reports a scene that is already being removed as not removed by a bulk removal', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = scenesStore.remove({ id: SCENE_ID });

		await expect(scenesStore.bulkRemove({ ids: [SCENE_ID] })).resolves.toEqual({
			succeeded: [],
			failed: [{ id: SCENE_ID, reason: 'Scene is already being removed.' }],
		});
		expect(mockBackendClient.POST).not.toHaveBeenCalled();

		await expect(scenesStore.remove({ id: SCENE_ID })).rejects.toThrow('Scene is already being removed.');

		del.resolve({ error: undefined, response: { status: 204 } });
		await removal;

		expect(scenesStore.findById(SCENE_ID)).toBeNull();
		expect(scenesStore.semaphore.deleting).toEqual([]);
	});

	it('refuses a second edit of a scene, its removal and a bulk update while its first edit is pending', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const first = scenesStore.edit({ id: SCENE_ID, data: { name: 'Evening' } } as never);

		await expect(scenesStore.edit({ id: SCENE_ID, data: { name: 'Night' } } as never)).rejects.toThrow('Scene is already being updated.');
		await expect(scenesStore.remove({ id: SCENE_ID })).rejects.toThrow('Scene is already being updated.');
		await expect(scenesStore.bulkSetEnabled({ ids: [SCENE_ID], enabled: false })).resolves.toEqual({
			succeeded: [],
			failed: [{ id: SCENE_ID, reason: 'Scene is already being updated.' }],
		});
		expect(mockBackendClient.PATCH).toHaveBeenCalledTimes(1);
		expect(mockBackendClient.DELETE).not.toHaveBeenCalled();
		expect(mockBackendClient.POST).not.toHaveBeenCalled();

		// The edit fails: it rolls back to the server version, never to another edit's unsaved change
		patch.resolve({ data: undefined, error: { message: 'Rejected' } });

		await expect(first).rejects.toThrow('Failed to update scene.');
		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Morning');
	});

	it('refuses to remove an action while its edit is pending, and to edit or save it while its removal is pending', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

		await expect(actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID })).rejects.toThrow('Action is already being updated.');
		expect(mockBackendClient.DELETE).not.toHaveBeenCalled();

		patch.resolve({ data: { data: { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false } }, response: { status: 200 } });
		await edit;

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

		await expect(actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', order: 3 } })).rejects.toThrow(
			'Action is already being removed.'
		);
		await expect(actionsStore.save({ id: KEPT_ACTION_ID, sceneId: SCENE_ID } as never)).rejects.toThrow('Action is already being removed.');
		expect(mockBackendClient.PATCH).toHaveBeenCalledTimes(1);
		expect(mockBackendClient.POST).not.toHaveBeenCalled();

		// The DELETE fails and its read back fails too: the record it took, the saved edit, comes back
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		del.resolve({ error: { message: 'Rejected' }, response: { status: 422 } });

		await expect(removal).rejects.toThrow('Rejected');
		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(false);
	});

	it('keeps a scene an event recreated while its delete was on its way', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = scenesStore.remove({ id: SCENE_ID });

		scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Recreated' } });

		// The read back finds the recreated scene
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: { ...sceneRes(SCENE_ID, []), name: 'Recreated' } }, response: { status: 200 } });

		del.resolve({ error: undefined, response: { status: 204 } });
		await removal;

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Recreated');
	});

	it('keeps a scene an event recreated while its bulk removal was on its way', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const bulk = deferred();

		mockBackendClient.POST.mockReturnValueOnce(bulk.promise);
		const removal = scenesStore.bulkRemove({ ids: [SCENE_ID] });

		scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Recreated' } });

		// The read back finds the recreated scene
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [{ ...sceneRes(SCENE_ID, []), name: 'Recreated' }] }, response: { status: 200 } });

		bulk.resolve({ data: { data: { succeeded: [SCENE_ID], failed: [] } }, error: undefined });

		await expect(removal).resolves.toEqual({ succeeded: [SCENE_ID], failed: [] });
		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Recreated');
	});

	it('removes a scene named twice in a bulk removal once and frees its lock', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockBackendClient.POST.mockResolvedValueOnce({ data: { data: { succeeded: [SCENE_ID], failed: [] } }, error: undefined });

		await expect(scenesStore.bulkRemove({ ids: [SCENE_ID, SCENE_ID] })).resolves.toEqual({ succeeded: [SCENE_ID], failed: [] });
		expect(mockBackendClient.POST.mock.calls[0][1]).toEqual({ body: { data: { ids: [SCENE_ID] } } });
		expect(scenesStore.findById(SCENE_ID)).toBeNull();

		// Loaded again, the scene is free for another removal
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockBackendClient.DELETE.mockResolvedValueOnce({ error: undefined, response: { status: 204 } });

		await expect(scenesStore.remove({ id: SCENE_ID })).resolves.toBeUndefined();
		expect(scenesStore.findById(SCENE_ID)).toBeNull();
	});

	it('updates a scene named twice in a bulk update once and frees its lock', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockBackendClient.POST.mockResolvedValueOnce({ data: { data: { succeeded: [SCENE_ID], failed: [] } }, error: undefined });

		await expect(scenesStore.bulkSetEnabled({ ids: [SCENE_ID, SCENE_ID], enabled: false })).resolves.toEqual({
			succeeded: [SCENE_ID],
			failed: [],
		});
		expect(mockBackendClient.POST.mock.calls[0][1]).toEqual({ body: { data: { ids: [SCENE_ID], enabled: false } } });
		expect(scenesStore.findById(SCENE_ID)?.enabled).toBe(false);

		mockBackendClient.DELETE.mockResolvedValueOnce({ error: undefined, response: { status: 204 } });

		await expect(scenesStore.remove({ id: SCENE_ID })).resolves.toBeUndefined();
		expect(scenesStore.findById(SCENE_ID)).toBeNull();
	});

	it('keeps an action an event recreated while its delete was on its way', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

		actionsStore.onEvent({ id: KEPT_ACTION_ID, type: 'local', data: { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false } });

		// The read back finds the recreated action
		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false } },
			response: { status: 200 },
		});

		del.resolve({ error: undefined, response: { status: 204 } });

		await expect(removal).resolves.toBe(true);
		expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(false);
	});

	const notFound = { data: undefined, error: { message: 'Not found' }, response: { status: 404 } };

	it('drops a scene an event renamed while its delete was on its way once the read back finds it gone', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = scenesStore.remove({ id: SCENE_ID });

		// Renamed by another admin before the server deleted it; the deletion event has not arrived
		scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Renamed' } });

		mockBackendClient.GET.mockResolvedValueOnce(notFound);

		del.resolve({ error: undefined, response: { status: 204 } });
		await removal;

		expect(scenesStore.findById(SCENE_ID)).toBeNull();
	});

	it('retries the read back of a confirmed deletion when it fails, and drops the scene once it finds it gone', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		vi.useFakeTimers();

		try {
			const del = deferred();

			mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
			const removal = scenesStore.remove({ id: SCENE_ID });

			scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Renamed' } });

			// The first read back fails: the confirmed deletion stays pending instead of keeping the scene for good
			mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'Unavailable' }, response: { status: 503 } });
			mockBackendClient.GET.mockResolvedValueOnce(notFound);

			del.resolve({ error: undefined, response: { status: 204 } });
			await removal;

			expect(scenesStore.findById(SCENE_ID)?.name).toBe('Renamed');

			await vi.advanceTimersByTimeAsync(2000);

			expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
			expect(scenesStore.findById(SCENE_ID)).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('waits as long as a throttled read back asks before reading the scene again', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		vi.useFakeTimers();

		try {
			const del = deferred();

			mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
			const removal = scenesStore.remove({ id: SCENE_ID });

			scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Renamed' } });

			// The detail read limit is used up: the backend asks to wait 20 seconds
			mockBackendClient.GET.mockResolvedValueOnce({
				data: undefined,
				error: { message: 'Too Many Requests' },
				response: { status: 429, headers: new Headers({ 'Retry-After': '20' }) },
			});
			mockBackendClient.GET.mockResolvedValueOnce(notFound);

			del.resolve({ error: undefined, response: { status: 204 } });
			await removal;

			await vi.advanceTimersByTimeAsync(19_999);

			expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
			expect(scenesStore.findById(SCENE_ID)?.name).toBe('Renamed');

			await vi.advanceTimersByTimeAsync(1);

			expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
			expect(scenesStore.findById(SCENE_ID)).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('reads a scene back when an event blocked its confirmed bulk disable, keeping both the rename and the change', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const bulk = deferred();

		mockBackendClient.POST.mockReturnValueOnce(bulk.promise);
		const update = scenesStore.bulkSetEnabled({ ids: [SCENE_ID], enabled: false });

		// Renamed by another admin before the server disabled it: the event still says enabled
		scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Renamed' } });

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [{ ...sceneRes(SCENE_ID, []), name: 'Renamed', enabled: false }] }, response: { status: 200 } });

		bulk.resolve({ data: { data: { succeeded: [SCENE_ID], failed: [] } }, error: undefined });

		await expect(update).resolves.toEqual({ succeeded: [SCENE_ID], failed: [] });

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(scenesStore.findById(SCENE_ID)).toMatchObject({ name: 'Renamed', enabled: false });
		expect(scenesStore.semaphore.updating).toEqual([]);
	});

	it('drops a scene an event renamed while its bulk removal was on its way once the read back finds it gone', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const bulk = deferred();

		mockBackendClient.POST.mockReturnValueOnce(bulk.promise);
		const removal = scenesStore.bulkRemove({ ids: [SCENE_ID] });

		scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Renamed' } });

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] }, response: { status: 200 } });

		bulk.resolve({ data: { data: { succeeded: [SCENE_ID], failed: [] } }, error: undefined });

		await expect(removal).resolves.toEqual({ succeeded: [SCENE_ID], failed: [] });
		expect(scenesStore.findById(SCENE_ID)).toBeNull();

		// Its lock is free again
		expect(scenesStore.semaphore.deleting).toEqual([]);
	});

	it('drops an action an event edited while its delete was on its way once the read back finds it gone', async () => {
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

		actionsStore.onEvent({ id: KEPT_ACTION_ID, type: 'local', data: { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false } });

		mockBackendClient.GET.mockResolvedValueOnce(notFound);

		del.resolve({ error: undefined, response: { status: 204 } });

		await expect(removal).resolves.toBe(true);
		expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
	});

	it('keeps the cache unchanged when one scene of a list cannot be read', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, []), sceneRes(GONE_SCENE_ID, [])] } });
		await scenesStore.fetch();

		// The first scene is renamed, the second one is broken
		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [{ ...sceneRes(SCENE_ID, []), name: 'Renamed' }, { ...sceneRes(GONE_SCENE_ID, []), category: 'not-a-category' }] },
		});

		await expect(scenesStore.fetch()).rejects.toThrow();

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Morning');
		expect(scenesStore.findById(GONE_SCENE_ID)).not.toBeNull();
	});

	it('applies a list whose scene has an action without an ID, and keeps the cached actions of that scene', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: {
				data: [
					sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID)]),
					sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID)]),
				],
			},
		});
		await scenesStore.fetch();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [{ ...sceneRes(SCENE_ID, [null as never]), name: 'Evening' }] } });

		await expect(scenesStore.fetch()).resolves.toHaveLength(1);

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Evening');
		expect(actionsStore.findById(KEPT_ACTION_ID)).not.toBeNull();

		// The rest of the list is applied too
		expect(scenesStore.findById(GONE_SCENE_ID)).toBeNull();
		expect(actionsStore.findById(GONE_SCENE_ACTION_ID)).toBeNull();
	});

	it('refuses to add a scene whose data names another ID', async () => {
		const scenesStore = useScenesStore();

		await expect(
			scenesStore.add({ id: SCENE_ID, draft: false, data: { id: GONE_SCENE_ID, name: 'Morning', category: SceneCategory.generic } })
		).rejects.toThrow();

		expect(scenesStore.findById(SCENE_ID)).toBeNull();
		expect(scenesStore.findById(GONE_SCENE_ID)).toBeNull();
		expect(mockBackendClient.POST).not.toHaveBeenCalled();
	});

	it('rolls back a rejected edit although the scene was triggered while it was pending, keeping the trigger time', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = scenesStore.edit({ id: SCENE_ID, data: { name: 'Unsaved' } });

		const triggeredAt = new Date('2026-12-09T08:00:00Z');

		scenesStore.markTriggered({ id: SCENE_ID, at: triggeredAt });

		patch.resolve({ data: undefined, error: { message: 'Rejected' }, response: { status: 422 } });

		await expect(edit).rejects.toThrow();

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Morning');
		expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(triggeredAt);
	});

	it('reads a scene back after its edit when a list refused meanwhile no longer had it, and drops it once found gone', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = scenesStore.edit({ id: SCENE_ID, data: { name: 'Evening' } } as never);

		// Deleted elsewhere after the edit committed; the list is refused while the edit is pending and its event is missed
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] } });
		await scenesStore.fetch();

		expect(scenesStore.findById(SCENE_ID)).not.toBeNull();

		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, response: { status: 404 } });
		patch.resolve({ data: { data: { ...sceneRes(SCENE_ID, []), name: 'Evening' } }, response: { status: 200 } });
		await edit;

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
		expect(scenesStore.findById(SCENE_ID)).toBeNull();
	});

	it('reads a scene back after its rejected edit when a list refused meanwhile no longer had it', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = scenesStore.edit({ id: SCENE_ID, data: { name: 'Evening' } } as never);

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] } });
		await scenesStore.fetch();

		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, response: { status: 404 } });
		patch.resolve({ data: undefined, error: { message: 'Rejected' }, response: { status: 422 } });

		await expect(edit).rejects.toThrow('Failed to update scene.');
		expect(scenesStore.findById(SCENE_ID)).toBeNull();
	});

	it('reads a scene back after its rejected edit when an event arrived while the list that no longer had it was read', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const patch = deferred();
		const list = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = scenesStore.edit({ id: SCENE_ID, data: { name: 'Evening' } } as never);

		mockBackendClient.GET.mockReturnValueOnce(list.promise);
		const fetching = scenesStore.fetch();

		// Renamed, then deleted, elsewhere: the list tells of the deletion, whose event is missed
		scenesStore.onEvent({ id: SCENE_ID, data: { ...sceneRes(SCENE_ID, []), name: 'Renamed' } });
		list.resolve({ data: { data: [] } });
		await fetching;

		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, response: { status: 404 } });
		patch.resolve({ data: undefined, error: { message: 'Rejected' }, response: { status: 422 } });

		await expect(edit).rejects.toThrow('Failed to update scene.');
		expect(scenesStore.findById(SCENE_ID)).toBeNull();
	});

	it('reads the scenes of a bulk removal back one by one, paced, when every list read fails', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, []), sceneRes(GONE_SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockBackendClient.POST.mockRejectedValueOnce(new Error('Network error'));
		mockBackendClient.GET.mockImplementation((path: string) =>
			path.endsWith('/scenes') ? Promise.reject(new Error('503')) : Promise.resolve({ data: undefined, response: { status: 404 } })
		);

		try {
			await expect(scenesStore.bulkRemove({ ids: [SCENE_ID, GONE_SCENE_ID] })).rejects.toThrow('Failed to remove scenes.');

			// The list is read four times in all, then each scene on its own, two seconds apart
			await vi.advanceTimersByTimeAsync(7000);

			const detailReads = (): number => mockBackendClient.GET.mock.calls.filter(([path]) => !String(path).endsWith('/scenes')).length;

			expect(mockBackendClient.GET.mock.calls.filter(([path]) => String(path).endsWith('/scenes'))).toHaveLength(5);
			expect(detailReads()).toBe(1);

			await vi.advanceTimersByTimeAsync(2000);

			expect(detailReads()).toBe(2);
			expect(scenesStore.findAll()).toEqual([]);
		} finally {
			mockBackendClient.GET.mockReset();
		}
	});

	it('drops the actions of a scene a newer list confirms gone, so a late update response does not bring one back', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)])] } });
		await scenesStore.fetch();

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

		// The scene, and with it the action, was deleted elsewhere; the newer list no longer has it
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] } });
		await scenesStore.fetch();

		expect(scenesStore.findById(SCENE_ID)).toBeNull();
		expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();

		// The update had committed before the deletion; its response arrives last
		patch.resolve({ data: { data: { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false } }, response: { status: 200 } });
		await edit;

		expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
	});

	it('drops only the draft, not the scene\'s other actions, when saving it returns another ID', async () => {
		const actionsStore = useScenesActionsStore();
		const DRAFT_ACTION_ID = 'bf728091-a3b4-4fc6-90d7-51423e2d1fa6';
		const SAVED_ACTION_ID = 'c0839102-b4c5-4ad7-81e8-625340f3a0b7';

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] } });
		await actionsStore.fetch({ sceneId: SCENE_ID });

		await actionsStore.add({ id: DRAFT_ACTION_ID, sceneId: SCENE_ID, draft: true, data: { type: 'local', configuration: {}, order: 1 } });

		const post = deferred();

		mockBackendClient.POST.mockReturnValueOnce(post.promise);
		const saving = actionsStore.save({ id: DRAFT_ACTION_ID, sceneId: SCENE_ID });

		// The created event of the saved action lands before the POST response
		actionsStore.onEvent({ id: SAVED_ACTION_ID, type: 'local', data: actionRes(SAVED_ACTION_ID, SCENE_ID, 1) });

		post.resolve({ data: { data: actionRes(SAVED_ACTION_ID, SCENE_ID, 1) }, error: undefined, response: { status: 201 } });
		await saving;

		expect(actionsStore.findById(DRAFT_ACTION_ID)).toBeNull();
		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID, SAVED_ACTION_ID]);
	});

	it('drops the actions of a scene its confirmed removal deleted, and an older action read cannot bring one back', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)])] } });
		await scenesStore.fetch();

		// A read of the scene's actions, sent before the deletion, is still on its way
		const list = deferred();

		mockBackendClient.GET.mockReturnValueOnce(list.promise);
		const listing = actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.DELETE.mockResolvedValueOnce({ error: undefined, response: { status: 204 } });
		await scenesStore.remove({ id: SCENE_ID });

		expect(scenesStore.findById(SCENE_ID)).toBeNull();
		expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);

		list.resolve({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(NEW_ACTION_ID, SCENE_ID, 1)] }, response: { status: 200 } });
		await listing;

		expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
	});

	it('drops the actions of each scene its confirmed bulk removal deleted', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: {
				data: [
					sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]),
					sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID, 0)]),
				],
			},
		});
		await scenesStore.fetch();

		mockBackendClient.POST.mockResolvedValueOnce({ data: { data: { succeeded: [SCENE_ID, GONE_SCENE_ID], failed: [] } }, error: undefined });

		await scenesStore.bulkRemove({ ids: [SCENE_ID, GONE_SCENE_ID] });

		expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
		expect(actionsStore.findForScene(GONE_SCENE_ID)).toEqual([]);
	});

	it('drops the actions of every scene a bulk removal or a list omission deleted in one pass, not one per scene', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		const seedScenes = async (): Promise<void> => {
			mockBackendClient.GET.mockResolvedValueOnce({
				data: {
					data: [
						sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]),
						sceneRes(GONE_SCENE_ID, [actionRes(GONE_SCENE_ACTION_ID, GONE_SCENE_ID, 0)]),
					],
				},
			});
			await scenesStore.fetch();
		};

		const perScene = vi.spyOn(actionsStore, 'unset');
		const batched = vi.spyOn(actionsStore, 'unsetForScenes');

		await seedScenes();

		mockBackendClient.POST.mockResolvedValueOnce({ data: { data: { succeeded: [SCENE_ID, GONE_SCENE_ID], failed: [] } }, error: undefined });
		await scenesStore.bulkRemove({ ids: [SCENE_ID, GONE_SCENE_ID] });

		expect(batched).toHaveBeenCalledTimes(1);
		expect(batched).toHaveBeenLastCalledWith([SCENE_ID, GONE_SCENE_ID]);

		await seedScenes();

		// A newer list no longer has either scene
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] } });
		await scenesStore.fetch();

		expect(batched).toHaveBeenCalledTimes(2);
		expect(batched).toHaveBeenLastCalledWith([SCENE_ID, GONE_SCENE_ID]);
		expect(perScene).not.toHaveBeenCalled();
		expect(actionsStore.findAll()).toEqual([]);
	});

	it('does not let an older action list or single action read insert an uncached action of a deleted scene', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const list = deferred();
		const single = deferred();

		mockBackendClient.GET.mockReturnValueOnce(list.promise);
		const listing = actionsStore.fetch({ sceneId: SCENE_ID });

		mockBackendClient.GET.mockReturnValueOnce(single.promise);
		const reading = actionsStore.get({ id: NEW_ACTION_ID, sceneId: SCENE_ID });

		// The scene deleted event lands while both reads are on their way
		scenesStore.unset({ id: SCENE_ID });

		list.resolve({ data: { data: [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)] }, response: { status: 200 } });
		single.resolve({ data: { data: actionRes(NEW_ACTION_ID, SCENE_ID, 1) }, response: { status: 200 } });

		await listing;
		await expect(reading).rejects.toMatchObject({ code: 404 });

		expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
		expect(actionsStore.findById(NEW_ACTION_ID)).toBeNull();
	});

	describe('an action write whose scene is dropped while it is on its way', () => {
		const SERVER_ACTION_ID = 'd194a213-c5d6-4be8-92f9-736451a4b1c8';

		const loadScene = async (actions: ReturnType<typeof actionRes>[]): Promise<void> => {
			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, actions)] } });
			await useScenesStore().fetch();
		};

		it('does not insert a created action the server gave another ID', async () => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([]);

			const post = deferred();

			mockBackendClient.POST.mockReturnValueOnce(post.promise);
			const creating = actionsStore.add({
				id: NEW_ACTION_ID,
				sceneId: SCENE_ID,
				draft: false,
				data: { type: 'local', configuration: {}, order: 0 },
			});

			scenesStore.unset({ id: SCENE_ID });

			post.resolve({ data: { data: actionRes(SERVER_ACTION_ID, SCENE_ID, 0) }, error: undefined, response: { status: 201 } });
			await creating;

			expect(actionsStore.findById(NEW_ACTION_ID)).toBeNull();
			expect(actionsStore.findById(SERVER_ACTION_ID)).toBeNull();
			expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
		});

		it('does not insert a saved draft the server gave another ID', async () => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([]);

			await actionsStore.add({ id: NEW_ACTION_ID, sceneId: SCENE_ID, draft: true, data: { type: 'local', configuration: {}, order: 0 } });

			const post = deferred();

			mockBackendClient.POST.mockReturnValueOnce(post.promise);
			const saving = actionsStore.save({ id: NEW_ACTION_ID, sceneId: SCENE_ID });

			scenesStore.unset({ id: SCENE_ID });

			post.resolve({ data: { data: actionRes(SERVER_ACTION_ID, SCENE_ID, 0) }, error: undefined, response: { status: 201 } });
			await saving;

			expect(actionsStore.findById(NEW_ACTION_ID)).toBeNull();
			expect(actionsStore.findById(SERVER_ACTION_ID)).toBeNull();
			expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
		});

		it('does not bring a failed edit back from its recovery read', async () => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const patch = deferred();

			mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
			const editing = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

			scenesStore.unset({ id: SCENE_ID });

			// The recovery read still finds the action: the server had not removed it yet when the read was served
			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });
			patch.resolve({ data: undefined, error: { message: 'Failed' }, response: { status: 500 } });

			await expect(editing).rejects.toThrow();

			expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
			expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
		});

		it('does not put back a failed removal, and reports the action gone', async () => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const del = deferred();

			mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
			const removing = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

			scenesStore.unset({ id: SCENE_ID });

			del.resolve({ error: { message: 'Failed' }, response: { status: 500 } });

			await expect(removing).resolves.toBe(true);

			expect(actionsStore.findById(KEPT_ACTION_ID)).toBeNull();
			expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
		});
	});

	describe('an action write overtaken by a newer event or scene snapshot', () => {
		const SERVER_ACTION_ID = 'e2a5b324-d6e7-4cf9-a30a-847562b5c2d9';

		const loadScene = async (actions: ReturnType<typeof actionRes>[]): Promise<void> => {
			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, actions)] } });
			await useScenesStore().fetch();
		};

		it('keeps a temporary action an event wrote while its create was on its way, though the server gave another ID', async () => {
			const actionsStore = useScenesActionsStore();

			await loadScene([]);

			const post = deferred();

			mockBackendClient.POST.mockReturnValueOnce(post.promise);
			const creating = actionsStore.add({
				id: NEW_ACTION_ID,
				sceneId: SCENE_ID,
				draft: false,
				data: { type: 'local', configuration: {}, order: 0 },
			});

			actionsStore.onEvent({ id: NEW_ACTION_ID, type: 'local', data: { ...actionRes(NEW_ACTION_ID, SCENE_ID, 0), enabled: false } });

			post.resolve({ data: { data: actionRes(SERVER_ACTION_ID, SCENE_ID, 1) }, error: undefined, response: { status: 201 } });
			await creating;

			expect(actionsStore.findById(NEW_ACTION_ID)?.enabled).toBe(false);
			expect(actionsStore.findById(SERVER_ACTION_ID)).not.toBeNull();
		});

		it('keeps a draft an event wrote while its save was on its way, though the server gave another ID', async () => {
			const actionsStore = useScenesActionsStore();

			await loadScene([]);

			await actionsStore.add({ id: NEW_ACTION_ID, sceneId: SCENE_ID, draft: true, data: { type: 'local', configuration: {}, order: 0 } });

			const post = deferred();

			mockBackendClient.POST.mockReturnValueOnce(post.promise);
			const saving = actionsStore.save({ id: NEW_ACTION_ID, sceneId: SCENE_ID });

			actionsStore.onEvent({ id: NEW_ACTION_ID, type: 'local', data: { ...actionRes(NEW_ACTION_ID, SCENE_ID, 0), enabled: false } });

			post.resolve({ data: { data: actionRes(SERVER_ACTION_ID, SCENE_ID, 1) }, error: undefined, response: { status: 201 } });
			await saving;

			expect(actionsStore.findById(NEW_ACTION_ID)?.enabled).toBe(false);
			expect(actionsStore.findById(SERVER_ACTION_ID)).not.toBeNull();
		});

		it('does not drop an action on an older 404 once a newer scene snapshot lists it as unreadable', async () => {
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const recovery = deferred();

			mockBackendClient.DELETE.mockResolvedValueOnce({ error: { message: 'Failed' }, response: { status: 500 } });
			mockBackendClient.GET.mockReturnValueOnce(recovery.promise);

			const removing = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

			await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

			// A snapshot sent after the recovery read still has the action, though it could not read it
			actionsStore.reconcileScene(SCENE_ID, [], actionsStore.changeMark(), [KEPT_ACTION_ID]);

			recovery.resolve({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

			await expect(removing).rejects.toThrow();

			expect(actionsStore.findById(KEPT_ACTION_ID)).not.toBeNull();
		});

		it('rolls a failed edit back when a newer scene snapshot overtakes its recovery read', async () => {
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const recovery = deferred();

			mockBackendClient.PATCH.mockResolvedValueOnce({ data: undefined, error: { message: 'Failed' }, response: { status: 500 } });
			mockBackendClient.GET.mockReturnValueOnce(recovery.promise);

			const editing = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

			await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

			// A snapshot sent after the recovery read lists the action as unreadable: it keeps the cached action
			actionsStore.reconcileScene(SCENE_ID, [], actionsStore.changeMark(), [KEPT_ACTION_ID]);

			recovery.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

			await expect(editing).rejects.toThrow();

			expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);
		});

		it('rolls a failed edit back when a snapshot holds its action as unreadable while the edit is on its way', async () => {
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const patch = deferred();

			mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);

			const editing = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

			// The snapshot has no value the store can read, so it says nothing about the edit
			actionsStore.reconcileScene(SCENE_ID, [], actionsStore.changeMark(), [KEPT_ACTION_ID]);

			mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));
			patch.resolve({ data: undefined, error: { message: 'Failed' }, response: { status: 500 } });

			await expect(editing).rejects.toThrow();

			// Not the unsaved value the server refused
			expect(actionsStore.findById(KEPT_ACTION_ID)?.enabled).toBe(true);
		});

		it('orders an action a snapshot holds as unreadable like the others it returned', async () => {
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const mark = actionsStore.changeMark();

			// The scene list returns the action in a form the store cannot read
			mockBackendClient.GET.mockResolvedValueOnce({
				data: { data: [sceneRes(SCENE_ID, [{ ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), order: 'first' } as never])] },
				response: { status: 200 },
			});

			await useScenesStore().fetch();

			expect(actionsStore.findById(KEPT_ACTION_ID)).not.toBeNull();
			expect(actionsStore.changedSince(KEPT_ACTION_ID, mark)).toBe(true);
		});

		it('does not put an action whose removal failed into a scene recreated under the same ID meanwhile', async () => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const del = deferred();

			mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
			const removing = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

			// The scene goes, and comes back with no actions
			scenesStore.unset({ id: SCENE_ID });
			scenesStore.onEvent({ id: SCENE_ID, data: sceneRes(SCENE_ID, []), withActions: true });

			mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));
			del.resolve({ error: { message: 'Failed' }, response: { status: 500 } });
			await removing.catch(() => undefined);

			expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);

			// A write started after the scene came back belongs to it
			mockBackendClient.GET.mockReset();
			mockBackendClient.POST.mockResolvedValueOnce({ data: { data: actionRes(NEW_ACTION_ID, SCENE_ID, 0) }, response: { status: 201 } });
			await actionsStore.add({ id: NEW_ACTION_ID, sceneId: SCENE_ID, draft: false, data: { type: 'local', configuration: {}, order: 0 } });

			expect(actionsStore.findForScene(SCENE_ID)).toHaveLength(1);
		});

		it.each([
			['drops', 'gone', 0],
			['keeps', 'there', 1],
		])('%s an action a scene snapshot omitted while its edit was on its way once a read finds it %s', async (_, found, count) => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const patch = deferred();

			mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
			const editing = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

			// The server saved the edit, then another client deleted the action; its event was missed
			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
			await scenesStore.fetch();

			const edited = { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), enabled: false };

			mockBackendClient.GET.mockResolvedValueOnce(
				found === 'gone'
					? { data: undefined, error: { message: 'Not found' }, response: { status: 404 } }
					: { data: { data: edited }, response: { status: 200 } }
			);
			patch.resolve({ data: { data: edited }, response: { status: 200 } });
			await editing;

			expect(actionsStore.findForScene(SCENE_ID)).toHaveLength(count);
		});

		it('returns the action as its read back found it after an edit a scene snapshot omitted it during', async () => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const patch = deferred();

			mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
			const editing = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
			await scenesStore.fetch();

			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 2) }, response: { status: 200 } });
			patch.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 1) }, response: { status: 200 } });

			await expect(editing).resolves.toMatchObject({ order: 2 });
		});

		it('completes a removal whose scene is recreated with the same action while it is read back', async () => {
			const scenesStore = useScenesStore();
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const recovery = deferred();

			mockBackendClient.DELETE.mockResolvedValueOnce({ error: { message: 'Failed' }, response: { status: 500 } });
			mockBackendClient.GET.mockReturnValueOnce(recovery.promise);

			const removing = actionsStore.remove({ id: KEPT_ACTION_ID, sceneId: SCENE_ID });

			await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

			// The scene goes, and comes back with the action
			scenesStore.unset({ id: SCENE_ID });
			scenesStore.onEvent({ id: SCENE_ID, data: sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 5)]), withActions: true });

			recovery.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

			await expect(removing).resolves.toBe(true);
			expect(actionsStore.findById(KEPT_ACTION_ID)).toMatchObject({ order: 5 });
		});

		it('keeps an event written during the recovery read of a failed edit', async () => {
			const actionsStore = useScenesActionsStore();

			await loadScene([actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]);

			const recovery = deferred();

			mockBackendClient.PATCH.mockResolvedValueOnce({ data: undefined, error: { message: 'Failed' }, response: { status: 500 } });
			mockBackendClient.GET.mockReturnValueOnce(recovery.promise);

			const editing = actionsStore.edit({ id: KEPT_ACTION_ID, sceneId: SCENE_ID, data: { type: 'local', enabled: false } });

			await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

			actionsStore.onEvent({ id: KEPT_ACTION_ID, type: 'local', data: { ...actionRes(KEPT_ACTION_ID, SCENE_ID, 0), order: 5 } });

			recovery.resolve({ data: { data: actionRes(KEPT_ACTION_ID, SCENE_ID, 0) }, response: { status: 200 } });

			await expect(editing).rejects.toThrow();

			expect(actionsStore.findById(KEPT_ACTION_ID)?.order).toBe(5);
		});
	});

	it.each(['list', 'detail', 'edit'])('keeps the trigger time over an applied %s response sent before the trigger', async (kind) => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const response = deferred();

		mockBackendClient.GET.mockReturnValueOnce(response.promise);
		mockBackendClient.PATCH.mockReturnValueOnce(response.promise);

		const pending: Promise<unknown> =
			kind === 'list'
				? scenesStore.fetch()
				: kind === 'detail'
					? scenesStore.get({ id: SCENE_ID })
					: scenesStore.edit({ id: SCENE_ID, data: { name: 'Evening' } });

		const triggeredAt = new Date('2026-12-09T08:00:00Z');

		scenesStore.markTriggered({ id: SCENE_ID, at: triggeredAt });

		// Nothing else writes the scene, so the response is applied: its name is new, its trigger time is from before
		const scene = { ...sceneRes(SCENE_ID, []), name: 'From the server', last_triggered_at: '2026-12-09T07:00:00Z' };

		response.resolve({ data: { data: kind === 'list' ? [scene] : scene }, response: { status: 200 } });
		await pending;

		// The answer that was not asked for stays queued in the mock
		mockBackendClient.GET.mockReset();
		mockBackendClient.PATCH.mockReset();

		expect(scenesStore.findById(SCENE_ID)).toMatchObject({ name: 'From the server', lastTriggeredAt: triggeredAt });
	});

	it('takes a newer trigger time from the server', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		scenesStore.markTriggered({ id: SCENE_ID, at: new Date('2026-12-09T08:00:00Z') });

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [{ ...sceneRes(SCENE_ID, []), last_triggered_at: '2026-12-09T09:00:00Z' }] },
		});
		await scenesStore.fetch();

		expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T09:00:00Z'));
	});

	it('reports how many actions of a scene failed', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValue({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockSendCommand.mockImplementationOnce((...args: unknown[]) => {
			(args[4] as (data: unknown) => void)({ total_actions: 5, successful_actions: 3, failed_actions: 2 });

			return Promise.resolve(true);
		});

		expect(await scenesStore.trigger({ id: SCENE_ID })).toMatchObject({
			status: 'partially_completed',
			total_actions: 5,
			successful_actions: 3,
			failed_actions: 2,
		});

		mockBackendClient.GET.mockReset();
	});

	it('waits for the answer to a trigger as long as a slow scene may run', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockSendCommand.mockResolvedValueOnce(true);
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: sceneRes(SCENE_ID, []) } });

		await scenesStore.trigger({ id: SCENE_ID });

		// One action of a slow integration alone takes up to 24 s
		expect(mockSendCommand.mock.calls[0]?.[3]).toBeGreaterThanOrEqual(60_000);
	});

	it('tells a scene that did not answer in time from one that was not started or failed', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockSendCommand.mockRejectedValueOnce(new Error('operation has timed out'));
		await expect(scenesStore.trigger({ id: SCENE_ID })).rejects.toBeInstanceOf(ScenesUnconfirmedException);

		mockSendCommand.mockRejectedValueOnce(new SocketDisconnectedError());
		await expect(scenesStore.trigger({ id: SCENE_ID })).rejects.toBeInstanceOf(ScenesApiException);

		mockSendCommand.mockResolvedValueOnce('All actions failed');
		await expect(scenesStore.trigger({ id: SCENE_ID })).rejects.toBeInstanceOf(ScenesApiException);
	});

	it('records the trigger time the server holds after a trigger, never this browser clock running ahead', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));

		try {
			const scenesStore = useScenesStore();

			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
			await scenesStore.fetch();

			mockSendCommand.mockResolvedValueOnce(true);
			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: { ...sceneRes(SCENE_ID, []), last_triggered_at: '2026-12-09T08:00:00Z' } } });

			await scenesStore.trigger({ id: SCENE_ID });

			await vi.waitFor(() => expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00Z')));

			// A newer server time still replaces it: the browser's clock never entered the comparison
			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [{ ...sceneRes(SCENE_ID, []), last_triggered_at: '2026-12-09T09:00:00Z' }] } });
			await scenesStore.fetch();

			expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T09:00:00Z'));
		} finally {
			vi.useRealTimers();
		}
	});

	it('keeps what the server saved when an update gets no response, reading the scene back', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: { ...sceneRes(SCENE_ID, []), name: 'Saved' } }, response: { status: 200 } });

		await expect(scenesStore.edit({ id: SCENE_ID, data: { name: 'Saved' } })).rejects.toThrow();

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Saved');
	});

	it('puts the previous scene back when an update gets no response and the read back fails too', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await expect(scenesStore.edit({ id: SCENE_ID, data: { name: 'Unsaved' } })).rejects.toThrow();

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Morning');
	});

	it('drops the scene with its actions when an update gets no response and the read back finds it gone', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)])] } });
		await scenesStore.fetch();

		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

		await expect(scenesStore.edit({ id: SCENE_ID, data: { name: 'Unsaved' } })).rejects.toThrow();

		expect(scenesStore.findById(SCENE_ID)).toBeNull();
		expect(actionsStore.findForScene(SCENE_ID)).toEqual([]);
	});

	it('keeps a trigger time recorded before the scene was cached, until the scene is dropped', async () => {
		const scenesStore = useScenesStore();

		const detail = deferred();

		mockBackendClient.GET.mockReturnValueOnce(detail.promise);
		const reading = scenesStore.get({ id: SCENE_ID });

		expect(scenesStore.markTriggered({ id: SCENE_ID, at: new Date('2026-12-09T08:00:00Z') })).toBeNull();

		detail.resolve({ data: { data: { ...sceneRes(SCENE_ID, []), last_triggered_at: '2026-12-09T07:00:00Z' } } });
		await reading;

		expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00Z'));

		// A dropped scene forgets it: one recorded while uncached does not outlive the scene
		scenesStore.markTriggered({ id: GONE_SCENE_ID, at: new Date('2026-12-09T08:00:00Z') });
		scenesStore.unset({ id: GONE_SCENE_ID });

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: { ...sceneRes(GONE_SCENE_ID, []), last_triggered_at: null } } });
		await scenesStore.get({ id: GONE_SCENE_ID });

		expect(scenesStore.findById(GONE_SCENE_ID)?.lastTriggeredAt).toBeNull();
	});

	it('reconciles the scene actions when an update gets no response and the read back finds the scene', async () => {
		const scenesStore = useScenesStore();
		const actionsStore = useScenesActionsStore();

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0), actionRes(DELETED_ACTION_ID, SCENE_ID, 1)])] },
		});
		await scenesStore.fetch();

		// The action was deleted while this admin missed its event
		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: { ...sceneRes(SCENE_ID, [actionRes(KEPT_ACTION_ID, SCENE_ID, 0)]), name: 'Saved' } },
			response: { status: 200 },
		});

		await expect(scenesStore.edit({ id: SCENE_ID, data: { name: 'Saved' } })).rejects.toThrow();

		expect(scenesStore.findById(SCENE_ID)?.name).toBe('Saved');
		expect(actionsStore.findForScene(SCENE_ID).map((action) => action.id)).toEqual([KEPT_ACTION_ID]);
	});

	it('reads a triggered scene back with a request of its own, not one sent before the trigger', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const before = deferred();

		mockBackendClient.GET.mockReturnValueOnce(before.promise);
		const reading = scenesStore.get({ id: SCENE_ID });

		mockSendCommand.mockResolvedValueOnce(true);
		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: { ...sceneRes(SCENE_ID, []), last_triggered_at: '2026-12-09T08:00:00Z' } },
			response: { status: 200 },
		});

		await scenesStore.trigger({ id: SCENE_ID });

		before.resolve({ data: { data: sceneRes(SCENE_ID, []) } });
		await reading;

		await vi.waitFor(() => expect(scenesStore.findById(SCENE_ID)?.lastTriggeredAt).toEqual(new Date('2026-12-09T08:00:00Z')));
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
	});

	it('holds the read back of a later trigger while the backend throttles the detail reads', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		vi.useFakeTimers();

		try {
			mockSendCommand.mockResolvedValue(true);
			mockBackendClient.GET.mockResolvedValueOnce({
				data: undefined,
				error: { message: 'Too Many Requests' },
				response: { status: 429, headers: new Headers({ 'Retry-After': '20' }) },
			});

			await scenesStore.trigger({ id: SCENE_ID });
			await vi.advanceTimersByTimeAsync(5000);

			mockBackendClient.GET.mockResolvedValue({ data: { data: sceneRes(SCENE_ID, []) }, response: { status: 200 } });

			await scenesStore.trigger({ id: SCENE_ID });
			await vi.advanceTimersByTimeAsync(14_999);

			expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);

			await vi.advanceTimersByTimeAsync(60_000);

			expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
		} finally {
			vi.useRealTimers();
			mockSendCommand.mockReset();
			mockBackendClient.GET.mockReset();
		}
	});

	it('keeps reading back a create that lost its answer when a trigger of the scene finishes meanwhile', async () => {
		vi.useFakeTimers();

		const scenesStore = useScenesStore();
		const create = deferred();
		const command = deferred();

		try {
			mockBackendClient.POST.mockReturnValueOnce(create.promise);
			const adding = scenesStore.add({ id: SCENE_ID, draft: false, data: { name: 'Evening', category: 'generic' } } as never);

			mockSendCommand.mockReturnValueOnce(command.promise);
			const triggering = scenesStore.trigger({ id: SCENE_ID });

			// The create went through but lost its answer, and its first two reads back fail too
			mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, response: { status: 503 } });
			mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, response: { status: 503 } });
			mockBackendClient.GET.mockResolvedValueOnce({ data: { data: sceneRes(SCENE_ID, []) }, response: { status: 200 } });

			const failed = expect(adding).rejects.toThrow('Failed to create scene.');

			create.resolve({ data: undefined, response: { status: 503 } });
			await failed;

			expect(scenesStore.findById(SCENE_ID)).toBeNull();

			command.resolve(true as never);
			await triggering;

			await vi.advanceTimersByTimeAsync(20_000);

			expect(scenesStore.findById(SCENE_ID)).not.toBeNull();
		} finally {
			vi.useRealTimers();
			mockBackendClient.GET.mockReset();
			mockBackendClient.POST.mockReset();
		}
	});

	it('leaves no unhandled rejection when the read back after a trigger is throttled', async () => {
		const scenesStore = useScenesStore();

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [sceneRes(SCENE_ID, [])] } });
		await scenesStore.fetch();

		const unhandled = vi.fn();

		process.on('unhandledRejection', unhandled);

		try {
			mockSendCommand.mockResolvedValueOnce(true);
			mockBackendClient.GET.mockResolvedValueOnce({
				data: undefined,
				error: { message: 'Too Many Requests' },
				response: { status: 429, headers: new Headers({ 'Retry-After': '20' }) },
			});

			await expect(scenesStore.trigger({ id: SCENE_ID })).resolves.toMatchObject({ scene_id: SCENE_ID });

			await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));
			// Node reports an unhandled rejection once the microtasks are done
			await new Promise((resolve) => setImmediate(resolve));

			expect(unhandled).not.toHaveBeenCalled();
		} finally {
			process.off('unhandledRejection', unhandled);
		}
	});
});

describe('Scenes store writes an event blocks', () => {
	const ID = KEPT_ACTION_ID;

	const missing = { data: undefined, error: { message: 'Not found' }, response: { status: 404 } };

	const scene = (name: string) => ({ ...sceneRes(SCENE_ID, []), name });

	const sceneData = { category: SceneCategory.generic, name: 'Mine' };

	const action = (order: number) => actionRes(ID, SCENE_ID, order);

	const actionData = { type: 'local', configuration: {}, order: 1 };

	const ok = (value: unknown): unknown => ({ data: { data: value }, error: undefined, response: { status: 200 } });

	const sceneEvent = (name: string): void => {
		useScenesStore().onEvent({ id: SCENE_ID, data: scene(name) });
	};

	const actionEvent = (order: number): void => {
		useScenesActionsStore().onEvent({ id: ID, type: 'local', data: action(order) });
	};

	beforeEach(() => {
		setActivePinia(createPinia());
		vi.resetAllMocks();
	});

	const sceneWrites: [string, 'POST' | 'PATCH', () => Promise<() => Promise<unknown>>][] = [
		[
			'edit',
			'PATCH',
			() => {
				sceneEvent('Morning');

				return Promise.resolve(() => useScenesStore().edit({ id: SCENE_ID, data: { name: 'Mine' } } as never));
			},
		],
		['create', 'POST', () => Promise.resolve(() => useScenesStore().add({ id: SCENE_ID, draft: false, data: sceneData } as never))],
		[
			'save',
			'POST',
			async () => {
				await useScenesStore().add({ id: SCENE_ID, draft: true, data: sceneData } as never);

				return () => useScenesStore().save({ id: SCENE_ID });
			},
		],
	];

	it.each(sceneWrites)('reads the scene back after a successful %s an event blocked, and retries until it is applied', async (_, method, prepare) => {
		const run = await prepare();
		const store = useScenesStore();
		const request = deferred();

		mockBackendClient[method].mockReturnValueOnce(request.promise);

		const write = run();

		sceneEvent('Theirs');

		const readBack = deferred();

		mockBackendClient.GET.mockReturnValueOnce(readBack.promise);
		request.resolve(ok(scene('Mine')));

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(1));

		// Another delayed event refuses the read back, which is sent again
		sceneEvent('Theirs again');
		mockBackendClient.GET.mockResolvedValueOnce(ok(scene('Mine')));
		readBack.resolve(ok(scene('Mine')));
		await write;

		expect(store.findById(SCENE_ID)?.name).toBe('Theirs again');
		expect(store.semaphore.updating).toEqual([]);
		expect(store.semaphore.creating).toEqual([]);

		await vi.advanceTimersByTimeAsync(2000);

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(store.findById(SCENE_ID)).toMatchObject({ name: 'Mine', draft: false });
	});

	it('does not read the scene or the action back when the event says the same as the response', async () => {
		sceneEvent('Morning');
		actionEvent(0);

		const scenePatch = deferred();
		const actionPatch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(scenePatch.promise).mockReturnValueOnce(actionPatch.promise);

		const sceneEdit = useScenesStore().edit({ id: SCENE_ID, data: { name: 'Mine' } } as never);
		const actionEdit = useScenesActionsStore().edit({ id: ID, sceneId: SCENE_ID, data: { type: 'local', order: 1 } });

		sceneEvent('Mine');
		actionEvent(1);
		scenePatch.resolve(ok(scene('Mine')));
		actionPatch.resolve(ok(action(1)));
		await Promise.all([sceneEdit, actionEdit]);

		expect(mockBackendClient.GET).not.toHaveBeenCalled();
	});

	it.each(['remove', 'bulk remove'])('retries a 404 an event refused to apply after a scene %s', async (kind) => {
		sceneEvent('Morning');

		const store = useScenesStore();
		const request = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(request.promise);
		mockBackendClient.POST.mockReturnValueOnce(request.promise);

		const removal: Promise<unknown> = kind === 'remove' ? store.remove({ id: SCENE_ID }) : store.bulkRemove({ ids: [SCENE_ID] });

		sceneEvent('Renamed');

		const readBack = deferred();

		mockBackendClient.GET.mockReturnValueOnce(readBack.promise);
		request.resolve({ data: { data: { succeeded: [SCENE_ID], failed: [] } }, error: undefined, response: { status: 204 } });

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(1));

		sceneEvent('Renamed again');

		if (kind === 'bulk remove') {
			// The list without it is refused too, and the scene's own read fails
			mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));
			readBack.resolve({ data: { data: [] }, response: { status: 200 } });
		} else {
			readBack.resolve(missing);
		}

		mockBackendClient.GET.mockResolvedValueOnce(missing);
		await removal;

		expect(store.findById(SCENE_ID)?.name).toBe('Renamed again');

		await vi.advanceTimersByTimeAsync(1000);

		// Its retry waits in the store's detail read queue for the pause after its first read
		expect(store.findById(SCENE_ID)?.name).toBe('Renamed again');

		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findById(SCENE_ID)).toBeNull();
	});

	const actionWrites: [string, 'POST' | 'PATCH', () => Promise<() => Promise<unknown>>][] = [
		[
			'edit',
			'PATCH',
			() => {
				actionEvent(0);

				return Promise.resolve(() => useScenesActionsStore().edit({ id: ID, sceneId: SCENE_ID, data: { type: 'local', order: 1 } }));
			},
		],
		['create', 'POST', () => Promise.resolve(() => useScenesActionsStore().add({ id: ID, sceneId: SCENE_ID, draft: false, data: actionData }))],
		[
			'save',
			'POST',
			async () => {
				await useScenesActionsStore().add({ id: ID, sceneId: SCENE_ID, draft: true, data: actionData });

				return () => useScenesActionsStore().save({ id: ID, sceneId: SCENE_ID });
			},
		],
	];

	it.each(actionWrites)('reads the action back after a successful %s an event blocked, and retries until it is applied', async (_, method, prepare) => {
		const run = await prepare();
		const store = useScenesActionsStore();
		const request = deferred();

		mockBackendClient[method].mockReturnValueOnce(request.promise);

		const write = run();

		actionEvent(5);

		const readBack = deferred();

		mockBackendClient.GET.mockReturnValueOnce(readBack.promise);
		request.resolve(ok(action(1)));

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(1));

		// Another delayed event refuses the read back, which is sent again
		actionEvent(6);
		mockBackendClient.GET.mockResolvedValueOnce(ok(action(1)));
		readBack.resolve(ok(action(1)));
		await write;

		expect(store.findById(ID)?.order).toBe(6);
		expect(store.semaphore.updating).toEqual([]);
		expect(store.semaphore.creating).toEqual([]);

		await vi.advanceTimersByTimeAsync(1000);

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(store.findById(ID)).toMatchObject({ order: 1, draft: false });
	});

	it('reads back a temporary action an event kept when the server gave it another ID, and drops it once gone', async () => {
		const store = useScenesActionsStore();
		const request = deferred();

		mockBackendClient.POST.mockReturnValueOnce(request.promise);

		const adding = store.add({ id: ID, sceneId: SCENE_ID, draft: false, data: actionData });

		actionEvent(5);
		mockBackendClient.GET.mockResolvedValueOnce(missing);
		request.resolve(ok(actionRes(DELETED_ACTION_ID, SCENE_ID, 1)));
		await adding;

		expect(store.findAll().map((item) => item.id)).toEqual([DELETED_ACTION_ID]);
	});

	it('retries the read back of a confirmed action deletion when it fails, and drops the action once it finds it gone', async () => {
		actionEvent(0);

		const store = useScenesActionsStore();
		const request = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(request.promise);

		const removal = store.remove({ id: ID, sceneId: SCENE_ID });

		actionEvent(5);
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(missing);
		request.resolve({ error: undefined, response: { status: 204 } });

		await expect(removal).resolves.toBe(true);

		expect(store.countForScene(SCENE_ID)).toBe(1);

		await vi.advanceTimersByTimeAsync(1000);

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(store.countForScene(SCENE_ID)).toBe(0);
	});

	it.each([
		['confirmed', 204],
		['failed', 500],
	])('retries a 404 an event refused to apply after a %s action removal', async (_, status) => {
		actionEvent(0);

		const store = useScenesActionsStore();
		const request = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(request.promise);

		const removal = store.remove({ id: ID, sceneId: SCENE_ID });
		const outcome = status === 204 ? expect(removal).resolves.toBe(true) : expect(removal).rejects.toMatchObject({ code: 500 });

		actionEvent(5);

		const readBack = deferred();

		mockBackendClient.GET.mockReturnValueOnce(readBack.promise);
		request.resolve({ error: undefined, response: { status } });

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(1));

		actionEvent(6);
		mockBackendClient.GET.mockResolvedValueOnce(missing);
		readBack.resolve(missing);
		await outcome;

		expect(store.findById(ID)?.order).toBe(6);

		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findById(ID)).toBeNull();
	});
});

describe('Scenes store writes with an unknown outcome', () => {
	const ID = KEPT_ACTION_ID;

	const failures: [string, (mock: typeof mockBackendClient.POST) => void][] = [
		['gets no response', (mock) => mock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
		['gets a 500', (mock) => mock.mockResolvedValueOnce({ error: { message: 'boom' }, response: { status: 500 } })],
		['gets a response it cannot read', (mock) => mock.mockResolvedValueOnce({ data: { data: { id: 'x' } }, response: { status: 200 } })],
	];

	const deleteFailures = failures.slice(0, 2);

	const ok = (value: unknown): unknown => ({ data: { data: value }, error: undefined, response: { status: 200 } });
	const missing = { data: undefined, error: { message: 'Not found' }, response: { status: 404 } };

	const scene = (id: string, changes: Record<string, unknown> = {}) => ({ ...sceneRes(id, []), ...changes });

	const seedScene = (id: string): void => {
		useScenesStore().onEvent({ id, data: scene(id) });
	};

	const seedAction = (sceneId = SCENE_ID): void => {
		useScenesActionsStore().onEvent({ id: ID, type: 'local', data: actionRes(ID, sceneId) });
	};

	const sceneData = { category: SceneCategory.generic, name: 'Mine' };
	const actionData = { type: 'local', configuration: {}, order: 1 };

	beforeEach(() => {
		setActivePinia(createPinia());
		vi.resetAllMocks();
	});

	it.each(failures)('keeps a scene the server created though the create %s', async (_, fail) => {
		const store = useScenesStore();

		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(ok(scene(SCENE_ID, { name: 'Mine' })));

		await expect(store.add({ id: SCENE_ID, draft: false, data: sceneData } as never)).rejects.toThrow('Failed to create scene.');

		expect(store.findById(SCENE_ID)?.name).toBe('Mine');
	});

	it('sends the ID a new scene is cached under, so a create that gets no response can be read back by it', async () => {
		const store = useScenesStore();

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce(missing);

		await expect(store.add({ id: SCENE_ID, draft: false, data: sceneData } as never)).rejects.toThrow();

		expect(mockBackendClient.POST.mock.calls[0]?.[1]).toMatchObject({ body: { data: { id: SCENE_ID } } });
		expect(store.findById(SCENE_ID)).toBeNull();
	});

	it.each(failures)('shows what the server saved when a scene update %s', async (_, fail) => {
		const store = useScenesStore();

		seedScene(SCENE_ID);
		fail(mockBackendClient.PATCH);
		mockBackendClient.GET.mockResolvedValueOnce(ok(scene(SCENE_ID, { name: 'Saved' })));

		await expect(store.edit({ id: SCENE_ID, data: { name: 'Saved' } } as never)).rejects.toThrow();

		expect(store.findById(SCENE_ID)?.name).toBe('Saved');
	});

	it.each(failures)('keeps a draft scene whose save %s and does not take a scene under its ID for it', async (_, fail) => {
		const store = useScenesStore();

		await store.add({ id: SCENE_ID, draft: true, data: sceneData } as never);
		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValue(ok(scene(SCENE_ID, { name: 'Another' })));

		await expect(store.save({ id: SCENE_ID })).rejects.toThrow('Failed to save scene.');
		await vi.advanceTimersByTimeAsync(10_000);

		expect(store.findById(SCENE_ID)).toMatchObject({ draft: true, name: 'Mine' });
		expect(store.semaphore.creating).toEqual([]);
		expect(mockBackendClient.GET).not.toHaveBeenCalled();
	});

	it('keeps a draft scene whose save the server refused, with no read', async () => {
		const store = useScenesStore();

		await store.add({ id: SCENE_ID, draft: true, data: sceneData } as never);
		mockBackendClient.POST.mockResolvedValueOnce({ error: { message: 'no' }, response: { status: 422 } });

		await expect(store.save({ id: SCENE_ID })).rejects.toThrow('Failed to save scene.');

		expect(store.findById(SCENE_ID)).toMatchObject({ draft: true });
		expect(mockBackendClient.GET).not.toHaveBeenCalled();
	});

	it.each(['bulk removal', 'bulk update'])('reads the list once, not each scene, after a confirmed %s that events blocked', async (kind) => {
		const store = useScenesStore();

		const ids = [SCENE_ID, GONE_SCENE_ID];

		ids.forEach(seedScene);

		const request = deferred();

		mockBackendClient.POST.mockReturnValueOnce(request.promise);

		const write: Promise<unknown> = kind === 'bulk removal' ? store.bulkRemove({ ids }) : store.bulkSetEnabled({ ids, enabled: false });

		ids.forEach((id) => void store.onEvent({ id, data: scene(id, { name: 'Renamed' }) }));

		mockBackendClient.GET.mockResolvedValueOnce(ok(kind === 'bulk removal' ? [] : ids.map((id) => scene(id, { enabled: false }))));
		request.resolve({ data: { data: { succeeded: ids, failed: [] } }, error: undefined, response: { status: 200 } });

		await expect(write).resolves.toEqual({ succeeded: ids, failed: [] });

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.findAll().map((item) => item.enabled)).toEqual(kind === 'bulk removal' ? [] : [false, false]);
	});

	it.each(deleteFailures)('drops a scene and its actions once its removal %s and the read back finds it gone', async (_, fail) => {
		const store = useScenesStore();

		seedScene(SCENE_ID);
		seedAction();
		fail(mockBackendClient.DELETE);
		mockBackendClient.GET.mockResolvedValueOnce(missing);

		await store.remove({ id: SCENE_ID });

		expect(store.findById(SCENE_ID)).toBeNull();
		expect(useScenesActionsStore().findById(ID)).toBeNull();
	});

	it.each(deleteFailures)('keeps a scene the server still has when its removal %s', async (_, fail) => {
		const store = useScenesStore();

		seedScene(SCENE_ID);
		fail(mockBackendClient.DELETE);
		mockBackendClient.GET.mockResolvedValueOnce(ok(scene(SCENE_ID)));

		await expect(store.remove({ id: SCENE_ID })).rejects.toThrow('Failed to remove scene.');

		expect(store.findById(SCENE_ID)).not.toBeNull();
	});

	it.each(failures)('drops the scenes and actions the server removed when a bulk removal %s, with one list read', async (_, fail) => {
		const store = useScenesStore();

		seedScene(SCENE_ID);
		seedScene(GONE_SCENE_ID);
		seedAction(GONE_SCENE_ID);
		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(ok([scene(SCENE_ID)]));

		await expect(store.bulkRemove({ ids: [SCENE_ID, GONE_SCENE_ID] })).rejects.toThrow('Failed to remove scenes.');

		expect(store.findById(SCENE_ID)).not.toBeNull();
		expect(store.findById(GONE_SCENE_ID)).toBeNull();
		expect(useScenesActionsStore().findById(ID)).toBeNull();
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.semaphore.deleting).toEqual([]);
	});

	it.each(failures)('shows what the server saved when a bulk update %s, with one list read', async (_, fail) => {
		const store = useScenesStore();

		seedScene(SCENE_ID);
		seedScene(GONE_SCENE_ID);
		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(ok([scene(SCENE_ID, { enabled: false }), scene(GONE_SCENE_ID)]));

		await expect(store.bulkSetEnabled({ ids: [SCENE_ID, GONE_SCENE_ID], enabled: false })).rejects.toThrow('Failed to update scenes.');

		expect(store.findById(SCENE_ID)?.enabled).toBe(false);
		expect(store.findById(GONE_SCENE_ID)?.enabled).toBe(true);
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.semaphore.updating).toEqual([]);
	});

	it('reads each scene back on its own when the list after a lost bulk update cannot be read', async () => {
		const store = useScenesStore();

		seedScene(SCENE_ID);
		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce(ok([scene(GONE_SCENE_ID, { name: 7 })])).mockResolvedValueOnce(ok(scene(SCENE_ID, { enabled: false })));

		await expect(store.bulkSetEnabled({ ids: [SCENE_ID], enabled: false })).rejects.toThrow();

		expect(store.findById(SCENE_ID)?.enabled).toBe(false);
	});

	it('does not read the list after a bulk write the server refused', async () => {
		const store = useScenesStore();

		seedScene(SCENE_ID);
		mockBackendClient.POST.mockResolvedValueOnce({ error: { message: 'no' }, response: { status: 422 } });

		await expect(store.bulkRemove({ ids: [SCENE_ID] })).rejects.toThrow();

		expect(store.findById(SCENE_ID)).not.toBeNull();
		expect(mockBackendClient.GET).not.toHaveBeenCalled();
	});

	it.each(failures)('keeps an action the server created though the create %s', async (_, fail) => {
		const store = useScenesActionsStore();

		seedScene(SCENE_ID);
		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(ok(actionRes(ID, SCENE_ID, 4)));

		await expect(store.add({ id: ID, sceneId: SCENE_ID, draft: false, data: actionData } as never)).rejects.toThrow();

		expect(store.findById(ID)?.order).toBe(4);
	});

	it.each(failures)('shows what the server saved when an action update %s', async (_, fail) => {
		const store = useScenesActionsStore();

		seedAction();
		fail(mockBackendClient.PATCH);
		mockBackendClient.GET.mockResolvedValueOnce(ok(actionRes(ID, SCENE_ID, 4)));

		await expect(store.edit({ id: ID, sceneId: SCENE_ID, data: actionData } as never)).rejects.toThrow();

		expect(store.findById(ID)?.order).toBe(4);
	});

	it.each(failures)('replaces a draft action whose save %s by the one the server saved', async (_, fail) => {
		const store = useScenesActionsStore();

		await store.add({ id: ID, sceneId: SCENE_ID, draft: true, data: actionData } as never);
		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(ok(actionRes(ID, SCENE_ID, 4)));

		await expect(store.save({ id: ID, sceneId: SCENE_ID })).resolves.toMatchObject({ id: ID, order: 4, draft: false });

		expect(store.findById(ID)).toMatchObject({ draft: false, order: 4 });
	});

	it('reads a draft action whose lost save could not be read back again later, but not once the draft changed', async () => {
		const store = useScenesActionsStore();

		await store.add({ id: ID, sceneId: SCENE_ID, draft: true, data: actionData } as never);

		const lose = async (): Promise<void> => {
			mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
			mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));

			await expect(store.save({ id: ID, sceneId: SCENE_ID })).rejects.toThrow('Failed to fetch');
		};

		await lose();
		await store.edit({ id: ID, sceneId: SCENE_ID, data: { type: 'local', order: 2 } });
		await vi.advanceTimersByTimeAsync(10_000);

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.findById(ID)).toMatchObject({ draft: true, order: 2 });

		await lose();
		mockBackendClient.GET.mockResolvedValueOnce(ok(actionRes(ID, SCENE_ID, 4)));
		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findById(ID)).toMatchObject({ draft: false, order: 4 });
	});

	it.each(failures)('keeps a draft action whose save %s when the server does not have it', async (_, fail) => {
		const store = useScenesActionsStore();

		await store.add({ id: ID, sceneId: SCENE_ID, draft: true, data: actionData } as never);
		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(missing);

		await expect(store.save({ id: ID, sceneId: SCENE_ID })).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(10_000);

		expect(store.findById(ID)).toMatchObject({ draft: true, order: 1 });
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
	});
});
