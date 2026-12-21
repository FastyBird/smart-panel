import { AsyncLocalStorage } from 'node:async_hooks';
import { EntityManager } from 'typeorm';

import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { toInstance } from '../../../common/utils/transform.utils';
import { IDevicePropertyData } from '../../../modules/devices/platforms/device.platform';
import { snapshotCreation } from '../../../modules/devices/services/creation-capture';
import { PlatformRegistryService } from '../../../modules/devices/services/platform.registry.service';
import { PropertyCommandDispatchService } from '../../../modules/devices/services/property-command-dispatch.service';
import { DEFAULT_TTL_SPACE_COMMAND, IntentTargetStatus, IntentType } from '../../../modules/intents/intents.constants';
import { IntentTarget, IntentTargetResult } from '../../../modules/intents/models/intent.model';
import { IntentTimeseriesService } from '../../../modules/intents/services/intent-timeseries.service';
import { IntentsService } from '../../../modules/intents/services/intents.service';
import { SpacesService } from '../../../modules/spaces/services/spaces.service';
import { SPACES_MODULE_NAME } from '../../../modules/spaces/spaces.constants';
import { ClimateIntentDto } from '../dto/climate-intent.dto';
import { ClimateStateDataModel } from '../models/spaces-response.model';
import {
	ClimateIntentType,
	ClimateMode,
	ClimateRole,
	EventType,
	SETPOINT_DELTA_STEPS,
} from '../spaces-home-control.constants';
import { IntentSpecLoaderService } from '../spec';
import { SetpointReading, alignSetpoint, clampSetpoint, getAgreedSetpoint } from '../utils/setpoint.utils';

import { ClimateState, PrimaryClimateDevice, SpaceClimateStateService } from './space-climate-state.service';
import { SpaceContextSnapshotService } from './space-context-snapshot.service';
import { IntentExecutionResult, SpaceIntentBaseService } from './space-intent-base.service';
import { SpaceUndoHistoryService } from './space-undo-history.service';

// Re-export types for backwards compatibility
export { ClimateState, PrimaryClimateDevice } from './space-climate-state.service';

/** Internal activity dispatch context; no HTTP or Swagger authority fields. */
export interface ClimateAutomationIntentContext {
	readonly targets: readonly PrimaryClimateDevice[];
	readonly isCurrent: () => boolean;
	readonly virtualTargetIds?: readonly string[];
	readonly installVirtual?: () => Promise<number>;
	readonly numericDelta?: number;
	readonly numericDeltaMode?: ClimateMode.HEAT | ClimateMode.COOL;
}

/**
 * Result of a climate intent execution.
 */
export interface ClimateIntentResult extends IntentExecutionResult {
	mode: ClimateMode;
	heatingSetpoint: number | null;
	coolingSetpoint: number | null;
}

/** Current room targets a delta moves away from. */
interface SetpointOrigin {
	readonly heating: number | null;
	readonly cooling: number | null;
}

interface DeviceSetpointCommandResult {
	readonly success: boolean;
	readonly heatingSetpoint: number | null;
	readonly coolingSetpoint: number | null;
}

/**
 * Service handling all climate-related intent operations.
 * Manages multi-device climate control, mode switching, and setpoint adjustments.
 */
@Injectable()
export class ClimateIntentService extends SpaceIntentBaseService {
	private readonly automationContext = new AsyncLocalStorage<ClimateAutomationIntentContext>();

	planAutomationTargets(spaceId: string, manager?: EntityManager): Promise<PrimaryClimateDevice[]> {
		return this.climateStateService.getPrimaryClimateDevicesInSpace(spaceId, manager);
	}
	private readonly logger = createExtensionLogger(SPACES_MODULE_NAME, 'ClimateIntentService');

	constructor(
		private readonly spacesService: SpacesService,
		private readonly platformRegistryService: PlatformRegistryService,
		private readonly propertyCommandDispatchService: PropertyCommandDispatchService,
		private readonly climateStateService: SpaceClimateStateService,
		private readonly contextSnapshotService: SpaceContextSnapshotService,
		private readonly undoHistoryService: SpaceUndoHistoryService,
		private readonly intentTimeseriesService: IntentTimeseriesService,
		private readonly eventEmitter: EventEmitter2,
		private readonly intentSpecLoaderService: IntentSpecLoaderService,
		private readonly intentsService: IntentsService,
	) {
		super();
	}

	/**
	 * Get the current climate state for a space.
	 * Delegates to SpaceClimateStateService.
	 */
	async getClimateState(spaceId: string): Promise<ClimateState | null> {
		return this.climateStateService.getClimateState(spaceId);
	}

