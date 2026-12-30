import { validate } from 'class-validator';

import { Injectable, OnModuleDestroy, Optional } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { toInstance } from '../../../common/utils/transform.utils';
import { describeValidationErrors } from '../../../common/validation/validation-errors.utils';
import { TokenOwnerType } from '../../auth/auth.constants';
import { DEFAULT_TTL_DEVICE_COMMAND, IntentTargetStatus, IntentType } from '../../intents/intents.constants';
import { IntentContext, IntentTarget, IntentTargetResult } from '../../intents/models/intent.model';
import { IntentsService } from '../../intents/services/intents.service';
import { UserRole } from '../../users/users.constants';
import { ClientUserDto } from '../../websocket/dto/client-user.dto';
import { WebsocketNotAllowedException } from '../../websocket/websocket.exceptions';
import { ConnectionState, DEVICES_MODULE_NAME, PermissionType } from '../devices.constants';
import { DevicesValidationException } from '../devices.exceptions';
import { PropertyCommandDto, PropertyCommandValueDto } from '../dto/property-command.dto';
import { UpdateChannelPropertyDto } from '../dto/update-channel-property.dto';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';
import { PropertyValueState } from '../models/property-value-state.model';
import { IDevicePropertyData } from '../platforms/device.platform';
import { PropertyCommandValue, validatePropertyCommandValue } from '../utils/property-command-value.utils';

import { ChannelsService } from './channels.service';
import { CommandLatencyTraceCollectorService } from './command-latency-trace-collector.service';
import {
	CompositeCommandOutcome,
	CompositePropertyCommandRegistryService,
} from './composite-property-command.registry.service';
import { DeviceCommandGraphService } from './device-command-graph.service';
import { DevicePlatformCommandBudget, PlatformRegistryService } from './platform.registry.service';
import { PropertyCommandAdmissionRegistryService } from './property-command-admission.registry.service';
import {
	COMPOSITE_INTENT_FINISH_MARGIN_MS,
	PropertyCommandDispatchOptions,
	PropertyCommandDispatchService,
	platformAnswerLimitMs,
} from './property-command-dispatch.service';
import { PropertyCommandEntrySnapshot } from './property-command-entry-snapshot';
import {
	PropertyCommandOrder,
	PropertyCommandOrderRegistry,
	PropertyCommandTicket,
	SUPERSEDED_COMMAND_REASON,
} from './property-command-order.registry';
import { PropertyCommandWindowHandle, PropertyCommandWindowService } from './property-command-window.service';
import { PropertyMetadataService } from './property-metadata.service';
import { PropertyValueService } from './property-value.service';

export interface PropertyCommandExecutionOptions {
	/** Internal platform data. Never copied from the caller's command DTO or intent context. */
	platformRequest?: object;
	startedAt?: number;
	requestId?: string;
	/** Server-minted entry evidence, never selected from public context or DTO fields. */
	commandEntry?: PropertyCommandEntrySnapshot;
	context?: IntentContext;
	/** Position of the command among the commands of its client; left out, the command is never superseded. */
	order?: PropertyCommandOrder;
	/** Internal only: the controller already admitted this PATCH generation before local persistence. */
	apiReceipt?: ApiPropertyCommandReceipt;
}

export interface ApiPropertyCommandReceipt {
	readonly handle: PropertyCommandWindowHandle;
	readonly canonicalPropertyId: string;
	readonly baseline: PropertyValueState | null;
	readonly optimisticEligible: boolean;
	readonly ttlMs: number;
}

export interface DevicePropertyCommandResult {
	device: string;
	success: boolean;
	reason?: string;
	failures?: Readonly<Record<string, string>>;
	composite?: CompositeCommandOutcome;
	/** Properties a newer command of the client replaced. */
	superseded?: readonly string[];
	/** Properties of a group command that were confirmed although the whole command was not. */
	confirmed?: readonly string[];
}

export interface SinglePropertyCommandResult extends DevicePropertyCommandResult {
	deviceName?: string;
	channel?: string;
	property?: string;
	value?: PropertyCommandValue;
}

export interface PropertyBatchCommandResult {
	success: boolean;
	results: SinglePropertyCommandResult[];
}

/** Devices of one request that are commanded at the same time. */
const MAX_PARALLEL_DEVICES = 8;

const isTargetSuccessful = (result: DevicePropertyCommandResult | undefined, propertyId: string): boolean =>
	!!result &&
	!result.superseded?.includes(propertyId) &&
	(result.success || (result.confirmed?.includes(propertyId) ?? false));

@Injectable()
export class PropertyCommandService implements OnModuleDestroy {
	private readonly requestEntries = new Set<PropertyCommandEntrySnapshot>();
	private readonly commandOrder = new PropertyCommandOrderRegistry();
	private stopped = false;
	onModuleDestroy(): void {
		this.stopped = true;
		this.commandOrder.dispose();
		for (const entry of this.requestEntries) entry.dispose();
		this.requestEntries.clear();
	}

