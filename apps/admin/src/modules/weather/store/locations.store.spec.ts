import { createPinia, setActivePinia } from 'pinia';

import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WeatherApiException, WeatherValidationException } from '../weather.exceptions';

import { useWeatherLocations } from './locations.store';

const mockLocationRes = {
	id: '123e4567-e89b-12d3-a456-426614174000',
	type: 'weather-openweathermap',
	name: 'Home',
	order: 0,
	created_at: '2025-01-15T10:30:00Z',
	updated_at: '2025-01-16T14:20:00Z',
};

const mockLocation = {
	id: '123e4567-e89b-12d3-a456-426614174000',
	type: 'weather-openweathermap',
	name: 'Home',
	order: 0,
	draft: false,
	createdAt: new Date('2025-01-15T10:30:00Z'),
	updatedAt: new Date('2025-01-16T14:20:00Z'),
};

const mockLocationRes2 = {
	id: '223e4567-e89b-12d3-a456-426614174001',
	type: 'weather-openweathermap',
	name: 'Office',
	order: 0,
	created_at: '2025-01-17T08:00:00Z',
	updated_at: null,
};

const mockLocation2 = {
	id: '223e4567-e89b-12d3-a456-426614174001',
	type: 'weather-openweathermap',
	name: 'Office',
	order: 0,
	draft: false,
	createdAt: new Date('2025-01-17T08:00:00Z'),
	updatedAt: null,
};

const backendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
	PATCH: vi.fn(),
	DELETE: vi.fn(),
};

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({
			client: backendClient,
		}),
		useLogger: vi.fn(() => ({
			error: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		})),
		getErrorReason: () => 'Some error',
	};
});

const deferred = <T = unknown>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: unknown) => void } => {
	let resolve: (value: T) => void = () => undefined;
	let reject: (reason: unknown) => void = () => undefined;

	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});

	return { promise, resolve, reject };
};

// A read-back that does not settle schedules retries: none may fire into a later test
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
	vi.useRealTimers();
});

