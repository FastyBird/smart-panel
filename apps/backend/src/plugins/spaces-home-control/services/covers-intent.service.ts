import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { PermissionType } from '../../../modules/devices/devices.constants';
import { IDevicePropertyData } from '../../../modules/devices/platforms/device.platform';
import { PlatformRegistryService } from '../../../modules/devices/services/platform.registry.service';
import {
	PropertyCommandDispatchOptions,
	PropertyCommandDispatchService,
} from '../../../modules/devices/services/property-command-dispatch.service';
import { PropertyCommandEntrySnapshot } from '../../../modules/devices/services/property-command-entry-snapshot';
import { validatePropertyCommandValue } from '../../../modules/devices/utils/property-command-value.utils';
import { DEFAULT_TTL_SPACE_COMMAND, IntentTargetStatus, IntentType } from '../../../modules/intents/intents.constants';
import { IntentTarget, IntentTargetResult } from '../../../modules/intents/models/intent.model';
import { IntentTimeseriesService } from '../../../modules/intents/services/intent-timeseries.service';
import { IntentsService } from '../../../modules/intents/services/intents.service';
import { SpacesService } from '../../../modules/spaces/services/spaces.service';
import { SPACES_MODULE_NAME } from '../../../modules/spaces/spaces.constants';
import { CoversIntentDto } from '../dto/covers-intent.dto';
import { CoversStateDataModel } from '../models/spaces-response.model';
import {
	COVERS_MODE_ORCHESTRATION,
	CoversIntentType,
	CoversMode,
	CoversRole,
	CoversRolePositionRule,
	EventType,
	POSITION_DELTA_STEPS,
	PositionDelta,
} from '../spaces-home-control.constants';

import { CoverGroupIntentPort } from './cover-group-intent.port';
import { SpaceContextSnapshotService } from './space-context-snapshot.service';
import { CoverDevice, CoversState, SpaceCoversStateService } from './space-covers-state.service';
import { IntentExecutionResult, SpaceIntentBaseService } from './space-intent-base.service';
import { SpaceUndoHistoryService } from './space-undo-history.service';

// Re-export types for backwards compatibility
export { CoverDevice, CoversState } from './space-covers-state.service';

/**
 * Result of role-based cover selection for a mode.
 */
export interface CoverModeSelection {
	cover: CoverDevice;
	rule: CoversRolePositionRule;
}

/**
 * Result of a covers intent execution.
 */
export interface CoversIntentResult extends IntentExecutionResult {
	newPosition: number | null;
}

/**
 * Pure function to select covers based on their roles for a given covers mode.
 * This function is deterministic and handles:
 * - Full role configuration: Apply mode-specific rules per role
 * - No role configuration: Apply MVP behavior (all covers to same position)
 *
 * @param covers - All covers in the space with their role assignments
 * @param mode - The covers mode to apply
 * @returns Array of cover selections with rules to apply
 */
export function selectCoversForMode(covers: CoverDevice[], mode: CoversMode): CoverModeSelection[] {
	const selections: CoverModeSelection[] = [];
	const modeConfig = COVERS_MODE_ORCHESTRATION[mode];

	// Check if any covers have roles configured
	const hasAnyRoles = covers.some((cover) => cover.role !== null);

	if (!hasAnyRoles) {
		// MVP fallback: no roles configured, apply same position to all covers
		// Use the PRIMARY role's position as the default
		const defaultRule = modeConfig[CoversRole.PRIMARY] ?? { position: mode === CoversMode.OPEN ? 100 : 0 };

		for (const cover of covers) {
			selections.push({
				cover,
				rule: defaultRule,
			});
		}

		return selections;
	}

	// Apply role-based rules
	for (const cover of covers) {
		let rule: CoversRolePositionRule;

		if (cover.role === null) {
			// Cover has no role assigned - treat as PRIMARY
			const primaryRule = modeConfig[CoversRole.PRIMARY];
			rule = primaryRule ?? { position: mode === CoversMode.OPEN ? 100 : 0 };
		} else {
			// Apply the rule for this role
			const roleRule = modeConfig[cover.role];
			rule = roleRule ?? { position: mode === CoversMode.OPEN ? 100 : 0 };
		}

		selections.push({ cover, rule });
	}

	return selections;
}

/**
 * Service handling all covers-related intent operations.
 * Manages cover state, mode-based orchestration, and position control.
 */
@Injectable()
export class CoversIntentService extends SpaceIntentBaseService {
	private readonly activityContext = new AsyncLocalStorage<() => Promise<boolean>>();
	private readonly logger = createExtensionLogger(SPACES_MODULE_NAME, 'CoversIntentService');

