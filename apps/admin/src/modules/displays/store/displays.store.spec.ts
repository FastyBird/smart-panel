import { createPinia, setActivePinia } from 'pinia';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DisplaysApiException } from '../displays.exceptions';

import { useDisplays } from './displays.store';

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
}));

const ID = '00000000-0000-4000-8000-00000000d001';

const deferred = <T = unknown>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void } => {
	let resolve: (value: T) => void = () => undefined;
	let reject: (reason: unknown) => void = () => undefined;

	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});

	return { promise, resolve, reject };
};

const notFound = { data: undefined, error: { message: 'Not found' }, response: { status: 404 } };

const displayData = (name: string): Record<string, unknown> => ({
	id: ID,
	mac_address: 'aa:bb:cc:dd:ee:ff',
	name,
	version: '1.0.0',
	created_at: '2026-12-01T10:00:00Z',
});

const displayResponse = (name: string): unknown => ({ data: { data: displayData(name) }, error: undefined, response: { status: 200 } });

const listResponse = (name: string): unknown => ({ data: { data: [displayData(name)] }, error: undefined, response: { status: 200 } });

// Loads the display the way the detail page does
const seed = async (store: ReturnType<typeof useDisplays>): Promise<void> => {
	mockBackendClient.GET.mockResolvedValueOnce({
		data: { data: { id: ID, mac_address: 'aa:bb:cc:dd:ee:ff', name: 'Kitchen', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' } },
		error: undefined,
		response: { status: 200 },
	});

	await store.get({ id: ID });
};

// A read-back that does not settle schedules retries: none may fire into a later test
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
	vi.useRealTimers();
});

it('patches just the requested preference without replaying unrelated hardware or assignment', async () => {
	setActivePinia(createPinia());
	const store = useDisplays();
	await seed(store);
	mockBackendClient.PATCH.mockResolvedValueOnce(displayResponse('Kitchen'));
	await store.edit({ id: ID, data: { brightness: 0 } });
	expect(JSON.parse(JSON.stringify(mockBackendClient.PATCH.mock.calls[0][1].body))).toEqual({ data: { brightness: 0 } });
});

