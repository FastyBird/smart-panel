export interface IProtectDeadline {
	signal: AbortSignal;
	/** True once the deadline, not a caller or the network, aborted the request. */
	expired: () => boolean;
	clear: () => void;
}

/**
 * Aborts a request after the given time so a stalled backend cannot keep a store busy forever.
 * An expired deadline says nothing about the backend operation, which may still have finished.
 *
 * The deadline also aborts when `parent` aborts; `expired()` stays false then, so a caller's abort is not mistaken for a timeout.
 */
export const startProtectDeadline = (ms: number, parent?: AbortSignal): IProtectDeadline => {
	const controller = new AbortController();
	let expired = false;

	const onParentAbort = (): void => controller.abort(parent?.reason);

	if (parent?.aborted) {
		onParentAbort();
	} else {
		parent?.addEventListener('abort', onParentAbort, { once: true });
	}

	const timer = setTimeout((): void => {
		expired = true;
		controller.abort();
	}, ms);

	return {
		signal: controller.signal,
		expired: (): boolean => expired,
		clear: (): void => {
			clearTimeout(timer);
			parent?.removeEventListener('abort', onParentAbort);
		},
	};
};
