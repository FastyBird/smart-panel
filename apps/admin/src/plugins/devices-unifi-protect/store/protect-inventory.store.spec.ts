import { createPinia, setActivePinia } from 'pinia';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	PROTECT_ADOPT_CHUNK_SIZE,
	PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS,
	PROTECT_INVENTORY_DEADLINE_MS,
	PROTECT_PREVIEW_DEADLINE_MS,
} from '../devices-unifi-protect.constants';
import { ProtectApiException, ProtectTimeoutException } from '../devices-unifi-protect.exceptions';

import { useProtectInventory } from './protect-inventory.store';

const { get, post, mockLogger } = vi.hoisted(() => ({
	get: vi.fn(),
	post: vi.fn(),
	mockLogger: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() },
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: { GET: get, POST: post } }),
		useLogger: () => mockLogger,
		logger: mockLogger,
	};
});

const wireDevice = (id: string, overrides: Record<string, unknown> = {}) => ({
	id,
	model_key: 'camera',
	name: `Device ${id}`,
	model: null,
	mac: null,
	state: 'CONNECTED',
	connected: true,
	supported: true,
	mapping_name: null,
	suggested_category: null,
	identifier: `aa:bb:cc:dd:ee:ff:${id}`,
	adopted: false,
	adopted_device_id: null,
	...overrides,
});

const wireResult = (deviceId: string) => ({
	device_id: deviceId,
	model_key: 'camera',
	status: 'created',
	panel_device_id: null,
	failure_code: null,
	message: null,
	warnings: [],
	stream: null,
});

const wirePreview = () => ({
	device: { id: 'cam', model_key: 'camera', name: 'Cam', model: null, state: 'CONNECTED' },
	identifier: 'aa:bb:cc:dd:ee:ff:cam',
	category: 'camera',
	mapping_name: 'camera',
	channels: [],
	warnings: [],
	stream: null,
	ready_to_adopt: true,
	adopted: false,
	adopted_device_id: null,
});

const items = (count: number) => Array.from({ length: count }, (_, index) => ({ deviceId: `d${index}`, modelKey: 'sensor' as const }));

/** A POST that answers an adoption batch with one result per requested device. */
const answerBatch = (_path: string, init: { body: { data: { devices: { device_id: string }[] } } }) =>
	Promise.resolve({ data: { data: { results: init.body.data.devices.map((entry) => wireResult(entry.device_id)) } } });

/** A request that never answers but rejects when its signal aborts, as fetch does. */
const stall = (_path: string, init: { signal: AbortSignal }) =>
	new Promise((_resolve, reject) => {
		init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
	});

