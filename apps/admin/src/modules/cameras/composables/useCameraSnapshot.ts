import { type ComputedRef, type MaybeRefOrGetter, type Ref, computed, onScopeDispose, ref, toValue, watch } from 'vue';

import { MODULES_PREFIX } from '../../../app.constants';
import { useBackend } from '../../../common';
import { CAMERAS_MODULE_PREFIX, SNAPSHOT_REFRESH_MS, SNAPSHOT_REQUEST_TIMEOUT_MS } from '../cameras.constants';
import { isModuleDisabledError, readErrorMessage } from '../cameras.utils';

export type CameraSnapshotError = 'offline' | 'busy' | 'unavailable' | 'module_disabled' | 'not_found' | 'failed';

/**
 * How one reload ended: `loaded` set a new image, `failed` set `error`, and `superseded` means a later reload, another
 * device or profile, or disposal cancelled it, so it changed nothing.
 */
export type CameraSnapshotLoadResult = 'loaded' | 'failed' | 'superseded';

export interface IUseCameraSnapshotOptions {
	profile?: MaybeRefOrGetter<string | null>;
	hq?: boolean;
	/** How often the image refreshes on its own; `null` or 0 never. It may change while the snapshot is shown. */
	refreshMs?: MaybeRefOrGetter<number | null>;
	active?: MaybeRefOrGetter<boolean>;
}

export interface IUseCameraSnapshot {
	url: Ref<string | null>;
	/** The seconds since the shown image was taken; it keeps counting while later refreshes fail. */
	ageSeconds: ComputedRef<number | null>;
	takenAt: Ref<Date | null>;
	/** The type of the current snapshot blob, such as `image/jpeg`. */
	mimeType: Ref<string | null>;
	error: Ref<CameraSnapshotError | null>;
	loading: Ref<boolean>;
	reload: (options?: { hq?: boolean }) => Promise<CameraSnapshotLoadResult>;
}

const mapError = (status: number, error: unknown, headers: Headers | undefined): CameraSnapshotError => {
	if (isModuleDisabledError(status, error)) {
		return 'module_disabled';
	}

	if (status === 404) {
		return 'not_found';
	}

	if (status === 503) {
		const message = readErrorMessage(error);

		if (message === 'Camera is offline') {
			return 'offline';
		}

		if (message === 'Camera is busy' || headers?.has('Retry-After')) {
			return 'busy';
		}

		return 'unavailable';
	}

	return 'failed';
};

