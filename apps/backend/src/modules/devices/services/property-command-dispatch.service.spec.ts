/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/unbound-method */
import { AsyncLocalStorage } from 'node:async_hooks';
import { DataSource } from 'typeorm';

import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import {
	DEVICES_RETERMINAL_TYPE,
	RETERMINAL_CHANNEL_IDENTIFIERS,
	RETERMINAL_SYSFS,
} from '../../../plugins/devices-reterminal/devices-reterminal.constants';
import { ReTerminalDevicePlatform } from '../../../plugins/devices-reterminal/platforms/reterminal.device.platform';
import { ReTerminalDeviceMapperService } from '../../../plugins/devices-reterminal/services/device-mapper.service';
import { ReTerminalSysfsService } from '../../../plugins/devices-reterminal/services/reterminal-sysfs.service';
import { ShellyNgDeviceEntity } from '../../../plugins/devices-shelly-ng/entities/devices-shelly-ng.entity';
import { VirtualThermostatActuatorClaimEntity } from '../../../plugins/devices-virtual/entities/virtual-thermostat.entity';
import { VirtualDependencyGraphService } from '../../../plugins/devices-virtual/services/virtual-dependency-graph.service';
import { VirtualThermostatClaimsService } from '../../../plugins/devices-virtual/services/virtual-thermostat-claims.service';
import { ChannelCategory, DataTypeType, EventType, PermissionType, PropertyCategory } from '../devices.constants';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../entities/devices.entity';
import { IDevicePlatform, IDevicePropertyData } from '../platforms/device.platform';

import { ChannelsService } from './channels.service';
import { CompositePropertyCommandRegistryService } from './composite-property-command.registry.service';
import { DeviceStructureLockService, DeviceStructureLockWaitTimeoutError } from './device-structure-lock.service';
import { DevicesService } from './devices.service';
import { PlatformRegistryService } from './platform.registry.service';
import { PropertyCommandAdmissionRegistryService } from './property-command-admission.registry.service';
import { PLATFORM_ANSWER_LIMIT_MS, PropertyCommandDispatchService } from './property-command-dispatch.service';
import { PropertyCommandEntrySnapshot } from './property-command-entry-snapshot';
import { PropertyCommandTicket } from './property-command-order.registry';
import { PropertyCommandWindowService } from './property-command-window.service';
import { PropertyMetadataService } from './property-metadata.service';
import { PropertyStateCoordinatorService } from './property-state-coordinator.service';
import { PropertyValueSourceRegistryService } from './property-value-source.registry.service';
import { PropertyValueService } from './property-value.service';