	constructor(
		private readonly spacesService: SpacesService,
		private readonly platformRegistryService: PlatformRegistryService,
		private readonly propertyCommandDispatchService: PropertyCommandDispatchService,
		private readonly coversStateService: SpaceCoversStateService,
		private readonly eventEmitter: EventEmitter2,
		private readonly contextSnapshotService: SpaceContextSnapshotService,
		private readonly undoHistoryService: SpaceUndoHistoryService,
		private readonly intentTimeseriesService: IntentTimeseriesService,
		private readonly intentsService: IntentsService,
		@Optional() private readonly groups?: CoverGroupIntentPort,
	) {
		super();
	}

	/** Activity-only admission: ordinary intents retain their established position-first/clamping behavior. */
	supportsExactActivityPosition(cover: CoverDevice, position: number): boolean {
		const writable = (permissions: PermissionType[] | undefined): boolean =>
			permissions?.some((permission) => [PermissionType.WRITE_ONLY, PermissionType.READ_WRITE].includes(permission)) ??
			false;
		if (cover.positionProperty) {
			// A present position property is always used by setCoverPosition, even if a command exists.
			if (!writable(cover.positionProperty.permissions)) return false;
			const { min, max } = this.getPropertyMinMax(cover.positionProperty, 0, 100);
			if (!Number.isFinite(min) || !Number.isFinite(max) || min > max || position < min || position > max) return false;
			const validation = validatePropertyCommandValue(cover.positionProperty, position);
			return validation.valid && validation.value === position;
		}
		if ((position !== 0 && position !== 100) || !cover.commandProperty || !writable(cover.commandProperty.permissions))
			return false;
		const command = position === 0 ? 'close' : 'open';
		const validation = validatePropertyCommandValue(cover.commandProperty, command);
		return validation.valid && validation.value === command;
	}

	/**
	 * Get the current covers state for a space.
	 * Delegates to SpaceCoversStateService.
	 */
	async getCoversState(spaceId: string): Promise<CoversState | null> {
		return this.coversStateService.getCoversState(spaceId);
	}

	/**
	 * Execute a covers intent for all covers in a space.
	 * Returns null if space doesn't exist (controller should throw 404).
	 */
	async executeCoversIntent(
		spaceId: string,
		intent: CoversIntentDto,
		activityCurrent?: () => Promise<boolean>,
	): Promise<CoversIntentResult | null> {
		const entry = this.groups?.capture();
		try {
			return await this.activityContext.run(activityCurrent, () =>
				this.executeRoomCoversIntent(spaceId, intent, entry),
			);
		} finally {
			this.groups?.release(entry);
		}
	}

