import { type Ref, readonly, ref } from 'vue';

import { SNAPSHOT_REFRESH_MS, SNAPSHOT_REFRESH_OPTIONS_MS } from '../cameras.constants';

const STORAGE_KEY = 'fb:cameras:snapshotIntervalMs';

export interface IUseCamerasSnapshotInterval {
	/** How often a visible camera tile refreshes its snapshot, in milliseconds. */
	intervalMs: Readonly<Ref<number>>;
	options: readonly number[];
	setIntervalMs: (ms: number) => void;
}

const isOption = (ms: number): boolean => (SNAPSHOT_REFRESH_OPTIONS_MS as readonly number[]).includes(ms);

// The browser may refuse its storage (private windows, blocked site data): the default applies then
const readStored = (): number => {
	try {
		const stored = Number(window.localStorage.getItem(STORAGE_KEY));

		return isOption(stored) ? stored : SNAPSHOT_REFRESH_MS;
	} catch {
		return SNAPSHOT_REFRESH_MS;
	}
};

let state: Ref<number> | null = null;

/**
 * The snapshot refresh interval of the camera tiles, chosen by the viewer on the cameras page. It is kept in this
 * browser only, and every tile shares it.
 */
export const useCamerasSnapshotInterval = (): IUseCamerasSnapshotInterval => {
	const intervalMs = (state ??= ref<number>(readStored()));

	const setIntervalMs = (ms: number): void => {
		if (!isOption(ms)) {
			return;
		}

		intervalMs.value = ms;

		try {
			window.localStorage.setItem(STORAGE_KEY, String(ms));
		} catch {
			// Not remembered for the next visit, but in effect now
		}
	};

	return {
		intervalMs: readonly(intervalMs),
		options: SNAPSHOT_REFRESH_OPTIONS_MS,
		setIntervalMs,
	};
};