describe('Displays store remove', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		vi.resetAllMocks();
	});

	it('puts the display back when the delete request gets no response and the refresh fails too', async () => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await expect(store.remove({ id: ID })).rejects.toBeInstanceOf(DisplaysApiException);

		expect(store.findById(ID)?.name).toBe('Kitchen');
	});

	it('puts the display back when the delete request fails with an error response and the refresh fails', async () => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.DELETE.mockResolvedValueOnce({ error: { message: 'boom' }, response: { status: 500 } });
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await expect(store.remove({ id: ID })).rejects.toMatchObject({ code: 500 });

		expect(store.findById(ID)).not.toBeNull();
	});

	it('completes the removal when the refresh after a failed delete says the display is gone', async () => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

		await expect(store.remove({ id: ID })).resolves.toBe(true);

		expect(store.findById(ID)).toBeNull();
	});

	it('sends a fresh refresh after a failed delete instead of reusing an older pending read', async () => {
		const store = useDisplays();

		await seed(store);

		const older = deferred();

		// The detail page's read is still on its way when the removal starts
		mockBackendClient.GET.mockReturnValueOnce(older.promise);
		const staleRead = store.get({ id: ID });

		mockBackendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

		const removal = store.remove({ id: ID });

		// The recovery read is its own request and its 404 completes the removal
		await expect(removal).resolves.toBe(true);
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);

		// The older read lands afterwards and does not bring the display back
		older.resolve(displayResponse('Kitchen'));
		await expect(staleRead).rejects.toMatchObject({ code: 404 });

		expect(store.findById(ID)).toBeNull();
	});

	it('keeps the removal lock until the refresh after a failed delete settles', async () => {
		const store = useDisplays();

		await seed(store);

		let rejectGet: (reason: unknown) => void = () => undefined;

		mockBackendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockReturnValueOnce(
			new Promise((_, reject) => {
				rejectGet = reject;
			})
		);

		const removal = store.remove({ id: ID });

		// The DELETE failed and the record is back while the refresh is pending: a second removal must not start.
		// The seed made the first GET, so the second one is the refresh
		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

		expect(store.findById(ID)?.name).toBe('Kitchen');

		await expect(store.remove({ id: ID })).rejects.toThrow('Display is already being removed.');
		expect(mockBackendClient.DELETE).toHaveBeenCalledTimes(1);

		rejectGet(new TypeError('Failed to fetch'));

		await expect(removal).rejects.toBeInstanceOf(DisplaysApiException);
		expect(store.findById(ID)?.name).toBe('Kitchen');
	});

	it('does not bring the display back when a deletion event arrived while the failed delete was pending', async () => {
		const store = useDisplays();

		await seed(store);

		let rejectDelete: (reason: unknown) => void = () => undefined;

		mockBackendClient.DELETE.mockReturnValueOnce(
			new Promise((_, reject) => {
				rejectDelete = reject;
			})
		);
		mockBackendClient.GET.mockRejectedValue(new TypeError('Failed to fetch'));

		const removal = store.remove({ id: ID });

		// Another client deleted the display: the socket event lands while this DELETE is in flight
		store.unset({ id: ID });

		rejectDelete(new TypeError('Failed to fetch'));

		await expect(removal).resolves.toBe(true);

		expect(store.findById(ID)).toBeNull();
	});

	it('drops a display an older read put back after the deletion event when the delete then fails', async () => {
		const store = useDisplays();

		await seed(store);

		let resolveGet: (value: unknown) => void = () => undefined;
		let rejectDelete: (reason: unknown) => void = () => undefined;

		// The detail page's read is still on its way when the removal starts
		mockBackendClient.GET.mockReturnValueOnce(
			new Promise((resolve) => {
				resolveGet = resolve;
			})
		);
		const staleRead = store.get({ id: ID });

		mockBackendClient.DELETE.mockReturnValueOnce(
			new Promise((_, reject) => {
				rejectDelete = reject;
			})
		);

		const removal = store.remove({ id: ID });

		// Another client deleted the display, then the older read lands and stores it again
		store.unset({ id: ID });

		resolveGet({
			data: { data: { id: ID, mac_address: 'aa:bb:cc:dd:ee:ff', name: 'Kitchen', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' } },
			error: undefined,
			response: { status: 200 },
		});
		await expect(staleRead).rejects.toMatchObject({ code: 404 });

		rejectDelete(new TypeError('Failed to fetch'));

		await expect(removal).resolves.toBe(true);

		expect(store.findById(ID)).toBeNull();
	});

	it.each([
		['succeeds with the stale record', 'resolve'],
		['fails', 'reject'],
	])('does not bring the display back when a deletion event arrived while the refresh after a failed delete %s', async (_, outcome) => {
		const store = useDisplays();

		await seed(store);

		let settleGet: () => void = () => undefined;

		mockBackendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockReturnValueOnce(
			new Promise((resolve, reject) => {
				settleGet = (): void =>
					outcome === 'resolve'
						? resolve({
								data: { data: { id: ID, mac_address: 'aa:bb:cc:dd:ee:ff', name: 'Kitchen', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' } },
								error: undefined,
								response: { status: 200 },
							})
						: reject(new TypeError('Failed to fetch'));
			})
		);

		const removal = store.remove({ id: ID });

		// The DELETE failed and the refresh is on its way when another client's deletion lands
		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

		store.unset({ id: ID });

		settleGet();

		await expect(removal).resolves.toBe(true);

		expect(store.findById(ID)).toBeNull();
	});

	it.each([
		['a detail read', 'get'],
		['a list read', 'fetch'],
	])('does not let %s sent before a successful delete bring the display back', async (_, kind) => {
		const store = useDisplays();

		await seed(store);

		const whilePending = deferred();
		const del = deferred();

		const read = (): Promise<unknown> => (kind === 'get' ? store.get({ id: ID }) : store.fetch());

		// One read lands while the DELETE is pending, the other once it has succeeded
		mockBackendClient.GET.mockReturnValueOnce(whilePending.promise);
		const first = read();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = store.remove({ id: ID });

		whilePending.resolve(kind === 'get' ? displayResponse('Kitchen') : listResponse('Kitchen'));
		await first;

		expect(store.findById(ID)).toBeNull();

		del.resolve({ response: { status: 204 } });
		await expect(removal).resolves.toBe(true);

		expect(store.findById(ID)).toBeNull();
	});

	it('does not let a read sent before a successful delete restore the display when it lands afterwards', async () => {
		const store = useDisplays();

		await seed(store);

		const older = deferred();

		mockBackendClient.GET.mockReturnValueOnce(older.promise);
		const staleList = store.fetch();

		mockBackendClient.DELETE.mockResolvedValueOnce({ response: { status: 204 } });

		await expect(store.remove({ id: ID })).resolves.toBe(true);

		older.resolve(listResponse('Kitchen'));
		await staleList;

		expect(store.findById(ID)).toBeNull();
	});

	it('keeps a display an event recreated while its delete was on its way', async () => {
		const store = useDisplays();

		await seed(store);

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = store.remove({ id: ID });

		store.onEvent({ id: ID, data: displayData('Recreated') });

		// The read back finds the recreated display
		mockBackendClient.GET.mockResolvedValueOnce(displayResponse('Recreated'));

		del.resolve({ response: { status: 204 } });

		await expect(removal).resolves.toBe(true);

		expect(store.findById(ID)?.name).toBe('Recreated');
	});

	it('keeps a display an event recreated while its bulk removal was on its way', async () => {
		const store = useDisplays();

		await seed(store);

		const bulk = deferred();

		mockBackendClient.POST.mockReturnValueOnce(bulk.promise);
		const removal = store.bulkRemove({ ids: [ID] });

		store.onEvent({ id: ID, data: displayData('Recreated') });

		// The read back finds the recreated display
		mockBackendClient.GET.mockResolvedValueOnce(listResponse('Recreated'));

		bulk.resolve({ data: { data: { succeeded: [ID], failed: [] } }, error: undefined });

		await expect(removal).resolves.toEqual({ succeeded: [ID], failed: [] });

		expect(store.findById(ID)?.name).toBe('Recreated');
	});

	it('drops a display an event renamed while its delete was on its way once the read back finds it gone', async () => {
		const store = useDisplays();

		await seed(store);

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = store.remove({ id: ID });

		// Renamed by another admin before the server deleted it; the deletion event has not arrived
		store.onEvent({ id: ID, data: displayData('Renamed') });

		mockBackendClient.GET.mockResolvedValueOnce(notFound);

		del.resolve({ response: { status: 204 } });

		await expect(removal).resolves.toBe(true);

		expect(store.findById(ID)).toBeNull();
	});

	it('retries the read back of a confirmed deletion when it fails, and drops the display once it finds it gone', async () => {
		const store = useDisplays();

		await seed(store);

		vi.useFakeTimers();

		try {
			const del = deferred();

			mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: ID });

			store.onEvent({ id: ID, data: displayData('Renamed') });

			// The first read back fails: the confirmed deletion stays pending instead of keeping the display for good
			mockBackendClient.GET.mockResolvedValueOnce({ data: undefined, error: { message: 'Unavailable' }, response: { status: 503 } });
			mockBackendClient.GET.mockResolvedValueOnce(notFound);

			del.resolve({ response: { status: 204 } });

			await expect(removal).resolves.toBe(true);

			expect(store.findById(ID)?.name).toBe('Renamed');

			await vi.advanceTimersByTimeAsync(2000);

			expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
			expect(store.findById(ID)).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('waits as long as a throttled read back asks before reading the display again', async () => {
		const store = useDisplays();

		await seed(store);

		vi.useFakeTimers();

		try {
			const del = deferred();

			mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: ID });

			store.onEvent({ id: ID, data: displayData('Renamed') });

			// The detail read limit is used up: the backend asks to wait 20 seconds
			mockBackendClient.GET.mockResolvedValueOnce({
				data: undefined,
				error: { message: 'Too Many Requests' },
				response: { status: 429, headers: new Headers({ 'Retry-After': '20' }) },
			});
			mockBackendClient.GET.mockResolvedValueOnce(notFound);

			del.resolve({ response: { status: 204 } });

			await expect(removal).resolves.toBe(true);

			await vi.advanceTimersByTimeAsync(19_999);

			expect(store.findById(ID)?.name).toBe('Renamed');

			await vi.advanceTimersByTimeAsync(1);

			expect(store.findById(ID)).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('drops a display an event renamed while its bulk removal was on its way once the read back finds it gone', async () => {
		const store = useDisplays();

		await seed(store);

		const bulk = deferred();

		mockBackendClient.POST.mockReturnValueOnce(bulk.promise);
		const removal = store.bulkRemove({ ids: [ID] });

		store.onEvent({ id: ID, data: displayData('Renamed') });

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] }, error: undefined, response: { status: 200 } });

		bulk.resolve({ data: { data: { succeeded: [ID], failed: [] } }, error: undefined });

		await expect(removal).resolves.toEqual({ succeeded: [ID], failed: [] });

		expect(store.findById(ID)).toBeNull();
		expect(store.semaphore.deleting).toEqual([]);
	});

	it('leaves the cache as it was when one display of the list cannot be read', async () => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.GET.mockResolvedValueOnce({
			data: { data: [displayData('Renamed'), { ...displayData('Broken'), id: '00000000-0000-4000-8000-00000000d002', version: '' }] },
			error: undefined,
			response: { status: 200 },
		});

		await expect(store.fetch()).rejects.toThrow();

		expect(store.findById(ID)?.name).toBe('Kitchen');
	});

	it('removes a display named twice in a bulk removal once and frees its lock', async () => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.POST.mockResolvedValueOnce({ data: { data: { succeeded: [ID], failed: [] } }, error: undefined });

		await expect(store.bulkRemove({ ids: [ID, ID] })).resolves.toEqual({ succeeded: [ID], failed: [] });

		expect(mockBackendClient.POST.mock.calls[0][1]).toEqual({ body: { data: { ids: [ID] } } });
		expect(store.findById(ID)).toBeNull();

		// Loaded again, the display is free for another removal
		await seed(store);

		mockBackendClient.DELETE.mockResolvedValueOnce({ response: { status: 204 } });

		await expect(store.remove({ id: ID })).resolves.toBe(true);
	});

	it('reports a display that is already being removed as not removed by a bulk removal', async () => {
		const store = useDisplays();

		await seed(store);

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = store.remove({ id: ID });

		// The failed DELETE put the record back and its refresh is on its way when a bulk removal selects it
		const refresh = deferred();

		mockBackendClient.GET.mockReturnValueOnce(refresh.promise);
		del.reject(new TypeError('Failed to fetch'));
		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

		expect(store.findById(ID)).not.toBeNull();

		await expect(store.bulkRemove({ ids: [ID] })).resolves.toEqual({
			succeeded: [],
			failed: [{ id: ID, reason: 'Display is already being removed.' }],
		});
		expect(mockBackendClient.POST).not.toHaveBeenCalled();

		// The first removal still owns its lock until its refresh settles
		await expect(store.remove({ id: ID })).rejects.toThrow('Display is already being removed.');
		expect(store.semaphore.deleting).toEqual([ID]);

		refresh.reject(new TypeError('Failed to fetch'));
		await expect(removal).rejects.toBeInstanceOf(DisplaysApiException);

		expect(store.semaphore.deleting).toEqual([]);
	});

	it('puts the previous display back when its update request throws and the read back fails too', async () => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await expect(store.edit({ id: ID, data: { name: 'Mine' } } as never)).rejects.toThrow('Failed to update display.');

		expect(store.findById(ID)?.name).toBe('Kitchen');
		expect(store.semaphore.updating).toEqual([]);
	});

	it('refuses to save a display while a bulk removal of it is pending', async () => {
		const store = useDisplays();

		await seed(store);

		const bulk = deferred();

		mockBackendClient.POST.mockReturnValueOnce(bulk.promise);
		const removal = store.bulkRemove({ ids: [ID] });

		// The bulk removal keeps the display in the store until it settles, but holds its lock
		expect(store.findById(ID)).not.toBeNull();

		await expect(store.save({ id: ID })).rejects.toThrow('Display is already being removed.');
		expect(mockBackendClient.POST).toHaveBeenCalledTimes(1);

		bulk.resolve({ data: { data: { succeeded: [ID], failed: [] } }, error: undefined, response: { status: 200 } });

		await expect(removal).resolves.toEqual({ succeeded: [ID], failed: [] });
		expect(store.findById(ID)).toBeNull();
	});

	it('refuses to edit or remove a display while its creation is pending', async () => {
		const store = useDisplays();

		const post = deferred();

		mockBackendClient.POST.mockReturnValueOnce(post.promise);
		const creation = store.add({ id: ID, draft: false, data: { macAddress: 'aa:bb:cc:dd:ee:ff', name: 'Kitchen', version: '1.0.0' } } as never);

		await expect(store.remove({ id: ID })).rejects.toThrow('Display is already being created.');
		await expect(store.edit({ id: ID, data: { name: 'Mine' } } as never)).rejects.toThrow('Display is already being created.');
		await expect(store.bulkRemove({ ids: [ID] })).resolves.toEqual({
			succeeded: [],
			failed: [{ id: ID, reason: 'Display is already being created.' }],
		});
		expect(mockBackendClient.DELETE).not.toHaveBeenCalled();
		expect(mockBackendClient.PATCH).not.toHaveBeenCalled();
		expect(mockBackendClient.POST).toHaveBeenCalledTimes(1);

		post.resolve({ data: { data: { display: displayData('Kitchen') } }, error: undefined, response: { status: 201 } });
		await creation;

		// Settled: the lock is free again
		mockBackendClient.DELETE.mockResolvedValueOnce({ response: { status: 204 } });

		await expect(store.remove({ id: ID })).resolves.toBe(true);
	});

	it('refuses to remove a display while its update is pending, and to update it while its removal is pending', async () => {
		const store = useDisplays();

		await seed(store);

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = store.edit({ id: ID, data: { name: 'Mine' } } as never);

		await expect(store.remove({ id: ID })).rejects.toThrow('Display is already being updated.');
		expect(mockBackendClient.DELETE).not.toHaveBeenCalled();
		expect(store.findById(ID)?.name).toBe('Mine');

		await expect(store.bulkRemove({ ids: [ID] })).resolves.toEqual({
			succeeded: [],
			failed: [{ id: ID, reason: 'Display is already being updated.' }],
		});
		expect(mockBackendClient.POST).not.toHaveBeenCalled();

		patch.resolve(displayResponse('Mine'));
		await edit;

		const del = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(del.promise);
		const removal = store.remove({ id: ID });

		await expect(store.edit({ id: ID, data: { name: 'Other' } } as never)).rejects.toThrow('Display is already being removed.');

		// The DELETE fails and its refresh fails too: the record it took comes back
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		del.resolve({ error: { message: 'boom' }, response: { status: 500 } });

		await expect(removal).rejects.toBeInstanceOf(DisplaysApiException);
		expect(store.findById(ID)?.name).toBe('Mine');
	});
});

