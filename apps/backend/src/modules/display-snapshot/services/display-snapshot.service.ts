import { createHash } from 'node:crypto';
import { DataSource } from 'typeorm';

import { ConflictException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

import { TokenOwnerType } from '../../auth/auth.constants';
import { LongLiveTokenEntity } from '../../auth/entities/auth.entity';
import { ConfigService } from '../../config/services/config.service';
import type { DisplayContentScope } from '../../dashboard/services/display-content-scope';
import { DisplayContentScopeService } from '../../dashboard/services/display-content-scope.service';
import { PermissionType } from '../../devices/devices.constants';
import type { DisplayDevices } from '../../devices/services/display-devices';
import { DisplayDeviceWatch, DisplayDevicesService } from '../../devices/services/display-devices.service';
import { permissionSatisfied } from '../../devices/utils/property-permissions.utils';
import { DISPLAY_SNAPSHOT_PROTOCOL } from '../../displays/displays.constants';
import { DisplaysValidationException } from '../../displays/displays.exceptions';
import { DisplayEntity } from '../../displays/entities/displays.entity';
import { SnapshotModel } from '../models/snapshot-response.model';

import { SnapshotContentService } from './snapshot-content.service';
import { SnapshotSystemService } from './snapshot-system.service';

export interface Principal {
	displayId: string;
	tokenId: string;
	hashedToken: string;
}

interface Checkpoint {
	writes: number;
	version: number;
	spaceId: string | null;
	homeMode: string;
	homePageId: string | null;
	weatherLocationId: string | null;
}

export class SnapshotInvalidated extends ConflictException {
	constructor() {
		super({ code: 'invalidated', message: 'Snapshot invalidated. Start a fresh read.' });
	}
}

class SnapshotTokenInvalid extends UnauthorizedException {}

function requireComplete(scope: DisplayContentScope, batch: DisplayDevices) {
	const { devices, validation, unavailableCount } = batch;
	if (
		unavailableCount ||
		devices.length !== scope.deviceIds.length ||
		validation.devices.length !== devices.length ||
		validation.summary.totalDevices !== devices.length ||
		devices.some(
			({ id, enabled, hidden }, index) =>
				!enabled || hidden || id !== scope.deviceIds[index] || validation.devices[index].deviceId !== id,
		)
	) {
		throw new Error('Incomplete display device batch');
	}
	const channels = new Map<string, Map<string, DisplayDevices['devices'][number]['channels'][number]>>();
	for (const device of devices) {
		if (
			!device.status ||
			!Array.isArray(device.controls) ||
			!Array.isArray(device.channels) ||
			device.controls.some((control) => control.device !== device.id)
		)
			throw new Error('Incomplete display controls');
		const owned = new Map(device.channels.map((channel) => [channel.id, channel]));
		for (const channel of device.channels) {
			if (
				channel.device !== device.id ||
				!Array.isArray(channel.controls) ||
				!Array.isArray(channel.properties) ||
				channel.controls.some((control) => control.channel !== channel.id) ||
				channel.properties.some((property) => property.channel !== channel.id)
			)
				throw new Error('Incomplete display channel');
		}
		channels.set(device.id, owned);
	}
	for (const { deviceId, channelId, propertyId } of scope.content.channels) {
		const property = channels
			.get(deviceId)
			?.get(channelId)
			?.properties.find((item) => item.id === propertyId);
		if (!property || !permissionSatisfied(PermissionType.READ_ONLY, new Set(property.permissions)))
			throw new Error('Unavailable display property');
	}
	for (const { deviceId, channelId } of scope.domains?.targets ?? []) {
		if (!channels.has(deviceId) || (channelId && !channels.get(deviceId).has(channelId)))
			throw new Error('Unavailable display target');
	}
}

// Sample timestamps, connection changes, execution feedback and measurements do not reconfigure a display.
function revisionOf(snapshot: SnapshotModel, checkpoint: Checkpoint) {
	const { homeMode, homePageId, weatherLocationId } = checkpoint;
	const { devices, scenes, automations, energy, master, security, weather, ...selection } = snapshot;
	return createHash('sha256')
		.update(
			JSON.stringify({
				...selection,
				revision: undefined,
				validation: undefined,
				homeMode,
				homePageId,
				weatherLocationId,
				master: master?.openRoomId,
				security: security !== null,
				energy: energy.map(({ spaceId, range }) => ({ spaceId, range })),
				weather: weather.map(({ locationId }) => locationId),
				scenes: scenes.map(({ lastTriggeredAt: _last, ...scene }) => scene),
				automations: automations.map(({ id, revision, spaceId, enabled }) => ({ id, revision, spaceId, enabled })),
				devices: devices.map(({ status: _status, channels, ...device }) => ({
					...device,
					channels: channels.map(({ properties, ...channel }) => ({
						...channel,
						properties: properties.map(({ value: _value, ...property }) => property),
					})),
				})),
			}),
		)
		.digest('hex');
}

@Injectable()
export class DisplaySnapshotService {
	constructor(
		private readonly db: DataSource,
		private readonly config: ConfigService,
		private readonly resolver: DisplayContentScopeService,
		private readonly devices: DisplayDevicesService,
		private readonly content: SnapshotContentService,
		private readonly system: SnapshotSystemService,
	) {}

	async read(
		principal: Principal,
		options: { masterRoomId?: string; revision?: string },
		admit?: (
			scope: DisplayContentScope,
			watch: DisplayDeviceWatch,
			snapshot: SnapshotModel,
			assignment: Checkpoint,
		) => void,
		signal?: AbortSignal,
	): Promise<SnapshotModel> {
		try {
			const config = this.config.getConfig();
			const before = await this.checkpoint(principal);
			signal?.throwIfAborted();
			let snapshot: SnapshotModel | undefined;
			let scope: DisplayContentScope;
			const watch = admit
				? { readable: new Set<string>(), inputs: new Set<string>(), dependencies: new Set<string>() }
				: undefined;
			let failure: unknown;
			try {
				scope = await this.resolver.resolve(principal.displayId, { masterRoomId: options.masterRoomId });
				if (scope.displayId !== principal.displayId || (scope.assignment?.spaceId ?? null) !== before.spaceId)
					throw new SnapshotInvalidated();
				if (
					options.masterRoomId &&
					(scope.summaries.master?.openRoomId !== options.masterRoomId ||
						scope.domains?.spaceId !== options.masterRoomId)
				)
					throw new Error('Incomplete Master room selection');
				signal?.throwIfAborted();
				snapshot = await this.assemble(scope, before, watch, signal);
			} catch (error) {
				failure = error;
			}
			// Check even after a failed batch. Revocation or reassignment takes precedence over a missing row.
			signal?.throwIfAborted();
			const after = await this.checkpoint(principal);
			signal?.throwIfAborted();
			if (config !== this.config.getConfig() || before.writes !== after.writes || before.version !== after.version)
				throw new SnapshotInvalidated();
			if (!snapshot) throw failure;
			if (options.revision && options.revision !== snapshot.revision) throw new SnapshotInvalidated();
			admit?.(scope, watch, snapshot, before);
			return snapshot;
		} catch (error) {
			if (
				error instanceof SnapshotTokenInvalid ||
				error instanceof SnapshotInvalidated ||
				error instanceof DisplaysValidationException
			)
				throw error;
			throw new ServiceUnavailableException('Snapshot unavailable');
		}
	}

	// SQLite coordinates local operations on one connection. total_changes() also detects writes
	// that restore the old selection (A -> B -> A), data_version detects other connections.
	// Neither counter is a client revision. Never hold a write lock across storage/provider reads.
	private async checkpoint(principal: Principal): Promise<Checkpoint> {
		const row = await this.db
			.createQueryBuilder(LongLiveTokenEntity, 'token')
			.innerJoin(DisplayEntity, 'display', 'display.id = token.tokenOwnerId')
			.select('total_changes()', 'writes')
			.addSelect('(SELECT data_version FROM pragma_data_version)', 'version')
			.addSelect('display.spaceId', 'spaceId')
			.addSelect('display.homeMode', 'homeMode')
			.addSelect('display.homePageId', 'homePageId')
			.addSelect('display.weatherLocationId', 'weatherLocationId')
			.where('token.id = :tokenId AND token.hashedToken = :hashedToken AND token.tokenOwnerId = :displayId', {
				...principal,
			})
			.andWhere('token.ownerType = :owner AND token.revoked = :revoked', {
				owner: TokenOwnerType.DISPLAY,
				revoked: false,
			})
			.andWhere("(token.expiresAt IS NULL OR julianday(token.expiresAt) > julianday('now'))")
			.getRawOne<Checkpoint>();
		if (!row) throw new SnapshotTokenInvalid('Display token is no longer valid');
		return row;
	}

	private async assemble(
		scope: DisplayContentScope,
		before: Checkpoint,
		watch?: DisplayDeviceWatch,
		signal?: AbortSignal,
	): Promise<SnapshotModel> {
		const { content, displayId, setupRoomIds, views, domains, doorbellDeviceIds } = scope;
		if (
			scope.deviceIds.length > 500 ||
			scope.spaceIds.length + (setupRoomIds?.length ?? 0) > 500 ||
			content.pageIds.length + content.cardIds.length + content.tileIds.length + content.dataSourceIds.length > 2000
		) {
			throw new RangeError('Snapshot selection exceeds limits');
		}
		const batch = await this.devices.read(scope.deviceIds, watch);
		signal?.throwIfAborted();
		requireComplete(scope, batch);
		const pages = await this.content.pages(content);
		signal?.throwIfAborted();
		const unavailable = new Map<string, number>();
		for (const item of scope.unavailable)
			unavailable.set(item.kind, (unavailable.get(item.kind) ?? 0) + ('count' in item ? item.count : 1));
		const snapshot: SnapshotModel = {
			protocol: DISPLAY_SNAPSHOT_PROTOCOL,
			result: 'complete',
			revision: '',
			displayId,
			spaceId: before.spaceId,
			setupRoomIds,
			views,
			domains,
			doorbellDeviceIds,
			home: content.home,
			pages,
			devices: batch.devices,
			validation: batch.validation,
			scenes: content.scenes,
			automations: content.automations,
			unavailable: [...unavailable].map(([kind, count]) => ({ kind, count })),
			...(await this.system.read(scope, before.weatherLocationId)),
		};
		snapshot.revision = revisionOf(snapshot, before);
		return snapshot;
	}
}
