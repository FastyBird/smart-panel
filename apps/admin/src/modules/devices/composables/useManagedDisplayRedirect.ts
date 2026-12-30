import { computed, watch } from 'vue';
import { useRouter } from 'vue-router';

import { RouteNames } from '../devices.constants';
import { isManagedDisplay } from '../managed-display';
import type { IChannel } from '../store/channels.store.types';
import type { IDevice } from '../store/devices.store.types';

/** Bookmarks and drawer routes can bypass row actions. Never mount an editor while redirecting. */
export const useManagedDisplayRedirect = (target: () => IDevice | IChannel | null | undefined) => {
	const router = useRouter();
	const managed = computed(() => isManagedDisplay(target()));

	watch(
		managed,
		(blocked) => {
			const record = target();
			if (blocked && record) {
				void router.replace({ name: RouteNames.DEVICE, params: { id: 'device' in record ? record.device : record.id } });
			}
		},
		{ immediate: true }
	);

	return managed;
};
