import { reactive, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PROTECT_PREVIEW_CONCURRENCY, PROTECT_SPACES_DEADLINE_MS } from '../devices-unifi-protect.constants';
import { ProtectApiException, ProtectTimeoutException, ProtectValidationException } from '../devices-unifi-protect.exceptions';
import type { IProtectAdoptionResult, IProtectInventoryDevice, IProtectMappingPreview } from '../store/protect.types';

import { useDevicesWizard } from './useDevicesWizard';

const P = 'devicesUnifiProtectPlugin.';

const flashMessage = { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() };
const inventory = {
	adoptionResults: [] as IProtectAdoptionResult[],
	previews: {} as Record<string, IProtectMappingPreview>,
	fetching: false,
	adopting: false,
	findAll: vi.fn<() => IProtectInventoryDevice[]>(),
	findById: vi.fn<(id: string) => IProtectInventoryDevice | null>(),
	fetch: vi.fn(),
	preview: vi.fn(),
	adoptBatch: vi.fn(),
};
const devicesStore = { findById: vi.fn(), fetch: vi.fn() };
const spacesBusy = ref(false);
const spacesStore = { findAll: vi.fn(), findById: vi.fn(), fetch: vi.fn(), fetching: vi.fn(() => spacesBusy.value) };
const stores: unknown[] = [];

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => undefined } }),
	useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${JSON.stringify(params)}` : key) }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');
	return { ...actual, injectStoresManager: () => ({ getStore: () => stores.shift() }), useFlashMessage: () => flashMessage };
});

const device = (id: string, overrides: Partial<IProtectInventoryDevice> = {}): IProtectInventoryDevice =>
	({
		id,
		modelKey: 'camera',
		name: `Device ${id}`,
		model: 'G4',
		mac: null,
		state: 'CONNECTED',
		connected: true,
		supported: true,
		mappingName: null,
		suggestedCategory: 'camera',
		identifier: id,
		adopted: false,
		adoptedDeviceId: null,
		...overrides,
	}) as IProtectInventoryDevice;

const preview = (overrides: Partial<IProtectMappingPreview> = {}): IProtectMappingPreview =>
	({
		identifier: 'x',
		category: 'camera',
		mappingName: 'camera',
		channels: [],
		warnings: [],
		stream: { enabledQualities: ['high'], defaultQuality: 'medium', packageCamera: false },
		readyToAdopt: true,
		adopted: false,
		adoptedDeviceId: null,
		...overrides,
	}) as IProtectMappingPreview;

const adopted = (deviceId: string, overrides: Partial<IProtectAdoptionResult> = {}): IProtectAdoptionResult =>
	({
		deviceId,
		modelKey: 'camera',
		status: 'created',
		panelDeviceId: 'p',
		failureCode: null,
		message: null,
		warnings: [],
		stream: null,
		...overrides,
	}) as IProtectAdoptionResult;

const setInventory = (devices: IProtectInventoryDevice[]) => {
	inventory.findAll.mockReturnValue(devices);
	inventory.findById.mockImplementation((id) => devices.find((item) => item.id === id) ?? null);
	inventory.fetch.mockResolvedValue(devices);
};

const spaceChoices = (adapter: ReturnType<typeof useDevicesWizard>): string[] => {
	const space = adapter.rows.value[0]?.options?.find((option) => option.key === 'spaceId');

	return space?.kind === 'select' ? space.choices.map((choice) => String(choice.value)) : [];
};

const selectionOf = (ids: string[]) => ids.map((key) => ({ key, name: `Device ${key}`, category: 'camera' as never }));

describe('Protect useDevicesWizard', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		stores.splice(0, stores.length, devicesStore, inventory, spacesStore);
		spacesStore.findAll.mockReturnValue([]);
		spacesStore.findById.mockReturnValue(null);
		spacesStore.fetch.mockResolvedValue([]);
		spacesBusy.value = false;
		inventory.adoptionResults = [];
		inventory.previews = {};
		setInventory([device('a')]);
		inventory.preview.mockImplementation(async () => preview());
		devicesStore.findById.mockReturnValue(null);
		devicesStore.fetch.mockResolvedValue([]);
	});

	it('previews supported devices with at most four in flight and publishes rows after they settle', async () => {
		const devices = Array.from({ length: 9 }, (_, index) => device(`d${index}`));
		devices.push(device('unsupported', { supported: false }));
		setInventory(devices);
		let inFlight = 0;
		let peak = 0;
		inventory.preview.mockImplementation(async () => {
			inFlight += 1;
			peak = Math.max(peak, inFlight);
			await new Promise((resolve) => setTimeout(resolve, 5));
			inFlight -= 1;

			return preview();
		});

		const adapter = useDevicesWizard();
		const started = adapter.start();
		expect(adapter.rows.value).toEqual([]);
		expect(adapter.ready.value).toBe(false);
		await started;

		expect(peak).toBe(PROTECT_PREVIEW_CONCURRENCY);
		expect(inventory.preview).toHaveBeenCalledTimes(9);
		expect(adapter.rows.value).toHaveLength(10);
		expect(adapter.ready.value).toBe(true);
	});

	it('requests the inventory without waiting for the panel devices', async () => {
		let releaseDevices!: () => void;
		devicesStore.fetch.mockReturnValue(new Promise<void>((resolve) => (releaseDevices = resolve)));

		const adapter = useDevicesWizard();
		const started = adapter.start();

		expect(inventory.fetch).toHaveBeenCalledTimes(1);
		expect(devicesStore.fetch).toHaveBeenCalledTimes(1);

		releaseDevices();
		await started;

		expect(adapter.rows.value).toHaveLength(1);
	});

	it('still lists the inventory when the panel devices fail to load', async () => {
		devicesStore.fetch.mockRejectedValue(new Error('offline'));

		const adapter = useDevicesWizard();
		await adapter.start();

		expect(adapter.rows.value).toHaveLength(1);
		expect(adapter.controls.value.some((control) => control.type === 'banner')).toBe(false);
	});

	it('reports adoption progress device by device', async () => {
		const live = reactive(inventory);
		stores.splice(0, stores.length, devicesStore, live);
		setInventory([device('a'), device('b')]);

		const snapshots: unknown[] = [];
		const adapter = useDevicesWizard();
		await adapter.start();

		inventory.adoptBatch.mockImplementation(async () => {
			live.adoptionResults = [];
			snapshots.push(adapter.adoptionProgress?.value);
			live.adoptionResults = [adopted('a')];
			snapshots.push(adapter.adoptionProgress?.value);
			live.adoptionResults = [adopted('a'), adopted('b')];
			snapshots.push(adapter.adoptionProgress?.value);

			return live.adoptionResults;
		});

		expect(adapter.adoptionProgress?.value).toBeNull();

		await adapter.adopt([
			{ key: 'a', name: 'Front door', category: 'camera' as never },
			{ key: 'b', name: 'Garden', category: 'camera' as never },
		]);

		expect(snapshots).toEqual([
			{ total: 2, completed: 0, current: 'Front door' },
			{ total: 2, completed: 1, current: 'Garden' },
			{ total: 2, completed: 2, current: null },
		]);
		expect(adapter.adoptionProgress?.value).toBeNull();
	});

	it('folds the Protect ID under the name and drops the type first when the table is narrow', () => {
		const adapter = useDevicesWizard();

		expect(adapter.identifierPriority).toBe('low');
		expect(adapter.columns.filter((column) => column.priority === 'low').map((column) => column.key)).toEqual(['kind']);
	});

	it('isolates a failed preview to its device', async () => {
		setInventory([device('a'), device('b')]);
		inventory.preview.mockImplementation(async (item: { id: string }) => {
			if (item.id === 'b') throw new ProtectApiException('boom', 500);

			return preview();
		});

		const adapter = useDevicesWizard();
		await adapter.start();

		const byKey = Object.fromEntries(adapter.rows.value.map((row) => [row.key, row]));
		expect(byKey['a']?.status).toBe('ready');
		expect(byKey['b']?.status).toBe('needs_attention');
		expect(byKey['b']?.adoptable).toBe(false);
	});

	it('marks a device unsupported when its preview answers 422', async () => {
		inventory.preview.mockRejectedValue(new ProtectApiException('nope', 422));

		const adapter = useDevicesWizard();
		await adapter.start();

		expect(adapter.rows.value[0]?.status).toBe('unsupported');
	});

	it('shows the console banner with a settings link when the inventory answers 503', async () => {
		inventory.fetch.mockRejectedValue(new ProtectApiException('rtsps://secret', 503));

		const adapter = useDevicesWizard();
		await adapter.start();

		const banner = adapter.controls.value.find((control) => control.type === 'banner');
		expect(banner).toMatchObject({ type: 'banner', title: `${P}wizard.errors.inventory`, message: `${P}wizard.errors.consoleUnavailable` });
		expect(banner && 'link' in banner && banner.link?.to).toMatchObject({ params: { plugin: 'devices-unifi-protect-plugin' } });
		expect(adapter.controls.value.some((control) => control.type === 'action' && control.id === 'refresh')).toBe(true);
		expect(adapter.ready.value).toBe(true);
		expect(adapter.rows.value).toEqual([]);
	});

	it('shows only the title, without a repeated message, when the inventory fails generically', async () => {
		inventory.fetch.mockRejectedValue(new ProtectApiException('secret reason', 500));

		const adapter = useDevicesWizard();
		await adapter.start();

		const banner = adapter.controls.value.find((control) => control.type === 'banner');
		expect(banner).toMatchObject({ type: 'banner', title: `${P}wizard.errors.inventory` });
		expect(banner).not.toHaveProperty('message');
	});

	it('declares selection-only confirmation and a new session per scan', async () => {
		const adapter = useDevicesWizard();

		expect(adapter.confirmationMode).toBe('selection-only');
		expect(adapter.capabilities).toEqual({ addMore: true });
		expect(adapter.sessionKey?.value).toBeNull();

		await adapter.start();
		expect(adapter.sessionKey?.value).toBe('protect-session-1');

		await adapter.restart!();
		expect(adapter.sessionKey?.value).toBe('protect-session-2');
		expect(adapter.columns.map((column) => column.key)).toEqual(['kind', 'mapping', 'streams', 'stream', 'notes']);
	});

	it('sends stream options for cameras only and no names', async () => {
		setInventory([device('cam'), device('sens', { modelKey: 'sensor' as never })]);
		inventory.adoptBatch.mockResolvedValue([adopted('cam'), adopted('sens')]);

		const adapter = useDevicesWizard();
		await adapter.start();
		await adapter.adopt([
			{ key: 'cam', name: 'Device cam', category: 'camera' as never, options: { streamEnabled: false } },
			{ key: 'sens', name: 'Device sens', category: 'sensor' as never },
		]);

		expect(inventory.adoptBatch.mock.calls[0]?.[0]).toEqual([
			{ deviceId: 'cam', modelKey: 'camera', stream: { enabled: false } },
			{ deviceId: 'sens', modelKey: 'sensor' },
		]);
		expect(inventory.adoptBatch.mock.calls[0]?.[1]).toBeInstanceOf(AbortSignal);
	});

	it('loads the spaces with the devices and offers rooms only', async () => {
		spacesStore.findAll.mockReturnValue([
			{ id: 'r1', name: 'Kitchen', type: 'room' },
			{ id: 'z1', name: 'Upstairs', type: 'zone' },
			{ id: 'r2', name: 'Hall', type: 'room' },
		]);

		const adapter = useDevicesWizard();
		await adapter.start();

		expect(spacesStore.fetch).toHaveBeenCalledTimes(1);
		const space = adapter.rows.value[0]?.options?.find((option) => option.key === 'spaceId');
		expect(space?.kind === 'select' && space.choices.map((choice) => choice.value)).toEqual(['keep', 'r1', 'r2']);
	});

	it('gives an adopted row its current room name in the keep label', async () => {
		setInventory([device('a', { adopted: true, adoptedDeviceId: 'p1' })]);
		devicesStore.findById.mockReturnValue({ name: 'Panel cam', roomId: 'r1' });
		spacesStore.findById.mockImplementation((id: string) => (id === 'r1' ? { id: 'r1', name: 'Kitchen', type: 'room' } : null));

		const adapter = useDevicesWizard();
		await adapter.start();

		const space = adapter.rows.value[0]?.options?.find((option) => option.key === 'spaceId');
		expect(space?.kind === 'select' && space.choices[0]?.label).toBe(`${P}wizard.options.spaceKeep:${JSON.stringify({ space: 'Kitchen' })}`);
	});

	it('still loads the rows with only the keep choice when the spaces fetch fails', async () => {
		spacesStore.findAll.mockReturnValue([{ id: 'r1', name: 'Kitchen', type: 'room' }]);
		spacesStore.fetch.mockRejectedValue(new Error('spaces down'));

		const adapter = useDevicesWizard();
		await adapter.start();

		expect(adapter.controls.value.some((control) => control.type === 'banner')).toBe(false);
		expect(adapter.rows.value).toHaveLength(1);
		const space = adapter.rows.value[0]?.options?.find((option) => option.key === 'spaceId');
		expect(space?.kind === 'select' && space.choices.map((choice) => choice.value)).toEqual(['keep']);
	});

	it('warns once that the rooms are unavailable and offers them again after a successful rescan', async () => {
		spacesStore.findAll.mockReturnValue([{ id: 'r1', name: 'Kitchen', type: 'room' }]);
		spacesStore.fetch.mockRejectedValueOnce(new Error('spaces down'));

		const adapter = useDevicesWizard();
		await adapter.start();
		await vi.waitFor(() => expect(flashMessage.warning).toHaveBeenCalledTimes(1));

		expect(flashMessage.warning).toHaveBeenCalledWith(`${P}wizard.errors.roomsUnavailable`);
		const choices = () => {
			const space = adapter.rows.value[0]?.options?.find((option) => option.key === 'spaceId');
			return space?.kind === 'select' ? space.choices.map((choice) => choice.value) : [];
		};
		expect(choices()).toEqual(['keep']);

		await adapter.restart!();
		await vi.waitFor(() => expect(choices()).toEqual(['keep', 'r1']));
		expect(flashMessage.warning).toHaveBeenCalledTimes(1);
	});

	it('does not wait for a stalled spaces fetch and warns when its deadline expires', async () => {
		vi.useFakeTimers();
		try {
			spacesStore.fetch.mockReturnValue(new Promise(() => undefined));

			const adapter = useDevicesWizard();
			await adapter.start();

			expect(adapter.rows.value).toHaveLength(1);
			expect(adapter.ready.value).toBe(true);
			expect(flashMessage.warning).not.toHaveBeenCalled();

			await vi.advanceTimersByTimeAsync(PROTECT_SPACES_DEADLINE_MS);

			expect(flashMessage.warning).toHaveBeenCalledTimes(1);
			expect(flashMessage.warning).toHaveBeenCalledWith(`${P}wizard.errors.roomsUnavailable`);
		} finally {
			vi.useRealTimers();
		}
	});

	it('stops quietly when dispose aborts a pending spaces fetch', async () => {
		vi.useFakeTimers();
		try {
			spacesStore.fetch.mockReturnValue(new Promise(() => undefined));

			const adapter = useDevicesWizard();
			await adapter.start();
			await adapter.dispose!();
			await vi.advanceTimersByTimeAsync(PROTECT_SPACES_DEADLINE_MS * 2);

			expect(flashMessage.warning).not.toHaveBeenCalled();
			expect(flashMessage.error).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it('offers no cached rooms until the room lookup lands', async () => {
		spacesStore.findAll.mockReturnValue([{ id: 'r1', name: 'Kitchen', type: 'room' }]);
		let land: (value: unknown[]) => void = () => undefined;
		spacesStore.fetch.mockReturnValue(new Promise((resolve) => (land = resolve)));

		const adapter = useDevicesWizard();
		await adapter.start();

		expect(spaceChoices(adapter)).toEqual(['keep']);

		land([]);
		await vi.waitFor(() => expect(spaceChoices(adapter)).toEqual(['keep', 'r1']));
	});

	it('waits out a spaces fetch already running and then makes its own request', async () => {
		spacesStore.findAll.mockReturnValue([{ id: 'r1', name: 'Kitchen', type: 'room' }]);
		spacesBusy.value = true;

		const adapter = useDevicesWizard();
		await adapter.start();

		expect(spacesStore.fetch).not.toHaveBeenCalled();
		expect(spaceChoices(adapter)).toEqual(['keep']);

		spacesBusy.value = false;
		await vi.waitFor(() => expect(spaceChoices(adapter)).toEqual(['keep', 'r1']));
		expect(spacesStore.fetch).toHaveBeenCalledTimes(1);
	});

	it('warns when a spaces fetch already running outlasts the deadline', async () => {
		vi.useFakeTimers();
		try {
			spacesBusy.value = true;

			const adapter = useDevicesWizard();
			await adapter.start();
			await vi.advanceTimersByTimeAsync(PROTECT_SPACES_DEADLINE_MS);

			expect(flashMessage.warning).toHaveBeenCalledWith(`${P}wizard.errors.roomsUnavailable`);
			expect(spacesStore.fetch).not.toHaveBeenCalled();
			expect(spaceChoices(adapter)).toEqual(['keep']);
		} finally {
			vi.useRealTimers();
		}
	});

	it('does not call an unresolved current room absent', async () => {
		setInventory([device('a', { adopted: true, adoptedDeviceId: 'p1' })]);
		devicesStore.findById.mockReturnValue({ name: 'Panel cam', roomId: 'r1' });
		spacesStore.fetch.mockRejectedValue(new Error('spaces down'));

		const adapter = useDevicesWizard();
		await adapter.start();

		const space = adapter.rows.value[0]?.options?.find((option) => option.key === 'spaceId');
		expect(space?.kind === 'select' && space.choices[0]?.label).toBe(`${P}wizard.options.spaceKeepUnknown`);
	});

	it('offers a hidden adopted device only the keep choice', async () => {
		setInventory([device('a', { adopted: true, adoptedDeviceId: 'p1' })]);
		devicesStore.findById.mockReturnValue({ name: 'Panel cam', roomId: null, hidden: true });
		spacesStore.findAll.mockReturnValue([{ id: 'r1', name: 'Kitchen', type: 'room' }]);

		const adapter = useDevicesWizard();
		await adapter.start();

		const space = adapter.rows.value[0]?.options?.find((option) => option.key === 'spaceId');
		expect(space?.kind === 'select' && space.choices.map((choice) => choice.value)).toEqual(['keep']);
	});

	it('passes the chosen space to the store in the adopt call', async () => {
		setInventory([device('sens', { modelKey: 'sensor' as never })]);
		inventory.adoptBatch.mockResolvedValue([adopted('sens')]);

		const adapter = useDevicesWizard();
		await adapter.start();
		await adapter.adopt([{ key: 'sens', name: 'Device sens', category: 'sensor' as never, options: { spaceId: 'r1' } }]);

		expect(inventory.adoptBatch.mock.calls[0]?.[0]).toEqual([{ deviceId: 'sens', modelKey: 'sensor', spaceId: 'r1' }]);
	});

	it('keeps the first chunk results and fails the rest when a later chunk fails', async () => {
		const ids = Array.from({ length: 11 }, (_, index) => `d${index}`);
		setInventory(ids.map((id) => device(id)));
		inventory.adoptBatch.mockImplementation(async () => {
			inventory.adoptionResults = ids.slice(0, 10).map((id) => adopted(id));
			throw new ProtectApiException('rtsps://token', 503);
		});

		const adapter = useDevicesWizard();
		await adapter.start();
		const results = await adapter.adopt(selectionOf(ids));

		expect(results).toHaveLength(11);
		expect(results.slice(0, 10).every((result) => result.status === 'created')).toBe(true);
		expect(results[10]).toMatchObject({ key: 'd10', status: 'failed', error: `${P}wizard.errors.consoleUnavailable` });
		expect(flashMessage.error).toHaveBeenCalledTimes(1);
		expect(flashMessage.error).toHaveBeenCalledWith(`${P}wizard.errors.consoleUnavailable`);
		expect(adapter.results.value).toHaveLength(11);
	});

	it('reports unanswered devices as failed after an adoption timeout', async () => {
		setInventory([device('a'), device('b')]);
		inventory.adoptBatch.mockRejectedValue(new ProtectTimeoutException('late'));

		const adapter = useDevicesWizard();
		await adapter.start();
		const results = await adapter.adopt(selectionOf(['a', 'b']));

		expect(results.map((result) => [result.key, result.status, result.error])).toEqual([
			['a', 'failed', `${P}wizard.errors.adoptionTimeout`],
			['b', 'failed', `${P}wizard.errors.adoptionTimeout`],
		]);
		expect(adapter.busy.value).toBe(false);
		expect(flashMessage.error).toHaveBeenCalledTimes(1);
	});

	it('sends only the failed device when adopt is called again after a later-chunk failure', async () => {
		const ids = Array.from({ length: 11 }, (_, index) => `d${index}`);
		setInventory(ids.map((id) => device(id)));
		inventory.adoptBatch.mockImplementationOnce(async () => {
			inventory.adoptionResults = ids.slice(0, 10).map((id) => adopted(id));
			throw new ProtectApiException('rtsps://token', 503);
		});
		inventory.adoptBatch.mockImplementationOnce(async () => {
			inventory.adoptionResults = [adopted('d10')];

			return inventory.adoptionResults;
		});

		const adapter = useDevicesWizard();
		await adapter.start();
		await adapter.adopt(selectionOf(ids));
		const retry = await adapter.adopt(selectionOf(['d10']));

		expect(inventory.adoptBatch).toHaveBeenCalledTimes(2);
		expect((inventory.adoptBatch.mock.calls[1]?.[0] as Array<{ deviceId: string }>).map((item) => item.deviceId)).toEqual(['d10']);
		expect(retry.map((result) => [result.key, result.status])).toEqual([['d10', 'created']]);
	});

	it.each([
		['a network error', () => new TypeError('Failed to fetch')],
		['an unparseable response', () => new ProtectValidationException('bad body')],
		['a 500 response', () => new ProtectApiException('boom', 500)],
		['a 502 response', () => new ProtectApiException('gateway', 502)],
	])('resolves with every device failed as outcome unknown after %s on the first chunk', async (_label, makeError) => {
		setInventory([device('a'), device('b')]);
		inventory.adoptBatch.mockRejectedValue(makeError());

		const adapter = useDevicesWizard();
		await adapter.start();

		const results = await adapter.adopt(selectionOf(['a', 'b']));

		expect(results.map((result) => [result.key, result.status, result.error])).toEqual([
			['a', 'failed', `${P}wizard.errors.adoptionUnknown`],
			['b', 'failed', `${P}wizard.errors.adoptionUnknown`],
		]);
		expect(flashMessage.error).toHaveBeenCalledTimes(1);
		expect(flashMessage.error).toHaveBeenCalledWith(`${P}wizard.errors.adoptionUnknown`);
		expect(adapter.busy.value).toBe(false);
	});

	// Only a definite refusal before any adoption (4xx, or 503 when the console is not connected) may reject; the shell then keeps Confirm.
	it.each([400, 404, 422, 499, 503])('rejects so the shell keeps Confirm when the request is refused with %i', async (code) => {
		setInventory([device('a')]);
		inventory.adoptBatch.mockRejectedValue(new ProtectApiException('refused', code));

		const adapter = useDevicesWizard();
		await adapter.start();

		await expect(adapter.adopt(selectionOf(['a']))).rejects.toBeInstanceOf(ProtectApiException);
		expect(flashMessage.error).toHaveBeenCalledTimes(1);
		expect(adapter.busy.value).toBe(false);
	});

	it('aborts the load and the adoption on dispose', async () => {
		let loadSignal: AbortSignal | undefined;
		let adoptSignal: AbortSignal | undefined;
		inventory.fetch.mockImplementation((signal?: AbortSignal) => {
			loadSignal = signal;
			return new Promise(() => undefined);
		});
		inventory.adoptBatch.mockImplementation((_items: unknown, signal?: AbortSignal) => {
			adoptSignal = signal;
			return new Promise(() => undefined);
		});

		const adapter = useDevicesWizard();
		void adapter.start();
		void adapter.adopt(selectionOf(['a']));
		await vi.waitFor(() => expect(adoptSignal).toBeDefined());
		await vi.waitFor(() => expect(loadSignal).toBeDefined());
		await adapter.dispose!();

		expect(loadSignal?.aborted).toBe(true);
		expect(adoptSignal?.aborted).toBe(true);
	});

	it('does not publish the rows of a load that a restart replaced', async () => {
		let releaseOld!: () => void;
		setInventory([device('old')]);
		inventory.preview.mockImplementationOnce(
			(_device: unknown, signal?: AbortSignal) =>
				new Promise((resolve, reject) => {
					releaseOld = () => (signal?.aborted ? reject(signal.reason) : resolve(preview()));
				})
		);

		const adapter = useDevicesWizard();
		const first = adapter.start();
		await vi.waitFor(() => expect(inventory.preview).toHaveBeenCalledTimes(1));
		const oldSignal = inventory.preview.mock.calls[0]?.[1] as AbortSignal;

		setInventory([device('new')]);
		const second = adapter.restart!();
		expect(oldSignal.aborted).toBe(true);
		releaseOld();
		await Promise.all([first, second]);

		expect(adapter.rows.value.map((row) => row.key)).toEqual(['new']);
		expect(adapter.sessionKey?.value).toBe('protect-session-1');
	});
});
