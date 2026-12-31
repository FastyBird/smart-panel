import { DataSource } from 'typeorm';

import { ConfigException } from '../../config/config.exceptions';
import { ConfigService } from '../../config/services/config.service';
import { DEVICES_MODULE_NAME, PermissionType } from '../../devices/devices.constants';
import { ChannelPropertyEntity, DeviceEntity } from '../../devices/entities/devices.entity';
import { WeatherLocationEntity } from '../../weather/entities/locations.entity';
import { WEATHER_MODULE_NAME } from '../../weather/weather.constants';

import type {
	DisplayChannel,
	DisplayContentScope,
	DisplayContributor,
	DisplayPageDependency,
	DisplaySourceDependency,
	DisplayTileDependency,
} from './display-content-scope';

const batchSize = 300;

export async function inBatches<T>(ids: string[], load: (batch: string[]) => Promise<T[]>): Promise<T[]> {
	const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id.length > 0))];
	const rows: T[] = [];
	for (let i = 0; i < unique.length; i += batchSize) {
		const batch = await load(unique.slice(i, i + batchSize));
		for (const item of batch) rows.push(item);
	}
	return rows;
}

type Dependency = DisplayPageDependency | DisplayTileDependency | DisplaySourceDependency;

/** Per resolution. No membership, plugin state or validation result survives a refresh. */
export class DisplayContentSelection {
	readonly deviceIds = new Set<string>();
	readonly channels = new Map<string, DisplayChannel>();
	readonly weather = new Set<string | null>();
	readonly unavailable: DisplayContentScope['unavailable'] = [];
	private readonly enabled = new Map<string, boolean>();

	constructor(
		private readonly db: DataSource,
		private readonly config: ConfigService,
	) {}

	moduleEnabled(name: string): boolean {
		return this.ownerEnabled(name, false);
	}

	private ownerEnabled(name: string, plugin: boolean): boolean {
		const key = (plugin ? 'plugin:' : 'module:') + name;
		if (!this.enabled.has(key)) {
			try {
				const owner = plugin ? this.config.getPluginConfig(name) : this.config.getModuleConfig(name);
				this.enabled.set(key, owner.enabled === true);
			} catch (error) {
				if (!(error instanceof ConfigException)) throw error;
				this.enabled.set(key, false);
			}
		}
		return this.enabled.get(key);
	}

	contributions<T extends { id: string }, R extends Dependency>(
		rows: T[],
		registry: { getDisplayContributor(row: T): DisplayContributor<T, R> | undefined },
	): Map<string, R> {
		const references = new Map<string, R>();
		for (const row of rows) {
			try {
				const contributor = registry.getDisplayContributor(row);
				if (!contributor || !this.ownerEnabled(contributor.plugin, true)) continue;
				const reference = contributor.resolve(row);
				if (reference) references.set(row.id, reference);
			} catch {
				// A broken contributor cannot grant access or prevent selection of its siblings.
			}
		}
		return references;
	}

	/** Authorize direct references in sets before following any child of their owner. */
	async admit(
		kind: 'page' | 'tile' | 'data-source',
		ids: string[],
		references: Map<string, Dependency>,
		scenes: Set<string> = new Set(),
	): Promise<string[]> {
		const dependencies = [...references.values()];
		const devices = await this.visibleDevices(
			dependencies.flatMap((ref) => (ref.kind === 'device' ? [ref.deviceId] : [])),
		);
		const channels = await this.readableChannels(
			dependencies.flatMap((ref) => (ref.kind === 'channel' ? [ref.propertyId] : [])),
		);
		const locations = await this.locations(
			dependencies.flatMap((ref) => (ref.kind === 'weather' ? [ref.locationId] : [])),
		);

		const selected = ids.filter((id) => {
			const ref = references.get(id);
			switch (ref?.kind) {
				case 'cards':
				case 'tiles':
					return kind === 'page';
				case 'none':
					return kind === 'tile';
				case 'scene':
					return kind === 'tile' && scenes.has(ref.sceneId);
				case 'device':
					if (kind === 'data-source' || !devices.has(ref.deviceId)) return false;
					this.deviceIds.add(ref.deviceId);
					return true;
				case 'channel': {
					const actual = channels.get(ref.propertyId);
					if (
						kind !== 'data-source' ||
						!actual ||
						actual.deviceId !== ref.deviceId ||
						actual.channelId !== ref.channelId
					) {
						return false;
					}
					this.deviceIds.add(actual.deviceId);
					this.channels.set(actual.propertyId, actual);
					return true;
				}
				case 'weather':
					if (kind === 'page' || !locations.has(ref.locationId)) return false;
					this.weather.add(ref.locationId);
					return true;
				default:
					return false;
			}
		});
		if (selected.length !== ids.length) this.unavailable.push({ kind, count: ids.length - selected.length });
		return selected;
	}

	private async visibleDevices(ids: string[]) {
		if (!ids.length || !this.moduleEnabled(DEVICES_MODULE_NAME)) return new Set<string>();
		const rows = await inBatches(ids, (batch) =>
			this.db
				.getRepository(DeviceEntity)
				.createQueryBuilder('device')
				.select('device.id', 'id')
				.where('device.id IN (:...batch)', { batch })
				.andWhere('device.hidden = :hidden AND device.enabled = :enabled', { hidden: false, enabled: true })
				.getRawMany<{ id: string }>(),
		);
		return new Set(rows.map(({ id }) => id));
	}

	private async readableChannels(ids: string[]) {
		const channels = new Map<string, DisplayChannel>();
		if (!ids.length || !this.moduleEnabled(DEVICES_MODULE_NAME)) return channels;
		const rows = await inBatches(ids, (batch) =>
			this.db
				.getRepository(ChannelPropertyEntity)
				.createQueryBuilder('property')
				.innerJoin('property.channel', 'channel')
				.innerJoin('channel.device', 'device')
				.select('property.id', 'propertyId')
				.addSelect('channel.id', 'channelId')
				.addSelect('device.id', 'deviceId')
				.addSelect('property.permissions', 'permissions')
				.where('property.id IN (:...batch)', { batch })
				.andWhere('device.hidden = :hidden AND device.enabled = :enabled', { hidden: false, enabled: true })
				.getRawMany<{ propertyId: string; channelId: string; deviceId: string; permissions: string }>(),
		);
		for (const { propertyId, channelId, deviceId, permissions } of rows) {
			const access = permissions?.split(',') ?? [];
			if (access.includes(PermissionType.READ_ONLY) || access.includes(PermissionType.READ_WRITE)) {
				channels.set(propertyId, { kind: 'channel', propertyId, channelId, deviceId });
			}
		}
		return channels;
	}

	private async locations(ids: (string | null)[]) {
		const locations = new Set<string | null>();
		if (!ids.length || !this.moduleEnabled(WEATHER_MODULE_NAME)) return locations;
		if (ids.includes(null)) locations.add(null);
		const rows = await inBatches(
			ids.filter((id) => id !== null),
			(batch) =>
				this.db
					.getRepository(WeatherLocationEntity)
					.createQueryBuilder('location')
					.select('location.id', 'id')
					.where('location.id IN (:...batch)', { batch })
					.getRawMany<{ id: string }>(),
		);
		for (const row of rows) locations.add(row.id);
		return locations;
	}
}
