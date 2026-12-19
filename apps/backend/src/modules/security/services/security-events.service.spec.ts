/* eslint-disable @typescript-eslint/unbound-method */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { Test, TestingModule } from '@nestjs/testing';

import {
	NotificationActionType,
	NotificationBudget,
	NotificationKind,
	NotificationSeverity,
} from '../../notifications/notifications.constants';
import { NotificationsService } from '../../notifications/services/notifications.service';
import { StorageService } from '../../storage/services/storage.service';
import { SecurityAlertModel } from '../models/security-status.model';
import {
	AlarmState,
	ArmedState,
	SECURITY_MODULE_NAME,
	SecurityAlertType,
	SecurityEventType,
	Severity,
} from '../security.constants';

import { SecurityEventsService } from './security-events.service';

describe('SecurityEventsService', () => {
	let module: TestingModule | undefined;
	let service: SecurityEventsService;
	let influxDb: jest.Mocked<StorageService>;
	let notifications: { notify: jest.Mock; resolve: jest.Mock };

	const makeAlert = (overrides: Partial<SecurityAlertModel> = {}): SecurityAlertModel => {
		const alert = new SecurityAlertModel();
		alert.id = overrides.id ?? 'sensor:dev1:smoke';
		alert.type = overrides.type ?? SecurityAlertType.SMOKE;
		alert.severity = overrides.severity ?? Severity.CRITICAL;
		alert.timestamp = overrides.timestamp ?? '2025-01-18T12:00:00Z';
		alert.acknowledged = overrides.acknowledged ?? false;
		alert.sourceDeviceId = overrides.sourceDeviceId ?? 'dev1';

		return alert;
	};

	beforeEach(async () => {
		notifications = {
			notify: jest.fn().mockResolvedValue({ id: 'notification' }),
			resolve: jest.fn().mockResolvedValue(true),
		};

		module = await Test.createTestingModule({
			providers: [
				SecurityEventsService,
				{
					provide: StorageService,
					useValue: {
						isConnected: jest.fn().mockReturnValue(true),
						registerSchema: jest.fn(),
						writePoints: jest.fn().mockResolvedValue(undefined),
						query: jest.fn().mockResolvedValue([]),
					},
				},
				{ provide: NotificationsService, useValue: notifications },
			],
		}).compile();

		service = module.get<SecurityEventsService>(SecurityEventsService);
		influxDb = module.get(StorageService);
	});

	it('should be defined', () => {
		expect(service).toBeDefined();
	});

	describe('findRecent', () => {
		it('should return empty array when not connected', async () => {
			influxDb.isConnected.mockReturnValue(false);
			const result = await service.findRecent();
			expect(result).toEqual([]);
		});

		it('should query InfluxDB with default limit', async () => {
			await service.findRecent();
			expect(influxDb.query).toHaveBeenCalled();
			const queryArg = influxDb.query.mock.calls[0][0];
			expect(queryArg).toContain('LIMIT 50');
		});

		it('should clamp limit to max 200', async () => {
			await service.findRecent({ limit: 500 });
			const queryArg = influxDb.query.mock.calls[0][0];
			expect(queryArg).toContain('LIMIT 200');
		});

		it('should apply severity filter', async () => {
			await service.findRecent({ severity: Severity.CRITICAL });
			const queryArg = influxDb.query.mock.calls[0][0];
			expect(queryArg).toContain("severity = 'critical'");
		});

		it('should apply type filter', async () => {
			await service.findRecent({ type: SecurityEventType.ALERT_RAISED });
			const queryArg = influxDb.query.mock.calls[0][0];
			expect(queryArg).toContain("eventType = 'alert_raised'");
		});
	});

	describe('recordAlertTransitions', () => {
		it('should not generate events on first call (seed)', async () => {
			const alert = makeAlert();
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);
			expect(influxDb.writePoints).not.toHaveBeenCalled();
		});

		it('should notify the active alerts found at start-up, without recording them as raised again', async () => {
			await service.recordAlertTransitions([makeAlert()], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).not.toHaveBeenCalled();
		});

		it('should record an alert found at start-up that started since the backend did', async () => {
			const alert = makeAlert({ timestamp: new Date(Date.now() + 1000).toISOString() });

			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);
		});

		it('should neither notify nor record an acknowledged alert found at start-up or after it', async () => {
			await service.recordAlertTransitions([makeAlert({ acknowledged: true })], ArmedState.DISARMED, AlarmState.IDLE);
			await service.recordAlertTransitions(
				[makeAlert({ acknowledged: true }), makeAlert({ id: 'sensor:dev2:smoke', acknowledged: true })],
				ArmedState.DISARMED,
				AlarmState.IDLE,
			);

			expect(notifications.notify).not.toHaveBeenCalled();
			expect(influxDb.writePoints).not.toHaveBeenCalled();
		});

		it('should notify but not record an alert from before the start whose value became known later', async () => {
			const id = 'sensor:dev1:smoke';

			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE, [id]);
			await service.recordAlertTransitions([makeAlert({ id })], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).not.toHaveBeenCalled();

			// Decided by now, so the next one is a new alert, whatever the clock of the device says
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);
			influxDb.writePoints.mockClear();
			await service.recordAlertTransitions([makeAlert({ id })], ArmedState.DISARMED, AlarmState.IDLE);

			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);
		});

		it.each(['found at start-up', 'raised later'])(
			'should retry the notification of an alert %s until it is stored, and only until then',
			async (when) => {
				if (when === 'raised later') {
					await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);
				}

				const check = () => service.recordAlertTransitions([makeAlert()], ArmedState.DISARMED, AlarmState.IDLE);

				notifications.notify.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

				await expect(check()).resolves.toBe(true);
				await expect(check()).resolves.toBe(true);
				await expect(check()).resolves.toBe(false);
				await expect(check()).resolves.toBe(false);

				expect(notifications.notify).toHaveBeenCalledTimes(3);
			},
		);

		it('should give up the notification of an alert that was acknowledged', async () => {
			notifications.notify.mockResolvedValueOnce(null);
			await service.recordAlertTransitions([makeAlert()], ArmedState.DISARMED, AlarmState.IDLE);
			notifications.notify.mockClear();

			await expect(
				service.recordAlertTransitions([makeAlert({ acknowledged: true })], ArmedState.DISARMED, AlarmState.IDLE),
			).resolves.toBe(false);
			expect(notifications.notify).not.toHaveBeenCalled();
		});

		it('should notify an alert that ended before its notification was stored, and only then resolve it', async () => {
			const check = (active: SecurityAlertModel[]) =>
				service.recordAlertTransitions(active, ArmedState.DISARMED, AlarmState.IDLE);

			await check([]);
			notifications.notify.mockResolvedValueOnce(null).mockResolvedValueOnce(null);

			await expect(check([makeAlert()])).resolves.toBe(true);
			influxDb.writePoints.mockClear();

			await expect(check([])).resolves.toBe(true);
			expect(notifications.resolve).not.toHaveBeenCalled();
			expect(influxDb.writePoints).not.toHaveBeenCalled();

			await expect(check([])).resolves.toBe(false);
			expect(notifications.notify).toHaveBeenCalledTimes(3);
			expect(notifications.resolve).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);

			await check([]);
			expect(notifications.notify).toHaveBeenCalledTimes(3);
			expect(notifications.resolve).toHaveBeenCalledTimes(1);
		});

		it('should notify an alert that started again once, also when an earlier notification was still waiting', async () => {
			const alert = makeAlert();

			notifications.notify.mockResolvedValueOnce(null);
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);
			notifications.notify.mockClear();

			const later = makeAlert({ timestamp: '2025-01-18T12:05:00Z' });

			await expect(
				service.recordAlertTransitions([later], ArmedState.DISARMED, AlarmState.IDLE, [], [alert.id]),
			).resolves.toBe(false);
			expect(notifications.notify).toHaveBeenCalledTimes(1);
		});

		it('should keep an alert whose value became unknown, without resolving or raising it again', async () => {
			const alert = makeAlert();
			const check = (active: SecurityAlertModel[], undecided: string[] = []) =>
				service.recordAlertTransitions(active, ArmedState.DISARMED, AlarmState.IDLE, undecided);

			await check([alert]);
			await check([], [alert.id]);
			await check([alert]);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(notifications.resolve).not.toHaveBeenCalled();
			expect(influxDb.writePoints).not.toHaveBeenCalled();

			// Still unknown, then ruled out: only now it ended
			await check([], [alert.id]);
			await check([]);

			expect(notifications.resolve).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);
		});

		it('should raise an acknowledged alert again when it started again without ending', async () => {
			const alert = makeAlert({ timestamp: '2025-01-18T12:05:00Z' });

			await service.recordAlertTransitions([makeAlert({ acknowledged: true })], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE, [], [alert.id]);

			// The issue of the acknowledged occurrence is closed first, so the notification is a new one
			expect(notifications.resolve).toHaveBeenCalledTimes(1);
			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(notifications.resolve.mock.invocationCallOrder[0]).toBeLessThan(
				notifications.notify.mock.invocationCallOrder[0],
			);
			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);

			// Its acknowledgement could not be reset, so it is named once more
			await service.recordAlertTransitions(
				[makeAlert({ timestamp: alert.timestamp })],
				ArmedState.DISARMED,
				AlarmState.IDLE,
				[],
				[alert.id],
			);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);
		});

		it('should wait with the raise until the issue of the acknowledged occurrence is closed', async () => {
			const alert = makeAlert({ timestamp: '2025-01-18T12:05:00Z' });
			const check = (reoccurred: string[] = []) =>
				service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE, [], reoccurred);

			await service.recordAlertTransitions([makeAlert({ acknowledged: true })], ArmedState.DISARMED, AlarmState.IDLE);
			notifications.resolve.mockRejectedValueOnce(new Error('db is down'));

			await expect(check([alert.id])).resolves.toBe(true);
			expect(notifications.notify).not.toHaveBeenCalled();

			await expect(check()).resolves.toBe(false);
			expect(notifications.resolve).toHaveBeenCalledTimes(2);
			expect(notifications.notify).toHaveBeenCalledTimes(1);

			await check();
			expect(notifications.notify).toHaveBeenCalledTimes(1);
		});

		it('should not take an alert for ended while a read failed', async () => {
			const alert = makeAlert();
			const check = (active: SecurityAlertModel[], incomplete: boolean) =>
				service.recordAlertTransitions(active, ArmedState.DISARMED, AlarmState.IDLE, [], [], incomplete);

			await check([alert], false);
			await check([], true);
			await check([alert], false);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(notifications.resolve).not.toHaveBeenCalled();
			expect(influxDb.writePoints).not.toHaveBeenCalled();

			await check([], false);

			expect(notifications.resolve).toHaveBeenCalledTimes(1);
		});

		it('should notify but not record an old alert that a failed first read missed', async () => {
			const check = (active: SecurityAlertModel[], incomplete: boolean) =>
				service.recordAlertTransitions(active, ArmedState.DISARMED, AlarmState.IDLE, [], [], incomplete);

			await check([], true);
			await check([makeAlert()], false);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).not.toHaveBeenCalled();

			// The check was complete, so the next one is a new alert
			await check([makeAlert(), makeAlert({ id: 'sensor:dev2:smoke' })], false);

			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);
		});

		it('should not record an old alert whose value was still unknown after a failed first read', async () => {
			const alert = makeAlert();
			const check = (active: SecurityAlertModel[], undecided: string[], incomplete: boolean) =>
				service.recordAlertTransitions(active, ArmedState.DISARMED, AlarmState.IDLE, undecided, [], incomplete);

			await check([], [], true);
			await check([], [alert.id], false);
			await check([alert], [], false);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(influxDb.writePoints).not.toHaveBeenCalled();
		});

		it('should ask for another check while a notification could not be closed', async () => {
			const check = (active: SecurityAlertModel[]) =>
				service.recordAlertTransitions(active, ArmedState.DISARMED, AlarmState.IDLE);

			await check([makeAlert()]);
			notifications.resolve.mockRejectedValueOnce(new Error('db is down'));

			await expect(check([])).resolves.toBe(true);
			await expect(check([])).resolves.toBe(false);
		});

		it('should keep a notification for a retry while the value of its alert is unknown', async () => {
			const alert = makeAlert();

			notifications.notify.mockResolvedValueOnce(null);
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE, [alert.id]);

			expect(notifications.notify).toHaveBeenCalledTimes(1);

			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledTimes(2);
		});

		it('should take the first known state as the baseline, not as a change from an unknown one', async () => {
			await service.recordAlertTransitions([], undefined, undefined);
			await service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			await service.recordAlertTransitions([], undefined, undefined);
			await service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(influxDb.writePoints).not.toHaveBeenCalled();

			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			expect(influxDb.writePoints).toHaveBeenCalledTimes(1);
		});

		it('should generate alert_raised when new alert appears', async () => {
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			const alert = makeAlert();
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			expect(influxDb.writePoints).toHaveBeenCalled();
			const points = influxDb.writePoints.mock.calls[0][0];
			expect(points).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						measurement: 'security_event',
						tags: expect.objectContaining({
							eventType: SecurityEventType.ALERT_RAISED,
						}),
						fields: expect.objectContaining({
							alertId: 'sensor:dev1:smoke',
						}),
					}),
				]),
			);
		});

		it('should generate alert_resolved when alert disappears', async () => {
			const alert = makeAlert();
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			expect(influxDb.writePoints).toHaveBeenCalled();
			const points = influxDb.writePoints.mock.calls[0][0];
			expect(points).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						tags: expect.objectContaining({
							eventType: SecurityEventType.ALERT_RESOLVED,
						}),
						fields: expect.objectContaining({
							alertId: 'sensor:dev1:smoke',
						}),
					}),
				]),
			);
		});

		it('should generate armed_state_changed event', async () => {
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(influxDb.writePoints).toHaveBeenCalled();
			const points = influxDb.writePoints.mock.calls[0][0];
			expect(points).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						tags: expect.objectContaining({
							eventType: SecurityEventType.ARMED_STATE_CHANGED,
						}),
					}),
				]),
			);
		});

		it('should generate alarm_state_changed event', async () => {
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.TRIGGERED);

			expect(influxDb.writePoints).toHaveBeenCalled();
			const points = influxDb.writePoints.mock.calls[0][0];
			expect(points).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						tags: expect.objectContaining({
							eventType: SecurityEventType.ALARM_STATE_CHANGED,
							severity: Severity.CRITICAL,
						}),
					}),
				]),
			);
		});

		it('should not generate events when nothing changed', async () => {
			const alert = makeAlert();
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			expect(influxDb.writePoints).not.toHaveBeenCalled();
		});

		it('should raise a critical notification when a new alert appears', async () => {
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			const alert = makeAlert({ id: 'sensor:dev1:smoke', type: SecurityAlertType.SMOKE, sourceDeviceId: 'dev1' });
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledWith(
				{
					source: SECURITY_MODULE_NAME,
					kind: NotificationKind.ISSUE,
					key: 'alert:sensor:dev1:smoke',
					severity: NotificationSeverity.CRITICAL,
					title: 'Security alert: smoke',
					actions: [{ type: NotificationActionType.LINK, label: 'Open security', url: '/security', primary: true }],
					data: { alert_type: SecurityAlertType.SMOKE, source_device_id: 'dev1' },
				},
				{ budget: NotificationBudget.LIFE_SAFETY, replace: true },
			);
		});

		it('should carry the alert message into the notification when the alert has one', async () => {
			await service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			const alert = makeAlert({
				id: 'sensor:cam:intrusion:person',
				type: SecurityAlertType.INTRUSION,
				sourceDeviceId: 'cam',
			});
			alert.message = 'Person detected by Front door';

			await service.recordAlertTransitions([alert], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledWith(
				expect.objectContaining({
					key: 'alert:sensor:cam:intrusion:person',
					title: 'Security alert: intrusion',
					message: 'Person detected by Front door',
				}),
				expect.anything(),
			);
		});

		it('should send no message key when the alert has no message', async () => {
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([makeAlert()], ArmedState.DISARMED, AlarmState.IDLE);

			const [input] = (notifications.notify as jest.Mock<Promise<unknown>, [Record<string, unknown>]>).mock.calls[0];

			expect(input).not.toHaveProperty('message');
		});

		it('should fall back to a null source_device_id when the alert carries none', async () => {
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			const alert = new SecurityAlertModel();
			alert.id = 'sensor:dev2:tamper';
			alert.type = SecurityAlertType.TAMPER;
			alert.severity = Severity.WARNING;
			alert.timestamp = '2025-01-18T12:00:00Z';
			alert.acknowledged = false;
			// sourceDeviceId intentionally left undefined - not every alert originates from a device.

			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledWith(
				expect.objectContaining({
					data: { alert_type: SecurityAlertType.TAMPER, source_device_id: null },
				}),
				expect.anything(),
			);
		});

		it('should resolve the notification when an alert disappears', async () => {
			const alert = makeAlert({ id: 'sensor:dev1:smoke' });
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.resolve).toHaveBeenCalledWith(SECURITY_MODULE_NAME, 'alert:sensor:dev1:smoke');
		});

		it('should log and swallow a resolve failure without throwing', async () => {
			notifications.resolve.mockRejectedValue(new Error('db is down'));

			const alert = makeAlert({ id: 'sensor:dev1:smoke' });
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			await expect(service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE)).resolves.toBe(true);
		});

		it('should retry a failed resolution on a later poll', async () => {
			const alert = makeAlert({ id: 'sensor:dev1:smoke' });
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			notifications.resolve.mockRejectedValueOnce(new Error('db is down'));
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.resolve).toHaveBeenCalledTimes(1);

			// Nothing changed since the last poll - the alert is still gone - but the earlier
			// resolution never actually landed, so this poll must retry it.
			notifications.resolve.mockResolvedValueOnce(true);
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.resolve).toHaveBeenCalledTimes(2);
			expect(notifications.resolve).toHaveBeenNthCalledWith(2, SECURITY_MODULE_NAME, 'alert:sensor:dev1:smoke');
		});

		it('should close the issue of the earlier occurrence before raising the same alert again', async () => {
			const alert = makeAlert({ id: 'sensor:dev1:smoke' });
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			notifications.resolve.mockRejectedValueOnce(new Error('db is down'));
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.resolve).toHaveBeenCalledTimes(1);

			// The alert re-triggers before the earlier resolution was retried: the old issue is
			// closed first, so the raise opens a new one instead of being added to it.
			notifications.notify.mockClear();
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.resolve).toHaveBeenCalledTimes(2);
			expect(notifications.notify).toHaveBeenCalledWith(
				expect.objectContaining({ key: 'alert:sensor:dev1:smoke' }),
				expect.anything(),
			);
		});
	});

	describe('severity of the notification', () => {
		const person = (severity: Severity): SecurityAlertModel =>
			makeAlert({ id: 'sensor:cam:intrusion:person', type: SecurityAlertType.INTRUSION, severity });
		const sent = (): unknown[] =>
			(notifications.notify as jest.Mock<unknown, [{ severity: NotificationSeverity }]>).mock.calls.map(
				([input]) => input.severity,
			);

		it.each([
			[Severity.INFO, NotificationSeverity.INFO],
			[Severity.WARNING, NotificationSeverity.WARNING],
			[Severity.CRITICAL, NotificationSeverity.CRITICAL],
		])('should send an alert of severity %s as %s', async (severity, expected) => {
			await service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			await service.recordAlertTransitions([person(severity)], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(sent()).toEqual([expected]);
		});

		it('should send a new notification when an active alert becomes more severe', async () => {
			await service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE);
			await service.recordAlertTransitions([person(Severity.INFO)], ArmedState.DISARMED, AlarmState.IDLE);

			await service.recordAlertTransitions([person(Severity.WARNING)], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			await service.recordAlertTransitions([person(Severity.WARNING)], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(sent()).toEqual([NotificationSeverity.INFO, NotificationSeverity.WARNING]);
		});

		it('should send one for an alert from before the start that becomes more severe', async () => {
			await service.recordAlertTransitions([person(Severity.INFO)], ArmedState.DISARMED, AlarmState.IDLE);
			await service.recordAlertTransitions([person(Severity.WARNING)], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(sent()).toEqual([NotificationSeverity.INFO, NotificationSeverity.WARNING]);
		});

		it('should not send anything when an alert becomes less severe', async () => {
			await service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			await service.recordAlertTransitions([person(Severity.WARNING)], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			await service.recordAlertTransitions([person(Severity.INFO)], ArmedState.DISARMED, AlarmState.IDLE);

			expect(sent()).toEqual([NotificationSeverity.WARNING]);
			expect(notifications.resolve).not.toHaveBeenCalled();
		});

		it('should not take an armed state it cannot read for a rise', async () => {
			await service.recordAlertTransitions([person(Severity.INFO)], ArmedState.DISARMED, AlarmState.IDLE);
			await service.recordAlertTransitions([person(Severity.WARNING)], null, null);
			await service.recordAlertTransitions([person(Severity.INFO)], ArmedState.DISARMED, AlarmState.IDLE);
			expect(sent()).toEqual([NotificationSeverity.INFO]);

			await service.recordAlertTransitions([person(Severity.WARNING)], null, null);
			await service.recordAlertTransitions([person(Severity.WARNING)], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			expect(sent()).toEqual([NotificationSeverity.INFO, NotificationSeverity.WARNING]);
		});

		it.each([
			[ArmedState.DISARMED, NotificationSeverity.INFO],
			[null, NotificationSeverity.INFO],
			[ArmedState.ARMED_HOME, NotificationSeverity.WARNING],
			[ArmedState.ARMED_NIGHT, NotificationSeverity.WARNING],
			[ArmedState.ARMED_AWAY, NotificationSeverity.WARNING],
		])('should send an opened door with the alarm %s as %s', async (armed, expected) => {
			const door = makeAlert({ id: 'door', type: SecurityAlertType.ENTRY_OPEN, severity: Severity.INFO });
			await service.recordAlertTransitions([], armed, AlarmState.IDLE);
			await service.recordAlertTransitions([door], armed, AlarmState.IDLE);

			expect(sent()).toEqual([expected]);
		});

		it('should not send an opened door again after the armed state was unreadable', async () => {
			const door = makeAlert({ id: 'door', type: SecurityAlertType.ENTRY_OPEN, severity: Severity.INFO });
			await service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			await service.recordAlertTransitions([door], null, null);
			await service.recordAlertTransitions([door], ArmedState.ARMED_AWAY, AlarmState.IDLE);
			await service.recordAlertTransitions([door], null, null);
			await service.recordAlertTransitions([door], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(sent()).toEqual([NotificationSeverity.WARNING]);
		});

		it('should warn about a door that is open when the alarm is armed', async () => {
			const door = makeAlert({ id: 'door', type: SecurityAlertType.ENTRY_OPEN, severity: Severity.INFO });
			await service.recordAlertTransitions([door], ArmedState.DISARMED, AlarmState.IDLE);
			await service.recordAlertTransitions([door], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(sent()).toEqual([NotificationSeverity.INFO, NotificationSeverity.WARNING]);
		});

		it('should follow a rise in a home without an alarm', async () => {
			await service.recordAlertTransitions([person(Severity.INFO)], null, null);
			await service.recordAlertTransitions([person(Severity.CRITICAL)], null, null);

			expect(sent()).toEqual([NotificationSeverity.INFO, NotificationSeverity.CRITICAL]);
		});

		it.each([
			[SecurityAlertType.SMOKE, NotificationBudget.LIFE_SAFETY],
			[SecurityAlertType.CO, NotificationBudget.LIFE_SAFETY],
			[SecurityAlertType.GAS, NotificationBudget.LIFE_SAFETY],
			[SecurityAlertType.WATER_LEAK, NotificationBudget.LIFE_SAFETY],
			[SecurityAlertType.INTRUSION, NotificationBudget.DEFAULT],
			[SecurityAlertType.ENTRY_OPEN, NotificationBudget.DEFAULT],
			[SecurityAlertType.FAULT, NotificationBudget.DEFAULT],
			[SecurityAlertType.INTRUSION, NotificationBudget.CRITICAL, Severity.CRITICAL],
			[SecurityAlertType.TAMPER, NotificationBudget.CRITICAL, Severity.CRITICAL],
		])('should count %s against the %s budget', async (type, budget, severity = Severity.WARNING) => {
			await service.recordAlertTransitions([], null, null);
			await service.recordAlertTransitions([makeAlert({ type, severity })], null, null);

			expect(notifications.notify).toHaveBeenCalledWith(expect.anything(), { budget, replace: true });
		});

		it('should not notify an acknowledged alert that becomes more severe', async () => {
			const seen = (severity: Severity) =>
				makeAlert({ type: SecurityAlertType.INTRUSION, severity, acknowledged: true });
			await service.recordAlertTransitions([seen(Severity.INFO)], ArmedState.DISARMED, AlarmState.IDLE);
			await service.recordAlertTransitions([seen(Severity.WARNING)], ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(sent()).toEqual([]);
		});

		it('should submit the most severe of the waiting notifications first', async () => {
			const alerts = [Severity.INFO, Severity.CRITICAL, Severity.WARNING].map((severity) =>
				makeAlert({ id: severity, type: SecurityAlertType.INTRUSION, severity }),
			);
			await service.recordAlertTransitions(alerts, ArmedState.ARMED_AWAY, AlarmState.IDLE);

			expect(sent()).toEqual([NotificationSeverity.CRITICAL, NotificationSeverity.WARNING, NotificationSeverity.INFO]);
		});

		it('should not send a rise that was refused when the alert has ended', async () => {
			await service.recordAlertTransitions([person(Severity.INFO)], ArmedState.DISARMED, AlarmState.IDLE);
			notifications.notify.mockClear();
			notifications.notify.mockResolvedValueOnce(null);

			await expect(
				service.recordAlertTransitions([person(Severity.WARNING)], ArmedState.ARMED_AWAY, AlarmState.IDLE),
			).resolves.toBe(true);
			await expect(service.recordAlertTransitions([], ArmedState.ARMED_AWAY, AlarmState.IDLE)).resolves.toBe(false);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
			expect(notifications.resolve).toHaveBeenCalledTimes(1);
		});
	});

	describe('recordAcknowledgement', () => {
		it('should write alert_acknowledged point to InfluxDB', async () => {
			await service.recordAcknowledgement('sensor:dev1:smoke', 'smoke', 'dev1', Severity.CRITICAL);

			expect(influxDb.writePoints).toHaveBeenCalled();
			const points = influxDb.writePoints.mock.calls[0][0];
			expect(points[0]).toEqual(
				expect.objectContaining({
					measurement: 'security_event',
					tags: expect.objectContaining({
						eventType: SecurityEventType.ALERT_ACKNOWLEDGED,
						severity: Severity.CRITICAL,
					}),
					fields: expect.objectContaining({
						alertId: 'sensor:dev1:smoke',
						alertType: 'smoke',
						sourceDeviceId: 'dev1',
					}),
				}),
			);
		});

		it('should give up a waiting notification, also when the alert ends before the next check', async () => {
			const alert = makeAlert();

			notifications.notify.mockResolvedValueOnce(null);
			await service.recordAlertTransitions([alert], ArmedState.DISARMED, AlarmState.IDLE);
			notifications.notify.mockClear();

			await service.recordAcknowledgement(alert.id);

			await expect(service.recordAlertTransitions([], ArmedState.DISARMED, AlarmState.IDLE)).resolves.toBe(false);
			expect(notifications.notify).not.toHaveBeenCalled();
			expect(notifications.resolve).toHaveBeenCalledTimes(1);
		});

		it('should keep the waiting notification of a later occurrence than the acknowledged one', async () => {
			const later = makeAlert({ timestamp: '2025-01-18T12:05:00Z' });

			notifications.notify.mockResolvedValueOnce(null);
			await service.recordAlertTransitions([later], ArmedState.DISARMED, AlarmState.IDLE);
			notifications.notify.mockClear();

			await service.recordAcknowledgement(later.id, undefined, undefined, undefined, new Date('2025-01-18T12:00:00Z'));
			await service.recordAlertTransitions([later], ArmedState.DISARMED, AlarmState.IDLE);

			expect(notifications.notify).toHaveBeenCalledTimes(1);
		});

		it('should not write when disconnected', async () => {
			influxDb.isConnected.mockReturnValue(false);
			await service.recordAcknowledgement('sensor:dev1:smoke', 'smoke', 'dev1', Severity.CRITICAL);
			expect(influxDb.writePoints).not.toHaveBeenCalled();
		});
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
	});
});
