import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';

import { EventEmitter2, EventEmitterReadinessWatcher } from '@nestjs/event-emitter';

import { NotificationEntity } from '../../notifications/entities/notifications.entity';
import {
	EventType,
	NOTIFICATION_RATE_LIMIT_PER_MINUTE,
	NOTIFICATION_RATE_LIMIT_WINDOW_MS,
	NotificationSeverity,
} from '../../notifications/notifications.constants';
import { NotificationInputValidator } from '../../notifications/services/notification-input.validator';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { StorageService } from '../../storage/services/storage.service';
import { SecurityAlertModel } from '../models/security-status.model';
import { AlarmState, ArmedState, SecurityAlertType, Severity } from '../security.constants';

import { SecurityEventsService } from './security-events.service';

// With the real notifications service: what the rate limit does to the alerts of a busy home.
describe('SecurityEventsService with the notifications service', () => {
	let dataSource: DataSource;
	let repository: Repository<NotificationEntity>;
	let emit: jest.Mock;
	let notifications: NotificationsService;
	let readiness: EventEmitterReadinessWatcher;
	let service: SecurityEventsService;
	let now: number;

	const alert = (id: string, type: SecurityAlertType, severity: Severity): SecurityAlertModel =>
		Object.assign(new SecurityAlertModel(), { id, type, severity, timestamp: '2026-12-19T12:00:00Z' });
	const record = (alerts: SecurityAlertModel[], armed = ArmedState.ARMED_AWAY): Promise<void> =>
		service.recordAlertTransitions(alerts, armed, AlarmState.IDLE);
	const cameras = Array.from({ length: NOTIFICATION_RATE_LIMIT_PER_MINUTE + 5 }, (_, index) =>
		alert(`camera-${index}`, SecurityAlertType.INTRUSION, Severity.WARNING),
	);
	const smoke = alert('smoke', SecurityAlertType.SMOKE, Severity.CRITICAL);

	/** A start of the backend, up to the point where the listeners of the channels are attached */
	const start = (): void => {
		service?.onModuleDestroy();
		notifications = new NotificationsService(repository, new NotificationInputValidator(), {
			emit,
		} as unknown as EventEmitter2);
		readiness = new EventEmitterReadinessWatcher();
		service = new SecurityEventsService(
			{ isConnected: () => false } as unknown as StorageService,
			notifications,
			readiness,
		);
	};
	const finishStart = async (error?: Error): Promise<void> => {
		if (error) {
			readiness.setErrored(error);
		} else {
			readiness.setReady();
		}

		// The service waits for the same promise, so by now it has queued what it submits
		await readiness.waitUntilReady().catch(() => undefined);
		await (service as unknown as { transitionLock: Promise<void> }).transitionLock;
	};
	const openNotification = (id: string): Promise<NotificationEntity | null> =>
		repository.findOneBy({ key: `alert:${id}`, resolvedAt: IsNull() });
	const sent = (): unknown[] => emit.mock.calls.filter(([event]) => event === EventType.NOTIFICATION_CREATED);

	beforeEach(async () => {
		dataSource = new DataSource({
			type: 'sqlite',
			database: ':memory:',
			entities: [NotificationEntity],
			synchronize: true,
		});
		await dataSource.initialize();
		repository = dataSource.getRepository(NotificationEntity);
		emit = jest.fn();
		now = Date.now();
		jest.spyOn(Date, 'now').mockImplementation(() => now);
		start();
		readiness.setReady();
		await record([]);
	});

	afterEach(async () => {
		service.onModuleDestroy();
		jest.restoreAllMocks();
		await dataSource.destroy();
	});

	it('gets a smoke alert through in the same minute as a burst of camera alerts', async () => {
		await record(cameras);
		await expect(repository.count()).resolves.toBe(NOTIFICATION_RATE_LIMIT_PER_MINUTE);

		await record([...cameras, smoke]);
		await expect(repository.countBy({ key: 'alert:smoke' })).resolves.toBe(1);
	});

	it('gets a triggered alarm through in the same minute as a burst of camera alerts', async () => {
		await record(cameras);
		await record([...cameras, alert('alarm', SecurityAlertType.INTRUSION, Severity.CRITICAL)]);

		await expect(repository.countBy({ key: 'alert:alarm' })).resolves.toBe(1);
	});

	it('sends the dropped alerts that are still active once the limit allows', async () => {
		await record(cameras);
		const stillActive = cameras.slice(0, -2);

		now += NOTIFICATION_RATE_LIMIT_WINDOW_MS + 1;
		await record(stillActive);

		// Three were dropped and are still active, two are over. None of them is counted twice.
		await expect(repository.count()).resolves.toBe(stillActive.length);
		await expect(repository.countBy({ occurrences: 1 })).resolves.toBe(stillActive.length);
	});

	it('creates a new notification, which channels send, when an alert becomes more severe', async () => {
		await record([alert('person', SecurityAlertType.INTRUSION, Severity.INFO)], ArmedState.DISARMED);
		emit.mockClear();
		await record([alert('person', SecurityAlertType.INTRUSION, Severity.WARNING)]);

		expect(emit).toHaveBeenCalledWith(
			EventType.NOTIFICATION_CREATED,
			expect.objectContaining({ severity: NotificationSeverity.WARNING }),
		);
	});

	it('keeps the open notification when the rise is over before it was accepted, and sends the next one', async () => {
		const person = (severity: Severity): SecurityAlertModel => alert('person', SecurityAlertType.INTRUSION, severity);
		await record([person(Severity.INFO)], ArmedState.DISARMED);
		const before = await openNotification('person');

		jest.spyOn(repository, 'save').mockRejectedValueOnce(new Error('locked'));
		await record([person(Severity.WARNING)]);
		await expect(openNotification('person')).resolves.toEqual(before);
		await record([person(Severity.INFO)], ArmedState.DISARMED);
		expect(sent()).toHaveLength(1);
		await expect(openNotification('person')).resolves.toEqual({ ...before, updatedAt: expect.anything() as Date });

		await record([person(Severity.WARNING)]);
		expect(sent()).toHaveLength(2);
	});

	it('sends the alert again when a failed replacement has lost its notification', async () => {
		const person = (severity: Severity): SecurityAlertModel => alert('person', SecurityAlertType.INTRUSION, severity);
		await record([person(Severity.INFO)], ArmedState.DISARMED);

		// The old one is closed, the new one cannot be stored, and the old one cannot be opened again either.
		const update = repository.update.bind(repository) as typeof repository.update;
		jest.spyOn(repository, 'save').mockRejectedValueOnce(new Error('locked'));
		jest.spyOn(repository, 'update').mockImplementationOnce(update).mockRejectedValueOnce(new Error('locked'));
		await record([person(Severity.WARNING)]);
		await expect(openNotification('person')).resolves.toBeNull();

		await record([person(Severity.INFO)], ArmedState.DISARMED);
		await expect(openNotification('person')).resolves.toMatchObject({ severity: NotificationSeverity.INFO });
	});

	it('sends an alert that comes back although its last notification could not be resolved', async () => {
		await record([smoke]);
		jest.spyOn(notifications, 'resolve').mockRejectedValueOnce(new Error('locked'));
		await record([]);
		await record([smoke]);

		expect(sent()).toHaveLength(2);
	});

	describe('when the backend starts while an alert is active', () => {
		const door = alert('door', SecurityAlertType.ENTRY_OPEN, Severity.INFO);

		it('sends an alert without an open notification, but not before the channels listen', async () => {
			start();
			await record([smoke]);
			await record([smoke]);
			expect(sent()).toHaveLength(0);

			await finishStart();
			expect(sent()).toHaveLength(1);

			await record([smoke]);
			expect(sent()).toHaveLength(1);
		});

		it('sends it also when attaching the listeners failed', async () => {
			start();
			await record([smoke]);
			await finishStart(new Error('boom'));

			expect(sent()).toHaveLength(1);
		});

		it('sends an alert whose notification was refused before the restart', async () => {
			await record(cameras);
			start();
			await record(cameras);
			now += NOTIFICATION_RATE_LIMIT_WINDOW_MS + 1;
			await finishStart();

			await expect(repository.count()).resolves.toBe(cameras.length);
		});

		it('does not send an alert again, and keeps its notification out of the boot cleanup', async () => {
			await record([smoke]);
			const startedAt = new Date();
			await repository.update({ key: 'alert:smoke' }, { updatedAt: new Date(startedAt.getTime() - 60_000) });

			start();
			await record([smoke]);
			const open = await openNotification('smoke');
			expect(new Date(open?.updatedAt ?? 0).getTime()).toBeGreaterThanOrEqual(startedAt.getTime());

			await finishStart();
			await record([smoke]);
			expect(sent()).toHaveLength(1);
		});

		it('keeps more notifications open than the rate limit would allow to send', async () => {
			await record(cameras.slice(0, NOTIFICATION_RATE_LIMIT_PER_MINUTE));
			now += NOTIFICATION_RATE_LIMIT_WINDOW_MS + 1;
			await record(cameras);
			await repository.update({ source: 'security-module' }, { updatedAt: new Date(0) });

			start();
			await record(cameras);
			await expect(repository.countBy({ updatedAt: MoreThan(new Date(1)) })).resolves.toBe(cameras.length);
			await finishStart();
			expect(sent()).toHaveLength(cameras.length);
		});

		it('sends an alert again that became more severe in the meantime', async () => {
			await record([door], ArmedState.DISARMED);
			start();
			await record([door]);
			await finishStart();

			expect(sent()).toHaveLength(2);
			await expect(openNotification('door')).resolves.toMatchObject({
				severity: NotificationSeverity.WARNING,
			});
		});

		it('sends a door that is open while the alarm is armed once, as a warning', async () => {
			start();
			await record([door]);
			await finishStart();
			await record([door]);

			expect(sent()).toEqual([
				[EventType.NOTIFICATION_CREATED, expect.objectContaining({ severity: NotificationSeverity.WARNING })],
			]);
		});

		it('does not send an open door again when the armed state becomes readable after the start', async () => {
			await record([door]);
			start();
			await service.recordAlertTransitions([door], null, null);
			await finishStart();
			await record([door]);

			expect(sent()).toHaveLength(1);
		});

		it('does not send it again either when the armed state stays unreadable for a while', async () => {
			await record([door]);
			start();
			await service.recordAlertTransitions([door], null, null);
			await finishStart();
			await service.recordAlertTransitions([door], null, null);
			await record([door]);

			expect(sent()).toHaveLength(1);
		});

		it('sends a rise also when its open notification cannot be looked up at first', async () => {
			await record([door], ArmedState.DISARMED);
			start();
			const keepOpen = jest.spyOn(notifications, 'keepOpen');
			keepOpen.mockRejectedValueOnce(new Error('locked')).mockRejectedValueOnce(new Error('locked'));
			await record([door]);
			await finishStart();
			expect(sent()).toHaveLength(1);

			await record([door]);
			expect(sent()).toHaveLength(2);
		});

		it('drops an alert that ended before the channels listened', async () => {
			start();
			await record([smoke]);
			await record([]);
			await finishStart();

			expect(sent()).toHaveLength(0);
		});

		it('sends an alert when its open notification cannot be looked up', async () => {
			start();
			jest.spyOn(notifications, 'keepOpen').mockRejectedValueOnce(new Error('locked'));
			await record([smoke]);
			await finishStart();

			expect(sent()).toHaveLength(1);
		});
	});
});