describe('PropertyCommandDispatchService', () => {
	let coordinator: PropertyStateCoordinatorService;
	let service: PropertyCommandDispatchService;
	let composites: CompositePropertyCommandRegistryService;
	let admission: PropertyCommandAdmissionRegistryService;
	let windows: PropertyCommandWindowService;
	let structureLock: DeviceStructureLockService;
	let platform: jest.Mocked<IDevicePlatform>;
	let platformRegistry: jest.Mocked<Pick<PlatformRegistryService, 'get' | 'usesAuthoritativePropertyReadback'>>;
	let valueSourceRegistry: jest.Mocked<Pick<PropertyValueSourceRegistryService, 'resolve'>>;
	let sources: Map<string, string>;
	let properties: jest.Mocked<Pick<PropertyMetadataService, 'findOne'>>;
	let channels: jest.Mocked<Pick<ChannelsService, 'findOne'>>;
	let devices: jest.Mocked<Pick<DevicesService, 'findOne'>>;

	const device = { id: 'source-device', type: 'mock' } as DeviceEntity;
	const channel = { id: 'source-channel', device: device.id } as ChannelEntity;
	const sourceProperty = {
		id: 'source-property',
		channel: channel.id,
		permissions: [PermissionType.READ_WRITE],
		dataType: DataTypeType.BOOL,
		value: { value: false },
	} as ChannelPropertyEntity;

	const update = (propertyId = sourceProperty.id, value: string | number | boolean = true): IDevicePropertyData => ({
		device,
		channel,
		property: { ...sourceProperty, id: propertyId } as ChannelPropertyEntity,
		value,
	});

	beforeEach(() => {
		windows = new PropertyCommandWindowService();
		structureLock = new DeviceStructureLockService();
		admission = new PropertyCommandAdmissionRegistryService();
		composites = new CompositePropertyCommandRegistryService();
		sources = new Map();
		properties = { findOne: jest.fn().mockResolvedValue(sourceProperty) };
		platform = {
			getType: jest.fn().mockReturnValue('mock'),
			process: jest.fn(),
			processBatch: jest.fn().mockResolvedValue(true),
		};

		channels = { findOne: jest.fn().mockResolvedValue(channel) };
		devices = { findOne: jest.fn().mockResolvedValue(device) };
		platformRegistry = {
			get: jest.fn().mockReturnValue(platform),
			usesAuthoritativePropertyReadback: jest.fn().mockReturnValue(false),
		};
		valueSourceRegistry = {
			resolve: jest.fn((property: ChannelPropertyEntity) => sources.get(property.id) ?? property.id),
		};

		service = new PropertyCommandDispatchService(
			properties as unknown as PropertyMetadataService,
			{
				readLatest: jest.fn((property: ChannelPropertyEntity) => Promise.resolve(property.value)),
			} as unknown as PropertyValueService,
			channels as unknown as ChannelsService,
			devices as unknown as DevicesService,
			platformRegistry as unknown as PlatformRegistryService,
			valueSourceRegistry as unknown as PropertyValueSourceRegistryService,
			structureLock,
			(coordinator = new PropertyStateCoordinatorService()),
			windows,
			undefined,
			composites,
			undefined,
			admission,
		);
	});

	it('opens a source window immediately before direct platform dispatch', async () => {
		await expect(service.dispatchBatch([update()], { intentId: 'intent', ttlMs: 1000 })).resolves.toEqual({
			success: true,
		});

		expect(platform.processBatch).toHaveBeenCalledWith([
			expect.objectContaining({ property: expect.objectContaining({ id: sourceProperty.id }) }),
		]);
		expect(windows.get(sourceProperty.id)).toEqual(
			expect.objectContaining({ intentId: 'intent', commandedValue: true, previousValue: false }),
		);
	});

	it('registers an ordinary write as in flight until the platform has answered', async () => {
		let answer: (success: boolean) => void = () => undefined;
		platform.processBatch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
		const inFlight = () => admission.isDispatching(({ property }) => property.id === sourceProperty.id);

		const result = service.dispatchBatch([update()], { intentId: 'intent', ttlMs: 1000 });
		await new Promise((resolve) => setImmediate(resolve));
		expect(platform.processBatch).toHaveBeenCalledTimes(1);
		expect(inFlight()).toBe(true);

		answer(true);
		await expect(result).resolves.toEqual({ success: true });
		expect(inFlight()).toBe(false);
	});

	describe('behind a structure holder', () => {
		const holdStructure = (): (() => void) => {
			let release!: () => void;
			const held = new Promise<void>((resolve) => {
				release = resolve;
			});

			void structureLock.runExclusive(() => held);

			return release;
		};

		beforeEach(() => {
			jest.useFakeTimers();
		});

		afterEach(() => {
			jest.useRealTimers();
		});

		it('fails the command at its deadline instead of waiting for a holder that never finishes', async () => {
			const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
			const release = holdStructure();
			const result = service.dispatchBatch([update()], {
				intentId: 'intent',
				ttlMs: 2_000,
				deadlineAt: Date.now() + 2_000,
			});

			await jest.advanceTimersByTimeAsync(2_000);

			await expect(result).resolves.toEqual({
				success: false,
				reason: 'Device structure is busy, the command was not sent',
			});
			expect(platform.processBatch).not.toHaveBeenCalled();
			expect(windows.get(sourceProperty.id)).toBeNull();
			expect(warn.mock.calls.map(([message]) => String(message)).join('\n')).toMatch(
				/Command not sent: device structure lock wait timed out after 2s; held exclusive for 2s, taken at holdStructure/,
			);

			release();
			warn.mockRestore();
		});

		it('sends the command once a holder finishes before the deadline', async () => {
			const release = holdStructure();
			const result = service.dispatchBatch([update()], {
				intentId: 'intent',
				ttlMs: 2_000,
				deadlineAt: Date.now() + 2_000,
			});

			await jest.advanceTimersByTimeAsync(500);
			release();

			await expect(result).resolves.toEqual({ success: true });
			expect(platform.processBatch).toHaveBeenCalledTimes(1);
		});

		it.each([true, false])('asks again after the wait whether the command still counts: %s', async (current) => {
			const release = holdStructure();
			const confirmCurrent = jest.fn().mockResolvedValue(current);
			const result = service.dispatchBatch([update()], {
				intentId: 'intent',
				deadlineAt: Date.now() + 2_000,
				confirmCurrent,
			});

			await jest.advanceTimersByTimeAsync(500);
			expect(confirmCurrent).not.toHaveBeenCalled();
			release();

			await expect(result).resolves.toMatchObject({ success: current });
			expect(platform.processBatch).toHaveBeenCalledTimes(current ? 1 : 0);
			if (!current) expect(windows.get(sourceProperty.id)).toBeNull();
		});

		it('fails a guarded command whose platform lease waits past the deadline, without sending it', async () => {
			const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
			let release: (() => void) | null = null;

			admission.register({
				requiresGuardedDispatch: () => true,
				tracksOrdinaryDispatch: true,
				assertAllowed: () => {
					// A structure change that arrives after admission, before the platform's lease.
					if (!structureLock.hasCurrentStructuralLease()) release ??= holdStructure();

					return Promise.resolve();
				},
			});

			const result = service.dispatchBatch([update()], {
				intentId: 'intent',
				ttlMs: 2_000,
				deadlineAt: Date.now() + 2_000,
			});

			await jest.advanceTimersByTimeAsync(2_000);

			await expect(result).resolves.toMatchObject({ success: false });
			expect(platform.processBatch).not.toHaveBeenCalled();
			expect(windows.get(sourceProperty.id)).toBeNull();
			expect(warn.mock.calls.map(([message]) => String(message)).join('\n')).toMatch(
				/Command not sent: device structure lock wait timed out/,
			);

			(release as (() => void) | null)?.();
			warn.mockRestore();
		});

		it('does not send a prepared batch whose command was withdrawn while the provider prepared it', async () => {
			let current = true;
			const send = jest.fn().mockResolvedValue(true);

			platform.prepareCompositeBatch = jest.fn((updates) => {
				current = false;
				return Promise.resolve({ updates, isCurrent: () => true, dispatch: send });
			});

			await expect(
				service.dispatchBatch([update()], {
					isRequestCurrent: () => true,
					confirmCurrent: () => Promise.resolve(current),
				}),
			).resolves.toMatchObject({ success: false });
			expect(send).not.toHaveBeenCalled();
		});

		describe('of a group command', () => {
			const group = { ...sourceProperty, id: 'group' } as ChannelPropertyEntity;
			let release: () => void;
			let dispose: jest.Mock;
			let send: jest.Mock;
			let planned: jest.Mock;
			let planningMs: number;

			const dispatchGroup = (
				heldFrom: 'plan' | 'admission' | 'verification',
				confirmCurrent?: () => Promise<boolean>,
			) => {
				composites.register({
					canHandle: (property) => property.id === group.id,
					plan: async () => {
						planned();
						if (planningMs > 0) await new Promise((resolve) => setTimeout(resolve, planningMs));

						return {
							revision: 1,
							children: [{ memberId: 'member', requestedPropertyId: group.id, update: update() }],
							isCurrent: () => Promise.resolve(true),
							dispose,
						};
					},
				});
				platform.prepareCompositeBatch = jest.fn((updates) => {
					if (heldFrom === 'admission') release = holdStructure();
					return Promise.resolve({
						updates,
						isCurrent: () => true,
						dispatch: (guard: () => boolean) => Promise.resolve(guard() && (send() as boolean)),
					});
				});
				if (heldFrom === 'plan') release = holdStructure();
				if (heldFrom === 'verification') {
					// A structure change that arrives once the window is open, before the last check of the target
					const outside = AsyncLocalStorage.snapshot();
					const stop = windows.observeGeneration(() => {
						stop();
						outside(() => (release = holdStructure()));
					});
				}

				return service.dispatchBatch([{ ...update(), property: group }], {
					ttlMs: 1_000,
					structureWaitMs: 30_000,
					confirmCurrent,
				});
			};

			beforeEach(() => {
				send = jest.fn().mockReturnValue(true);
				dispose = jest.fn();
				planned = jest.fn();
				planningMs = 0;
			});

			it('plans on the time of the command, not on that of the wait', async () => {
				planningMs = 3_000;
				let settled = false;
				const result = dispatchGroup('plan').finally(() => (settled = true));

				await jest.advanceTimersByTimeAsync(5_000);
				expect(settled).toBe(false);

				release();
				await jest.advanceTimersByTimeAsync(1_100);

				expect(settled).toBe(true);
				await expect(result).resolves.toMatchObject({ success: false });

				await jest.advanceTimersByTimeAsync(2_000);

				expect(dispose).toHaveBeenCalledTimes(1);
				expect(send).not.toHaveBeenCalled();
			});

			it('keeps the structure unchanged until planning that ran out of time has ended', async () => {
				planningMs = 3_000;
				const result = dispatchGroup('plan');
				const changed = jest.fn();

				release();
				await jest.advanceTimersByTimeAsync(1_100);
				await expect(result).resolves.toMatchObject({ success: false });

				const change = structureLock.runExclusive(() => Promise.resolve(changed()));
				await jest.advanceTimersByTimeAsync(1_000);
				expect(changed).not.toHaveBeenCalled();

				await jest.advanceTimersByTimeAsync(1_000);
				await change;
				expect(changed).toHaveBeenCalledTimes(1);
			});

			it('does not wait past its deadline to be told whether the command still counts', async () => {
				const result = dispatchGroup('plan', () => new Promise<boolean>(() => {}));

				release();
				await jest.advanceTimersByTimeAsync(1_100);

				await expect(result).resolves.toMatchObject({ success: false });
				expect(dispose).toHaveBeenCalledTimes(1);
				expect(send).not.toHaveBeenCalled();
			});

			it('does not start to plan once the longest wait is over', async () => {
				const result = dispatchGroup('plan');

				await jest.advanceTimersByTimeAsync(31_000);
				await expect(result).resolves.toMatchObject({ success: false });

				release();
				await jest.advanceTimersByTimeAsync(0);

				expect(planned).not.toHaveBeenCalled();
				expect(send).not.toHaveBeenCalled();
			});

			it.each([0, 5_000])('opens its windows on the time of the command, after a wait of %i ms', async (waitMs) => {
				const result = dispatchGroup('admission');
				const answered = jest.fn();
				let read: () => void = () => {};

				void result.then(answered);
				// The state of the light cannot be read
				jest
					.spyOn(service as unknown as { createAdmission: () => Promise<unknown> }, 'createAdmission')
					.mockImplementationOnce(() => new Promise((resolve) => (read = () => resolve(null))));

				await jest.advanceTimersByTimeAsync(waitMs);
				expect(answered).not.toHaveBeenCalled();

				release();
				await jest.advanceTimersByTimeAsync(1_100);

				expect(answered).toHaveBeenCalledWith(expect.objectContaining({ success: false }));

				read();
				await jest.advanceTimersByTimeAsync(0);
				expect(send).not.toHaveBeenCalled();
			});

			it('lets go of the plan when it cannot be told whether the command still counts', async () => {
				const result = dispatchGroup('plan', () => Promise.reject(new Error('No database')));
				const settled = result.catch((error: unknown) => error);

				release();
				await jest.advanceTimersByTimeAsync(0);

				await expect(settled).resolves.toEqual(new Error('No database'));
				expect(dispose).toHaveBeenCalledTimes(1);
			});

			it.each(['plan', 'admission'] as const)(
				'leaves the lights their own time after a wait before the %s',
				async (heldFrom) => {
					let settled = false;
					const result = dispatchGroup(heldFrom).finally(() => (settled = true));

					await jest.advanceTimersByTimeAsync(10_000);
					expect(send).not.toHaveBeenCalled();
					release();

					// The light never confirms: only its own second is left to wait for it
					await jest.advanceTimersByTimeAsync(900);
					expect(send).toHaveBeenCalledTimes(1);
					expect(settled).toBe(false);

					await jest.advanceTimersByTimeAsync(200);
					expect((await result).composite.children[0]).toMatchObject({ status: 'timed_out' });
				},
			);

			it.each(['plan', 'admission', 'verification'] as const)(
				'is not sent when withdrawn during a wait before the %s',
				async (heldFrom) => {
					let current = true;
					const result = dispatchGroup(heldFrom, () => Promise.resolve(current));

					await jest.advanceTimersByTimeAsync(500);
					current = false;
					release();
					await jest.advanceTimersByTimeAsync(100);

					await expect(result).resolves.toMatchObject({ success: false });
					expect(send).not.toHaveBeenCalled();
					expect(windows.get(sourceProperty.id)).toBeNull();
				},
			);
		});

		it('bounds the structure wait of an API command preparation', async () => {
			const release = holdStructure();
			const prepared = service.prepareApiCommand(update(), 2_000);
			const settled = prepared.catch((error: unknown) => error);

			await jest.advanceTimersByTimeAsync(2_000);

			await expect(settled).resolves.toBeInstanceOf(DeviceStructureLockWaitTimeoutError);
			expect(windows.get(sourceProperty.id)).toBeNull();

			release();
		});
	});

	it('keeps a direct nonprepared legacy cover on ordinary dispatch with the captured entry and absolute deadline', async () => {
		const coverChannel = { ...channel, category: ChannelCategory.WINDOW_COVERING } as ChannelEntity;
		const position = {
			...sourceProperty,
			category: PropertyCategory.POSITION,
			dataType: DataTypeType.UCHAR,
			format: [0, 100],
			step: 1,
			invalid: null,
			unit: '%',
			value: { value: 20 },
			channel: coverChannel,
		} as ChannelPropertyEntity;
		properties.findOne.mockResolvedValue(position);
		const entry = PropertyCommandEntrySnapshot.capture(windows, () => undefined);
		try {
			const target = { ...update(), channel: coverChannel, property: position, value: 100 };
			await expect(
				service.dispatchBatch([target], { commandEntry: entry, deadlineAt: Date.now() + 1000 }),
			).resolves.toEqual({ success: true });
			expect(platform.prepareCompositeBatch).toBeUndefined();
			expect(platform.processBatch).toHaveBeenCalledWith([target]);
			await expect(
				service.dispatchBatch([target], { commandEntry: entry, deadlineAt: Date.now() - 1 }),
			).resolves.toMatchObject({ success: false });
			expect(platform.processBatch).toHaveBeenCalledTimes(1);
		} finally {
			entry.dispose();
		}
	});

	it('refuses an unprepared reTerminal sysfs batch under a captured room-selection guard', async () => {
		const writeFile = jest.fn().mockResolvedValue(undefined);
		const terminal = new ReTerminalDevicePlatform(
			{ writeFile } as unknown as ReTerminalSysfsService,
			{ updateOutputStates: jest.fn().mockResolvedValue(undefined) } as unknown as ReTerminalDeviceMapperService,
		);
		const processBatch = jest.spyOn(terminal, 'processBatch');
		const terminalDevice = { ...device, type: DEVICES_RETERMINAL_TYPE } as DeviceEntity;
		const terminalChannel = {
			...channel,
			category: ChannelCategory.LIGHT,
			identifier: RETERMINAL_CHANNEL_IDENTIFIERS.USR_LED,
			device: terminalDevice,
		} as ChannelEntity;
		const terminalProperty = {
			...sourceProperty,
			identifier: 'on',
			category: PropertyCategory.ON,
			channel: terminalChannel,
		} as ChannelPropertyEntity;
		const target = { device: terminalDevice, channel: terminalChannel, property: terminalProperty, value: true };
		properties.findOne.mockResolvedValue(terminalProperty);
		platformRegistry.get.mockReturnValue(terminal);
		await expect(service.dispatchBatch([target], { isRequestCurrent: () => true })).resolves.toMatchObject({
			success: false,
		});
		expect(processBatch).not.toHaveBeenCalled();
		expect(writeFile).not.toHaveBeenCalled();
		// The same real platform and writable target remain valid for legacy manual dispatch.
		await expect(service.dispatchBatch([target])).resolves.toMatchObject({ success: true });
		expect(writeFile).toHaveBeenCalledWith(RETERMINAL_SYSFS.USR_LED, '255');
	});

	it('coalesces alias windows by canonical source without another platform dispatch', async () => {
		sources.set('alias-a', sourceProperty.id);
		sources.set('alias-b', sourceProperty.id);

		await expect(service.dispatchBatch([update('alias-a'), update('alias-b')])).resolves.toEqual({ success: true });

		expect(platform.processBatch).toHaveBeenCalledTimes(1);
		expect(windows.get(sourceProperty.id)).toEqual(
			expect.objectContaining({
				canonicalTarget: expect.objectContaining({ propertyId: sourceProperty.id }),
				requestedTargets: [
					expect.objectContaining({ propertyId: 'alias-a' }),
					expect.objectContaining({ propertyId: 'alias-b' }),
				],
			}),
		);
	});

	it('coalesces equivalent scalar candidates after canonical-source normalization', async () => {
		const numericSource = {
			...sourceProperty,
			dataType: DataTypeType.INT,
			format: null,
			invalid: null,
			step: null,
		} as ChannelPropertyEntity;
		sources.set('alias', sourceProperty.id);
		properties.findOne.mockResolvedValue(numericSource);

		await expect(service.dispatchBatch([update('alias', '1'), update(sourceProperty.id, 1)])).resolves.toEqual({
			success: true,
		});
		expect(platform.processBatch).toHaveBeenCalledTimes(1);
		expect(windows.get(sourceProperty.id)?.commandedValue).toBe(1);
	});

	it('rejects conflicting direct-source and alias values before platform dispatch', async () => {
		sources.set('alias', sourceProperty.id);

		await expect(service.dispatchBatch([update('alias', true), update(sourceProperty.id, false)])).resolves.toEqual(
			expect.objectContaining({ success: false }),
		);
		expect(platform.processBatch).not.toHaveBeenCalled();
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it('uses the fresh joined target for admission without loading sibling properties again', async () => {
		const joinedChannel = { ...channel, device } as ChannelEntity;
		const joinedProperty = { ...sourceProperty, channel: joinedChannel } as ChannelPropertyEntity;
		properties.findOne.mockResolvedValue(joinedProperty);
		channels.findOne.mockRejectedValue(new Error('Unnecessary channel graph read'));
		devices.findOne.mockRejectedValue(new Error('Unnecessary device graph read'));

		await expect(service.dispatchBatch([update()])).resolves.toEqual({ success: true });
		expect(channels.findOne).not.toHaveBeenCalled();
		expect(devices.findOne).not.toHaveBeenCalled();
		expect(platformRegistry.usesAuthoritativePropertyReadback).toHaveBeenCalledWith(device, joinedProperty);
		expect(windows.get(sourceProperty.id)?.canonicalTarget).toEqual({
			deviceId: device.id,
			channelId: channel.id,
			propertyId: sourceProperty.id,
		});
	});

	it.each(['channel', 'device'])('rejects a fresh source with a missing %s relation', async (missing) => {
		properties.findOne.mockResolvedValue({
			...sourceProperty,
			channel: missing === 'channel' ? null : { ...channel, device: null },
		} as unknown as ChannelPropertyEntity);

		await expect(service.dispatchBatch([update()])).resolves.toEqual(expect.objectContaining({ success: false }));
		expect(platform.processBatch).not.toHaveBeenCalled();
	});

	it('rejects an alias remapped after initial validation before forwarding', async () => {
		const remappedAlias = { ...sourceProperty, id: 'alias' } as ChannelPropertyEntity;
		sources.set('alias', sourceProperty.id);
		properties.findOne.mockImplementation((id) => Promise.resolve(id === 'alias' ? remappedAlias : sourceProperty));
		valueSourceRegistry.resolve.mockImplementation((property) =>
			property === remappedAlias ? 'different-source' : (sources.get(property.id) ?? property.id),
		);

		await expect(service.dispatchBatch([update('alias')])).resolves.toEqual(
			expect.objectContaining({ success: false }),
		);
		expect(platform.processBatch).not.toHaveBeenCalled();
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it('closes only its pending handles when platform dispatch returns false', async () => {
		platform.processBatch.mockResolvedValue(false);

		await expect(service.dispatchBatch([update()])).resolves.toEqual(expect.objectContaining({ success: false }));
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it('closes its pending handles when platform dispatch throws', async () => {
		platform.processBatch.mockRejectedValue(new Error('network failed'));

		await expect(service.dispatchBatch([update()])).rejects.toThrow('network failed');
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it.each([
		{ declaredMs: undefined, ttlMs: undefined, limitMs: PLATFORM_ANSWER_LIMIT_MS },
		{ declaredMs: 40_000, ttlMs: undefined, limitMs: 40_000 },
		// The deadline of the request neither shortens nor prolongs what the platform declares.
		{ declaredMs: 40_000, ttlMs: 30_000, limitMs: 40_000 },
		{ declaredMs: undefined, ttlMs: 120_000, limitMs: PLATFORM_ANSWER_LIMIT_MS },
	])(
		'answers a command whose platform never settles once the time of the platform is used (%o)',
		async ({ declaredMs, ttlMs, limitMs }) => {
			jest.useFakeTimers();
			const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
			try {
				platform.processBatch.mockReturnValue(new Promise<boolean>(() => undefined));
				if (declaredMs !== undefined) Object.assign(platform, { getCommandTimeoutMs: () => declaredMs });
				const settled = jest.fn();
				const result = service.dispatchBatch([update()], { ttlMs }).then((value) => {
					settled();
					return value;
				});
				await jest.advanceTimersByTimeAsync(limitMs - 1);
				expect(settled).not.toHaveBeenCalled();
				await jest.advanceTimersByTimeAsync(1);

				await expect(result).resolves.toEqual({ success: false, reason: 'The device did not answer in time' });
				expect(windows.get(sourceProperty.id)).toBeNull();
				expect(warn.mock.calls.map(([message]) => String(message)).join('\n')).toContain(
					'did not finish a command in time',
				);
			} finally {
				warn.mockRestore();
				jest.useRealTimers();
			}
		},
	);

	it('fails a pre-opened receipt when the source becomes read-only before dispatch', async () => {
		const prepared = await service.prepareApiCommand(update(), 3_000);
		properties.findOne.mockResolvedValue({
			...sourceProperty,
			permissions: [PermissionType.READ_ONLY],
		} as ChannelPropertyEntity);

		await expect(
			service.dispatchBatch([update()], { windowHandles: prepared === null ? [] : [prepared.handle] }),
		).resolves.toEqual(expect.objectContaining({ success: false }));
		expect(platform.processBatch).not.toHaveBeenCalled();
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it('fails a pre-opened receipt when the source data type no longer accepts its command value', async () => {
		const prepared = await service.prepareApiCommand(update(), 3_000);
		properties.findOne.mockResolvedValue({
			...sourceProperty,
			dataType: DataTypeType.STRING,
		} as ChannelPropertyEntity);

		await expect(
			service.dispatchBatch([update()], { windowHandles: prepared === null ? [] : [prepared.handle] }),
		).resolves.toEqual(expect.objectContaining({ success: false }));
		expect(platform.processBatch).not.toHaveBeenCalled();
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it('keeps only the applied window after partial delivery, even if an alias is remapped', async () => {
		sources.set('alias', sourceProperty.id);
		properties.findOne.mockImplementation((id) => Promise.resolve(update(id).property));
		platform.processCommandBatch = jest.fn().mockImplementation(() => {
			sources.set('alias', 'other');
			return Promise.resolve({ success: false, confirmed: ['alias'] });
		});
		await expect(service.dispatchBatch([update('alias'), update('other')])).resolves.toEqual({
			success: false,
			confirmed: ['alias'],
		});
		expect(windows.get(sourceProperty.id)).toMatchObject({ state: 'pending' });
		expect(windows.get('other')).toBeNull();
	});

	it('does not open a generic window for an authoritative source property', async () => {
		sources.set('virtual-alias', sourceProperty.id);
		platformRegistry.usesAuthoritativePropertyReadback.mockReturnValue(true);

		await expect(service.dispatchBatch([update('virtual-alias')])).resolves.toEqual({ success: true });
		expect(platformRegistry.usesAuthoritativePropertyReadback).toHaveBeenCalledWith(device, sourceProperty);
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it('does not open a window for read-only telemetry', async () => {
		properties.findOne.mockResolvedValue({
			...sourceProperty,
			permissions: [PermissionType.READ_ONLY],
		} as ChannelPropertyEntity);

		await expect(service.dispatchBatch([update()])).resolves.toEqual({ success: true });
		expect(platform.processBatch).toHaveBeenCalledTimes(1);
		expect(windows.get(sourceProperty.id)).toBeNull();
	});

	it('does not open a window for a write-only action', async () => {
		properties.findOne.mockResolvedValue({
			...sourceProperty,
			permissions: [PermissionType.WRITE_ONLY],
		} as ChannelPropertyEntity);

		await expect(service.dispatchBatch([update()])).resolves.toEqual({ success: true });
		expect(platform.processBatch).toHaveBeenCalledTimes(1);
		expect(windows.get(sourceProperty.id)).toBeNull();
	});
	const ownershipGuard = () => {
		let revision = 0;
		admission.register({
			assertAllowed: jest.fn().mockResolvedValue(undefined),
			requiresGuardedDispatch: () => true,
			capture: () => {
				const captured = revision;
				return { isCurrent: () => captured === revision, assertAllowed: jest.fn().mockResolvedValue(undefined) };
			},
		});
		return () => revision++;
	};

	it('freezes absent ownership before metadata awaits and revokes a stale command entry', async () => {
		const claim = ownershipGuard();
		const entry = PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, admission.capture());
		claim();
		await expect(service.dispatchBatch([update()], { commandEntry: entry })).resolves.toMatchObject({ success: false });
		expect(platform.processBatch).not.toHaveBeenCalled();
		entry.dispose();
	});

	it('requires prepared dispatch for a guard that cannot be maintained under the structure lock', async () => {
		ownershipGuard();
		await expect(service.dispatchBatch([update()])).resolves.toMatchObject({ success: false });
		expect(platform.processBatch).not.toHaveBeenCalled();
	});

	it('routes ordinary projected physical leaves through prepared guarded I/O without changing boolean acceptance', async () => {
		ownershipGuard();
		const alias = { ...sourceProperty, id: 'alias' } as ChannelPropertyEntity;
		sources.set('alias', sourceProperty.id);
		properties.findOne.mockImplementation((id) => Promise.resolve(id === 'alias' ? alias : sourceProperty));
		const sent = jest.fn((guard: () => boolean) => Promise.resolve(guard()));
		platform.prepareCompositeBatch = jest.fn((updates) =>
			Promise.resolve({ updates, isCurrent: () => true, dispatch: sent }),
		);
		await expect(service.dispatchBatch([update('alias')])).resolves.toEqual({ success: true });
		expect(platform.prepareCompositeBatch).toHaveBeenCalledWith([
			expect.objectContaining({ property: expect.objectContaining({ id: sourceProperty.id }) }),
		]);
		expect(sent).toHaveBeenCalledTimes(1);
		expect(platform.processBatch).not.toHaveBeenCalled();
	});

	it('gives preparing and sending one limit together', async () => {
		ownershipGuard();
		jest.useFakeTimers();
		try {
			const sent = jest.fn(() => new Promise<boolean>(() => undefined));
			platform.prepareCompositeBatch = jest.fn(async (updates) => {
				await new Promise((resolve) => setTimeout(resolve, 20_000));
				return { updates, isCurrent: () => true, dispatch: sent };
			});
			let settled = false;
			const result = service.dispatchBatch([update()], { ttlMs: 120_000 }).finally(() => (settled = true));

			await jest.advanceTimersByTimeAsync(PLATFORM_ANSWER_LIMIT_MS - 100);
			expect(sent).toHaveBeenCalledTimes(1);
			expect(settled).toBe(false);
			await jest.advanceTimersByTimeAsync(200);
			await expect(result).resolves.toEqual({ success: false, reason: 'The device did not answer in time' });
		} finally {
			jest.useRealTimers();
		}
	});

	it('blocks a queued ordinary ON after a new exclusive reservation appears', async () => {
		const claim = ownershipGuard();
		let release: () => void;
		let queued: () => void;
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		const ready = new Promise<void>((resolve) => {
			queued = resolve;
		});
		const actualSend = jest.fn();
		platform.prepareCompositeBatch = jest.fn((updates) =>
			Promise.resolve({
				updates,
				isCurrent: () => true,
				dispatch: async (guard) => {
					queued();
					await barrier;
					if (!guard()) return false;
					actualSend();
					return true;
				},
			}),
		);
		const command = service.dispatchBatch([update()]);
		await ready;
		claim();
		release();
		await expect(command).resolves.toMatchObject({ success: false });
		expect(actualSend).not.toHaveBeenCalled();
	});

	it('keeps room selection fences through ordinary queued sends and rejects an unsupported legacy queue', async () => {
		await expect(service.dispatchBatch([update()], { isRequestCurrent: () => true })).resolves.toMatchObject({
			success: false,
		});
		expect(platform.processBatch).not.toHaveBeenCalled();
		let selected = true;
		let release: () => void, queued: () => void;
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		const ready = new Promise<void>((resolve) => {
			queued = resolve;
		});
		const actualSend = jest.fn();
		platform.prepareCompositeBatch = jest.fn((updates) =>
			Promise.resolve({
				updates,
				isCurrent: () => true,
				dispatch: async (guard) => {
					queued();
					await barrier;
					if (!guard()) return false;
					actualSend();
					return true;
				},
			}),
		);
		const command = service.dispatchBatch([update()], { isRequestCurrent: () => selected });
		await ready;
		selected = false;
		release();
		await expect(command).resolves.toMatchObject({ success: false });
		expect(actualSend).not.toHaveBeenCalled();
	});

	describe('superseded commands', () => {
		const reason = 'Superseded by a newer command';
		const brightness = { ...sourceProperty, id: 'brightness' } as ChannelPropertyEntity;
		let replaced: Set<string>;
		let admit: jest.Mock;
		let order: PropertyCommandTicket;

		beforeEach(() => {
			replaced = new Set();
			admit = jest.fn();
			order = { isSuperseded: (id) => replaced.has(id), admit, release: jest.fn() };
			properties.findOne.mockImplementation((id) =>
				Promise.resolve(id === brightness.id ? brightness : id === 'group' ? null : sourceProperty),
			);
		});

		it('drops a command that was replaced before its dispatch without touching the newer window', async () => {
			const newer = await service.prepareApiCommand(update(sourceProperty.id, false), 1000);
			replaced.add(sourceProperty.id);

			await expect(service.dispatchBatch([update()], { order })).resolves.toEqual({
				success: false,
				reason,
				superseded: [sourceProperty.id],
			});
			expect(platform.processBatch).not.toHaveBeenCalled();
			expect(windows.peekGeneration(sourceProperty.id)).toBe(newer.handle.generation);
		});

		it('keeps the per-channel dispatch of a group request whose group target was replaced', async () => {
			const group = { ...sourceProperty, id: 'group' } as ChannelPropertyEntity;
			composites.register({ canHandle: (property) => property.id === group.id, plan: jest.fn() });
			replaced.add(group.id);
			const composite = jest
				.spyOn(service as unknown as { dispatchComposite: () => Promise<unknown> }, 'dispatchComposite')
				.mockResolvedValue({ success: true });

			await expect(
				service.dispatchBatch([{ ...update(), property: group }, update(brightness.id)], { order }),
			).resolves.toEqual({ success: true, superseded: [group.id] });
			expect(composite).toHaveBeenCalledWith([update(brightness.id)], expect.anything(), expect.anything());
			expect(platform.processBatch).not.toHaveBeenCalled();
		});

		it('does not report a command as replaced once it may have been sent', async () => {
			platform.processBatch.mockImplementation(() => {
				replaced.add(sourceProperty.id);
				return Promise.resolve(false);
			});

			await expect(service.dispatchBatch([update()], { order })).resolves.toEqual({
				success: false,
				reason: 'Execution failed',
			});
		});

		it('does not report a group leaf as replaced once it may have been sent', async () => {
			const group = { ...sourceProperty, id: 'group' } as ChannelPropertyEntity;
			composites.register({
				canHandle: (property) => property.id === group.id,
				plan: () =>
					Promise.resolve({
						revision: 1,
						children: [{ memberId: 'member', requestedPropertyId: group.id, update: update() }],
						isCurrent: () => Promise.resolve(true),
					}),
			});
			platform.prepareCompositeBatch = jest.fn((updates) =>
				Promise.resolve({
					updates,
					isCurrent: () => true,
					dispatch: (guard: () => boolean) => {
						if (!guard()) return Promise.resolve(false);
						replaced.add(group.id);
						return Promise.resolve(false);
					},
				}),
			);

			const result = await service.dispatchBatch([{ ...update(), property: group }], { order, ttlMs: 500 });

			expect(result.success).toBe(false);
			expect(result.superseded).toBeUndefined();
			expect(result.composite.children[0]).toMatchObject({ status: 'failed' });
		});

		it('keeps each property locked until the windows of the batch are open', async () => {
			let readback: Promise<unknown> | undefined;
			let reads = 0;
			properties.findOne.mockImplementation((id) => {
				// The first two reads are the check before the admission; brightness is admitted first.
				reads += 1;
				if (reads > 2 && id === sourceProperty.id && readback === undefined) {
					readback = coordinator.run(brightness.id, () => Promise.resolve(windows.get(brightness.id)));
				}
				return Promise.resolve(id === brightness.id ? brightness : sourceProperty);
			});

			await service.dispatchBatch([update(), update(brightness.id)], { order });
			await expect(readback).resolves.not.toBeNull();
		});

		it('does not take the window from a newer command admitted during its own admission', async () => {
			let generation: string | null = null;
			let reads = 0;
			properties.findOne.mockImplementation(() => {
				// The first read is the check before the admission.
				reads += 1;
				if (reads !== 2) return Promise.resolve(sourceProperty);
				replaced.add(sourceProperty.id);
				generation = windows.open({
					canonicalTarget: { deviceId: device.id, channelId: channel.id, propertyId: sourceProperty.id },
					requestedTargets: [],
					commandedValue: false,
					previousValue: null,
					ttlMs: 1000,
				}).generation;

				return Promise.resolve(sourceProperty);
			});

			await expect(service.dispatchBatch([update()], { order })).resolves.toMatchObject({
				success: false,
				reason,
			});
			expect(generation).not.toBeNull();
			expect(admit).not.toHaveBeenCalled();
			expect(platform.processBatch).not.toHaveBeenCalled();
			expect(windows.peekGeneration(sourceProperty.id)).toBe(generation);
		});

		it('drops a command replaced during the last ownership check and closes its window', async () => {
			admission.register({
				assertAllowed: () => {
					if (windows.peekGeneration(sourceProperty.id)) replaced.add(sourceProperty.id);
					return Promise.resolve();
				},
				tracksOrdinaryDispatch: true,
			});

			await expect(service.dispatchBatch([update()], { order })).resolves.toMatchObject({
				success: false,
				reason,
			});
			expect(platform.processBatch).not.toHaveBeenCalled();
			expect(windows.get(sourceProperty.id)).toBeNull();
		});

		it('sends the properties of a batch that were not replaced', async () => {
			properties.findOne.mockImplementationOnce(() => {
				replaced.add(sourceProperty.id);

				return Promise.resolve(sourceProperty);
			});

			await expect(service.dispatchBatch([update(), update(brightness.id)], { order })).resolves.toEqual({
				success: true,
				superseded: [sourceProperty.id],
			});
			expect(platform.processBatch).toHaveBeenCalledTimes(1);
			expect(platform.processBatch).toHaveBeenCalledWith([
				expect.objectContaining({ property: expect.objectContaining({ id: brightness.id }) }),
			]);
		});

		it.each(['value', 'ownership'])('does not count a command refused for its %s', async (cause) => {
			if (cause === 'ownership')
				admission.register({ assertAllowed: () => Promise.reject(new Error('Output is reserved')) });
			const target = update(sourceProperty.id, cause === 'value' ? 'invalid' : true);

			await service.dispatchBatch([target], { order }).catch(() => undefined);

			expect(admit).not.toHaveBeenCalled();
			expect(platform.processBatch).not.toHaveBeenCalled();
		});

		it('keeps the order of an alias and its source as one property', async () => {
			const alias = { ...sourceProperty, id: 'alias' } as ChannelPropertyEntity;
			sources.set(alias.id, sourceProperty.id);
			properties.findOne.mockImplementation((id) => Promise.resolve(id === alias.id ? alias : sourceProperty));

			await expect(service.dispatchBatch([update(alias.id)], { order })).resolves.toEqual({ success: true });
			expect(admit).toHaveBeenCalledWith([sourceProperty.id]);

			replaced.add(sourceProperty.id);
			await expect(service.dispatchBatch([update(alias.id)], { order })).resolves.toMatchObject({
				reason,
				superseded: [alias.id],
			});
		});

		it('sends the rest of a guarded batch replaced during its preparation', async () => {
			const sent: string[][] = [];
			ownershipGuard();
			platform.prepareCompositeBatch = jest.fn((updates) => {
				if (updates.length === 2) replaced.add(sourceProperty.id);

				return Promise.resolve({
					updates,
					isCurrent: () => true,
					dispatch: (guard: () => boolean) => {
						if (!guard()) return Promise.resolve(false);
						sent.push(updates.map(({ property }) => property.id));
						return Promise.resolve(true);
					},
				});
			});

			await expect(service.dispatchBatch([update(), update(brightness.id)], { order })).resolves.toEqual({
				success: true,
				superseded: [sourceProperty.id],
			});
			expect(sent).toEqual([[brightness.id]]);
		});

		it('does not send a guarded device again when a later device is replaced', async () => {
			const otherDevice = { id: 'other-device', type: 'mock' } as DeviceEntity;
			const otherChannel = { id: 'other-channel', device: otherDevice.id } as ChannelEntity;
			const other = { ...sourceProperty, id: 'other', channel: otherChannel.id } as ChannelPropertyEntity;
			const sent: string[] = [];
			properties.findOne.mockImplementation((id) => Promise.resolve(id === other.id ? other : sourceProperty));
			channels.findOne.mockImplementation((id) => Promise.resolve(id === otherChannel.id ? otherChannel : channel));
			devices.findOne.mockImplementation((id) => Promise.resolve(id === otherDevice.id ? otherDevice : device));
			ownershipGuard();
			platform.prepareCompositeBatch = jest.fn((updates) => {
				if (updates[0].property.id === other.id) replaced.add(other.id);

				return Promise.resolve({
					updates,
					isCurrent: () => true,
					dispatch: (guard: () => boolean) => {
						if (!guard()) return Promise.resolve(false);
						sent.push(...updates.map(({ property }) => property.id));
						return Promise.resolve(true);
					},
				});
			});

			await expect(service.dispatchBatch([update(), update(other.id)], { order })).resolves.toEqual({
				success: true,
				superseded: [other.id],
			});
			expect(sent).toEqual([sourceProperty.id]);
			expect(windows.get(sourceProperty.id)).not.toBeNull();
		});

		it.each(['planning', 'preparation', 'admission', 'admission of the next leaf', 'queue'])(
			'sends what is left of a composite channel replaced in part during its %s',
			async (phase) => {
				const events = { emit: jest.fn() };
				Object.assign(service, { events });
				const sent: string[][] = [];
				const groups = ['group', 'other-group'].map((id) => ({ ...sourceProperty, id }) as ChannelPropertyEntity);
				const replace = () => replaced.add('group');
				composites.register({
					canHandle: (property) => groups.some(({ id }) => id === property.id),
					plan: (updates) => {
						if (phase === 'planning') replace();

						return Promise.resolve({
							revision: 1,
							children: updates.map(({ property }) => ({
								memberId: property.id,
								requestedPropertyId: property.id,
								update: update(property.id === 'group' ? sourceProperty.id : brightness.id),
							})),
							isCurrent: () => Promise.resolve(true),
						});
					},
				});
				platform.prepareCompositeBatch = jest.fn((updates) => {
					if (phase === 'preparation') replace();
					if (phase === 'admission')
						properties.findOne.mockImplementation((id) => {
							replace();
							return Promise.resolve(id === brightness.id ? brightness : sourceProperty);
						});
					if (phase === 'admission of the next leaf')
						properties.findOne.mockImplementation((id) => {
							if (id !== brightness.id) return Promise.resolve(sourceProperty);
							if (!replaced.size && windows.peekGeneration(sourceProperty.id)) {
								replace();
								windows.open({
									canonicalTarget: { deviceId: device.id, channelId: channel.id, propertyId: sourceProperty.id },
									requestedTargets: [],
									commandedValue: false,
									previousValue: null,
									ttlMs: 1000,
								});
							}

							return Promise.resolve(brightness);
						});
					return Promise.resolve({
						updates,
						isCurrent: () => true,
						dispatch: (guard: () => boolean) => {
							if (phase === 'queue') replace();
							if (!guard()) return Promise.resolve(false);
							sent.push(updates.map(({ property }) => property.id));
							for (const { property } of updates) {
								const generation = windows.peekGeneration(property.id);
								windows.confirm(
									{ canonicalPropertyId: property.id, generation },
									{ value: true, receivedAt: Date.now() },
								);
							}
							return Promise.resolve(true);
						},
					});
				});

				const result = await service.dispatchBatch(
					groups.map((property) => ({ ...update(), property })),
					{ order, ttlMs: 1000 },
				);

				expect(sent).toEqual([[brightness.id]]);
				expect(result).toMatchObject({
					success: false,
					superseded: ['group'],
					confirmed: ['other-group'],
					composite: { status: 'partial' },
				});
				expect(result.composite.children).toHaveLength(2);
				expect(events.emit).toHaveBeenLastCalledWith(
					'DevicesModule.CompositeCommand.Completed',
					expect.objectContaining({
						targets: [
							expect.objectContaining({ propertyId: 'group' }),
							expect.objectContaining({ propertyId: 'other-group' }),
						],
					}),
				);
			},
		);

		it('does not count a cover command whose motor is not available', async () => {
			const cover = { ...channel, category: ChannelCategory.WINDOW_COVERING } as ChannelEntity;
			const position = {
				...sourceProperty,
				category: PropertyCategory.POSITION,
				channel: cover,
			} as ChannelPropertyEntity;
			properties.findOne.mockResolvedValue(position);
			Object.assign(platform, { getCoverEffectScope: () => 'motor' });
			Object.assign(properties, { getGeneration: () => 1 });
			jest.spyOn(windows, 'beginCoverEffect').mockReturnValue(null);
			Object.assign(service, {
				createAdmission: () => Promise.resolve({ canonicalPropertyId: position.id, eligible: true }),
			});
			platform.prepareCompositeBatch = jest.fn((updates) =>
				Promise.resolve({ updates, isCurrent: () => true, dispatch: jest.fn() }),
			);

			await expect(
				service.dispatchBatch([{ ...update(), channel: cover, property: position }], { order }),
			).resolves.toMatchObject({
				success: false,
				composite: {
					children: [{ status: 'unavailable', reason: 'Cover effect is reserved or capacity exceeded' }],
				},
			});
			expect(admit).not.toHaveBeenCalled();
		});

		it('does not count a command whose target changes while its windows are admitted', async () => {
			let reads = 0;
			properties.findOne.mockImplementation((id) => {
				// The first two reads are the check before the admission.
				reads += 1;
				return Promise.resolve(
					reads > 2 && id === brightness.id ? null : id === brightness.id ? brightness : sourceProperty,
				);
			});

			await expect(service.dispatchBatch([update(), update(brightness.id)], { order })).resolves.toMatchObject({
				success: false,
			});
			expect(admit).not.toHaveBeenCalled();
			expect(windows.get(sourceProperty.id)).toBeNull();
			expect(platform.processBatch).not.toHaveBeenCalled();
		});

		it('does not count a group command refused by its last check', async () => {
			const group = { ...sourceProperty, id: 'group' } as ChannelPropertyEntity;
			composites.register({
				canHandle: (property) => property.id === group.id,
				plan: () =>
					Promise.resolve({
						revision: 1,
						children: [{ memberId: 'member', update: update(), admissionCheck: () => false }],
						isCurrent: () => Promise.resolve(true),
					}),
			});
			platform.prepareCompositeBatch = jest.fn((updates) =>
				Promise.resolve({ updates, isCurrent: () => true, dispatch: jest.fn() }),
			);

			await expect(
				service.dispatchBatch([{ ...update(), property: group }], { order, ttlMs: 500 }),
			).resolves.toMatchObject({ success: false });
			expect(admit).not.toHaveBeenCalled();
		});

		it.each(['fails', 'is not current', 'cannot be read back'])(
			'does not count a group command whose preparation %s',
			async (cause) => {
				const group = { ...sourceProperty, id: 'group' } as ChannelPropertyEntity;
				const dispatch = jest.fn();
				composites.register({
					canHandle: (property) => property.id === group.id,
					plan: () =>
						Promise.resolve({
							revision: 1,
							children: [{ memberId: 'member', update: update() }],
							isCurrent: () => Promise.resolve(true),
						}),
				});
				if (cause === 'cannot be read back') platformRegistry.usesAuthoritativePropertyReadback.mockReturnValue(true);
				platform.prepareCompositeBatch = jest.fn((updates) =>
					cause === 'fails'
						? Promise.reject(new Error('Device is unreachable'))
						: Promise.resolve({ updates, isCurrent: () => cause !== 'is not current', dispatch }),
				);

				await expect(
					service.dispatchBatch([{ ...update(), property: group }], { order, ttlMs: 500 }),
				).resolves.toMatchObject({ success: false, composite: { children: [{ status: 'unavailable' }] } });
				expect(admit).not.toHaveBeenCalled();
				expect(dispatch).not.toHaveBeenCalled();
			},
		);

		it('treats the controls of one cover motor as one target', async () => {
			const cover = { ...channel, category: ChannelCategory.WINDOW_COVERING } as ChannelEntity;
			const control = (category: PropertyCategory) => ({
				...update(),
				channel: cover,
				property: { ...sourceProperty, id: category, category, channel: cover } as ChannelPropertyEntity,
			});
			Object.assign(platform, { getCoverEffectScope: () => 'motor' });
			replaced.add('cover:motor');

			await expect(service.dispatchBatch([control(PropertyCategory.TILT)], { order })).resolves.toMatchObject({
				success: false,
				reason,
				superseded: [PropertyCategory.TILT],
			});
		});

		it('leaves a command that nothing replaced on the ordinary path', async () => {
			await expect(service.dispatchBatch([update()], { order })).resolves.toEqual({ success: true });
			expect(admit).toHaveBeenCalledWith([sourceProperty.id]);
			expect(platform.processBatch).toHaveBeenCalledTimes(1);
		});

		it.each(['planning', 'preparation', 'admission', 'queue'])(
			'stops a composite command replaced during its %s',
			async (phase) => {
				const actualSend = jest.fn();
				const replace = () => replaced.add('group');
				const group = { ...sourceProperty, id: 'group' } as ChannelPropertyEntity;
				composites.register({
					canHandle: (property) => property.id === group.id,
					plan: () => {
						if (phase === 'planning') replace();
						return Promise.resolve({
							revision: 1,
							children: [
								{
									memberId: 'member',
									update: update(),
									admissionCheck: () => {
										if (phase === 'admission') throw new Error('The replaced leaf must be refused first');
										return true;
									},
								},
							],
							isCurrent: () => Promise.resolve(true),
						});
					},
				});
				platform.prepareCompositeBatch = jest.fn((updates) => {
					if (phase === 'preparation') replace();
					if (phase === 'admission')
						properties.findOne.mockImplementation(() => {
							replace();
							return Promise.resolve(sourceProperty);
						});
					return Promise.resolve({
						updates,
						isCurrent: () => true,
						dispatch: (guard: () => boolean) => {
							if (phase === 'queue') replace();
							if (!guard()) return Promise.resolve(false);
							actualSend();
							return Promise.resolve(true);
						},
					});
				});

				const result = await service.dispatchBatch([{ ...update(), property: group }], { order, ttlMs: 500 });

				expect(result.success).toBe(false);
				expect(actualSend).not.toHaveBeenCalled();
				expect(windows.get(sourceProperty.id)).toBeNull();
				if (phase === 'planning') expect(result).toEqual({ success: false, reason, superseded: ['group'] });
				else {
					expect(result).toMatchObject({ reason, superseded: ['group'] });
					expect(result.composite.children).toEqual([expect.objectContaining({ status: 'superseded', reason })]);
				}
			},
		);
	});

	describe('thermostat admission scope at physical dispatch', () => {
		let claims: VirtualThermostatClaimsService;
		let events: EventEmitter2;
		let rows: VirtualThermostatActuatorClaimEntity[];
		let readClaims: jest.Mock;
		const relayDevice = Object.assign(new ShellyNgDeviceEntity(), {
			id: 'relay-device',
			canonicalMac: 'A8032ABE5084',
		});
		const relayChannel = Object.assign(new ChannelEntity(), {
			id: 'relay-channel',
			identifier: 'switch:0',
			device: relayDevice,
		});
		const relayProperty = Object.assign(new ChannelPropertyEntity(), {
			...sourceProperty,
			id: 'relay-property',
			identifier: 'output',
			category: PropertyCategory.ON,
			channel: relayChannel,
		});
		const relay = (): IDevicePropertyData => ({
			device: relayDevice,
			channel: relayChannel,
			property: relayProperty,
			value: true,
		});
		const lightChannel = { ...channel, category: ChannelCategory.LIGHT } as ChannelEntity;
		const lightProperty = {
			...sourceProperty,
			channel: lightChannel,
			category: PropertyCategory.ON,
		} as ChannelPropertyEntity;
		const light = { device, channel: lightChannel, property: lightProperty, value: true };
		const lightIdentity = `property:${device.id}:${lightChannel.id}:${lightProperty.id}`;
		const barrier = () => {
			let resume: () => void;
			const waiting = new Promise<void>((resolve) => {
				resume = resolve;
			});
			return { waiting, resume };
		};
		const claim = (propertyId = relayProperty.id, physicalIdentity = 'shelly-ng:A8032ABE5084:switch:0:output') => {
			rows = [
				{
					id: 'claim',
					controllerId: 'thermostat',
					sourcePropertyIdentity: propertyId,
					physicalIdentity,
					state: 'reserved',
				} as VirtualThermostatActuatorClaimEntity,
			];
			claims.invalidate();
		};
		beforeEach(async () => {
			rows = [];
			events = new EventEmitter2();
			readClaims = jest.fn(() => Promise.resolve(rows));
			claims = new VirtualThermostatClaimsService(
				{ manager: { find: readClaims } } as unknown as DataSource,
				structureLock,
				{} as VirtualDependencyGraphService,
				admission,
				events,
			);
			await claims.onApplicationBootstrap();
			properties.findOne.mockImplementation((id) =>
				Promise.resolve(id === relayProperty.id ? relayProperty : sourceProperty),
			);
		});
		afterEach(() => claims.onModuleDestroy());

		it.each(['settings', 'metadata', 'reservation'])(
			'checks a queued ordinary light against its actual reservation after %s publication',
			async (change) => {
				properties.findOne.mockResolvedValue(lightProperty);
				const queued = barrier();
				const release = barrier();
				const send = jest.fn();
				platform.prepareCompositeBatch = jest.fn((updates) =>
					Promise.resolve({
						updates,
						isCurrent: () => true,
						dispatch: async (current) => {
							queued.resume();
							await release.waiting;
							if (!current()) return false;
							send();
							return true;
						},
					}),
				);
				const captured = claims.capture();
				const pending = service.dispatchBatch([light]);
				await queued.waiting;
				try {
					const write = { pending: true };
					claims.invalidate('actuation', write);
					expect(captured.isCurrent()).toBe(false);
					expect(captured.isCurrent(light)).toBe(true);
					await expect(claims.assertAllowed(light)).resolves.toBeUndefined();
					write.pending = false;
					if (change === 'metadata') events.emit(EventType.CHANNEL_PROPERTY_UPDATED, lightProperty);
					if (change === 'reservation') claim(lightProperty.id, lightIdentity);
					await claims.refresh();
					expect(captured.isCurrent(light)).toBe(change === 'settings');
				} finally {
					release.resume();
				}
				await expect(pending).resolves.toMatchObject({ success: change === 'settings' });
				expect(send).toHaveBeenCalledTimes(change === 'settings' ? 1 : 0);
				if (change === 'reservation') await expect(service.dispatchBatch([light])).rejects.toThrow('reserved');
			},
		);

		it('lets no thermostat take an output while an unprepared write to it is under way', async () => {
			properties.findOne.mockResolvedValue(lightProperty);
			const queued = barrier();
			const completeWrite = barrier();
			platform.processBatch.mockImplementationOnce(async () => {
				queued.resume();
				await completeWrite.waiting;
				return true;
			});
			const write = service.dispatchBatch([light]);
			await queued.waiting;
			const reserve = () =>
				structureLock.runExclusive(async () => {
					claims.assertNoOrdinaryDispatch({ physicalIdentity: lightIdentity });
					claim(lightProperty.id, lightIdentity);
					await claims.refresh();
				});

			await expect(reserve()).rejects.toThrow('still being sent');
			completeWrite.resume();
			await expect(write).resolves.toMatchObject({ success: true });
			await reserve();

			await expect(service.dispatchBatch([light])).rejects.toThrow('reserved');
			expect(platform.processBatch).toHaveBeenCalledTimes(1);
		});

		it('keeps structure changes and value reports running while a device answers slowly', async () => {
			properties.findOne.mockResolvedValue(lightProperty);
			const queued = barrier();
			const report = barrier();
			// Like Homey or UniFi Protect: the write ends only after the device's report was stored, and storing it needs
			// the structure lock while a structure change is already queued.
			platform.processBatch.mockImplementationOnce(async () => {
				queued.resume();
				await report.waiting;
				return true;
			});
			const write = service.dispatchBatch([light]);
			await queued.waiting;
			const change = structureLock.runExclusive(() => Promise.resolve('changed'));
			void structureLock.runShared(() => Promise.resolve(report.resume()));

			await expect(change).resolves.toBe('changed');
			await expect(write).resolves.toEqual({ success: true });
		});

		it('keeps an output closed to a thermostat until a platform past its limit has really ended', async () => {
			properties.findOne.mockResolvedValue(lightProperty);
			jest.useFakeTimers();
			try {
				const completeWrite = barrier();
				platform.processBatch.mockImplementationOnce(async () => {
					await completeWrite.waiting;
					return true;
				});
				const write = service.dispatchBatch([light]);
				await jest.advanceTimersByTimeAsync(PLATFORM_ANSWER_LIMIT_MS);

				await expect(write).resolves.toEqual({ success: false, reason: 'The device did not answer in time' });
				const reserve = () => claims.assertNoOrdinaryDispatch({ physicalIdentity: lightIdentity });
				expect(reserve).toThrow('still being sent');
				completeWrite.resume();
				await jest.advanceTimersByTimeAsync(0);
				expect(reserve).not.toThrow();
			} finally {
				jest.useRealTimers();
			}
		});

		it.each(['not-ready', 'paused-refresh', 'failed-refresh', 'epoch-change'])(
			'dispatches an unrelated output with a pre-await entry during %s',
			async (state) => {
				if (state === 'not-ready') claims.invalidate();
				const entry = PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, admission.capture());
				let complete: (value: VirtualThermostatActuatorClaimEntity[]) => void;
				let refreshing: Promise<void> | undefined;
				claims.invalidate();
				if (state === 'paused-refresh') {
					readClaims.mockImplementationOnce(
						() =>
							new Promise<VirtualThermostatActuatorClaimEntity[]>((resolve) => {
								complete = resolve;
							}),
					);
					refreshing = claims.refresh();
				} else if (state === 'failed-refresh') {
					readClaims.mockRejectedValueOnce(new Error('catalog unavailable'));
					await expect(claims.refresh()).rejects.toThrow('catalog unavailable');
				} else if (state === 'epoch-change') await claims.refresh();
				try {
					await expect(service.dispatchBatch([update()], { commandEntry: entry })).resolves.toEqual({ success: true });
					expect(platform.processBatch).toHaveBeenCalledTimes(1);
					expect(admission.capture().isCurrent()).toBe(state === 'epoch-change');
				} finally {
					entry.dispose();
					if (refreshing !== undefined) {
						complete([]);
						await refreshing;
					}
				}
			},
		);

		it.each([false, true])(
			'dispatches an unclaimed switch when the provider offers no prepared batch (optional method: %s)',
			async (hasMethod) => {
				sourceProperty.category = PropertyCategory.ON;
				try {
					if (hasMethod)
						platform.prepareCompositeBatch = jest.fn((_updates: IDevicePropertyData[]) => Promise.resolve(null));
					await expect(service.dispatchBatch([update()])).resolves.toEqual({ success: true });
					expect(platform.processBatch).toHaveBeenCalledTimes(1);
				} finally {
					delete sourceProperty.category;
				}
			},
		);

		it('rejects claimable outputs and by-property aliases during reconciliation', async () => {
			claim(sourceProperty.id);
			await claims.refresh();
			claims.invalidate();
			expect(claims.requiresGuardedDispatch(update())).toBe(true);
			await expect(service.dispatchBatch([update()])).rejects.toThrow('reconciling');
			await expect(service.dispatchBatch([relay()])).rejects.toThrow('reconciling');
			expect(platform.processBatch).not.toHaveBeenCalled();
		});

		it('rejects an alias whose canonical source is claimable during reconciliation', async () => {
			sources.set(sourceProperty.id, relayProperty.id);
			claims.invalidate();
			await expect(service.dispatchBatch([update()])).rejects.toThrow('reconciling');
			expect(platform.processBatch).not.toHaveBeenCalled();
		});

		it('rejects an ordinary mixed batch before any unrelated output is sent', async () => {
			claims.invalidate();
			await expect(service.dispatchBatch([update(), relay()])).rejects.toThrow('reconciling');
			expect(platform.processBatch).not.toHaveBeenCalled();
		});

		it('revokes a captured property alias even after its old claim disappears', async () => {
			claim(sourceProperty.id);
			await claims.refresh();
			const entry = PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, admission.capture());
			rows = [];
			claims.invalidate();
			await claims.refresh();
			try {
				await expect(service.dispatchBatch([update()], { commandEntry: entry })).rejects.toThrow('changed or expired');
				expect(platform.processBatch).not.toHaveBeenCalled();
			} finally {
				entry.dispose();
			}
		});

		it('rejects a newly claimed property alias after capturing unrelated absence', async () => {
			const entry = PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, admission.capture());
			properties.findOne.mockImplementationOnce(async () => {
				claim(sourceProperty.id);
				await claims.refresh();
				return sourceProperty;
			});
			try {
				await expect(service.dispatchBatch([update()], { commandEntry: entry })).rejects.toThrow('reserved');
				expect(platform.processBatch).not.toHaveBeenCalled();
			} finally {
				entry.dispose();
			}
		});

		it('rejects a claimable capture after catalog epochs change during metadata awaits', async () => {
			const entry = PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, admission.capture());
			properties.findOne.mockImplementationOnce(async () => {
				claims.invalidate();
				await claims.refresh();
				return relayProperty;
			});
			try {
				await expect(service.dispatchBatch([relay()], { commandEntry: entry })).rejects.toThrow('changed or expired');
				expect(platform.processBatch).not.toHaveBeenCalled();
			} finally {
				entry.dispose();
			}
		});

		it.each([false, true])('fences a queued claimable send after new ownership (composite: %s)', async (composite) => {
			let queued: () => void, release: () => void;
			const ready = new Promise<void>((resolve) => {
				queued = resolve;
			});
			const barrier = new Promise<void>((resolve) => {
				release = resolve;
			});
			const actualSend = jest.fn();
			platform.prepareCompositeBatch = jest.fn((updates) =>
				Promise.resolve({
					updates,
					isCurrent: () => true,
					dispatch: async (guard) => {
						queued();
						await barrier;
						if (!guard()) return false;
						actualSend();
						return true;
					},
				}),
			);
			if (composite)
				composites.register({
					canHandle: (property) => property.id === sourceProperty.id,
					plan: () =>
						Promise.resolve({
							revision: 1,
							isCurrent: () => Promise.resolve(true),
							children: [{ memberId: 'relay', update: relay() }],
						}),
				});
			const command = service.dispatchBatch([composite ? update() : relay()], { ttlMs: 1000 });
			await ready;
			claim();
			await claims.refresh();
			release();
			await expect(command).resolves.toMatchObject({ success: false });
			expect(actualSend).not.toHaveBeenCalled();
		});

		it('confirms unrelated composite members while claimable members remain closed', async () => {
			claims.invalidate();
			const aggregate = { ...sourceProperty, id: 'aggregate' } as ChannelPropertyEntity;
			composites.register({
				canHandle: (property) => property.id === aggregate.id,
				plan: () =>
					Promise.resolve({
						revision: 1,
						isCurrent: () => Promise.resolve(true),
						children: [
							{ memberId: 'unrelated', update: update() },
							{ memberId: 'relay', update: relay() },
						],
					}),
			});
			const sent: string[] = [];
			platform.prepareCompositeBatch = jest.fn((updates) =>
				Promise.resolve({
					updates,
					isCurrent: () => true,
					dispatch: (guard) => {
						if (!guard()) return Promise.resolve(false);
						for (const leaf of updates) {
							sent.push(leaf.property.id);
							windows.confirm(
								{ canonicalPropertyId: leaf.property.id, generation: windows.peekGeneration(leaf.property.id) },
								{ value: leaf.value, receivedAt: Date.now() },
							);
						}
						return Promise.resolve(true);
					},
				}),
			);
			const result = await service.dispatchBatch([{ ...update(), property: aggregate }], { ttlMs: 1000 });
			expect(result.composite).toMatchObject({
				status: 'partial',
				children: [
					{ memberId: 'unrelated', status: 'confirmed' },
					{ memberId: 'relay', status: 'failed' },
				],
			});
			expect(sent).toEqual([sourceProperty.id]);
		});

		it('rejects stale registry membership even if the same guard is removed and re-added', async () => {
			const guard = { assertAllowed: () => Promise.resolve() };
			const unregister = admission.register(guard);
			const entry = PropertyCommandEntrySnapshot.capture(windows, () => undefined, false, admission.capture());
			unregister();
			admission.register(guard);
			try {
				await expect(service.dispatchBatch([update()], { commandEntry: entry })).resolves.toMatchObject({
					success: false,
				});
				expect(platform.processBatch).not.toHaveBeenCalled();
			} finally {
				entry.dispose();
			}
		});
	});
});
