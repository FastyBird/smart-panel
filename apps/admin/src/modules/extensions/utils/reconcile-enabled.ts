import { EXTENSION_TOGGLE_RECONCILE_DELAY_MS } from '../extensions.constants';

interface IReconcileEnabledStore {
	get: (payload: { type: string }) => Promise<unknown>;
	data: Record<string, { enabled: boolean } | undefined>;
}

const readShows = async (store: IReconcileEnabledStore, type: string, enabled: boolean): Promise<boolean> => {
	try {
		await store.get({ type });
	} catch {
		// Unknown is not applied: the caller acts only on a state the backend has reported
		return false;
	}

	return store.data[type]?.enabled === enabled;
};

/**
 * After an enable or disable whose outcome is unknown (timed out or aborted), reads the extension until it shows the requested
 * state. A request that was given up on may still be running on the backend, so a read straight away can see the old state
 * while the change commits afterwards: when it does, the extension is read once more after a fixed delay. Resolves whether
 * the backend reports the requested state, and leaves the shared store with the last state it reported.
 */
export const reconcileExtensionEnabled = async (
	store: IReconcileEnabledStore,
	type: string,
	enabled: boolean,
	delayMs: number = EXTENSION_TOGGLE_RECONCILE_DELAY_MS
): Promise<boolean> => {
	if (await readShows(store, type, enabled)) {
		return true;
	}

	await new Promise<void>((resolve) => setTimeout(resolve, delayMs));

	return readShows(store, type, enabled);
};
