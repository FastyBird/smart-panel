import { DataSource } from 'typeorm';

import { Injectable } from '@nestjs/common';

import { ChannelCategory, DeviceCategory } from '../../devices/devices.constants';
import { DeviceEntity } from '../../devices/entities/devices.entity';
import { SpaceEntity } from '../../spaces/entities/space.entity';
import { SpaceType } from '../../spaces/spaces.constants';
import { HomeMode } from '../displays.constants';
import { DisplaysNotFoundException, DisplaysValidationException } from '../displays.exceptions';
import { DisplayEntity } from '../entities/displays.entity';

import { DisplaySpaceContribution, DisplaySpaceScope, UnavailableDisplayReference } from './display-space-scope';
import { DisplaySpaceScopeRegistryService } from './display-space-scope-registry.service';
import { HomeResolutionService } from './home-resolution.service';

@Injectable()
export class DisplaySpaceScopeService {
	constructor(
		private readonly dataSource: DataSource,
		private readonly registry: DisplaySpaceScopeRegistryService,
		private readonly homes: HomeResolutionService,
	) {}

	/** The caller supplies the authenticated display ID. Never accept its assignment from a request. */
	async resolve(displayId: string, options: { masterRoomId?: string } = {}): Promise<DisplaySpaceScope> {
		const { entities, raw } = await this.dataSource
			.getRepository(DisplayEntity)
			.createQueryBuilder('display')
			.select(['display.id', 'display.spaceId', 'display.homeMode', 'display.homePageId', 'display.doorbellOverlay'])
			.leftJoinAndSelect('display.space', 'space')
			.where('display.id = :displayId', { displayId })
			.callListeners(false)
			.getRawAndEntities<{ space_type: string | null }>();
		const display = entities[0];
		if (!display) throw new DisplaysNotFoundException('Requested display does not exist');

		// An uninstalled STI subtype may hydrate as the abstract base, whose type getter throws.
		const type = raw[0].space_type;
		const assignment = display.spaceId ? { spaceId: display.spaceId, type } : null;
		const contributor = display.space && type ? this.registry.getEnabled(type) : undefined;
		const surface: DisplaySpaceContribution | undefined = contributor
			? await contributor.resolve(display.space)
			: undefined;
		const unavailable: UnavailableDisplayReference[] = [...(surface?.unavailable ?? [])];
		if (assignment && !surface) unavailable.push({ kind: 'space' });

		const setupRoomIds = assignment ? null : await this.roomIds();
		const master: DisplaySpaceScope['summaries']['master'] = surface?.master
			? { roomIds: await this.roomIds(), openRoomId: null }
			: null;
		let domains = surface?.domains ?? null;
		if (options.masterRoomId !== undefined) {
			if (!master || display.space.type !== SpaceType.MASTER || !master.roomIds.includes(options.masterRoomId)) {
				throw new DisplaysValidationException('Room is not available for this display');
			}
			const room = await this.dataSource
				.getRepository(SpaceEntity)
				.createQueryBuilder('room')
				.where('room.id = :id AND room.type = :type', { id: options.masterRoomId, type: SpaceType.ROOM })
				.callListeners(false)
				.getOne();
			const detail = room && (await this.registry.getEnabled(SpaceType.ROOM)?.resolve(room));
			if (detail?.domains) {
				master.openRoomId = room.id;
				domains = detail.domains;
				unavailable.push(...(detail.unavailable ?? []));
			} else {
				unavailable.push({ kind: 'master-room' });
			}
		}

		const deck = !!surface && !surface.board;
		const navigation =
			deck || !assignment ? await this.homes.resolveDisplayNavigation(display) : { pageIds: [], home: null };
		if (
			navigation.home &&
			display.homeMode === HomeMode.EXPLICIT &&
			display.homePageId &&
			navigation.home.resolutionMode !== 'explicit'
		) {
			unavailable.push({ kind: 'home' });
		}

		const shared = await this.sharedDevices(deck, !!surface?.locks, display.doorbellOverlay);
		const deviceIds = new Set(shared.deviceIds);
		for (const id of domains?.memberDeviceIds ?? []) deviceIds.add(id);
		for (const target of domains?.targets ?? []) deviceIds.add(target.deviceId);

		const views = [...(surface?.views ?? [])];
		if (deck) {
			views.push('security');
			if (!views.includes('room-energy')) views.push('energy');
		}

		return {
			displayId: display.id,
			assignment,
			setupRoomIds,
			spaceIds: [
				...new Set([...(surface ? [display.spaceId] : []), ...(surface?.spaceIds ?? []), ...(master?.roomIds ?? [])]),
			],
			deviceIds: [...deviceIds].sort(),
			views,
			domains,
			board: surface?.board ?? null,
			summaries: {
				security: deck ? 'overview-and-alerts' : 'alerts',
				energy: !deck ? null : views.includes('room-energy') ? 'room' : 'home',
				master,
			},
			doorbellDeviceIds: display.doorbellOverlay ? shared.doorbellIds : null,
			content: {
				...navigation,
				scenes: surface?.scenes ?? { kind: 'none' },
				automationSpaceIds: master?.openRoomId ? [master.openRoomId] : (surface?.automationSpaceIds ?? []),
			},
			unavailable,
		};
	}