export const useCameraSnapshot = (deviceId: MaybeRefOrGetter<string>, options: IUseCameraSnapshotOptions = {}): IUseCameraSnapshot => {
	const backend = useBackend();

	const url = ref<string | null>(null);
	const takenAt = ref<Date | null>(null);
	/** The clock the age is measured against; it ticks once a second while an image is shown. */
	const now = ref(Date.now());
	const ageSeconds = computed<number | null>(() =>
		takenAt.value === null ? null : Math.max(0, Math.floor((now.value - takenAt.value.getTime()) / 1000))
	);
	const mimeType = ref<string | null>(null);
	const error = ref<CameraSnapshotError | null>(null);
	const loading = ref(false);

	let controller: AbortController | null = null;
	let requestId = 0;
	let inFlight = false;
	let timer: ReturnType<typeof setInterval> | null = null;
	let clockTimer: ReturnType<typeof setInterval> | null = null;
	let disposed = false;
	/** Set by an answer that will not change on its own (no camera, module off); only another device or profile clears it. */
	let halted = false;

	const refreshInterval = (): number | null => (options.refreshMs === undefined ? SNAPSHOT_REFRESH_MS : toValue(options.refreshMs));
	const isActive = (): boolean => (options.active === undefined ? true : toValue(options.active));
	const isVisible = (): boolean => typeof document === 'undefined' || document.visibilityState === 'visible';

	const revokeCurrent = (): void => {
		if (url.value !== null) {
			URL.revokeObjectURL(url.value);
			url.value = null;
		}
	};

	const abortRunning = (): void => {
		requestId++;
		controller?.abort();
		controller = null;
		inFlight = false;
		loading.value = false;
	};

	const load = async (hq: boolean): Promise<CameraSnapshotLoadResult> => {
		abortRunning();

		const id = ++requestId;
		const abortController = new AbortController();

		controller = abortController;
		inFlight = true;
		loading.value = true;

		const profile = options.profile === undefined ? null : toValue(options.profile);
		const query: { profile?: string; hq: 'true' | 'false' } = { hq: hq ? 'true' : 'false' };

		if (profile) {
			query.profile = profile;
		}

		// The shared client sets no timeout: a stalled request would keep `inFlight` set and block every later refresh.
		let deadline: ReturnType<typeof setTimeout> | null = null;

		const timedOut = new Promise<never>((_resolve, reject) => {
			deadline = setTimeout(() => {
				deadline = null;
				abortController.abort();
				reject(new Error('Snapshot request timed out'));
			}, SNAPSHOT_REQUEST_TIMEOUT_MS);
		});

		try {
			const {
				data,
				error: apiError,
				response,
			} = (await Promise.race([
				backend.client.GET(`/${MODULES_PREFIX}/${CAMERAS_MODULE_PREFIX}/cameras/{deviceId}/snapshot`, {
					params: { path: { deviceId: toValue(deviceId) }, query },
					signal: abortController.signal,
					parseAs: 'blob',
				} as never),
				timedOut,
			])) as { data?: Blob; error?: unknown; response?: Response };

			if (id !== requestId || disposed) {
				return 'superseded';
			}

			if (apiError !== undefined || !data) {
				error.value = mapError(response?.status ?? 0, apiError, response?.headers);

				if (error.value === 'not_found' || error.value === 'module_disabled') {
					halted = true;
					stopTimer();
				}

				return 'failed';
			}

			const age = Number(response?.headers.get('X-Snapshot-Age'));
			const nextUrl = URL.createObjectURL(data);

			revokeCurrent();
			url.value = nextUrl;
			mimeType.value = data.type || null;
			const loadedAt = Date.now();

			now.value = loadedAt;
			takenAt.value = new Date(loadedAt - (Number.isFinite(age) && age >= 0 ? age : 0) * 1000);
			error.value = null;

			return 'loaded';
		} catch {
			if (id !== requestId || disposed) {
				return 'superseded';
			}

			error.value = 'failed';

			return 'failed';
		} finally {
			if (deadline !== null) {
				clearTimeout(deadline);
			}

			if (id === requestId) {
				inFlight = false;
				loading.value = false;
				controller = null;
			}
		}
	};

	const reload = (reloadOptions?: { hq?: boolean }): Promise<CameraSnapshotLoadResult> => load(reloadOptions?.hq ?? options.hq ?? false);

	const onTick = (): void => {
		if (!halted && !inFlight && isVisible() && isActive()) {
			void reload();
		}
	};

	const onVisibilityChange = (): void => {
		if (!halted && !inFlight && isVisible() && isActive()) {
			void reload();
		}
	};

	const startTimer = (): void => {
		const interval = refreshInterval();

		if (timer === null && interval !== null && interval > 0) {
			timer = setInterval(onTick, interval);
		}
	};

	function stopTimer(): void {
		if (timer !== null) {
			clearInterval(timer);
			timer = null;
		}
	}

	const stopClock = (): void => {
		if (clockTimer !== null) {
			clearInterval(clockTimer);
			clockTimer = null;
		}
	};

	// The age only advances while an image is shown.
	watch(url, (value) => {
		stopClock();

		if (value !== null && !disposed) {
			clockTimer = setInterval((): void => {
				now.value = Date.now();
			}, 1000);
		}
	});

	if (typeof document !== 'undefined') {
		document.addEventListener('visibilitychange', onVisibilityChange);
	}

	startTimer();

	watch(
		() => [toValue(deviceId), options.profile === undefined ? null : toValue(options.profile)],
		() => {
			abortRunning();
			revokeCurrent();
			takenAt.value = null;
			mimeType.value = null;
			error.value = null;
			halted = false;
			startTimer();

			if (isVisible() && isActive()) {
				void reload();
			}
		}
	);

	// Another interval takes effect at once: the running timer is replaced, the shown image stays
	watch(refreshInterval, () => {
		stopTimer();

		if (!halted && !disposed) {
			startTimer();
		}
	});

	watch(isActive, (active) => {
		if (active && !halted && !inFlight && isVisible()) {
			void reload();
		}
	});

	if (isVisible() && isActive()) {
		void reload();
	}

	onScopeDispose(() => {
		disposed = true;

		stopTimer();
		stopClock();

		if (typeof document !== 'undefined') {
			document.removeEventListener('visibilitychange', onVisibilityChange);
		}

		abortRunning();
		revokeCurrent();
	});

	return { url, ageSeconds, takenAt, mimeType, error, loading, reload };
};