	private async executeRoomCoversIntent(
		spaceId: string,
		intent: CoversIntentDto,
		entry?: PropertyCommandEntrySnapshot,
	): Promise<CoversIntentResult | null> {
		// Verify space exists - return null for controller to throw 404
		const space = await this.spacesService.findOne(spaceId);

		if (!space) {
			this.logger.warn(`Space not found id=${spaceId}`);
			return null;
		}

		// Get all covers in the space
		const allCovers = await this.coversStateService.getCoversInSpace(spaceId, false);

		if (allCovers.length === 0) {
			this.logger.debug(`No covers found in space id=${spaceId}`);
			return { success: true, affectedDevices: 0, failedDevices: 0, skippedOfflineDevices: 0, newPosition: null };
		}

		// A room-wide operation without group semantics refuses every target, including offline groups.
		const refuseWholeOperation =
			[CoversIntentType.POSITION_DELTA, CoversIntentType.SET_MODE].includes(intent.type) &&
			allCovers.some((cover) => this.groups?.isGroup(cover));

		// Producer connectivity is not member readiness. Keep groups in canonical selection;
		// only ordinary physical candidates use the legacy connectivity filter.
		const { candidates: covers, offlineIds } = this.partitionCoverCandidates(allCovers);

		if (offlineIds.length > 0) {
			this.logger.debug(`Skipping ${offlineIds.length} offline cover device(s) in space id=${spaceId}`);
		}

		// Filter offline IDs by role for role-specific intents (applied early for all-offline check)
		const targetedOfflineIds = refuseWholeOperation ? [] : this.filterOfflineIdsByRole(allCovers, offlineIds, intent);

		// Groups remain candidates regardless of connectivity; ordinary targets have passed the offline filter.
		const hasTargetedCandidates =
			intent.type === CoversIntentType.ROLE_POSITION && intent.role
				? covers.some((c) => c.role === intent.role)
				: covers.length > 0;

		// If all targeted devices are offline, return early with appropriate result
		if (!hasTargetedCandidates && targetedOfflineIds.length > 0) {
			this.logger.warn(`All ${targetedOfflineIds.length} targeted cover device(s) are offline in space id=${spaceId}`);

			return {
				success: false,
				affectedDevices: 0,
				failedDevices: 0,
				skippedOfflineDevices: targetedOfflineIds.length,
				offlineDeviceIds: targetedOfflineIds,
				newPosition: null,
			};
		}

		this.logger.debug(`Found ${covers.length} cover intent candidates in space id=${spaceId}`);

		if (this.activityContext.getStore() && !(await this.activityContext.getStore()()))
			return { success: false, affectedDevices: 0, failedDevices: allCovers.length, newPosition: null };

		// Build targets for intent (all covers including offline for tracking)
		const targets = this.buildCoversTargets(allCovers, intent);

		// Create intent before executing (emits Intent.Created event)
		const intentRecord = this.intentsService.createIntent({
			type: this.mapCoversIntentType(intent.type),
			context: {
				origin: 'panel.spaces',
				spaceId,
				roleKey: intent.role ?? undefined,
			},
			targets,
			value: this.buildCoversIntentValue(intent),
			ttlMs: this.getCoversIntentTtlMs(covers),
		});

		// Capture snapshot for undo BEFORE executing the intent
		await this.captureUndoSnapshot(spaceId, intent);

		let result: CoversIntentResult;
		const targetResults: IntentTargetResult[] = [];

		// Add SKIPPED results for offline devices that were actually targeted
		// Use filter() to get all channels of multi-channel devices, matching how targets are built
		for (const deviceId of targetedOfflineIds) {
			const offlineCovers = allCovers.filter((c) => c.device.id === deviceId);

			for (const offlineCover of offlineCovers) {
				targetResults.push({
					deviceId: offlineCover.device.id,
					channelId: offlineCover.coverChannel.id,
					status: IntentTargetStatus.SKIPPED,
					error: 'Device offline',
				});
			}
		}

		const groupPlan = await this.groups?.prepare(
			refuseWholeOperation ? allCovers : covers,
			intent,
			intentRecord,
			entry,
			this.activityContext.getStore(),
		);
		const remainingCovers = groupPlan?.remaining ?? covers;
		const options = groupPlan?.ordinaryOptions;
		const executeOrdinary = async (): Promise<CoversIntentResult> => {
			switch (intent.type) {
				case CoversIntentType.OPEN:
					result = await this.executePositionIntentWithResults(remainingCovers, 100, targetResults, options);
					break;

				case CoversIntentType.CLOSE:
					result = await this.executePositionIntentWithResults(remainingCovers, 0, targetResults, options);
					break;

				case CoversIntentType.STOP:
					result = await this.executeStopIntentWithResults(remainingCovers, targetResults, options);
					break;

				case CoversIntentType.SET_POSITION:
					result = await this.executePositionIntentWithResults(
						remainingCovers,
						intent.position ?? 0,
						targetResults,
						options,
					);
					break;

				case CoversIntentType.POSITION_DELTA:
					result = await this.executePositionDeltaIntentWithResults(
						remainingCovers,
						intent.delta,
						intent.increase,
						targetResults,
						options,
					);
					break;

				case CoversIntentType.ROLE_POSITION:
					result = await this.executeRolePositionIntentWithResults(
						remainingCovers,
						intent.role,
						intent.position ?? 0,
						targetResults,
						options,
					);
					break;

				case CoversIntentType.SET_MODE:
					if (groupPlan) {
						result = { success: false, affectedDevices: 0, failedDevices: 0, newPosition: null };
						break;
					}
					result = await this.executeModeIntentWithResults(
						spaceId,
						remainingCovers,
						intent.mode,
						targetResults,
						options,
					);
					break;

				default:
					this.logger.warn(`Unknown covers intent type: ${String(intent.type)}`);
					return {
						success: false,
						affectedDevices: 0,
						failedDevices: 0,
						skippedOfflineDevices: targetedOfflineIds.length,
						offlineDeviceIds: targetedOfflineIds.length > 0 ? targetedOfflineIds : undefined,
						newPosition: null,
					};
			}

			return result;
		};
		// Ordinary physical providers retain their position-first dispatcher path and do not wait for group convergence.
		const [ordinaryResult, groupExecution] = await Promise.all([executeOrdinary(), groupPlan?.run()]);
		result = ordinaryResult;
		if (groupExecution) targetResults.push(...groupExecution.results);

		if (groupExecution) {
			result = {
				...result,
				success: result.failedDevices === 0 && groupExecution.result.success,
				affectedDevices: result.affectedDevices + groupExecution.result.affectedDevices,
				failedDevices: result.failedDevices + groupExecution.result.failedDevices,
				newPosition: null,
				composites: groupExecution.result.composites,
			};
		}

		// Invalidate mode only when the intent actually changed device state
		const modeInvalidatingTypes: CoversIntentType[] = [
			CoversIntentType.OPEN,
			CoversIntentType.CLOSE,
			CoversIntentType.SET_POSITION,
			CoversIntentType.POSITION_DELTA,
			CoversIntentType.ROLE_POSITION,
		];

		if (result.success && modeInvalidatingTypes.includes(intent.type)) {
			void this.intentTimeseriesService.storeModeValidity(spaceId, 'covers', false);
		}

		// Add skipped offline devices info to result (only those actually targeted)
		result.skippedOfflineDevices = targetedOfflineIds.length;

		if (targetedOfflineIds.length > 0) {
			result.offlineDeviceIds = targetedOfflineIds;
		}

		// Extract failed device IDs from target results
		result.failedTargets = targetResults.filter((t) => t.status === IntentTargetStatus.FAILED).map((t) => t.deviceId);

		// Complete intent with results (emits Intent.Completed event)
		if (result.composites?.length)
			this.intentsService.completeIntent(intentRecord.id, targetResults, result.composites);
		else this.intentsService.completeIntent(intentRecord.id, targetResults);

		// Emit state change event for WebSocket clients (fire and forget)
		if (result.success) {
			void this.emitCoversStateChange(spaceId);
		}

		return result;
	}

