import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BACKUP_REQUEST_TIMEOUT_MS } from '../system.constants';

import { type IBackup, useBackups } from './useBackups';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockDelete = vi.fn();

const sessionStore = {
	accessToken: vi.fn<() => string | null>(),
	isExpired: vi.fn<() => boolean>(),
	refresh: vi.fn<() => Promise<boolean>>(),
};

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: () => ({ client: { GET: mockGet, POST: mockPost, DELETE: mockDelete } }),
		injectStoresManager: () => ({ getStore: () => sessionStore }),
	};
});

describe('useBackups', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGet.mockResolvedValue({ data: { data: [] }, error: undefined });
		mockPost.mockResolvedValue({ data: { data: { id: 'backup-1' } }, error: undefined });
		sessionStore.accessToken.mockReturnValue('access-1');
		sessionStore.isExpired.mockReturnValue(false);
		sessionStore.refresh.mockResolvedValue(true);
	});

	describe('direct multipart requests', () => {
		let fetchMock: ReturnType<typeof vi.fn>;

		beforeEach(() => {
			fetchMock = vi.fn(async () => new Response(new Blob(['backup']), { status: 200 }));
			vi.stubGlobal('fetch', fetchMock);
			URL.createObjectURL = vi.fn(() => 'blob:backup');
			URL.revokeObjectURL = vi.fn();
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		const authorizationOf = (call: number): string | null => new Headers((fetchMock.mock.calls[call][1] as RequestInit).headers).get('Authorization');

		it('authorizes an upload and a download with the in-memory access token', async () => {
			const { uploadBackup, downloadBackup } = useBackups();

			await uploadBackup(new File(['backup'], 'backup.tar.gz'));
			await downloadBackup({ id: 'backup-1', name: 'Nightly' } as IBackup);

			expect(authorizationOf(0)).toBe('Bearer access-1');
			expect(authorizationOf(1)).toBe('Bearer access-1');
			expect(sessionStore.refresh).not.toHaveBeenCalled();
		});

		it('refreshes an expired access token first', async () => {
			sessionStore.isExpired.mockReturnValue(true);
			sessionStore.refresh.mockImplementation(async () => {
				sessionStore.accessToken.mockReturnValue('access-2');

				return true;
			});

			const { uploadBackup } = useBackups();

			await uploadBackup(new File(['backup'], 'backup.tar.gz'));

			expect(sessionStore.refresh).toHaveBeenCalledTimes(1);
			expect(authorizationOf(0)).toBe('Bearer access-2');
		});

		it('sends no authorization without a session', async () => {
			sessionStore.accessToken.mockReturnValue(null);

			const { uploadBackup } = useBackups();

			await uploadBackup(new File(['backup'], 'backup.tar.gz'));

			expect(authorizationOf(0)).toBeNull();
		});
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