	/** Setup choices and Master summaries are metadata only. They never imply device membership. */
	private async roomIds(): Promise<string[]> {
		if (!this.registry.getEnabled(SpaceType.ROOM)) return [];
		const rooms = await this.dataSource
			.getRepository(SpaceEntity)
			.createQueryBuilder('room')
			.select('room.id', 'id')
			.where('room.type = :type', { type: SpaceType.ROOM })
			.orderBy('room.displayOrder')
			.addOrderBy('room.name')
			.addOrderBy('room.id')
			.getRawMany<{ id: string }>();
		return rooms.map(({ id }) => id);
	}

	/** Match cameraDevicesOf, buildEntryPointsSummary and channel-based ring occurrences independently. */
	private async sharedDevices(deck: boolean, locks: boolean, rings: boolean) {
		const deviceIds = new Set<string>();
		const doorbellIds = new Set<string>();
		if (deck || rings) {
			const rows = await this.dataSource
				.getRepository(DeviceEntity)
				.createQueryBuilder('device')
				.leftJoin('device.channels', 'channel', 'channel.category IN (:...categories)', {
					categories: [ChannelCategory.CAMERA, ChannelCategory.CONTACT, ChannelCategory.DOORBELL],
				})
				.select('device.id', 'id')
				.addSelect('channel.category', 'channel')
				.where('device.hidden = :hidden AND device.enabled = :enabled', { hidden: false, enabled: true })
				.andWhere(
					`(
					(:deck AND (device.category = :camera
						OR (device.category = :bell AND channel.category = :cameraChannel)
						OR (device.category IN (:...contacts) AND channel.category = :contact)))
					OR (:locks AND device.category = :lock)
					OR (:rings AND channel.category = :ring)
				)`,
					{
						deck,
						locks,
						rings,
						camera: DeviceCategory.CAMERA,
						bell: DeviceCategory.DOORBELL,
						cameraChannel: ChannelCategory.CAMERA,
						contacts: [DeviceCategory.DOOR, DeviceCategory.SENSOR],
						contact: ChannelCategory.CONTACT,
						lock: DeviceCategory.LOCK,
						ring: ChannelCategory.DOORBELL,
					},
				)
				.orderBy('device.id')
				.getRawMany<{ id: string; channel: ChannelCategory | null }>();
			for (const row of rows) {
				deviceIds.add(row.id);
				if (rings && row.channel === ChannelCategory.DOORBELL) doorbellIds.add(row.id);
			}
		}
		return { deviceIds, doorbellIds: [...doorbellIds] };
	}
}