	/** Keep producer identities for canonical planning without promoting their connectivity.
	 * Ordinary physical UNKNOWN/offline devices retain the existing skip policy.
	 */
	private partitionCoverCandidates(covers: CoverDevice[]): { candidates: CoverDevice[]; offlineIds: string[] } {
		const candidates: CoverDevice[] = [];
		const offlineIdSet = new Set<string>();
		for (const cover of covers) {
			if (this.groups?.isGroup(cover) || cover.device.status.online) candidates.push(cover);
			else offlineIdSet.add(cover.device.id);
		}
		return { candidates, offlineIds: [...offlineIdSet] };
	}

	/**
	 * Build intent targets from covers.
	 */
	private buildCoversTargets(covers: CoverDevice[], intent: CoversIntentDto): IntentTarget[] {
		// For role-specific intents, filter by role
		if (intent.type === CoversIntentType.ROLE_POSITION && intent.role) {
			const roleCovers = covers.filter((cover) => cover.role === intent.role);

			return roleCovers.map((cover) => ({
				deviceId: cover.device.id,
				channelId: cover.coverChannel.id,
			}));
		}

		return covers.map((cover) => ({
			deviceId: cover.device.id,
			channelId: cover.coverChannel.id,
		}));
	}

	private getCoversIntentTtlMs(covers: readonly CoverDevice[]): number {
		if (covers.some((cover) => this.groups?.isGroup(cover))) return 30_000;
		return this.platformRegistryService.getCommandTtlMs(
			covers.map((cover) => ({
				device: cover.device,
				commandCount: [cover.positionProperty, cover.commandProperty, cover.tiltProperty].filter(
					(property) => property !== null,
				).length,
			})),
			DEFAULT_TTL_SPACE_COMMAND,
		);
	}

	/**
	 * Filter offline device IDs by role for role-specific intents.
	 *
	 * For the ROLE_POSITION intent, only returns offline device IDs that match
	 * the target role. For non-role-specific intents, returns all offline device
	 * IDs unchanged.
	 *
	 * Uses some() instead of find() to check if ANY channel of the device matches
	 * the target role, since multi-channel devices may have different roles per channel.
	 *
	 * @param allCovers - All cover devices in the space (including offline)
	 * @param offlineIds - IDs of offline devices
	 * @param intent - The covers intent being executed
	 * @returns Filtered list of offline device IDs that would have been targeted
	 */
	private filterOfflineIdsByRole(allCovers: CoverDevice[], offlineIds: string[], intent: CoversIntentDto): string[] {
		// For non-role-specific intents, all offline devices are targeted
		if (intent.type !== CoversIntentType.ROLE_POSITION || !intent.role) {
			return offlineIds;
		}

		// Filter offline IDs to only those with at least one channel matching the target role
		return offlineIds.filter((deviceId) => {
			// Check if ANY channel of this device matches the target role
			return allCovers.some((c) => c.device.id === deviceId && c.role === intent.role);
		});
	}

