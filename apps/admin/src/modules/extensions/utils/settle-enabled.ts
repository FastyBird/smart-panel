import { effectScope, watch } from 'vue';

import { EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS } from '../extensions.constants';

export interface ISettleEnabledStore {
	get: (payload: { type: string }) => Promise<unknown>;
	data: Record<string, { enabled: boolean } | undefined>;
	semaphore: { updating: string[] };
}

/**
 * Reads the extension once. Resolves whether the backend reports the requested state; a failed read is not applied, so the
 * caller acts only on a state the backend has reported.
 */
export const readExtensionEnabled = async (store: ISettleEnabledStore, type: string, enabled: boolean): Promise<boolean> => {
	try {
		await store.get({ type });
	} catch {
		return false;
	}

	return store.data[type]?.enabled === enabled;
};

/**
 * Waits for the store to show the requested state of an extension after an enable or disable whose outcome is unknown. The
 * store learns a late commit from the extension event (or a reconnect re-read), so this resolves `true` as soon as it shows the
 * state, and `false` when a newer update of the same extension starts. When the timeout passes it makes one final read and
 * resolves that result, unless a newer update of the extension started in the meantime (the watcher stays active during the
 * read). The watcher and the timer are disposed on every outcome.
 */
export const waitForExtensionEnabled = (
	store: ISettleEnabledStore,
	type: string,
	enabled: boolean,
	timeoutMs: number = EXTENSION_TOGGLE_SETTLE_TIMEOUT_MS
): Promise<boolean> =>
	new Promise<boolean>((resolve) => {
		const scope = effectScope(true);

		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const finish = (result: boolean): void => {
			if (settled) {
				return;
			}

			settled = true;

			scope.stop();

			if (timer !== undefined) {
				clearTimeout(timer);
			}

			resolve(result);
		};

		scope.run(() => {
			watch(
				() => [store.data[type]?.enabled, store.semaphore.updating.includes(type)] as const,
				([current, updating]) => {
					if (updating) {
						finish(false);
					} else if (current === enabled) {
						finish(true);
					}
				},
				{ flush: 'sync', immediate: true }
			);
		});

		if (settled) {
			return;
		}

		timer = setTimeout(() => {
			timer = undefined;

			// The watcher stays alive during the final read, so a newer update of the extension that starts meanwhile wins with
			// `false`; the scope is disposed in finish() on every outcome.
			void readExtensionEnabled(store, type, enabled).then((result) => {
				finish(result && !store.semaphore.updating.includes(type));
			});
		}, timeoutMs);
	});
