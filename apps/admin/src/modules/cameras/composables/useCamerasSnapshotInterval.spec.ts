import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SNAPSHOT_REFRESH_MS } from '../cameras.constants';

const STORAGE_KEY = 'fb:cameras:snapshotIntervalMs';

// The interval is shared by every tile, so each test starts from a fresh module
const load = async () => (await import('./useCamerasSnapshotInterval')).useCamerasSnapshotInterval;

describe('useCamerasSnapshotInterval', () => {
	beforeEach(() => {
		vi.resetModules();
		window.localStorage.clear();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		window.localStorage.clear();
	});

	it('starts at the default interval', async () => {
		const { intervalMs } = (await load())();

		expect(intervalMs.value).toBe(SNAPSHOT_REFRESH_MS);
	});

	it('starts at the interval the viewer chose before', async () => {
		window.localStorage.setItem(STORAGE_KEY, '30000');

		expect((await load())().intervalMs.value).toBe(30_000);
	});

	it('ignores a stored value that is not one of the options', async () => {
		window.localStorage.setItem(STORAGE_KEY, '1234');

		expect((await load())().intervalMs.value).toBe(SNAPSHOT_REFRESH_MS);
	});

	it('remembers a chosen interval and shares it with every user', async () => {
		const useInterval = await load();

		const first = useInterval();
		const second = useInterval();

		first.setIntervalMs(60_000);

		expect(second.intervalMs.value).toBe(60_000);
		expect(window.localStorage.getItem(STORAGE_KEY)).toBe('60000');
	});

	it('refuses an interval that is not one of the options', async () => {
		const interval = (await load())();

		interval.setIntervalMs(1_000);

		expect(interval.intervalMs.value).toBe(SNAPSHOT_REFRESH_MS);
	});

	it('works when the browser refuses its storage', async () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('blocked');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('blocked');
		});

		const interval = (await load())();

		expect(interval.intervalMs.value).toBe(SNAPSHOT_REFRESH_MS);

		interval.setIntervalMs(5_000);

		expect(interval.intervalMs.value).toBe(5_000);
	});
});