	/**
	 * Map CoversIntentType to IntentType.
	 */
	private mapCoversIntentType(type: CoversIntentType): IntentType {
		switch (type) {
			case CoversIntentType.OPEN:
				return IntentType.SPACE_COVERS_OPEN;
			case CoversIntentType.CLOSE:
				return IntentType.SPACE_COVERS_CLOSE;
			case CoversIntentType.STOP:
				return IntentType.SPACE_COVERS_STOP;
			case CoversIntentType.SET_POSITION:
				return IntentType.SPACE_COVERS_SET_POSITION;
			case CoversIntentType.POSITION_DELTA:
				return IntentType.SPACE_COVERS_POSITION_DELTA;
			case CoversIntentType.ROLE_POSITION:
				return IntentType.SPACE_COVERS_ROLE_POSITION;
			case CoversIntentType.SET_MODE:
				return IntentType.SPACE_COVERS_SET_MODE;
			default:
				return IntentType.SPACE_COVERS_SET_POSITION;
		}
	}

	/**
	 * Build intent value from CoversIntentDto.
	 */
	private buildCoversIntentValue(intent: CoversIntentDto): unknown {
		const value: Record<string, unknown> = {};

		if (intent.position !== undefined) value.position = intent.position;
		if (intent.delta !== undefined) value.delta = intent.delta;
		if (intent.increase !== undefined) value.increase = intent.increase;
		if (intent.role !== undefined) value.role = intent.role;
		if (intent.mode !== undefined) value.mode = intent.mode;

		return Object.keys(value).length > 0 ? value : null;
	}

	// =====================
	// Private Methods
	// =====================

