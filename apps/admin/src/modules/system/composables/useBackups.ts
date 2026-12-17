import { type Ref, ref } from 'vue';

import { MODULES_PREFIX } from '../../../app.constants';
import { getErrorReason, injectStoresManager, useBackend } from '../../../common';
import type { components, operations } from '../../../openapi';
import { sessionStoreKey } from '../../auth/store/keys';
import { BACKUP_REQUEST_TIMEOUT_MS, SYSTEM_MODULE_PREFIX } from '../system.constants';

// Detect Home Assistant ingress prefix so direct fetch() calls resolve behind
// a path-prefixed reverse proxy
const ingressMatch = window.location.pathname.match(/^(\/api\/hassio_ingress\/[^/]+)/);
const ingressBase = ingressMatch ? ingressMatch[1] : '';

export type IBackupContribution = components['schemas']['SystemModuleDataBackupContribution'];
export type IBackup = components['schemas']['SystemModuleDataBackup'];

export interface IBackupRestoreResult {
	success: boolean;
	/** Why the server refused the restore, if it said so */
	reason: string | null;
}

/** The session ended while a backup was being uploaded or downloaded; the user has to sign in again */
export class BackupSessionExpiredError extends Error {
	constructor() {
		super('Session expired.');
		this.name = 'BackupSessionExpiredError';
	}
}

export interface IUseBackups {
	backups: Ref<IBackup[]>;
	loading: Ref<boolean>;
	/** The last read of the list failed */
	failed: Ref<boolean>;
	creating: Ref<boolean>;
	fetchBackups: () => Promise<void>;
	createBackup: (name?: string) => Promise<IBackup | null>;
	deleteBackup: (id: string) => Promise<boolean>;
	restoreBackup: (id: string) => Promise<IBackupRestoreResult>;
	downloadBackup: (backup: IBackup) => Promise<void>;
	uploadBackup: (file: File) => Promise<boolean>;
}

export const useBackups = (): IUseBackups => {
	const backend = useBackend();
	const sessionStore = injectStoresManager().getStore(sessionStoreKey);

	const backups = ref<IBackup[]>([]);
	const loading = ref(false);
	const failed = ref(false);
	const creating = ref(false);

	// Ingress-aware base for the two multipart fetch() calls below that bypass the
	// openapi-fetch client. The typed API calls use literal paths so openapi-fetch
	// can infer the correct request/response shapes without `as any` casts.
	const backupsFetchBase = `${window.location.origin}${ingressBase}/api/v1/${MODULES_PREFIX}/${SYSTEM_MODULE_PREFIX}/backups`;

	/**
	 * The two multipart fetch() calls bypass the client and its auth middleware, so they take the in-memory access token
	 * from the session store themselves, refreshing it first when it has expired. A refresh the backend rejects ends the
	 * session as the middleware does, and stops the request: it throws `BackupSessionExpiredError`. A refresh that timed
	 * out, could not reach the backend or met a server error says nothing about the session and only stops the request.
	 */
	const resolveAccessToken = async (): Promise<string | null> => {
		if (sessionStore.isExpired()) {
			const generation = sessionStore.sessionGeneration;

			const result = await sessionStore.refreshSession();

			// A server error says nothing about the session: only this request fails
			if (result === 'unavailable') {
				throw new Error('Session refresh failed');
			}

			if (result === 'rejected') {
				if (generation === sessionStore.sessionGeneration) {
					sessionStore.clear();
				}

				throw new BackupSessionExpiredError();
			}
		}

		return sessionStore.accessToken();
	};

	// A create, upload and delete can each start a read while another is still in flight. Loading stays on until the
	// last one settles, and only the newest read writes the list, so an older, slower answer cannot overwrite it
	let pendingReads = 0;
	let readSequence = 0;

	const fetchBackups = async (): Promise<void> => {
		const sequence = ++readSequence;

		pendingReads++;
		loading.value = true;

		try {
			const { data: responseData, error } = await backend.client.GET('/modules/system/backups', {});

			if (sequence !== readSequence) {
				return;
			}

			if (error || !responseData?.data) {
				failed.value = true;

				return;
			}

			backups.value = responseData.data;
			failed.value = false;
		} catch {
			if (sequence === readSequence) {
				failed.value = true;
			}
		} finally {
			pendingReads--;
			loading.value = pendingReads > 0;
		}
	};

	const createBackup = async (name?: string): Promise<IBackup | null> => {
		creating.value = true;

		try {
			const body = name ? { data: { name } } : undefined;

			const { data: responseData, error } = await backend.client.POST('/modules/system/backups', {
				body,
				requestTimeoutMs: BACKUP_REQUEST_TIMEOUT_MS,
			});

			if (error || !responseData?.data) {
				return null;
			}

			const created = responseData.data;

			await fetchBackups();

			return created;
		} catch {
			return null;
		} finally {
			creating.value = false;
		}
	};

	const deleteBackup = async (id: string): Promise<boolean> => {
		try {
			// openapi-fetch does not throw on HTTP errors — inspect `error` to avoid
			// silently reporting success on 4xx/5xx responses
			const { error } = await backend.client.DELETE('/modules/system/backups/{id}', {
				params: { path: { id } },
			});

			if (error) {
				return false;
			}

			await fetchBackups();

			return true;
		} catch {
			return false;
		}
	};

	const restoreBackup = async (id: string): Promise<IBackupRestoreResult> => {
		try {
			// openapi-fetch does not throw on HTTP errors — inspect `error` to avoid
			// silently reporting success on 4xx/5xx responses
			const { error, response } = await backend.client.POST('/modules/system/backups/{id}/restore', {
				params: { path: { id } },
				requestTimeoutMs: BACKUP_REQUEST_TIMEOUT_MS,
			});

			if (error) {
				// A server error carries only a generic text, which says less than the caller's own message
				const refused = response.status < 500;

				return {
					success: false,
					reason: refused ? getErrorReason<operations['post-system-module-backup-restore']>(error, '') || null : null,
				};
			}

			return { success: true, reason: null };
		} catch {
			return { success: false, reason: null };
		}
	};

	const downloadBackup = async (backup: IBackup): Promise<void> => {
		const accessToken = await resolveAccessToken();

		const url = `${backupsFetchBase}/${backup.id}/download`;

		const response = await fetch(url, {
			headers: {
				...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
			},
		});

		if (!response.ok) {
			throw new Error('Download failed');
		}

		const blob = await response.blob();
		const link = document.createElement('a');
		const objectUrl = URL.createObjectURL(blob);

		link.href = objectUrl;
		link.download = `smart-panel-backup-${backup.name || backup.id}.tar.gz`;
		link.click();

		// Defer revocation — Safari in particular may not have captured a reference
		// to the blob by the time click() returns synchronously, and revoking in the
		// same tick can produce an empty download
		setTimeout(() => URL.revokeObjectURL(objectUrl), 2_000);
	};

	const uploadBackup = async (file: File): Promise<boolean> => {
		const accessToken = await resolveAccessToken();

		const url = `${backupsFetchBase}/upload`;

		const formData = new FormData();
		formData.append('file', file);

		try {
			const response = await fetch(url, {
				method: 'POST',
				headers: {
					...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
				},
				body: formData,
			});

			if (!response.ok) {
				return false;
			}

			await fetchBackups();

			return true;
		} catch {
			return false;
		}
	};

	return {
		backups,
		loading,
		failed,
		creating,
		fetchBackups,
		createBackup,
		deleteBackup,
		restoreBackup,
		downloadBackup,
		uploadBackup,
	};
};