describe('WeatherLocations Store', () => {
	let store: ReturnType<typeof useWeatherLocations>;

	beforeEach(() => {
		setActivePinia(createPinia());

		store = useWeatherLocations();

		vi.resetAllMocks();
	});

	describe('state', () => {
		it('should have initial empty state', () => {
			expect(store.data).toEqual({});
			expect(store.firstLoad).toBe(false);
			expect(store.semaphore.fetching.items).toBe(false);
			expect(store.semaphore.fetching.item).toEqual([]);
		});

		it('should return firstLoadFinished as false initially', () => {
			expect(store.firstLoadFinished()).toBe(false);
		});

		it('should return fetching as false initially', () => {
			expect(store.fetching()).toBe(false);
		});

		it('should return getting as false for any id initially', () => {
			expect(store.getting('some-id')).toBe(false);
		});
	});

	describe('set', () => {
		it('should set location data successfully', () => {
			const result = store.set({ id: mockLocation.id, data: mockLocation });

			expect(result).toEqual(mockLocation);
			expect(store.data[mockLocation.id]).toEqual(mockLocation);
		});

		it('should update existing location', () => {
			store.set({ id: mockLocation.id, data: mockLocation });
			const updatedData = { ...mockLocation, name: 'Updated Home' };
			const result = store.set({ id: mockLocation.id, data: updatedData });

			expect(result.name).toBe('Updated Home');
			expect(store.data[mockLocation.id]?.name).toBe('Updated Home');
		});

		it('should throw validation error for invalid data', () => {
			expect(() =>
				store.set({
					id: 'invalid-uuid',
					data: { ...mockLocation, id: 'invalid-uuid' },
				})
			).toThrow(WeatherValidationException);
		});
	});

	describe('unset', () => {
		it('should remove location from store', () => {
			store.set({ id: mockLocation.id, data: mockLocation });
			expect(store.data[mockLocation.id]).toBeDefined();

			store.unset({ id: mockLocation.id });
			expect(store.data[mockLocation.id]).toBeUndefined();
		});

		it('should handle unset of non-existent location', () => {
			expect(() => store.unset({ id: 'non-existent' })).not.toThrow();
		});
	});

	describe('findAll', () => {
		it('should return empty array when no locations', () => {
			expect(store.findAll()).toEqual([]);
		});

		it('should return all locations', () => {
			store.set({ id: mockLocation.id, data: mockLocation });
			store.set({ id: mockLocation2.id, data: mockLocation2 });

			const result = store.findAll();
			expect(result).toHaveLength(2);
		});
	});

	describe('findById', () => {
		it('should return null for non-existent location', () => {
			expect(store.findById('non-existent')).toBeNull();
		});

		it('should return location by id', () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const result = store.findById(mockLocation.id);
			expect(result).toEqual(mockLocation);
		});
	});

	describe('onEvent', () => {
		it('should handle event and set location', () => {
			const result = store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: mockLocationRes });

			expect(result.id).toBe(mockLocation.id);
			expect(result.name).toBe(mockLocation.name);
		});
	});

	describe('get', () => {
		it('should fetch single location from API', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: mockLocationRes },
				error: undefined,
				response: { status: 200 },
			});

			const result = await store.get({ id: mockLocation.id });

			expect(result.id).toBe(mockLocation.id);
			expect(result.name).toBe(mockLocation.name);
			expect(backendClient.GET).toHaveBeenCalled();
		});

		it('should return cached non-draft location without API call', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const result = await store.get({ id: mockLocation.id });

			expect(result).toEqual(mockLocation);
			expect(backendClient.GET).not.toHaveBeenCalled();
		});

		it('should throw error on API failure', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: undefined,
				error: new Error('Network error'),
				response: { status: 500 },
			});

			await expect(store.get({ id: mockLocation.id })).rejects.toThrow(WeatherApiException);
		});

		it('should deduplicate concurrent get requests', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: mockLocationRes },
				error: undefined,
				response: { status: 200 },
			});

			const promise1 = store.get({ id: mockLocation.id });
			const promise2 = store.get({ id: mockLocation.id });

			const [result1, result2] = await Promise.all([promise1, promise2]);

			expect(result1.id).toBe(mockLocation.id);
			expect(result2.id).toBe(mockLocation.id);
			expect(backendClient.GET).toHaveBeenCalledTimes(1);
		});
	});

	describe('fetch', () => {
		it('leaves the cache as it was when one location of the list cannot be read', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.GET as Mock).mockResolvedValueOnce({
				data: { data: [{ ...mockLocationRes, name: 'Renamed' }, { ...mockLocationRes2, type: '' }] },
				response: { status: 200 },
			});

			await expect(store.fetch()).rejects.toThrow();

			expect(store.findById(mockLocation.id)?.name).toBe('Home');
		});

		it('should fetch all locations from API', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockLocationRes, mockLocationRes2] },
				error: undefined,
				response: { status: 200 },
			});

			const result = await store.fetch();

			expect(result).toHaveLength(2);
			expect(store.firstLoad).toBe(true);
			expect(store.firstLoadFinished()).toBe(true);
		});

		it('should throw error on API failure', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: undefined,
				error: new Error('Network error'),
				response: { status: 500 },
			});

			await expect(store.fetch()).rejects.toThrow(WeatherApiException);
		});

		it('should deduplicate concurrent fetch requests', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockLocationRes] },
				error: undefined,
				response: { status: 200 },
			});

			const promise1 = store.fetch();
			const promise2 = store.fetch();

			await Promise.all([promise1, promise2]);

			expect(backendClient.GET).toHaveBeenCalledTimes(1);
		});
	});

	describe('add', () => {
		it('refuses a location whose data names another ID, so the record and its lock never split', async () => {
			await expect(
				store.add({
					id: mockLocation.id,
					draft: false,
					data: { id: mockLocation2.id, type: mockLocation.type, name: 'Home' },
				})
			).rejects.toThrow(WeatherValidationException);

			expect(store.findById(mockLocation.id)).toBeNull();
			expect(store.findById(mockLocation2.id)).toBeNull();
			expect(backendClient.POST).not.toHaveBeenCalled();
		});

		it('creates a location whose data repeats its own ID', async () => {
			(backendClient.POST as Mock).mockResolvedValueOnce({ data: { data: mockLocationRes }, response: { status: 201 } });

			await store.add({ id: mockLocation.id, draft: false, data: { id: mockLocation.id, type: mockLocation.type, name: 'Home' } });

			expect((backendClient.POST as Mock).mock.calls[0][1].body.data.id).toBe(mockLocation.id);
			expect(store.findById(mockLocation.id)).not.toBeNull();
		});

		it('should add draft location without API call', async () => {
			const result = await store.add({
				id: mockLocation.id,
				draft: true,
				data: {
					type: mockLocation.type,
					name: mockLocation.name,
				},
			});

			expect(result.id).toBe(mockLocation.id);
			expect(result.draft).toBe(true);
			expect(backendClient.POST).not.toHaveBeenCalled();
		});

		it('should add non-draft location with API call', async () => {
			(backendClient.POST as Mock).mockResolvedValue({
				data: { data: mockLocationRes },
				error: undefined,
				response: { status: 201 },
			});

			const result = await store.add({
				id: mockLocation.id,
				draft: false,
				data: {
					type: mockLocation.type,
					name: mockLocation.name,
				},
			});

			expect(result.id).toBe(mockLocation.id);
			expect(result.draft).toBe(false);
			expect(backendClient.POST).toHaveBeenCalled();
		});

		it('should throw validation error for invalid data', async () => {
			await expect(
				store.add({
					id: 'invalid-uuid',
					draft: false,
					data: {
						type: mockLocation.type,
						name: mockLocation.name,
					},
				})
			).rejects.toThrow(WeatherValidationException);
		});

		it('should rollback on API failure', async () => {
			(backendClient.POST as Mock).mockResolvedValue({
				data: undefined,
				error: { status: 500, message: 'Server error' },
				response: { status: 500 },
			});

			await expect(
				store.add({
					id: mockLocation.id,
					draft: false,
					data: {
						type: mockLocation.type,
						name: mockLocation.name,
					},
				})
			).rejects.toThrow(WeatherApiException);

			expect(store.findById(mockLocation.id)).toBeNull();
		});
	});

	describe('edit', () => {
		it('should edit draft location without API call', async () => {
			await store.add({
				id: mockLocation.id,
				draft: true,
				data: {
					type: mockLocation.type,
					name: mockLocation.name,
				},
			});

			const result = await store.edit({
				id: mockLocation.id,
				data: { type: mockLocation.type, name: 'Updated Name' },
			});

			expect(result.name).toBe('Updated Name');
			expect(backendClient.PATCH).not.toHaveBeenCalled();
		});

		it('should edit non-draft location with API call', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.PATCH as Mock).mockResolvedValue({
				data: { data: { ...mockLocationRes, name: 'Updated Name' } },
				error: undefined,
				response: { status: 200 },
			});

			const result = await store.edit({
				id: mockLocation.id,
				data: { type: mockLocation.type, name: 'Updated Name' },
			});

			expect(result.name).toBe('Updated Name');
			expect(backendClient.PATCH).toHaveBeenCalled();
		});

		it('should throw error for non-existent location', async () => {
			await expect(
				store.edit({
					id: mockLocation.id,
					data: { type: mockLocation.type, name: 'Updated Name' },
				})
			).rejects.toThrow(WeatherApiException);
		});

		it('should throw error if already updating', async () => {
			vi.useRealTimers();

			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.PATCH as Mock).mockImplementation(
				() =>
					new Promise((resolve) =>
						setTimeout(
							() =>
								resolve({
									data: { data: mockLocationRes },
									error: undefined,
									response: { status: 200 },
								}),
							100
						)
					)
			);

			const promise1 = store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Update 1' } });

			await expect(store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Update 2' } })).rejects.toThrow(
				WeatherApiException
			);

			await promise1;
		});

		it('should rollback on API failure', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.PATCH as Mock).mockResolvedValue({
				data: undefined,
				error: { status: 500, message: 'Server error' },
				response: { status: 500 },
			});

			await expect(
				store.edit({
					id: mockLocation.id,
					data: { type: mockLocation.type, name: 'Updated Name' },
				})
			).rejects.toThrow(WeatherApiException);

			expect(store.findById(mockLocation.id)?.name).toBe(mockLocation.name);
		});

		it('reads a location back after its edit when a list refused meanwhile no longer had it, and drops it once found gone', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const patch = deferred();

			(backendClient.PATCH as Mock).mockReturnValueOnce(patch.promise);
			const edit = store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Updated Name' } });

			// Deleted elsewhere after the edit committed; the list is refused while the edit is pending and its event is missed
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [] }, error: undefined, response: { status: 200 } });
			await store.fetch();

			expect(store.findById(mockLocation.id)).not.toBeNull();

			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });
			patch.resolve({ data: { data: { ...mockLocationRes, name: 'Updated Name' } }, error: undefined, response: { status: 200 } });
			await edit;

			expect(backendClient.GET).toHaveBeenCalledTimes(2);
			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('reads a location back after its rejected edit when a list refused meanwhile no longer had it', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const patch = deferred();

			(backendClient.PATCH as Mock).mockReturnValueOnce(patch.promise);
			const edit = store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Updated Name' } });

			(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [] }, error: undefined, response: { status: 200 } });
			await store.fetch();

			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });
			patch.resolve({ data: undefined, error: { message: 'Invalid' }, response: { status: 422 } });

			await expect(edit).rejects.toThrow(WeatherApiException);
			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('reads a location back after its rejected edit when an event arrived while the list that no longer had it was read', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const patch = deferred();
			const list = deferred();

			(backendClient.PATCH as Mock).mockReturnValueOnce(patch.promise);
			const edit = store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Updated Name' } });

			(backendClient.GET as Mock).mockReturnValueOnce(list.promise);
			const fetching = store.fetch();

			store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Renamed' } });
			list.resolve({ data: { data: [] }, error: undefined, response: { status: 200 } });
			await fetching;

			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });
			patch.resolve({ data: undefined, error: { message: 'Invalid' }, response: { status: 422 } });

			await expect(edit).rejects.toThrow(WeatherApiException);
			expect(store.findById(mockLocation.id)).toBeNull();
		});
	});

	describe('save', () => {
		it('should save draft location with API call', async () => {
			await store.add({
				id: mockLocation.id,
				draft: true,
				data: {
					type: mockLocation.type,
					name: mockLocation.name,
				},
			});

			(backendClient.POST as Mock).mockResolvedValue({
				data: { data: mockLocationRes },
				error: undefined,
				response: { status: 201 },
			});

			const result = await store.save({ id: mockLocation.id });

			expect(result.draft).toBe(false);
			expect(backendClient.POST).toHaveBeenCalled();
		});

		it('should return existing location if not draft', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const result = await store.save({ id: mockLocation.id });

			expect(result).toEqual(mockLocation);
			expect(backendClient.POST).not.toHaveBeenCalled();
		});

		it('should throw error for non-existent location', async () => {
			await expect(store.save({ id: 'non-existent' })).rejects.toThrow(WeatherApiException);
		});
	});

	describe('remove', () => {
		it('should remove draft location without API call', async () => {
			await store.add({
				id: mockLocation.id,
				draft: true,
				data: {
					type: mockLocation.type,
					name: mockLocation.name,
				},
			});

			const result = await store.remove({ id: mockLocation.id });

			expect(result).toBe(true);
			expect(store.findById(mockLocation.id)).toBeNull();
			expect(backendClient.DELETE).not.toHaveBeenCalled();
		});

		it('should remove non-draft location with API call', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.DELETE as Mock).mockResolvedValue({
				data: undefined,
				error: undefined,
				response: { status: 204 },
			});

			const result = await store.remove({ id: mockLocation.id });

			expect(result).toBe(true);
			expect(backendClient.DELETE).toHaveBeenCalled();
		});

		it('should return true for non-existent location', async () => {
			const result = await store.remove({ id: 'non-existent' });

			expect(result).toBe(true);
		});

		it('should throw error if already deleting', async () => {
			vi.useRealTimers();

			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.DELETE as Mock).mockImplementation(
				() =>
					new Promise((resolve) =>
						setTimeout(
							() =>
								resolve({
									data: undefined,
									error: undefined,
									response: { status: 204 },
								}),
							100
						)
					)
			);

			const promise1 = store.remove({ id: mockLocation.id });

			await expect(store.remove({ id: mockLocation.id })).rejects.toThrow(WeatherApiException);

			await promise1;
		});

		it('completes the removal without putting the location back when the delete request returns 404', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.DELETE as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

			await expect(store.remove({ id: mockLocation.id })).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();
			expect(backendClient.GET).not.toHaveBeenCalled();
		});

		it('does not put the location back after a lost delete response when a newer list no longer had it', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const del = deferred();

			(backendClient.DELETE as Mock).mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: mockLocation.id });

			// The user returns to the list while the delete is on its way: the server has already deleted the location
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [] }, error: undefined, response: { status: 200 } });
			await store.fetch();

			// The delete response is lost and the refresh after it fails too
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Unavailable' }, response: { status: 503 } });
			del.reject(new TypeError('Failed to fetch'));

			await expect(removal).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('puts the location back when the delete request and the refresh both get no response', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.DELETE as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
			(backendClient.GET as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));

			await expect(store.remove({ id: mockLocation.id })).rejects.toThrow(WeatherApiException);

			expect(store.findById(mockLocation.id)?.name).toBe(mockLocation.name);
		});

		it('puts the location back when the delete request fails and the refresh fails too', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.DELETE as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'boom' }, response: { status: 500 } });
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'boom' }, response: { status: 503 } });

			await expect(store.remove({ id: mockLocation.id })).rejects.toThrow(WeatherApiException);

			expect(store.findById(mockLocation.id)).not.toBeNull();
		});

		it('completes the removal when the refresh after a failed delete says the location is gone', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.DELETE as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

			await expect(store.remove({ id: mockLocation.id })).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('refreshes with a fresh request after a failed delete, even when an older list put the location back in the cache', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const list = deferred();
			const del = deferred();

			// A list read is on its way when the removal starts, and lands while the DELETE is pending
			(backendClient.GET as Mock).mockReturnValueOnce(list.promise);
			const staleList = store.fetch();

			(backendClient.DELETE as Mock).mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: mockLocation.id });

			list.resolve({ data: { data: [mockLocationRes] } });
			await staleList;

			expect(store.findById(mockLocation.id)).toBeNull();

			// The DELETE fails, and the server says the location is gone: the removal is complete
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });
			del.reject(new TypeError('Failed to fetch'));

			await expect(removal).resolves.toBe(true);

			expect(backendClient.GET).toHaveBeenCalledTimes(2);
			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('does not let a list sent before a successful delete bring the location back', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const whilePending = deferred();
			const afterSuccess = deferred();
			const del = deferred();

			(backendClient.GET as Mock).mockReturnValueOnce(whilePending.promise);
			const first = store.fetch();

			(backendClient.DELETE as Mock).mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: mockLocation.id });

			// One list lands while the DELETE is pending
			whilePending.resolve({ data: { data: [mockLocationRes] } });
			await first;

			// A detail read sent while it is pending lands after it succeeded
			(backendClient.GET as Mock).mockReturnValueOnce(afterSuccess.promise);
			const staleGet = store.get({ id: mockLocation.id });

			del.resolve({ response: { status: 204 } });
			await expect(removal).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();

			afterSuccess.resolve({ data: { data: mockLocationRes }, response: { status: 200 } });
			await expect(staleGet).rejects.toMatchObject({ code: 404 });

			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('keeps a location an event recreated while its delete was on its way', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const del = deferred();

			(backendClient.DELETE as Mock).mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: mockLocation.id });

			store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Recreated' } });

			// The read back finds the recreated location
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: { ...mockLocationRes, name: 'Recreated' } }, response: { status: 200 } });

			del.resolve({ response: { status: 204 } });
			await expect(removal).resolves.toBe(true);

			expect(store.findById(mockLocation.id)?.name).toBe('Recreated');
		});

		it('keeps a location an event recreated while its bulk removal was on its way', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const bulk = deferred();

			(backendClient.POST as Mock).mockReturnValueOnce(bulk.promise);
			const removal = store.bulkRemove({ ids: [mockLocation.id] });

			store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Recreated' } });

			// The read back finds the recreated location
			(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [{ ...mockLocationRes, name: 'Recreated' }] }, response: { status: 200 } });

			bulk.resolve({ data: { data: { succeeded: [mockLocation.id], failed: [] } }, error: undefined });
			await expect(removal).resolves.toEqual({ succeeded: [mockLocation.id], failed: [] });

			expect(store.findById(mockLocation.id)?.name).toBe('Recreated');
		});

		it('drops a location an event renamed while its delete was on its way once the read back finds it gone', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const del = deferred();

			(backendClient.DELETE as Mock).mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: mockLocation.id });

			// Renamed by another admin before the server deleted it; the deletion event has not arrived
			store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Renamed' } });

			(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Not found' }, response: { status: 404 } });

			del.resolve({ response: { status: 204 } });
			await expect(removal).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('drops a location an event renamed while its bulk removal was on its way once the read back finds it gone', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const bulk = deferred();

			(backendClient.POST as Mock).mockReturnValueOnce(bulk.promise);
			const removal = store.bulkRemove({ ids: [mockLocation.id] });

			store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Renamed' } });

			(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [] }, response: { status: 200 } });

			bulk.resolve({ data: { data: { succeeded: [mockLocation.id], failed: [] } }, error: undefined });
			await expect(removal).resolves.toEqual({ succeeded: [mockLocation.id], failed: [] });

			expect(store.findById(mockLocation.id)).toBeNull();
			expect(store.semaphore.deleting).toEqual([]);
		});

		it('retries the read back of a confirmed bulk deletion when it fails, and drops the location once it finds it gone', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			vi.useFakeTimers();

			try {
				const bulk = deferred();

				(backendClient.POST as Mock).mockReturnValueOnce(bulk.promise);
				const removal = store.bulkRemove({ ids: [mockLocation.id] });

				store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Renamed' } });

				// The first read back fails: the confirmed deletion stays pending instead of keeping the location for good
				(backendClient.GET as Mock).mockResolvedValueOnce({ data: undefined, error: { message: 'Unavailable' }, response: { status: 503 } });
				(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [] }, response: { status: 200 } });

				bulk.resolve({ data: { data: { succeeded: [mockLocation.id], failed: [] } }, error: undefined });
				await expect(removal).resolves.toEqual({ succeeded: [mockLocation.id], failed: [] });

				expect(store.findById(mockLocation.id)?.name).toBe('Renamed');

				await vi.advanceTimersByTimeAsync(1000);

				expect(backendClient.GET).toHaveBeenCalledTimes(2);
				expect(store.findById(mockLocation.id)).toBeNull();
			} finally {
				vi.useRealTimers();
			}
		});

		it('removes a location named twice in a bulk removal once and frees its lock', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.POST as Mock).mockResolvedValueOnce({ data: { data: { succeeded: [mockLocation.id], failed: [] } }, error: undefined });

			await expect(store.bulkRemove({ ids: [mockLocation.id, mockLocation.id] })).resolves.toEqual({ succeeded: [mockLocation.id], failed: [] });
			expect((backendClient.POST as Mock).mock.calls[0][1]).toEqual({ body: { data: { ids: [mockLocation.id] } } });
			expect(store.findById(mockLocation.id)).toBeNull();

			// Stored again, the location is free for another removal
			store.set({ id: mockLocation.id, data: mockLocation });

			(backendClient.DELETE as Mock).mockResolvedValueOnce({ response: { status: 204 } });

			await expect(store.remove({ id: mockLocation.id })).resolves.toBe(true);
			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('reports a location that is already being removed as not removed by a bulk removal', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const refresh = deferred();

			(backendClient.DELETE as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
			(backendClient.GET as Mock).mockReturnValueOnce(refresh.promise);

			const removal = store.remove({ id: mockLocation.id });

			// The failed DELETE put the location back and its refresh is on its way when a bulk removal selects it
			await vi.waitFor(() => expect(backendClient.GET).toHaveBeenCalledTimes(1));

			expect(store.findById(mockLocation.id)).not.toBeNull();

			await expect(store.bulkRemove({ ids: [mockLocation.id] })).resolves.toEqual({
				succeeded: [],
				failed: [{ id: mockLocation.id, reason: 'Location is already being deleted.' }],
			});
			expect(backendClient.POST).not.toHaveBeenCalled();

			// The first removal still owns its lock until its refresh settles
			await expect(store.remove({ id: mockLocation.id })).rejects.toThrow('Location is already being deleted.');
			expect(store.semaphore.deleting).toEqual([mockLocation.id]);

			refresh.reject(new TypeError('Failed to fetch'));
			await expect(removal).rejects.toThrow(WeatherApiException);

			expect(store.semaphore.deleting).toEqual([]);
		});

		it('refuses to remove or edit a location while its creation is pending', async () => {
			const post = deferred();

			(backendClient.POST as Mock).mockReturnValueOnce(post.promise);
			const creation = store.add({ id: mockLocation.id, draft: false, data: { type: mockLocation.type, name: mockLocation.name } });

			await expect(store.remove({ id: mockLocation.id })).rejects.toThrow('Location is already being created.');
			await expect(store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Mine' } })).rejects.toThrow(
				'Location is already being created.'
			);
			await expect(store.bulkRemove({ ids: [mockLocation.id] })).resolves.toEqual({
				succeeded: [],
				failed: [{ id: mockLocation.id, reason: 'Location is already being created.' }],
			});
			expect(backendClient.DELETE).not.toHaveBeenCalled();
			expect(backendClient.PATCH).not.toHaveBeenCalled();
			expect(backendClient.POST).toHaveBeenCalledTimes(1);

			post.resolve({ data: { data: mockLocationRes }, error: undefined, response: { status: 201 } });
			await creation;

			// Settled: the lock is free again
			(backendClient.DELETE as Mock).mockResolvedValueOnce({ response: { status: 204 } });

			await expect(store.remove({ id: mockLocation.id })).resolves.toBe(true);
		});

		it('refuses to remove a location while its update is pending, and to update it while its removal is pending', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const patch = deferred();

			(backendClient.PATCH as Mock).mockReturnValueOnce(patch.promise);
			const edit = store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Mine' } });

			await expect(store.remove({ id: mockLocation.id })).rejects.toThrow('Location is already being updated.');
			expect(backendClient.DELETE).not.toHaveBeenCalled();

			await expect(store.bulkRemove({ ids: [mockLocation.id] })).resolves.toEqual({
				succeeded: [],
				failed: [{ id: mockLocation.id, reason: 'Location is already being updated.' }],
			});
			expect(backendClient.POST).not.toHaveBeenCalled();

			patch.resolve({ data: { data: { ...mockLocationRes, name: 'Mine' } }, error: undefined, response: { status: 200 } });
			await edit;

			const del = deferred();

			(backendClient.DELETE as Mock).mockReturnValueOnce(del.promise);
			const removal = store.remove({ id: mockLocation.id });

			await expect(store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Other' } })).rejects.toThrow(
				'Location is already being deleted.'
			);

			// The DELETE fails and its refresh fails too: the record it took comes back
			(backendClient.GET as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
			del.resolve({ error: { message: 'boom' }, response: { status: 500 } });

			await expect(removal).rejects.toThrow(WeatherApiException);
			expect(store.findById(mockLocation.id)?.name).toBe('Mine');
		});

		it('keeps the removal lock until the refresh after a failed delete settles', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			let rejectGet: (reason: unknown) => void = () => undefined;

			(backendClient.DELETE as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
			(backendClient.GET as Mock).mockReturnValueOnce(
				new Promise((_, reject) => {
					rejectGet = reject;
				})
			);

			const removal = store.remove({ id: mockLocation.id });

			// The DELETE failed and the refresh is pending: a second removal must not start and share its tracking
			await vi.waitFor(() => expect(backendClient.GET as Mock).toHaveBeenCalledTimes(1));

			await expect(store.remove({ id: mockLocation.id })).rejects.toThrow(WeatherApiException);
			expect(backendClient.DELETE as Mock).toHaveBeenCalledTimes(1);

			rejectGet(new TypeError('Failed to fetch'));

			await expect(removal).rejects.toThrow(WeatherApiException);
			expect(store.findById(mockLocation.id)?.name).toBe(mockLocation.name);
		});

		it('does not bring the location back when a deletion event arrived while the failed delete was pending', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			let rejectDelete: (reason: unknown) => void = () => undefined;

			(backendClient.DELETE as Mock).mockReturnValueOnce(
				new Promise((_, reject) => {
					rejectDelete = reject;
				})
			);
			(backendClient.GET as Mock).mockRejectedValue(new TypeError('Failed to fetch'));

			const removal = store.remove({ id: mockLocation.id });

			store.unset({ id: mockLocation.id });

			rejectDelete(new TypeError('Failed to fetch'));

			await expect(removal).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it('drops a location an older list put back after the deletion event when the delete then fails', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			let resolveList: (value: unknown) => void = () => undefined;
			let rejectDelete: (reason: unknown) => void = () => undefined;

			// The list read is still on its way when the removal starts
			(backendClient.GET as Mock).mockReturnValueOnce(
				new Promise((resolve) => {
					resolveList = resolve;
				})
			);
			const staleList = store.fetch();

			(backendClient.DELETE as Mock).mockReturnValueOnce(
				new Promise((_, reject) => {
					rejectDelete = reject;
				})
			);

			const removal = store.remove({ id: mockLocation.id });

			// Another client deleted the location, then the older list lands and stores it again
			store.unset({ id: mockLocation.id });

			resolveList({ data: { data: [mockLocationRes] }, error: undefined, response: { status: 200 } });
			await staleList;

			// The older list does not put it back while the delete is pending
			expect(store.findById(mockLocation.id)).toBeNull();

			rejectDelete(new TypeError('Failed to fetch'));

			await expect(removal).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();
		});

		it.each([
			['succeeds with the stale record', 'resolve'],
			['fails', 'reject'],
		])('does not bring the location back when a deletion event arrived while the refresh after a failed delete %s', async (_, outcome) => {
			store.set({ id: mockLocation.id, data: mockLocation });

			let settleGet: () => void = () => undefined;

			(backendClient.DELETE as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
			(backendClient.GET as Mock).mockReturnValueOnce(
				new Promise((resolve, reject) => {
					settleGet = (): void =>
						outcome === 'resolve'
							? resolve({ data: { data: mockLocationRes }, error: undefined, response: { status: 200 } })
							: reject(new TypeError('Failed to fetch'));
				})
			);

			const removal = store.remove({ id: mockLocation.id });

			// The DELETE failed and the refresh is on its way when another client's deletion lands
			await vi.waitFor(() => expect(backendClient.GET as Mock).toHaveBeenCalledTimes(1));

			store.unset({ id: mockLocation.id });

			settleGet();

			await expect(removal).resolves.toBe(true);

			expect(store.findById(mockLocation.id)).toBeNull();
		});
	});

	describe('ordering', () => {
		it('does not let an older list overwrite an event or restore a location deleted by an event', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });
			store.set({ id: mockLocation2.id, data: mockLocation2 });

			const list = deferred();

			(backendClient.GET as Mock).mockReturnValueOnce(list.promise);
			const pending = store.fetch();

			// While the list is on its way, one location is renamed and the other deleted by another admin
			store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Renamed' } });
			store.unset({ id: mockLocation2.id });

			list.resolve({ data: { data: [mockLocationRes, mockLocationRes2] } });
			await pending;

			expect(store.findById(mockLocation.id)?.name).toBe('Renamed');
			expect(store.findById(mockLocation2.id)).toBeNull();
		});

		it('drops a location a newer list no longer has, but keeps drafts', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			await store.add({ id: mockLocation2.id, draft: true, data: { type: mockLocation2.type, name: mockLocation2.name } });

			(backendClient.GET as Mock).mockResolvedValueOnce({ data: { data: [] } });

			await store.fetch();

			expect(store.findById(mockLocation.id)).toBeNull();
			expect(store.findById(mockLocation2.id)).not.toBeNull();
		});

		it('does not let an edit response overwrite an event that landed after the request was sent', async () => {
			store.set({ id: mockLocation.id, data: mockLocation });

			const patch = deferred();

			(backendClient.PATCH as Mock).mockReturnValueOnce(patch.promise);
			const edit = store.edit({ id: mockLocation.id, data: { type: mockLocation.type, name: 'Mine' } });

			store.onEvent({ id: mockLocation.id, type: mockLocation.type, data: { ...mockLocationRes, name: 'Theirs' } });

			patch.resolve({ data: { data: { ...mockLocationRes, name: 'Mine' } } });
			await edit;

			expect(store.findById(mockLocation.id)?.name).toBe('Theirs');
		});
	});
});

