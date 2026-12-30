import { DataSource } from 'typeorm';

import { Injectable } from '@nestjs/common';

import { RoomSpaceEntity } from '../../../plugins/spaces-home-control/entities/room-space.entity';
import { ZoneSpaceEntity } from '../../../plugins/spaces-home-control/entities/zone-space.entity';
import { SignageAnnouncementEntity } from '../../../plugins/spaces-signage-info-panel/entities/signage-announcement.entity';
import { SignageInfoPanelSpaceEntity } from '../../../plugins/spaces-signage-info-panel/entities/signage-info-panel-space.entity';
import { ConfigService } from '../../config/services/config.service';
import type { DisplayContentScope } from '../../dashboard/services/display-content-scope';
import { inBatches } from '../../dashboard/services/display-content-selection';
import { DisplayDevicesService } from '../../devices/services/display-devices.service';
import { ENERGY_MODULE_NAME } from '../../energy/energy.constants';
import { EnergyRange, resolveEnergyRange } from '../../energy/helpers/energy-range.helper';
import { EnergyDataService } from '../../energy/services/energy-data.service';
import { SECURITY_MODULE_NAME } from '../../security/security.constants';
import { SecurityService } from '../../security/services/security.service';
import { SpaceEntity } from '../../spaces/entities/space.entity';
import { LocationWeatherModel } from '../../weather/models/weather.model';
import { WeatherService } from '../../weather/services/weather.service';
import { WEATHER_MODULE_NAME } from '../../weather/weather.constants';
import {
	SnapshotBoardModel,
	SnapshotEnergyModel,
	SnapshotSecurityModel,
	SnapshotSpaceModel,
} from '../models/snapshot-system.model';

@Injectable()
export class SnapshotSystemService {
	constructor(
		private readonly db: DataSource,
		private readonly config: ConfigService,
		private readonly devices: DisplayDevicesService,
		private readonly security: SecurityService,
		private readonly energy: EnergyDataService,
		private readonly weather: WeatherService,
	) {}

	async read(scope: DisplayContentScope, weatherLocationId: string | null) {
		const ids = [...new Set([...scope.spaceIds, ...(scope.setupRoomIds ?? [])])];
		const rows = await inBatches(ids, (batch) =>
			this.db
				.createQueryBuilder(SpaceEntity, 'space')
				.where('space.id IN (:...batch)', { batch })
				.callListeners(false)
				.getMany(),
		);
		const byId = new Map(rows.map((row) => [row.id, row]));
		const spaces = ids.map((id): SnapshotSpaceModel => {
			const row = byId.get(id);
			if (!row) throw new Error('Incomplete snapshot spaces');
			return {
				id,
				type: row.type,
				name: row.name,
				description: row.description,
				icon: row.icon,
				displayOrder: row.displayOrder,
				parentId: byId.has(row.parentId) ? row.parentId : null,
				category: row instanceof RoomSpaceEntity || row instanceof ZoneSpaceEntity ? row.category : null,
				createdAt: row.createdAt,
				updatedAt: row.updatedAt,
			};
		});
		const master = scope.summaries.master;
		return {
			spaces,
			master: master ? { openRoomId: master.openRoomId, ...(await this.devices.readMaster(master.roomIds)) } : null,
			board: scope.board ? await this.board(scope.board, byId.get(scope.board.spaceId)) : null,
			security: await this.alerts(scope.summaries.security),
			energy: await this.summaries(scope),
			...(await this.locations(scope, weatherLocationId)),
		};
	}