describe('Displays store ordering', () => {
	beforeEach(() => {
		setActivePinia(createPinia());
		vi.resetAllMocks();
	});

	it('does not let an older list overwrite an event or restore a display deleted by an event', async () => {
		const store = useDisplays();

		await seed(store);

		const OTHER = '00000000-0000-4000-8000-00000000d002';

		store.onEvent({ id: OTHER, data: { id: OTHER, mac_address: '11:22:33:44:55:66', name: 'Hall', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' } });

		const older = deferred();

		mockBackendClient.GET.mockReturnValueOnce(older.promise);
		const list = store.fetch();

		// While the list is on its way, one display is renamed and the other deleted by another admin
		store.onEvent({ id: ID, data: { id: ID, mac_address: 'aa:bb:cc:dd:ee:ff', name: 'Renamed', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' } });
		store.unset({ id: OTHER });

		older.resolve({
			data: {
				data: [
					{ id: ID, mac_address: 'aa:bb:cc:dd:ee:ff', name: 'Kitchen', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' },
					{ id: OTHER, mac_address: '11:22:33:44:55:66', name: 'Hall', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' },
				],
			},
			error: undefined,
			response: { status: 200 },
		});
		await list;

		expect(store.findById(ID)?.name).toBe('Renamed');
		expect(store.findById(OTHER)).toBeNull();
	});

	it('drops a display a newer list no longer has, but keeps drafts', async () => {
		const store = useDisplays();

		await seed(store);

		const DRAFT = '00000000-0000-4000-8000-00000000d003';

		await store.add({ id: DRAFT, draft: true, data: { macAddress: '11:22:33:44:55:77', name: 'Draft', version: '1.0.0' } } as never);

		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] }, error: undefined, response: { status: 200 } });

		await store.fetch();

		expect(store.findById(ID)).toBeNull();
		expect(store.findById(DRAFT)).not.toBeNull();
	});

	it('does not let an edit response overwrite an event that landed after the request was sent', async () => {
		const store = useDisplays();

		await seed(store);

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = store.edit({ id: ID, data: { name: 'Mine' } } as never);

		store.onEvent({ id: ID, data: { id: ID, mac_address: 'aa:bb:cc:dd:ee:ff', name: 'Theirs', version: '1.0.0', created_at: '2026-12-01T10:00:00Z' } });

		patch.resolve(displayResponse('Mine'));
		await edit;

		expect(store.findById(ID)?.name).toBe('Theirs');
	});

	it('reads a display back after its edit when a list refused meanwhile no longer had it, and drops it once found gone', async () => {
		const store = useDisplays();

		await seed(store);

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = store.edit({ id: ID, data: { name: 'Mine' } } as never);

		// Deleted elsewhere after the edit committed; the list is refused while the edit is pending and its event is missed
		mockBackendClient.GET.mockResolvedValueOnce({ data: { data: [] }, error: undefined, response: { status: 200 } });
		await store.fetch();

		expect(store.findById(ID)).not.toBeNull();

		mockBackendClient.GET.mockResolvedValueOnce(notFound);
		patch.resolve(displayResponse('Mine'));
		await edit;

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(3);
		expect(store.findById(ID)).toBeNull();
	});
});

describe('Displays store writes an event blocks', () => {
	const createData = { macAddress: 'aa:bb:cc:dd:ee:ff', name: 'Mine', version: '1.0.0' };

	const registered = (name: string): unknown => ({ data: { data: { display: displayData(name) } }, error: undefined, response: { status: 201 } });

	// The server registers a display under an ID of its own, never under the local one
	const LOCAL = '00000000-0000-4000-8000-00000000d00f';

	// Each starts its write with the event's older name in the way of the response
	const writes: [string, (store: ReturnType<typeof useDisplays>) => Promise<{ run: () => Promise<unknown>; answer: () => unknown; method: 'POST' | 'PATCH' }>][] = [
		[
			'edit',
			async (store) => {
				await seed(store);

				return { run: () => store.edit({ id: ID, data: { name: 'Mine' } } as never), answer: () => displayResponse('Mine'), method: 'PATCH' };
			},
		],
		[
			'create',
			(store) =>
				Promise.resolve({
					run: () => store.add({ id: LOCAL, draft: false, data: createData } as never),
					answer: () => registered('Mine'),
					method: 'POST',
				}),
		],
		[
			'save',
			async (store) => {
				await store.add({ id: LOCAL, draft: true, data: createData } as never);

				return { run: () => store.save({ id: LOCAL }), answer: () => registered('Mine'), method: 'POST' };
			},
		],
	];

	beforeEach(() => {
		setActivePinia(createPinia());
		vi.resetAllMocks();
	});

	it.each(writes)('reads the display back after a successful %s an event blocked, and retries until it is applied', async (_, prepare) => {
		const store = useDisplays();
		const { run, answer, method } = await prepare(store);
		const request = deferred();

		mockBackendClient.GET.mockReset();
		mockBackendClient[method].mockReturnValueOnce(request.promise);

		const write = run();

		store.onEvent({ id: ID, data: displayData('Theirs') });

		const readBack = deferred();

		mockBackendClient.GET.mockReturnValueOnce(readBack.promise);
		request.resolve(answer());

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(1));

		// Another delayed event refuses the read back, which is sent again
		store.onEvent({ id: ID, data: displayData('Theirs again') });
		mockBackendClient.GET.mockResolvedValueOnce(displayResponse('Mine'));
		readBack.resolve(displayResponse('Mine'));
		await write;

		expect(store.findById(ID)?.name).toBe('Theirs again');
		expect(store.semaphore.updating).toEqual([]);
		expect(store.semaphore.creating).toEqual([]);

		await vi.advanceTimersByTimeAsync(2000);

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(2);
		expect(store.findById(ID)).toMatchObject({ name: 'Mine', draft: false });
		expect(store.findById(LOCAL)).toBeNull();
	});

	it('does not read the display back when the event says the same as the response', async () => {
		const store = useDisplays();

		await seed(store);

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = store.edit({ id: ID, data: { name: 'Mine' } } as never);

		store.onEvent({ id: ID, data: displayData('Mine') });
		patch.resolve(displayResponse('Mine'));
		await edit;

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
	});

	it('does not read back a display an event deleted during its successful edit', async () => {
		const store = useDisplays();

		await seed(store);

		const patch = deferred();

		mockBackendClient.PATCH.mockReturnValueOnce(patch.promise);
		const edit = store.edit({ id: ID, data: { name: 'Mine' } } as never);

		store.unset({ id: ID });
		patch.resolve(displayResponse('Mine'));
		await edit;

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.findById(ID)).toBeNull();
	});

	it.each(['remove', 'bulk remove', 'failed remove'])('retries a 404 an event refused to apply after a %s', async (kind) => {
		const store = useDisplays();

		await seed(store);

		const request = deferred();

		mockBackendClient.DELETE.mockReturnValueOnce(request.promise);
		mockBackendClient.POST.mockReturnValueOnce(request.promise);

		const removal = kind === 'bulk remove' ? store.bulkRemove({ ids: [ID] }) : store.remove({ id: ID });
		const outcome =
			kind === 'failed remove'
				? expect(removal).rejects.toBeInstanceOf(DisplaysApiException)
				: expect(removal).resolves.toEqual(kind === 'remove' ? true : { succeeded: [ID], failed: [] });

		store.onEvent({ id: ID, data: displayData('Renamed') });

		const readBack = deferred();

		mockBackendClient.GET.mockReturnValueOnce(readBack.promise);
		request.resolve(
			kind === 'bulk remove'
				? { data: { data: { succeeded: [ID], failed: [] } }, error: undefined }
				: { response: { status: kind === 'remove' ? 204 : 500 } }
		);

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

		store.onEvent({ id: ID, data: displayData('Renamed again') });

		if (kind === 'bulk remove') {
			// The list without it is refused too, and the display's own read fails
			mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));
			readBack.resolve({ data: { data: [] }, error: undefined, response: { status: 200 } });
		} else {
			readBack.resolve(notFound);
		}

		mockBackendClient.GET.mockResolvedValueOnce(notFound);
		await outcome;

		expect(store.findById(ID)?.name).toBe('Renamed again');

		await vi.advanceTimersByTimeAsync(1000);

		// Its retry waits in the store's detail read queue for the pause after its first read
		expect(store.findById(ID)?.name).toBe('Renamed again');

		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findById(ID)).toBeNull();
	});
});

