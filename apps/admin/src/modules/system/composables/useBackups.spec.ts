import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BACKUP_REQUEST_TIMEOUT_MS } from '../system.constants';

import { useBackups } from './useBackups';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockDelete = vi.fn();

vi.mock('vue3-cookies', () => ({
	useCookies: () => ({ cookies: { get: vi.fn() } }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: { GET: mockGet, POST: mockPost, DELETE: mockDelete } }),
	};
});

describe('useBackups', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGet.mockResolvedValue({ data: { data: [] }, error: undefined });
		mockPost.mockResolvedValue({ data: { data: { id: 'backup-1' } }, error: undefined });
	});

	it('gives a backup create and a restore up to BACKUP_REQUEST_TIMEOUT_MS', async () => {
		const { createBackup, restoreBackup } = useBackups();

		await createBackup('Nightly');

		expect(mockPost).toHaveBeenCalledWith('/modules/system/backups', expect.objectContaining({ requestTimeoutMs: BACKUP_REQUEST_TIMEOUT_MS }));

		mockPost.mockClear();
		await restoreBackup('backup-1');

		expect(mockPost).toHaveBeenCalledWith(
			'/modules/system/backups/{id}/restore',
			expect.objectContaining({ requestTimeoutMs: BACKUP_REQUEST_TIMEOUT_MS })
		);
	});

	it('keeps loading until overlapping reads settle, and keeps the newest list', async () => {
		const resolvers: ((value: unknown) => void)[] = [];

		mockGet.mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)));

		const { backups, loading, fetchBackups } = useBackups();

		const older = fetchBackups();
		const newer = fetchBackups();

		expect(loading.value).toBe(true);

		// The newer read answers first
		resolvers[1]!({ data: { data: [{ id: 'new' }] }, error: undefined });
		await newer;

		expect(loading.value).toBe(true);
		expect(backups.value).toEqual([{ id: 'new' }]);

		// The older, slower read must not overwrite the newer list
		resolvers[0]!({ data: { data: [{ id: 'old' }] }, error: undefined });
		await older;

		expect(loading.value).toBe(false);
		expect(backups.value).toEqual([{ id: 'new' }]);
	});
});
