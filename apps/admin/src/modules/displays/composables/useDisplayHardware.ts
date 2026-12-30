import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';

import { useBackend } from '../../../common';
import type { Hardware } from '../display-hardware';

/** A short-lived admin view. Only the server can renew a measurement or grant. */
export const useDisplayHardware = (registration: () => string | null, active: () => boolean = () => true) => {
	const backend = useBackend();
	const snapshot = shallowRef<Hardware | null>(null);
	const failed = ref(false);
	const loading = ref(false);
	const now = ref(0);
	const visible = ref(!document.hidden);
	const id = computed(() => (active() && visible.value ? registration() : null));
	let controller: AbortController | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const clock = setInterval(() => {
		if (snapshot.value) now.value = origin + performance.now();
	}, 500);
	let origin = 0;
	let disposed = false;

	const stop = (): void => {
		clearTimeout(timer);
		controller?.abort();
		controller = undefined;
		loading.value = false;
	};

	const refresh = async (): Promise<void> => {
		stop();
		const display = id.value;
		if (disposed || !display) return;
		const request = new AbortController();
		controller = request;
		loading.value = true;
		const started = performance.now();
		const timeout = setTimeout(() => request.abort(), 5000);

		try {
			const { data } = await backend.client.GET('/plugins/devices-display/hardware/{id}', {
				params: { path: { id: display } },
				signal: request.signal,
			});
			if (controller !== request) return;
			if (!data || request.signal.aborted) throw new Error('Hardware unavailable');
			snapshot.value = data.data;
			origin = data.data.server_time - started;
			now.value = origin + performance.now();
			failed.value = false;
		} catch {
			if (controller !== request) return;
			snapshot.value = null;
			failed.value = true;
		} finally {
			clearTimeout(timeout);
			if (controller === request) {
				controller = undefined;
				loading.value = false;
				const pending = snapshot.value?.functions.some((item) => item.result === 'pending');
				timer = setTimeout(refresh, pending ? 750 : 3000);
			}
		}
	};

	const onVisibility = (): void => {
		visible.value = !document.hidden;
	};
	document.addEventListener('visibilitychange', onVisibility);
	watch(
		id,
		() => {
			stop();
			snapshot.value = null;
			failed.value = false;
			void refresh();
		},
		{ immediate: true, flush: 'sync' }
	);

	onBeforeUnmount(() => {
		disposed = true;
		clearInterval(clock);
		stop();
		document.removeEventListener('visibilitychange', onVisibility);
	});

	return { snapshot, failed, loading, now, refresh };
};