	/**
	 * Execute a climate intent for the space.
	 * Supports multi-device control based on mode and roles.
	 * Returns null if space doesn't exist (controller should throw 404).
	 */
	async executeClimateIntent(
		spaceId: string,
		intent: ClimateIntentDto,
		automation?: ClimateAutomationIntentContext,
	): Promise<ClimateIntentResult | null> {
		if (automation) {
			const ownedIntent = snapshotCreation(intent);
			const allTargets = snapshotCreation(automation.targets);
			const virtualIds = new Set(automation.virtualTargetIds ?? []);
			const install = automation.installVirtual;
			const current = automation.isCurrent;
			const context = Object.freeze({
				targets: allTargets.filter((target) => !virtualIds.has(target.device.id)),
				isCurrent: current,
				numericDelta: automation.numericDelta,
				numericDeltaMode: automation.numericDeltaMode,
			});
			if (!current())
				return {
					success: false,
					affectedDevices: 0,
					failedDevices: allTargets.length,
					skippedOfflineDevices: 0,
					mode: ClimateMode.OFF,
					heatingSetpoint: null,
					coolingSetpoint: null,
				};
			const installed = install ? await install() : 0;
			const result = context.targets.length
				? await this.automationContext.run(context, () => this.executeClimateIntent(spaceId, ownedIntent))
				: {
						success: true,
						affectedDevices: 0,
						failedDevices: 0,
						skippedOfflineDevices: 0,
						mode: ClimateMode.OFF,
						heatingSetpoint: null,
						coolingSetpoint: null,
					};
			return result ? { ...result, affectedDevices: result.affectedDevices + installed } : result;
		}
		const privateContext = this.automationContext.getStore();
		const defaultResult: ClimateIntentResult = {
			success: false,
			affectedDevices: 0,
			failedDevices: 0,
			skippedOfflineDevices: 0,
			mode: ClimateMode.OFF,
			heatingSetpoint: null,
			coolingSetpoint: null,
		};

		if (privateContext && !privateContext.isCurrent()) return defaultResult;

		// Verify space exists - return null for controller to throw 404
		const space = await this.spacesService.findOne(spaceId);

		if (!space) {
			this.logger.warn(`Space not found id=${spaceId}`);

			return null;
		}

		// Get current climate state
		const climateState = await this.climateStateService.getClimateState(spaceId);

		if (!climateState || !climateState.hasClimate) {
			this.logger.debug(`No climate devices in space id=${spaceId}`);

			return { ...defaultResult, success: true };
		}

		// Get primary devices
		const allPrimaryDevices = privateContext
			? [...privateContext.targets]
			: await this.climateStateService.getPrimaryClimateDevicesInSpace(spaceId);

		if (allPrimaryDevices.length === 0) {
			this.logger.debug(`No controllable climate devices in space id=${spaceId}`);

			return { ...defaultResult, success: true };
		}

		// Filter out offline devices
		const { online: primaryDevices, offlineIds } = this.filterOfflineClimateDevices(allPrimaryDevices);

		if (offlineIds.length > 0) {
			this.logger.debug(`Skipping ${offlineIds.length} offline climate device(s) in space id=${spaceId}`);
		}

		// If all devices are offline, return early with appropriate result
		if (primaryDevices.length === 0 && offlineIds.length > 0) {
			this.logger.warn(`All ${offlineIds.length} climate device(s) are offline in space id=${spaceId}`);

			return {
				...defaultResult,
				skippedOfflineDevices: offlineIds.length,
				offlineDeviceIds: offlineIds,
			};
		}

		// Build targets for intent (all climate devices including offline for tracking)
		const targets = this.buildClimateTargets(allPrimaryDevices);

		// Create intent before executing (emits Intent.Created event)
		const intentRecord = this.intentsService.createIntent({
			type: this.mapClimateIntentType(intent.type),
			context: {
				origin: 'panel.spaces',
				spaceId,
			},
			targets,
			value: this.buildClimateIntentValue(intent),
			ttlMs: this.getClimateIntentTtlMs(primaryDevices),
		});

		// Capture snapshot for undo BEFORE executing the climate intent
		await this.captureUndoSnapshot(spaceId, intent, primaryDevices);

		// Handle different intent types
		let result: ClimateIntentResult;
		const targetResults: IntentTargetResult[] = [];

		// Add SKIPPED results for offline devices
		for (const deviceId of offlineIds) {
			targetResults.push({
				deviceId,
				status: IntentTargetStatus.SKIPPED,
				error: 'Device offline',
			});
		}

		switch (intent.type) {
			case ClimateIntentType.SET_MODE:
				result = await this.executeSetModeIntent(spaceId, primaryDevices, intent, climateState, targetResults);
				break;

			case ClimateIntentType.SETPOINT_SET:
				result = await this.executeSetpointSetIntent(spaceId, primaryDevices, intent, climateState, targetResults);
				break;

			case ClimateIntentType.SETPOINT_DELTA:
				result = await this.executeSetpointDeltaIntent(spaceId, primaryDevices, intent, climateState, targetResults);
				break;

			case ClimateIntentType.CLIMATE_SET:
				result = await this.executeClimateSetIntent(spaceId, primaryDevices, intent, climateState, targetResults);
				break;

			default:
				this.logger.warn(`Unknown climate intent type: ${String(intent.type)}`);
				this.intentsService.completeIntent(intentRecord.id, targetResults);
				return {
					...defaultResult,
					skippedOfflineDevices: offlineIds.length,
					offlineDeviceIds: offlineIds.length > 0 ? offlineIds : undefined,
				};
		}

		// Add skipped offline devices info to result
		result.skippedOfflineDevices = offlineIds.length;

		if (offlineIds.length > 0) {
			result.offlineDeviceIds = offlineIds;
		}

		// Extract failed device IDs from target results
		result.failedTargets = targetResults.filter((t) => t.status === IntentTargetStatus.FAILED).map((t) => t.deviceId);

		// Complete intent with results (emits Intent.Completed event)
		this.intentsService.completeIntent(intentRecord.id, targetResults);

		// Emit state change event for WebSocket clients (fire and forget)
		if (result.success) {
			void this.emitClimateStateChange(spaceId);
		}

		return result;
	}

	/**
	 * Filter out offline devices from a list of primary climate devices.
	 * Returns online devices and list of unique offline device IDs.
	 *
	 * Only devices with status.online = true are considered online.
	 * Devices with UNKNOWN or other non-online statuses are treated as offline
	 * and skipped to provide better user feedback.
	 *
	 * Note: A device may have multiple channels, so we use a Set to ensure
	 * each device ID appears only once in offlineIds.
	 */
	private filterOfflineClimateDevices(devices: PrimaryClimateDevice[]): {
		online: PrimaryClimateDevice[];
		offlineIds: string[];
	} {
		const online: PrimaryClimateDevice[] = [];
		const offlineIdSet = new Set<string>();

		for (const device of devices) {
			// Only treat devices as online if status.online is explicitly true
			if (device.device.status.online) {
				online.push(device);
			} else {
				offlineIdSet.add(device.device.id);
			}
		}

		return { online, offlineIds: [...offlineIdSet] };
	}