	/**
	 * Execute a position intent for all covers.
	 */
	private async executePositionIntent(covers: CoverDevice[], position: number): Promise<CoversIntentResult> {
		let affectedDevices = 0;
		let failedDevices = 0;

		for (const cover of covers) {
			const success = await this.setCoverPosition(cover, position);

			if (success) {
				affectedDevices++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;

		this.logger.debug(
			`Position intent completed position=${position} affected=${affectedDevices} failed=${failedDevices}`,
		);

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: position };
	}

	/**
	 * Execute a position intent with per-target results tracking.
	 */
	private async executePositionIntentWithResults(
		covers: CoverDevice[],
		position: number,
		targetResults: IntentTargetResult[],
		options?: PropertyCommandDispatchOptions,
	): Promise<CoversIntentResult> {
		let affectedDevices = 0;
		let failedDevices = 0;

		for (const cover of covers) {
			const success = await this.setCoverPosition(cover, position, options);

			targetResults.push({
				deviceId: cover.device.id,
				channelId: cover.coverChannel.id,
				status: success ? IntentTargetStatus.SUCCESS : IntentTargetStatus.FAILED,
			});

			if (success) {
				affectedDevices++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;

		this.logger.debug(
			`Position intent completed position=${position} affected=${affectedDevices} failed=${failedDevices}`,
		);

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: position };
	}

	/**
	 * Execute a position delta intent.
	 */
	private async executePositionDeltaIntent(
		covers: CoverDevice[],
		delta: PositionDelta | undefined,
		increase: boolean | undefined,
	): Promise<CoversIntentResult> {
		const deltaValue = POSITION_DELTA_STEPS[delta ?? PositionDelta.MEDIUM] ?? 25;
		const shouldIncrease = increase ?? true;
		let affectedDevices = 0;
		let failedDevices = 0;
		let totalNewPosition = 0;
		let positionCount = 0;

		for (const cover of covers) {
			// Get current position
			const currentPosition = this.getPropertyNumericValue(cover.positionProperty) ?? 50;

			// Calculate new position
			let newPosition = shouldIncrease ? currentPosition + deltaValue : currentPosition - deltaValue;
			newPosition = this.clampValue(newPosition, 0, 100);

			const success = await this.setCoverPosition(cover, newPosition);

			if (success) {
				affectedDevices++;
				totalNewPosition += newPosition;
				positionCount++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;
		const averagePosition = positionCount > 0 ? Math.round(totalNewPosition / positionCount) : null;

		this.logger.debug(
			`Position delta intent completed delta=${String(delta)} increase=${String(shouldIncrease)} affected=${affectedDevices} failed=${failedDevices}`,
		);

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: averagePosition };
	}

	/**
	 * Execute a position delta intent with per-target results tracking.
	 */
	private async executePositionDeltaIntentWithResults(
		covers: CoverDevice[],
		delta: PositionDelta | undefined,
		increase: boolean | undefined,
		targetResults: IntentTargetResult[],
		options?: PropertyCommandDispatchOptions,
	): Promise<CoversIntentResult> {
		const deltaValue = POSITION_DELTA_STEPS[delta ?? PositionDelta.MEDIUM] ?? 25;
		const shouldIncrease = increase ?? true;
		let affectedDevices = 0;
		let failedDevices = 0;
		let totalNewPosition = 0;
		let positionCount = 0;

		for (const cover of covers) {
			const currentPosition = this.getPropertyNumericValue(cover.positionProperty) ?? 50;
			let newPosition = shouldIncrease ? currentPosition + deltaValue : currentPosition - deltaValue;
			newPosition = this.clampValue(newPosition, 0, 100);

			const success = await this.setCoverPosition(cover, newPosition, options);

			targetResults.push({
				deviceId: cover.device.id,
				channelId: cover.coverChannel.id,
				status: success ? IntentTargetStatus.SUCCESS : IntentTargetStatus.FAILED,
			});

			if (success) {
				affectedDevices++;
				totalNewPosition += newPosition;
				positionCount++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;
		const averagePosition = positionCount > 0 ? Math.round(totalNewPosition / positionCount) : null;

		this.logger.debug(
			`Position delta intent completed delta=${String(delta)} increase=${String(shouldIncrease)} affected=${affectedDevices} failed=${failedDevices}`,
		);

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: averagePosition };
	}

	/**
	 * Execute a role-specific position intent.
	 */
	private async executeRolePositionIntent(
		allCovers: CoverDevice[],
		role: CoversRole | undefined,
		position: number,
	): Promise<CoversIntentResult> {
		const targetRole = role ?? CoversRole.PRIMARY;

		// Filter covers to only those with the specified role
		const roleCovers = allCovers.filter((cover) => cover.role === targetRole);

		if (roleCovers.length === 0) {
			this.logger.debug(`No covers found with role=${String(targetRole)}`);
			return { success: true, affectedDevices: 0, failedDevices: 0, newPosition: position };
		}

		let affectedDevices = 0;
		let failedDevices = 0;

		for (const cover of roleCovers) {
			const success = await this.setCoverPosition(cover, position);

			if (success) {
				affectedDevices++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;

		this.logger.debug(
			`Role position intent completed role=${role} position=${position} affected=${affectedDevices} failed=${failedDevices}`,
		);

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: position };
	}

	/**
	 * Execute a role-specific position intent with per-target results tracking.
	 */
	private async executeRolePositionIntentWithResults(
		allCovers: CoverDevice[],
		role: CoversRole | undefined,
		position: number,
		targetResults: IntentTargetResult[],
		options?: PropertyCommandDispatchOptions,
	): Promise<CoversIntentResult> {
		const targetRole = role ?? CoversRole.PRIMARY;
		const roleCovers = allCovers.filter((cover) => cover.role === targetRole);

		if (roleCovers.length === 0) {
			this.logger.debug(`No covers found with role=${String(targetRole)}`);
			return { success: true, affectedDevices: 0, failedDevices: 0, newPosition: position };
		}

		let affectedDevices = 0;
		let failedDevices = 0;

		for (const cover of roleCovers) {
			const success = await this.setCoverPosition(cover, position, options);

			targetResults.push({
				deviceId: cover.device.id,
				channelId: cover.coverChannel.id,
				status: success ? IntentTargetStatus.SUCCESS : IntentTargetStatus.FAILED,
			});

			if (success) {
				affectedDevices++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;

		this.logger.debug(
			`Role position intent completed role=${role} position=${position} affected=${affectedDevices} failed=${failedDevices}`,
		);

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: position };
	}

	/**
	 * Execute a stop intent with per-target results tracking.
	 */
	private async executeStopIntentWithResults(
		covers: CoverDevice[],
		targetResults: IntentTargetResult[],
		options?: PropertyCommandDispatchOptions,
	): Promise<CoversIntentResult> {
		let affectedDevices = 0;
		let failedDevices = 0;

		for (const cover of covers) {
			const success = await this.stopCover(cover, options);

			targetResults.push({
				deviceId: cover.device.id,
				channelId: cover.coverChannel.id,
				status: success ? IntentTargetStatus.SUCCESS : IntentTargetStatus.FAILED,
			});

			if (success) {
				affectedDevices++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;

		this.logger.debug(`Stop intent completed affected=${affectedDevices} failed=${failedDevices}`);

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: null };
	}

	/**
	 * Execute a mode-based covers intent using role-based orchestration.
	 */
	private async executeModeIntent(
		spaceId: string,
		covers: CoverDevice[],
		mode: CoversMode | undefined,
	): Promise<CoversIntentResult> {
		const targetMode = mode ?? CoversMode.OPEN;

		// Use the pure function to determine what to do with each cover
		const selections = selectCoversForMode(covers, targetMode);

		// Log telemetry for role-based selection
		const hasRoles = covers.some((c) => c.role !== null);

		this.logger.log(`Mode intent mode=${targetMode} totalCovers=${covers.length} hasRoles=${hasRoles}`);

		let affectedDevices = 0;
		let failedDevices = 0;
		let totalPosition = 0;
		let positionCount = 0;

		// Execute commands for each cover based on its selection
		for (const selection of selections) {
			const success = await this.setCoverPosition(selection.cover, selection.rule.position);

			if (success) {
				affectedDevices++;
				totalPosition += selection.rule.position;
				positionCount++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;
		const averagePosition = positionCount > 0 ? Math.round(totalPosition / positionCount) : null;

		this.logger.debug(`Mode intent completed mode=${mode} affected=${affectedDevices} failed=${failedDevices}`);

		// Store mode change to InfluxDB for historical tracking (fire and forget)
		if (overallSuccess) {
			void this.intentTimeseriesService.storeCoversPositionChange(
				spaceId,
				targetMode,
				selections.length,
				affectedDevices,
				failedDevices,
			);
			// Mark mode as valid (set by intent, not manual adjustment)
			void this.intentTimeseriesService.storeModeValidity(spaceId, 'covers', true);
		}

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: averagePosition };
	}

	/**
	 * Execute a mode-based covers intent with per-target results tracking.
	 */
	private async executeModeIntentWithResults(
		spaceId: string,
		covers: CoverDevice[],
		mode: CoversMode | undefined,
		targetResults: IntentTargetResult[],
		options?: PropertyCommandDispatchOptions,
	): Promise<CoversIntentResult> {
		const targetMode = mode ?? CoversMode.OPEN;
		const selections = selectCoversForMode(covers, targetMode);
		const hasRoles = covers.some((c) => c.role !== null);

		this.logger.log(`Mode intent mode=${targetMode} totalCovers=${covers.length} hasRoles=${hasRoles}`);

		let affectedDevices = 0;
		let failedDevices = 0;
		let totalPosition = 0;
		let positionCount = 0;

		for (const selection of selections) {
			const success = await this.setCoverPosition(selection.cover, selection.rule.position, options);

			targetResults.push({
				deviceId: selection.cover.device.id,
				channelId: selection.cover.coverChannel.id,
				status: success ? IntentTargetStatus.SUCCESS : IntentTargetStatus.FAILED,
			});

			if (success) {
				affectedDevices++;
				totalPosition += selection.rule.position;
				positionCount++;
			} else {
				failedDevices++;
			}
		}

		const overallSuccess = failedDevices === 0 || affectedDevices > 0;
		const averagePosition = positionCount > 0 ? Math.round(totalPosition / positionCount) : null;

		this.logger.debug(`Mode intent completed mode=${mode} affected=${affectedDevices} failed=${failedDevices}`);

		if (overallSuccess) {
			void this.intentTimeseriesService.storeCoversPositionChange(
				spaceId,
				targetMode,
				selections.length,
				affectedDevices,
				failedDevices,
			);
			// Mark mode as valid (set by intent, not manual adjustment)
			void this.intentTimeseriesService.storeModeValidity(spaceId, 'covers', true);
		}

		return { success: overallSuccess, affectedDevices, failedDevices, newPosition: averagePosition };
	}

	/**
	 * Set position on a single cover device.
	 */
	private async setCoverPosition(
		cover: CoverDevice,
		position: number,
		options?: PropertyCommandDispatchOptions,
	): Promise<boolean> {
		const current = this.activityContext.getStore();
		if (current && !(await current())) return false;
		const platform = this.platformRegistryService.get(cover.device);

		if (!platform) {
			this.logger.warn(`No platform registered for device id=${cover.device.id} type=${cover.device.type}`);
			return false;
		}

		const commands: IDevicePropertyData[] = [];

		// Set position if supported
		if (cover.positionProperty) {
			// Clamp to property's min/max range
			const { min, max } = this.getPropertyMinMax(cover.positionProperty, 0, 100);
			const clampedPosition = this.clampValue(position, min, max);

			commands.push({
				device: cover.device,
				channel: cover.coverChannel,
				property: cover.positionProperty,
				value: clampedPosition,
			});
		} else if (cover.commandProperty) {
			// Fall back to open/close command if no position property
			// 0 = close, 100 = open, anything in between = open
			const command = position === 0 ? 'close' : 'open';

			commands.push({
				device: cover.device,
				channel: cover.coverChannel,
				property: cover.commandProperty,
				value: command,
			});
		}

		if (commands.length === 0) {
			this.logger.debug(`No position commands for device id=${cover.device.id}`);
			return true;
		}

		try {
			const { success } = await this.propertyCommandDispatchService.dispatchBatch(
				commands,
				current ? { ...options, confirmCurrent: current } : options,
			);

			if (!success) {
				this.logger.error(`Command execution failed for device id=${cover.device.id}`);
				return false;
			}

			this.logger.debug(`Successfully set position=${position} on device id=${cover.device.id}`);
			return true;
		} catch (error) {
			this.logger.error(`Error executing command for device id=${cover.device.id}: ${error}`);
			return false;
		}
	}

	/**
	 * Stop movement on a single cover device.
	 */
	private async stopCover(cover: CoverDevice, options?: PropertyCommandDispatchOptions): Promise<boolean> {
		const current = this.activityContext.getStore();
		if (current && !(await current())) return false;
		const platform = this.platformRegistryService.get(cover.device);

		if (!platform) {
			this.logger.warn(`No platform registered for device id=${cover.device.id} type=${cover.device.type}`);
			return false;
		}

		// Stop command requires the command property
		if (!cover.commandProperty) {
			this.logger.debug(`No command property for device id=${cover.device.id}, cannot stop`);
			return true; // Consider success if device doesn't support stop
		}

		const commands: IDevicePropertyData[] = [
			{
				device: cover.device,
				channel: cover.coverChannel,
				property: cover.commandProperty,
				value: 'stop',
			},
		];

		try {
			const { success } = await this.propertyCommandDispatchService.dispatchBatch(
				commands,
				current ? { ...options, confirmCurrent: current } : options,
			);

			if (!success) {
				this.logger.error(`Stop command execution failed for device id=${cover.device.id}`);
				return false;
			}

			this.logger.debug(`Successfully stopped device id=${cover.device.id}`);
			return true;
		} catch (error) {
			this.logger.error(`Error executing stop command for device id=${cover.device.id}: ${error}`);
			return false;
		}
	}

	/**
	 * Capture a snapshot for undo before executing a covers intent.
	 */
	private async captureUndoSnapshot(spaceId: string, intent: CoversIntentDto): Promise<void> {
		try {
			const snapshot = await this.contextSnapshotService.captureSnapshot(spaceId);

			if (!snapshot) {
				this.logger.debug(`Could not capture snapshot for undo spaceId=${spaceId}`);
				return;
			}

			const actionDescription = this.buildIntentDescription(intent);

			this.undoHistoryService.pushSnapshot(snapshot, actionDescription, 'covers');

			this.logger.debug(`Undo snapshot captured spaceId=${spaceId} action="${actionDescription}"`);
		} catch (error) {
			this.logger.error(`Error capturing undo snapshot spaceId=${spaceId}: ${error}`);
		}
	}

	/**
	 * Build a human-readable description of a covers intent.
	 */
	private buildIntentDescription(intent: CoversIntentDto): string {
		switch (intent.type) {
			case CoversIntentType.OPEN:
				return 'Open all covers';
			case CoversIntentType.CLOSE:
				return 'Close all covers';
			case CoversIntentType.STOP:
				return 'Stop all covers';
			case CoversIntentType.SET_POSITION:
				return `Set covers to ${intent.position ?? 0}%`;
			case CoversIntentType.POSITION_DELTA:
				return intent.increase ? 'Open covers more' : 'Close covers more';
			case CoversIntentType.ROLE_POSITION:
				return `Set ${intent.role ?? 'role'} covers to ${intent.position ?? 0}%`;
			case CoversIntentType.SET_MODE:
				return `Set covers mode to ${intent.mode ?? 'unknown'}`;
			default:
				return 'Covers intent';
		}
	}

	/**
	 * Emit a covers state change event for WebSocket clients.
	 * Fetches the current aggregated state and broadcasts it.
	 */
	private async emitCoversStateChange(spaceId: string): Promise<void> {
		try {
			// Skip mode validity synchronization - we're just broadcasting current state
			const state = await this.coversStateService.getCoversState(spaceId, {
				synchronizeModeValidity: false,
			});

			if (state) {
				// Convert to CoversStateDataModel for proper snake_case serialization via WebSocket
				const stateModel = CoversStateDataModel.fromState(state);

				this.eventEmitter.emit(EventType.COVERS_STATE_CHANGED, {
					space_id: spaceId,
					state: stateModel,
				});

				this.logger.debug(`Emitted covers state change event spaceId=${spaceId}`);
			}
		} catch (error) {
			this.logger.error(`Failed to emit covers state change event spaceId=${spaceId}: ${error}`);
		}
	}
}
