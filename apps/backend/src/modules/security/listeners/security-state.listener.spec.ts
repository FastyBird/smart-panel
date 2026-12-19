/* eslint-disable @typescript-eslint/unbound-method */
import { Repository, SelectQueryBuilder } from 'typeorm';

import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { ChannelCategory, PropertyCategory } from '../../devices/devices.constants';
import { ChannelEntity, ChannelPropertyEntity } from '../../devices/entities/devices.entity';
import { StorageService } from '../../storage/services/storage.service';
import { SecurityStatusModel } from '../models/security-status.model';
import {
	AlarmState,
	ArmedState,
	EventType,
	SECURITY_STARTUP_MAX_WAIT_MS,
	SECURITY_STARTUP_POLL_MS,
	SECURITY_STATE_DEBOUNCE_MS,
	SECURITY_STATE_MAX_WAIT_MS,
	SECURITY_STATE_RETRY_MS,
} from '../security.constants';
import { SecurityAggregatorService } from '../services/security-aggregator.service';
import { SecurityAlertAckService } from '../services/security-alert-ack.service';
import { SecurityEventsService } from '../services/security-events.service';
import { DetectionRulesLoaderService } from '../spec/detection-rules-loader.service';

import { SecurityStateListener } from './security-state.listener';

describe('SecurityStateListener', () => {
	let watchedCategories: { channels: Set<string>; properties: Set<string> };
	let module: TestingModule | undefined;
	let listener: SecurityStateListener;
	let channelRepository: jest.Mocked<Repository<ChannelEntity>>;
	let aggregator: jest.Mocked<SecurityAggregatorService>;
	let channelQueryBuilder: { where: jest.Mock; getOne: jest.Mock };
	let eventEmitter: jest.Mocked<EventEmitter2>;
	let storageService: { isPrimaryAvailable: jest.Mock };

	// A property whose category the listener cares about. Its channel is a plain id string, matching
	// how the entity is shaped once loaded off a relation that was not eagerly joined.
	const sensorProperty: ChannelPropertyEntity = {
		id: 'property-1',
		category: PropertyCategory.STATE,
		channel: 'channel-1',
	} as unknown as ChannelPropertyEntity;

	/** Answers the listener's channel lookup with the given category. */
	const channelIn = (category: ChannelCategory): void => {
		channelQueryBuilder.getOne.mockResolvedValue({ category });
	};

	beforeEach(async () => {
		// The resolved channel deliberately carries a non-security category by default: a relevant
		// property should reach this lookup and then stop right after it (see the supplementary case
		// below), without falling through to scheduleStateRecalculation()'s debounced setTimeout.
		watchedCategories = { channels: new Set(), properties: new Set() };
		storageService = { isPrimaryAvailable: jest.fn().mockReturnValue(true) };

		channelQueryBuilder = {
			where: jest.fn().mockReturnThis(),
			getOne: jest.fn().mockResolvedValue({ category: ChannelCategory.ELECTRICAL_ENERGY }),
		};

		const mockChannelQueryBuilder = channelQueryBuilder as unknown as SelectQueryBuilder<ChannelEntity>;

		module = await Test.createTestingModule({
			providers: [
				SecurityStateListener,
				{
					provide: getRepositoryToken(ChannelEntity),
					useValue: {
						createQueryBuilder: jest.fn().mockReturnValue(mockChannelQueryBuilder),
					},
				},
				{
					provide: SecurityAggregatorService,
					useValue: {
						aggregateWithErrors: jest.fn().mockResolvedValue({
							status: { activeAlerts: [], armedState: null, alarmState: null },
							providerErrors: 0,
							undecidedAlertIds: [],
						}),
					},
				},
				{
					provide: SecurityEventsService,
					useValue: { recordAlertTransitions: jest.fn() },
				},
				{
					provide: SecurityAlertAckService,
					useValue: {
						findByIds: jest.fn().mockResolvedValue([]),
						resetAcknowledgement: jest.fn(),
						cleanupStale: jest.fn(),
					},
				},
				{
					provide: EventEmitter2,
					useValue: { emit: jest.fn() },
				},
				{
					provide: DetectionRulesLoaderService,
					useValue: { getWatchedCategories: () => watchedCategories },
				},
				{ provide: StorageService, useValue: storageService },
			],
		}).compile();

		listener = module.get<SecurityStateListener>(SecurityStateListener);
		channelRepository = module.get(getRepositoryToken(ChannelEntity));
		aggregator = module.get(SecurityAggregatorService);
		eventEmitter = module.get(EventEmitter2);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.useRealTimers();
		jest.clearAllMocks();
	});

	/** Lets the recalculation in progress settle: it chains through several awaits, none of them timer-based. */
	const settle = async (): Promise<void> => {
		for (let turn = 0; turn < 40; turn++) {
			await Promise.resolve();
		}
	};

	/** Runs the check that follows the start of the application */
	const start = async (): Promise<void> => {
		listener.onApplicationBootstrap();

		await settle();
	};

	/** Fires the global debounce and lets the recalculation it starts settle. */
	const flushDebounce = async (): Promise<void> => {
		jest.advanceTimersByTime(SECURITY_STATE_DEBOUNCE_MS);

		await settle();
	};

	// -- the asymmetric projection case (P1) ---------------------------------------------------------
	//
	// A virtual device links a source property into a channel of the *user's* choosing, so a source in
	// a non-security-relevant channel can be projected into a security-relevant one. The source event
	// is then filtered out on channel category by processPropertyChange(), which means the projected
	// event is the only payload carrying the security-relevant classification. The projection guard
	// that used to sit in handlePropertyValueSet discarded exactly that payload, so nothing scheduled a
	// recalculation and the alarm stayed stale. Both assertions below fail against that version: the
	// guard returned before the channel lookup ever happened.

	describe('recalculation', () => {
		beforeEach(async () => {
			await start();
			aggregator.aggregateWithErrors.mockClear();
			eventEmitter.emit.mockClear();
		});

		it('recalculates for a projected property whose channel is security-relevant', async () => {
			jest.useFakeTimers();
			channelIn(ChannelCategory.MOTION);

			await listener.handlePropertyValueSet(sensorProperty);

			expect(channelRepository.createQueryBuilder).toHaveBeenCalled();

			await flushDebounce();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalled();
		});

		// The discriminator for the case above: it would also pass if the listener simply recalculated for
		// every value-set it ever saw. A projection into a channel the security module does not care about
		// must still cost nothing beyond the lookup — the category filter is what decides, exactly as it
		// does for a source property.
		it('does not recalculate for a projected property whose channel is not security-relevant', async () => {
			jest.useFakeTimers();
			channelIn(ChannelCategory.ELECTRICAL_ENERGY);

			await listener.handlePropertyValueSet(sensorProperty);

			await flushDebounce();

			expect(aggregator.aggregateWithErrors).not.toHaveBeenCalled();
		});

		// Camera detections: one channel per type, so both the detection and the type it reports must
		// reach a recalculation, or a person alert waits for the next unrelated change.
		it.each([
			[ChannelCategory.OBJECT_DETECTION, PropertyCategory.DETECTED],
			[ChannelCategory.OBJECT_DETECTION, PropertyCategory.OBJECT_TYPE],
			[ChannelCategory.SOUND_DETECTION, PropertyCategory.DETECTED],
			[ChannelCategory.SOUND_DETECTION, PropertyCategory.SOUND_TYPE],
		])('recalculates for a %s channel when its %s changes', async (channelCategory, propertyCategory) => {
			jest.useFakeTimers();
			channelIn(channelCategory);

			await listener.handlePropertyValueSet({
				id: 'property-3',
				category: propertyCategory,
				channel: 'channel-3',
			} as unknown as ChannelPropertyEntity);

			await flushDebounce();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalled();
		});

		it.each([ChannelCategory.OBJECT_DETECTION, ChannelCategory.SOUND_DETECTION])(
			'recalculates when a %s channel is created',
			async (category) => {
				jest.useFakeTimers();

				listener.handleChannelChanged({ category } as ChannelEntity);

				await flushDebounce();

				expect(aggregator.aggregateWithErrors).toHaveBeenCalled();
			},
		);

		// A loaded rule may guard on a property outside the fixed list (a user rule on `distance`, say). Its
		// changes must recalculate too, or the alert keeps its last state until an unrelated event.
		it('recalculates for a property that a loaded rule reads outside the fixed list', async () => {
			jest.useFakeTimers();
			watchedCategories.properties.add(PropertyCategory.DISTANCE);
			channelIn(ChannelCategory.MOTION);

			await listener.handlePropertyValueSet({
				id: 'property-4',
				category: PropertyCategory.DISTANCE,
				channel: 'channel-4',
			} as unknown as ChannelPropertyEntity);

			await flushDebounce();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalled();
		});

		it('ignores a property outside the fixed list that no loaded rule reads', async () => {
			await listener.handlePropertyValueSet({
				id: 'property-4',
				category: PropertyCategory.DISTANCE,
				channel: 'channel-4',
			} as unknown as ChannelPropertyEntity);

			expect(channelRepository.createQueryBuilder).not.toHaveBeenCalled();
		});

		it('recalculates for a channel category that a loaded rule reads outside the fixed list', async () => {
			jest.useFakeTimers();
			watchedCategories.channels.add(ChannelCategory.DOORBELL);

			listener.handleChannelChanged({ category: ChannelCategory.DOORBELL } as ChannelEntity);

			await flushDebounce();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalled();
		});

		// A guard on a property that never goes quiet must not hold back the alerts of every other sensor.
		it('recalculates within the maximum wait while changes keep arriving', async () => {
			jest.useFakeTimers();

			const step = SECURITY_STATE_DEBOUNCE_MS - 50;

			for (let elapsed = 0; elapsed < SECURITY_STATE_MAX_WAIT_MS; elapsed += step) {
				expect(aggregator.aggregateWithErrors).not.toHaveBeenCalled();

				listener.handleModuleReset();
				await jest.advanceTimersByTimeAsync(step);
			}

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(1);
		});

		it('still folds a burst of changes into one recalculation', async () => {
			jest.useFakeTimers();

			for (let change = 0; change < 5; change++) {
				listener.handleModuleReset();
				await jest.advanceTimersByTimeAsync(10);
			}

			await jest.advanceTimersByTimeAsync(SECURITY_STATE_MAX_WAIT_MS * 2);

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(1);
		});

		it('keeps at most one recalculation waiting behind a slow one', async () => {
			jest.useFakeTimers();

			const result = {
				status: { activeAlerts: [], armedState: null, alarmState: null } as unknown as SecurityStatusModel,
				providerErrors: 0,
				undecidedAlertIds: [],
			};
			let finish: () => void = () => {};

			aggregator.aggregateWithErrors.mockImplementationOnce(
				() => new Promise((resolve) => (finish = () => resolve(result))),
			);

			for (let change = 0; change < 4; change++) {
				listener.handleModuleReset();
				await jest.advanceTimersByTimeAsync(SECURITY_STATE_DEBOUNCE_MS);
			}

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(1);

			finish();
			await jest.advanceTimersByTimeAsync(0);

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(2);

			// And a later change still gets its own run.
			listener.handleModuleReset();
			await jest.advanceTimersByTimeAsync(SECURITY_STATE_DEBOUNCE_MS);

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(3);
		});

		// -- supplementary case -----------------------------------------------------------------------
		// Pinned by the original task's self-review checklist ("do not change what the aggregator does with
		// non-projected properties"): a relevant property still reaches the channel lookup.
		it('still looks up the channel for a property with a relevant category', async () => {
			await listener.handlePropertyValueSet(sensorProperty);

			expect(channelRepository.createQueryBuilder).toHaveBeenCalled();
		});

		// The in-memory category filter still short-circuits ahead of the lookup, so the removal of the
		// projection guard did not turn every value-set in the system into a database round trip.
		it('rejects an irrelevant property category before any channel lookup', async () => {
			await listener.handlePropertyValueSet({
				id: 'property-2',
				category: PropertyCategory.BRIGHTNESS,
				channel: 'channel-1',
			} as unknown as ChannelPropertyEntity);

			expect(channelRepository.createQueryBuilder).not.toHaveBeenCalled();
		});

		// CREATED/UPDATED/DELETED/RESET are never re-emitted for a projection, and must not be swallowed
		// either — e.g. removing a virtual device's linked motion sensor still needs to clear a stale
		// triggered/alarm state via CHANNEL_PROPERTY_DELETED.
		it('still looks up the channel for a property changed via create/update/delete/reset', async () => {
			await listener.handlePropertyChanged(sensorProperty);

			expect(channelRepository.createQueryBuilder).toHaveBeenCalled();
		});
		// -- typed state transitions ------------------------------------------------------------------
	});

	describe('state transitions', () => {
		const statusWith = (
			armedState: ArmedState | null,
			alarmState: AlarmState | null,
			providerErrors = 0,
		): { status: unknown; providerErrors: number; undecidedAlertIds: string[] } => ({
			status: { activeAlerts: [], armedState, alarmState },
			providerErrors,
			undecidedAlertIds: [],
		});

		/** Runs one recalculation with the given result, the way the start-up seed does */
		const recalculate = async (result: {
			status: unknown;
			providerErrors: number;
			undecidedAlertIds: string[];
		}): Promise<void> => {
			aggregator.aggregateWithErrors.mockResolvedValueOnce(
				result as Awaited<ReturnType<SecurityAggregatorService['aggregateWithErrors']>>,
			);

			await start();
		};

		const transitions = (): unknown[] =>
			eventEmitter.emit.mock.calls
				.filter(([event]) => event === EventType.SECURITY_STATE_CHANGED)
				.map(([, payload]) => payload as unknown);

		it('takes the state found at start-up as the baseline, not as a transition', async () => {
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.IDLE));

			expect(transitions()).toEqual([]);
			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.SECURITY_STATUS, expect.anything());
		});

		it('emits one transition for each state that changed, and none for a recalculation that changed nothing', async () => {
			await recalculate(statusWith(ArmedState.DISARMED, AlarmState.IDLE));
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.IDLE));
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.IDLE));
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.TRIGGERED));

			expect(transitions()).toEqual([
				{ kind: 'armed', from: ArmedState.DISARMED, to: ArmedState.ARMED_AWAY },
				{ kind: 'alarm', from: AlarmState.IDLE, to: AlarmState.TRIGGERED },
			]);
			// The whole status still goes out on every recalculation, as before
			expect(eventEmitter.emit.mock.calls.filter(([event]) => event === EventType.SECURITY_STATUS)).toHaveLength(4);
		});

		it('emits both transitions of a recalculation that changed both states', async () => {
			await recalculate(statusWith(ArmedState.ARMED_NIGHT, AlarmState.IDLE));
			await recalculate(statusWith(ArmedState.DISARMED, AlarmState.SILENCED));

			expect(transitions()).toEqual([
				{ kind: 'armed', from: ArmedState.ARMED_NIGHT, to: ArmedState.DISARMED },
				{ kind: 'alarm', from: AlarmState.IDLE, to: AlarmState.SILENCED },
			]);
		});

		it('does not take a state lost to a failing provider as a transition', async () => {
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.IDLE));
			await recalculate(statusWith(null, null, 1));
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.IDLE));

			expect(transitions()).toEqual([]);
		});

		it('does not take the state of a failed start-up read as the baseline', async () => {
			// The devices could not be read when the backend started: nothing is known yet
			await recalculate(statusWith(null, null, 1));
			// The alarm was armed and triggered all along; the first good read is the baseline, not a change
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.TRIGGERED));

			expect(transitions()).toEqual([]);

			await recalculate(statusWith(ArmedState.DISARMED, AlarmState.IDLE));

			expect(transitions()).toEqual([
				{ kind: 'armed', from: ArmedState.ARMED_AWAY, to: ArmedState.DISARMED },
				{ kind: 'alarm', from: AlarmState.TRIGGERED, to: AlarmState.IDLE },
			]);
		});

		it('sets the baseline of each state from the first read that knows it', async () => {
			// A failing provider: the armed state was read, the alarm state was not
			await recalculate(statusWith(ArmedState.ARMED_HOME, null, 1));
			await recalculate(statusWith(ArmedState.ARMED_HOME, AlarmState.PENDING));

			expect(transitions()).toEqual([]);

			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.TRIGGERED));

			expect(transitions()).toEqual([
				{ kind: 'armed', from: ArmedState.ARMED_HOME, to: ArmedState.ARMED_AWAY },
				{ kind: 'alarm', from: AlarmState.PENDING, to: AlarmState.TRIGGERED },
			]);
		});

		it('still emits a transition when the acknowledgements of the alerts can not be read', async () => {
			const findByIds = module?.get(SecurityAlertAckService).findByIds as jest.Mock;

			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.IDLE));

			findByIds.mockRejectedValue(new Error('Database is locked'));

			await recalculate({
				status: {
					activeAlerts: [{ id: 'alarm:intrusion', timestamp: '2026-11-13T10:00:00.000Z' }],
					armedState: ArmedState.ARMED_AWAY,
					alarmState: AlarmState.TRIGGERED,
				},
				providerErrors: 0,
				undecidedAlertIds: [],
			});

			expect(transitions()).toEqual([{ kind: 'alarm', from: AlarmState.IDLE, to: AlarmState.TRIGGERED }]);
		});

		it('takes a state that is gone while every provider answered as a transition to none', async () => {
			await recalculate(statusWith(ArmedState.ARMED_AWAY, AlarmState.IDLE));
			await recalculate(statusWith(null, AlarmState.IDLE));

			expect(transitions()).toEqual([{ kind: 'armed', from: ArmedState.ARMED_AWAY, to: null }]);
		});
	});

	describe('start-up', () => {
		const ALERT_ID = 'sensor:device-1:smoke';
		const RAISED_AT = '2026-12-01T10:00:00.000Z';

		const result = (activeAlerts: unknown[], undecidedAlertIds: string[] = []) =>
			({
				status: { activeAlerts, armedState: ArmedState.ARMED_AWAY, alarmState: AlarmState.IDLE },
				providerErrors: 0,
				undecidedAlertIds,
			}) as unknown as Awaited<ReturnType<SecurityAggregatorService['aggregateWithErrors']>>;

		const acks = () => module?.get<Record<string, jest.Mock>>(SecurityAlertAckService) ?? {};

		it('checks nothing until the primary storage is connected', async () => {
			jest.useFakeTimers();
			storageService.isPrimaryAvailable.mockReturnValue(false);

			await start();
			jest.advanceTimersByTime(SECURITY_STARTUP_POLL_MS * 3);
			await settle();

			expect(aggregator.aggregateWithErrors).not.toHaveBeenCalled();
			expect(acks().cleanupStale).not.toHaveBeenCalled();

			storageService.isPrimaryAvailable.mockReturnValue(true);
			jest.advanceTimersByTime(SECURITY_STARTUP_POLL_MS);
			await settle();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(1);
		});

		it('checks a change reported during the wait, without taking unknown states for real ones', async () => {
			jest.useFakeTimers();
			storageService.isPrimaryAvailable.mockReturnValue(false);

			const record = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService).recordAlertTransitions;
			const unknownAlarm = 'alarm:device-2:intrusion';
			const report = async (
				activeAlerts: unknown[],
				armedState: ArmedState | null,
				alarmState: AlarmState,
				undecidedAlertIds: string[],
			): Promise<void> => {
				aggregator.aggregateWithErrors.mockResolvedValueOnce({
					status: { activeAlerts, armedState, alarmState },
					providerErrors: 0,
					undecidedAlertIds,
				} as unknown as Awaited<ReturnType<SecurityAggregatorService['aggregateWithErrors']>>);
				listener.handleModuleReset();
				await flushDebounce();
			};
			const transitions = () =>
				eventEmitter.emit.mock.calls.filter(([event]) => event === EventType.SECURITY_STATE_CHANGED);

			await start();

			// Smoke starts and ends before the storage connects; the alarm device has not reported
			await report([{ id: ALERT_ID, timestamp: RAISED_AT }], null, AlarmState.IDLE, [unknownAlarm]);
			await report([], null, AlarmState.IDLE, [unknownAlarm]);

			expect(record).toHaveBeenNthCalledWith(
				1,
				[expect.objectContaining({ id: ALERT_ID })],
				undefined,
				undefined,
				[unknownAlarm],
				[],
				false,
			);
			expect(record).toHaveBeenNthCalledWith(2, [], undefined, undefined, [unknownAlarm], [], false);

			// The alarm device reports idle, then an alarm: the first is the baseline, the second a change
			await report([], null, AlarmState.IDLE, []);
			expect(transitions()).toEqual([]);

			await report([], null, AlarmState.TRIGGERED, []);
			expect(transitions()).toEqual([
				[EventType.SECURITY_STATE_CHANGED, { kind: 'alarm', from: AlarmState.IDLE, to: AlarmState.TRIGGERED }],
			]);

			// The storage connects: the armed state it holds is the baseline as well
			aggregator.aggregateWithErrors.mockResolvedValueOnce({
				...result([]),
				status: { activeAlerts: [], armedState: ArmedState.ARMED_AWAY, alarmState: AlarmState.TRIGGERED },
			} as unknown as Awaited<ReturnType<SecurityAggregatorService['aggregateWithErrors']>>);
			storageService.isPrimaryAvailable.mockReturnValue(true);
			jest.advanceTimersByTime(SECURITY_STARTUP_POLL_MS);
			await settle();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(5);
			expect(transitions()).toHaveLength(1);
		});

		it('goes on without the primary storage after the longest wait', async () => {
			jest.useFakeTimers();
			storageService.isPrimaryAvailable.mockReturnValue(false);

			await start();
			jest.advanceTimersByTime(SECURITY_STARTUP_MAX_WAIT_MS + SECURITY_STARTUP_POLL_MS);
			await settle();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(1);
		});

		it('keeps unknown states unknown after the longest wait, until the storage connects', async () => {
			jest.useFakeTimers();
			storageService.isPrimaryAvailable.mockReturnValue(false);

			const unknown = { ...result([], ['alarm:device-2:intrusion']) };

			unknown.status = { activeAlerts: [], armedState: null, alarmState: AlarmState.IDLE } as never;
			aggregator.aggregateWithErrors.mockResolvedValueOnce(unknown);

			await start();
			jest.advanceTimersByTime(SECURITY_STARTUP_MAX_WAIT_MS + SECURITY_STARTUP_POLL_MS);
			await settle();

			// The storage connects later and shows that the alarm was armed and triggered all along
			const stored = result([]);

			stored.status = {
				activeAlerts: [],
				armedState: ArmedState.ARMED_AWAY,
				alarmState: AlarmState.TRIGGERED,
			} as never;
			storageService.isPrimaryAvailable.mockReturnValue(true);
			aggregator.aggregateWithErrors.mockResolvedValueOnce(stored);
			listener.handleModuleReset();
			await flushDebounce();

			expect(aggregator.aggregateWithErrors).toHaveBeenCalledTimes(2);
			expect(eventEmitter.emit).not.toHaveBeenCalledWith(EventType.SECURITY_STATE_CHANGED, expect.anything());
		});

		it('schedules nothing when a check fails after the application shut down', async () => {
			jest.useFakeTimers();

			let fail: (error: Error) => void = () => {};

			acks().findByIds.mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)));
			aggregator.aggregateWithErrors.mockResolvedValueOnce(result([{ id: ALERT_ID, timestamp: RAISED_AT }]));

			await start();
			listener.onModuleDestroy();
			fail(new Error('Database is closed'));
			await settle();

			expect(jest.getTimerCount()).toBe(0);
		});

		it('names an acknowledged alert that started again', async () => {
			acks().findByIds.mockResolvedValue([
				{ id: ALERT_ID, acknowledged: true, lastEventAt: new Date('2026-12-01T09:00:00Z') },
			]);
			aggregator.aggregateWithErrors.mockResolvedValueOnce(result([{ id: ALERT_ID, timestamp: RAISED_AT }]));

			await start();

			const events = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService);

			expect(events?.recordAlertTransitions).toHaveBeenCalledWith(
				[expect.objectContaining({ id: ALERT_ID, acknowledged: false })],
				ArmedState.ARMED_AWAY,
				AlarmState.IDLE,
				[],
				[ALERT_ID],
				false,
			);
			expect(acks().resetAcknowledgement).toHaveBeenCalledTimes(1);
		});

		it('stops waiting when the application shuts down', async () => {
			jest.useFakeTimers();
			storageService.isPrimaryAvailable.mockReturnValue(false);

			await start();
			listener.onModuleDestroy();
			jest.advanceTimersByTime(SECURITY_STARTUP_MAX_WAIT_MS * 2);
			await settle();

			expect(aggregator.aggregateWithErrors).not.toHaveBeenCalled();
		});

		it('records nothing while the acknowledgements can not be read, and checks again later', async () => {
			jest.useFakeTimers();

			const record = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService).recordAlertTransitions;

			acks().findByIds.mockRejectedValueOnce(new Error('Database is locked'));
			aggregator.aggregateWithErrors.mockResolvedValue(result([{ id: ALERT_ID, timestamp: RAISED_AT }]));

			await start();

			expect(record).not.toHaveBeenCalled();

			jest.advanceTimersByTime(SECURITY_STATE_RETRY_MS);
			await flushDebounce();

			expect(record).toHaveBeenCalledTimes(1);
		});

		it('still records an alert that ended while the acknowledgements could not be read', async () => {
			jest.useFakeTimers();

			const record = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService).recordAlertTransitions;

			acks().findByIds.mockRejectedValueOnce(new Error('Database is locked'));
			aggregator.aggregateWithErrors
				.mockResolvedValueOnce(result([{ id: ALERT_ID, timestamp: RAISED_AT }]))
				.mockResolvedValue(result([]));

			await start();

			for (let wait = 0; wait < 2; wait++) {
				listener.handleModuleReset();
				await flushDebounce();
			}

			// Raised, then ended, and only once
			expect(record?.mock.calls.map(([alerts]: [{ id: string }[]]) => alerts.map(({ id }) => id))).toEqual([
				[ALERT_ID],
				[],
				[],
			]);
		});

		it('still records an alert that ended after recording it failed', async () => {
			jest.useFakeTimers();

			const record = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService).recordAlertTransitions;

			record?.mockRejectedValueOnce(new Error('Database is locked'));
			aggregator.aggregateWithErrors
				.mockResolvedValueOnce(result([{ id: ALERT_ID, timestamp: RAISED_AT }]))
				.mockResolvedValue(result([]));

			await start();

			jest.advanceTimersByTime(SECURITY_STATE_RETRY_MS);
			await flushDebounce();

			// The failed call, then the alert once more, then as ended
			expect(record?.mock.calls.map(([alerts]: [{ id: string }[]]) => alerts.map(({ id }) => id))).toEqual([
				[ALERT_ID],
				[ALERT_ID],
				[],
			]);
		});

		it('checks again later after a read failed, and says so when it records the alerts', async () => {
			jest.useFakeTimers();

			const record = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService).recordAlertTransitions;

			aggregator.aggregateWithErrors
				.mockResolvedValueOnce({ ...result([]), providerErrors: 1 })
				.mockResolvedValue(result([{ id: ALERT_ID, timestamp: RAISED_AT }]));

			await start();

			for (let wait = 0; wait < 2; wait++) {
				jest.advanceTimersByTime(SECURITY_STATE_RETRY_MS);
				await flushDebounce();
			}

			expect(record?.mock.calls.map((call: unknown[]) => call[5])).toEqual([true, false]);
		});

		it('keeps the acknowledgements until the alerts are recorded, and retries when they can not be updated', async () => {
			jest.useFakeTimers();

			const record = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService).recordAlertTransitions;

			aggregator.aggregateWithErrors.mockResolvedValue(result([]));
			record?.mockRejectedValueOnce(new Error('Database is locked'));
			acks().cleanupStale.mockRejectedValueOnce(new Error('Database is locked'));

			await start();

			expect(acks().cleanupStale).not.toHaveBeenCalled();

			for (let wait = 0; wait < 3; wait++) {
				jest.advanceTimersByTime(SECURITY_STATE_RETRY_MS);
				await flushDebounce();
			}

			// Failed once, then done, and no check after that
			expect(acks().cleanupStale).toHaveBeenCalledTimes(2);
			expect(record).toHaveBeenCalledTimes(3);
		});

		it('checks again later while a notification could not be stored', async () => {
			jest.useFakeTimers();

			const record = module?.get<{ recordAlertTransitions: jest.Mock }>(SecurityEventsService).recordAlertTransitions;

			record?.mockResolvedValueOnce(true).mockResolvedValue(false);

			await start();

			for (let wait = 0; wait < 3; wait++) {
				jest.advanceTimersByTime(SECURITY_STATE_RETRY_MS);
				await flushDebounce();
			}

			expect(record).toHaveBeenCalledTimes(2);
		});

		it('keeps the acknowledgement of an alert whose value is not known yet', async () => {
			aggregator.aggregateWithErrors.mockResolvedValueOnce(result([], [ALERT_ID]));

			await start();

			expect(acks().cleanupStale).toHaveBeenCalledWith([ALERT_ID]);
		});

		it('drops the acknowledgement of an alert that ended while the backend was down', async () => {
			aggregator.aggregateWithErrors.mockResolvedValueOnce(result([]));

			await start();

			expect(acks().cleanupStale).toHaveBeenCalledWith([]);
		});

		it('hands the alerts over with their acknowledgement, so an acknowledged one is not raised again', async () => {
			acks().findByIds.mockResolvedValue([
				{ id: ALERT_ID, acknowledged: true, lastEventAt: new Date('2026-12-01T10:00:00Z') },
			]);
			aggregator.aggregateWithErrors.mockResolvedValueOnce(result([{ id: ALERT_ID, timestamp: RAISED_AT }]));

			await start();

			const events = module?.get(SecurityEventsService);

			expect(events.recordAlertTransitions).toHaveBeenCalledWith(
				[expect.objectContaining({ id: ALERT_ID, acknowledged: true })],
				ArmedState.ARMED_AWAY,
				AlarmState.IDLE,
				[],
				[],
				false,
			);
			expect(acks().resetAcknowledgement).not.toHaveBeenCalled();
		});
	});
});
