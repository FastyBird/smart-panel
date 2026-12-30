import { type Ref, reactive } from 'vue';

import { MODULES_PREFIX } from '../../../app.constants';
import { useBackend } from '../../../common';
import { SPACES_MODULE_PREFIX } from '../../../modules/spaces/spaces.constants';

export type SpaceRoleDomain = 'lighting' | 'climate' | 'covers' | 'sensor';

export interface IRoleTarget {
	deviceId: string;
	deviceName: string;
	role: string | null;
}

export interface IRoleTargetsState {
	targets: IRoleTarget[];
	loading: boolean;
	/** The last read failed. Targets read before stay, so a failed refresh doesn't look like an empty space */
	failed: boolean;
}

export interface IUseSpaceRoleTargets {
	states: Record<SpaceRoleDomain, IRoleTargetsState>;
	load: (domain: SpaceRoleDomain) => Promise<void>;
}

const emptyState = (): IRoleTargetsState => ({ targets: [], loading: false, failed: false });

/** What the space's devices do in each domain with roles: lights, climate devices, covers and sensors. */
export const useSpaceRoleTargets = (spaceId: Ref<string | undefined>): IUseSpaceRoleTargets => {
	const { client } = useBackend();

	const states = reactive<Record<SpaceRoleDomain, IRoleTargetsState>>({
		lighting: emptyState(),
		climate: emptyState(),
		covers: emptyState(),
		sensor: emptyState(),
	});

	// Only the last request of a domain may fill it: a role change reads the targets again while an older read may run
	const requests: Record<SpaceRoleDomain, number> = { lighting: 0, climate: 0, covers: 0, sensor: 0 };

	const read = (domain: SpaceRoleDomain, id: string) => {
		const options = { params: { path: { id } } };

		switch (domain) {
			case 'lighting':
				return client.GET(`/${MODULES_PREFIX}/${SPACES_MODULE_PREFIX}/spaces/{id}/lighting/targets`, options);
			case 'climate':
				return client.GET(`/${MODULES_PREFIX}/${SPACES_MODULE_PREFIX}/spaces/{id}/climate/targets`, options);
			case 'covers':
				return client.GET(`/${MODULES_PREFIX}/${SPACES_MODULE_PREFIX}/spaces/{id}/covers/targets`, options);
			case 'sensor':
				return client.GET(`/${MODULES_PREFIX}/${SPACES_MODULE_PREFIX}/spaces/{id}/sensors/targets`, options);
		}
	};

	const load = async (domain: SpaceRoleDomain): Promise<void> => {
		const id = spaceId.value;

		if (!id) {
			return;
		}

		const request = ++requests[domain];
		const state = states[domain];

		state.loading = true;

		let targets: IRoleTarget[] | null = null;

		try {
			const { data } = await read(domain, id);

			targets =
				data?.data?.map((target) => ({
					deviceId: target.device_id,
					deviceName: target.device_name,
					role: (target.role as string | null | undefined) ?? null,
				})) ?? null;
		} catch {
			// Told by `failed`
		}

		if (request !== requests[domain] || id !== spaceId.value) {
			return;
		}

		state.failed = targets === null;
		state.targets = targets ?? state.targets;
		state.loading = false;
	};

	return { states, load };
};
