import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SessionRefreshResult } from '../../auth/store/session.store.types';
import { BACKUP_REQUEST_TIMEOUT_MS } from '../system.constants';

import { BackupSessionExpiredError, type IBackup, useBackups } from './useBackups';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockDelete = vi.fn();

const sessionStore = {
	sessionGeneration: 1,
	clear: vi.fn<() => void>(),
	accessToken: vi.fn<() => string | null>(),
	isExpired: vi.fn<() => boolean>(),
	refreshSession: vi.fn<() => Promise<SessionRefreshResult>>(),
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
		sessionStore.sessionGeneration = 1;
		mockGet.mockResolvedValue({ data: { data: [] }, error: undefined });
		mockPost.mockResolvedValue({ data: { data: { id: 'backup-1' } }, error: undefined });
		sessionStore.accessToken.mockReturnValue('access-1');
		sessionStore.isExpired.mockReturnValue(false);
		sessionStore.refreshSession.mockResolvedValue('refreshed');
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
			expect(sessionStore.refreshSession).not.toHaveBeenCalled();
		});

		it('refreshes an expired access token first', async () => {
			sessionStore.isExpired.mockReturnValue(true);
			sessionStore.refreshSession.mockImplementation(async () => {
				sessionStore.accessToken.mockReturnValue('access-2');

				return 'refreshed';
			});

			const { uploadBackup } = useBackups();

			await uploadBackup(new File(['backup'], 'backup.tar.gz'));

			expect(sessionStore.refreshSession).toHaveBeenCalledTimes(1);
			expect(authorizationOf(0)).toBe('Bearer access-2');
		});

		it('ends the session and sends nothing when the backend rejects the refresh', async () => {
			sessionStore.isExpired.mockReturnValue(true);
			sessionStore.refreshSession.mockResolvedValue('rejected');

			const { uploadBackup, downloadBackup } = useBackups();

			await expect(uploadBackup(new File(['backup'], 'backup.tar.gz'))).rejects.toBeInstanceOf(BackupSessionExpiredError);
			await expect(downloadBackup({ id: 'backup-1', name: 'Nightly' } as IBackup)).rejects.toBeInstanceOf(BackupSessionExpiredError);

			expect(sessionStore.clear).toHaveBeenCalledTimes(2);
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it('leaves a session another sign-in or sign-out replaced during the refresh alone', async () => {
			sessionStore.isExpired.mockReturnValue(true);
			sessionStore.refreshSession.mockImplementation(async () => {
				sessionStore.sessionGeneration++;

				return 'rejected';
			});

			const { uploadBackup } = useBackups();

			await expect(uploadBackup(new File(['backup'], 'backup.tar.gz'))).rejects.toBeInstanceOf(BackupSessionExpiredError);

			expect(sessionStore.clear).not.toHaveBeenCalled();
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it('keeps the session but sends nothing when the refresh cannot reach the backend', async () => {
			const timeout = new Error('Request timed out');

			sessionStore.isExpired.mockReturnValue(true);
			sessionStore.refreshSession.mockRejectedValue(timeout);

			const { uploadBackup } = useBackups();

			await expect(uploadBackup(new File(['backup'], 'backup.tar.gz'))).rejects.toBe(timeout);

			expect(sessionStore.clear).not.toHaveBeenCalled();
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it('keeps the session and fails the request when the refresh meets a server error', async () => {
			sessionStore.isExpired.mockReturnValue(true);
			sessionStore.refreshSession.mockResolvedValue('unavailable');

			const { uploadBackup, downloadBackup } = useBackups();

			const upload = uploadBackup(new File(['backup'], 'backup.tar.gz'));
			const download = downloadBackup({ id: 'backup-1', name: 'Nightly' } as IBackup);

			await expect(upload).rejects.toThrow('Session refresh failed');
			await expect(upload).rejects.not.toBeInstanceOf(BackupSessionExpiredError);
			await expect(download).rejects.not.toBeInstanceOf(BackupSessionExpiredError);

			expect(sessionStore.clear).not.toHaveBeenCalled();
			expect(fetchMock).not.toHaveBeenCalled();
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

	it('passes on why the server refused a restore', async () => {
		const { restoreBackup } = useBackups();

		await expect(restoreBackup('backup-1')).resolves.toEqual({ success: true, reason: null });

		mockPost.mockResolvedValue({ data: undefined, error: { error: { details: { reason: 'Update Smart Panel first' } } }, response: { status: 400 } });
		await expect(restoreBackup('backup-1')).resolves.toEqual({ success: false, reason: 'Update Smart Panel first' });

		mockPost.mockResolvedValue({ data: undefined, error: {}, response: { status: 400 } });
		await expect(restoreBackup('backup-1')).resolves.toEqual({ success: false, reason: null });

		mockPost.mockResolvedValue({
			data: undefined,
			error: { error: { details: { reason: 'Something went wrong on our side.' } } },
			response: { status: 500 },
		});
		await expect(restoreBackup('backup-1')).resolves.toEqual({ success: false, reason: null });

		mockPost.mockRejectedValue(new TypeError('Failed to fetch'));
		await expect(restoreBackup('backup-1')).resolves.toEqual({ success: false, reason: null });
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
