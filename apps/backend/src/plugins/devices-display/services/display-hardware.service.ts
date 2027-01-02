import { DataSource } from 'typeorm';

import { Injectable } from '@nestjs/common';

import {
	ChannelCategory,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { getDeviceSpec, getRequiredProperties } from '../../../modules/devices/utils/schema.utils';
import { FRESHNESS_MS } from '../display-telemetry-report';
import { DisplayDeviceEntity } from '../entities/devices-display.entity';
import { DisplayFunctionModel, DisplayHardwareModel } from '../models/display-hardware.model';

import { DisplayCapabilitiesService } from './display-capabilities.service';
import { DisplayCommandTransport } from './display-command-transport.service';
import { DisplayTelemetryFreshnessService } from './display-telemetry-freshness.service';

@Injectable()
export class DisplayHardwareService {
	constructor(
		private readonly database: DataSource,
		private readonly capabilities: DisplayCapabilitiesService,
		private readonly transport: DisplayCommandTransport,
		private readonly telemetry: DisplayTelemetryFreshnessService,
	) {}

	async inspect(displayId: string): Promise<DisplayHardwareModel | null> {
		const device = await this.database
			.createQueryBuilder(DisplayDeviceEntity, 'device')
			.leftJoinAndSelect('device.channels', 'channel')
			.leftJoinAndSelect('channel.properties', 'property')
			.where('device.identifier = :displayId', { displayId })
			.callListeners(false)
			.getOne();
		if (!device) return null;

		const access = await this.capabilities.inspect(displayId);
		const session = this.transport.session(displayId);
		const ready =
			device.enabled &&
			access.state === 'connected' &&
			!!session &&
			session.header.capability_sequence === access.report.sequence &&
			this.transport.current(session);
		const functions: DisplayFunctionModel[] = [];
		const catalog = getDeviceSpec(DeviceCategory.DISPLAY).channels;
		const channels = new Map(device.channels.map((channel) => [channel.identifier, channel]));
		const reported = new Map(access.report?.channels.filter((c) => !c.removed).map((c) => [c.identifier, c]));
		let lastReport = access.acceptedAt ?? null;

		// Include negative probes without a catalog row and retained hardware without a current grant.
		for (const identifier of new Set([...channels.keys(), ...reported.keys()])) {
			const channel = channels.get(identifier);
			const peripheral = reported.get(identifier);
			const category = channel?.category ?? peripheral.category;
			const properties = new Map(channel?.properties.map((p) => [p.category, p]));
			const probes = new Map(peripheral?.properties.map((p) => [p.category, p]));
			for (const property of new Set([...properties.keys(), ...probes.keys()])) {
				if (
					category === ChannelCategory.DEVICE_INFORMATION &&
					(property === PropertyCategory.STATUS || getRequiredProperties(category).includes(property))
				)
					continue;
				const slot = properties.get(property);
				const probe = probes.get(property);
				const mode = probe?.mode;
				const allowed = catalog[category]?.propertyPermissions?.[property];
				const granted =
					device.enabled &&
					peripheral?.usable &&
					mode &&
					allowed?.includes(mode) &&
					slot?.permissions.length === 1 &&
					slot.permissions[0] === mode;
				const reading = slot && this.telemetry.reading(slot.id);
				const fresh =
					granted && reading?.current && (mode === PermissionType.READ_ONLY || mode === PermissionType.READ_WRITE);
				const feedback = this.transport.feedback(displayId, identifier, property);
				// Completed outcomes outlive a grant. Only an active session can still have work pending.
				const command = !ready && feedback?.status === 'pending' ? undefined : feedback;
				if (reading) lastReport = Math.max(lastReport ?? 0, reading.observedAt);

				functions.push({
					channel: category,
					property,
					channelId: channel?.id ?? null,
					propertyId: slot?.id ?? null,
					permissions: granted ? [mode] : [],
					read: probe?.evidence.read ?? 'unknown',
					write: probe?.evidence.write ?? 'unknown',
					event: probe?.evidence.event ?? 'unknown',
					brightness: probe?.brightness ?? null,
					choices: granted ? (probe.format?.filter((item): item is string => typeof item === 'string') ?? []) : [],
					value: reading?.value ?? null,
					observedAt: reading?.observedAt ?? null,
					freshUntil: fresh ? Math.min(reading.observedAt + FRESHNESS_MS, access.expires) : null,
					result: command?.status ?? null,
					requested: command?.value ?? null,
				});
			}
		}

		// A reconnecting rich client has no grant until its new report. Never fall back to presence flags for it.
		const state = !device.enabled || (access.state === 'legacy' && functions.length) ? 'unavailable' : access.state;
		return { deviceId: device.id, state, ready, serverTime: Date.now(), lastReport, functions };
	}
}
