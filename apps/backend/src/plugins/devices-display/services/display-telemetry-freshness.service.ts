import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { TokenOwnerType } from '../../../modules/auth/auth.constants';
import { ConnectionState, EventType, PropertyCategory } from '../../../modules/devices/devices.constants';
import { ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { AcceptedPropertySample, PropertySampleEvidence } from '../../../modules/devices/models/property-sample.model';
import { PropertyValueState } from '../../../modules/devices/models/property-value-state.model';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { nextSampleIngress } from '../../../modules/devices/services/property-sample-ingress';
import {
	IPropertyValueSource,
	PropertyValueSourceRegistryService,
} from '../../../modules/devices/services/property-value-source.registry.service';
import { EventType as DisplayEvent } from '../../../modules/displays/displays.constants';
import { WsClientDto } from '../../../modules/websocket/dto/ws-client.dto';
import { WsEventType } from '../../../modules/websocket/websocket.constants';
import { DEVICES_DISPLAY_TYPE } from '../devices-display.constants';
import { DisplayTelemetryReport, FRESHNESS_MS } from '../display-telemetry-report';

import { DISPLAY_GRANT_INVALIDATED } from './display-capabilities.service';

// Only retain this source lease in Devices, without the previous sample or the admission callbacks.
function sourceLease(receivedAt: number, expires: number, sourceIsCurrent: () => boolean) {
	// Once a clock step breaks continuity, returning to the old time range
	// cannot revive this reading. Only a new observation can establish a lease.
	let expired = false;
	return () => {
		const now = Date.now();
		if (now < receivedAt || now >= expires) expired = true;
		return !expired && sourceIsCurrent();
	};
}

interface LiveReading {
	displayId: string;
	socketId: string;
	property: ChannelPropertyEntity;
	current: () => boolean;
	expire: NodeJS.Timeout;
}

interface Acceptance {
	propertyId: string;
	sample: AcceptedPropertySample;
}

/** Retain the physical series but never expose stored history as current display telemetry. */
@Injectable()
export class DisplayTelemetryFreshnessService implements IPropertyValueSource, OnModuleInit, OnModuleDestroy {
	// Only the latest admitted scalar per property. Never use this for automation or restore a lease from it.
	private readonly last = new Map<
		string,
		{ displayId: string; value: DisplayTelemetryReport['value']; observedAt: number }
	>();
	private readonly live = new Map<string, LiveReading>();
	private readonly pending = new Map<number, (id: string) => void>();

	constructor(
		private readonly sources: PropertyValueSourceRegistryService,
		private readonly properties: ChannelsPropertiesService,
		private readonly events: EventEmitter2,
	) {}

	onModuleInit(): void {
		this.sources.register(this);
		// Make the newly admitted source readable before downstream sample consumers run.
		this.events.prependListener(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, this.accepted);
	}

	onModuleDestroy(): void {
		this.events.off(EventType.CHANNEL_PROPERTY_SAMPLE_ACCEPTED, this.accepted);
		for (const reading of this.live.values()) clearTimeout(reading.expire);
		this.pending.clear();
		this.live.clear();
		this.last.clear();
	}

	reading(id: string) {
		const last = this.last.get(id);
		if (!last) return null;
		return { value: last.value, observedAt: last.observedAt, current: this.live.get(id)?.current() === true };
	}

	@OnEvent(EventType.CHANNEL_PROPERTY_DELETED)
	propertyDeleted({ id }: { id: string }): void {
		this.last.delete(id);
		clearTimeout(this.live.get(id)?.expire);
		this.live.delete(id);
	}

	getType(): string {
		return DEVICES_DISPLAY_TYPE;
	}

	resolve(): null {
		return null;
	}

	unavailableReason(property: ChannelPropertyEntity): string | null {
		switch (property.category) {
			case PropertyCategory.STATUS:
				// Connection status is managed by Displays. Battery status is a sensor.
				if (property.format?.some((choice) => choice === ConnectionState.CONNECTED)) return null;
				break;
			case PropertyCategory.DETECTED:
			case PropertyCategory.ILLUMINANCE:
			case PropertyCategory.VALUE:
			case PropertyCategory.PERCENTAGE:
			case PropertyCategory.LINK_QUALITY:
			case PropertyCategory.CONNECTION_TYPE:
				break;
			default:
				return null;
		}
		return this.live.get(property.id)?.current() ? null : 'unavailable';
	}

	async publish(
		displayId: string,
		socketId: string,
		property: ChannelPropertyEntity,
		report: DisplayTelemetryReport,
		receivedAt: number,
		grantExpires: number,
		guard: Required<Pick<PropertySampleEvidence, 'isCurrent' | 'sourceIsCurrent' | 'revalidate'>>,
	): Promise<boolean> {
		const expires = Math.min(report.observedAt + FRESHNESS_MS, grantExpires);
		const current = sourceLease(receivedAt, expires, guard.sourceIsCurrent);
		const ingressSequence = nextSampleIngress();
		let admitted = false;
		let baseline = false;
		this.pending.set(ingressSequence, (id) => {
			if (property.id !== id || !current()) return;
			// Capture continuity at acceptance, before a slow history write can outlive the old lease.
			const previous = this.live.get(id);
			baseline = !previous?.current();
			if (previous) clearTimeout(previous.expire);
			const expire = setTimeout(() => {
				if (this.live.get(id)?.expire === expire) this.invalidate(id);
			}, expires - Date.now());
			expire.unref?.();
			this.last.set(id, { displayId, value: report.value, observedAt: report.observedAt });
			this.live.set(id, { displayId, socketId, property, current, expire });
			admitted = true;
		});

		try {
			const sampledAt = new Date(report.observedAt);
			await this.properties.reportSample(
				property.id,
				{ type: DEVICES_DISPLAY_TYPE, value: report.value },
				{
					...guard,
					ingressSequence,
					sampledAt,
					observedAt: sampledAt,
					receivedAt: new Date(receivedAt),
					provenance: 'live',
					gatewayClockGrant: true,
					// The transit limit applies until acceptance. Revocation and expiry still apply afterwards.
					isCurrent: () => (admitted ? current() : guard.isCurrent()),
					sourceIsCurrent: current,
					baseline: () => baseline,
				},
			);
			// A later disconnect can withdraw live access during persistence. It cannot
			// undo an already published sample or turn its history into a rejected point.
			return admitted;
		} finally {
			this.pending.delete(ingressSequence);
		}
	}

	private readonly accepted = ({ propertyId, sample }: Acceptance) => {
		this.pending.get(sample.ingressSequence)?.(propertyId);
	};

	@OnEvent(DISPLAY_GRANT_INVALIDATED)
	invalidateDisplay(displayId: string, socketId?: string): void {
		for (const [id, reading] of this.live) {
			if (reading.displayId === displayId && (!socketId || reading.socketId === socketId)) this.invalidate(id);
		}
	}

	@OnEvent(WsEventType.CLIENT_DISCONNECTED)
	@OnEvent(WsEventType.CLIENT_LOST)
	disconnected({ user, socketId }: WsClientDto): void {
		if (user?.ownerType === TokenOwnerType.DISPLAY && user.id) this.invalidateDisplay(user.id, socketId);
	}

	@OnEvent(WsEventType.CLIENT_CONNECTED)
	connected({ user }: WsClientDto): void {
		if (user?.ownerType === TokenOwnerType.DISPLAY && user.id) this.invalidateDisplay(user.id);
	}

	@OnEvent(DisplayEvent.DISPLAY_DELETED)
	removed({ id }: { id: string }): void {
		this.invalidateDisplay(id);
		for (const [key, sample] of this.last) if (sample.displayId === id) this.last.delete(key);
	}

	@OnEvent(EventType.DEVICE_CONNECTION_CHANGED)
	connection({ device, state }: { device: DeviceEntity; state: ConnectionState }): void {
		if (device.type === DEVICES_DISPLAY_TYPE && state !== ConnectionState.CONNECTED)
			this.invalidateDisplay(device.identifier);
	}

	private invalidate(id: string): void {
		const reading = this.live.get(id);
		if (!reading) return;
		clearTimeout(reading.expire);
		this.live.delete(id);
		const property = reading.property;
		property.value = new PropertyValueState();
		this.events.emit(EventType.CHANNEL_PROPERTY_SAMPLE_INVALIDATED, { propertyId: id });
		this.events.emit(EventType.CHANNEL_PROPERTY_VALUE_STATE_CHANGED, property);
	}
}
