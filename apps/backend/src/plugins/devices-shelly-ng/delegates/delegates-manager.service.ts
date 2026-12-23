import { CharacteristicValue, Device, Ethernet, WiFi } from 'shellies-ds9';

import { Injectable, Optional } from '@nestjs/common';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import {
	clampNumber,
	coerceBooleanSafe,
	coerceNumberSafe,
	safeToString,
	toInstance,
} from '../../../common/utils/transform.utils';
import {
	ChannelCategory,
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import {
	CoverActionDispatchContext,
	IDevicePropertyData,
	PreparedCompositeDeviceBatch,
} from '../../../modules/devices/platforms/device.platform';
import { ChannelInputOccurrencesService } from '../../../modules/devices/services/channel-input-occurrences.service';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { CommandLatencyTraceCollectorService } from '../../../modules/devices/services/command-latency-trace-collector.service';
import { DeviceConnectivityService } from '../../../modules/devices/services/device-connectivity.service';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { resolvePropertyUnit } from '../../../modules/devices/utils/property-metadata.utils';
import { ManagedRuntimeAdmission } from '../../../modules/extensions/services/managed-service-manager.service';
import {
	configuredCoverType,
	coverStatusReason,
	nativeCoverPercentage,
	nativeCoverStatus,
} from '../contracts/cover-action.contract';
import { CoverRecoveryTarget } from '../contracts/cover-recovery.contract';
import {
	ShellyRawSample,
	hasQualifiedFloorSourceIdentity,
	hasQualifiedRawVoltageIdentity,
	nativeTemperatureIdentity,
	nativeVoltmeterVoltageIdentity,
} from '../contracts/native-temperature.contract';
import {
	ShellyProtectiveCommand,
	ShellyProtectiveCommandResult,
	ShellyProtectiveQualification,
} from '../contracts/protective-switch.contract';
import { ComponentType, DEVICES_SHELLY_NG_PLUGIN_NAME, DEVICES_SHELLY_NG_TYPE } from '../devices-shelly-ng.constants';
import {
	DevicesShellyNgException,
	DevicesShellyNgNotFoundException,
	DevicesShellyNgNotImplementedException,
} from '../devices-shelly-ng.exceptions';
import { CreateShellyNgDeviceDto } from '../dto/create-device.dto';
import { UpdateShellyNgChannelPropertyDto } from '../dto/update-channel-property.dto';
import {
	ShellyNgChannelEntity,
	ShellyNgChannelPropertyEntity,
	ShellyNgDeviceEntity,
} from '../entities/devices-shelly-ng.entity';
import { PropertyMappingStorageService, TransformerRegistry } from '../mappings';
import { ITransformer } from '../mappings/transformers/transformer.types';
import { createInlineTransformer } from '../mappings/transformers/transformers';
import { DeviceAddressService, normalizeMac } from '../services/device-address.service';
import { DeviceManagerService } from '../services/device-manager.service';
import { PollPlacementDiagnosticsService } from '../services/poll-placement-diagnostics.service';
import { ShellyCoverOrderingService } from '../services/shelly-cover-ordering.service';
import { ShellyCoverRecoveryLaneService } from '../services/shelly-cover-recovery-lane.service';
import { ShellyGuardFenceReadback, ShellyGuardRpcSession } from '../services/shelly-guard-rpc-session';
import { ShellySampleSourceLease, ShellySampleSourcesService } from '../services/shelly-sample-sources.service';
import { CoerceNumberOpts, rssiToQuality, toEnergy } from '../utils/transform.utils';

import { ShellyDeviceDelegate, ShellyValueOrigin } from './shelly-device.delegate';

const SHELLY_TO_PANEL_EVENT_MAP: Record<string, string> = {
	single_push: 'press',
	double_push: 'double_press',
	triple_push: 'triple_press',
	triple_press: 'triple_press',
	long_push: 'long_press',
	btn_down: 'down',
	btn_up: 'up',
};

type MaybeNet = {
	wifi?: WiFi & { sta_ip?: string | null };
	ethernet?: Ethernet & { ip?: string | null };
};

type BatchUpdate = {
	property: ShellyNgChannelPropertyEntity;
	val: string | number | boolean;
};

type PollWrite = {
	delegateId: string;
	delegateGeneration: number;
	property: ShellyNgChannelPropertyEntity;
	value: string | number | boolean;
};

type PollWriteBucket = {
	timer: NodeJS.Timeout;
	values: Map<string, PollWrite>;
};

type ValueUpdateContext = {
	delegateId: string;
	deviceId: string;
	origin: ShellyValueOrigin;
};

/**
 * Structural shape shared by every component that exposes `power:{id}` / `energy:{id}`
 * channels (switch, PM1, cover, light, RGB, RGBW, CCT). CCT never reports `aenergy` (no
 * energy metering on that component), which is why the field stays optional here rather
 * than being required.
 */
type ElectricalComponent = {
	id: number;
	key: string;
	apower?: number;
	voltage?: number;
	current?: number;
	aenergy?: { total: number };
};

/** Owner of one closed-by-default guarded admission attempt, never returned by lookup. */
export interface ShellyGuardedSessionAdmissionOwner {
	open(): boolean;
	revoke(): void;
}

interface GuardedSessionAdmission {
	readonly runtime: ManagedRuntimeAdmission | null;
	open: boolean;
	revoked: boolean;
}

@Injectable()
export class DelegatesManagerService {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_SHELLY_NG_PLUGIN_NAME,
		'DelegatesManagerService',
	);

	private readonly delegates: Map<Device['id'], ShellyDeviceDelegate> = new Map();

	private readonly sampleHandlers = new Map<string, (sample: ShellyRawSample) => void>();
	private readonly sampleSources = new Map<
		string,
		{
			channel: ShellyNgChannelEntity;
			property: ShellyNgChannelPropertyEntity;
			componentKey: string;
			attribute: string;
			sourceLease?: ShellySampleSourceLease;
		}[]
	>();
	private readonly sampleRevisions = new Map<string, number>();
	private readonly sampleGenerations = new Map<string, number>();
	private readonly activeSamples = new Map<string, Set<Promise<void>>>();

	private readonly delegateValueHandlers: Map<
		string,
		(compKey: string, attr: string, val: CharacteristicValue, origin?: ShellyValueOrigin) => void
	> = new Map();

	private readonly delegateConnectionHandlers: Map<string, (state: boolean | null) => void> = new Map();

	private readonly delegateEventHandlers: Map<string, (params: unknown) => void> = new Map();
	private readonly delegateEventQueues: Map<string, Promise<void>> = new Map();
	private readonly delegateEventGenerations: Map<string, number> = new Map();

	private readonly changeHandlers: Map<string, (val: CharacteristicValue) => void> = new Map();

	private readonly setChannelsHandlers: Map<string, (updates: BatchUpdate[]) => Promise<boolean>> = new Map();

	private readonly setPropertiesHandlers: Map<string, (val: string | number | boolean) => Promise<boolean>> = new Map();

	private readonly pendingWrites: Map<string, NodeJS.Timeout> = new Map();

	private readonly delegatePendingWrites: Map<string, Set<string>> = new Map();

	private readonly delegateActiveWrites: Map<string, Set<Promise<void>>> = new Map();

	/** Latest poll value per property, drained once per physical device after 250 ms. */
	private readonly pendingPollWrites: Map<string, PollWriteBucket> = new Map();

	/** Detached drains remain cancellable until every queued property has either run or been skipped. */
	private readonly activePollWrites: Map<string, Set<PollWriteBucket>> = new Map();

	private readonly activePollDrainPromises: Map<string, Set<Promise<void>>> = new Map();

	private readonly delegatePollDeviceIds: Map<string, Set<string>> = new Map();

	private readonly delegatePollGenerations: Map<string, number> = new Map();

	private currentValueUpdateContext: ValueUpdateContext | null = null;

	private readonly propertiesMap: Map<string, Set<string>> = new Map();

	private readonly delegateDeviceIds: Map<string, string> = new Map();

	/**
	 * Maps delegate ID (library device ID) → device.identifier (DB identifier).
	 */
	private readonly delegateToIdentifier: Map<string, string> = new Map();

	/**
	 * Reverse map: device.identifier → Set of delegate IDs.
	 * Used by setPropertyValue/setChannelValue to resolve from device.identifier
	 * to the correct delegate's handler keys.
	 */
	private readonly identifierToDelegates: Map<string, Set<string>> = new Map();

	/**
	 * Tracks the connected state of each individual delegate.
	 * Guards against double-increment (connect event after initial connectionHandler(true))
	 * and double-decrement (disconnect event followed by removal).
	 */
	private readonly delegateConnectedState: Map<string, boolean> = new Map();

	/**
	 * Generation counter per device ID. Incremented at the start of each insert(),
	 * reset on remove(). Allows in-progress insert() to detect that the device was
	 * removed (or re-inserted) mid-operation and bail out early.
	 */
	private readonly insertGeneration: Map<string, number> = new Map();

	/**
	 * Per-device async lock to serialize insert/remove operations.
	 * Prevents race conditions when mDNS fires rapid attach/detach events
	 * for the same device.
	 */
	private readonly deviceLocks: Map<string, Promise<void>> = new Map();

	/**
	 * Serializes the canonical MAC lookup + device creation section.
	 * Two delegates of the same physical device have different shelly.id values,
	 * so their per-device locks are independent. This shared lock, keyed by
	 * canonical MAC, ensures only one delegate at a time runs the
	 * find-or-create path to prevent duplicate device creation.
	 */
	private readonly canonicalMacLocks: Map<string, Promise<void>> = new Map();

	/**
	 * Tracks how many delegates are currently connected per system device ID.
	 * Used to avoid setting DISCONNECTED when one interface goes down but another
	 * is still active (e.g., WiFi disconnects but Ethernet stays connected).
	 */
	private readonly connectedDelegatesPerDevice: Map<string, number> = new Map();

	/**
	 * Grace period timers for disconnect state changes.
	 * When a device disconnects, we delay marking it as DISCONNECTED
	 * to avoid brief offline flicker during normal reconnection cycles.
	 * If the device reconnects within the grace period, the timer is cancelled.
	 */
	private static readonly DISCONNECT_GRACE_MS = 15_000;
	private readonly disconnectTimers: Map<string, NodeJS.Timeout> = new Map();

	private guardedSessionAdmission: GuardedSessionAdmission | null = null;

	beginGuardedSessionAdmission(runtime: ManagedRuntimeAdmission | null): ShellyGuardedSessionAdmissionOwner {
		this.revokeGuardedSessionAdmission();
		const admission: GuardedSessionAdmission = { runtime, open: false, revoked: false };
		this.guardedSessionAdmission = admission;
		return Object.freeze({
			open: () => {
				if (this.guardedSessionAdmission !== admission || admission.revoked || !runtime?.isCurrent()) return false;
				admission.open = true;
				return true;
			},
			revoke: () => {
				admission.revoked = true;
				admission.open = false;
			},
		});
	}

	revokeGuardedSessionAdmission(): void {
		const admission = this.guardedSessionAdmission;
		if (admission) {
			admission.revoked = true;
			admission.open = false;
		}
	}

	/** Pure capture; unknown, pending, unmanaged and revoked starts are never ready. */
	captureGuardedSessionAdmission(): ManagedRuntimeAdmission | null {
		const admission = this.guardedSessionAdmission;
		const isCurrent = () =>
			this.guardedSessionAdmission === admission &&
			admission !== null &&
			admission.open &&
			!admission.revoked &&
			admission.runtime?.isCurrent() === true;
		return isCurrent() ? Object.freeze({ isCurrent }) : null;
	}

	constructor(
		private readonly devicesService: DevicesService,
		private readonly channelsService: ChannelsService,
		private readonly channelsPropertiesService: ChannelsPropertiesService,
		private readonly deviceConnectivityService: DeviceConnectivityService,
		private readonly deviceManagerService: DeviceManagerService,
		private readonly deviceAddressService: DeviceAddressService,
		private readonly propertyMappingStorage: PropertyMappingStorageService,
		private readonly transformerRegistry: TransformerRegistry,
		@Optional()
		private readonly commandLatencyTraceCollector: CommandLatencyTraceCollectorService = new CommandLatencyTraceCollectorService(),
		@Optional()
		private readonly pollPlacementDiagnostics: PollPlacementDiagnosticsService = new PollPlacementDiagnosticsService(),
		@Optional()
		private readonly channelInputOccurrencesService?: ChannelInputOccurrencesService,
		@Optional() private readonly sampleSourcesRegistry?: ShellySampleSourcesService,
		@Optional() private readonly coverValues?: PropertyValueService,
		@Optional() private readonly coverOrdering?: ShellyCoverOrderingService,
		@Optional() private readonly coverRecoveryLane?: ShellyCoverRecoveryLaneService,
	) {}

	get(id: Device['id']): ShellyDeviceDelegate | undefined {
		return this.delegates.get(id);
	}

	async insert(shelly: Device & MaybeNet, force: boolean = false): Promise<ShellyDeviceDelegate> {
		return this.withDeviceLock(shelly.id, () => this.performInsert(shelly, force));
	}

	private async performInsert(shelly: Device & MaybeNet, force: boolean = false): Promise<ShellyDeviceDelegate> {
		if (this.delegates.has(shelly.id)) {
			if (force) {
				await this.performRemove(shelly.id);
			} else {
				return this.delegates.get(shelly.id);
			}
		}

		// Increment generation so any previous in-progress insert for this device bails out.
		const generation = (this.insertGeneration.get(shelly.id) ?? 0) + 1;
		this.insertGeneration.set(shelly.id, generation);
		this.delegatePollGenerations.set(shelly.id, (this.delegatePollGenerations.get(shelly.id) ?? 0) + 1);

		const delegate = new ShellyDeviceDelegate(shelly);

		this.delegates.set(shelly.id, delegate);

		const wifiIp = shelly.wifi?.sta_ip ?? null;
		const ethernetIp = shelly.ethernet?.ip ?? null;

		if (ethernetIp === null && wifiIp === null) {
			throw new DevicesShellyNgException('Missing device hostname or IP address');
		}

		// Get canonical MAC from the device's system config for deduplication.
		// Shelly Pro devices may have different MACs on WiFi vs Ethernet, but
		// Sys.GetConfig always returns the same canonical MAC regardless of interface.
		const canonicalMac: string | null = shelly.system?.config?.device?.mac ?? null;

		// The find-or-create block is serialized by canonical MAC to prevent two
		// delegates of the same physical device (different shelly.id per interface)
		// from racing and both creating separate DB devices.
		const { device: resolvedDevice, isNewDevice } = await this.withCanonicalMacLock(canonicalMac, async () => {
			let dev = await this.devicesService.findOneBy<ShellyNgDeviceEntity>(
				'identifier',
				shelly.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			// If not found by library device ID, check by canonical MAC to detect
			// the same physical device discovered via a different network interface
			// (e.g., Shelly Pro found via WiFi first, now discovered via Ethernet).
			if (!dev && canonicalMac) {
				dev = (await this.deviceAddressService.findDeviceByCanonicalMac(canonicalMac)) ?? null;

				if (dev) {
					this.logger.log(
						`Device=${shelly.id} matched existing device=${dev.identifier} by canonical MAC=${canonicalMac} (multi-interface merge)`,
						{ resource: dev.id },
					);
				}
			}

			let created = false;

			if (dev === null) {
				try {
					dev = await this.devicesService.create<ShellyNgDeviceEntity, CreateShellyNgDeviceDto>({
						type: DEVICES_SHELLY_NG_TYPE,
						category: this.determineCategory(delegate),
						identifier: shelly.id,
						name: shelly.system.config.device.name ?? shelly.modelName,
					});

					created = true;
				} catch (error) {
					// Handle race condition: device may have been created by another process
					dev = await this.devicesService.findOneBy<ShellyNgDeviceEntity>(
						'identifier',
						shelly.id,
						DEVICES_SHELLY_NG_TYPE,
					);

					// Also retry by canonical MAC in case the other delegate used a different identifier
					if (!dev && canonicalMac) {
						dev = (await this.deviceAddressService.findDeviceByCanonicalMac(canonicalMac)) ?? null;
					}

					if (dev === null) {
						throw error;
					}
				}
			}

			// Store canonical MAC for future deduplication (inside lock so the next
			// delegate's findDeviceByCanonicalMac sees it)
			if (canonicalMac && dev.canonicalMac !== normalizeMac(canonicalMac)) {
				await this.deviceAddressService.setCanonicalMac(dev.id, canonicalMac);
			}

			return { device: dev, isNewDevice: created };
		});

		let device = resolvedDevice;

		this.delegateDeviceIds.set(delegate.id, device.id);
		this.delegateToIdentifier.set(delegate.id, device.identifier);
		this.pollPlacementDiagnostics.observeDelegate({
			delegateId: delegate.id,
			sourceDeviceId: device.id,
			connected: delegate.connected,
			generation,
		});

		// Track reverse mapping: device.identifier → delegate IDs
		const delegateSet = this.identifierToDelegates.get(device.identifier) ?? new Set();
		delegateSet.add(delegate.id);
		this.identifierToDelegates.set(device.identifier, delegateSet);

		// Store network addresses (ethernet-first preference resolved by address service)
		await this.deviceAddressService.syncAddresses(device.id, wifiIp, ethernetIp);

		// Ensure channels are provisioned before setting up handlers.
		// For new devices this is the initial provisioning. For multi-interface merges,
		// the second delegate may arrive before the first's createOrUpdate finishes —
		// the provision queue serializes concurrent calls for the same device ID.
		const existingChannel = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
			'category',
			ChannelCategory.DEVICE_INFORMATION,
			device.id,
			DEVICES_SHELLY_NG_TYPE,
		);

		if (isNewDevice || existingChannel === null) {
			await this.deviceManagerService.createOrUpdate(device.id);

			// Reload device since identifier might differ from shelly.id
			// when the device was matched by canonical MAC
			device = await this.devicesService.findOne<ShellyNgDeviceEntity>(device.id, DEVICES_SHELLY_NG_TYPE);

			if (device === null) {
				throw new DevicesShellyNgException('Device not found after provisioning');
			}
		}

		// Check if this insert was superseded by a remove or a newer insert
		if (this.insertGeneration.get(shelly.id) !== generation) {
			this.logger.warn(`Insert for device=${shelly.id} cancelled (device removed or re-inserted)`);

			return delegate;
		}

		const deviceInformation = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
			'category',
			ChannelCategory.DEVICE_INFORMATION,
			device.id,
			DEVICES_SHELLY_NG_TYPE,
		);

		if (deviceInformation === null) {
			// Channel may not be created yet - this is expected during device initialization
			// Continue without device information handlers - they can be set up later when channel is created
		} else {
			const statusProperty = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'category',
				PropertyCategory.STATUS,
				deviceInformation.id,
			);

			if (statusProperty === null) {
				// Property may not be created yet - this is expected during device initialization
			}

			const linkQuality = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'category',
				PropertyCategory.LINK_QUALITY,
				deviceInformation.id,
			);

			if (linkQuality !== null) {
				if (ComponentType.WIFI in shelly) {
					const comp = shelly.wifi as WiFi;

					await this.setDefaultPropertyValue(device.id, linkQuality, clampNumber(rssiToQuality(comp.rssi), 0, 100));
				}

				this.changeHandlers.set(
					`${delegate.id}|${deviceInformation.identifier}|rssi`,
					(val: CharacteristicValue): void => {
						const n = coerceNumberSafe(val);

						if (n === null || Number.isNaN(n)) {
							this.logger.warn(
								`Dropping invalid numeric update for link quality -> ${safeToString(val)} (property=${linkQuality.id})`,
							);

							return;
						}

						this.handleChange(linkQuality, clampNumber(rssiToQuality(n), 0, 100)).catch((err: Error): void => {
							this.logger.error(
								`Failed to set value for component=${deviceInformation.identifier} attribute=rssi and property=${linkQuality.id}`,
								{
									resource: device.id,
									message: err.message,
									stack: err.stack,
								},
							);
						});
					},
				);
			} else {
				// Property may not be created yet - this is expected during device initialization
			}
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.switches.values()) {
			const switcher = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`switch:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (switcher === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			let switcherOn = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'output',
				switcher.id,
			);

			if (switcherOn === null) {
				// Check if property exists with 'on' identifier (YAML mappings might use different identifier)
				const switcherOnAlt = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'on',
					switcher.id,
				);

				if (switcherOnAlt === null) {
					// Property may not be created yet - this is expected during device initialization
					continue;
				}

				// Use alternative property if found
				switcherOn = switcherOnAlt;
			}

			await this.setDefaultPropertyValue(device.id, switcherOn, comp.output);

			this.changeHandlers.set(`${delegate.id}|${comp.key}|output`, (val: CharacteristicValue): void => {
				this.handleChange(switcherOn, coerceBooleanSafe(val)).catch((err: Error): void => {
					this.logger.error(
						`Failed to set value for component=${comp.key} attribute=output and property=${switcherOn.id}`,
						{
							resource: device.id,
							message: err.message,
							stack: err.stack,
						},
					);
				});
			});

			this.setPropertiesHandlers.set(
				`${delegate.id}|${switcherOn.id}`,
				async (val: string | number | boolean): Promise<boolean> => {
					if (typeof val !== 'boolean') {
						return false;
					}

					await comp.set(val);

					return true;
				},
			);

			await this.wireElectricalChannels(delegate, device, comp);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.covers.values()) {
			const cover = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`cover:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (cover === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			const coverState = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'state',
				cover.id,
			);

			if (coverState === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load cover state channel property');
			}

			await this.setDefaultPropertyValue(device.id, coverState, comp.state);

			this.changeHandlers.set(`${delegate.id}|${comp.key}|state`, (val: CharacteristicValue): void => {
				if (typeof val !== 'string') {
					return;
				}

				if (val === 'calibrating') return;

				this.handleChange(coverState, val).catch((err: Error): void => {
					this.logger.error(
						`Failed to set value for component=${comp.key} attribute=state and property=${coverState.id}`,
						{
							resource: device.id,
							message: err.message,
							stack: err.stack,
						},
					);
				});
			});

			const coverPosition = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'current_pos',
				cover.id,
			);

			if (coverPosition === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load cover position channel property');
			}

			await this.setDefaultPropertyValue(device.id, coverPosition, clampNumber(comp.current_pos, 0, 100));

			this.changeHandlers.set(`${delegate.id}|${comp.key}|current_pos`, (val: CharacteristicValue): void => {
				this.handleNumericChange(
					comp.key,
					'current_pos',
					coverPosition.id,
					val,
					(n) => this.handleChange(coverPosition, n, false),
					{ clamp: { min: 0, max: 100 } },
				);
			});

			this.setPropertiesHandlers.set(
				`${delegate.id}|${coverPosition.id}`,
				async (val: string | number | boolean): Promise<boolean> => {
					const n = coerceNumberSafe(val);

					if (n === null || Number.isNaN(n)) {
						this.logger.warn(
							`Dropping invalid numeric update for ${comp.key}.current_pos -> ${String(val)} (property=${coverPosition.id})`,
						);

						return false;
					}

					await comp.goToPosition(Math.round(clampNumber(n, 0, 100)));

					return true;
				},
			);

			const coverCommand = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'category',
				PropertyCategory.COMMAND,
				cover.id,
			);

			if (coverCommand === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load cover command channel property');
			}

			await this.setDefaultPropertyValue(device.id, coverCommand, 'stop');

			this.setPropertiesHandlers.set(
				`${delegate.id}|${coverCommand.id}`,
				async (val: string | number | boolean): Promise<boolean> => {
					if (typeof val !== 'string') {
						return false;
					}

					if (val === 'open') await comp.open();
					else if (val === 'close') await comp.close();
					else if (val === 'stop') await comp.stop();
					else return false;

					return true;
				},
			);

			await this.wireElectricalChannels(delegate, device, comp);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.lights.values()) {
			const light = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`light:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (light === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			const lightOn = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'output',
				light.id,
			);

			if (lightOn === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load light on channel property');
			}

			await this.setDefaultPropertyValue(device.id, lightOn, comp.output);

			this.changeHandlers.set(`${delegate.id}|${comp.key}|output`, (val: CharacteristicValue): void => {
				this.handleChange(lightOn, coerceBooleanSafe(val)).catch((err: Error): void => {
					this.logger.error(
						`Failed to set value for component=${comp.key} attribute=output and property=${lightOn.id}`,
						{
							resource: device.id,
							message: err.message,
							stack: err.stack,
						},
					);
				});
			});

			this.setPropertiesHandlers.set(
				`${delegate.id}|${lightOn.id}`,
				async (val: string | number | boolean): Promise<boolean> => {
					if (typeof val !== 'boolean') {
						return false;
					}

					await comp.set(val);

					return true;
				},
			);

			if (typeof comp.brightness !== 'undefined') {
				const brightness = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'brightness',
					light.id,
				);

				if (brightness === null) {
					throw new DevicesShellyNgNotFoundException('Failed to load light brightness channel property');
				}

				await this.setDefaultPropertyValue(device.id, brightness, clampNumber(comp.brightness, 0, 100));

				this.changeHandlers.set(`${delegate.id}|${comp.key}|brightness`, (val: CharacteristicValue): void => {
					this.handleNumericChange(
						comp.key,
						'brightness',
						brightness.id,
						val,
						(n) => this.handleChange(brightness, n, false),
						{ clamp: { min: 0, max: 100 } },
					);
				});

				this.setPropertiesHandlers.set(
					`${delegate.id}|${brightness.id}`,
					async (val: string | number | boolean): Promise<boolean> => {
						const n = coerceNumberSafe(val);

						if (n === null || Number.isNaN(n)) {
							this.logger.warn(
								`Dropping invalid numeric update for ${comp.key}.brightness -> ${String(val)} (property=${brightness.id})`,
							);

							return false;
						}

						await comp.set(true, Math.round(clampNumber(n, 0, 100)));

						return true;
					},
				);
			}

			await this.wireElectricalChannels(delegate, device, comp);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.rgb.values()) {
			const rgb = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`rgb:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (rgb === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			const rgbOn = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'output',
				rgb.id,
			);

			if (rgbOn === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load rgb on channel property');
			}

			await this.setDefaultPropertyValue(device.id, rgbOn, comp.output);

			this.changeHandlers.set(`${delegate.id}|${comp.key}|output`, (val: CharacteristicValue): void => {
				this.handleChange(rgbOn, coerceBooleanSafe(val)).catch((err: Error): void => {
					this.logger.error(`Failed to set value for component=${comp.key} attribute=output and property=${rgbOn.id}`, {
						resource: device.id,
						message: err.message,
						stack: err.stack,
					});
				});
			});

			this.setPropertiesHandlers.set(
				`${delegate.id}|${rgbOn.id}`,
				async (val: string | number | boolean): Promise<boolean> => {
					if (typeof val !== 'boolean') {
						return false;
					}

					await comp.set(val);

					return true;
				},
			);

			if (typeof comp.brightness !== 'undefined') {
				const brightness = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'brightness',
					rgb.id,
				);

				if (brightness === null) {
					throw new DevicesShellyNgNotFoundException('Failed to load rgb brightness channel property');
				}

				await this.setDefaultPropertyValue(device.id, brightness, clampNumber(comp.brightness, 0, 100));

				this.changeHandlers.set(`${delegate.id}|${comp.key}|brightness`, (val: CharacteristicValue): void => {
					this.handleNumericChange(
						comp.key,
						'brightness',
						brightness.id,
						val,
						(n) => this.handleChange(brightness, n, false),
						{ clamp: { min: 0, max: 100 } },
					);
				});

				this.setPropertiesHandlers.set(
					`${delegate.id}|${brightness.id}`,
					async (val: string | number | boolean): Promise<boolean> => {
						const n = coerceNumberSafe(val);

						if (n === null || Number.isNaN(n)) {
							this.logger.warn(
								`Dropping invalid numeric update for ${comp.key}.brightness -> ${String(val)} (property=${brightness.id})`,
							);

							return false;
						}

						await comp.set(true, Math.round(clampNumber(n, 0, 100)));

						return true;
					},
				);
			}

			if (typeof comp.rgb !== 'undefined') {
				const colorRed = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'rgb:red',
					rgb.id,
				);
				const colorGreen = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'rgb:green',
					rgb.id,
				);
				const colorBlue = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'rgb:blue',
					rgb.id,
				);

				if (colorRed === null || colorGreen === null || colorBlue === null) {
					this.logger.warn(
						`RGB color properties not found for device=${device.id} rgb=${comp.id}, skipping RGB color handling. Properties may not be created yet.`,
						{ resource: device.id },
					);
					// Continue without RGB color handling
				} else {
					await this.setDefaultPropertyValue(device.id, colorRed, clampNumber(comp.rgb[0], 0, 255));
					await this.setDefaultPropertyValue(device.id, colorGreen, clampNumber(comp.rgb[1], 0, 255));
					await this.setDefaultPropertyValue(device.id, colorBlue, clampNumber(comp.rgb[2], 0, 255));

					this.changeHandlers.set(`${delegate.id}|${comp.key}|rgb`, (val: CharacteristicValue): void => {
						this.handleNumericChange(
							comp.key,
							'rgb:red',
							colorRed.id,
							val[0],
							(n) => this.handleChange(colorRed, n, false),
							{ clamp: { min: 0, max: 255 } },
						);
						this.handleNumericChange(
							comp.key,
							'rgb:green',
							colorGreen.id,
							val[1],
							(n) => this.handleChange(colorGreen, n, false),
							{ clamp: { min: 0, max: 255 } },
						);
						this.handleNumericChange(
							comp.key,
							'rgb:blue',
							colorBlue.id,
							val[2],
							(n) => this.handleChange(colorBlue, n, false),
							{ clamp: { min: 0, max: 255 } },
						);
					});

					this.setPropertiesHandlers.set(
						`${delegate.id}|${colorRed.id}`,
						async (val: string | number | boolean): Promise<boolean> => {
							const n = coerceNumberSafe(val);

							if (n === null || Number.isNaN(n)) {
								this.logger.warn(
									`Dropping invalid numeric update for ${comp.key}.rgb:red -> ${String(val)} (property=${colorRed.id})`,
								);

								return false;
							}

							await comp.set(true, comp.brightness, [Math.round(clampNumber(n, 0, 255)), comp.rgb[1], comp.rgb[2]]);

							return true;
						},
					);

					this.setPropertiesHandlers.set(
						`${delegate.id}|${colorGreen.id}`,
						async (val: string | number | boolean): Promise<boolean> => {
							const n = coerceNumberSafe(val);

							if (n === null || Number.isNaN(n)) {
								this.logger.warn(
									`Dropping invalid numeric update for ${comp.key}.rgb:green -> ${String(val)} (property=${colorGreen.id})`,
								);

								return false;
							}

							await comp.set(true, comp.brightness, [comp.rgb[0], Math.round(clampNumber(n, 0, 255)), comp.rgb[2]]);

							return true;
						},
					);

					this.setPropertiesHandlers.set(
						`${delegate.id}|${colorBlue.id}`,
						async (val: string | number | boolean): Promise<boolean> => {
							const n = coerceNumberSafe(val);

							if (n === null || Number.isNaN(n)) {
								this.logger.warn(
									`Dropping invalid numeric update for ${comp.key}.rgb:blue -> ${String(val)} (property=${colorBlue.id})`,
								);

								return false;
							}

							await comp.set(true, comp.brightness, [comp.rgb[0], comp.rgb[1], Math.round(clampNumber(n, 0, 255))]);

							return true;
						},
					);
				}
			}

			this.setChannelsHandlers.set(`${delegate.id}|${rgb.id}`, async (updates: BatchUpdate[]): Promise<boolean> => {
				const outputUpdate = updates.find((u) => u.property.identifier === 'output');
				const brightnessUpdate = updates.find((u) => u.property.identifier === 'brightness');
				const colorRedUpdate = updates.find((u) => u.property.identifier === 'rgb:red');
				const colorGreenUpdate = updates.find((u) => u.property.identifier === 'rgb:green');
				const colorBlueUpdate = updates.find((u) => u.property.identifier === 'rgb:blue');

				// If brightness or color is being set, default to turning on unless explicitly set to false
				const hasBrightnessOrColorUpdate = brightnessUpdate || colorRedUpdate || colorGreenUpdate || colorBlueUpdate;
				const outputValue = outputUpdate
					? coerceBooleanSafe(outputUpdate.val)
					: hasBrightnessOrColorUpdate
						? true
						: coerceBooleanSafe(comp.output);
				const brightnessValue = brightnessUpdate
					? coerceNumberSafe(brightnessUpdate.val)
					: coerceNumberSafe(comp.brightness);
				const colorRedValue = colorRedUpdate ? coerceNumberSafe(colorRedUpdate.val) : coerceNumberSafe(comp.rgb[0]);
				const colorGreenValue = colorGreenUpdate
					? coerceNumberSafe(colorGreenUpdate.val)
					: coerceNumberSafe(comp.rgb[1]);
				const colorBlueValue = colorBlueUpdate ? coerceNumberSafe(colorBlueUpdate.val) : coerceNumberSafe(comp.rgb[2]);

				if (
					outputValue === null ||
					typeof outputValue !== 'boolean' ||
					brightnessValue === null ||
					Number.isNaN(brightnessValue) ||
					colorRedValue === null ||
					Number.isNaN(colorRedValue) ||
					colorGreenValue === null ||
					Number.isNaN(colorGreenValue) ||
					colorBlueValue === null ||
					Number.isNaN(colorBlueValue)
				) {
					this.logger.warn(`Dropping invalid batch update for ${comp.key} (channel=${rgb.id})`);

					return false;
				}

				await comp.set(outputValue, Math.round(clampNumber(brightnessValue, 0, 100)), [
					Math.round(clampNumber(colorRedValue, 0, 255)),
					Math.round(clampNumber(colorGreenValue, 0, 255)),
					Math.round(clampNumber(colorBlueValue, 0, 255)),
				]);

				return true;
			});

			await this.wireElectricalChannels(delegate, device, comp);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.rgbw.values()) {
			const rgbw = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`rgbw:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (rgbw === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			const rgbwOn = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'output',
				rgbw.id,
			);

			if (rgbwOn === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load rgbw on channel property');
			}

			await this.setDefaultPropertyValue(device.id, rgbwOn, comp.output);

			this.changeHandlers.set(`${delegate.id}|${comp.key}|output`, (val: CharacteristicValue): void => {
				this.handleChange(rgbwOn, coerceBooleanSafe(val)).catch((err: Error): void => {
					this.logger.error(
						`Failed to set value for component=${comp.key} attribute=output and property=${rgbwOn.id}`,
						{
							resource: device.id,
							message: err.message,
							stack: err.stack,
						},
					);
				});
			});

			this.setPropertiesHandlers.set(
				`${delegate.id}|${rgbwOn.id}`,
				async (val: string | number | boolean): Promise<boolean> => {
					if (typeof val !== 'boolean') {
						return false;
					}

					await comp.set(val);

					return true;
				},
			);

			if (typeof comp.brightness !== 'undefined') {
				const brightness = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'brightness',
					rgbw.id,
				);

				if (brightness === null) {
					throw new DevicesShellyNgNotFoundException('Failed to load rgbw brightness channel property');
				}

				await this.setDefaultPropertyValue(device.id, brightness, clampNumber(comp.brightness, 0, 100));

				this.changeHandlers.set(`${delegate.id}|${comp.key}|brightness`, (val: CharacteristicValue): void => {
					this.handleNumericChange(
						comp.key,
						'brightness',
						brightness.id,
						val,
						(n) => this.handleChange(brightness, n, false),
						{ clamp: { min: 0, max: 100 } },
					);
				});

				this.setPropertiesHandlers.set(
					`${delegate.id}|${brightness.id}`,
					async (val: string | number | boolean): Promise<boolean> => {
						const n = coerceNumberSafe(val);

						if (n === null || Number.isNaN(n)) {
							this.logger.warn(
								`Dropping invalid numeric update for ${comp.key}.brightness -> ${String(val)} (property=${brightness.id})`,
							);

							return false;
						}

						await comp.set(true, Math.round(clampNumber(n, 0, 100)));

						return true;
					},
				);
			}

			if (typeof comp.rgb !== 'undefined') {
				const colorRed = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'rgb:red',
					rgbw.id,
				);
				const colorGreen = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'rgb:green',
					rgbw.id,
				);
				const colorBlue = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'rgb:blue',
					rgbw.id,
				);

				if (colorRed === null || colorGreen === null || colorBlue === null) {
					this.logger.warn(
						`RGB color properties not found for device=${device.id} rgbw=${comp.id}, skipping RGB color handling. Properties may not be created yet or device doesn't support RGB.`,
						{ resource: device.id },
					);
					// Continue without RGB color handling - some RGBW devices may only support white channel
				} else {
					await this.setDefaultPropertyValue(device.id, colorRed, clampNumber(comp.rgb[0], 0, 255));
					await this.setDefaultPropertyValue(device.id, colorGreen, clampNumber(comp.rgb[1], 0, 255));
					await this.setDefaultPropertyValue(device.id, colorBlue, clampNumber(comp.rgb[2], 0, 255));

					this.changeHandlers.set(`${delegate.id}|${comp.key}|rgb`, (val: CharacteristicValue): void => {
						this.handleNumericChange(
							comp.key,
							'rgb:red',
							colorRed.id,
							val[0],
							(n) => this.handleChange(colorRed, n, false),
							{ clamp: { min: 0, max: 255 } },
						);
						this.handleNumericChange(
							comp.key,
							'rgb:green',
							colorGreen.id,
							val[1],
							(n) => this.handleChange(colorGreen, n, false),
							{ clamp: { min: 0, max: 255 } },
						);
						this.handleNumericChange(
							comp.key,
							'rgb:blue',
							colorBlue.id,
							val[2],
							(n) => this.handleChange(colorBlue, n, false),
							{ clamp: { min: 0, max: 255 } },
						);
					});

					this.setPropertiesHandlers.set(
						`${delegate.id}|${colorRed.id}`,
						async (val: string | number | boolean): Promise<boolean> => {
							const n = coerceNumberSafe(val);

							if (n === null || Number.isNaN(n)) {
								this.logger.warn(
									`Dropping invalid numeric update for ${comp.key}.rgb:red -> ${String(val)} (property=${colorRed.id})`,
								);

								return false;
							}

							await comp.set(true, comp.brightness, [Math.round(clampNumber(n, 0, 255)), comp.rgb[1], comp.rgb[2]]);

							return true;
						},
					);

					this.setPropertiesHandlers.set(
						`${delegate.id}|${colorGreen.id}`,
						async (val: string | number | boolean): Promise<boolean> => {
							const n = coerceNumberSafe(val);

							if (n === null || Number.isNaN(n)) {
								this.logger.warn(
									`Dropping invalid numeric update for ${comp.key}.rgb:green -> ${String(val)} (property=${colorGreen.id})`,
								);

								return false;
							}

							await comp.set(true, comp.brightness, [comp.rgb[0], Math.round(clampNumber(n, 0, 255)), comp.rgb[2]]);

							return true;
						},
					);

					this.setPropertiesHandlers.set(
						`${delegate.id}|${colorBlue.id}`,
						async (val: string | number | boolean): Promise<boolean> => {
							const n = coerceNumberSafe(val);

							if (n === null || Number.isNaN(n)) {
								this.logger.warn(
									`Dropping invalid numeric update for ${comp.key}.rgb:blue -> ${String(val)} (property=${colorBlue.id})`,
								);

								return false;
							}

							await comp.set(true, comp.brightness, [comp.rgb[0], comp.rgb[1], Math.round(clampNumber(n, 0, 255))]);

							return true;
						},
					);
				}
			}

			if (typeof comp.white !== 'undefined') {
				const white = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'white',
					rgbw.id,
				);

				if (white === null) {
					throw new DevicesShellyNgNotFoundException('Failed to load rgbw white channel property');
				}

				await this.setDefaultPropertyValue(device.id, white, clampNumber(comp.white, 0, 255));

				this.changeHandlers.set(`${delegate.id}|${comp.key}|white`, (val: CharacteristicValue): void => {
					this.handleNumericChange(comp.key, 'white', white.id, val, (n) => this.handleChange(white, n, false), {
						clamp: { min: 0, max: 255 },
					});
				});

				this.setPropertiesHandlers.set(
					`${delegate.id}|${white.id}`,
					async (val: string | number | boolean): Promise<boolean> => {
						const n = coerceNumberSafe(val);

						if (n === null || Number.isNaN(n)) {
							this.logger.warn(
								`Dropping invalid numeric update for ${comp.key}.white -> ${String(val)} (property=${white.id})`,
							);

							return false;
						}

						await comp.set(true, Math.round(clampNumber(n, 0, 255)));

						return true;
					},
				);
			}

			this.setChannelsHandlers.set(`${delegate.id}|${rgbw.id}`, async (updates: BatchUpdate[]): Promise<boolean> => {
				const outputUpdate = updates.find((u) => u.property.identifier === 'output');
				const brightnessUpdate = updates.find((u) => u.property.identifier === 'brightness');
				const colorRedUpdate = updates.find((u) => u.property.identifier === 'rgb:red');
				const colorGreenUpdate = updates.find((u) => u.property.identifier === 'rgb:green');
				const colorBlueUpdate = updates.find((u) => u.property.identifier === 'rgb:blue');
				const whiteUpdate = updates.find((u) => u.property.identifier === 'white');

				// If brightness, color, or white is being set, default to turning on unless explicitly set to false
				const hasBrightnessOrColorUpdate =
					brightnessUpdate || colorRedUpdate || colorGreenUpdate || colorBlueUpdate || whiteUpdate;
				const outputValue = outputUpdate
					? coerceBooleanSafe(outputUpdate.val)
					: hasBrightnessOrColorUpdate
						? true
						: coerceBooleanSafe(comp.output);
				const brightnessValue = brightnessUpdate
					? coerceNumberSafe(brightnessUpdate.val)
					: coerceNumberSafe(comp.brightness);
				const colorRedValue = colorRedUpdate ? coerceNumberSafe(colorRedUpdate.val) : coerceNumberSafe(comp.rgb[0]);
				const colorGreenValue = colorGreenUpdate
					? coerceNumberSafe(colorGreenUpdate.val)
					: coerceNumberSafe(comp.rgb[1]);
				const colorBlueValue = colorBlueUpdate ? coerceNumberSafe(colorBlueUpdate.val) : coerceNumberSafe(comp.rgb[2]);
				const whiteValue = whiteUpdate ? coerceNumberSafe(whiteUpdate.val) : coerceNumberSafe(comp.white);

				if (
					outputValue === null ||
					typeof outputValue !== 'boolean' ||
					brightnessValue === null ||
					Number.isNaN(brightnessValue) ||
					colorRedValue === null ||
					Number.isNaN(colorRedValue) ||
					colorGreenValue === null ||
					Number.isNaN(colorGreenValue) ||
					colorBlueValue === null ||
					Number.isNaN(colorBlueValue) ||
					whiteValue === null ||
					Number.isNaN(whiteValue)
				) {
					this.logger.warn(`Dropping invalid batch update for ${comp.key} (channel=${rgbw.id})`);

					return false;
				}

				await comp.set(
					outputValue,
					Math.round(clampNumber(brightnessValue, 0, 100)),
					[
						Math.round(clampNumber(colorRedValue, 0, 255)),
						Math.round(clampNumber(colorGreenValue, 0, 255)),
						Math.round(clampNumber(colorBlueValue, 0, 255)),
					],
					Math.round(clampNumber(whiteValue, 0, 255)),
				);

				return true;
			});

			await this.wireElectricalChannels(delegate, device, comp);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.cct.values()) {
			const cct = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`cct:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (cct === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			const cctOn = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'output',
				cct.id,
			);

			if (cctOn === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load cct on channel property');
			}

			await this.setDefaultPropertyValue(device.id, cctOn, comp.output);

			this.changeHandlers.set(`${delegate.id}|${comp.key}|output`, (val: CharacteristicValue): void => {
				this.handleChange(cctOn, coerceBooleanSafe(val)).catch((err: Error): void => {
					this.logger.error(`Failed to set value for component=${comp.key} attribute=output and property=${cctOn.id}`, {
						resource: device.id,
						message: err.message,
						stack: err.stack,
					});
				});
			});

			this.setPropertiesHandlers.set(
				`${delegate.id}|${cctOn.id}`,
				async (val: string | number | boolean): Promise<boolean> => {
					if (typeof val !== 'boolean') {
						return false;
					}

					await comp.set(val);

					return true;
				},
			);

			if (typeof comp.brightness !== 'undefined') {
				const brightness = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'brightness',
					cct.id,
				);

				if (brightness === null) {
					throw new DevicesShellyNgNotFoundException('Failed to load cct brightness channel property');
				}

				await this.setDefaultPropertyValue(device.id, brightness, clampNumber(comp.brightness, 0, 100));

				this.changeHandlers.set(`${delegate.id}|${comp.key}|brightness`, (val: CharacteristicValue): void => {
					this.handleNumericChange(
						comp.key,
						'brightness',
						brightness.id,
						val,
						(n) => this.handleChange(brightness, n, false),
						{ clamp: { min: 0, max: 100 } },
					);
				});

				this.setPropertiesHandlers.set(
					`${delegate.id}|${brightness.id}`,
					async (val: string | number | boolean): Promise<boolean> => {
						const n = coerceNumberSafe(val);

						if (n === null || Number.isNaN(n)) {
							this.logger.warn(
								`Dropping invalid numeric update for ${comp.key}.brightness -> ${String(val)} (property=${brightness.id})`,
							);

							return false;
						}

						await comp.set(true, Math.round(clampNumber(n, 0, 100)));

						return true;
					},
				);
			}

			if (typeof comp.ct !== 'undefined') {
				const ct = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'temperature',
					cct.id,
				);

				if (ct === null) {
					throw new DevicesShellyNgNotFoundException('Failed to load cct ct channel property');
				}

				await this.setDefaultPropertyValue(device.id, ct, clampNumber(comp.ct, 2_700, 6_500));

				this.changeHandlers.set(`${delegate.id}|${comp.key}|ct`, (val: CharacteristicValue): void => {
					this.handleNumericChange(comp.key, 'ct', ct.id, val, (n) => this.handleChange(ct, n, false), {
						clamp: { min: 0, max: 100 },
					});
				});

				this.setPropertiesHandlers.set(
					`${delegate.id}|${ct.id}`,
					async (val: string | number | boolean): Promise<boolean> => {
						const n = coerceNumberSafe(val);

						if (n === null || Number.isNaN(n)) {
							this.logger.warn(
								`Dropping invalid numeric update for ${comp.key}.ct -> ${String(val)} (property=${ct.id})`,
							);

							return false;
						}

						await comp.set(true, Math.round(clampNumber(n, 2_700, 6_500)));

						return true;
					},
				);
			}

			this.setChannelsHandlers.set(`${delegate.id}|${cct.id}`, async (updates: BatchUpdate[]): Promise<boolean> => {
				const outputUpdate = updates.find((u) => u.property.identifier === 'output');
				const brightnessUpdate = updates.find((u) => u.property.identifier === 'brightness');
				const ctUpdate = updates.find((u) => u.property.identifier === 'temperature');

				// If brightness or color temperature is being set, default to turning on unless explicitly set to false
				const hasBrightnessOrCtUpdate = brightnessUpdate || ctUpdate;
				const outputValue = outputUpdate
					? coerceBooleanSafe(outputUpdate.val)
					: hasBrightnessOrCtUpdate
						? true
						: comp.output;
				const brightnessValue = brightnessUpdate ? coerceNumberSafe(brightnessUpdate.val) : comp.brightness;
				const ctValue = ctUpdate ? coerceNumberSafe(ctUpdate.val) : comp.ct;

				if (
					outputValue === null ||
					typeof outputValue !== 'boolean' ||
					brightnessValue === null ||
					Number.isNaN(brightnessValue) ||
					ctValue === null ||
					Number.isNaN(ctValue)
				) {
					this.logger.warn(`Dropping invalid batch update for ${comp.key} (channel=${cct.id})`);

					return false;
				}

				await comp.set(
					outputValue,
					Math.round(clampNumber(brightnessValue, 0, 100)),
					Math.round(clampNumber(ctValue, 2_700, 6_500)),
				);

				return true;
			});

			// CCT never reports `aenergy` (no energy metering on this component), so only
			// `apower` / `voltage` / `current` are ever wired here.
			await this.wireElectricalChannels(delegate, device, comp);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.humidity.values()) {
			const humidity = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`humidity:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (humidity === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			const relativeHumidity = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'rh',
				humidity.id,
			);

			if (relativeHumidity === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load humidity channel property');
			}

			await this.setDefaultPropertyValue(device.id, relativeHumidity, clampNumber(comp.rh, 0, 100));

			this.changeHandlers.set(`${delegate.id}|${comp.key}|rh`, (val: CharacteristicValue): void => {
				this.handleNumericChange(
					comp.key,
					'rh',
					relativeHumidity.id,
					val,
					(n) => this.handleChange(relativeHumidity, n, false),
					{ clamp: { min: 0, max: 100 } },
				);
			});
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.temperature.values()) {
			const temperature = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`temperature:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (temperature === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			const relativeTemperature = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				'tC',
				temperature.id,
			);

			if (relativeTemperature === null) {
				throw new DevicesShellyNgNotFoundException('Failed to load temperature channel property');
			}

			await this.setDefaultPropertyValue(device.id, relativeTemperature, comp.tC);

			this.changeHandlers.set(`${delegate.id}|${comp.key}|tC`, (val: CharacteristicValue): void => {
				this.handleNumericChange(comp.key, 'tC', relativeTemperature.id, val, (n) =>
					this.handleChange(relativeTemperature, n, false),
				);
			});
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.devPwr.values()) {
			const devicePower = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`devicePower:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (devicePower === null) {
				// Channel may not be created yet - this is expected during device initialization
				continue;
			}

			if (comp.battery) {
				const battery = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'battery',
					devicePower.id,
				);

				if (battery === null) {
					throw new DevicesShellyNgNotFoundException('Failed to load device power battery channel property');
				}

				await this.setDefaultPropertyValue(device.id, battery, clampNumber(comp.battery.percent, 0, 100));

				this.changeHandlers.set(`${delegate.id}|${comp.key}|battery.percent`, (val: CharacteristicValue): void => {
					this.handleNumericChange(
						comp.key,
						'battery.percent',
						battery.id,
						val,
						(n) => this.handleChange(battery, n, false),
						{ clamp: { min: 0, max: 100 } },
					);
				});
			}
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.pm1.values()) {
			await this.wireElectricalChannels(delegate, device, comp);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		// Pro EM / Pro 3EM / EM Gen3 / 3EM Gen3: one power channel per phase plus a total, and
		// (for 3EM-style devices) an `em1:{id}` per phase in parallel - see the `em` component
		// spec comment in devices-shelly-ng.constants.ts for why both shapes can coexist.
		for (const comp of delegate.em.values()) {
			const phases: {
				id: 'a' | 'b' | 'c';
				power: number | null;
				voltage: number | null;
				current: number | null;
				freq: number | null;
			}[] = [
				{ id: 'a', power: comp.a_act_power, voltage: comp.a_voltage, current: comp.a_current, freq: comp.a_freq },
				{ id: 'b', power: comp.b_act_power, voltage: comp.b_voltage, current: comp.b_current, freq: comp.b_freq },
				{ id: 'c', power: comp.c_act_power, voltage: comp.c_voltage, current: comp.c_current, freq: comp.c_freq },
			];

			for (const phase of phases) {
				const channelIdentifier = `power:${comp.id}:${phase.id}`;

				await this.wireMeterProperty(
					delegate,
					device,
					comp.key,
					channelIdentifier,
					`${phase.id}_act_power`,
					`${phase.id}_act_power`,
					phase.power,
					true,
				);
				await this.wireMeterProperty(
					delegate,
					device,
					comp.key,
					channelIdentifier,
					`${phase.id}_voltage`,
					`${phase.id}_voltage`,
					phase.voltage,
					true,
				);
				await this.wireMeterProperty(
					delegate,
					device,
					comp.key,
					channelIdentifier,
					`${phase.id}_current`,
					`${phase.id}_current`,
					phase.current,
					true,
				);
				await this.wireMeterProperty(
					delegate,
					device,
					comp.key,
					channelIdentifier,
					`${phase.id}_freq`,
					`${phase.id}_freq`,
					phase.freq,
					true,
				);
			}

			const totalChannelIdentifier = `power:${comp.id}:total`;

			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				totalChannelIdentifier,
				'total_act_power',
				'total_act_power',
				comp.total_act_power,
				true,
			);
			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				totalChannelIdentifier,
				'total_current',
				'total_current',
				comp.total_current,
				true,
			);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.emData.values()) {
			const phases: { id: 'a' | 'b' | 'c'; energy: number; returned: number }[] = [
				{ id: 'a', energy: comp.a_total_act_energy, returned: comp.a_total_act_ret_energy },
				{ id: 'b', energy: comp.b_total_act_energy, returned: comp.b_total_act_ret_energy },
				{ id: 'c', energy: comp.c_total_act_energy, returned: comp.c_total_act_ret_energy },
			];

			for (const phase of phases) {
				const channelIdentifier = `energy:${comp.id}:${phase.id}`;

				await this.wireMeterProperty(
					delegate,
					device,
					comp.key,
					channelIdentifier,
					`${phase.id}_total_act_energy`,
					`${phase.id}_total_act_energy`,
					phase.energy,
					false,
				);
				await this.wireMeterProperty(
					delegate,
					device,
					comp.key,
					channelIdentifier,
					`${phase.id}_total_act_ret_energy`,
					`${phase.id}_total_act_ret_energy`,
					phase.returned,
					false,
				);
			}

			const totalChannelIdentifier = `energy:${comp.id}:total`;

			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				totalChannelIdentifier,
				'total_act',
				'total_act',
				comp.total_act,
				false,
			);
			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				totalChannelIdentifier,
				'total_act_ret',
				'total_act_ret',
				comp.total_act_ret,
				false,
			);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		// Pro EM (monophase profile) / EM Gen3 / one `em1:{id}` per phase on 3EM-style devices.
		for (const comp of delegate.em1.values()) {
			const channelIdentifier = `power:${comp.id}`;

			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				channelIdentifier,
				'act_power',
				'act_power',
				comp.act_power,
				true,
			);
			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				channelIdentifier,
				'voltage',
				'voltage',
				comp.voltage,
				true,
			);
			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				channelIdentifier,
				'current',
				'current',
				comp.current,
				true,
			);
			await this.wireMeterProperty(delegate, device, comp.key, channelIdentifier, 'freq', 'freq', comp.freq, true);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		for (const comp of delegate.em1Data.values()) {
			const channelIdentifier = `energy:${comp.id}`;

			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				channelIdentifier,
				'total_act_energy',
				'total_act_energy',
				comp.total_act_energy,
				false,
			);
			await this.wireMeterProperty(
				delegate,
				device,
				comp.key,
				channelIdentifier,
				'total_act_ret_energy',
				'total_act_ret_energy',
				comp.total_act_ret_energy,
				false,
			);
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		// Wire inputs (button, binary_input, analog_input)
		for (const comp of delegate.inputs.values()) {
			const channel = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`input:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (channel === null) {
				continue;
			}

			if (channel.category === ChannelCategory.BUTTON) {
				const detectedProp = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'category',
					PropertyCategory.DETECTED,
					channel.id,
				);

				if (detectedProp) {
					await this.setDefaultPropertyValue(device.id, detectedProp, Boolean(comp.state));

					this.changeHandlers.set(`${delegate.id}|${comp.key}|state`, (val: CharacteristicValue): void => {
						if (typeof val === 'boolean') {
							this.handleChange(detectedProp, val, false).catch((err: Error): void => {
								this.logger.error(`Failed to update detected for ${detectedProp.id}: ${err.message}`);
							});
						}
					});
				}
			} else if (channel.category === ChannelCategory.BINARY_INPUT) {
				const stateProp = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'category',
					PropertyCategory.STATE,
					channel.id,
				);

				if (stateProp) {
					await this.setDefaultPropertyValue(device.id, stateProp, Boolean(comp.state));

					this.changeHandlers.set(`${delegate.id}|${comp.key}|state`, (val: CharacteristicValue): void => {
						if (typeof val === 'boolean') {
							this.handleChange(stateProp, val, false).catch((err: Error): void => {
								this.logger.error(`Failed to update state for ${stateProp.id}: ${err.message}`);
							});
						}
					});
				}
			} else if (channel.category === ChannelCategory.ANALOG_INPUT) {
				const valueProp = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'category',
					PropertyCategory.VALUE,
					channel.id,
				);

				if (valueProp) {
					const hasExtendedPercent = typeof comp.xpercent === 'number';
					const hasExtendedCount = typeof comp.counts?.xtotal === 'number';

					let initialVal: number;
					if (comp.counts !== undefined) {
						initialVal = hasExtendedCount ? comp.counts.xtotal : (comp.counts.total ?? 0);
					} else {
						initialVal = hasExtendedPercent ? comp.xpercent : (comp.percent ?? 0);
					}

					await this.setDefaultPropertyValue(device.id, valueProp, initialVal);

					const percentAttr = hasExtendedPercent ? 'xpercent' : 'percent';
					this.changeHandlers.set(`${delegate.id}|${comp.key}|${percentAttr}`, (val: CharacteristicValue): void => {
						const n = coerceNumberSafe(val);
						if (n !== null) {
							this.handleChange(valueProp, n, false).catch((err: Error): void => {
								this.logger.error(`Failed to update value for ${valueProp.id}: ${err.message}`);
							});
						}
					});

					const countAttr = hasExtendedCount ? 'counts.xtotal' : 'counts.total';
					this.changeHandlers.set(`${delegate.id}|${comp.key}|${countAttr}`, (val: CharacteristicValue): void => {
						const n = coerceNumberSafe(val);
						if (n !== null) {
							this.handleChange(valueProp, n, false).catch((err: Error): void => {
								this.logger.error(`Failed to update counts for ${valueProp.id}: ${err.message}`);
							});
						}
					});
				}
			}
		}

		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		await this.bindSampleSources(delegate, device);
		if (this.insertGeneration.get(shelly.id) !== generation) return delegate;

		const valueHandler = (
			compKey: string,
			attr: string,
			val: CharacteristicValue,
			origin: ShellyValueOrigin = 'notify',
		): void => {
			// Library value events lack raw provenance and may suppress equal reports or launder null.
			// Adopted sample leaves have exactly one path through reportSample/window admission.
			if (
				(this.sampleSources.get(delegate.id) ?? []).some(
					(source) => source.componentKey === compKey && source.attribute === attr,
				)
			)
				return;
			const handler = this.changeHandlers.get(`${delegate.id}|${compKey}|${attr}`);

			if (!handler) {
				return;
			}

			try {
				this.currentValueUpdateContext = { delegateId: delegate.id, deviceId: device.id, origin };
				handler(val);
			} catch (error) {
				const err = error as Error;

				this.logger.error(`Shelly handler error for component=${compKey} attribute=${attr}`, {
					resource: device.id,
					message: err.message,
					stack: err.stack,
				});
			} finally {
				this.currentValueUpdateContext = null;
			}
		};

		delegate.on('value', valueHandler);

		this.delegateValueHandlers.set(delegate.id, valueHandler);

		const connectionHandler = (state: boolean | null): void => {
			if (state !== true) {
				this.sampleGenerations.set(delegate.id, (this.sampleGenerations.get(delegate.id) ?? 0) + 1);
				for (const source of this.sampleSources.get(delegate.id) ?? []) {
					this.sampleSourcesRegistry?.revoke(source.property.id);
					void this.admitRawSample(source.property, null, {
						componentKey: source.componentKey,
						values: {},
						evidence: { sampledAt: new Date(), receivedAt: new Date(), observedAt: new Date(), provenance: 'live' },
					}).catch((error: Error) =>
						this.logger.error(
							`Failed to invalidate Shelly sample for property=${source.property.id}: ${error.message}`,
						),
					);
				}
			}

			const deviceDbId = this.delegateDeviceIds.get(delegate.id) ?? device.id;
			const wasConnected = this.delegateConnectedState.get(delegate.id) ?? false;

			if (state === true) {
				if (wasConnected) return;
				for (const source of this.sampleSources.get(delegate.id) ?? []) {
					if (
						hasQualifiedFloorSourceIdentity(source.channel.identifier) ||
						hasQualifiedRawVoltageIdentity(source.channel.identifier)
					)
						void this.sampleSourcesRegistry
							?.get(source.property.id)
							.catch((error: Error) =>
								this.logger.error(`Failed to activate Shelly sample source=${source.property.id}: ${error.message}`),
							);
				}

				this.delegateConnectedState.set(delegate.id, true);
				this.pollPlacementDiagnostics.observeDelegate({
					delegateId: delegate.id,
					sourceDeviceId: device.id,
					connected: true,
					generation,
				});

				// Cancel any pending disconnect grace timer — device reconnected in time
				const pendingTimer = this.disconnectTimers.get(deviceDbId);

				if (pendingTimer) {
					clearTimeout(pendingTimer);
					this.disconnectTimers.delete(deviceDbId);
				}

				const count = (this.connectedDelegatesPerDevice.get(deviceDbId) ?? 0) + 1;
				this.connectedDelegatesPerDevice.set(deviceDbId, count);

				this.deviceConnectivityService
					.setConnectionState(deviceDbId, { state: ConnectionState.CONNECTED })
					.catch((err: Error) => {
						this.logger.error(`Failed to set state=${ConnectionState.CONNECTED} for device=${delegate.id}`, {
							resource: deviceDbId,
							message: err.message,
							stack: err.stack,
						});
					});
			} else if (state === false) {
				if (!wasConnected) return;

				this.delegateConnectedState.set(delegate.id, false);
				this.pollPlacementDiagnostics.observeDelegate({
					delegateId: delegate.id,
					sourceDeviceId: device.id,
					connected: false,
					generation,
				});

				const count = Math.max(0, (this.connectedDelegatesPerDevice.get(deviceDbId) ?? 1) - 1);
				this.connectedDelegatesPerDevice.set(deviceDbId, count);

				if (count === 0) {
					// Delay marking as DISCONNECTED to avoid brief offline flicker
					// during normal reconnection cycles. If the device reconnects
					// within the grace period, the timer is cancelled above.
					if (!this.disconnectTimers.has(deviceDbId)) {
						const timer = setTimeout(() => {
							this.disconnectTimers.delete(deviceDbId);

							// Re-check: device may have reconnected via a different delegate
							if ((this.connectedDelegatesPerDevice.get(deviceDbId) ?? 0) > 0) {
								return;
							}

							this.deviceConnectivityService
								.setConnectionState(deviceDbId, { state: ConnectionState.DISCONNECTED })
								.catch((err: Error) => {
									this.logger.error(`Failed to set state=DISCONNECTED for device=${delegate.id}`, {
										resource: deviceDbId,
										message: err.message,
										stack: err.stack,
									});
								});
						}, DelegatesManagerService.DISCONNECT_GRACE_MS);

						this.disconnectTimers.set(deviceDbId, timer);
					}
				} else {
					this.logger.debug(`Device=${delegate.id} disconnected but ${count} other delegate(s) still connected`, {
						resource: deviceDbId,
					});
				}
			} else {
				// state === null → removing delegate
				// Cancel any pending disconnect grace timer — removal sets the
				// definitive state (UNKNOWN), a stale timer must not overwrite it.
				const removalTimer = this.disconnectTimers.get(deviceDbId);

				if (removalTimer) {
					clearTimeout(removalTimer);
					this.disconnectTimers.delete(deviceDbId);
				}

				const identifier = this.delegateToIdentifier.get(delegate.id);
				const siblingDelegates = identifier ? this.identifierToDelegates.get(identifier) : undefined;
				// The current delegate is still in the set at this point (removed later in performRemove)
				const otherDelegatesRemain = siblingDelegates ? siblingDelegates.size > 1 : false;
				// If other delegates still exist for this device, the device is still being
				// monitored (possibly reconnecting). Use DISCONNECTED, not UNKNOWN.
				const targetState = otherDelegatesRemain ? ConnectionState.DISCONNECTED : ConnectionState.UNKNOWN;

				if (wasConnected) {
					const count = Math.max(0, (this.connectedDelegatesPerDevice.get(deviceDbId) ?? 1) - 1);
					this.connectedDelegatesPerDevice.set(deviceDbId, count);

					if (count === 0) {
						this.deviceConnectivityService
							.setConnectionState(deviceDbId, { state: targetState })
							.catch((err: Error) => {
								this.logger.error(`Failed to set state=${targetState} for device=${delegate.id}`, {
									resource: deviceDbId,
									message: err.message,
									stack: err.stack,
								});
							});
					}
				} else if ((this.connectedDelegatesPerDevice.get(deviceDbId) ?? 0) === 0) {
					this.deviceConnectivityService.setConnectionState(deviceDbId, { state: targetState }).catch((err: Error) => {
						this.logger.error(`Failed to set state=${targetState} for device=${delegate.id}`, {
							resource: deviceDbId,
							message: err.message,
							stack: err.stack,
						});
					});
				}

				this.delegateConnectedState.delete(delegate.id);
			}
		};

		delegate.on('connected', connectionHandler);

		this.delegateConnectionHandlers.set(delegate.id, connectionHandler);

		const eventGeneration = (this.delegateEventGenerations.get(delegate.id) ?? 0) + 1;
		this.delegateEventGenerations.set(delegate.id, eventGeneration);

		const eventHandler = (params: unknown): void => {
			const previousPromise = this.delegateEventQueues.get(delegate.id) ?? Promise.resolve();
			const nextPromise = previousPromise
				.then(async () => {
					if (this.delegateEventGenerations.get(delegate.id) !== eventGeneration) {
						return;
					}

					await this.handleDeviceEvent(delegate, device, params, eventGeneration);
				})
				.catch((error) => {
					const err = error as Error;
					this.logger.error(`Shelly event error for device=${device.id}`, {
						resource: device.id,
						message: err.message,
						stack: err.stack,
					});
				})
				.finally(() => {
					if (this.delegateEventQueues.get(delegate.id) === nextPromise) {
						this.delegateEventQueues.delete(delegate.id);
					}
				});

			this.delegateEventQueues.set(delegate.id, nextPromise);
		};

		delegate.on('event', eventHandler);

		this.delegateEventHandlers.set(delegate.id, eventHandler);

		// Signal initial connection state based on the delegate's current state.
		// The guard inside connectionHandler prevents double-increment if the
		// library later fires a redundant 'connect' event.
		if (delegate.connected) {
			connectionHandler(true);
		}

		this.logger.log(`Attached Shelly device=${delegate.id}`, { resource: device.id });

		return delegate;
	}

	remove(deviceId: string): Promise<void> {
		return this.withDeviceLock(deviceId, () => this.performRemove(deviceId));
	}

	private async teardownDelegateEvents(delegate: ShellyDeviceDelegate): Promise<void> {
		const eventHandler = this.delegateEventHandlers.get(delegate.id);

		if (eventHandler) {
			delegate.off('event', eventHandler);
		}

		const pendingQueue = this.delegateEventQueues.get(delegate.id);

		this.delegateEventHandlers.delete(delegate.id);
		this.delegateEventQueues.delete(delegate.id);
		this.delegateEventGenerations.set(delegate.id, (this.delegateEventGenerations.get(delegate.id) ?? 0) + 1);

		if (pendingQueue !== undefined) {
			try {
				await pendingQueue;
			} catch (err) {
				this.logger.error(`Error while awaiting event queue teardown for delegate=${delegate.id}`, {
					message: (err as Error).message,
					stack: (err as Error).stack,
				});
			}
		}
	}

	private async unbindSamples(delegate: ShellyDeviceDelegate): Promise<void> {
		this.sampleGenerations.set(delegate.id, (this.sampleGenerations.get(delegate.id) ?? 0) + 1);
		const handler = this.sampleHandlers.get(delegate.id);
		if (handler) delegate.off('sample', handler);
		this.sampleHandlers.delete(delegate.id);
		delegate.setSampleComponentKeys([]);
		for (const source of this.sampleSources.get(delegate.id) ?? []) {
			const owner = this.delegateDeviceIds.get(delegate.id);
			if (owner) this.coverIssues.delete(`${owner}|${source.channel.id}`);
			this.sampleSourcesRegistry?.revoke(source.property.id);
			await this.admitRawSample(source.property, null, {
				componentKey: source.componentKey,
				values: {},
				evidence: { sampledAt: new Date(), receivedAt: new Date(), observedAt: new Date(), provenance: 'live' },
			}).catch((error: Error) =>
				this.logger.error(`Failed to invalidate Shelly sample for property=${source.property.id}: ${error.message}`),
			);
			this.sampleRevisions.delete(`${delegate.id}|${source.property.id}`);
		}
		this.sampleSources.delete(delegate.id);
		await Promise.allSettled([...(this.activeSamples.get(delegate.id) ?? [])]);
		this.activeSamples.delete(delegate.id);
	}

	private async bindSampleSources(delegate: ShellyDeviceDelegate, device: ShellyNgDeviceEntity): Promise<void> {
		const sources: {
			channel: ShellyNgChannelEntity;
			property: ShellyNgChannelPropertyEntity;
			componentKey: string;
			attribute: string;
			sourceLease?: ShellySampleSourceLease;
		}[] = [];
		for (const channel of await this.channelsService.findAll<ShellyNgChannelEntity>(
			device.id,
			DEVICES_SHELLY_NG_TYPE,
		)) {
			let componentKey: string;
			let attribute: string;
			if (/^temperature:\d+$/.test(channel.identifier)) {
				componentKey = channel.identifier;
				attribute = 'tC';
			} else if (
				hasQualifiedFloorSourceIdentity(channel.identifier) ||
				hasQualifiedRawVoltageIdentity(channel.identifier)
			) {
				componentKey = channel.identifier.split(':').slice(1, 3).join(':');
				attribute = hasQualifiedRawVoltageIdentity(channel.identifier)
					? 'voltage'
					: componentKey.startsWith('input:')
						? 'xpercent'
						: componentKey.startsWith('voltmeter:')
							? 'xvoltage'
							: 'tC';
			} else if (/^cover:\d+$/.test(channel.identifier)) {
				componentKey = channel.identifier;
				attribute = 'state';
			} else if (/^(switch|light):\d+$/.test(channel.identifier)) {
				componentKey = channel.identifier;
				attribute = 'output';
			} else continue;
			let property = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'identifier',
				attribute,
				channel.id,
			);
			if (!property && attribute === 'output')
				property = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'category',
					PropertyCategory.ON,
					channel.id,
				);
			if (property) {
				const sourceLease =
					hasQualifiedFloorSourceIdentity(channel.identifier) || hasQualifiedRawVoltageIdentity(channel.identifier)
						? await this.sampleSourcesRegistry?.get(property.id)
						: undefined;
				sources.push({ channel, property, componentKey, attribute, sourceLease: sourceLease ?? undefined });
			}
			if (/^cover:\d+$/.test(channel.identifier)) {
				const position = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'current_pos',
					channel.id,
				);
				if (position) sources.push({ channel, property: position, componentKey, attribute: 'current_pos' });
				const tilt = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'slat_pos',
					channel.id,
				);
				if (tilt) sources.push({ channel, property: tilt, componentKey, attribute: 'slat_pos' });
			}
			if (/^light:\d+$/.test(channel.identifier)) {
				const brightness = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'brightness',
					channel.id,
				);
				if (brightness) sources.push({ channel, property: brightness, componentKey, attribute: 'brightness' });
			}
		}
		this.sampleSources.set(delegate.id, sources);
		delegate.setSampleComponentKeys(sources.map((source) => source.componentKey));
		const handler = (sample: ShellyRawSample): void => {
			const generation = this.sampleGenerations.get(delegate.id) ?? 0;
			for (const source of sources.filter((item) => item.componentKey === sample.componentKey)) {
				const errors = sample.values.errors;
				const fault =
					Array.isArray(errors) &&
					errors.length > 0 &&
					(source.attribute !== 'output' || errors.includes('source_missing'));
				if (!Object.hasOwn(sample.values, source.attribute) && !fault && !/^cover:\d+$/.test(source.componentKey))
					continue;
				const key = `${delegate.id}|${source.property.id}`;
				const revision = (this.sampleRevisions.get(key) ?? 0) + 1;
				this.sampleRevisions.set(key, revision);
				const qualifiedIdentity =
					hasQualifiedFloorSourceIdentity(source.channel.identifier) ||
					hasQualifiedRawVoltageIdentity(source.channel.identifier);
				const sourceIsCurrent = (): boolean =>
					(this.sampleGenerations.get(delegate.id) ?? 0) === generation &&
					(sample.evidence.sourceIsCurrent?.() ?? sample.evidence.isCurrent?.() ?? true);
				const isCurrent = (): boolean => sourceIsCurrent() && this.sampleRevisions.get(key) === revision;
				const raw = sample.values[source.attribute];
				const cover = /^cover:\d+$/.test(source.componentKey)
					? nativeCoverStatus(sample.values, Number(source.componentKey.split(':')[1]))
					: null;
				if (/^cover:\d+$/.test(source.componentKey)) {
					const key = `${device.id}|${source.channel.id}`;
					if (cover) this.coverIssues.delete(key);
					else this.coverIssues.set(key, coverStatusReason(sample.values));
				}
				const value = /^cover:\d+$/.test(source.componentKey)
					? cover
						? source.attribute === 'state'
							? cover.state === 'open'
								? 'opened'
								: cover.state
							: source.attribute === 'slat_pos'
								? nativeCoverPercentage(source.property) &&
									typeof cover.slat_pos === 'number' &&
									Number.isFinite(cover.slat_pos) &&
									cover.slat_pos >= 0 &&
									cover.slat_pos <= 100
									? cover.slat_pos
									: null
								: cover.current_pos
						: null
					: !fault &&
						  (source.attribute === 'output'
								? typeof raw === 'boolean'
								: typeof raw === 'number' && Number.isFinite(raw))
						? raw
						: null;
				let lease: ShellySampleSourceLease | null | undefined;
				let sourceProof = false;
				const admit = (reported: unknown, report = sample): Promise<void> => {
					const sourceGuard = (): boolean =>
						sourceIsCurrent() &&
						(reported === null ||
							!qualifiedIdentity ||
							(sourceProof &&
								Boolean(lease && this.sampleSourcesRegistry?.isCurrent(lease, sample.evidence.observedAt))));
					return this.admitRawSample(source.property, reported, {
						...report,
						evidence: {
							...report.evidence,
							isCurrent: () => isCurrent() && sourceGuard(),
							sourceIsCurrent: sourceGuard,
						},
					});
				};
				const task = (async (): Promise<void> => {
					// Faults do not wait for configuration RPC or ordinary telemetry coalescing.
					if (value !== null && qualifiedIdentity) {
						lease = await this.sampleSourcesRegistry?.get(source.property.id);
						if (!isCurrent()) return;
						if (
							!lease ||
							lease.metadata.fingerprint !== source.channel.identifier.split(':').at(-1) ||
							lease.metadata.componentKey !== source.componentKey ||
							lease.metadata.deviceId !== device.id ||
							!this.sampleSourcesRegistry?.isCurrent(lease, sample.evidence.observedAt)
						) {
							await admit(null);
							return;
						}
						const current = await delegate.readNativeTemperatureIdentity(source.componentKey);
						if (!isCurrent()) return;
						const identity =
							current &&
							(hasQualifiedRawVoltageIdentity(source.channel.identifier)
								? nativeVoltmeterVoltageIdentity(
										source.componentKey,
										current.config,
										current.peripherals,
										device.canonicalMac,
									)
								: nativeTemperatureIdentity(source.componentKey, current.config, current.peripherals));
						if (
							!identity ||
							identity.channelIdentifier !== source.channel.identifier ||
							!this.sampleSourcesRegistry.isCurrent(lease, sample.evidence.observedAt)
						) {
							await admit(null);
							return;
						}
						sourceProof = true;
					}
					if (!isCurrent()) return;
					// Verified live ordinary reports may use capture time; probes retain invalid device-clock evidence.
					const evidence = sample.evidence;
					const observedAt = evidence.observedAt;
					const invalidDeviceClock =
						!Number.isFinite(evidence.sampledAt.getTime()) ||
						evidence.sampledAt.getTime() > evidence.receivedAt.getTime();
					const ordinarySample =
						!qualifiedIdentity &&
						invalidDeviceClock &&
						evidence.provenance === 'live' &&
						(evidence.sourceIsCurrent?.() ?? evidence.isCurrent?.()) === true &&
						sourceIsCurrent() &&
						observedAt instanceof Date &&
						Number.isFinite(observedAt.getTime()) &&
						observedAt.getTime() <= evidence.receivedAt.getTime()
							? { ...sample, evidence: { ...evidence, sampledAt: observedAt } }
							: sample;
					// Legacy dynamic channels remain displayable; only the address-bound probe source is control-eligible.
					const admitted =
						value !== null && /^temperature:1\d\d$/.test(source.channel.identifier)
							? { ...sample, evidence: { ...sample.evidence, provenance: 'cached' as const } }
							: ordinarySample;
					await admit(value, admitted);
				})();
				let active = this.activeSamples.get(delegate.id);
				if (!active) {
					active = new Set();
					this.activeSamples.set(delegate.id, active);
				}
				active.add(task);
				void task
					.catch((error: Error) => this.logger.error(`Shelly sample admission failed: ${error.message}`))
					.finally(() => active.delete(task));
			}
		};
		delegate.on('sample', handler);
		this.sampleHandlers.set(delegate.id, handler);
	}

	private async admitRawSample(
		property: ShellyNgChannelPropertyEntity,
		value: unknown,
		sample: ShellyRawSample,
	): Promise<void> {
		await this.channelsPropertiesService.reportSample(
			property.id,
			toInstance(UpdateShellyNgChannelPropertyDto, { type: DEVICES_SHELLY_NG_TYPE, value }),
			{
				...sample.evidence,
				...(property.category === PropertyCategory.TILT && property.identifier === 'slat_pos'
					? { semanticOrigin: 'native_cover_tilt_percentage' as const }
					: {}),
				...(property.category === PropertyCategory.STATUS &&
				/^cover:\d+$/.test(sample.componentKey) &&
				nativeCoverStatus(sample.values, Number(sample.componentKey.split(':')[1]))
					? {
							semanticOrigin: 'native_cover_status' as const,
							nativeCoverTagPresent:
								Object.hasOwn(sample.values, 'tag') &&
								(sample.values.tag === null || typeof sample.values.tag === 'string'),
						}
					: {}),
			},
		);
	}

	/**
	 * Select the MAC-matched guarded delegate and bind its session to the current device mapping and sample generation.
	 * Replacement delegates or restarted sample sources invalidate the captured lease.
	 */
	prepareGuardRpcSession(
		device: ShellyNgDeviceEntity,
		componentId: number,
		qualification: ShellyProtectiveQualification,
	): ShellyGuardRpcSession | null {
		const admission = this.captureGuardedSessionAdmission();
		if (!admission) return null;
		if (
			!device.identifier ||
			qualification.guardScript?.canonicalMac.toUpperCase() !== device.canonicalMac?.toUpperCase()
		)
			return null;
		for (const id of this.identifierToDelegates.get(device.identifier) ?? []) {
			const delegate = this.delegates.get(id);
			if (!delegate?.guardedTransportActive || this.delegateDeviceIds.get(id) !== device.id) continue;
			const generation = this.sampleGenerations.get(id) ?? 0;
			const lease = delegate.prepareGuardRpcSession(
				componentId,
				qualification,
				() =>
					admission.isCurrent() &&
					this.delegates.get(id) === delegate &&
					this.delegateDeviceIds.get(id) === device.id &&
					(this.sampleGenerations.get(id) ?? 0) === generation,
			);
			if (lease?.isCurrent()) return lease;
		}
		return null;
	}
	/** Publish the fence's live OFF evidence through normal sample admission only while its lease remains current. */
	async admitGuardFenceSample(
		property: ShellyNgChannelPropertyEntity,
		readback: ShellyGuardFenceReadback,
	): Promise<void> {
		if (!readback.isCurrent()) return;
		await this.channelsPropertiesService.reportSample(
			property.id,
			toInstance(UpdateShellyNgChannelPropertyDto, { type: DEVICES_SHELLY_NG_TYPE, value: false }),
			readback.evidence,
		);
	}

	/** Claim authorization belongs to dispatch; this path never uses the ordinary boolean setter. */
	async protectiveSwitch(
		deviceIdentifier: string,
		componentId: number,
		command: ShellyProtectiveCommand,
		timeoutMs: number,
		isAdmitted?: () => boolean,
	): Promise<ShellyProtectiveCommandResult> {
		// A release fences locally queued ON on every transport alias, even if OFF routes elsewhere.
		if (!command.on) {
			for (const id of this.identifierToDelegates.get(deviceIdentifier) ?? [])
				this.delegates.get(id)?.revokePendingProtectiveOn();
		}
		for (const id of this.identifierToDelegates.get(deviceIdentifier) ?? []) {
			const delegate = this.delegates.get(id);
			if (delegate?.rpcConnected) {
				if (command.on) {
					const deviceId = this.delegateDeviceIds.get(id);
					const device =
						deviceId && (await this.devicesService.findOne<ShellyNgDeviceEntity>(deviceId, DEVICES_SHELLY_NG_TYPE));
					if (!device?.enabled) return { outcome: 'refused', reasons: ['source_disabled_or_missing'] };
					if (this.delegates.get(id) !== delegate || this.delegateDeviceIds.get(id) !== deviceId)
						return { outcome: 'refused', reasons: ['source_generation_changed'] };
				}
				return delegate.protectiveSwitch(componentId, command, timeoutMs, isAdmitted);
			}
		}
		return { outcome: 'refused', reasons: ['source_unavailable'] };
	}

	private async performRemove(deviceId: string): Promise<void> {
		const delegate = this.delegates.get(deviceId);

		if (!delegate) {
			return;
		}

		await this.unbindSamples(delegate);
		const valueHandler = this.delegateValueHandlers.get(delegate.id);

		if (valueHandler) {
			delegate.off('value', valueHandler);
			this.delegateValueHandlers.delete(delegate.id);
		}

		this.delegatePollGenerations.set(deviceId, (this.delegatePollGenerations.get(deviceId) ?? 0) + 1);
		this.cancelPollWritesForDelegate(deviceId);
		this.cancelPendingWritesForDelegate(deviceId);

		await this.teardownDelegateEvents(delegate);
		await this.awaitActiveWritesForDelegate(deviceId);
		await this.awaitActivePollDrainsForDelegate(deviceId);

		const connectionHandler = this.delegateConnectionHandlers.get(delegate.id);

		if (connectionHandler) {
			connectionHandler(null);
		} else {
			const deviceDbId = this.delegateDeviceIds.get(deviceId) ?? deviceId;

			// Only update state if no other delegate is still connected
			if ((this.connectedDelegatesPerDevice.get(deviceDbId) ?? 0) === 0) {
				const identifier = this.delegateToIdentifier.get(deviceId);
				const siblingDelegates = identifier ? this.identifierToDelegates.get(identifier) : undefined;
				const otherDelegatesRemain = siblingDelegates ? siblingDelegates.size > 1 : false;
				const targetState = otherDelegatesRemain ? ConnectionState.DISCONNECTED : ConnectionState.UNKNOWN;

				void this.deviceConnectivityService
					.setConnectionState(deviceDbId, { state: targetState })
					.catch((err: Error): void => {
						this.logger.warn(`Failed to mark device=${delegate.id} as ${targetState} while removing delegate`, {
							resource: delegate.id,
							message: err.message,
							stack: err.stack,
						});
					});
			}
		}

		if (connectionHandler) {
			delegate.off('connected', connectionHandler);
			this.delegateConnectionHandlers.delete(delegate.id);
		}

		for (const key of Array.from(this.changeHandlers.keys())) {
			if (key.startsWith(`${deviceId}|`)) {
				this.changeHandlers.delete(key);
			}
		}

		// Clean up only this delegate's handlers (keyed by delegate.id, not device.identifier)
		for (const key of Array.from(this.setPropertiesHandlers.keys())) {
			if (key.startsWith(`${deviceId}|`)) {
				this.setPropertiesHandlers.delete(key);
			}
		}

		for (const key of Array.from(this.setChannelsHandlers.keys())) {
			if (key.startsWith(`${deviceId}|`)) {
				this.setChannelsHandlers.delete(key);
			}
		}

		// Remove from reverse identifier → delegates map
		const identifier = this.delegateToIdentifier.get(deviceId);
		if (identifier) {
			const delegateSet = this.identifierToDelegates.get(identifier);
			if (delegateSet) {
				delegateSet.delete(deviceId);
				if (delegateSet.size === 0) {
					this.identifierToDelegates.delete(identifier);

					// Clean up stale counter when last delegate for this device is removed
					const deviceDbId = this.delegateDeviceIds.get(deviceId);
					if (deviceDbId) {
						this.connectedDelegatesPerDevice.delete(deviceDbId);
					}
				}
			}
		}

		const ids = this.propertiesMap.get(deviceId);

		if (ids) {
			for (const pid of ids) {
				clearTimeout(this.pendingWrites.get(pid));

				this.pendingWrites.delete(pid);
			}

			this.propertiesMap.delete(deviceId);
		}

		this.delegateDeviceIds.delete(deviceId);
		this.delegateToIdentifier.delete(deviceId);
		this.pollPlacementDiagnostics.removeDelegate(deviceId);

		// Invalidate any in-progress insert so it bails out at its next check point.
		this.insertGeneration.delete(deviceId);

		this.delegatePendingWrites.delete(deviceId);
		this.delegateActiveWrites.delete(deviceId);
		this.delegatePollGenerations.delete(deviceId);
		this.delegatePollDeviceIds.delete(deviceId);
		this.delegates.delete(deviceId);

		this.logger.log(`Detached Shelly device=${deviceId}`, { resource: deviceId });
	}

	async requestSwitchRead(
		device: ShellyNgDeviceEntity,
		channel: ShellyNgChannelEntity,
		property: ShellyNgChannelPropertyEntity,
		componentId: number,
		dispatching: () => void,
	): Promise<boolean> {
		for (const id of this.identifierToDelegates.get(device.identifier) ?? []) {
			const delegate = this.delegates.get(id);
			const sources = this.sampleSources.get(id);
			if (
				!delegate ||
				this.delegateDeviceIds.get(id) !== device.id ||
				!sources?.some(
					(source) =>
						source.channel.id === channel.id &&
						source.property.id === property.id &&
						source.componentKey === channel.identifier &&
						source.attribute === 'output',
				)
			)
				continue;
			const generation = this.sampleGenerations.get(id);
			const revisionKey = `${id}|${property.id}`;
			const revision = this.sampleRevisions.get(revisionKey);
			const bound = () =>
				this.delegates.get(id) === delegate &&
				this.delegateDeviceIds.get(id) === device.id &&
				this.sampleSources.get(id) === sources &&
				this.sampleGenerations.get(id) === generation;
			if (
				await delegate.requestSwitchOutput(
					componentId,
					device.canonicalMac,
					dispatching,
					bound,
					() => this.sampleRevisions.get(revisionKey) === revision,
				)
			)
				return true;
		}
		return false;
	}

	captureThermostatSetupMetadata(device: ShellyNgDeviceEntity, componentId: number) {
		for (const id of this.identifierToDelegates.get(device.identifier) ?? []) {
			const delegate = this.delegates.get(id);
			if (this.delegateDeviceIds.get(id) !== device.id) continue;
			const snapshot = delegate?.captureThermostatSetupMetadata(componentId);
			if (snapshot?.isCurrent())
				return {
					...snapshot,
					isCurrent: () =>
						this.delegates.get(id) === delegate && this.delegateDeviceIds.get(id) === device.id && snapshot.isCurrent(),
				};
		}
		return null;
	}

	hasGuardedTransport(deviceIdentifier: string): boolean {
		return [...(this.identifierToDelegates.get(deviceIdentifier) ?? [])].some(
			(id) => this.delegates.get(id)?.guardedTransportActive === true,
		);
	}

	private readonly coverIssues = new Map<string, string>();
	async coverCommandReadiness(update: IDevicePropertyData): Promise<{ commandable: boolean; reasons: string[] }> {
		if (
			![PropertyCategory.COMMAND, PropertyCategory.POSITION, PropertyCategory.TILT].includes(update.property.category)
		)
			return { commandable: false, reasons: ['qualified_cover_position_or_tilt_adapter_unavailable'] };
		// Durable uncertainty survives faults and telemetry expiry. Expose its recovery
		// requirement independently of the fresh safe-condition checks performed by recovery.
		const canonicalMac = (update.device as ShellyNgDeviceEntity).canonicalMac;
		if (
			update.device.type === 'devices-shelly-ng' &&
			canonicalMac &&
			/^cover:\d+$/.test(update.channel.identifier ?? '') &&
			this.coverOrdering
		) {
			const componentId = Number(update.channel.identifier.split(':')[1]);
			for (const id of this.identifierToDelegates.get(update.device.identifier) ?? []) {
				const delegate = this.delegates.get(id);
				if (
					delegate?.covers.has(componentId) &&
					this.delegateDeviceIds.get(id) === update.device.id &&
					(await this.coverOrdering.blocked(`${canonicalMac.toUpperCase()}|cover:${componentId}`))
				)
					return { commandable: false, reasons: ['cover_ordering_unresolved_operator_recovery_required'] };
			}
		}
		const properties = await this.channelsPropertiesService.findAll<ShellyNgChannelPropertyEntity>(update.channel.id);
		const issue = this.coverIssues.get(`${update.device.id}|${update.channel.id}`);
		if (issue) return { commandable: false, reasons: [issue] };
		if (!configuredCoverType(properties)) return { commandable: false, reasons: ['cover_type_unconfigured'] };
		const status = properties.find((property) => property.category === PropertyCategory.STATUS);
		if (!status || this.coverValues?.readQualifiedSample(status, 300_000)?.nativeCoverTagPresent !== true)
			return { commandable: false, reasons: ['cover_action_tag_field_not_observed_in_qualified_status'] };

		for (const id of this.identifierToDelegates.get(update.device.identifier) ?? []) {
			const delegate = this.delegates.get(id);
			if (!delegate || this.delegateDeviceIds.get(id) !== update.device.id) continue;
			const componentId = Number(update.channel.identifier?.split(':')[1]);
			const component = delegate.covers.get(componentId);
			if (component && !nativeCoverStatus(component, componentId))
				return { commandable: false, reasons: [coverStatusReason(component as unknown as Record<string, unknown>)] };
		}
		const prepared = await this.prepareCoverAction(update);
		if (!prepared) return { commandable: false, reasons: ['qualified_cover_adapter_or_ordering_unavailable'] };
		prepared.dispose?.();
		return { commandable: true, reasons: [] };
	}
	/** Recovery observes an ordinary canonical motor through its current guarded provider only. */
	async captureCoverRecoveryTarget(update: IDevicePropertyData): Promise<CoverRecoveryTarget | null> {
		if (
			!this.coverValues ||
			!this.coverOrdering ||
			!this.coverRecoveryLane ||
			update.property.category !== PropertyCategory.COMMAND ||
			!/^cover:\d+$/.test(update.channel.identifier ?? '')
		)
			return null;
		const properties = await this.channelsPropertiesService.findAll<ShellyNgChannelPropertyEntity>(update.channel.id);
		const status = properties.find((property) => property.category === PropertyCategory.STATUS);
		const position = properties.find((property) => property.category === PropertyCategory.POSITION);
		if (
			!configuredCoverType(properties) ||
			status?.identifier !== 'state' ||
			status.dataType !== DataTypeType.ENUM ||
			position?.identifier !== 'current_pos' ||
			position.dataType !== DataTypeType.UCHAR ||
			JSON.stringify(position.format) !== '[0,100]' ||
			update.property.dataType !== DataTypeType.ENUM ||
			JSON.stringify(update.property.format) !== '["open","close","stop"]'
		)
			return null;
		const mac = (update.device as ShellyNgDeviceEntity).canonicalMac?.toUpperCase();
		if (!mac) return null;
		for (const id of this.identifierToDelegates.get(update.device.identifier) ?? []) {
			const delegate = this.delegates.get(id);
			if (!delegate || this.delegateDeviceIds.get(id) !== update.device.id) continue;
			const connection = delegate.captureCoverRecoveryConnection(update.channel.identifier, mac);
			if (!connection) continue;
			const generation = this.sampleGenerations.get(id) ?? 0;
			const mappings = () =>
				JSON.stringify(
					properties.map((property) => ({
						id: property.id,
						category: property.category,
						identifier: property.identifier,
						format: property.format,
						dataType: property.dataType,
						step: property.step,
						permissions: property.permissions,
						mapping: this.propertyMappingStorage.get(property.id),
					})),
				);
			const mapping = mappings();
			const isCurrent = () =>
				connection.isCurrent() &&
				this.delegates.get(id) === delegate &&
				this.delegateDeviceIds.get(id) === update.device.id &&
				(this.sampleGenerations.get(id) ?? 0) === generation &&
				mappings() === mapping;
			return {
				physicalIdentity: `${mac}|cover:${Number(update.channel.identifier.split(':')[1])}`,
				revision: JSON.stringify([id, connection.revision, generation, mapping]),
				isCurrent,
				retire: () => delegate.retireCoverSession(update.channel.identifier),
				begin: () => {
					if (!isCurrent()) throw new Error('Cover connection/mapping changed');
					return delegate.beginCoverRecoverySession(update.channel.identifier, mac, this.coverOrdering);
				},
			};
		}
		return null;
	}
	/** Exact calibrated native percentages, with the same motor ordering and observation authority as COMMAND. */
	async prepareCoverAction(update: IDevicePropertyData): Promise<PreparedCompositeDeviceBatch | null> {
		if (
			!this.coverValues ||
			!this.coverOrdering ||
			![PropertyCategory.COMMAND, PropertyCategory.POSITION, PropertyCategory.TILT].includes(
				update.property.category,
			) ||
			(update.property.category === PropertyCategory.COMMAND
				? !['open', 'close', 'stop'].includes(String(update.value))
				: typeof update.value !== 'number' ||
					!Number.isInteger(update.value) ||
					update.value < 0 ||
					update.value > 100) ||
			!/^cover:\d+$/.test(update.channel.identifier ?? '')
		)
			return null;
		const properties = await this.channelsPropertiesService.findAll<ShellyNgChannelPropertyEntity>(update.channel.id);
		const status = properties.find((property) => property.category === PropertyCategory.STATUS);
		const position = properties.find((property) => property.category === PropertyCategory.POSITION);
		const command = properties.find((property) => property.id === update.property.id);
		const tilt = properties.find(
			(property) => property.category === PropertyCategory.TILT && nativeCoverPercentage(property),
		);
		if (
			!configuredCoverType(properties) ||
			!status ||
			!position ||
			!command ||
			status.identifier !== 'state' ||
			status.dataType !== DataTypeType.ENUM ||
			position.identifier !== 'current_pos' ||
			position.dataType !== DataTypeType.UCHAR ||
			JSON.stringify(position.format) !== '[0,100]' ||
			(update.property.category === PropertyCategory.COMMAND
				? command.dataType !== DataTypeType.ENUM || JSON.stringify(command.format) !== '["open","close","stop"]'
				: command.dataType !== DataTypeType.UCHAR ||
					resolvePropertyUnit(command) !== '%' ||
					JSON.stringify(command.format) !== '[0,100]' ||
					(command.step != null && command.step !== 1) ||
					!command.permissions.includes(PermissionType.READ_WRITE) ||
					(update.property.category === PropertyCategory.POSITION
						? command.id !== position.id
						: command.id !== tilt?.id))
		)
			return null;
		if (this.coverValues.readQualifiedSample(status, 300_000)?.nativeCoverTagPresent !== true) return null;
		for (const id of this.identifierToDelegates.get(update.device.identifier) ?? []) {
			const delegate = this.delegates.get(id);
			if (!delegate || this.delegateDeviceIds.get(id) !== update.device.id) continue;
			const componentId = Number(update.channel.identifier.split(':')[1]);
			const component = delegate.covers.get(componentId);
			if (!nativeCoverStatus(component, componentId)) continue;
			const slat = (component as unknown as { slat_pos?: unknown }).slat_pos;
			if (
				update.property.category === PropertyCategory.TILT &&
				(typeof slat !== 'number' || !Number.isFinite(slat) || slat < 0 || slat > 100)
			)
				continue;
			const canonicalMac = (update.device as ShellyNgDeviceEntity).canonicalMac;
			if (!canonicalMac || (await this.coverOrdering.blocked(`${canonicalMac.toUpperCase()}|cover:${componentId}`)))
				continue;
			const recoveryLease = this.coverRecoveryLane?.prepare(
				`${canonicalMac.toUpperCase()}|cover:${Number(update.channel.identifier.split(':')[1])}`,
			);
			if (this.coverRecoveryLane && !recoveryLease) continue;
			const session = delegate.prepareCoverSession(update.channel.identifier, canonicalMac, this.coverOrdering);
			if (!session?.isReady()) {
				recoveryLease?.dispose();
				continue;
			}
			const generation = this.sampleGenerations.get(id) ?? 0;
			const mappings = () =>
				JSON.stringify(
					properties.map((property) => ({
						id: property.id,
						category: property.category,
						dataType: property.dataType,
						format: property.format,
						step: property.step,
						permissions: property.permissions,
						identifier: property.identifier,
						mapping: this.propertyMappingStorage.get(property.id),
					})),
				);
			const snapshot = mappings();
			let disposed = false;
			const sourceCurrent = () =>
				snapshot === mappings() &&
				this.delegates.get(id) === delegate &&
				this.delegateDeviceIds.get(id) === update.device.id &&
				(this.sampleGenerations.get(id) ?? 0) === generation &&
				delegate.guardedTransportActive &&
				update.device.enabled;
			const isCurrent = () => !disposed && sourceCurrent() && (!recoveryLease || recoveryLease.isCurrent());
			const action = {
				kind: 'cover_action' as const,
				effectScope: `shelly-ng:${canonicalMac.toUpperCase()}|cover:${componentId}`,
				commandPropertyId: command.id,
				status,
				position,
				...(update.property.category === PropertyCategory.TILT ? { tilt } : {}),
				effects: properties.filter((property) =>
					[PropertyCategory.POSITION, PropertyCategory.TILT].includes(property.category),
				),
			};
			return {
				updates: [update],
				coverAction: action,
				isCurrent,
				dispose: () => {
					disposed = true;
					recoveryLease?.dispose();
				},
				dispatch: async (guard, context?: CoverActionDispatchContext) => {
					if (!context || !guard() || !isCurrent()) return false;
					const current = () => isCurrent() && guard() && context.isCurrent();
					const leave = recoveryLease?.enter();
					try {
						return await session.dispatch(
							update.property.category === PropertyCategory.POSITION
								? { position: update.value as number }
								: update.property.category === PropertyCategory.TILT
									? { tilt: update.value as number }
									: (update.value as 'open' | 'close' | 'stop'),
							{ ...context, isCurrent: current },
							async (raw, observedAt, preflightState) => {
								if (!current()) return false;
								this.coverIssues.delete(`${update.device.id}|${update.channel.id}`);
								const acceptanceBoundary = this.coverValues.currentSampleGeneration();
								const sample = {
									componentKey: update.channel.identifier,
									values: raw as unknown as Record<string, unknown>,
									evidence: {
										sampledAt: observedAt,
										observedAt,
										receivedAt: new Date(),
										provenance: 'live' as const,
										isCurrent: current,
										sourceIsCurrent: sourceCurrent,
										commandObservation: context.observationToken,
									},
								};
								await this.admitRawSample(status, raw.state === 'open' ? 'opened' : raw.state, sample);
								await this.admitRawSample(position, raw.current_pos, sample);
								if (tilt)
									await this.admitRawSample(
										tilt,
										typeof raw.slat_pos === 'number' &&
											Number.isFinite(raw.slat_pos) &&
											raw.slat_pos >= 0 &&
											raw.slat_pos <= 100
											? raw.slat_pos
											: null,
										sample,
									);
								const statusSample = this.coverValues.readQualifiedSample(status, 30_000);
								const positionSample = this.coverValues.readQualifiedSample(position, 30_000);
								if (!current() || !statusSample || !positionSample) return false;
								return context.observe({
									state: raw.state,
									position: raw.current_pos,
									tag: raw.tag,
									observedAt,
									preflightState,
									acceptanceBoundary,
									statusAcceptance: statusSample.acceptanceGeneration,
									positionAcceptance: positionSample.acceptanceGeneration,
									tilt: raw.slat_pos ?? undefined,
									tiltAcceptance: tilt
										? this.coverValues.readQualifiedSample(tilt, 30_000)?.acceptanceGeneration
										: undefined,
								});
							},
							async (raw, observedAt) => {
								if (!current()) return;
								this.coverIssues.set(`${update.device.id}|${update.channel.id}`, coverStatusReason(raw));
								const sample = {
									componentKey: update.channel.identifier,
									values: raw,
									evidence: {
										observedAt,
										sampledAt: observedAt,
										receivedAt: new Date(),
										provenance: 'live' as const,
										isCurrent: current,
										sourceIsCurrent: sourceCurrent,
									},
								};
								await this.admitRawSample(status, null, sample);
								await this.admitRawSample(position, null, sample);
							},
						);
					} finally {
						leave?.();
					}
				},
			};
		}
		return null;
	}
	async prepareLightingCommand(
		device: ShellyNgDeviceEntity,
		componentKey: string,
		on: boolean,
		brightness?: number,
		properties: readonly ShellyNgChannelPropertyEntity[] = [],
	): Promise<{
		isCurrent(): boolean;
		dispatch(isAdmitted: () => boolean): Promise<boolean>;
	} | null> {
		const mappings = (): string =>
			JSON.stringify(properties.map((property) => this.propertyMappingStorage.get(property.id)));
		const mappingSnapshot = mappings();
		for (const property of properties) {
			const mapping = this.propertyMappingStorage.get(property.id);
			const value = property.identifier === 'output' ? on : brightness;
			if (mapping && this.applyTransformer(mapping, value, 'write') !== value) return null;
		}
		for (const id of this.identifierToDelegates.get(device.identifier) ?? []) {
			const delegate = this.delegates.get(id);
			if (!delegate || this.delegateDeviceIds.get(id) !== device.id) continue;
			const prepared = delegate.prepareLightingCommand(componentKey, on, brightness);
			if (!prepared) continue;
			const identifier = device.identifier;
			const isCurrent = (): boolean =>
				mappingSnapshot === mappings() &&
				device.enabled &&
				device.identifier === identifier &&
				this.delegates.get(id) === delegate &&
				this.delegateDeviceIds.get(id) === device.id &&
				prepared.isCurrent();
			const current = await this.devicesService.findOne<ShellyNgDeviceEntity>(device.id, DEVICES_SHELLY_NG_TYPE);
			if (!current?.enabled || current.identifier !== identifier || !isCurrent()) return null;
			return { isCurrent, dispatch: (isAdmitted) => prepared.dispatch(() => isCurrent() && isAdmitted()) };
		}
		return null;
	}

	async setChannelValue(
		device: ShellyNgDeviceEntity,
		channel: ShellyNgChannelEntity,
		updates: { property: ShellyNgChannelPropertyEntity; value: string | number | boolean }[],
	): Promise<boolean> {
		const handler = this.resolveChannelHandler(device.identifier, channel.id);

		if (!handler) {
			return Promise.reject(
				new DevicesShellyNgNotImplementedException('Multiple property writes are not supported by the component.'),
			);
		}

		// Apply transformers to all update values
		const transformedUpdates = updates.map((row): BatchUpdate => {
			const propertyMapping = this.propertyMappingStorage.get(row.property.id);
			let transformedValue = row.value;

			if (propertyMapping) {
				transformedValue = this.applyTransformer(propertyMapping, row.value, 'write') as string | number | boolean;

				this.logger.debug(`Applied transformer for property=${row.property.id}: ${row.value} -> ${transformedValue}`, {
					resource: device.id,
				});
			}

			return { property: row.property, val: transformedValue };
		});

		return handler(transformedUpdates);
	}

	async setPropertyValue(
		device: ShellyNgDeviceEntity,
		property: ShellyNgChannelPropertyEntity,
		value: string | number | boolean,
	): Promise<boolean> {
		const handler = this.resolvePropertyHandler(device.identifier, property.id);

		if (!handler) {
			this.logger.warn(
				`Trying to write to device=${device.identifier} to not writable property=${property.id} value=${value}`,
				{ resource: device.id },
			);

			return Promise.resolve(false);
		}

		// Apply transformer if mapping exists
		const propertyMapping = this.propertyMappingStorage.get(property.id);
		let transformedValue = value;

		if (propertyMapping) {
			transformedValue = this.applyTransformer(propertyMapping, value, 'write') as string | number | boolean;

			this.logger.debug(`Applied transformer for property=${property.id}: ${value} -> ${transformedValue}`, {
				resource: device.id,
			});
		}

		return handler(transformedValue);
	}

	/**
	 * Apply transformer to a value
	 */
	private applyTransformer(
		propertyMapping: import('../mappings/mapping.types').ResolvedProperty,
		value: unknown,
		direction: 'read' | 'write' = 'read',
	): unknown {
		let transformer: ITransformer | null = null;

		// Get transformer from named reference or inline transform
		if (propertyMapping.transformerName) {
			transformer = this.transformerRegistry.get(propertyMapping.transformerName);
		} else if (propertyMapping.inlineTransform) {
			transformer = createInlineTransformer(propertyMapping.inlineTransform);
		}

		if (!transformer) {
			return value;
		}

		// Check if transformer supports the requested direction
		if (direction === 'read' && !transformer.canRead()) {
			this.logger.warn(`Transformer does not support read operation for property mapping`);
			return value;
		}

		if (direction === 'write' && !transformer.canWrite()) {
			this.logger.warn(`Transformer does not support write operation for property mapping`);
			return value;
		}

		try {
			return direction === 'read' ? transformer.read(value) : transformer.write(value);
		} catch (error) {
			this.logger.warn(`Failed to apply transformer: ${error instanceof Error ? error.message : String(error)}`);
			return value;
		}
	}

	private async handleDeviceEvent(
		delegate: ShellyDeviceDelegate,
		device: ShellyNgDeviceEntity,
		params: unknown,
		generation: number,
	): Promise<void> {
		if (this.delegateEventGenerations.get(delegate.id) !== generation) {
			return;
		}

		if (typeof params !== 'object' || params === null) {
			return;
		}

		const eventPayload = params as Record<string, unknown>;
		const rawEvents = Array.isArray(eventPayload.events) ? eventPayload.events : [eventPayload];

		for (const rawItem of rawEvents) {
			if (this.delegateEventGenerations.get(delegate.id) !== generation) {
				return;
			}

			if (typeof rawItem !== 'object' || rawItem === null) {
				continue;
			}

			const item = rawItem as Record<string, unknown>;
			const rawEvent = typeof item.event === 'string' ? item.event : undefined;

			if (!rawEvent) {
				continue;
			}

			const mappedEvent = SHELLY_TO_PANEL_EVENT_MAP[rawEvent];

			if (!mappedEvent) {
				this.logger.debug(`Unknown Shelly event=${rawEvent} from device=${device.id}`);
				continue;
			}

			let channelIdentifier: string;
			if (typeof item.component === 'string' && item.component.length > 0) {
				channelIdentifier = item.component;
			} else if (typeof item.id === 'number' || typeof item.id === 'string') {
				channelIdentifier = `input:${item.id}`;
			} else {
				continue;
			}

			const channel = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				channelIdentifier,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (this.delegateEventGenerations.get(delegate.id) !== generation) {
				return;
			}

			if (!channel) {
				this.logger.debug(`No channel found for ${channelIdentifier} on device=${device.id}`);
				continue;
			}

			if (rawEvent === 'btn_down' || rawEvent === 'btn_up') {
				try {
					const detectedProp = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
						'category',
						PropertyCategory.DETECTED,
						channel.id,
					);

					if (this.delegateEventGenerations.get(delegate.id) !== generation) {
						return;
					}

					if (detectedProp) {
						await this.handleChange(detectedProp, rawEvent === 'btn_down', true);
					}
				} catch (err) {
					this.logger.error(
						`Failed to update DETECTED property for channel=${channel.id} on device=${device.id}: ${(err as Error).message}`,
					);
				}
			}

			if (this.delegateEventGenerations.get(delegate.id) !== generation) {
				return;
			}

			const eventProp = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
				'category',
				PropertyCategory.EVENT,
				channel.id,
			);

			if (this.delegateEventGenerations.get(delegate.id) !== generation) {
				return;
			}

			if (!eventProp) {
				this.logger.debug(`No EVENT property on channel=${channel.id} for device=${device.id}`);
				continue;
			}

			if (this.channelInputOccurrencesService) {
				const ts =
					typeof item.ts === 'number' ? item.ts : typeof eventPayload.ts === 'number' ? eventPayload.ts : undefined;
				const timestamp = ts !== undefined ? new Date(ts < 1e11 ? Math.round(ts * 1000) : Math.round(ts)) : new Date();

				const sourceOccurrenceId = `${channel.id}:${rawEvent}:${ts ?? timestamp.getTime()}`;

				try {
					if (this.delegateEventGenerations.get(delegate.id) !== generation) {
						return;
					}

					await this.channelInputOccurrencesService.publishOccurrence({
						deviceId: device.id,
						channelId: channel.id,
						propertyId: eventProp.id,
						event: mappedEvent,
						nativeEventType: rawEvent,
						sourceTimestamp: timestamp.toISOString(),
						sourceOccurrenceId,
					});
				} catch (err) {
					this.logger.error(
						`Failed to publish occurrence for channel=${channel.id} on device=${device.id}: ${(err as Error).message}`,
					);
				}
			}
		}
	}

	private async handleChange(
		property: ShellyNgChannelPropertyEntity,
		value: string | number | boolean,
		immediately = true,
		delegateId?: string,
	): Promise<void> {
		const context = this.currentValueUpdateContext;
		const effectiveDelegateId = delegateId ?? context?.delegateId;
		if (context !== null) {
			this.commandLatencyTraceCollector.recordProviderReceipt(property.id, value, context.origin, {
				delegateId: context.delegateId,
				deviceId: context.deviceId,
			});
		}

		if (context?.origin === 'poll') {
			this.commandLatencyTraceCollector.recordPollActivity(property.id, 'poll-coalescer-admission', {
				delegateId: context.delegateId,
				deviceId: context.deviceId,
			});
			this.schedulePollWrite(context, property, value);

			return;
		}

		if (immediately) {
			this.cancelScheduledWrite(property.id);
			this.cancelPollWrite(property.id);

			if (effectiveDelegateId) {
				let active = this.delegateActiveWrites.get(effectiveDelegateId);

				if (!active) {
					active = new Set();
					this.delegateActiveWrites.set(effectiveDelegateId, active);
				}

				const writePromise = (async (): Promise<void> => {
					await this.writeValueToProperty(property, value);
				})();

				void writePromise.catch(() => {});

				active.add(writePromise);

				try {
					await writePromise;
				} finally {
					const currentActive = this.delegateActiveWrites.get(effectiveDelegateId);

					if (currentActive) {
						currentActive.delete(writePromise);

						if (currentActive.size === 0) {
							this.delegateActiveWrites.delete(effectiveDelegateId);
						}
					}
				}
			} else {
				await this.writeValueToProperty(property, value);
			}
		} else {
			this.scheduleWrite(property, value, effectiveDelegateId);
		}
	}

	private async setDefaultPropertyValue(
		deviceId: string,
		property: ShellyNgChannelPropertyEntity,
		value: string | number | boolean | null,
	): Promise<void> {
		try {
			await this.writeValueToProperty(property, value);
		} catch (error) {
			// Property may have been deleted by a concurrent createOrUpdate cleanup.
			// This is expected during rapid mDNS attach/detach cycles — log and continue.
			this.logger.warn(`Skipping default value write for property=${property.id} (entity may have been removed)`, {
				resource: deviceId,
				message: (error as Error).message,
			});

			return;
		}

		let set = this.propertiesMap.get(deviceId);

		if (!set) {
			this.propertiesMap.set(deviceId, (set = new Set()));
		}

		set.add(property.id);
	}

	/**
	 * Wires the `power:{id}` / `energy:{id}` channels for any component that exposes
	 * `apower` / `voltage` / `current` / `aenergy` (switch, PM1, cover, light, RGB, RGBW,
	 * CCT). Writes the initial value and registers a live-update handler for each
	 * attribute the component actually reports.
	 *
	 * A missing channel or property is always treated as a provisioning race (channel not
	 * created yet) and skipped with a comment rather than thrown — never crash delegate
	 * wiring over it. `energy:{id}` is checked first, matching what the switch block has
	 * always done; the order has no behavioural effect since the two channels are
	 * independent.
	 */
	private async wireElectricalChannels(
		delegate: ShellyDeviceDelegate,
		device: ShellyNgDeviceEntity,
		comp: ElectricalComponent,
	): Promise<void> {
		if (typeof comp.aenergy !== 'undefined') {
			const electricalEnergy = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`energy:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (electricalEnergy === null) {
				// Channel may not be created yet - this is expected during device initialization
				// Continue without energy monitoring rather than failing
			} else {
				const consumption = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
					'identifier',
					'aenergy',
					electricalEnergy.id,
				);

				if (consumption === null) {
					// Property may not be created yet - this is expected during device initialization
				} else {
					await this.setDefaultPropertyValue(device.id, consumption, toEnergy(comp.aenergy));

					// Registered on the flattened leaf key, not the bare `aenergy` object key: the
					// library emits `aenergy` as `{ total, by_minute, minute_ts }`, and
					// coerceNumberSafe now (correctly) rejects that instead of coercing it to 0.
					this.changeHandlers.set(`${delegate.id}|${comp.key}|aenergy.total`, (val: CharacteristicValue): void => {
						this.handleNumericChange(comp.key, 'aenergy.total', consumption.id, val, (n) =>
							this.handleChange(consumption, toEnergy(n), false),
						);
					});
				}
			}
		}

		if (
			typeof comp.apower !== 'undefined' ||
			typeof comp.voltage !== 'undefined' ||
			typeof comp.current !== 'undefined'
		) {
			const electricalPower = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
				'identifier',
				`power:${comp.id}`,
				device.id,
				DEVICES_SHELLY_NG_TYPE,
			);

			if (electricalPower === null) {
				// Channel may not be created yet - this is expected during device initialization
				// Continue without power monitoring rather than failing
			} else {
				// apower / voltage / current are resolved and registered independently: the
				// library declares all three as independently optional (each "shown if
				// applicable"), so a component may report only some of them. A missing
				// property is always a provisioning race, never a reason to skip the others.
				if (typeof comp.apower !== 'undefined') {
					const power = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
						'identifier',
						'apower',
						electricalPower.id,
					);

					if (power === null) {
						// Property may not be created yet - this is expected during device initialization
					} else {
						await this.setDefaultPropertyValue(device.id, power, Math.max(0, comp.apower));

						this.changeHandlers.set(`${delegate.id}|${comp.key}|apower`, (val: CharacteristicValue): void => {
							this.handleNumericChange(comp.key, 'apower', power.id, val, (n) =>
								this.handleChange(power, Math.max(0, n), false),
							);
						});
					}
				}

				if (typeof comp.voltage !== 'undefined') {
					const voltage = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
						'identifier',
						'voltage',
						electricalPower.id,
					);

					if (voltage === null) {
						// Property may not be created yet - this is expected during device initialization
					} else {
						await this.setDefaultPropertyValue(device.id, voltage, comp.voltage);

						this.changeHandlers.set(`${delegate.id}|${comp.key}|voltage`, (val: CharacteristicValue): void => {
							this.handleNumericChange(comp.key, 'voltage', voltage.id, val, (n) =>
								this.handleChange(voltage, n, false),
							);
						});
					}
				}

				if (typeof comp.current !== 'undefined') {
					const current = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
						'identifier',
						'current',
						electricalPower.id,
					);

					if (current === null) {
						// Property may not be created yet - this is expected during device initialization
					} else {
						await this.setDefaultPropertyValue(device.id, current, comp.current);

						this.changeHandlers.set(`${delegate.id}|${comp.key}|current`, (val: CharacteristicValue): void => {
							this.handleNumericChange(comp.key, 'current', current.id, val, (n) =>
								this.handleChange(current, n, false),
							);
						});
					}
				}
			}
		}
	}

	/**
	 * Wires one energy-meter reading: resolves `${channelIdentifier}` → `${propertyIdentifier}`,
	 * writes the component's current value as a baseline, then registers a change handler keyed
	 * on `${delegate.id}|${compKey}|${attr}`.
	 *
	 * `value === undefined` means the reading does not apply to this component (e.g. EM1's
	 * `freq` is only reported "if applicable") and is skipped entirely - no lookup, no handler.
	 * `value === null` means the reading currently has no data (e.g. a meter phase whose CT
	 * clamp is not connected) - the channel/property may still exist (`ensureMeterChannel` only
	 * skips a channel when its *required* reading is absent), so the handler is still
	 * registered with `allowNull: true` to keep dropping future `null` updates silently, but no
	 * baseline value is written now.
	 */
	private async wireMeterProperty(
		delegate: ShellyDeviceDelegate,
		device: ShellyNgDeviceEntity,
		compKey: string,
		channelIdentifier: string,
		attr: string,
		propertyIdentifier: string,
		value: number | null | undefined,
		allowNull: boolean,
	): Promise<void> {
		if (typeof value === 'undefined') {
			return;
		}

		const channel = await this.channelsService.findOneBy<ShellyNgChannelEntity>(
			'identifier',
			channelIdentifier,
			device.id,
			DEVICES_SHELLY_NG_TYPE,
		);

		if (channel === null) {
			// Channel may not be created yet, or ensureMeterChannel skipped it entirely because
			// its required reading was absent (e.g. every phase of this meter is disconnected).
			return;
		}

		const property = await this.channelsPropertiesService.findOneBy<ShellyNgChannelPropertyEntity>(
			'identifier',
			propertyIdentifier,
			channel.id,
		);

		if (property === null) {
			// Property may not be created yet - this is expected during device initialization
			return;
		}

		if (value !== null) {
			await this.setDefaultPropertyValue(device.id, property, value);
		}

		this.changeHandlers.set(`${delegate.id}|${compKey}|${attr}`, (val: CharacteristicValue): void => {
			this.handleNumericChange(compKey, attr, property.id, val, (n) => this.handleChange(property, n, false), {
				allowNull,
			});
		});
	}

	private determineCategory(delegate: ShellyDeviceDelegate): DeviceCategory {
		// Prefer the descriptor's canonical first category. The component-based heuristic
		// below misclassified some sensor-only devices (e.g. Shelly PM Mini Gen3, whose
		// only relevant component is `pm1:0`) as GENERIC when the lib didn't expose the
		// expected component shape — descriptor-first is the source of truth.
		if (delegate.descriptor && delegate.descriptor.categories.length > 0) {
			return delegate.descriptor.categories[0];
		}

		// Fallback for the rare case a delegate is built without a matched descriptor
		// (the constructor throws in that case today, but keep the heuristic for safety).
		if (delegate.covers.size > 0) {
			return DeviceCategory.WINDOW_COVERING;
		} else if (delegate.lights.size > 0 || delegate.rgb.size > 0 || delegate.rgbw.size > 0 || delegate.cct.size > 0) {
			return DeviceCategory.LIGHTING;
		} else if (delegate.switches.size > 0) {
			return DeviceCategory.SWITCHER;
		} else if (
			delegate.inputs.size > 0 ||
			delegate.temperature.size > 0 ||
			delegate.humidity.size > 0 ||
			delegate.pm1.size > 0
		) {
			return DeviceCategory.SENSOR;
		}

		return DeviceCategory.GENERIC;
	}

	private handleNumericChange(
		compKey: string,
		attr: string,
		propertyId: string,
		val: unknown,
		write: (n: number) => Promise<void>,
		opts?: CoerceNumberOpts,
	): void {
		// A meter reports `null` for a phase whose CT clamp is not connected (e.g. EM/EM1
		// `*_act_power`). Callers opt in with `allowNull` so that expected case is dropped
		// silently, the same way `ensureMeterChannel` skips an absent phase at provisioning -
		// it must not be logged as an invalid update, nor written as a bogus 0.
		if (val === null && opts?.allowNull) {
			return;
		}

		const n = coerceNumberSafe(val, opts);

		if (n === null || Number.isNaN(n)) {
			this.logger.warn(
				`Dropping invalid numeric update for ${compKey}.${attr} -> ${safeToString(val)} (property=${propertyId})`,
			);

			return;
		}

		void write(n).catch((err: Error) => {
			// Note: We don't have direct device.id access here in this private helper method
			this.logger.error(`Failed to set value for component=${compKey} attribute=${attr} property=${propertyId}`, {
				message: err.message,
				stack: err.stack,
			});
		});
	}

	private scheduleWrite(
		property: ShellyNgChannelPropertyEntity,
		value: string | number | boolean,
		delegateId?: string,
	): void {
		const existing = this.pendingWrites.get(property.id);

		if (existing) {
			clearTimeout(existing);

			for (const set of this.delegatePendingWrites.values()) {
				set.delete(property.id);
			}
		}

		if (delegateId) {
			let set = this.delegatePendingWrites.get(delegateId);

			if (!set) {
				set = new Set();
				this.delegatePendingWrites.set(delegateId, set);
			}

			set.add(property.id);
		}

		const t = setTimeout(() => {
			const current = this.pendingWrites.get(property.id);

			if (current) {
				clearTimeout(current);

				this.pendingWrites.delete(property.id);
			}

			if (delegateId) {
				const set = this.delegatePendingWrites.get(delegateId);

				if (set) {
					set.delete(property.id);

					if (set.size === 0) {
						this.delegatePendingWrites.delete(delegateId);
					}
				}

				if (!this.delegates.has(delegateId)) {
					return;
				}
			}

			const writePromise = (async (): Promise<void> => {
				try {
					await this.writeValueToProperty(property, value);
				} catch (err) {
					this.logger.error(
						`Failed to process scheduled write of value=${safeToString(value)} to property=${property.id}`,
						{ message: (err as Error).message, stack: (err as Error).stack },
					);
				}
			})();

			if (delegateId) {
				let active = this.delegateActiveWrites.get(delegateId);

				if (!active) {
					active = new Set();
					this.delegateActiveWrites.set(delegateId, active);
				}

				active.add(writePromise);

				void writePromise.finally(() => {
					const currentActive = this.delegateActiveWrites.get(delegateId);

					if (currentActive) {
						currentActive.delete(writePromise);

						if (currentActive.size === 0) {
							this.delegateActiveWrites.delete(delegateId);
						}
					}
				});
			}
		}, 250);

		this.pendingWrites.set(property.id, t);
	}

	private schedulePollWrite(
		context: ValueUpdateContext,
		property: ShellyNgChannelPropertyEntity,
		value: string | number | boolean,
	): void {
		let tracked = this.delegatePollDeviceIds.get(context.delegateId);

		if (!tracked) {
			tracked = new Set();
			this.delegatePollDeviceIds.set(context.delegateId, tracked);
		}

		tracked.add(context.deviceId);

		let bucket = this.pendingPollWrites.get(context.deviceId);

		if (!bucket) {
			const values = new Map<string, PollWrite>();
			const timer = setTimeout(() => {
				void this.flushPollWrites(context.deviceId);
			}, 250);

			bucket = { timer, values };
			this.pendingPollWrites.set(context.deviceId, bucket);
		}

		bucket.values.set(property.id, {
			delegateId: context.delegateId,
			delegateGeneration: this.delegatePollGenerations.get(context.delegateId) ?? 0,
			property,
			value,
		});
	}

	private async flushPollWrites(deviceId: string): Promise<void> {
		const bucket = this.pendingPollWrites.get(deviceId);

		if (!bucket) {
			return;
		}

		this.pendingPollWrites.delete(deviceId);
		clearTimeout(bucket.timer);
		let activeBuckets = this.activePollWrites.get(deviceId);

		if (activeBuckets === undefined) {
			activeBuckets = new Set();
			this.activePollWrites.set(deviceId, activeBuckets);
		}

		activeBuckets.add(bucket);

		const drainPromise = (async (): Promise<void> => {
			try {
				for (const [propertyId, pending] of [...bucket.values.entries()]) {
					// A notify-origin confirmation may arrive while an earlier property in this drain awaits
					// persistence. It must be able to remove a later stale poll candidate before it starts.
					if (bucket.values.get(propertyId) !== pending) {
						continue;
					}

					if (
						!this.delegates.has(pending.delegateId) ||
						(this.delegatePollGenerations.get(pending.delegateId) ?? 0) !== pending.delegateGeneration
					) {
						continue;
					}

					try {
						this.commandLatencyTraceCollector.recordPollActivity(pending.property.id, 'poll-drain', {
							delegateId: pending.delegateId,
							deviceId,
						});
						await this.writeValueToProperty(pending.property, pending.value);
					} catch (error) {
						const err = error as Error;

						this.logger.error(
							`Failed to process poll write of value=${safeToString(pending.value)} to property=${pending.property.id}`,
							{ message: err.message, stack: err.stack },
						);
					}
				}
			} finally {
				activeBuckets.delete(bucket);

				if (activeBuckets.size === 0 && this.activePollWrites.get(deviceId) === activeBuckets) {
					this.activePollWrites.delete(deviceId);
				}
			}
		})();

		void drainPromise.catch(() => {});

		let drains = this.activePollDrainPromises.get(deviceId);

		if (!drains) {
			drains = new Set();
			this.activePollDrainPromises.set(deviceId, drains);
		}

		drains.add(drainPromise);

		try {
			await drainPromise;
		} finally {
			const currentDrains = this.activePollDrainPromises.get(deviceId);

			if (currentDrains) {
				currentDrains.delete(drainPromise);

				if (currentDrains.size === 0) {
					this.activePollDrainPromises.delete(deviceId);
				}
			}
		}
	}

	private cancelScheduledWrite(propertyId: string): void {
		const timer = this.pendingWrites.get(propertyId);

		if (timer) {
			clearTimeout(timer);
			this.pendingWrites.delete(propertyId);
		}

		for (const [delegateId, set] of this.delegatePendingWrites.entries()) {
			set.delete(propertyId);

			if (set.size === 0) {
				this.delegatePendingWrites.delete(delegateId);
			}
		}
	}

	private cancelPendingWritesForDelegate(delegateId: string): void {
		const pendingPropertyIds = this.delegatePendingWrites.get(delegateId);

		if (pendingPropertyIds) {
			for (const propertyId of pendingPropertyIds) {
				const timer = this.pendingWrites.get(propertyId);

				if (timer) {
					clearTimeout(timer);
					this.pendingWrites.delete(propertyId);
				}
			}

			this.delegatePendingWrites.delete(delegateId);
		}
	}

	private async awaitActiveWritesForDelegate(delegateId: string): Promise<void> {
		while (true) {
			const activeWrites = this.delegateActiveWrites.get(delegateId);

			if (!activeWrites || activeWrites.size === 0) {
				break;
			}

			const toAwait = Array.from(activeWrites);
			await Promise.allSettled(toAwait);

			for (const p of toAwait) {
				activeWrites.delete(p);
			}
		}

		this.delegateActiveWrites.delete(delegateId);
	}

	private async awaitAllActiveWrites(): Promise<void> {
		while (true) {
			const allPromises: Promise<void>[] = [];

			for (const activeWrites of this.delegateActiveWrites.values()) {
				allPromises.push(...activeWrites);
			}

			if (allPromises.length === 0) {
				break;
			}

			await Promise.allSettled(allPromises);

			for (const activeWrites of this.delegateActiveWrites.values()) {
				for (const p of allPromises) {
					activeWrites.delete(p);
				}
			}
		}

		this.delegateActiveWrites.clear();
	}

	private async awaitActivePollDrainsForDelegate(delegateId: string): Promise<void> {
		const deviceDbId = this.delegateDeviceIds.get(delegateId);
		const relevantDeviceIds = new Set<string>([delegateId]);

		if (deviceDbId) {
			relevantDeviceIds.add(deviceDbId);
		}

		const trackedPollDeviceIds = this.delegatePollDeviceIds.get(delegateId);

		if (trackedPollDeviceIds) {
			for (const devId of trackedPollDeviceIds) {
				relevantDeviceIds.add(devId);
			}
		}

		for (const [devId, buckets] of this.activePollWrites.entries()) {
			for (const bucket of buckets) {
				for (const pending of bucket.values.values()) {
					if (pending.delegateId === delegateId) {
						relevantDeviceIds.add(devId);
					}
				}
			}
		}

		while (true) {
			const promises: Promise<void>[] = [];

			for (const devId of relevantDeviceIds) {
				const drains = this.activePollDrainPromises.get(devId);

				if (drains && drains.size > 0) {
					promises.push(...drains);
				}
			}

			if (promises.length === 0) {
				break;
			}

			await Promise.allSettled(promises);

			for (const devId of relevantDeviceIds) {
				const drains = this.activePollDrainPromises.get(devId);

				if (drains) {
					for (const p of promises) {
						drains.delete(p);
					}
				}
			}
		}
	}

	private async awaitAllActivePollDrains(): Promise<void> {
		while (true) {
			const allPromises: Promise<void>[] = [];

			for (const drains of this.activePollDrainPromises.values()) {
				allPromises.push(...drains);
			}

			if (allPromises.length === 0) {
				break;
			}

			await Promise.allSettled(allPromises);

			for (const drains of this.activePollDrainPromises.values()) {
				for (const p of allPromises) {
					drains.delete(p);
				}
			}
		}
	}

	private cancelPollWrite(propertyId: string): void {
		for (const [deviceId, bucket] of this.pendingPollWrites.entries()) {
			bucket.values.delete(propertyId);

			if (bucket.values.size === 0) {
				clearTimeout(bucket.timer);
				this.pendingPollWrites.delete(deviceId);
			}
		}

		for (const buckets of this.activePollWrites.values()) {
			for (const bucket of buckets) {
				bucket.values.delete(propertyId);
			}
		}
	}

	private cancelPollWritesForDelegate(delegateId: string): void {
		for (const [deviceId, bucket] of this.pendingPollWrites.entries()) {
			for (const [propertyId, pending] of bucket.values.entries()) {
				if (pending.delegateId === delegateId) {
					bucket.values.delete(propertyId);
				}
			}

			if (bucket.values.size === 0) {
				clearTimeout(bucket.timer);
				this.pendingPollWrites.delete(deviceId);
			}
		}

		for (const buckets of this.activePollWrites.values()) {
			for (const bucket of buckets) {
				for (const [propertyId, pending] of bucket.values.entries()) {
					if (pending.delegateId === delegateId) {
						bucket.values.delete(propertyId);
					}
				}
			}
		}
	}

	private clearPollWrites(): void {
		for (const bucket of this.pendingPollWrites.values()) {
			clearTimeout(bucket.timer);
		}

		this.pendingPollWrites.clear();

		for (const buckets of this.activePollWrites.values()) {
			for (const bucket of buckets) {
				bucket.values.clear();
			}
		}

		this.activePollWrites.clear();
	}

	private async writeValueToProperty(
		property: ShellyNgChannelPropertyEntity,
		value: string | number | boolean,
	): Promise<ShellyNgChannelPropertyEntity> {
		return await this.channelsPropertiesService.update(
			property.id,
			toInstance(UpdateShellyNgChannelPropertyDto, {
				type: DEVICES_SHELLY_NG_TYPE,
				value,
			}),
		);
	}

	/**
	 * Resolve a property handler by device identifier.
	 * Handlers are keyed by delegate.id, but callers only have device.identifier.
	 * Prefers handlers from connected delegates; falls back to any available handler.
	 */
	private resolvePropertyHandler(
		deviceIdentifier: string,
		propertyId: string,
	): ((val: string | number | boolean) => Promise<boolean>) | undefined {
		const delegateIds = this.identifierToDelegates.get(deviceIdentifier);

		if (!delegateIds) return undefined;

		let fallback: ((val: string | number | boolean) => Promise<boolean>) | undefined;

		for (const delegateId of delegateIds) {
			const handler = this.setPropertiesHandlers.get(`${delegateId}|${propertyId}`);

			if (!handler) continue;

			if (this.delegateConnectedState.get(delegateId)) return handler;

			fallback ??= handler;
		}

		return fallback;
	}

	/**
	 * Resolve a channel handler by device identifier.
	 * Prefers handlers from connected delegates; falls back to any available handler.
	 */
	private resolveChannelHandler(
		deviceIdentifier: string,
		channelId: string,
	): ((updates: BatchUpdate[]) => Promise<boolean>) | undefined {
		const delegateIds = this.identifierToDelegates.get(deviceIdentifier);

		if (!delegateIds) return undefined;

		let fallback: ((updates: BatchUpdate[]) => Promise<boolean>) | undefined;

		for (const delegateId of delegateIds) {
			const handler = this.setChannelsHandlers.get(`${delegateId}|${channelId}`);

			if (!handler) continue;

			if (this.delegateConnectedState.get(delegateId)) return handler;

			fallback ??= handler;
		}

		return fallback;
	}

	async detach(): Promise<void> {
		this.revokeGuardedSessionAdmission();
		// Remove event listeners from all delegates without triggering connection
		// state updates. During a service restart, the UNKNOWN state set by
		// performRemove() would race with the CONNECTED state from the new
		// connections — the async UNKNOWN call often wins and leaves devices
		// stuck in UNKNOWN even though they are actually connected.
		const teardownPromises: Promise<void>[] = [];

		for (const [, delegate] of this.delegates.entries()) {
			teardownPromises.push(this.unbindSamples(delegate));
			const valueHandler = this.delegateValueHandlers.get(delegate.id);
			const connectionHandler = this.delegateConnectionHandlers.get(delegate.id);

			if (valueHandler) {
				delegate.off('value', valueHandler);
			}

			if (connectionHandler) {
				delegate.off('connected', connectionHandler);
			}

			teardownPromises.push(this.teardownDelegateEvents(delegate));
		}

		for (const pendingWrite of this.pendingWrites.values()) {
			clearTimeout(pendingWrite);
		}

		this.pendingWrites.clear();
		this.delegatePendingWrites.clear();

		for (const bucket of this.pendingPollWrites.values()) {
			clearTimeout(bucket.timer);
		}

		this.pendingPollWrites.clear();

		for (const buckets of this.activePollWrites.values()) {
			for (const bucket of buckets) {
				bucket.values.clear();
			}
		}

		await Promise.all(teardownPromises);
		await this.awaitAllActiveWrites();
		await this.awaitAllActivePollDrains();

		this.activePollWrites.clear();
		this.activePollDrainPromises.clear();
		this.delegatePollDeviceIds.clear();

		this.delegates.clear();
		this.delegateValueHandlers.clear();
		this.delegateConnectionHandlers.clear();
		this.delegateEventHandlers.clear();
		this.delegateEventQueues.clear();
		this.delegateEventGenerations.clear();
		this.delegateDeviceIds.clear();
		this.changeHandlers.clear();
		this.setPropertiesHandlers.clear();
		this.setChannelsHandlers.clear();
		this.propertiesMap.clear();
		this.delegatePollGenerations.clear();
		this.currentValueUpdateContext = null;
		this.deviceLocks.clear();
		this.canonicalMacLocks.clear();
		this.connectedDelegatesPerDevice.clear();

		for (const timer of this.disconnectTimers.values()) {
			clearTimeout(timer);
		}

		this.disconnectTimers.clear();
		this.delegateToIdentifier.clear();
		this.identifierToDelegates.clear();
		this.delegateConnectedState.clear();
		this.insertGeneration.clear();
	}

	async destroy(): Promise<void> {
		await this.detach();
	}

	/**
	 * Health-check all delegates. Pings connected delegates concurrently
	 * (up to CONCURRENCY at a time) and force-reconnects any that fail
	 * to respond within the timeout.
	 */
	async checkHealth(pingTimeoutMs: number = 5_000): Promise<void> {
		const CONCURRENCY = 10;
		const STALE_DISCONNECT_MS = 2 * 60 * 1000; // 2 minutes
		const tasks: Array<() => Promise<void>> = [];

		for (const [id, delegate] of this.delegates.entries()) {
			if (!delegate.connected) {
				// If the delegate thinks it's disconnected but the underlying
				// RPC handler still reports connected, the socket may be stuck.
				if (delegate.rpcConnected) {
					this.logger.warn(
						`Device=${id} delegate is disconnected but RPC handler reports connected, forcing reconnect`,
					);
					delegate.forceReconnect();
				} else if (delegate.disconnectedAt !== null && Date.now() - delegate.disconnectedAt > STALE_DISCONNECT_MS) {
					// Library's auto-reconnect should have recovered by now.
					// Force a reconnect to reset backoff and try again.
					this.logger.warn(
						`Device=${id} has been disconnected for ${Math.round((Date.now() - delegate.disconnectedAt) / 1000)}s, forcing reconnect`,
					);
					delegate.forceReconnect();
				}

				continue;
			}

			tasks.push(async () => {
				const alive = await delegate.ping(pingTimeoutMs);

				if (!alive && delegate.connected) {
					this.logger.warn(`Device=${id} failed health check (ping timeout), forcing reconnect`);
					delegate.forceReconnect();
				}
			});
		}

		// Process pings in batches to avoid flooding the network
		for (let i = 0; i < tasks.length; i += CONCURRENCY) {
			await Promise.all(tasks.slice(i, i + CONCURRENCY).map((fn) => fn()));
		}
	}

	/** Returns a stable snapshot used by the service-owned staggered poll scheduler. */
	getConnectedDelegateIds(): string[] {
		return Array.from(this.delegates.entries())
			.filter(([, delegate]) => delegate.connected)
			.map(([id]) => id)
			.sort();
	}

	/** Invalidates outstanding poll responses and drains during service lifecycle changes. */
	invalidateStatusPolls(): void {
		for (const delegateId of this.delegates.keys()) {
			this.delegatePollGenerations.set(delegateId, (this.delegatePollGenerations.get(delegateId) ?? 0) + 1);
		}

		this.clearPollWrites();
	}

	/**
	 * Polls one delegate while fencing a late response after detach/reinsert.  Scheduling is
	 * deliberately kept in ShellyNgService so config reload and service lifecycle own its timers.
	 */
	async pollDevice(deviceId: string, timeoutMs: number = 10_000): Promise<void> {
		const delegate = this.delegates.get(deviceId);

		if (!delegate || !delegate.connected) {
			return;
		}

		const generation = this.delegatePollGenerations.get(deviceId) ?? 0;
		// The scheduler is keyed by the library's delegate ID, while the scoped collector configuration
		// is keyed by the canonical backend device entity ID used by source-property resolution.
		// Resolve it once so a detach during the RPC cannot split the start and completion correlations.
		const traceDeviceId = this.delegateDeviceIds.get(deviceId) ?? deviceId;
		this.commandLatencyTraceCollector.recordPollRpc(traceDeviceId, 'poll-rpc-start', { timeoutMs });
		let ok: boolean;
		try {
			ok = await delegate.pollStatus(
				timeoutMs,
				() =>
					this.delegates.get(deviceId) === delegate &&
					delegate.connected &&
					this.delegatePollGenerations.get(deviceId) === generation,
			);
		} catch (error) {
			this.commandLatencyTraceCollector.recordPollRpc(traceDeviceId, 'poll-rpc-complete', {
				ok: false,
				error: error instanceof Error ? error.message : 'unknown failure',
			});
			throw error;
		}
		this.commandLatencyTraceCollector.recordPollRpc(traceDeviceId, 'poll-rpc-complete', { ok });

		if (!ok && this.delegates.get(deviceId) === delegate && this.delegatePollGenerations.get(deviceId) === generation) {
			this.logger.warn(`Status poll failed for device=${deviceId}`);
		}
	}

	/**
	 * Compatibility helper for callers outside the fixed scheduler.  The service scheduler uses
	 * pollDevice() directly to retain fixed slots and skip rather than queue missed work.
	 */
	async pollAllDevices(timeoutMs: number = 10_000): Promise<void> {
		const CONCURRENCY = 10;
		const tasks = this.getConnectedDelegateIds().map((id) => () => this.pollDevice(id, timeoutMs));

		for (let i = 0; i < tasks.length; i += CONCURRENCY) {
			await Promise.all(tasks.slice(i, i + CONCURRENCY).map((fn) => fn()));
		}
	}

	/**
	 * Serialize the find-or-create path by canonical MAC.
	 * If canonicalMac is null (unavailable), the function runs unserialized
	 * — the per-device lock still provides safety for same-shelly.id calls.
	 */
	private async withCanonicalMacLock<T>(canonicalMac: string | null, fn: () => Promise<T>): Promise<T> {
		if (!canonicalMac) {
			return fn();
		}

		const pending = this.canonicalMacLocks.get(canonicalMac) ?? Promise.resolve();

		let resolveLock!: () => void;
		const lock = new Promise<void>((r) => {
			resolveLock = r;
		});
		this.canonicalMacLocks.set(canonicalMac, lock);

		await pending.catch(() => {});

		try {
			return await fn();
		} finally {
			resolveLock();

			if (this.canonicalMacLocks.get(canonicalMac) === lock) {
				this.canonicalMacLocks.delete(canonicalMac);
			}
		}
	}

	/**
	 * Serialize async operations per device. Ensures that for any given device,
	 * insert and remove operations run sequentially — even when mDNS fires
	 * rapid attach/detach events.
	 */
	private async withDeviceLock<T>(deviceId: string, fn: () => Promise<T>): Promise<T> {
		const pending = this.deviceLocks.get(deviceId) ?? Promise.resolve();

		let resolveLock!: () => void;
		const lock = new Promise<void>((r) => {
			resolveLock = r;
		});
		this.deviceLocks.set(deviceId, lock);

		// Wait for any previous operation on this device to finish
		await pending.catch(() => {});

		try {
			return await fn();
		} finally {
			resolveLock();

			if (this.deviceLocks.get(deviceId) === lock) {
				this.deviceLocks.delete(deviceId);
			}
		}
	}
}
