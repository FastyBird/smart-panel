import { type ComputedRef, computed } from 'vue';

import { UsersModuleUserRole } from '../../../openapi.constants';
import { useSession } from '../../auth/composables/useSession';

/** Whether the signed-in user is an admin or an owner: the screens the Overview links to are open to them only. */
export const useIsAdmin = (): { isAdmin: ComputedRef<boolean> } => {
	const { profile } = useSession();

	const isAdmin = computed<boolean>(
		(): boolean => profile.value?.role === UsersModuleUserRole.admin || profile.value?.role === UsersModuleUserRole.owner
	);

	return { isAdmin };
};