describe('useProtectInventory', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		get.mockReset();
		post.mockReset();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('loads the inventory and drops the previews of the previous load', async () => {
		get.mockResolvedValue({ data: { data: [wireDevice('cam'), wireDevice('sen', { model_key: 'sensor', model: 'UP Sense' })] } });
		post.mockResolvedValue({ data: { data: wirePreview() } });

		const store = useProtectInventory();

		await store.fetch();
		await store.preview({ id: 'cam', modelKey: 'camera' as never });

		expect(Object.keys(store.previews)).toEqual(['cam']);

		const devices = await store.fetch();

		expect(devices.map((device) => device.id)).toEqual(['cam', 'sen']);
		expect(store.findAll()).toHaveLength(2);
		expect(store.findById('sen')?.model).toBe('UP Sense');
		expect(store.findById('missing')).toBeNull();
		expect(store.previews).toEqual({});
		expect(store.fetching).toBe(false);
		expect(get.mock.calls[0][0]).toBe('/plugins/devices-unifi-protect/devices');
		expect(get.mock.calls[0][1]).toEqual(expect.objectContaining({ requestTimeoutMs: PROTECT_INVENTORY_DEADLINE_MS }));
	});

	it('throws the HTTP status of a failed load and clears the busy flag', async () => {
		get.mockResolvedValue({ error: { message: 'nope' }, response: { status: 502 } });

		const store = useProtectInventory();

		await expect(store.fetch()).rejects.toMatchObject({ constructor: ProtectApiException, code: 502 });
		expect(store.fetching).toBe(false);
	});

	it('posts device_id and model_key for a mapping preview and keeps it per device', async () => {
		post.mockResolvedValue({ data: { data: wirePreview() } });

		const store = useProtectInventory();
		const preview = await store.preview({ id: 'cam', modelKey: 'camera' as never });

		expect(post).toHaveBeenCalledWith(
			'/plugins/devices-unifi-protect/mapping-preview',
			expect.objectContaining({ body: { data: { device_id: 'cam', model_key: 'camera' } }, requestTimeoutMs: PROTECT_PREVIEW_DEADLINE_MS })
		);
		expect(preview.readyToAdopt).toBe(true);
		expect(store.previews.cam).toEqual(preview);
	});

	it('sends the stream block only for items that carry one', async () => {
		post.mockImplementation(answerBatch);

		const store = useProtectInventory();

		await store.adoptBatch([
			{ deviceId: 'cam', modelKey: 'camera' as never, stream: { enabled: false } },
			{ deviceId: 'sen', modelKey: 'sensor' as never },
		]);

		expect(post.mock.calls.flatMap((call) => call[1].body.data.devices)).toEqual([
			{ device_id: 'cam', model_key: 'camera', stream: { enabled: false } },
			{ device_id: 'sen', model_key: 'sensor' },
		]);
	});

	it('sends space_id with each device request only for items that carry one', async () => {
		post.mockImplementation(answerBatch);

		await useProtectInventory().adoptBatch([
			{ deviceId: 'sen', modelKey: 'sensor' as never, spaceId: '0b1b7c52-3a1f-4a3c-9c58-0d2f2f1c7a11' },
			{ deviceId: 'lig', modelKey: 'light' as never },
		]);

		expect(post.mock.calls.flatMap((call) => call[1].body.data.devices)).toEqual([
			{ device_id: 'sen', model_key: 'sensor', space_id: '0b1b7c52-3a1f-4a3c-9c58-0d2f2f1c7a11' },
			{ device_id: 'lig', model_key: 'light' },
		]);
	});

	it('sends the quality of an enabled stream', async () => {
		post.mockImplementation(answerBatch);

		await useProtectInventory().adoptBatch([{ deviceId: 'cam', modelKey: 'camera' as never, stream: { enabled: true, quality: 'medium' as never } }]);

		expect(post.mock.calls[0][1].body.data.devices[0].stream).toEqual({ enabled: true, quality: 'medium' });
	});

	it('splits the items into requests of PROTECT_ADOPT_CHUNK_SIZE and keeps the order', async () => {
		post.mockImplementation(answerBatch);

		const store = useProtectInventory();
		const results = await store.adoptBatch(items(21) as never);

		const sizes = Array.from({ length: Math.ceil(21 / PROTECT_ADOPT_CHUNK_SIZE) }, (_, index) =>
			Math.min(PROTECT_ADOPT_CHUNK_SIZE, 21 - index * PROTECT_ADOPT_CHUNK_SIZE)
		);

		expect(post.mock.calls.map((call) => call[1].body.data.devices.length)).toEqual(sizes);
		expect(post.mock.calls.map((call) => call[1].requestTimeoutMs)).toEqual(sizes.map((size) => PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS * size));
		expect(results.map((result) => result.deviceId)).toEqual(items(21).map((item) => item.deviceId));
		expect(store.adoptionResults).toEqual(results);
		expect(store.adopting).toBe(false);
	});

	it('keeps completed chunk results when a later chunk fails', async () => {
		post.mockImplementationOnce(answerBatch).mockResolvedValueOnce({ error: { message: 'boom' }, response: { status: 503 } });

		const store = useProtectInventory();

		await expect(store.adoptBatch(items(PROTECT_ADOPT_CHUNK_SIZE + 1) as never)).rejects.toMatchObject({
			constructor: ProtectApiException,
			code: 503,
		});

		expect(store.adoptionResults).toHaveLength(PROTECT_ADOPT_CHUNK_SIZE);
		expect(store.adoptionResults.map((result) => result.deviceId)).toEqual(items(PROTECT_ADOPT_CHUNK_SIZE).map((item) => item.deviceId));
		expect(store.adopting).toBe(false);
	});

	it('aborts a stalled request at its deadline with a ProtectTimeoutException', async () => {
		vi.useFakeTimers();
		post.mockImplementation(stall);
		get.mockImplementation(stall);

		const store = useProtectInventory();
		const adopting = store.adoptBatch(items(2) as never);
		const outcome = adopting.catch((error: unknown) => error);

		await vi.advanceTimersByTimeAsync(PROTECT_ADOPT_DEADLINE_PER_DEVICE_MS * 2);

		expect(await outcome).toBeInstanceOf(ProtectTimeoutException);
		expect(store.adopting).toBe(false);

		const fetching = store.fetch().catch((error: unknown) => error);

		await vi.advanceTimersByTimeAsync(PROTECT_INVENTORY_DEADLINE_MS);

		expect(await fetching).toBeInstanceOf(ProtectTimeoutException);
		expect(store.fetching).toBe(false);
	});

	it('does not publish results after the caller aborted', async () => {
		const controller = new AbortController();

		post.mockImplementation(async (path: string, init: never) => {
			controller.abort();

			return answerBatch(path, init);
		});

		const store = useProtectInventory();

		await expect(store.adoptBatch(items(PROTECT_ADOPT_CHUNK_SIZE + 1) as never, controller.signal)).rejects.toBeDefined();

		expect(post).toHaveBeenCalledTimes(1);
		expect(store.adoptionResults).toEqual([]);
		expect(store.adopting).toBe(false);
	});

	it('does not store an inventory that arrived after the caller aborted', async () => {
		const controller = new AbortController();

		get.mockImplementation(async () => {
			controller.abort();

			return { data: { data: [wireDevice('cam')] } };
		});

		const store = useProtectInventory();

		await expect(store.fetch(controller.signal)).rejects.toBeDefined();

		expect(store.findAll()).toEqual([]);
		expect(store.fetching).toBe(false);
	});
});
