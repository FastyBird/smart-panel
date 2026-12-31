import { DataSource } from 'typeorm';

import {
	VirtualDeviceEntity,
	VirtualDeviceMode,
} from '../../../plugins/devices-virtual/entities/devices-virtual.entity';
import { LocalSceneActionEntity } from '../../../plugins/scenes-local/entities/scenes-local.entity';
import { SCENES_LOCAL_TYPE } from '../../../plugins/scenes-local/scenes-local.constants';
import { DeviceEntity } from '../../devices/entities/devices.entity';
import type { DisplayScenes } from '../../displays/services/display-space-scope';
import { SceneEntity } from '../../scenes/entities/scenes.entity';
import { SceneCategory } from '../../scenes/scenes.constants';

import type { DisplaySceneSummary } from './display-content-scope';
import { inBatches } from './display-content-selection';

// Keep aligned with entryHouseModeCategories in the Entry overview.
const houseModes = [
	SceneCategory.AWAY,
	SceneCategory.HOME,
	SceneCategory.NIGHT,
	SceneCategory.MOVIE,
	SceneCategory.PARTY,
];

export async function displaySceneSummaries(
	db: DataSource,
	rule: DisplayScenes,
	explicitIds: string[],
): Promise<DisplaySceneSummary[]> {
	const query = db
		.getRepository(SceneEntity)
		.createQueryBuilder('scene')
		.where('scene.enabled = :enabled AND scene.triggerable = :triggerable', { enabled: true, triggerable: true })
		.callListeners(false);
	const selected = new Map<string, SceneEntity>();
	const add = (scenes: SceneEntity[]) => {
		for (const scene of scenes) selected.set(scene.id, scene);
	};

	switch (rule.kind) {
		case 'triggerable':
			add(await query.getMany());
			break;
		case 'house-modes':
			add(await query.clone().andWhere('scene.category IN (:...houseModes)', { houseModes }).getMany());
			break;
		case 'space':
			add(
				await inBatches(rule.spaceIds, (ids) =>
					query.clone().andWhere('scene.primarySpaceId IN (:...ids)', { ids }).getMany(),
				),
			);
			break;
	}
	if (rule.kind !== 'triggerable') {
		add(
			await inBatches(
				explicitIds.filter((id) => !selected.has(id)),
				(ids) => query.clone().andWhere('scene.id IN (:...ids)', { ids }).getMany(),
			),
		);
	}

	const detailed = await requireActionResults(db, [...selected.keys()]);
	return [...selected.values()]
		.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
		.map((scene) => ({ ...scene, requiresActionResults: detailed.has(scene.id) }));
}

/**
 * The panel normally infers composite dispatch from a local action's virtual group. Project just
 * the scene ID. Unavailable targets and unknown action types require a full answer conservatively.
 * Never select action configuration, member identities, values or device state.
 */
async function requireActionResults(db: DataSource, sceneIds: string[]): Promise<Set<string>> {
	const rows = await inBatches(sceneIds, (ids) => {
		const query = db
			.getRepository(SceneEntity)
			.createQueryBuilder('scene')
			.innerJoin('scene.actions', 'action', 'action.enabled = :enabled', { enabled: true })
			.select('scene.id', 'id')
			.distinct()
			.where('scene.id IN (:...ids)', { ids });
		if (db.hasMetadata(LocalSceneActionEntity) && db.hasMetadata(VirtualDeviceEntity)) {
			query
				.leftJoin(
					DeviceEntity,
					'target',
					'target.id = action.deviceId AND target.hidden = :hidden AND target.enabled = :enabled',
					{ hidden: false },
				)
				.andWhere('(action.type != :local OR target.id IS NULL OR target.mode = :group)', {
					local: SCENES_LOCAL_TYPE,
					group: VirtualDeviceMode.ACTUATOR_GROUP,
				});
		}
		return query.getRawMany<{ id: string }>();
	});
	return new Set(rows.map(({ id }) => id));
}