	/**
	 * Build intent targets from climate devices.
	 */
	private buildClimateTargets(devices: PrimaryClimateDevice[]): IntentTarget[] {
		return devices.map((device) => ({
			deviceId: device.device.id,
		}));
	}

	private getClimateIntentTtlMs(devices: readonly PrimaryClimateDevice[]): number {
		return this.platformRegistryService.getCommandTtlMs(
			devices.map((device) => ({
				device: device.device,
				commandCount: [
					device.heaterOnProperty,
					device.heaterSetpointProperty,
					device.coolerOnProperty,
					device.coolerSetpointProperty,
					device.thermostatLockedProperty,
					device.fanOnProperty,
				].filter((property) => property !== null).length,
			})),
			DEFAULT_TTL_SPACE_COMMAND,
		);
	}

	/**
	 * Map ClimateIntentType to IntentType.
	 */
	private mapClimateIntentType(type: ClimateIntentType): IntentType {
		switch (type) {
			case ClimateIntentType.SET_MODE:
				return IntentType.SPACE_CLIMATE_SET_MODE;
			case ClimateIntentType.SETPOINT_SET:
				return IntentType.SPACE_CLIMATE_SETPOINT_SET;
			case ClimateIntentType.SETPOINT_DELTA:
				return IntentType.SPACE_CLIMATE_SETPOINT_DELTA;
			case ClimateIntentType.CLIMATE_SET:
				return IntentType.SPACE_CLIMATE_SET;
			default:
				return IntentType.SPACE_CLIMATE_SET_MODE;
		}
	}

	/**
	 * Build intent value from ClimateIntentDto.
	 */
	private buildClimateIntentValue(intent: ClimateIntentDto): unknown {
		const value: Record<string, unknown> = {};

		if (intent.mode !== undefined) value.mode = intent.mode;
		if (intent.heatingSetpoint !== undefined) value.heatingSetpoint = intent.heatingSetpoint;
		if (intent.coolingSetpoint !== undefined) value.coolingSetpoint = intent.coolingSetpoint;
		if (intent.delta !== undefined) value.delta = intent.delta;
		if (intent.increase !== undefined) value.increase = intent.increase;

		return Object.keys(value).length > 0 ? value : null;
	}

	// =====================
	// Private Methods
	// =====================

