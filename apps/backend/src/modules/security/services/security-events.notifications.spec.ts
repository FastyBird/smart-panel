import { DataSource, Repository } from 'typeorm';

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
		service = new SecurityEventsService(
			{ isConnected: () => false } as unknown as StorageService,
			new NotificationsService(repository, new NotificationInputValidator(), { emit } as unknown as EventEmitter2),
		);
		now = Date.now();
		jest.spyOn(Date, 'now').mockImplementation(() => now);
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
});
