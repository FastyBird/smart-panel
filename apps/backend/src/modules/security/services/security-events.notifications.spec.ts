import { DataSource, IsNull, Repository } from 'typeorm';

import { EventEmitter2 } from '@nestjs/event-emitter';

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
	let service: SecurityEventsService;
	let now: number;

	const alert = (id: string, type: SecurityAlertType, severity: Severity): SecurityAlertModel =>
		Object.assign(new SecurityAlertModel(), { id, type, severity, timestamp: '2026-12-19T12:00:00Z' });
	const record = (alerts: SecurityAlertModel[], armed = ArmedState.ARMED_AWAY): Promise<boolean> =>
		service.recordAlertTransitions(alerts, armed, AlarmState.IDLE);
	const cameras = Array.from({ length: NOTIFICATION_RATE_LIMIT_PER_MINUTE + 5 }, (_, index) =>
		alert(`camera-${index}`, SecurityAlertType.INTRUSION, Severity.WARNING),
	);
	const smoke = alert('smoke', SecurityAlertType.SMOKE, Severity.CRITICAL);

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
		notifications = new NotificationsService(repository, new NotificationInputValidator(), {
			emit,
		} as unknown as EventEmitter2);
		service = new SecurityEventsService({ isConnected: () => false } as unknown as StorageService, notifications);
		await record([]);
	});

	afterEach(async () => {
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

	it('sends the dropped alerts once the limit allows, also those that are over by then', async () => {
		await expect(record(cameras)).resolves.toBe(true);
		const stillActive = cameras.slice(0, -2);

		now += NOTIFICATION_RATE_LIMIT_WINDOW_MS + 1;
		await record(stillActive);
		await expect(record(stillActive)).resolves.toBe(false);

		await expect(repository.countBy({ occurrences: 1 })).resolves.toBe(cameras.length);
		await expect(repository.countBy({ resolvedAt: IsNull() })).resolves.toBe(stillActive.length);
		expect(sent()).toHaveLength(cameras.length);
	});

	it('sends a door that was open at the start again when it turns out that the alarm is armed', async () => {
		const door = alert('door', SecurityAlertType.ENTRY_OPEN, Severity.INFO);
		service = new SecurityEventsService({ isConnected: () => false } as unknown as StorageService, notifications);
		await service.recordAlertTransitions([door], undefined, undefined);
		await record([door]);
		await record([door]);

		expect(sent()).toEqual([
			[EventType.NOTIFICATION_CREATED, expect.objectContaining({ severity: NotificationSeverity.INFO })],
			[EventType.NOTIFICATION_CREATED, expect.objectContaining({ severity: NotificationSeverity.WARNING })],
		]);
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

		jest.spyOn(Repository.prototype, 'save').mockRejectedValueOnce(new Error('locked'));
		await record([person(Severity.WARNING)]);
		await expect(openNotification('person')).resolves.toEqual(before);
		await record([person(Severity.INFO)], ArmedState.DISARMED);
		expect(sent()).toHaveLength(1);
		await expect(openNotification('person')).resolves.toEqual(before);

		await record([person(Severity.WARNING)]);
		expect(sent()).toHaveLength(2);
	});

	it('sends an alert that comes back although its last notification could not be resolved', async () => {
		await record([smoke]);
		jest.spyOn(notifications, 'resolve').mockRejectedValueOnce(new Error('locked'));
		await record([]);
		await record([smoke]);

		expect(sent()).toHaveLength(2);
	});
});
