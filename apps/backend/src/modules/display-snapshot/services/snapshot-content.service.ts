import { DataSource } from 'typeorm';

import { Injectable } from '@nestjs/common';

import { BaseEntity } from '../../../common/entities/base.entity';
import { DeviceChannelDataSourceEntity } from '../../../plugins/data-sources-device-channel/entities/data-sources-device-channel.entity';
import {
	CurrentWeatherDataSourceEntity,
	ForecastDayDataSourceEntity,
} from '../../../plugins/data-sources-weather/entities/data-sources-weather.entity';
import { CardEntity } from '../../../plugins/pages-cards/entities/pages-cards.entity';
import { DeviceDetailPageEntity } from '../../../plugins/pages-device-detail/entities/pages-device-detail.entity';
import { TilesPageEntity } from '../../../plugins/pages-tiles/entities/pages-tiles.entity';
import { DevicePreviewTileEntity } from '../../../plugins/tiles-device-preview/entities/tiles-device-preview.entity';
import { SceneTileEntity } from '../../../plugins/tiles-scene/entities/tiles-scene.entity';
import {
	DayWeatherTileEntity,
	ForecastWeatherTileEntity,
} from '../../../plugins/tiles-weather/entities/tiles-weather.entity';
import { DataSourceEntity, PageEntity, TileEntity } from '../../dashboard/entities/dashboard.entity';
import type { DisplayContentScope } from '../../dashboard/services/display-content-scope';
import { inBatches } from '../../dashboard/services/display-content-selection';
import {
	SnapshotCardModel,
	SnapshotPageModel,
	SnapshotSourceModel,
	SnapshotTileModel,
} from '../models/snapshot-content.model';

function identity({ id, createdAt, updatedAt }: BaseEntity) {
	return { id, createdAt, updatedAt };
}

function source(row: DataSourceEntity): SnapshotSourceModel {
	const base = { ...identity(row), type: row.type };
	if (row instanceof DeviceChannelDataSourceEntity) {
		return { ...base, device: row.deviceId, channel: row.channelId, property: row.propertyId, icon: row.icon };
	}
	if (row instanceof CurrentWeatherDataSourceEntity || row instanceof ForecastDayDataSourceEntity) {
		return {
			...base,
			locationId: row.locationId,
			field: row.field,
			unit: row.unit,
			icon: row.icon,
			...(row instanceof ForecastDayDataSourceEntity && { dayOffset: row.dayOffset }),
		};
	}
	throw new Error('Unsupported display data source');
}

@Injectable()
export class SnapshotContentService {
	constructor(private readonly db: DataSource) {}

	/** Hydrate exactly the admitted children, with a separate parent index per ownership type. */
	async pages(content: DisplayContentScope['content']): Promise<SnapshotPageModel[]> {
		const pages = new Map<string, SnapshotPageModel>();
		const cards = new Map<string, SnapshotCardModel>();
		const tiles = new Map<string, SnapshotTileModel>();
		for (const row of await this.rows(PageEntity, content.pageIds)) {
			pages.set(row.id, {
				...identity(row),
				type: row.type,
				title: row.title,
				icon: row.icon,
				order: row.order,
				revision: row.revision,
				showTopBar: row.showTopBar,
				...(row instanceof DeviceDetailPageEntity && { device: row.deviceId }),
				...(row instanceof TilesPageEntity && { tileSize: row.tileSize, rows: row.rows, cols: row.cols }),
				cards: [],
				tiles: [],
				dataSource: [],
			});
		}
		for (const row of await this.rows(CardEntity, content.cardIds)) {
			const parent = typeof row.page === 'string' && pages.get(row.page);
			if (!parent) throw new Error('Missing snapshot card owner');
			const card: SnapshotCardModel = {
				...identity(row),
				title: row.title,
				icon: row.icon,
				order: row.order,
				rows: row.rows,
				cols: row.cols,
				tiles: [],
				dataSource: [],
			};
			cards.set(row.id, card);
			parent.cards.push(card);
		}
		const container = (type: string, id: string) =>
			type === 'page' ? pages.get(id) : type === 'card' ? cards.get(id) : undefined;
		for (const row of await this.rows(TileEntity, content.tileIds)) {
			const parent = container(row.parentType, row.parentId);
			if (!parent || row.hidden) throw new Error('Unavailable snapshot tile');
			const tile: SnapshotTileModel = {
				...identity(row),
				type: row.type,
				row: row.row,
				col: row.col,
				rowSpan: row.rowSpan,
				colSpan: row.colSpan,
				hidden: false,
				dataSource: [],
				...(row instanceof DevicePreviewTileEntity && { device: row.deviceId, icon: row.icon }),
				...(row instanceof SceneTileEntity && { scene: row.sceneId, icon: row.icon }),
				...((row instanceof DayWeatherTileEntity || row instanceof ForecastWeatherTileEntity) && {
					locationId: row.locationId,
				}),
			};
			tiles.set(row.id, tile);
			parent.tiles.push(tile);
		}
		for (const row of await this.rows(DataSourceEntity, content.dataSourceIds)) {
			const parent = row.parentType === 'tile' ? tiles.get(row.parentId) : container(row.parentType, row.parentId);
			if (!parent) throw new Error('Missing snapshot data source owner');
			parent.dataSource.push(source(row));
		}
		return [...pages.values()];
	}

	private async rows<T extends BaseEntity>(entity: abstract new () => T, ids: string[]): Promise<T[]> {
		const rows = await inBatches(ids, (batch) => {
			const query = this.db
				.getRepository<T>(entity)
				.createQueryBuilder('item')
				.where('item.id IN (:...batch)', { batch })
				.callListeners(false);
			if (entity.prototype === CardEntity.prototype) query.loadRelationIdAndMap('item.page', 'item.page');
			return query.getMany();
		});
		const byId = new Map(rows.map((row) => [row.id, row]));
		return ids.map((id) => {
			const row = byId.get(id);
			if (!row) throw new Error('Incomplete snapshot content');
			return row;
		});
	}
}