	/**
	 * Execute SET_MODE intent - change climate mode on all applicable devices.
	 * Tracks per-target results for intent completion reporting.
	 */
	private async executeSetModeIntent(
		spaceId: string,
		devices: PrimaryClimateDevice[],
		intent: ClimateIntentDto,
		climateState: ClimateState,
		targetResults: IntentTargetResult[],
	): Promise<ClimateIntentResult> {
		const mode = intent.mode ?? ClimateMode.OFF;
		let affectedDevices = 0;
		let failedDevices = 0;

		for (const device of devices) {
			const success = await this.setDeviceMode(device, mode);

			targetResults.push({
				deviceId: device.device.id,
				status: success ? IntentTargetStatus.SUCCESS : IntentTargetStatus.FAILED,
			});

			if (success) {
				affectedDevices++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;

		// Store mode change to InfluxDB for historical tracking (fire and forget)
		if (overallSuccess) {
			void this.intentTimeseriesService.storeClimateModeChange(
				spaceId,
				mode,
				climateState.heatingSetpoint,
				climateState.coolingSetpoint,
				devices.length,
				affectedDevices,
				failedDevices,
			);
		}

		return {
			success: overallSuccess,
			affectedDevices,
			failedDevices,
			mode,
			heatingSetpoint: climateState.heatingSetpoint,
			coolingSetpoint: climateState.coolingSetpoint,
		};
	}

	/**
	 * Set mode on a single device.
	 */
	private buildModeCommands(device: PrimaryClimateDevice, mode: ClimateMode): IDevicePropertyData[] {
		const commands: IDevicePropertyData[] = [];

		// Track if heater or cooler will be turned on (for fan control)
		let heaterOn = false;
		let coolerOn = false;

		switch (mode) {
			case ClimateMode.OFF:
				// Turn off heater
				if (device.heaterOnProperty && device.heaterChannel) {
					commands.push({
						device: device.device,
						channel: device.heaterChannel,
						property: device.heaterOnProperty,
						value: false,
					});
				}
				// Turn off cooler
				if (device.coolerOnProperty && device.coolerChannel) {
					commands.push({
						device: device.device,
						channel: device.coolerChannel,
						property: device.coolerOnProperty,
						value: false,
					});
				}
				break;

			case ClimateMode.HEAT:
				// Turn on heater, turn off cooler
				if (device.heaterOnProperty && device.heaterChannel && device.supportsHeating) {
					commands.push({
						device: device.device,
						channel: device.heaterChannel,
						property: device.heaterOnProperty,
						value: true,
					});
					heaterOn = true;
				}
				if (device.coolerOnProperty && device.coolerChannel) {
					commands.push({
						device: device.device,
						channel: device.coolerChannel,
						property: device.coolerOnProperty,
						value: false,
					});
				}
				break;

			case ClimateMode.COOL:
				// Turn off heater, turn on cooler
				if (device.heaterOnProperty && device.heaterChannel) {
					commands.push({
						device: device.device,
						channel: device.heaterChannel,
						property: device.heaterOnProperty,
						value: false,
					});
				}
				if (device.coolerOnProperty && device.coolerChannel && device.supportsCooling) {
					commands.push({
						device: device.device,
						channel: device.coolerChannel,
						property: device.coolerOnProperty,
						value: true,
					});
					coolerOn = true;
				}
				break;

			case ClimateMode.AUTO:
				// Turn on both heater and cooler
				if (device.heaterOnProperty && device.heaterChannel && device.supportsHeating) {
					commands.push({
						device: device.device,
						channel: device.heaterChannel,
						property: device.heaterOnProperty,
						value: true,
					});
					heaterOn = true;
				}
				if (device.coolerOnProperty && device.coolerChannel && device.supportsCooling) {
					commands.push({
						device: device.device,
						channel: device.coolerChannel,
						property: device.coolerOnProperty,
						value: true,
					});
					coolerOn = true;
				}
				break;
		}

		// Fan follows heater/cooler state: fan.on = heater.on OR cooler.on
		if (device.fanOnProperty && device.fanChannel) {
			commands.push({
				device: device.device,
				channel: device.fanChannel,
				property: device.fanOnProperty,
				value: heaterOn || coolerOn,
			});
		}
		return commands;
	}

	private async setDeviceMode(
		device: PrimaryClimateDevice,
		mode: ClimateMode,
		requireCommand = false,
	): Promise<boolean> {
		if (!this.platformRegistryService.get(device.device)) {
			this.logger.warn(`No platform registered for device id=${device.device.id}`);
			return false;
		}
		const commands = this.buildModeCommands(device, mode);

		if (commands.length === 0) {
			this.logger.debug(`No mode commands for device id=${device.device.id}`);
			return !requireCommand;
		}

		try {
			const automation = this.automationContext.getStore();
			const { success } = automation
				? await this.propertyCommandDispatchService.dispatchBatch(commands, { isRequestCurrent: automation.isCurrent })
				: await this.propertyCommandDispatchService.dispatchBatch(commands);
			if (!success) {
				this.logger.error(`Mode command execution failed for device id=${device.device.id}`);
				return false;
			}
			return true;
		} catch (error) {
			this.logger.error(`Error executing mode command for device id=${device.device.id}: ${error}`);
			return false;
		}
	}

	/** A controller applies mode and bounds through one durable settings transaction. */
	private async setVirtualControllerClimate(
		device: PrimaryClimateDevice,
		mode: ClimateMode,
		heatingSetpoint: number | null,
		coolingSetpoint: number | null,
	): Promise<DeviceSetpointCommandResult> {
		if (!this.platformRegistryService.get(device.device))
			return { success: false, heatingSetpoint: null, coolingSetpoint: null };
		const commands = this.buildModeCommands(device, mode);
		if (commands.length === 0) return { success: false, heatingSetpoint: null, coolingSetpoint: null };
		const role = device.role ?? ClimateRole.AUTO;
		let appliedHeatingSetpoint: number | null = null;
		let appliedCoolingSetpoint: number | null = null;
		if (
			heatingSetpoint !== null &&
			device.supportsHeating &&
			(role === ClimateRole.AUTO || role === ClimateRole.HEATING_ONLY) &&
			device.heaterChannel &&
			device.heaterSetpointProperty
		) {
			appliedHeatingSetpoint = this.alignDeviceSetpoint(device, 'heater', heatingSetpoint);
			commands.push({
				device: device.device,
				channel: device.heaterChannel,
				property: device.heaterSetpointProperty,
				value: appliedHeatingSetpoint,
			});
		}
		if (
			coolingSetpoint !== null &&
			device.supportsCooling &&
			(role === ClimateRole.AUTO || role === ClimateRole.COOLING_ONLY) &&
			device.coolerChannel &&
			device.coolerSetpointProperty
		) {
			appliedCoolingSetpoint = this.alignDeviceSetpoint(device, 'cooler', coolingSetpoint);
			commands.push({
				device: device.device,
				channel: device.coolerChannel,
				property: device.coolerSetpointProperty,
				value: appliedCoolingSetpoint,
			});
		}
		try {
			const automation = this.automationContext.getStore();
			const { success } = automation
				? await this.propertyCommandDispatchService.dispatchBatch(commands, { isRequestCurrent: automation.isCurrent })
				: await this.propertyCommandDispatchService.dispatchBatch(commands);
			return {
				success,
				heatingSetpoint: success ? appliedHeatingSetpoint : null,
				coolingSetpoint: success ? appliedCoolingSetpoint : null,
			};
		} catch (error) {
			this.logger.error(`Controller climate command failed for device id=${device.device.id}: ${error}`);
			return { success: false, heatingSetpoint: null, coolingSetpoint: null };
		}
	}

	/**
	 * Execute SETPOINT_SET intent - set temperature on all applicable devices.
	 * Tracks per-target results for intent completion reporting.
	 */
	private async executeSetpointSetIntent(
		spaceId: string,
		devices: PrimaryClimateDevice[],
		intent: ClimateIntentDto,
		climateState: ClimateState,
		targetResults: IntentTargetResult[],
		from?: SetpointOrigin,
	): Promise<ClimateIntentResult> {
		const mode = climateState.lastAppliedMode ?? climateState.mode;
		let affectedDevices = 0;
		let failedDevices = 0;

		let heatingSetpoint: number | null = null;
		let coolingSetpoint: number | null = null;
		const appliedHeatingSetpoints: SetpointReading[] = [];
		const appliedCoolingSetpoints: SetpointReading[] = [];

		if (intent.heatingSetpoint !== undefined && intent.coolingSetpoint !== undefined) {
			heatingSetpoint = clampSetpoint(intent.heatingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
			coolingSetpoint = clampSetpoint(intent.coolingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
		} else if (intent.heatingSetpoint !== undefined) {
			heatingSetpoint = clampSetpoint(intent.heatingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
		} else if (intent.coolingSetpoint !== undefined) {
			coolingSetpoint = clampSetpoint(intent.coolingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
		}

		for (const device of devices) {
			const role = device.role ?? ClimateRole.AUTO;

			const shouldSetHeating =
				heatingSetpoint !== null &&
				device.supportsHeating &&
				(role === ClimateRole.AUTO || role === ClimateRole.HEATING_ONLY || role === null);

			const shouldSetCooling =
				coolingSetpoint !== null &&
				device.supportsCooling &&
				(role === ClimateRole.AUTO || role === ClimateRole.COOLING_ONLY || role === null);

			if (!shouldSetHeating && !shouldSetCooling) {
				// Device doesn't support the requested operation - mark as skipped
				targetResults.push({
					deviceId: device.device.id,
					status: IntentTargetStatus.SKIPPED,
				});
				continue;
			}

			const commandResult = await this.setDeviceSetpoints(
				device,
				shouldSetHeating ? heatingSetpoint : null,
				shouldSetCooling ? coolingSetpoint : null,
				from,
			);
			const success = commandResult.success;

			targetResults.push({
				deviceId: device.device.id,
				status: success ? IntentTargetStatus.SUCCESS : IntentTargetStatus.FAILED,
			});

			if (success) {
				affectedDevices++;
				if (commandResult.heatingSetpoint !== null) {
					appliedHeatingSetpoints.push({
						value: commandResult.heatingSetpoint,
						property: device.heaterSetpointProperty,
					});
				}
				if (commandResult.coolingSetpoint !== null) {
					appliedCoolingSetpoints.push({
						value: commandResult.coolingSetpoint,
						property: device.coolerSetpointProperty,
					});
				}
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;
		const appliedHeatingSetpoint = this.getAppliedSetpointConsensus(
			appliedHeatingSetpoints,
			climateState.heatingSetpoint,
		);
		const appliedCoolingSetpoint = this.getAppliedSetpointConsensus(
			appliedCoolingSetpoints,
			climateState.coolingSetpoint,
		);

		// Store setpoint change to InfluxDB for historical tracking (fire and forget)
		// Preserve the current mode and merge setpoints (only update what was provided)
		if (overallSuccess) {
			void this.intentTimeseriesService.storeClimateModeChange(
				spaceId,
				mode, // preserve current mode (lastAppliedMode ?? calculatedMode)
				appliedHeatingSetpoint,
				appliedCoolingSetpoint,
				devices.length,
				affectedDevices,
				failedDevices,
			);
		}

		return {
			success: overallSuccess,
			affectedDevices,
			failedDevices,
			mode,
			heatingSetpoint: heatingSetpoint === null ? null : appliedHeatingSetpoint,
			coolingSetpoint: coolingSetpoint === null ? null : appliedCoolingSetpoint,
		};
	}

	/**
	 * Execute SETPOINT_DELTA intent - adjust temperature on all applicable devices.
	 * Calculates new setpoints based on delta and delegates to SETPOINT_SET logic.
	 */
	private async executeSetpointDeltaIntent(
		spaceId: string,
		devices: PrimaryClimateDevice[],
		intent: ClimateIntentDto,
		climateState: ClimateState,
		targetResults: IntentTargetResult[],
	): Promise<ClimateIntentResult> {
		if (intent.delta === undefined || intent.increase === undefined) {
			this.logger.warn('SETPOINT_DELTA intent requires delta and increase parameters');
			return {
				success: false,
				affectedDevices: 0,
				failedDevices: 0,
				mode: climateState.mode,
				heatingSetpoint: null,
				coolingSetpoint: null,
			};
		}

		// Get delta value from YAML spec first, fall back to hardcoded constants
		const yamlDeltaValue = this.intentSpecLoaderService.getSetpointDeltaStep(intent.delta);
		const deltaValue =
			this.automationContext.getStore()?.numericDelta ?? yamlDeltaValue ?? SETPOINT_DELTA_STEPS[intent.delta];

		// Validate delta lookup to prevent NaN from propagating
		if (deltaValue === undefined || deltaValue === null) {
			this.logger.error(`Invalid setpoint delta value: ${intent.delta}`);
			return {
				success: false,
				affectedDevices: 0,
				failedDevices: 0,
				mode: climateState.mode,
				heatingSetpoint: null,
				coolingSetpoint: null,
			};
		}

		// Calculate new setpoints based on current values
		let heatingSetpoint: number | null = null;
		let coolingSetpoint: number | null = null;

		if (
			climateState.heatingSetpoint !== null &&
			this.automationContext.getStore()?.numericDeltaMode !== ClimateMode.COOL
		) {
			const newValue = intent.increase
				? climateState.heatingSetpoint + deltaValue
				: climateState.heatingSetpoint - deltaValue;
			heatingSetpoint = clampSetpoint(newValue, climateState.minSetpoint, climateState.maxSetpoint);
		}

		if (
			climateState.coolingSetpoint !== null &&
			this.automationContext.getStore()?.numericDeltaMode !== ClimateMode.HEAT
		) {
			const newValue = intent.increase
				? climateState.coolingSetpoint + deltaValue
				: climateState.coolingSetpoint - deltaValue;
			coolingSetpoint = clampSetpoint(newValue, climateState.minSetpoint, climateState.maxSetpoint);
		}

		// A branch-specific activity cannot succeed without a current setpoint for that branch.
		if (this.automationContext.getStore()?.numericDeltaMode && heatingSetpoint === null && coolingSetpoint === null) {
			for (const device of devices)
				targetResults.push({ deviceId: device.device.id, status: IntentTargetStatus.FAILED });
			return {
				success: false,
				affectedDevices: 0,
				failedDevices: devices.length,
				mode: climateState.mode,
				heatingSetpoint: null,
				coolingSetpoint: null,
			};
		}

		// Delegate to SETPOINT_SET logic
		const setIntent: ClimateIntentDto = {
			type: ClimateIntentType.SETPOINT_SET,
			heatingSetpoint: heatingSetpoint ?? undefined,
			coolingSetpoint: coolingSetpoint ?? undefined,
		};

		return this.executeSetpointSetIntent(spaceId, devices, setIntent, climateState, targetResults, {
			heating: climateState.heatingSetpoint,
			cooling: climateState.coolingSetpoint,
		});
	}

	/**
	 * Set setpoints on a single device.
	 */
	private async setDeviceSetpoints(
		device: PrimaryClimateDevice,
		heatingSetpoint: number | null,
		coolingSetpoint: number | null,
		from?: SetpointOrigin,
	): Promise<DeviceSetpointCommandResult> {
		const platform = this.platformRegistryService.get(device.device);

		if (!platform) {
			this.logger.warn(`No platform registered for device id=${device.device.id}`);
			return { success: false, heatingSetpoint: null, coolingSetpoint: null };
		}

		const commands: IDevicePropertyData[] = [];

		// Set heating setpoint
		if (heatingSetpoint !== null && device.heaterSetpointProperty && device.heaterChannel) {
			this.logger.debug(
				`setDeviceSetpoints: device=${device.device.id}, heatingSetpoint=${heatingSetpoint}, ` +
					`heaterMin=${device.heaterMinSetpoint}, heaterMax=${device.heaterMaxSetpoint}`,
			);
			const clampedValue = this.alignDeviceSetpoint(device, 'heater', heatingSetpoint, from?.heating);
			this.logger.debug(`setDeviceSetpoints: clampedValue=${clampedValue}`);
			commands.push({
				device: device.device,
				channel: device.heaterChannel,
				property: device.heaterSetpointProperty,
				value: clampedValue,
			});
		} else if (heatingSetpoint !== null) {
			this.logger.debug(
				`Cannot set heating setpoint on device id=${device.device.id}: ` +
					`heaterChannel=${device.heaterChannel?.id ?? 'null'}, ` +
					`heaterSetpointProperty=${device.heaterSetpointProperty?.id ?? 'null'}`,
			);
		}

		// Set cooling setpoint
		if (coolingSetpoint !== null && device.coolerSetpointProperty && device.coolerChannel) {
			this.logger.debug(
				`setDeviceSetpoints: device=${device.device.id}, coolingSetpoint=${coolingSetpoint}, ` +
					`coolerMin=${device.coolerMinSetpoint}, coolerMax=${device.coolerMaxSetpoint}`,
			);
			const clampedValue = this.alignDeviceSetpoint(device, 'cooler', coolingSetpoint, from?.cooling);
			this.logger.debug(`setDeviceSetpoints: cooler clampedValue=${clampedValue}`);
			commands.push({
				device: device.device,
				channel: device.coolerChannel,
				property: device.coolerSetpointProperty,
				value: clampedValue,
			});
		} else if (coolingSetpoint !== null) {
			this.logger.debug(
				`Cannot set cooling setpoint on device id=${device.device.id}: ` +
					`coolerChannel=${device.coolerChannel?.id ?? 'null'}, ` +
					`coolerSetpointProperty=${device.coolerSetpointProperty?.id ?? 'null'}`,
			);
		}

		if (commands.length === 0) {
			this.logger.debug(`No setpoint commands for device id=${device.device.id}`);
			return { success: true, heatingSetpoint: null, coolingSetpoint: null };
		}

		try {
			const preparedCommands = platform.prepareBatch === undefined ? commands : platform.prepareBatch(commands);

			if (preparedCommands === null) {
				this.logger.error(`Setpoint command preparation failed for device id=${device.device.id}`);

				return { success: false, heatingSetpoint: null, coolingSetpoint: null };
			}

			const { success } = await this.propertyCommandDispatchService.dispatchBatch(preparedCommands, {
				prepared: true,
				...(this.automationContext.getStore() ? { isRequestCurrent: this.automationContext.getStore().isCurrent } : {}),
			});
			if (!success) {
				this.logger.error(`Setpoint command execution failed for device id=${device.device.id}`);
				return { success: false, heatingSetpoint: null, coolingSetpoint: null };
			}

			const appliedHeatingSetpoint = device.supportsHeating
				? this.getPreparedSetpoint(preparedCommands, device.heaterSetpointProperty?.id)
				: null;
			const appliedCoolingSetpoint = device.supportsCooling
				? this.getPreparedSetpoint(preparedCommands, device.coolerSetpointProperty?.id)
				: null;

			this.logger.debug(
				`Set setpoints on device id=${device.device.id} ` +
					`heating=${appliedHeatingSetpoint} cooling=${appliedCoolingSetpoint}`,
			);
			return {
				success: true,
				heatingSetpoint: appliedHeatingSetpoint,
				coolingSetpoint: appliedCoolingSetpoint,
			};
		} catch (error) {
			this.logger.error(`Error executing setpoint command for device id=${device.device.id}: ${error}`);
			return { success: false, heatingSetpoint: null, coolingSetpoint: null };
		}
	}

	private getPreparedSetpoint(commands: readonly IDevicePropertyData[], propertyId: string | undefined): number | null {
		if (propertyId === undefined) {
			return null;
		}

		const value = commands.find((command) => command.property.id === propertyId)?.value;

		return typeof value === 'number' ? value : null;
	}

	private getAppliedSetpointConsensus(applied: readonly SetpointReading[], fallback: number | null): number | null {
		return applied.length === 0 ? fallback : getAgreedSetpoint(applied);
	}

	/** The closest target the device takes; `from` is the room's current target when it is being moved by a delta. */
	private alignDeviceSetpoint(
		device: PrimaryClimateDevice,
		branch: 'heater' | 'cooler',
		value: number,
		from?: number | null,
	): number {
		return branch === 'heater'
			? alignSetpoint(
					value,
					device.heaterSetpointProperty,
					{ min: device.heaterMinSetpoint, max: device.heaterMaxSetpoint },
					from,
				)
			: alignSetpoint(
					value,
					device.coolerSetpointProperty,
					{ min: device.coolerMinSetpoint, max: device.coolerMaxSetpoint },
					from,
				);
	}

	/**
	 * Execute CLIMATE_SET intent - set mode and/or setpoints in a single atomic operation.
	 * This allows setting multiple climate properties at once (e.g., mode + setpoint).
	 * Tracks per-target results for intent completion reporting.
	 */
	private async executeClimateSetIntent(
		spaceId: string,
		devices: PrimaryClimateDevice[],
		intent: ClimateIntentDto,
		climateState: ClimateState,
		targetResults: IntentTargetResult[],
	): Promise<ClimateIntentResult> {
		const mode = intent.mode ?? climateState.lastAppliedMode ?? climateState.mode;
		let heatingSetpoint: number | null = null;
		let coolingSetpoint: number | null = null;
		const appliedHeatingSetpoints: SetpointReading[] = [];
		const appliedCoolingSetpoints: SetpointReading[] = [];
		const combinedControllers = new Set<string>();

		// Track per-device results: true = all operations succeeded, false = at least one failed, null = skipped
		const deviceResults = new Map<string, boolean | null>();

		// Step 1: Set mode if provided
		if (intent.mode !== undefined) {
			for (const device of devices) {
				if (
					device.device.type === 'virtual' &&
					(device.device as typeof device.device & { mode?: string }).mode === 'climate_controller' &&
					(intent.heatingSetpoint !== undefined || intent.coolingSetpoint !== undefined)
				) {
					const command = await this.setVirtualControllerClimate(
						device,
						intent.mode,
						intent.heatingSetpoint === undefined
							? null
							: clampSetpoint(intent.heatingSetpoint, climateState.minSetpoint, climateState.maxSetpoint),
						intent.coolingSetpoint === undefined
							? null
							: clampSetpoint(intent.coolingSetpoint, climateState.minSetpoint, climateState.maxSetpoint),
					);
					combinedControllers.add(device.device.id);
					deviceResults.set(device.device.id, command.success);
					if (command.heatingSetpoint !== null)
						appliedHeatingSetpoints.push({ value: command.heatingSetpoint, property: device.heaterSetpointProperty });
					if (command.coolingSetpoint !== null)
						appliedCoolingSetpoints.push({ value: command.coolingSetpoint, property: device.coolerSetpointProperty });
					continue;
				}
				const success = await this.setDeviceMode(device, intent.mode, true);

				// Track mode result for this device
				deviceResults.set(device.device.id, success);
			}
		}

		// Step 2: Set setpoints if provided
		const hasSetpoints = intent.heatingSetpoint !== undefined || intent.coolingSetpoint !== undefined;

		if (hasSetpoints) {
			if (intent.heatingSetpoint !== undefined && intent.coolingSetpoint !== undefined) {
				heatingSetpoint = clampSetpoint(intent.heatingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
				coolingSetpoint = clampSetpoint(intent.coolingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
			} else {
				if (intent.heatingSetpoint !== undefined) {
					heatingSetpoint = clampSetpoint(intent.heatingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
				}
				if (intent.coolingSetpoint !== undefined) {
					coolingSetpoint = clampSetpoint(intent.coolingSetpoint, climateState.minSetpoint, climateState.maxSetpoint);
				}
			}

			for (const device of devices) {
				if (combinedControllers.has(device.device.id)) continue;
				const role = device.role ?? ClimateRole.AUTO;

				const shouldSetHeating =
					heatingSetpoint !== null &&
					device.supportsHeating &&
					(role === ClimateRole.AUTO || role === ClimateRole.HEATING_ONLY || role === null);

				const shouldSetCooling =
					coolingSetpoint !== null &&
					device.supportsCooling &&
					(role === ClimateRole.AUTO || role === ClimateRole.COOLING_ONLY || role === null);

				if (!shouldSetHeating && !shouldSetCooling) {
					// Device doesn't support the requested setpoint operation
					// Only mark as skipped if it wasn't already processed in mode step
					if (!deviceResults.has(device.device.id)) {
						deviceResults.set(device.device.id, null); // null indicates skipped
					}
					continue;
				}

				const commandResult = await this.setDeviceSetpoints(
					device,
					shouldSetHeating ? heatingSetpoint : null,
					shouldSetCooling ? coolingSetpoint : null,
				);
				const success = commandResult.success;

				if (success) {
					if (commandResult.heatingSetpoint !== null) {
						appliedHeatingSetpoints.push({
							value: commandResult.heatingSetpoint,
							property: device.heaterSetpointProperty,
						});
					}
					if (commandResult.coolingSetpoint !== null) {
						appliedCoolingSetpoints.push({
							value: commandResult.coolingSetpoint,
							property: device.coolerSetpointProperty,
						});
					}
				}

				// Combine with mode result: device succeeds only if both operations succeed
				const previousResult = deviceResults.get(device.device.id);
				if (previousResult === undefined || previousResult === null) {
					// Device was not in mode step (or was skipped), just set setpoint result
					deviceResults.set(device.device.id, success);
				} else {
					// Device was in mode step, combine results (both must succeed)
					deviceResults.set(device.device.id, previousResult && success);
				}
			}
		}

		// Build target results from combined device results and count unique affected/failed devices
		let affectedDevices = 0;
		let failedDevices = 0;
		for (const [deviceId, result] of deviceResults) {
			let status: IntentTargetStatus;
			if (result === null) {
				status = IntentTargetStatus.SKIPPED;
			} else if (result) {
				status = IntentTargetStatus.SUCCESS;
				affectedDevices++;
			} else {
				status = IntentTargetStatus.FAILED;
				failedDevices++;
			}
			targetResults.push({ deviceId, status });
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;
		const appliedHeatingSetpoint = this.getAppliedSetpointConsensus(
			appliedHeatingSetpoints,
			climateState.heatingSetpoint,
		);
		const appliedCoolingSetpoint = this.getAppliedSetpointConsensus(
			appliedCoolingSetpoints,
			climateState.coolingSetpoint,
		);

		// Store climate state to InfluxDB at the end with all values (fire and forget)
		// Use effective mode and preserve existing setpoints if not provided
		if (overallSuccess) {
			void this.intentTimeseriesService.storeClimateModeChange(
				spaceId,
				mode,
				appliedHeatingSetpoint,
				appliedCoolingSetpoint,
				devices.length,
				affectedDevices,
				failedDevices,
			);
		}

		return {
			success: overallSuccess,
			affectedDevices,
			failedDevices,
			mode,
			heatingSetpoint: heatingSetpoint === null ? null : appliedHeatingSetpoint,
			coolingSetpoint: coolingSetpoint === null ? null : appliedCoolingSetpoint,
		};
	}

	/**
	 * Capture a snapshot for undo before executing a climate intent.
	 */
	private async captureUndoSnapshot(
		spaceId: string,
		intent: ClimateIntentDto,
		devices: readonly PrimaryClimateDevice[],
	): Promise<void> {
		try {
			const snapshot = await this.contextSnapshotService.captureSnapshot(spaceId, devices);

			if (!snapshot) {
				this.logger.debug(`Could not capture snapshot for undo spaceId=${spaceId}`);

				return;
			}

			// Undo puts back only what this action changes, so a later independent change is kept
			const changesMode =
				intent.type === ClimateIntentType.SET_MODE ||
				(intent.type === ClimateIntentType.CLIMATE_SET && intent.mode !== undefined);
			const changesTargets =
				intent.type === ClimateIntentType.SETPOINT_SET ||
				intent.type === ClimateIntentType.SETPOINT_DELTA ||
				(intent.type === ClimateIntentType.CLIMATE_SET &&
					(intent.heatingSetpoint !== undefined || intent.coolingSetpoint !== undefined));

			snapshot.climate.devices = snapshot.climate.devices
				?.map((device) => ({
					...device,
					properties: device.properties.filter((property) => (property.kind === 'on' ? changesMode : changesTargets)),
				}))
				.filter((device) => device.properties.length > 0);

			const actionDescription = this.buildIntentDescription(intent);

			this.undoHistoryService.pushSnapshot(snapshot, actionDescription, 'climate');

			this.logger.debug(`Undo snapshot captured spaceId=${spaceId} action="${actionDescription}"`);
		} catch (error) {
			this.logger.error(`Error capturing undo snapshot spaceId=${spaceId}: ${error}`);
		}
	}

	/**
	 * Build a human-readable description of a climate intent.
	 */
	private buildIntentDescription(intent: ClimateIntentDto): string {
		switch (intent.type) {
			case ClimateIntentType.SET_MODE:
				return `Set climate mode to ${intent.mode ?? 'unknown'}`;
			case ClimateIntentType.SETPOINT_DELTA:
				return intent.increase ? 'Increase temperature' : 'Decrease temperature';
			case ClimateIntentType.SETPOINT_SET:
				if (intent.heatingSetpoint !== undefined && intent.coolingSetpoint !== undefined) {
					return `Set temperature range ${intent.heatingSetpoint}°C - ${intent.coolingSetpoint}°C`;
				}
				if (intent.heatingSetpoint !== undefined) {
					return `Set heating temperature to ${intent.heatingSetpoint}°C`;
				}
				if (intent.coolingSetpoint !== undefined) {
					return `Set cooling temperature to ${intent.coolingSetpoint}°C`;
				}
				return 'Set temperature';
			case ClimateIntentType.CLIMATE_SET: {
				const parts: string[] = [];
				if (intent.mode !== undefined) {
					parts.push(`mode to ${intent.mode}`);
				}
				if (intent.heatingSetpoint !== undefined && intent.coolingSetpoint !== undefined) {
					parts.push(`range ${intent.heatingSetpoint}°C - ${intent.coolingSetpoint}°C`);
				} else if (intent.heatingSetpoint !== undefined) {
					parts.push(`heating to ${intent.heatingSetpoint}°C`);
				} else if (intent.coolingSetpoint !== undefined) {
					parts.push(`cooling to ${intent.coolingSetpoint}°C`);
				}
				return parts.length > 0 ? `Set climate ${parts.join(', ')}` : 'Set climate properties';
			}
			default:
				return 'Climate intent';
		}
	}

	/**
	 * Emit climate state change event for WebSocket clients.
	 * Fetches the latest climate state and emits it via the event emitter.
	 */
	private async emitClimateStateChange(spaceId: string): Promise<void> {
		try {
			const state = await this.climateStateService.getClimateState(spaceId);

			if (state && state.hasClimate) {
				// Convert to ClimateStateDataModel for proper snake_case serialization via WebSocket
				const stateModel = toInstance(ClimateStateDataModel, state);

				this.eventEmitter.emit(EventType.CLIMATE_STATE_CHANGED, {
					space_id: spaceId,
					state: stateModel,
				});

				this.logger.debug(`Emitted climate state change event spaceId=${spaceId}`);
			}
		} catch (error) {
			this.logger.error(`Failed to emit climate state change event spaceId=${spaceId}: ${error}`);
		}
	}
}