describe('WeatherLocations Store writes an event blocks', () => {
	const ID = mockLocation.id;
	const createData = { type: mockLocation.type, name: 'Mine' };

	const response = (name: string): unknown => ({ data: { data: { ...mockLocationRes, name } }, error: undefined, response: { status: 200 } });

	const notFound = { data: undefined, error: { message: 'Not found' }, response: { status: 404 } };

	let store: ReturnType<typeof useWeatherLocations>;

	const event = (name: string): void => {
		store.onEvent({ id: ID, type: mockLocation.type, data: { ...mockLocationRes, name } });
	};

	const writes: [string, 'POST' | 'PATCH', () => Promise<unknown>][] = [
		[
			'edit',
			'PATCH',
			() => {
				store.set({ id: ID, data: mockLocation });

				return store.edit({ id: ID, data: createData });
			},
		],
		['create', 'POST', () => store.add({ id: ID, draft: false, data: createData })],
		[
			'save',
			'POST',
			() => {
				store.set({ id: ID, data: { ...mockLocation, draft: true } });

				return store.save({ id: ID });
			},
		],
	];

	beforeEach(() => {
		setActivePinia(createPinia());

		store = useWeatherLocations();

		vi.resetAllMocks();
	});

	it.each(writes)('reads the location back after a successful %s an event blocked, and retries until it is applied', async (_, method, run) => {
		const request = deferred();

		(backendClient[method] as Mock).mockReturnValueOnce(request.promise);

		const write = run();

		event('Theirs');

		const readBack = deferred();

		(backendClient.GET as Mock).mockReturnValueOnce(readBack.promise);
		request.resolve(response('Mine'));

		await vi.waitFor(() => expect(backendClient.GET).toHaveBeenCalledTimes(1));

		// Another delayed event refuses the read back, which is sent again
		event('Theirs again');
		(backendClient.GET as Mock).mockResolvedValueOnce(response('Mine'));
		readBack.resolve(response('Mine'));
		await write;

		expect(store.findById(ID)?.name).toBe('Theirs again');
		expect(store.semaphore.updating).toEqual([]);
		expect(store.semaphore.creating).toEqual([]);

		await vi.advanceTimersByTimeAsync(2000);

		expect(backendClient.GET).toHaveBeenCalledTimes(2);
		expect(store.findById(ID)).toMatchObject({ name: 'Mine', draft: false });
	});

	it('does not read the location back when the event says the same as the response', async () => {
		const request = deferred();

		(backendClient.PATCH as Mock).mockReturnValueOnce(request.promise);

		store.set({ id: ID, data: mockLocation });

		const edit = store.edit({ id: ID, data: createData });

		event('Mine');
		request.resolve(response('Mine'));
		await edit;

		expect(backendClient.GET).not.toHaveBeenCalled();
	});

	it('does not drop a draft that took the place of a location waiting for its read-back retry', async () => {
		const request = deferred();

		(backendClient.DELETE as Mock).mockReturnValueOnce(request.promise);

		store.set({ id: ID, data: mockLocation });

		const removal = store.remove({ id: ID });

		event('Renamed');

		(backendClient.GET as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
		request.resolve({ response: { status: 204 } });
		await removal;

		await store.add({ id: ID, draft: true, data: createData });
		(backendClient.GET as Mock).mockResolvedValue(notFound);

		await vi.advanceTimersByTimeAsync(10_000);

		expect(store.findById(ID)).toMatchObject({ name: 'Mine', draft: true });
	});

	it.each(['remove', 'bulk remove', 'failed remove'])('retries a 404 an event refused to apply after a %s', async (kind) => {
		const request = deferred();

		(backendClient.DELETE as Mock).mockReturnValueOnce(request.promise);
		(backendClient.POST as Mock).mockReturnValueOnce(request.promise);

		store.set({ id: ID, data: mockLocation });

		const removal = kind === 'bulk remove' ? store.bulkRemove({ ids: [ID] }) : store.remove({ id: ID });
		const outcome =
			kind === 'failed remove'
				? expect(removal).rejects.toBeInstanceOf(WeatherApiException)
				: expect(removal).resolves.toEqual(kind === 'remove' ? true : { succeeded: [ID], failed: [] });

		event('Renamed');

		const readBack = deferred();

		(backendClient.GET as Mock).mockReturnValueOnce(readBack.promise);
		request.resolve(
			kind === 'bulk remove'
				? { data: { data: { succeeded: [ID], failed: [] } }, error: undefined }
				: { response: { status: kind === 'remove' ? 204 : 500 } }
		);

		await vi.waitFor(() => expect(backendClient.GET).toHaveBeenCalledTimes(1));

		event('Renamed again');

		if (kind === 'bulk remove') {
			// The list without it is refused too, and the location's own read fails
			(backendClient.GET as Mock).mockRejectedValueOnce(new TypeError('Failed to fetch'));
			readBack.resolve({ data: { data: [] }, response: { status: 200 } });
		} else {
			readBack.resolve(notFound);
		}

		(backendClient.GET as Mock).mockResolvedValueOnce(notFound);
		await outcome;

		expect(store.findById(ID)?.name).toBe('Renamed again');

		await vi.advanceTimersByTimeAsync(1000);

		// Its retry waits in the store's detail read queue for the pause after its first read
		expect(store.findById(ID)?.name).toBe('Renamed again');

		await vi.advanceTimersByTimeAsync(1000);

		expect(store.findById(ID)).toBeNull();
	});
});

describe('WeatherLocations Store writes with an unknown outcome', () => {
	const ID = mockLocationRes.id;
	const OTHER = mockLocationRes2.id;

	const failures: [string, (mock: Mock) => void][] = [
		['gets no response', (mock) => mock.mockRejectedValueOnce(new TypeError('Failed to fetch'))],
		['gets a 500', (mock) => mock.mockResolvedValueOnce({ error: { message: 'boom' }, response: { status: 500 } })],
		['gets a response it cannot read', (mock) => mock.mockResolvedValueOnce({ data: { data: { id: 'x' } }, response: { status: 200 } })],
	];

	const ok = (value: unknown): unknown => ({ data: { data: value }, error: undefined, response: { status: 200 } });
	const gone = { data: undefined, error: { message: 'Not found' }, response: { status: 404 } };

	const addPayload = { id: ID, draft: false, data: { type: mockLocationRes.type, name: 'Home' } };

	let store: ReturnType<typeof useWeatherLocations>;

	beforeEach(() => {
		setActivePinia(createPinia());
		store = useWeatherLocations();
		vi.resetAllMocks();
	});

	it.each(failures)('keeps a location the server created though the create %s', async (_, fail) => {
		fail(backendClient.POST);
		backendClient.GET.mockResolvedValueOnce(ok(mockLocationRes));

		await expect(store.add(addPayload)).rejects.toThrow();

		expect(store.findById(ID)).toEqual(mockLocation);
	});

	it('retries the read back of a create that gets no response, though nothing is cached for it', async () => {
		backendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		backendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok(mockLocationRes));

		await expect(store.add(addPayload)).rejects.toThrow('Failed to fetch');

		expect(store.findById(ID)).toBeNull();

		await vi.advanceTimersByTimeAsync(2000);

		expect(store.findById(ID)).toEqual(mockLocation);
	});

	it('stops reading a failed create back once the server does not have it', async () => {
		backendClient.POST.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		backendClient.GET.mockResolvedValue(gone);

		await expect(store.add(addPayload)).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(60_000);

		expect(store.findById(ID)).toBeNull();
		expect(backendClient.GET).toHaveBeenCalledTimes(1);
	});

	it.each(failures)('keeps a draft whose save %s and does not take a location under its ID for it', async (_, fail) => {
		await store.add({ ...addPayload, draft: true });

		fail(backendClient.POST);
		backendClient.GET.mockResolvedValue(ok({ ...mockLocationRes, name: 'Another' }));

		await expect(store.save({ id: ID })).rejects.toThrow();
		await vi.advanceTimersByTimeAsync(10_000);

		expect(store.findById(ID)).toMatchObject({ draft: true, name: 'Home' });
		expect(store.semaphore.updating).toEqual([]);
		expect(backendClient.GET).not.toHaveBeenCalled();
	});

	it('reads the list once, not each location, after a confirmed bulk removal that events blocked', async () => {
		const ids = [ID, OTHER];

		store.set({ id: ID, data: mockLocation });
		store.set({ id: OTHER, data: mockLocation2 });

		const request = deferred();

		backendClient.POST.mockReturnValueOnce(request.promise);
		const removal = store.bulkRemove({ ids });

		store.onEvent({ id: ID, type: mockLocation.type, data: { ...mockLocationRes, name: 'Renamed' } });
		store.onEvent({ id: OTHER, type: mockLocation.type, data: { ...mockLocationRes2, name: 'Renamed' } });

		backendClient.GET.mockResolvedValueOnce(ok([]));
		request.resolve({ data: { data: { succeeded: ids, failed: [] } }, error: undefined, response: { status: 200 } });

		await expect(removal).resolves.toEqual({ succeeded: ids, failed: [] });

		expect(backendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.findAll()).toEqual([]);
	});

	it.each([
		['finds the location gone', gone, true],
		['finds the location still there', ok(mockLocationRes), false],
	])('keeps the location of a failed removal while its read back is retried, until that %s', async (_, answer, isGone) => {
		store.set({ id: ID, data: mockLocation });

		backendClient.DELETE.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		backendClient.GET.mockResolvedValueOnce({ error: { message: 'Unavailable' }, response: { status: 503 } }).mockResolvedValueOnce(answer);

		await expect(store.remove({ id: ID })).rejects.toBeInstanceOf(WeatherApiException);

		expect(store.findById(ID)).not.toBeNull();

		await vi.advanceTimersByTimeAsync(2000);

		expect(store.findById(ID) === null).toBe(isGone);
	});

	it.each(failures)('shows what the server saved when an update %s', async (_, fail) => {
		store.set({ id: ID, data: mockLocation });

		fail(backendClient.PATCH);
		backendClient.GET.mockResolvedValueOnce(ok({ ...mockLocationRes, name: 'Saved' }));

		await expect(store.edit({ id: ID, data: { type: mockLocationRes.type, name: 'Saved' } })).rejects.toThrow();

		expect(store.findById(ID)?.name).toBe('Saved');
	});

	it('retries the read back of an update that gets no response', async () => {
		store.set({ id: ID, data: mockLocation });

		backendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		backendClient.GET.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(ok({ ...mockLocationRes, name: 'Saved' }));

		await expect(store.edit({ id: ID, data: { type: mockLocationRes.type, name: 'Saved' } })).rejects.toThrow('Failed to fetch');

		expect(store.findById(ID)?.name).toBe('Home');

		await vi.advanceTimersByTimeAsync(2000);

		expect(store.findById(ID)?.name).toBe('Saved');
	});

	it('waits as long as a throttled read back asks before reading the location again', async () => {
		// The wait the backend asked for holds the store's detail reads until a time on the clock
		vi.useFakeTimers();

		store.set({ id: ID, data: mockLocation });

		backendClient.PATCH.mockRejectedValueOnce(new TypeError('Failed to fetch'));
		backendClient.GET.mockResolvedValueOnce({
			data: undefined,
			error: { message: 'Too Many Requests' },
			response: { status: 429, headers: new Headers({ 'Retry-After': '20' }) },
		}).mockResolvedValueOnce(ok({ ...mockLocationRes, name: 'Saved' }));

		await expect(store.edit({ id: ID, data: { type: mockLocationRes.type, name: 'Saved' } })).rejects.toThrow('Failed to fetch');

		await vi.advanceTimersByTimeAsync(19_999);

		expect(store.findById(ID)?.name).toBe('Home');

		await vi.advanceTimersByTimeAsync(1);

		expect(store.findById(ID)?.name).toBe('Saved');
	});

	it('does not read a location back after an update the server refused', async () => {
		store.set({ id: ID, data: mockLocation });

		backendClient.PATCH.mockResolvedValueOnce({ error: { message: 'no' }, response: { status: 422 } });

		await expect(store.edit({ id: ID, data: { type: mockLocationRes.type, name: 'Refused' } })).rejects.toThrow();

		expect(store.findById(ID)?.name).toBe('Home');
		expect(backendClient.GET).not.toHaveBeenCalled();
	});

	it.each(failures)('drops the locations the server removed when a bulk removal %s, with one list read', async (_, fail) => {
		store.set({ id: ID, data: mockLocation });
		store.set({ id: OTHER, data: mockLocation2 });

		fail(backendClient.POST);
		backendClient.GET.mockResolvedValueOnce(ok([mockLocationRes2]));

		await expect(store.bulkRemove({ ids: [ID, OTHER] })).rejects.toBeInstanceOf(WeatherApiException);

		expect(store.findById(ID)).toBeNull();
		expect(store.findById(OTHER)).not.toBeNull();
		expect(backendClient.GET).toHaveBeenCalledTimes(1);
		expect(store.semaphore.deleting).toEqual([]);
	});
});