describe('Displays store writes with an unknown outcome', () => {
	const OTHER = '00000000-0000-4000-8000-00000000d002';

	const failures: [string, (mock: typeof mockBackendClient.POST) => void][] = [
		['gets no response', (mock) => mock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
		['gets a 500', (mock) => mock.mockResolvedValueOnce({ error: { message: 'boom' }, response: { status: 500 } })],
		['gets a response it cannot read', (mock) => mock.mockResolvedValueOnce({ data: { data: { id: 'x' } }, response: { status: 200 } })],
	];

	const addPayload = { id: ID, draft: false, data: { macAddress: 'aa:bb:cc:dd:ee:ff', name: 'Mine', version: '1.0.0' } } as never;

	const list = (...items: unknown[]): unknown => ({ data: { data: items }, error: undefined, response: { status: 200 } });

	beforeEach(() => {
		setActivePinia(createPinia());
		vi.resetAllMocks();
	});

	it.each(failures)('removes the optimistic display of a create that %s and resolves with the one the list has', async (_, fail) => {
		const store = useDisplays();

		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(list({ ...displayData('Mine'), id: OTHER }));

		await expect(store.add(addPayload)).resolves.toMatchObject({ id: OTHER });

		expect(store.findById(ID)).toBeNull();
		expect(store.findById(OTHER)?.name).toBe('Mine');
		expect(store.semaphore.creating).toEqual([]);
	});

	it('reports the original error of a create that gets no response, and retries the list that does not load', async () => {
		const store = useDisplays();

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(list({ ...displayData('Mine'), id: OTHER }));

		await expect(store.add(addPayload)).rejects.toThrow('Failed to fetch');

		expect(store.findAll()).toEqual([]);

		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findById(OTHER)?.name).toBe('Mine');
	});

	it('does not read anything back after a create the server refused', async () => {
		const store = useDisplays();

		mockBackendClient.POST.mockResolvedValueOnce({ error: { message: 'no' }, response: { status: 422 } });

		await expect(store.add(addPayload)).rejects.toMatchObject({ code: 422 });

		expect(store.findById(ID)).toBeNull();
		expect(mockBackendClient.GET).not.toHaveBeenCalled();
	});

	const draftPayload = { id: ID, draft: true, data: { macAddress: 'AA-BB-CC-DD-EE-FF', name: 'Draft', version: '1.0.0' } } as never;

	const onServer = (): Record<string, unknown> => ({ ...displayData('Mine'), id: OTHER });

	it.each(failures)('replaces a draft whose save %s by the display the server registered under its own ID', async (_, fail) => {
		const store = useDisplays();

		await store.add(draftPayload);

		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(list(onServer()));

		await expect(store.save({ id: ID })).resolves.toMatchObject({ id: OTHER, draft: false });

		expect(store.findAll().map((display) => display.id)).toEqual([OTHER]);
		expect(store.semaphore.updating).toEqual([]);
	});

	it('keeps a draft whose lost save finds only a display that was known before it', async () => {
		const store = useDisplays();

		store.onEvent({ id: OTHER, data: onServer() });
		await store.add(draftPayload);

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce(list(onServer()));

		await expect(store.save({ id: ID })).rejects.toThrow('Failed to fetch');

		expect(store.findById(ID)?.draft).toBe(true);
	});

	it.each(['save', 'add'] as const)('puts the display under the ID the server gave it after a successful %s, with no read', async (kind) => {
		const store = useDisplays();

		if (kind === 'save') {
			await store.add(draftPayload);
		}

		mockBackendClient.POST.mockResolvedValueOnce({ data: { data: { display: onServer() } }, response: { status: 201 } });

		await expect(kind === 'save' ? store.save({ id: ID }) : store.add(addPayload)).resolves.toMatchObject({ id: OTHER, draft: false });

		expect(store.findAll().map((display) => display.id)).toEqual([OTHER]);
		expect(mockBackendClient.GET).not.toHaveBeenCalled();
		expect(store.semaphore.creating).toEqual([]);
		expect(store.semaphore.updating).toEqual([]);
	});

	it.each(['save', 'add'] as const)('does not register a known MAC address again after a lost %s, which would revoke its tokens', async (kind) => {
		const store = useDisplays();

		store.onEvent({ id: OTHER, data: onServer() });

		if (kind === 'save') {
			await store.add(draftPayload);
		}

		const run = (): Promise<unknown> => (kind === 'save' ? store.save({ id: ID }) : store.add(addPayload));

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValue(list(onServer()));

		// The same ID as before does not tell whether the registration went through
		await expect(run()).rejects.toThrow('Failed to fetch');

		await expect(run()).resolves.toMatchObject({ id: OTHER });
		expect(mockBackendClient.POST).toHaveBeenCalledTimes(1);
		expect(store.findAll().map((display) => display.id)).toEqual([OTHER]);
	});

	it.each(['save', 'add'] as const)('looks for the display a lost %s created before it registers again', async (kind) => {
		const store = useDisplays();

		const payload = kind === 'save' ? draftPayload : addPayload;
		const run = (): Promise<unknown> => (kind === 'save' ? store.save({ id: ID }) : store.add(payload));

		if (kind === 'save') {
			await store.add(draftPayload);
		}

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch'));

		await expect(run()).rejects.toThrow('Failed to fetch');

		// The list still does not load: registering again could revoke the tokens of the display already there
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Still offline'));

		await expect(run()).rejects.toThrow('Still offline');
		expect(mockBackendClient.POST).toHaveBeenCalledTimes(1);

		mockBackendClient.GET.mockResolvedValueOnce(list(onServer()));

		await expect(run()).resolves.toMatchObject({ id: OTHER });

		expect(mockBackendClient.POST).toHaveBeenCalledTimes(1);
		expect(store.findAll().map((display) => display.id)).toEqual([OTHER]);
	});

	it('registers a draft again once the list shows its lost save did not go through', async () => {
		const store = useDisplays();

		await store.add(draftPayload);

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValue(list());

		await expect(store.save({ id: ID })).rejects.toThrow('Failed to fetch');

		mockBackendClient.POST.mockResolvedValueOnce({ data: { data: { display: onServer() } }, response: { status: 201 } });
		mockBackendClient.GET.mockClear();

		await expect(store.save({ id: ID })).resolves.toMatchObject({ id: OTHER, draft: false });
		expect(mockBackendClient.POST).toHaveBeenCalledTimes(2);
		expect(store.findAll().map((display) => display.id)).toEqual([OTHER]);

		// Only the look for the lost one before the request
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
	});

	it('replaces the draft of a lost save once a later list shows its display', async () => {
		const store = useDisplays();

		await store.add(draftPayload);

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(list(onServer()));

		await expect(store.save({ id: ID })).rejects.toThrow('Failed to fetch');
		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findAll().map((display) => display.id)).toEqual([OTHER]);
	});

	it('refuses a second registration of a MAC address while one is on its way', async () => {
		const store = useDisplays();

		await store.add(draftPayload);

		const post = deferred();

		mockBackendClient.POST.mockReturnValueOnce(post.promise);
		const saving = store.save({ id: ID });

		await expect(store.add({ ...(addPayload as object), id: OTHER } as never)).rejects.toThrow('Display is already being created.');
		expect(store.findById(OTHER)).toBeNull();

		post.resolve({ data: { data: { display: onServer() } }, response: { status: 201 } });
		await saving;

		expect(mockBackendClient.POST).toHaveBeenCalledTimes(1);
	});

	it.each(failures)('keeps a draft whose save %s when the server does not have it', async (_, fail) => {
		const store = useDisplays();

		await store.add({ id: ID, draft: true, data: { macAddress: 'aa:bb:cc:dd:ee:ff', name: 'Draft', version: '1.0.0' } } as never);

		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(list());

		await expect(store.save({ id: ID })).rejects.toThrow();

		expect(store.findById(ID)).toMatchObject({ draft: true, macAddress: 'aa:bb:cc:dd:ee:ff' });
	});

	it.each(failures)('shows what the server saved when an update %s', async (_, fail) => {
		const store = useDisplays();

		await seed(store);

		fail(mockBackendClient.PATCH);
		mockBackendClient.GET.mockResolvedValueOnce(displayResponse('Saved'));

		await expect(store.edit({ id: ID, data: { name: 'Saved' } } as never)).rejects.toThrow();

		expect(store.findById(ID)?.name).toBe('Saved');
	});

	it('takes an unsaved change back before it reads the display back', async () => {
		const store = useDisplays();

		await seed(store);

		const readBack = deferred();

		mockBackendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockReturnValueOnce(readBack.promise);

		const editing = store.edit({ id: ID, data: { name: 'Unsaved' } } as never).catch(() => undefined);

		await vi.waitFor(() => expect(mockBackendClient.GET).toHaveBeenCalledTimes(2));

		expect(store.findById(ID)?.name).toBe('Kitchen');

		readBack.resolve(displayResponse('Kitchen'));

		await editing;
	});

	it.each(failures)('drops the displays the server removed when a bulk removal %s, with one list read', async (_, fail) => {
		const store = useDisplays();

		store.onEvent({ id: ID, data: displayData('Kitchen') });
		store.onEvent({ id: OTHER, data: { ...displayData('Hall'), id: OTHER } });

		fail(mockBackendClient.POST);
		mockBackendClient.GET.mockResolvedValueOnce(list({ ...displayData('Hall'), id: OTHER }));

		await expect(store.bulkRemove({ ids: [ID, OTHER] })).rejects.toBeInstanceOf(DisplaysApiException);

		expect(store.findById(ID)).toBeNull();
		expect(store.findById(OTHER)).not.toBeNull();
		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.semaphore.deleting).toEqual([]);
	});

	it('retries the list read after a bulk removal that gets no response', async () => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(list());

		await expect(store.bulkRemove({ ids: [ID] })).rejects.toThrow();

		expect(store.findById(ID)).not.toBeNull();

		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findById(ID)).toBeNull();
	});

	it('reads the list once, not each display, after a confirmed bulk removal that events blocked', async () => {
		const store = useDisplays();

		const ids = [ID, OTHER, '00000000-0000-4000-8000-00000000d003'];
		const events = (name: string): void => ids.forEach((id) => void store.onEvent({ id, data: { ...displayData(name), id } }));

		events('Kitchen');

		const request = deferred();

		mockBackendClient.POST.mockReturnValueOnce(request.promise);
		const removal = store.bulkRemove({ ids });

		events('Renamed');

		mockBackendClient.GET.mockResolvedValueOnce(list());
		request.resolve({ data: { data: { succeeded: ids, failed: [] } }, error: undefined, response: { status: 200 } });

		await expect(removal).resolves.toEqual({ succeeded: ids, failed: [] });

		expect(mockBackendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.findAll()).toEqual([]);
	});

	it.each([
		['finds the display gone', notFound, true],
		['finds the display still there', displayResponse('Kitchen'), false],
	])('keeps the display of a failed removal while its read back is retried, until that %s', async (_, answer, gone) => {
		const store = useDisplays();

		await seed(store);

		mockBackendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		mockBackendClient.GET.mockResolvedValueOnce({ error: { message: 'Unavailable' }, response: { status: 503 } }).mockResolvedValueOnce(answer);

		await expect(store.remove({ id: ID })).rejects.toBeInstanceOf(DisplaysApiException);

		expect(store.findById(ID)).not.toBeNull();

		await vi.advanceTimersByTimeAsync(2000);

		expect(store.findById(ID) === null).toBe(gone);
	});

	it('returns the newer cached display from a read that landed late', async () => {
		const store = useDisplays();

		const detail = deferred();

		mockBackendClient.GET.mockReturnValueOnce(detail.promise);
		const reading = store.get({ id: ID });

		store.onEvent({ id: ID, data: displayData('Newer') });
		detail.resolve(displayResponse('Older'));

		await expect(reading).resolves.toMatchObject({ name: 'Newer' });
	});
});
