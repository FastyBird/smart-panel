import { DataSource } from 'typeorm';

import { Injectable } from '@nestjs/common';

import { ChannelCategory, DeviceCategory, PropertyCategory } from '../../../modules/devices/devices.constants';
import { DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import {
	DisplayDomain,
	DisplayDomainRequirements,
	DisplayMediaBinding,
	DisplaySpaceContribution,
	DisplaySpaceContributor,
	DisplayTarget,
	UnavailableDisplayReference,
} from '../../../modules/displays/services/display-space-scope';
import { SpaceRoleEntity } from '../../../modules/spaces/entities/space-role.entity';
import { SpaceEntity } from '../../../modules/spaces/entities/space.entity';
import { SpacesService } from '../../../modules/spaces/services/spaces.service';
import { SpaceRoleType, SpaceType } from '../../../modules/spaces/spaces.constants';
import { RoomSpaceEntity } from '../entities/room-space.entity';
import { SpaceMediaActivityBindingEntity } from '../entities/space-media-activity-binding.entity';
import {
	CLIMATE_CONTROL_ROLES,
	CLIMATE_SENSOR_CHANNEL_CATEGORIES,
	CLIMATE_SENSOR_ROLES,
	CoversRole,
	LightingRole,
	MEDIA_DEVICE_CATEGORIES,
	MediaEndpointType,
	SENSOR_CHANNEL_CATEGORIES,
	SensorRole,
} from '../spaces-home-control.constants';

import { DerivedMediaEndpointService } from './derived-media-endpoint.service';
import { MediaCapabilityService } from './media-capability.service';
import { CLIMATE_ACTUATOR_CATEGORIES } from './space-climate-role.service';
import { SLOT_TYPE_MAP } from './space-media-activity-binding.service';

const batchSize = 300;
const energyChannels = [
	ChannelCategory.ELECTRICAL_ENERGY,
	ChannelCategory.ELECTRICAL_GENERATION,
	ChannelCategory.ELECTRICAL_POWER,
];
type Role = Pick<SpaceRoleEntity, 'id'> & {
	domain: DisplayTarget['domain'];
	deviceId: string;
	channelId: string | null;
	role: string | null;
	priority: number;
};

function key(domain: DisplayTarget['domain'], deviceId: string, channelId: string | null) {
	return [domain, deviceId, channelId].join(':');
}

function validRole(role: Role): boolean {
	if (!role.role || !role.deviceId) return false;
	const values: readonly string[] = {
		[SpaceRoleType.LIGHTING]: Object.values(LightingRole),
		[SpaceRoleType.COVERS]: Object.values(CoversRole),
		[SpaceRoleType.SENSOR]: Object.values(SensorRole),
		[SpaceRoleType.CLIMATE]: role.channelId ? CLIMATE_SENSOR_ROLES : CLIMATE_CONTROL_ROLES,
	}[role.domain];
	return values.includes(role.role);
}

function energyWidgetRange(space: SpaceEntity): DisplayDomainRequirements['energyWidgetRange'] {
	const widget = space instanceof RoomSpaceEntity && space.statusWidgets?.find((item) => item?.type === 'energy');
	if (!widget) return null;
	const settings = widget.settings;
	const range = settings && typeof settings === 'object' && 'range' in settings ? settings.range : null;
	return range === 'week' || range === 'month' ? range : 'today';
}

@Injectable()
export class HomeControlDisplayScopeService implements DisplaySpaceContributor {
	constructor(
		private readonly dataSource: DataSource,
		private readonly spaces: SpacesService,
		private readonly media: MediaCapabilityService,
		private readonly endpoints: DerivedMediaEndpointService,
	) {}

	async resolve(space: SpaceEntity): Promise<DisplaySpaceContribution> {
		const { deviceScope, sceneSpaceIds } = await this.spaces.resolveSnapshotScope(space);
		const memberIds = new Set<string>();
		const members = this.dataSource
			.getRepository(DeviceEntity)
			.createQueryBuilder('device')
			.select('device.id', 'id')
			.where('device.hidden = :hidden AND device.enabled = :enabled', { hidden: false, enabled: true });
		if (deviceScope.zoneId) {
			const rows = await members
				.innerJoin('device.deviceZones', 'membership', 'membership.zoneId = :zoneId', {
					zoneId: deviceScope.zoneId,
				})
				.getRawMany<{ id: string }>();
			for (const { id } of rows) memberIds.add(id);
		} else {
			const rooms = deviceScope.roomIds ?? [];
			for (let i = 0; i < rooms.length; i += batchSize) {
				const rows = await members
					.clone()
					.andWhere('device.roomId IN (:...rooms)', {
						rooms: rooms.slice(i, i + batchSize),
					})
					.getRawMany<{ id: string }>();
				for (const { id } of rows) memberIds.add(id);
			}
		}

		const configuredRoles = await this.dataSource
			.getRepository(SpaceRoleEntity)
			.createQueryBuilder('role')
			.select('role.id', 'id')
			.addSelect('role.type', 'domain')
			.addSelect('role.deviceId', 'deviceId')
			.addSelect('role.channelId', 'channelId')
			.addSelect('role.role', 'role')
			.addSelect('role.priority', 'priority')
			.where('role.spaceId = :spaceId', { spaceId: space.id })
			.andWhere('role.type IN (:...types)', {
				types: [SpaceRoleType.LIGHTING, SpaceRoleType.CLIMATE, SpaceRoleType.COVERS, SpaceRoleType.SENSOR],
			})
			.orderBy('role.id')
			.getRawMany<Role>();
		const bindings = await this.dataSource
			.getRepository(SpaceMediaActivityBindingEntity)
			.createQueryBuilder('binding')
			.where('binding.spaceId = :spaceId', { spaceId: space.id })
			.orderBy('binding.id')
			.callListeners(false)
			.getMany();

		const unavailable: UnavailableDisplayReference[] = [];
		const candidates = new Set(memberIds);
		const roles = configuredRoles.filter((role) => {
			if (role.role === 'hidden') return true;
			if (!validRole(role)) {
				unavailable.push({ kind: 'role', id: role.id });
				return false;
			}
			candidates.add(role.deviceId);
			return true;
		});
		const devices = await this.readStructure([...candidates].sort());
		const visibleMembers = devices.filter((device) => memberIds.has(device.id));
		const targets = this.targets(devices, memberIds, roles, unavailable);
		const mediaBindings = this.mediaBindings(space.id, visibleMembers, bindings, unavailable);

		// Zones have membership but no room deck. A cross-room role never imports the rest of that room.
		const views: DisplayDomain[] = [];
		if (space.type === SpaceType.ROOM) {
			if (targets.some((t) => t.domain === SpaceRoleType.LIGHTING)) views.push('lights');
			if (targets.some((t) => t.domain === SpaceRoleType.CLIMATE && !t.channelId)) views.push('climate');
			if (targets.some((t) => t.domain === SpaceRoleType.COVERS)) views.push('shading');
			if (mediaBindings.length) views.push('media');
			if (targets.some((t) => t.domain === SpaceRoleType.SENSOR && t.role)) views.push('sensors');
			if (visibleMembers.some((device) => device.channels.some((ch) => energyChannels.includes(ch.category)))) {
				views.push('room-energy');
			}
		}

		return {
			spaceIds: deviceScope.roomIds,
			views: space.type === SpaceType.ROOM ? ['room', ...views] : [],
			domains: {
				spaceId: space.id,
				memberDeviceIds: visibleMembers.map((device) => device.id),
				energyWidgetRange: energyWidgetRange(space),
				targets,
				mediaBindings,
				views,
			},
			scenes: { kind: 'space', spaceIds: sceneSpaceIds ?? [] },
			automationSpaceIds: [space.id],
			unavailable,
		};
	}

	/** Project capability metadata only. In particular do not trigger value/status subscribers. */
	private async readStructure(ids: string[]): Promise<DeviceEntity[]> {
		const devices: DeviceEntity[] = [];
		for (let i = 0; i < ids.length; i += batchSize) {
			const rows = await this.dataSource
				.getRepository(DeviceEntity)
				.createQueryBuilder('device')
				.leftJoin('device.channels', 'channel')
				.leftJoin('channel.properties', 'property')
				.select([
					'device.id',
					'device.category',
					'channel.id',
					'channel.category',
					'property.id',
					'property.category',
					'property.permissions',
				])
				.where('device.id IN (:...ids)', { ids: ids.slice(i, i + batchSize) })
				.andWhere('device.hidden = :hidden AND device.enabled = :enabled', { hidden: false, enabled: true })
				.orderBy('device.id')
				.addOrderBy('channel.id')
				.callListeners(false)
				.getMany();
			devices.push(...rows);
		}
		return devices;
	}

	private targets(
		devices: DeviceEntity[],
		members: Set<string>,
		roles: Role[],
		unavailable: UnavailableDisplayReference[],
	) {
		const pending = new Map(roles.map((role) => [key(role.domain, role.deviceId, role.channelId), role]));
		const targets: DisplayTarget[] = [];
		for (const device of devices) {
			const add = (domain: DisplayTarget['domain'], channelId: string | null) => {
				const id = key(domain, device.id, channelId);
				const role = pending.get(id);
				pending.delete(id);
				if (role?.role === 'hidden' || (!members.has(device.id) && !role)) return;
				targets.push({
					domain,
					deviceId: device.id,
					channelId,
					role: role ? { id: role.id, value: role.role, priority: role.priority } : null,
				});
			};
			if (CLIMATE_ACTUATOR_CATEGORIES.includes(device.category)) add(SpaceRoleType.CLIMATE, null);
			for (const channel of device.channels) {
				const has = (category: PropertyCategory) => channel.properties.some((p) => p.category === category);
				if (
					device.category === DeviceCategory.LIGHTING &&
					channel.category === ChannelCategory.LIGHT &&
					has(PropertyCategory.ON)
				) {
					add(SpaceRoleType.LIGHTING, channel.id);
				}
				if (
					device.category === DeviceCategory.WINDOW_COVERING &&
					channel.category === ChannelCategory.WINDOW_COVERING &&
					(has(PropertyCategory.POSITION) || has(PropertyCategory.COMMAND))
				) {
					add(SpaceRoleType.COVERS, channel.id);
				}
				if (
					device.category === DeviceCategory.SENSOR &&
					CLIMATE_SENSOR_CHANNEL_CATEGORIES.some((c) => c === channel.category)
				) {
					add(SpaceRoleType.CLIMATE, channel.id);
				}
				if (SENSOR_CHANNEL_CATEGORIES.some((c) => c === channel.category)) add(SpaceRoleType.SENSOR, channel.id);
			}
		}
		for (const role of pending.values()) {
			if (role.role !== 'hidden') unavailable.push({ kind: 'role', id: role.id });
		}
		return targets;
	}

	private mediaBindings(
		spaceId: string,
		members: DeviceEntity[],
		bindings: SpaceMediaActivityBindingEntity[],
		unavailable: UnavailableDisplayReference[],
	): DisplayMediaBinding[] {
		if (!bindings.length) return [];
		// Endpoints are derived for members of this space. Never parse an arbitrary device ID from a stale slot.
		const endpoints = new Map<string, MediaEndpointType>();
		for (const device of members) {
			if (!MEDIA_DEVICE_CATEGORIES.some((c) => c === device.category)) continue;
			const summary = this.media.buildCapabilitySummary(device);
			if (!summary) continue;
			for (const endpoint of this.endpoints.buildEndpointsForDevice(spaceId, summary)) {
				endpoints.set(endpoint.endpointId, endpoint.type);
			}
		}
		const result: DisplayMediaBinding[] = [];
		for (const binding of bindings) {
			const endpointIds: string[] = [];
			let missing = false;
			for (const [slot, type] of Object.entries(SLOT_TYPE_MAP)) {
				const id = binding[slot as keyof typeof SLOT_TYPE_MAP];
				if (!id) continue;
				if (endpoints.get(id) === type) endpointIds.push(id);
				else missing = true;
			}
			if (missing) unavailable.push({ kind: 'media-binding', id: binding.id });
			if (endpointIds.length) result.push({ id: binding.id, activityKey: binding.activityKey, endpointIds });
		}
		return result;
	}
}