	/** Internal HTTP/socket boundary helper; callers own release when carrying it across validation. */
	captureCommandEntry(): PropertyCommandEntrySnapshot | undefined {
		if (!this.composites?.hasPlanners() && !this.admissionGuards?.hasGuards()) return undefined;
		const entry = PropertyCommandEntrySnapshot.capture(
			this.propertyCommandWindowService,
			() => this.requestEntries.delete(entry),
			this.stopped || this.requestEntries.size >= 128,
			this.admissionGuards?.capture(),
		);
		if (entry.isActive()) this.requestEntries.add(entry);
		return entry;
	}

	releaseCommandEntry(entry: PropertyCommandEntrySnapshot | undefined): void {
		entry?.release();
		if (entry && !entry.isActive()) this.requestEntries.delete(entry);
	}

	private async withCommandEntry<T>(
		options: PropertyCommandExecutionOptions,
		operation: (options: PropertyCommandExecutionOptions) => Promise<T>,
	): Promise<T> {
		options = { ...options, startedAt: options.commandEntry?.startedAt ?? performance.now() };
		if (options.commandEntry) {
			const retained = options.commandEntry.retain();
			try {
				return await operation(options);
			} finally {
				if (retained) this.releaseCommandEntry(options.commandEntry);
			}
		}
		const entry = this.captureCommandEntry();
		try {
			return await operation(entry ? { ...options, commandEntry: entry } : options);
		} finally {
			this.releaseCommandEntry(entry);
		}
	}

	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'PropertyCommandService');

	constructor(
		private readonly deviceGraphs: DeviceCommandGraphService,
		private readonly channelsService: ChannelsService,
		private readonly propertyMetadata: PropertyMetadataService,
		private readonly propertyValues: PropertyValueService,
		private readonly platformRegistryService: PlatformRegistryService,
		private readonly intentsService: IntentsService,
		private readonly propertyCommandDispatchService: PropertyCommandDispatchService,
		private readonly propertyCommandWindowService: PropertyCommandWindowService,
		@Optional()
		private readonly commandLatencyTraceCollector: CommandLatencyTraceCollectorService = new CommandLatencyTraceCollectorService(),
		@Optional() private readonly composites?: CompositePropertyCommandRegistryService,
		@Optional() private readonly admissionGuards?: PropertyCommandAdmissionRegistryService,
	) {}

	async handleInternal(
		user: ClientUserDto,
		payload?: object,
	): Promise<{ success: boolean; results: Array<{ device: string; success: boolean; reason?: string }> | string }> {
		return this.withCommandEntry({}, (options) => this.handleInternalWithEntry(user, payload, options));
	}

	private async handleInternalWithEntry(
		user: ClientUserDto,
		payload: object | undefined,
		options: PropertyCommandExecutionOptions,
	): Promise<{ success: boolean; results: Array<{ device: string; success: boolean; reason?: string }> | string }> {
		// Allow display clients to control device properties via WebSocket
		const isDisplayClient = user.type === 'token' && user.ownerType === TokenOwnerType.DISPLAY;

		// Allow admin/owner users to control device properties via WebSocket
		const isAdminUser = user.type === 'user' && (user.role === UserRole.ADMIN || user.role === UserRole.OWNER);

		if (!isDisplayClient && !isAdminUser) {
			throw new WebsocketNotAllowedException('This action is not allowed for this user');
		}

		const dtoInstance = toInstance(PropertyCommandDto, payload, {
			excludeExtraneousValues: false,
		});

		const errors = await validate(dtoInstance, {
			whitelist: true,
			forbidNonWhitelisted: true,
			stopAtFirstError: false,
		});

		if (errors.length > 0) {
			this.logger.error(`Command validation failed error=${describeValidationErrors(errors)}`);

			return { success: false, results: 'Invalid payload' };
		}

		// Transform context from DTO (snake_case) to IntentContext (camelCase)
		let intentContext: IntentContext | undefined;

		if (dtoInstance.context) {
			intentContext = {
				origin: dtoInstance.context.origin,
				displayId: dtoInstance.context.display_id,
				spaceId: dtoInstance.context.space_id,
				roleKey: dtoInstance.context.role_key,
				extra: dtoInstance.context.extra,
			};
		}

		return this.executeCommands(dtoInstance.properties, {
			...options,
			requestId: dtoInstance.request_id,
			order: dtoInstance.order,
			context: intentContext,
		});
	}

	async executePropertyCommandById(
		propertyId: string,
		rawValue: unknown,
		options: PropertyCommandExecutionOptions = {},
	): Promise<SinglePropertyCommandResult> {
		return this.withCommandEntry(options, (entryOptions) =>
			this.executePropertyCommandByIdWithEntry(propertyId, rawValue, entryOptions),
		);
	}

	private async executePropertyCommandByIdWithEntry(
		propertyId: string,
		rawValue: unknown,
		options: PropertyCommandExecutionOptions,
	): Promise<SinglePropertyCommandResult> {
		const property = await this.propertyMetadata.findOne(propertyId);

		if (!property) {
			return { device: '', success: false, reason: 'Property not found' };
		}

		const propertyChannel = property.channel;
		const channel =
			typeof propertyChannel === 'string' ? await this.channelsService.findOne(propertyChannel) : propertyChannel;

		if (!channel) {
			return { device: '', success: false, property: property.id, reason: 'Channel not found' };
		}

		const channelDevice = channel.device;
		const device = typeof channelDevice === 'string' ? await this.deviceGraphs.findOne(channelDevice) : channelDevice;

		if (!device) {
			return {
				device: '',
				success: false,
				channel: channel.id,
				property: property.id,
				reason: 'Device not found',
			};
		}

		if (
			!this.composites?.get(property) &&
			!property.permissions.some((permission) =>
				[PermissionType.READ_WRITE, PermissionType.WRITE_ONLY].includes(permission),
			)
		) {
			return {
				device: device.id,
				deviceName: device.name,
				channel: channel.id,
				property: property.id,
				success: false,
				reason: 'Property is not writable',
			};
		}

		const validation = validatePropertyCommandValue(property, rawValue);

		if (!validation.valid || validation.value === undefined) {
			return {
				device: device.id,
				deviceName: device.name,
				channel: channel.id,
				property: property.id,
				success: false,
				reason: validation.reason ?? 'Invalid property value',
			};
		}

		const execution = await this.executeCommands(
			[
				{
					device: device.id,
					channel: channel.id,
					property: property.id,
					value: validation.value,
				},
			],
			options,
		);
		const result = Array.isArray(execution.results) ? execution.results[0] : undefined;

		return {
			device: device.id,
			deviceName: device.name,
			channel: channel.id,
			property: property.id,
			value: validation.value,
			success: result?.success ?? false,
			composite: result?.composite,
			reason: result?.reason ?? (typeof execution.results === 'string' ? execution.results : undefined),
		};
	}

	/**
	 * Validates and executes a batch of property commands targeted at a single device.
	 *
	 * Performs atomic pre-validation of property existence, channels, devices, permissions,
	 * and value data types. If any property fails validation or if properties belong to
	 * multiple devices, the batch is rejected before dispatching commands.
	 *
	 * @param commands - Array of property identifiers and target values to execute.
	 * @param options - Execution options including request identifier, timeout, and intent context.
	 * @returns A promise resolving to the batch command result and individual outcomes.
	 */
	async executePropertyCommands(
		commands: Array<{ propertyId: string; value: unknown; requestedDeviceId?: string; requestedChannelId?: string }>,
		options: PropertyCommandExecutionOptions = {},
	): Promise<PropertyBatchCommandResult> {
		return this.withCommandEntry(options, (entryOptions) =>
			this.executePropertyCommandsWithEntry(commands, entryOptions),
		);
	}

	private async executePropertyCommandsWithEntry(
		commands: Array<{ propertyId: string; value: unknown; requestedDeviceId?: string; requestedChannelId?: string }>,
		options: PropertyCommandExecutionOptions,
	): Promise<PropertyBatchCommandResult> {
		if (commands.length === 0) {
			return { success: true, results: [] };
		}

		interface ResolvedCommand {
			propertyId: string;
			property: ChannelPropertyEntity;
			channel: ChannelEntity;
			device: DeviceEntity;
			value: PropertyCommandValue;
		}

		const resolved: ResolvedCommand[] = [];
		let targetDeviceId: string | null = null;

		for (const cmd of commands) {
			const property = await this.propertyMetadata.findOne(cmd.propertyId);
			if (!property) {
				return {
					success: false,
					results: commands.map((c) => ({
						device: '',
						success: false,
						property: c.propertyId,
						reason: c.propertyId === cmd.propertyId ? 'Property not found' : 'Batch aborted due to invalid property',
					})),
				};
			}

			const propertyChannel = property.channel;
			const channel =
				typeof propertyChannel === 'string' ? await this.channelsService.findOne(propertyChannel) : propertyChannel;
			if (!channel) {
				return {
					success: false,
					results: commands.map((c) => ({
						device: '',
						success: false,
						property: c.propertyId,
						reason: c.propertyId === cmd.propertyId ? 'Channel not found' : 'Batch aborted due to invalid channel',
					})),
				};
			}

			const channelDevice = channel.device;
			const device = typeof channelDevice === 'string' ? await this.deviceGraphs.findOne(channelDevice) : channelDevice;
			if (!device) {
				return {
					success: false,
					results: commands.map((c) => ({
						device: '',
						success: false,
						property: c.propertyId,
						reason: c.propertyId === cmd.propertyId ? 'Device not found' : 'Batch aborted due to invalid device',
					})),
				};
			}

			if (
				(cmd.requestedDeviceId !== undefined && cmd.requestedDeviceId !== device.id) ||
				(cmd.requestedChannelId !== undefined && cmd.requestedChannelId !== channel.id)
			) {
				return {
					success: false,
					results: commands.map((c) => ({
						device: device.id,
						success: false,
						property: c.propertyId,
						reason:
							c.propertyId === cmd.propertyId
								? 'Requested device or channel does not own the property'
								: 'Batch aborted due to target mismatch',
					})),
				};
			}

			if (targetDeviceId === null) {
				targetDeviceId = device.id;
			} else if (targetDeviceId !== device.id) {
				return {
					success: false,
					results: commands.map((c) => ({
						device: device.id,
						success: false,
						property: c.propertyId,
						reason: `Single-device batch execution violation: properties belong to multiple devices (${targetDeviceId} vs ${device.id})`,
					})),
				};
			}

			if (
				!this.composites?.get(property) &&
				!property.permissions.some((permission) =>
					[PermissionType.READ_WRITE, PermissionType.WRITE_ONLY].includes(permission),
				)
			) {
				return {
					success: false,
					results: commands.map((c) => ({
						device: device.id,
						success: false,
						property: c.propertyId,
						reason:
							c.propertyId === cmd.propertyId ? 'Property is not writable' : 'Batch aborted: property not writable',
					})),
				};
			}

			const validation = validatePropertyCommandValue(property, cmd.value);
			if (!validation.valid || validation.value === undefined) {
				return {
					success: false,
					results: commands.map((c) => ({
						device: device.id,
						success: false,
						property: c.propertyId,
						reason:
							c.propertyId === cmd.propertyId
								? (validation.reason ?? 'Invalid property value')
								: 'Batch aborted: invalid value',
					})),
				};
			}

			resolved.push({
				propertyId: cmd.propertyId,
				property,
				channel,
				device,
				value: validation.value,
			});
		}

		const propertyCommandDtos: PropertyCommandValueDto[] = resolved.map((r) => ({
			device: r.device.id,
			channel: r.channel.id,
			property: r.property.id,
			value: r.value,
		}));

		const execution = await this.executeCommands(propertyCommandDtos, options);
		const deviceResult = Array.isArray(execution.results) ? execution.results[0] : undefined;
		const executionSuccess = execution.success && (deviceResult?.success ?? false);

		const results: SinglePropertyCommandResult[] = resolved.map((r) => ({
			device: r.device.id,
			deviceName: r.device.name,
			channel: r.channel.id,
			property: r.property.id,
			value: r.value,
			success: isTargetSuccessful(deviceResult, r.property.id),
			composite: deviceResult?.composite,
			reason: deviceResult?.superseded?.includes(r.property.id)
				? SUPERSEDED_COMMAND_REASON
				: isTargetSuccessful(deviceResult, r.property.id)
					? undefined
					: (deviceResult?.failures?.[r.property.id] ??
						deviceResult?.reason ??
						(typeof execution.results === 'string' ? execution.results : undefined)),
		}));

		return {
			success: executionSuccess,
			results,
		};
	}

	private async executeCommands(
		commands: PropertyCommandValueDto[],
		options: PropertyCommandExecutionOptions,
	): Promise<{ success: boolean; results: DevicePropertyCommandResult[] | string }> {
		const order = options.order ? this.commandOrder.begin(options.order) : undefined;

		try {
			return await this.executeCommandsInOrder(commands, options, order);
		} finally {
			order?.release();
		}
	}

	private async executeCommandsInOrder(
		commands: PropertyCommandValueDto[],
		options: PropertyCommandExecutionOptions,
		order: PropertyCommandTicket | undefined,
	): Promise<{ success: boolean; results: DevicePropertyCommandResult[] | string }> {
		const targets: IntentTarget[] = commands.map((command) => ({
			deviceId: command.device,
			channelId: command.channel,
			propertyId: command.property,
		}));
		const valueMap: Record<string, unknown> = {};

		for (const command of commands) {
			valueMap[`device:${command.device}:${command.channel}:${command.property}`] = command.value;
		}
		const groupedProperties: Record<string, PropertyCommandValueDto[]> = {};

		commands.forEach((prop) => {
			if (!groupedProperties[prop.device]) {
				groupedProperties[prop.device] = [];
			}

			groupedProperties[prop.device].push(prop);
		});

		// Create the intent with the value map and optional requestId for tracking
		const { ttlMs, deviceTtlMs } = options.apiReceipt
			? { ttlMs: options.apiReceipt.ttlMs }
			: await this.resolveCommandBudget(groupedProperties, options.commandEntry);
		const intent = this.intentsService.createIntent({
			requestId: options.requestId,
			type: IntentType.DEVICE_SET_PROPERTY,
			context: options.context,
			targets,
			value: valueMap,
			ttlMs,
		});

		this.logger.log(
			`Created intent ${intent.id} for ${targets.length} target(s)${options.requestId ? ` requestId=${options.requestId}` : ''}`,
		);
		this.commandLatencyTraceCollector.observeCommand({
			requestId: options.requestId,
			intentId: intent.id,
			properties: commands,
		});

		const results: DevicePropertyCommandResult[] = [];

		try {
			// Process commands per device
			const hasComposite =
				this.composites?.hasPlanners() &&
				(await Promise.all(commands.map((command) => this.propertyMetadata.findOne(command.property)))).some(
					(property) => this.composites?.get(property),
				);
			if (hasComposite) {
				const updates: IDevicePropertyData[] = [];
				for (const command of commands) {
					const property = await this.propertyMetadata.findOne(command.property);
					const device = await this.deviceGraphs.findOne(command.device);
					const channel = device?.channels.find((candidate) => candidate.id === command.channel);
					const propertyChannel = typeof property?.channel === 'string' ? property.channel : property?.channel?.id;
					if (
						!property ||
						!device ||
						!device.enabled ||
						!channel ||
						propertyChannel !== channel.id ||
						(!this.composites?.get(property) &&
							!property.permissions.some((permission) =>
								[PermissionType.READ_WRITE, PermissionType.WRITE_ONLY].includes(permission),
							))
					)
						throw new Error('Invalid composite requested structure or permissions');
					const validation = validatePropertyCommandValue(property, command.value);
					if (!validation.valid || validation.value === undefined)
						throw new Error(validation.reason ?? 'Invalid composite value');
					updates.push({ device, channel, property, value: validation.value });
				}
				// Reserve time to record partial child outcomes before parent cleanup.
				const deadlineAt = intent.expiresAt.getTime() - COMPOSITE_INTENT_FINISH_MARGIN_MS;
				const dispatch = await this.propertyCommandDispatchService.dispatchBatch(updates, {
					intentId: intent.id,
					ttlMs: deadlineAt - Date.now(),
					deadlineAt,
					requestId: options.requestId,
					commandEntry: options.commandEntry,
					order,
				});
				for (const device of Object.keys(groupedProperties)) results.push({ device, ...dispatch });
			} else {
				const deadlineAt = intent.expiresAt.getTime() - COMPOSITE_INTENT_FINISH_MARGIN_MS;
				const byDevice = new Map<string, DevicePropertyCommandResult>();
				const lanes = await this.deviceLanes(groupedProperties);
				let next = 0;

				// Devices are commanded side by side: one that answers slowly must not use up the time of the others.
				await Promise.all(
					Array.from({ length: Math.min(MAX_PARALLEL_DEVICES, lanes.length) }, async () => {
						while (next < lanes.length) {
							for (const deviceId of lanes[next++]) {
								byDevice.set(
									deviceId,
									await this.processDeviceCommandsSafely(deviceId, groupedProperties[deviceId], {
										intentId: intent.id,
										requestId: options.requestId,
										origin: options.context?.origin,
										clientOrder: options.order,
										platformRequest: options.platformRequest,
										startedAt: options.startedAt,
										ttlMs: deviceTtlMs?.get(deviceId) ?? ttlMs,
										deadlineAt,
										commandEntry: options.commandEntry,
										order,
										windowHandles: options.apiReceipt === undefined ? undefined : [options.apiReceipt.handle],
									}),
								);
							}
						}
					}),
				);

				for (const deviceId of Object.keys(groupedProperties)) results.push(byDevice.get(deviceId));
			}

			// Map results to IntentTargetResult format - create a result for each property
			const intentResults: IntentTargetResult[] = [];

			for (const prop of commands) {
				const deviceResult = results.find((r) => r.device === prop.device);
				const superseded = deviceResult?.superseded?.includes(prop.property) ?? false;

				intentResults.push({
					deviceId: prop.device,
					channelId: prop.channel,
					propertyId: prop.property,
					status: superseded
						? IntentTargetStatus.SKIPPED
						: isTargetSuccessful(deviceResult, prop.property)
							? IntentTargetStatus.SUCCESS
							: IntentTargetStatus.FAILED,
					error: superseded
						? SUPERSEDED_COMMAND_REASON
						: isTargetSuccessful(deviceResult, prop.property)
							? undefined
							: (deviceResult?.failures?.[prop.property] ?? deviceResult?.reason),
				});
			}

			// Complete the intent with results
			const composites = [
				...new Map(
					results.filter((result) => result.composite).map((result) => [result.composite.id, result.composite]),
				).values(),
			];
			if (composites.length) this.intentsService.completeIntent(intent.id, intentResults, composites);
			else this.intentsService.completeIntent(intent.id, intentResults);

			this.logger.log(`Completed intent ${intent.id} with ${intentResults.length} result(s)`);

			// Determine overall success
			const overallSuccess = results.every((r) => r.success && !r.superseded?.length);

			return { success: overallSuccess, results };
		} catch (error) {
			// Handle unexpected exceptions by completing the intent with failure
			this.logger.error(
				`Unexpected error processing commands: ${error instanceof Error ? error.message : String(error)}`,
			);

			// Build failure results for all targeted properties
			const failedResults: IntentTargetResult[] = commands.map((prop) => ({
				deviceId: prop.device,
				channelId: prop.channel,
				propertyId: prop.property,
				status: IntentTargetStatus.FAILED,
				error: 'Internal error',
			}));

			// Complete the intent with failure status
			this.intentsService.completeIntent(intent.id, failedResults);

			this.logger.log(`Completed intent ${intent.id} with failure due to exception`);

			return { success: false, results: 'Internal error' };
		}
	}

	/**
	 * Devices of one request that can be commanded at the same time. Devices that write the same property, such as a
	 * virtual device and its source, stay in one lane and keep the order of the request.
	 */
	private async deviceLanes(
		groupedProperties: Readonly<Record<string, readonly PropertyCommandValueDto[]>>,
	): Promise<string[][]> {
		const deviceIds = Object.keys(groupedProperties);

		if (deviceIds.length < 2) return deviceIds.map((deviceId) => [deviceId]);

		const lanes: Array<{ devices: string[]; targets: Set<string> }> = [];

		for (const deviceId of deviceIds) {
			const targets = new Set<string>();

			for (const command of groupedProperties[deviceId]) {
				const property = await this.propertyMetadata.findOne(command.property);

				targets.add(property ? this.propertyCommandDispatchService.canonicalPropertyId(property) : command.property);
			}

			const lane = { devices: [] as string[], targets };

			// One device can join lanes that were separate so far.
			for (const other of lanes.filter((candidate) => [...targets].some((id) => candidate.targets.has(id)))) {
				lanes.splice(lanes.indexOf(other), 1);
				lane.devices.push(...other.devices);
				for (const id of other.targets) lane.targets.add(id);
			}

			lane.devices.push(deviceId);
			// The joined lanes may be interleaved in the request.
			lane.devices.sort((left, right) => deviceIds.indexOf(left) - deviceIds.indexOf(right));
			lanes.push(lane);
		}

		return lanes.map((lane) => lane.devices);
	}

	/** A failure of one device must not hide what happened to the others of the request. */
	private async processDeviceCommandsSafely(
		deviceId: string,
		commands: PropertyCommandValueDto[],
		dispatchOptions: PropertyCommandDispatchOptions & { intentId: string },
	): Promise<DevicePropertyCommandResult> {
		try {
			return await this.processDeviceCommands(deviceId, commands, dispatchOptions);
		} catch (error) {
			this.logger.error(
				`Unexpected error processing commands of deviceId=${deviceId}: ${error instanceof Error ? error.message : String(error)}`,
			);

			return {
				device: deviceId,
				success: false,
				// A refusal is written for the user, e.g. an output a thermostat owns.
				reason: error instanceof DevicesValidationException ? error.message : 'Internal error',
			};
		}
	}

	/** The time of the whole request, and of each device once its own turn has come. */
	private async resolveCommandBudget(
		groupedProperties: Readonly<Record<string, readonly PropertyCommandValueDto[]>>,
		entry?: PropertyCommandEntrySnapshot,
	): Promise<{ ttlMs: number; deviceTtlMs?: ReadonlyMap<string, number> }> {
		if (this.composites?.hasPlanners()) {
			try {
				const updates: IDevicePropertyData[] = [];
				for (const [deviceId, commands] of Object.entries(groupedProperties))
					for (const command of commands) {
						const property = await this.propertyMetadata.findOne(command.property);
						const channel = property?.channel;
						const device = channel && typeof channel !== 'string' ? channel.device : null;
						if (
							channel &&
							typeof channel !== 'string' &&
							channel.id === command.channel &&
							device &&
							typeof device !== 'string' &&
							device.id === deviceId
						)
							updates.push({ property, channel, device, value: command.value });
					}
				const compositeBudget = await this.composites.estimateTimeoutMs(updates, entry);
				if (compositeBudget !== null) return { ttlMs: compositeBudget };
			} catch {
				return { ttlMs: DEFAULT_TTL_DEVICE_COMMAND };
			}
		}

		const executions = new Map<string, DevicePlatformCommandBudget>();

		for (const [deviceId, commands] of Object.entries(groupedProperties)) {
			try {
				// The shared property catalog already joins the routing identity. This is only a
				// budget hint: execution and canonical admission still validate the requested chain.
				const command = commands[0];
				const property = command ? await this.propertyMetadata.findOne(command.property) : null;
				const channel = property?.channel;
				const device = channel && typeof channel !== 'string' ? channel.device : null;
				// A virtual device answers when the device behind it does, so it gets that device's budget.
				const sourceId = property ? this.propertyCommandDispatchService.canonicalPropertyId(property) : null;
				const source = sourceId && sourceId !== property.id ? await this.propertyMetadata.findOne(sourceId) : property;
				const sourceDevice = source?.channel && typeof source.channel !== 'string' ? source.channel.device : null;

				if (
					channel &&
					typeof channel !== 'string' &&
					channel.id === command.channel &&
					device &&
					typeof device !== 'string' &&
					device.id === deviceId
				) {
					const target = sourceDevice && typeof sourceDevice !== 'string' ? sourceDevice : device;

					executions.set(deviceId, {
						device: { id: target.id, type: target.type },
						commandCount: commands.length,
					});
				}
			} catch {
				return { ttlMs: DEFAULT_TTL_DEVICE_COMMAND };
			}
		}

		// A device that waits for a free place or for another device of its lane must not lose its time by that. Every
		// device before it can take as long as the dispatcher waits for its platform.
		const deviceTtlMs = new Map<string, number>();
		const places = Array.from({ length: MAX_PARALLEL_DEVICES }, () => 0);
		let ttlMs = this.platformRegistryService.getCommandTtlMs([...executions.values()], DEFAULT_TTL_DEVICE_COMMAND);

		for (const lane of await this.deviceLanes(groupedProperties)) {
			const place = places.indexOf(Math.min(...places));

			for (const deviceId of lane) {
				const execution = executions.get(deviceId);
				const ownTtlMs = this.platformRegistryService.getCommandTtlMs(
					execution ? [execution] : [],
					DEFAULT_TTL_DEVICE_COMMAND,
				);

				deviceTtlMs.set(deviceId, ownTtlMs);
				ttlMs = Math.max(ttlMs, places[place] + ownTtlMs);
				places[place] += platformAnswerLimitMs(
					execution ? this.platformRegistryService.get(execution.device) : null,
					execution?.commandCount ?? 0,
				);
			}
		}

		return { ttlMs, deviceTtlMs };
	}

	private async processDeviceCommands(
		deviceId: string,
		commands: PropertyCommandValueDto[],
		dispatchOptions: PropertyCommandDispatchOptions & { intentId: string },
	): Promise<DevicePropertyCommandResult> {
		const device = await this.deviceGraphs.findOne(deviceId);

		if (!device) {
			this.logger.warn(`Device not found id=${deviceId}`);

			return { device: deviceId, success: false, reason: 'Device not found' };
		}

		// Check device online status before processing commands
		// Allow commands through if status is UNKNOWN (e.g., storage unavailable or no data)
		// Only reject when device is definitively offline
		if (
			!commands.some((command) =>
				this.composites?.get(
					device.channels
						.find((channel) => channel.id === command.channel)
						?.properties.find((property) => property.id === command.property),
				),
			) &&
			!device.status.online &&
			device.status.status !== ConnectionState.UNKNOWN
		) {
			this.logger.warn(`Device is offline id=${deviceId} status=${device.status.status}`);

			return { device: deviceId, success: false, reason: 'Device is offline' };
		}

		const platform = this.platformRegistryService.get(device);

		if (!platform) {
			this.logger.warn(`No platform registered for device id=${device.id} type=${device.type}`);

			return { device: deviceId, success: false, reason: 'Unsupported device type' };
		}

		const propertyUpdates: Array<IDevicePropertyData> = [];

		for (const command of commands) {
			// findOne already loads the device's channels, controls and sibling properties.
			// Reuse that fresh channel graph instead of hydrating it again for every command.
			const channel = device.channels.find((candidate) => candidate.id === command.channel);

			if (!channel) {
				this.logger.warn(`Channel not found id=${command.channel} for deviceId=${device.id}`);

				return { device: deviceId, success: false, reason: 'Channel not found' };
			}

			// Reuse detached metadata, retaining the joined parent chain expected by providers.
			const property = await this.propertyMetadata.findOne(command.property);
			const propertyChannelId = typeof property?.channel === 'string' ? property.channel : property?.channel.id;

			if (!property || propertyChannelId !== channel.id) {
				this.logger.warn(`Property not found id=${command.property} for channelId=${channel.id}`);

				return { device: deviceId, success: false, reason: 'Property not found' };
			}

			if (
				!this.composites?.get(property) &&
				!property.permissions.some((permission) =>
					[PermissionType.READ_WRITE, PermissionType.WRITE_ONLY].includes(permission),
				)
			) {
				this.logger.warn(`Property is not writable id=${property.id}`);

				return { device: deviceId, success: false, reason: 'Property is not writable' };
			}

			const validation = validatePropertyCommandValue(property, command.value);

			if (!validation.valid || validation.value === undefined) {
				this.logger.warn(
					`Invalid value for property id=${property.id} dataType=${property.dataType} reason=${validation.reason}`,
				);

				return { device: deviceId, success: false, reason: validation.reason ?? 'Invalid property value' };
			}

			// Live values/connectivity are never retained in the structural catalog. Preserve the
			// previous afterLoad contract on this copy, including best-effort value hydration.
			try {
				property.value = await this.propertyValues.readLatest(property);
			} catch (error) {
				this.logger.error(
					`Failed to load command property value id=${property.id}: ${error instanceof Error ? error.message : String(error)}`,
				);
			}
			if (typeof property.channel !== 'string' && typeof property.channel.device !== 'string') {
				property.channel.device.status = device.status;
			}

			this.logger.log(`Adding command for propertyId=${property.id} value=${validation.value}`);

			propertyUpdates.push({ device, channel, property, value: validation.value });
		}

		// Process the batch of commands in one request
		this.logger.log(`Processing batch of ${propertyUpdates.length} commands for deviceId=${device.id}`);

		const dispatch = await this.propertyCommandDispatchService.dispatchBatch(propertyUpdates, dispatchOptions);

		if (dispatch.superseded?.length) {
			this.logger.log(`Left out ${dispatch.superseded.length} superseded command(s) for deviceId=${device.id}`);
		}

		if (!dispatch.success && dispatch.superseded?.length === propertyUpdates.length) {
			return { device: deviceId, ...dispatch };
		}

		if (!dispatch.success) {
			this.logger.error(`Batch command execution failed for deviceId=${device.id}`);

			return {
				device: deviceId,
				success: false,
				reason: dispatch.reason ?? 'Execution failed',
				...(dispatch.failures ? { failures: dispatch.failures } : {}),
				composite: dispatch.composite,
				...(dispatch.superseded ? { superseded: dispatch.superseded } : {}),
				...(dispatch.confirmed ? { confirmed: dispatch.confirmed } : {}),
			};
		}

		this.logger.log(`Successfully executed batch command for deviceId=${device.id}`);

		return {
			device: deviceId,
			success: true,
			composite: dispatch.composite,
			...(dispatch.superseded ? { superseded: dispatch.superseded } : {}),
		};
	}

	/**
	 * Process a device command triggered by an API PATCH request.
	 * This sends the value through the same validation, intent, and platform path as WebSocket and agent commands.
	 */
	async processApiPropertyCommand(
		deviceId: string,
		channelId: string,
		propertyId: string,
		value: string | number | boolean,
		receipt?: ApiPropertyCommandReceipt,
		entry?: PropertyCommandEntrySnapshot,
	): Promise<void> {
		return this.withCommandEntry({ context: { origin: 'api' }, apiReceipt: receipt, commandEntry: entry }, (options) =>
			this.processApiPropertyCommandWithEntry(deviceId, channelId, propertyId, value, receipt, options),
		);
	}

	private async processApiPropertyCommandWithEntry(
		deviceId: string,
		channelId: string,
		propertyId: string,
		value: string | number | boolean,
		receipt: ApiPropertyCommandReceipt | undefined,
		options: PropertyCommandExecutionOptions,
	): Promise<void> {
		const execution = await this.executeCommands(
			[{ device: deviceId, channel: channelId, property: propertyId, value }],
			options,
		);
		const result = Array.isArray(execution.results) ? execution.results[0] : undefined;

		if (!execution.success) {
			if (receipt !== undefined) {
				this.propertyCommandWindowService.fail(receipt.handle);
			}
			const reason = result?.reason ?? (typeof execution.results === 'string' ? execution.results : 'Execution failed');

			this.logger.warn(`[API Command] Failed for deviceId=${deviceId}: ${reason}`);
		}
	}

	/**
	 * Admits the API PATCH generation before its optimistic store write. It is deliberately shared by
	 * both REST routes; callers only persist optimistically when a direct source has a known baseline.
	 */
	async prepareApiPropertyCommand(
		device: DeviceEntity | string,
		channel: ChannelEntity,
		property: ChannelPropertyEntity,
		value: string | number | boolean,
	): Promise<ApiPropertyCommandReceipt | null> {
		try {
			const resolvedDevice = typeof device === 'string' ? await this.deviceGraphs.findOne(device) : device;
			if (resolvedDevice === null) {
				return null;
			}
			if (this.composites?.get(property)) return null;
			const { ttlMs } = await this.resolveCommandBudget({
				[resolvedDevice.id]: [{ device: resolvedDevice.id, channel: channel.id, property: property.id, value }],
			});
			const prepared = await this.propertyCommandDispatchService.prepareApiCommand(
				{ device: resolvedDevice, channel, property, value },
				ttlMs,
			);

			return prepared === null ? null : { ...prepared, ttlMs };
		} catch (error) {
			this.logger.warn(
				`[API Command] Could not prepare optimistic receipt for propertyId=${property.id}: ${
					error instanceof Error ? error.message : String(error)
				}`,
			);

			return null;
		}
	}

	/** Releases a receipt whose optimistic persistence failed before asynchronous dispatch could begin. */
	failApiPropertyCommandReceipt(receipt: ApiPropertyCommandReceipt): void {
		this.propertyCommandWindowService.fail(receipt.handle);
	}

	canExecuteCompositeProperty(property: ChannelPropertyEntity): boolean {
		return this.composites?.get(property) !== null && this.composites?.get(property) !== undefined;
	}

	async usesAuthoritativePropertyReadback(
		device: DeviceEntity | string,
		property: ChannelPropertyEntity,
		update?: UpdateChannelPropertyDto,
	): Promise<boolean> {
		const resolvedDevice = typeof device === 'string' ? await this.deviceGraphs.findOne(device) : device;
		const effectiveProperty = update
			? (Object.setPrototypeOf({ ...property, ...update }, Reflect.getPrototypeOf(property)) as ChannelPropertyEntity)
			: property;

		return (
			resolvedDevice !== null &&
			this.platformRegistryService.usesAuthoritativePropertyReadback(resolvedDevice, effectiveProperty)
		);
	}
}
