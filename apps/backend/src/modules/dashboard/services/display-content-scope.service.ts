import { DataSource } from 'typeorm';

import { Injectable } from '@nestjs/common';

import { AUTOMATIONS_MAX_COUNT, AUTOMATIONS_MODULE_NAME } from '../../automations/automations.constants';
import { AutomationsService } from '../../automations/services/automations.service';
import { ConfigService } from '../../config/services/config.service';
import { DisplaySpaceScopeService } from '../../displays/services/display-space-scope.service';
import type { ResolvedHomePage } from '../../displays/services/home-resolution.service';
import { SCENES_MODULE_NAME } from '../../scenes/scenes.constants';
import { DASHBOARD_MODULE_NAME } from '../dashboard.constants';
import { DataSourceEntity, PageEntity, TileEntity } from '../entities/dashboard.entity';

import { DataSourcesTypeMapperService } from './data-source-type-mapper.service';
import type { DisplayContentScope } from './display-content-scope';
import { DisplayContentSelection, inBatches } from './display-content-selection';
import { displaySceneSummaries } from './display-scene-summaries';
import { PagesTypeMapperService } from './pages-type-mapper.service';
import { TilesTypeMapperService } from './tiles-type-mapper.service';

@Injectable()
export class DisplayContentScopeService {
	constructor(
		private readonly db: DataSource,
		private readonly spaces: DisplaySpaceScopeService,
		private readonly config: ConfigService,
		private readonly pages: PagesTypeMapperService,
		private readonly tiles: TilesTypeMapperService,
		private readonly sources: DataSourcesTypeMapperService,
		private readonly automations: AutomationsService,
	) {}

	/** Only the authenticated display ID and an optional Master detail request cross this boundary. */
	async resolve(displayId: string, options: { masterRoomId?: string } = {}): Promise<DisplayContentScope> {
		const { content, unavailable, ...system } = await this.spaces.resolve(displayId, options);
		const selection = new DisplayContentSelection(this.db, this.config);
		const candidates = selection.moduleEnabled(DASHBOARD_MODULE_NAME) ? [...new Set(content.pageIds)] : [];
		const pages = await inBatches(candidates, (ids) =>
			this.db
				.getRepository(PageEntity)
				.createQueryBuilder('page')
				.leftJoin('page.displays', 'assigned')
				.where('page.id IN (:...ids)', { ids })
				.andWhere('(assigned.id IS NULL OR assigned.id = :displayId)', { displayId })
				.callListeners(false)
				.getMany(),
		);
		const pageRefs = selection.contributions(pages, this.pages);
		const pageIds = await selection.admit('page', candidates, pageRefs);
		const home = this.resolveHome(content.home, pageIds);

		// Follow only the dashboard's fixed ownership edges. A tile cannot own a tile or a page,
		// and a matching UUID under the wrong parent type never reaches its descendants.
		const cardIds = await this.cards(pageIds.filter((id) => pageRefs.get(id).kind === 'cards'));
		const tilePages = pageIds.filter((id) => pageRefs.get(id).kind === 'tiles');
		const tiles = [
			...(await this.children(TileEntity, 'page', tilePages)),
			...(await this.children(TileEntity, 'card', cardIds)),
		];
		const tileRefs = selection.contributions(tiles, this.tiles);
		const explicitScenes = [...tileRefs.values()].flatMap((ref) => (ref.kind === 'scene' ? [ref.sceneId] : []));
		const scenes = selection.moduleEnabled(SCENES_MODULE_NAME)
			? await displaySceneSummaries(this.db, content.scenes, explicitScenes)
			: [];
		const tileIds = await selection.admit(
			'tile',
			tiles.map(({ id }) => id),
			tileRefs,
			new Set(scenes.map(({ id }) => id)),
		);

		const sources = [
			...(await this.children(DataSourceEntity, 'page', pageIds)),
			...(await this.children(DataSourceEntity, 'card', cardIds)),
			...(await this.children(DataSourceEntity, 'tile', tileIds)),
		];
		const dataSourceIds = await selection.admit(
			'data-source',
			sources.map(({ id }) => id),
			selection.contributions(sources, this.sources),
		);

		const summaries =
			content.automationSpaceIds.length && selection.moduleEnabled(AUTOMATIONS_MODULE_NAME)
				? await this.automations.findSummaryPage(AUTOMATIONS_MAX_COUNT, { spaceIds: content.automationSpaceIds })
				: { automations: [], total: 0 };
		if (summaries.automations.length !== summaries.total) throw new Error('Incomplete display automation summaries');

		return {
			...system,
			deviceIds: [...new Set([...system.deviceIds, ...selection.deviceIds])].sort(),
			content: {
				pageIds,
				home,
				cardIds,
				tileIds,
				dataSourceIds,
				channels: [...selection.channels.values()],
				weatherLocationIds: [...selection.weather],
				scenes,
				automations: summaries.automations,
			},
			unavailable: [...unavailable, ...selection.unavailable],
		};
	}

	private resolveHome(home: ResolvedHomePage | null, ids: string[]): ResolvedHomePage | null {
		if (!home || home.pageId === null || ids.includes(home.pageId)) return home;
		return {
			pageId: ids[0] ?? null,
			resolutionMode: 'fallback',
			reason: ids.length ? 'Fallback to first available page' : 'No pages available',
		};
	}

	private async cards(pageIds: string[]): Promise<string[]> {
		const rows = await inBatches(pageIds, (ids) =>
			this.db
				.getRepository(PageEntity)
				.createQueryBuilder('page')
				.innerJoin('page.cards', 'card')
				.select('card.id', 'id')
				.where('page.id IN (:...ids)', { ids })
				.orderBy('card.order')
				.addOrderBy('card.id')
				.getRawMany<{ id: string }>(),
		);
		return rows.map(({ id }) => id);
	}

	private children<T extends TileEntity | DataSourceEntity>(
		entity: abstract new () => T,
		parentType: 'page' | 'card' | 'tile',
		parents: string[],
	): Promise<T[]> {
		return inBatches(parents, (ids) => {
			const query = this.db
				.getRepository<T>(entity)
				.createQueryBuilder('child')
				.where('child.parentType = :parentType AND child.parentId IN (:...ids)', { parentType, ids })
				.callListeners(false);
			if (entity === TileEntity) {
				query.andWhere('child.hidden = :hidden', { hidden: false }).orderBy('child.row').addOrderBy('child.col');
			}
			return query.addOrderBy('child.id').getMany();
		});
	}
}
