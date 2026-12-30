import type { IntentOrigin } from '../../intents/intents.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';
import type { PropertyCommandOrder } from '../services/property-command-order.registry';

import { NativeClimateUnit } from './native-climate.contract';

export interface IDevicePropertyData {
	device: DeviceEntity;
	channel: ChannelEntity;
	property: ChannelPropertyEntity;
	value: string | number | boolean;
}

/** Server-side metadata for platforms that wait for an individual result for each command. */
export interface PlatformCommandContext {
	readonly startedAt: number;
	readonly deadlineAt?: number;
	readonly intentId?: string;
	readonly requestId?: string;
	readonly origin?: IntentOrigin;
	readonly clientOrder?: PropertyCommandOrder;
	readonly platformRequest?: object;
	readonly isCurrent: (update: IDevicePropertyData) => boolean;
}

export interface PlatformCommandResult {
	readonly success: boolean;
	readonly reason?: string;
	readonly superseded?: readonly string[];
	readonly confirmed?: readonly string[];
	readonly failures?: Readonly<Record<string, string>>;
}

/** Internal sibling-observation contract. Never accepted from command DTOs. */
export interface PreparedCoverAction {
	readonly kind: 'cover_action';
	readonly effectScope: string;
	readonly commandPropertyId: string;
	readonly status: ChannelPropertyEntity;
	readonly position: ChannelPropertyEntity;
	/** Optional native percentage slat reading; never inferred from motor position. */
	readonly tilt?: ChannelPropertyEntity;
	readonly effects: readonly ChannelPropertyEntity[];
}
export interface CoverActionObservation {
	readonly state: 'open' | 'closed' | 'opening' | 'closing' | 'stopped';
	readonly position: number;
	readonly tag: unknown;
	readonly observedAt: Date;
	readonly preflightState: string;
	readonly acceptanceBoundary: number;
	readonly statusAcceptance: number;
	readonly positionAcceptance: number;
	readonly tilt?: number;
	readonly tiltAcceptance?: number;
}
export interface CoverActionDispatchContext {
	readonly tag: string;
	readonly observationToken: object;
	readonly isCurrent: () => boolean;
	/** Called only after the matched action RPC returns successfully. */
	readonly accepted: () => void;
	/** Only qualified, normally admitted STATUS/POSITION samples can settle this generation. */
	readonly observe: (observation: CoverActionObservation) => boolean;
}

/** Internal platform lease for a composite batch; no DTO can supply or serialize dispatch authority. */
export interface PreparedCompositeDeviceBatch {
	readonly updates: readonly IDevicePropertyData[];
	readonly isCurrent: () => boolean;
	readonly coverAction?: PreparedCoverAction;
	readonly dispatch: (isAdmitted: () => boolean, cover?: CoverActionDispatchContext) => Promise<boolean>;
	readonly dispose?: () => void;
}

/** A request for a fresh report of one property; see {@link IDevicePlatform.requestPropertyRead}. */
export interface PropertyReadRequest {
	readonly device: DeviceEntity;
	readonly channel: ChannelEntity;
	readonly property: ChannelPropertyEntity;
	/** Marks the moment the read is sent: reports received from now on answer it. */
	readonly dispatching: () => void;
}

export interface IDevicePlatform {
	/** Capture an actual native regulator; absent support never grants a protective capability. */
	captureNativeClimateUnit?(device: DeviceEntity): Promise<NativeClimateUnit | null>;
	process({ device, channel, property, value }: IDevicePropertyData): Promise<boolean>;

	processBatch(updates: Array<IDevicePropertyData>): Promise<boolean>;

	processCommandBatch?(
		updates: readonly IDevicePropertyData[],
		context: PlatformCommandContext,
	): Promise<PlatformCommandResult>;

	/**
	 * Returns the exact property values the platform can apply for a batch before it is executed.
	 * Platforms may use this to project a richer Smart Panel contract onto a narrower upstream one and add
	 * sibling property updates when one upstream value authoritatively changes multiple panel properties.
	 */
	prepareBatch?(updates: Array<IDevicePropertyData>): Array<IDevicePropertyData> | null;

	/** Captures exact physical targets and a provider identity lease before core admission. */
	prepareCompositeBatch?(updates: Array<IDevicePropertyData>): Promise<PreparedCompositeDeviceBatch | null>;

	getCoverEffectScope?(update: IDevicePropertyData): string | null;
	getCommandReadiness?(update: IDevicePropertyData): Promise<{ commandable: boolean; reasons: string[] }>;
	getCommandTimeoutMs?(commandCount: number): number;

	/** Discovery only. A positive answer does not authorize a later write or confirm its application. */
	canWriteProperty?(device: DeviceEntity, channel: ChannelEntity, property: ChannelPropertyEntity): Promise<boolean>;

	usesAuthoritativePropertyReadback?(property: ChannelPropertyEntity): boolean;

	/**
	 * Optional: ask the device for a fresh report of one property's current state. The answer arrives as an
	 * ordinary sample report. Call `request.dispatching()` right before sending the read, and only once no
	 * acknowledgement of an earlier command can arrive unmarked (settle those commands first, or report their
	 * acknowledgements with `commandEcho`): only reports received after `dispatching()` answer the read.
	 * Resolve `true` when the read was sent, `false` when it was not. Platforms without this still work:
	 * callers then wait for the device's next report.
	 */
	requestPropertyRead?(request: PropertyReadRequest): Promise<boolean>;

	getType(): string;
}