	private async board(board: DisplayContentScope['board'], row: SpaceEntity): Promise<SnapshotBoardModel> {
		if (!(row instanceof SignageInfoPanelSpaceEntity)) throw new Error('Missing signage space');
		const announcements = board.announcements
			? await this.db
					.createQueryBuilder(SignageAnnouncementEntity, 'item')
					.where('item.spaceId = :id', { id: row.id })
					.andWhere(
						'(item.activeFrom IS NULL OR item.activeFrom <= :now) AND (item.activeUntil IS NULL OR item.activeUntil > :now)',
						{ now: new Date() },
					)
					.orderBy('item.priority', 'DESC')
					.addOrderBy('item.order')
					.addOrderBy('item.id')
					.callListeners(false)
					.limit(101)
					.getMany()
			: [];
		if (announcements.length > 100) throw new RangeError('Too many announcements');
		return {
			id: row.id,
			layout: row.layout,
			showClock: row.showClock,
			showWeather: !!board.weather,
			showAnnouncements: board.announcements,
			showFeed: board.feed,
			announcements: announcements.map(({ id, title, body, icon, order, priority, activeFrom, activeUntil }) => ({
				id,
				title,
				body,
				icon,
				order,
				priority,
				activeFrom,
				activeUntil,
			})),
		};
	}

	private async alerts(mode: DisplayContentScope['summaries']['security']): Promise<SnapshotSecurityModel | null> {
		if (!this.config.getModuleConfig(SECURITY_MODULE_NAME).enabled) return null;
		const { status, devicesTruncated, channelsTruncated, propertiesTruncated, providerErrors } =
			await this.security.getBoundedStatus(500, 100, 100);
		if (devicesTruncated || channelsTruncated || propertiesTruncated || providerErrors)
			throw new Error('Incomplete security status');
		return {
			...(mode === 'overview-and-alerts' && { armedState: status.armedState, alarmState: status.alarmState }),
			highestSeverity: status.highestSeverity,
			activeAlertsCount: status.activeAlertsCount,
			hasCriticalAlert: status.hasCriticalAlert,
			activeAlerts: status.activeAlerts.map(({ type, severity, acknowledged, timestamp }) => ({
				type,
				severity,
				acknowledged,
				timestamp,
			})),
		};
	}

	private async summaries(scope: DisplayContentScope): Promise<SnapshotEnergyModel[]> {
		const result: SnapshotEnergyModel[] = [];
		if (!this.config.getModuleConfig(ENERGY_MODULE_NAME).enabled) return result;
		const add = async (spaceId: string | null, range: EnergyRange) => {
			const { start, end } = resolveEnergyRange(range);
			const summary = await this.energy.getSpaceSummary(start, end, spaceId ?? 'home');
			result.push({ ...summary, spaceId, range });
		};
		if (scope.summaries.energy === 'home') await add(null, 'today');
		const room = scope.domains;
		if (room?.views.includes('room-energy')) await add(room.spaceId, 'today');
		if (
			room?.energyWidgetRange &&
			!result.some((item) => item.spaceId === room.spaceId && item.range === room.energyWidgetRange)
		) {
			await add(room.spaceId, room.energyWidgetRange);
		}
		return result;
	}

	private async locations(scope: DisplayContentScope, displayLocation: string | null) {
		const requested = new Set(scope.content.weatherLocationIds);
		if (scope.board?.weather) requested.add(scope.board.weather.locationId);
		const weather: LocationWeatherModel[] = [];
		let defaultWeatherLocationId: string | null = null;
		if (requested.size) {
			if (!this.config.getModuleConfig(WEATHER_MODULE_NAME).enabled || requested.size > 8)
				throw new Error('Weather unavailable');
			if (requested.delete(null)) {
				defaultWeatherLocationId = displayLocation ?? this.weather.getPrimaryLocationId();
				if (!defaultWeatherLocationId) throw new Error('Missing default weather location');
				requested.add(defaultWeatherLocationId);
			}
			for (const id of requested) {
				const data = await this.weather.getWeather(id);
				if (data.locationId !== id || !data.current || !data.location || !Array.isArray(data.forecast))
					throw new Error('Incomplete weather');
				weather.push(data);
			}
		}
		return { defaultWeatherLocationId, weather };
	}
}
