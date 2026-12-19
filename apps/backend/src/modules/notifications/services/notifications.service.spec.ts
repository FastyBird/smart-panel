import { DataSource, IsNull, Not, Repository } from 'typeorm';

import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { NotificationEntity } from '../entities/notifications.entity';
import {
	EventType,
	NOTIFICATIONS_MAX_PAGE_SIZE,
	NOTIFICATION_MESSAGE_MAX_LENGTH,
	NOTIFICATION_RATE_LIMIT_PER_MINUTE,
	NOTIFICATION_TITLE_MAX_LENGTH,
	NotificationActionType,
	NotificationBudget,
	NotificationKind,
	NotificationSeverity,
} from '../notifications.constants';
import { NotificationsNotFoundException } from '../notifications.exceptions';

import { NotificationInputValidator } from './notification-input.validator';
import { CreateNotificationInput, NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
	let module: TestingModule | undefined;
	let dataSource: DataSource;
	let repository: Repository<NotificationEntity>;
	let service: NotificationsService;
	let eventEmitter: { emit: jest.Mock };

	const baseInput = (overrides: Partial<CreateNotificationInput> = {}): CreateNotificationInput => ({
		source: 'system-module',
		kind: NotificationKind.EVENT,
		severity: NotificationSeverity.INFO,
		title: 'Something happened',
		...overrides,
	});

	const seed = async (overrides: Partial<NotificationEntity> = {}): Promise<NotificationEntity> =>
		repository.save(
			repository.create({
				source: 'system-module',
				kind: NotificationKind.EVENT,
				key: null,
				severity: NotificationSeverity.INFO,
				title: 'Seeded',
				message: null,
				actions: [],
				data: null,
				persistent: false,
				occurrences: 1,
				readAt: null,
				dismissedAt: null,
				resolvedAt: null,
				createdAt: new Date('2026-09-01T10:00:00.000Z'),
				updatedAt: new Date('2026-09-01T10:00:00.000Z'),
				...overrides,
			}),
		);

	beforeEach(async () => {
		dataSource = new DataSource({
			type: 'sqlite',
			database: ':memory:',
			entities: [NotificationEntity],
			synchronize: true,
		});

		await dataSource.initialize();

		repository = dataSource.getRepository(NotificationEntity);
		eventEmitter = { emit: jest.fn() };

		module = await Test.createTestingModule({
			providers: [
				NotificationsService,
				NotificationInputValidator,
				{ provide: getRepositoryToken(NotificationEntity), useValue: repository },
				{ provide: EventEmitter2, useValue: eventEmitter },
			],
		}).compile();

		service = module.get(NotificationsService);
	});

	afterEach(async () => {
		const moduleToClose = module;
		module = undefined;
		await moduleToClose?.close();
		jest.restoreAllMocks();

		await dataSource.destroy();
	});

	describe('notify - events without a key', () => {
		it('inserts a fresh row with a single occurrence and an untouched lifecycle', async () => {
			const created = await service.notify(baseInput());

			expect(created).not.toBeNull();
			expect(created).toMatchObject({
				source: 'system-module',
				kind: NotificationKind.EVENT,
				key: null,
				occurrences: 1,
				readAt: null,
				dismissedAt: null,
				resolvedAt: null,
			});
			await expect(repository.count()).resolves.toBe(1);
		});

		it('inserts a second row rather than aggregating', async () => {
			const first = await service.notify(baseInput());
			const second = await service.notify(baseInput());

			expect(second?.id).not.toBe(first?.id);
			await expect(repository.count()).resolves.toBe(2);
		});
	});

	describe('notify - events with a key', () => {
		it('upserts onto the same row, counts the occurrence and replaces the content', async () => {
			const first = await service.notify(baseInput({ key: 'login-failed:admin', title: 'One failed login' }));

			const second = await service.notify(
				baseInput({
					key: 'login-failed:admin',
					title: 'Two failed logins',
					message: 'Second attempt from 192.168.1.20',
					severity: NotificationSeverity.WARNING,
					actions: [{ type: NotificationActionType.LINK, label: 'Open', url: '/users' }],
					data: { attempts: 2 },
				}),
			);

			expect(second?.id).toBe(first?.id);
			expect(second).toMatchObject({
				occurrences: 2,
				title: 'Two failed logins',
				message: 'Second attempt from 192.168.1.20',
				severity: NotificationSeverity.WARNING,
				data: { attempts: 2 },
			});
			expect(second?.actions).toEqual([{ type: NotificationActionType.LINK, label: 'Open', url: '/users' }]);
			await expect(repository.count()).resolves.toBe(1);
		});

		it('re-opens the aggregation by clearing read and dismissed marks', async () => {
			const first = await service.notify(baseInput({ key: 'login-failed:admin' }));

			await service.markRead(first.id, true);
			await service.dismiss(first.id, true);

			const second = await service.notify(baseInput({ key: 'login-failed:admin' }));

			expect(second).toMatchObject({ readAt: null, dismissedAt: null });
		});
	});

	describe('notify - issues', () => {
		const issue = (overrides: Partial<CreateNotificationInput> = {}) =>
			baseInput({
				kind: NotificationKind.ISSUE,
				key: 'connection',
				severity: NotificationSeverity.ERROR,
				title: 'Connection lost',
				...overrides,
			});

		it('upserts onto the same row and replaces the content', async () => {
			const first = await service.notify(issue());
			const second = await service.notify(issue({ title: 'Still disconnected', message: 'Retry 4 failed' }));

			expect(second?.id).toBe(first?.id);
			expect(second).toMatchObject({ occurrences: 2, title: 'Still disconnected', message: 'Retry 4 failed' });
		});

		it('keeps read and dismissed marks so a dismissed issue stays hidden', async () => {
			const first = await service.notify(issue());

			await service.markRead(first.id, true);
			await service.dismiss(first.id, true);

			const second = await service.notify(issue());

			expect(second?.readAt).toBeInstanceOf(Date);
			expect(second?.dismissedAt).toBeInstanceOf(Date);
		});

		it('refuses an issue without a key and warns once', async () => {
			const warn = jest.spyOn(Logger.prototype, 'warn');

			await expect(service.notify(issue({ key: undefined }))).resolves.toBeNull();

			await expect(repository.count()).resolves.toBe(0);
			expect(warn).toHaveBeenCalledTimes(1);
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});
	});

	describe('notify - concurrent keyed upsert', () => {
		const issue = () =>
			service.notify(
				baseInput({
					kind: NotificationKind.ISSUE,
					key: 'connection',
					severity: NotificationSeverity.ERROR,
					title: 'Connection lost',
				}),
			);

		const event = () => service.notify(baseInput({ key: 'update-available' }));

		it('resolves 20 concurrent notify() calls for one issue key into a single row with occurrences 20', async () => {
			const results = await Promise.all(Array.from({ length: 20 }, () => issue()));

			expect(results.every((result) => result !== null)).toBe(true);
			await expect(repository.count()).resolves.toBe(1);

			const row = await repository.findOne({
				where: { source: 'system-module', key: 'connection', resolvedAt: IsNull() },
			});
			expect(row?.occurrences).toBe(20);
		});

		it('resolves 20 concurrent notify() calls for one keyed event into a single row, clearing read and dismissed marks', async () => {
			const first = await event();

			await service.markRead(first.id, true);
			await service.dismiss(first.id, true);

			const results = await Promise.all(Array.from({ length: 20 }, () => event()));

			expect(results.every((result) => result !== null)).toBe(true);
			await expect(repository.count()).resolves.toBe(1);

			const row = await repository.findOne({
				where: { source: 'system-module', key: 'update-available', resolvedAt: IsNull() },
			});
			expect(row?.occurrences).toBe(21);
			expect(row?.readAt).toBeNull();
			expect(row?.dismissedAt).toBeNull();
		});

		it('keeps a dismissed issue dismissed through a concurrent burst', async () => {
			const first = await issue();

			await service.dismiss(first.id, true);

			const results = await Promise.all(Array.from({ length: 20 }, () => issue()));

			expect(results.every((result) => result !== null)).toBe(true);
			await expect(repository.count()).resolves.toBe(1);

			const row = await repository.findOne({
				where: { source: 'system-module', key: 'connection', resolvedAt: IsNull() },
			});
			expect(row?.occurrences).toBe(21);
			expect(row?.dismissedAt).toBeInstanceOf(Date);
		});

		it('returns the existing row with an incremented count when an insert loses the unique-index race', async () => {
			const save = jest.spyOn(repository, 'save');

			save.mockImplementationOnce(async () => {
				// Simulates a concurrent notify() that already committed its insert between
				// this call's UPDATE (nothing to match yet) and its own insert attempt.
				await seed({
					kind: NotificationKind.ISSUE,
					key: 'connection',
					severity: NotificationSeverity.ERROR,
					title: 'Connection lost',
					occurrences: 1,
				});

				throw new Error(
					'SQLITE_CONSTRAINT: UNIQUE constraint failed: notifications_module_notifications.source, notifications_module_notifications.key',
				);
			});

			const result = await issue();

			expect(result).not.toBeNull();
			expect(result?.occurrences).toBe(2);
			await expect(repository.count()).resolves.toBe(1);
		});
	});

	describe('resolve', () => {
		it('closes the aggregation so the next notify starts a fresh row', async () => {
			const first = await service.notify(
				baseInput({ kind: NotificationKind.ISSUE, key: 'connection', severity: NotificationSeverity.ERROR }),
			);

			await expect(service.resolve('system-module', 'connection')).resolves.toBe(true);

			const reloaded = await repository.findOne({ where: { id: first.id } });
			expect(reloaded?.resolvedAt).toBeInstanceOf(Date);

			const second = await service.notify(
				baseInput({ kind: NotificationKind.ISSUE, key: 'connection', severity: NotificationSeverity.ERROR }),
			);

			expect(second?.id).not.toBe(first?.id);
			expect(second?.occurrences).toBe(1);
			await expect(repository.count()).resolves.toBe(2);
		});

		it('returns false when the source only has unkeyed rows', async () => {
			await service.notify(baseInput());

			await expect(service.resolve('system-module', 'connection')).resolves.toBe(false);
		});

		it('returns false when no key is given', async () => {
			await expect(service.resolve('system-module', '')).resolves.toBe(false);
		});
	});

	describe('resolveAll', () => {
		it('resolves every unresolved keyed row of the source and reports how many', async () => {
			await service.notify(baseInput({ kind: NotificationKind.ISSUE, key: 'connection' }));
			await service.notify(baseInput({ kind: NotificationKind.ISSUE, key: 'auth' }));
			await service.notify(baseInput());
			await service.notify(baseInput({ source: 'weather-module', kind: NotificationKind.ISSUE, key: 'connection' }));

			await expect(service.resolveAll('system-module')).resolves.toBe(2);

			const untouched = await repository.find({ where: { resolvedAt: IsNull() } });
			expect(untouched.map((row) => `${row.source}:${row.key ?? 'none'}`).sort()).toEqual([
				'system-module:none',
				'weather-module:connection',
			]);
		});

		it('resolves a dismissed issue too, so nothing of the source outlives it', async () => {
			const dismissed = await service.notify(baseInput({ kind: NotificationKind.ISSUE, key: 'connection' }));
			await service.dismiss(dismissed.id, true);

			const alreadyResolved = await service.notify(baseInput({ kind: NotificationKind.ISSUE, key: 'auth' }));
			await service.resolve('system-module', 'auth');
			const resolvedAtBefore = (await repository.findOne({ where: { id: alreadyResolved.id } })).resolvedAt;

			const otherSource = await service.notify(
				baseInput({ source: 'weather-module', kind: NotificationKind.ISSUE, key: 'connection' }),
			);
			await service.dismiss(otherSource.id, true);

			await expect(service.resolveAll('system-module')).resolves.toBe(1);

			const reloaded = await repository.findOne({ where: { id: dismissed.id } });
			expect(reloaded.resolvedAt).toBeInstanceOf(Date);
			expect(reloaded.dismissedAt).toBeInstanceOf(Date);

			// An already resolved row is neither counted again nor re-stamped.
			await expect(
				repository.findOne({ where: { id: alreadyResolved.id } }).then((row) => row.resolvedAt.toISOString()),
			).resolves.toBe(resolvedAtBefore.toISOString());

			// Another source keeps its own dismissed issue.
			await expect(
				repository.findOne({ where: { id: otherSource.id } }).then((row) => row.resolvedAt),
			).resolves.toBeNull();
		});

		it('reports zero when the source has nothing unresolved', async () => {
			await expect(service.resolveAll('system-module')).resolves.toBe(0);
		});
	});

	describe('per-key ordering', () => {
		/**
		 * Flushes every pending microtask, unlike a fixed number of `await Promise.resolve()` hops.
		 *
		 * This only guarantees that the actor under test has *started* - i.e. reached (and is
		 * blocked on) its gated `repository.save()` call - not that its database statements have
		 * completed. Under load a "fast" actor issued afterwards can still reach its own `save()`
		 * first, so gating must key off which payload is being saved rather than which `save()`
		 * call happens to run next.
		 */
		const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

		type SavePayload = NotificationEntity | NotificationEntity[];

		/**
		 * Holds the first `repository.save()` whose payload satisfies `matches` until `release()`
		 * runs, then performs it for real. Every other save passes straight through, so the hold is
		 * tied to the actor under test and not to which statement happens to finish first.
		 */
		const gateSaveMatching = (
			matches: (payload: SavePayload) => boolean,
		): { release: () => void; gated: () => SavePayload | null } => {
			let release: () => void = () => undefined;
			let gated: SavePayload | null = null;
			const gate = new Promise<void>((resolve) => {
				release = resolve;
			});
			const originalSave = repository.save.bind(repository) as (
				payload: SavePayload,
				options?: { transaction?: boolean },
			) => Promise<SavePayload>;

			jest.spyOn(repository, 'save').mockImplementation(((
				payload: SavePayload,
				options?: { transaction?: boolean },
			) => {
				if (gated === null && matches(payload)) {
					gated = payload;

					return gate.then(() => originalSave(payload, options));
				}

				return originalSave(payload, options);
			}) as unknown as typeof repository.save);

			return { release, gated: () => gated };
		};

		it('waits for a slow notify to finish before resolving the same key', async () => {
			const { release, gated } = gateSaveMatching(
				(payload) => !Array.isArray(payload) && payload.key === 'connection' && payload.resolvedAt === null,
			);

			const notifyResult = service.notify(
				baseInput({ kind: NotificationKind.ISSUE, key: 'connection', severity: NotificationSeverity.ERROR }),
			);

			// Let notify() actually start (and its gated save() begin waiting) before resolve() is issued.
			await flush();

			let resolveSettled = false;
			const resolveResult = service.resolve('system-module', 'connection').then((outcome) => {
				resolveSettled = true;

				return outcome;
			});

			// resolve() must not race ahead of the still-pending notify() for the same key.
			await flush();
			expect(resolveSettled).toBe(false);

			release();

			const [created, resolved] = await Promise.all([notifyResult, resolveResult]);

			expect(gated()).toMatchObject({ key: 'connection', resolvedAt: null });
			expect(created).not.toBeNull();
			expect(resolved).toBe(true);

			await expect(repository.count()).resolves.toBe(1);

			const row = await repository.findOne({ where: { source: 'system-module', key: 'connection' } });
			expect(row?.resolvedAt).toBeInstanceOf(Date);
		});

		it('lets two different keys proceed without waiting on each other', async () => {
			const { release, gated } = gateSaveMatching(
				(payload) => !Array.isArray(payload) && payload.key === 'connection-a',
			);

			const slowResult = service.notify(
				baseInput({ kind: NotificationKind.ISSUE, key: 'connection-a', severity: NotificationSeverity.ERROR }),
			);

			await flush();

			let fastSettled = false;
			const fastResult = service
				.notify(baseInput({ kind: NotificationKind.ISSUE, key: 'connection-b', severity: NotificationSeverity.ERROR }))
				.then((outcome) => {
					fastSettled = true;

					return outcome;
				});

			await fastResult;
			expect(fastSettled).toBe(true);

			release();

			await slowResult;

			expect(gated()).toMatchObject({ key: 'connection-a' });

			await expect(repository.count()).resolves.toBe(2);
		});

		it('resolveAll waits for a pending notify of the same source before counting resolutions', async () => {
			const { release, gated } = gateSaveMatching(
				(payload) => !Array.isArray(payload) && payload.key === 'connection' && payload.resolvedAt === null,
			);

			const pendingNotify = service.notify(
				baseInput({ kind: NotificationKind.ISSUE, key: 'connection', severity: NotificationSeverity.ERROR }),
			);

			await flush();

			let resolveAllSettled = false;
			const resolveAllResult = service.resolveAll('system-module').then((count) => {
				resolveAllSettled = true;

				return count;
			});

			await flush();
			expect(resolveAllSettled).toBe(false);

			release();

			const [, count] = await Promise.all([pendingNotify, resolveAllResult]);

			expect(gated()).toMatchObject({ key: 'connection', resolvedAt: null });
			expect(count).toBe(1);
			await expect(repository.count({ where: { resolvedAt: Not(IsNull()) } })).resolves.toBe(1);
		});

		it('empties its internal chain map once every queued write has settled', async () => {
			await Promise.all([
				service.notify(
					baseInput({ kind: NotificationKind.ISSUE, key: 'connection', severity: NotificationSeverity.ERROR }),
				),
				service.notify(
					baseInput({ kind: NotificationKind.ISSUE, key: 'connection', severity: NotificationSeverity.ERROR }),
				),
				service.resolve('system-module', 'connection'),
				service.notify(baseInput({ key: 'update-available' })),
			]);

			// The map's own cleanup runs off the settled chain, one microtask behind the awaited calls above.
			await flush();
			await flush();

			const chains = (service as unknown as { chains: Map<string, unknown> }).chains;

			expect(chains.size).toBe(0);
		});

		it('serialises a racing notify() behind an in-flight resolveAll for the same source', async () => {
			const originalRow = await seed({
				key: 'connection',
				kind: NotificationKind.ISSUE,
				severity: NotificationSeverity.ERROR,
				title: 'Connection lost',
				occurrences: 1,
			});

			const { release, gated } = gateSaveMatching(
				(payload) => Array.isArray(payload) && payload.every((notification) => notification.source === 'system-module'),
			);

			const resolveAllResult = service.resolveAll('system-module');

			// Let resolveAll() find its target row and reach the gated save() before the racing
			// notify() is issued.
			await flush();

			let notifySettled = false;
			const notifyResult = service
				.notify(
					baseInput({
						kind: NotificationKind.ISSUE,
						key: 'connection',
						severity: NotificationSeverity.ERROR,
						title: 'Still disconnected',
					}),
				)
				.then((result) => {
					notifySettled = true;

					return result;
				});

			// The racing notify() must not run ahead of the resolveAll() already in flight for
			// this source - otherwise its atomic UPDATE and resolveAll's save() would race the
			// same row, and the persisted result would depend on interleaving.
			await flush();
			expect(notifySettled).toBe(false);

			release();

			const [resolvedCount, created] = await Promise.all([resolveAllResult, notifyResult]);

			expect(gated()).toEqual([expect.objectContaining({ source: 'system-module' })]);
			expect(resolvedCount).toBe(1);
			expect(created).not.toBeNull();

			// The racing notify() only reaches the database after resolveAll's own resolution has
			// committed, so it opens its own fresh occurrence instead of colliding with (and
			// corrupting) the row resolveAll just resolved.
			expect(created?.id).not.toBe(originalRow.id);
			expect(created?.title).toBe('Still disconnected');
			expect(created?.resolvedAt).toBeNull();

			const reloadedOriginal = await repository.findOne({ where: { id: originalRow.id } });
			expect(reloadedOriginal?.resolvedAt).toBeInstanceOf(Date);
			// Untouched by the racing notify() - its own database write never got a chance to run
			// until after this row was already resolved, so nothing overwrote or was overwritten.
			expect(reloadedOriginal?.occurrences).toBe(1);

			const reloadedCreated = await repository.findOne({ where: { id: created?.id } });
			expect(reloadedCreated?.occurrences).toBe(created?.occurrences);
			expect(reloadedCreated?.resolvedAt).toBeNull();

			await expect(repository.count({ where: { source: 'system-module', key: 'connection' } })).resolves.toBe(2);
		});

		it('lets a different source proceed while resolveAll on one source is held', async () => {
			await seed({ key: 'connection', kind: NotificationKind.ISSUE, severity: NotificationSeverity.ERROR });

			const { release, gated } = gateSaveMatching(
				(payload) => Array.isArray(payload) && payload.every((notification) => notification.source === 'system-module'),
			);

			const resolveAllResult = service.resolveAll('system-module');

			await flush();

			let notifySettled = false;
			const notifyResult = service
				.notify(
					baseInput({
						source: 'weather-module',
						kind: NotificationKind.ISSUE,
						key: 'forecast',
						severity: NotificationSeverity.ERROR,
					}),
				)
				.then((result) => {
					notifySettled = true;

					return result;
				});

			await notifyResult;
			expect(notifySettled).toBe(true);

			release();

			await expect(resolveAllResult).resolves.toBe(1);

			expect(gated()).toEqual([expect.objectContaining({ source: 'system-module' })]);
		});

		it('empties its internal source-barrier map once resolveAll settles', async () => {
			await seed({ key: 'connection', kind: NotificationKind.ISSUE, severity: NotificationSeverity.ERROR });

			await service.resolveAll('system-module');

			await flush();
			await flush();

			const sourceBarriers = (service as unknown as { sourceBarriers: Map<string, unknown> }).sourceBarriers;

			expect(sourceBarriers.size).toBe(0);
		});
	});

	describe('notify - validation', () => {
		it('refuses a non-object input, rather than throwing at the emitter', async () => {
			const warn = jest.spyOn(Logger.prototype, 'warn');

			await expect(service.notify(null as never)).resolves.toBeNull();

			await expect(repository.count()).resolves.toBe(0);
			expect(warn).toHaveBeenCalledTimes(1);
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('truncates the title and the message', async () => {
			const created = await service.notify(
				baseInput({
					title: 'a'.repeat(NOTIFICATION_TITLE_MAX_LENGTH + 10),
					message: 'b'.repeat(NOTIFICATION_MESSAGE_MAX_LENGTH + 10),
				}),
			);

			expect(created?.title).toHaveLength(NOTIFICATION_TITLE_MAX_LENGTH);
			expect(created?.message).toHaveLength(NOTIFICATION_MESSAGE_MAX_LENGTH);
		});

		it('drops the fourth action', async () => {
			const link = (label: string) => ({ type: NotificationActionType.LINK as const, label, url: '/system/info' });

			const created = await service.notify(
				baseInput({ actions: [link('one'), link('two'), link('three'), link('four')] }),
			);

			expect(created?.actions).toHaveLength(3);
		});

		it.each([
			[
				'a link with a javascript scheme',
				baseInput({ actions: [{ type: NotificationActionType.LINK, label: 'Run', url: 'javascript:alert(1)' }] }),
			],
			['an oversized data payload', baseInput({ data: { blob: 'x'.repeat(5000) } })],
			['a nested data payload', baseInput({ data: { nested: { deep: true } } as never })],
			['an unknown severity', baseInput({ severity: 'catastrophic' as NotificationSeverity })],
		])('refuses %s', async (_label, input) => {
			const warn = jest.spyOn(Logger.prototype, 'warn');

			await expect(service.notify(input)).resolves.toBeNull();

			await expect(repository.count()).resolves.toBe(0);
			expect(warn).toHaveBeenCalledTimes(1);
		});
	});

	describe('notify - replace', () => {
		const issue = (severity: NotificationSeverity): CreateNotificationInput =>
			baseInput({ kind: NotificationKind.ISSUE, key: 'sync', severity });
		const open = () => repository.findOneByOrFail({ key: 'sync', resolvedAt: IsNull() });

		it('closes the open row and creates a new one', async () => {
			const first = await service.notify(issue(NotificationSeverity.INFO), { replace: true });
			const second = await service.notify(issue(NotificationSeverity.WARNING), { replace: true });

			await expect(open()).resolves.toMatchObject({ id: second?.id, occurrences: 1 });
			await expect(repository.findOneByOrFail({ id: first?.id })).resolves.toMatchObject({
				resolvedAt: expect.any(Date) as Date,
			});
			expect(eventEmitter.emit.mock.calls).toEqual([
				[EventType.NOTIFICATION_CREATED, expect.objectContaining({ id: first?.id })],
				[EventType.NOTIFICATION_UPDATED, expect.objectContaining({ id: first?.id })],
				[EventType.NOTIFICATION_CREATED, expect.objectContaining({ id: second?.id })],
			]);
		});

		it('leaves the open row as it was when the new one cannot be stored', async () => {
			jest.spyOn(Logger.prototype, 'error').mockImplementation();
			const before = await seed({ kind: NotificationKind.ISSUE, key: 'sync', dismissedAt: new Date('2026-09-02') });
			// The transaction has a repository of its own.
			jest.spyOn(Repository.prototype, 'save').mockRejectedValueOnce(new Error('locked'));

			await expect(service.notify(issue(NotificationSeverity.WARNING), { replace: true })).resolves.toBeNull();
			await expect(open()).resolves.toEqual(before);
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('leaves the open row as it was when the rate limit is used up', async () => {
			jest.spyOn(Logger.prototype, 'warn').mockImplementation();
			const before = await seed({ kind: NotificationKind.ISSUE, key: 'sync' });

			for (let i = 0; i < NOTIFICATION_RATE_LIMIT_PER_MINUTE; i++) {
				await service.notify(baseInput());
			}

			await expect(service.notify(issue(NotificationSeverity.WARNING), { replace: true })).resolves.toBeNull();
			await expect(open()).resolves.toEqual(before);
		});
	});

	describe('keepOpen', () => {
		it('only marks the open row as current', async () => {
			const before = await seed({ kind: NotificationKind.ISSUE, key: 'sync' });

			await expect(service.keepOpen('system-module', 'sync')).resolves.toMatchObject({ id: before.id });

			const after = await repository.findOneByOrFail({ id: before.id });
			expect(new Date(after.updatedAt).getTime()).toBeGreaterThan(new Date(before.updatedAt).getTime());
			expect({ ...after, updatedAt: null }).toEqual({ ...before, updatedAt: null });
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});

		it('finds nothing once the row is resolved', async () => {
			await seed({ kind: NotificationKind.ISSUE, key: 'sync', resolvedAt: new Date() });

			await expect(service.keepOpen('system-module', 'sync')).resolves.toBeNull();
		});
	});

	describe('notify - rate guard', () => {
		it('drops calls beyond the per-minute budget and warns once per source', async () => {
			const warn = jest.spyOn(Logger.prototype, 'warn');

			for (let attempt = 0; attempt < NOTIFICATION_RATE_LIMIT_PER_MINUTE; attempt++) {
				await expect(service.notify(baseInput())).resolves.not.toBeNull();
			}

			await expect(service.notify(baseInput())).resolves.toBeNull();
			await expect(service.notify(baseInput())).resolves.toBeNull();

			await expect(repository.count()).resolves.toBe(NOTIFICATION_RATE_LIMIT_PER_MINUTE);
			expect(warn).toHaveBeenCalledTimes(1);
		});

		it('budgets each source separately', async () => {
			for (let attempt = 0; attempt < NOTIFICATION_RATE_LIMIT_PER_MINUTE; attempt++) {
				await service.notify(baseInput());
			}

			await expect(service.notify(baseInput())).resolves.toBeNull();
			await expect(service.notify(baseInput({ source: 'weather-module' }))).resolves.not.toBeNull();
		});

		it('keeps the life-safety budget of a source apart from its other calls', async () => {
			const safety = { budget: NotificationBudget.LIFE_SAFETY };

			for (let attempt = 0; attempt < NOTIFICATION_RATE_LIMIT_PER_MINUTE; attempt++) {
				await service.notify(baseInput());
			}

			await expect(service.notify(baseInput())).resolves.toBeNull();

			// It is limited as well, so a source stuck in a loop cannot fill the table through it.
			for (let attempt = 0; attempt < NOTIFICATION_RATE_LIMIT_PER_MINUTE; attempt++) {
				await expect(service.notify(baseInput(), safety)).resolves.not.toBeNull();
			}

			await expect(service.notify(baseInput(), safety)).resolves.toBeNull();
		});

		it('lets the window slide once the oldest calls have aged out', async () => {
			const startedAt = Date.now();
			const clock = jest.spyOn(Date, 'now').mockReturnValue(startedAt);

			for (let attempt = 0; attempt < NOTIFICATION_RATE_LIMIT_PER_MINUTE; attempt++) {
				await service.notify(baseInput());
			}

			await expect(service.notify(baseInput())).resolves.toBeNull();

			clock.mockReturnValue(startedAt + 60_001);

			await expect(service.notify(baseInput())).resolves.not.toBeNull();
		});

		it('refuses the 61st call inside any 60 second span, even when it straddles a minute boundary', async () => {
			const startedAt = Date.now();
			const clock = jest.spyOn(Date, 'now').mockReturnValue(startedAt);

			// One call opens the source's history.
			await expect(service.notify(baseInput())).resolves.not.toBeNull();

			// 59 more just before the minute is up: 60 calls inside the span so far.
			clock.mockReturnValue(startedAt + 59_000);

			for (let attempt = 0; attempt < NOTIFICATION_RATE_LIMIT_PER_MINUTE - 1; attempt++) {
				await expect(service.notify(baseInput())).resolves.not.toBeNull();
			}

			// Just past the minute only the opening call has aged out, so exactly one more fits.
			clock.mockReturnValue(startedAt + 60_001);

			await expect(service.notify(baseInput())).resolves.not.toBeNull();

			// The next one is the 61st inside the last 60 seconds, whatever the wall clock says.
			await expect(service.notify(baseInput())).resolves.toBeNull();
		});
	});

	describe('notify - storage failures', () => {
		it('swallows a write failure, logs it and returns null', async () => {
			const error = jest.spyOn(Logger.prototype, 'error');
			jest.spyOn(repository, 'save').mockRejectedValue(new Error('SQLITE_ERROR: no such table'));

			await expect(service.notify(baseInput())).resolves.toBeNull();

			expect(error).toHaveBeenCalledTimes(1);
			expect(eventEmitter.emit).not.toHaveBeenCalled();
		});
	});

	describe('events', () => {
		it('emits a created pointer on insert and an updated pointer on upsert', async () => {
			const created = await service.notify(baseInput({ key: 'update-available' }));

			expect(eventEmitter.emit).toHaveBeenNthCalledWith(1, EventType.NOTIFICATION_CREATED, {
				id: created.id,
				kind: NotificationKind.EVENT,
				severity: NotificationSeverity.INFO,
				source: 'system-module',
			});

			await service.notify(baseInput({ key: 'update-available' }));

			expect(eventEmitter.emit).toHaveBeenNthCalledWith(2, EventType.NOTIFICATION_UPDATED, {
				id: created.id,
				kind: NotificationKind.EVENT,
				severity: NotificationSeverity.INFO,
				source: 'system-module',
			});
		});

		it('emits an updated pointer when a notification is read, dismissed or resolved', async () => {
			const created = await service.notify(baseInput({ kind: NotificationKind.ISSUE, key: 'connection' }));
			eventEmitter.emit.mockClear();

			await service.markRead(created.id, true);
			await service.dismiss(created.id, true);
			await service.resolve('system-module', 'connection');

			const pointer = {
				id: created.id,
				kind: NotificationKind.ISSUE,
				severity: NotificationSeverity.INFO,
				source: 'system-module',
			};

			expect(eventEmitter.emit).toHaveBeenCalledTimes(3);
			expect(eventEmitter.emit).toHaveBeenNthCalledWith(1, EventType.NOTIFICATION_UPDATED, pointer);
			expect(eventEmitter.emit).toHaveBeenNthCalledWith(2, EventType.NOTIFICATION_UPDATED, pointer);
			expect(eventEmitter.emit).toHaveBeenNthCalledWith(3, EventType.NOTIFICATION_UPDATED, pointer);
		});

		it('emits a deleted pointer carrying only the id', async () => {
			const created = await service.notify(baseInput());
			eventEmitter.emit.mockClear();

			await service.remove(created.id);

			expect(eventEmitter.emit).toHaveBeenCalledWith(EventType.NOTIFICATION_DELETED, { id: created.id });
		});
	});

	describe('markRead, dismiss and remove', () => {
		it('marks a notification read and unread again', async () => {
			const created = await service.notify(baseInput());

			await expect(service.markRead(created.id, true)).resolves.toMatchObject({ readAt: expect.any(Date) as Date });
			await expect(service.markRead(created.id, false)).resolves.toMatchObject({ readAt: null });
		});

		it('dismisses a notification and restores it', async () => {
			const created = await service.notify(baseInput());

			await expect(service.dismiss(created.id, true)).resolves.toMatchObject({ dismissedAt: expect.any(Date) as Date });
			await expect(service.dismiss(created.id, false)).resolves.toMatchObject({ dismissedAt: null });
		});

		it('resolves a persistent issue when it is dismissed, and leaves the resolution when un-dismissed', async () => {
			// A persistent issue is never re-detected by its source (that is what `persistent`
			// means), so the administrator dismissing it is the only way it ever ends. A
			// non-persistent issue keeps the ordinary behaviour: dismissing it only hides it.
			const persistentIssue = await service.notify(
				baseInput({ kind: NotificationKind.ISSUE, key: 'update-failed', persistent: true }),
			);
			const ordinaryIssue = await service.notify(baseInput({ kind: NotificationKind.ISSUE, key: 'connection' }));

			const dismissed = await service.dismiss(persistentIssue.id, true);

			expect(dismissed.resolvedAt).toBeInstanceOf(Date);
			expect(dismissed.resolvedAt).toEqual(dismissed.dismissedAt);

			await expect(service.dismiss(ordinaryIssue.id, true)).resolves.toMatchObject({ resolvedAt: null });

			// Un-dismissing only reopens the dismissal - the condition was never re-detected,
			// so the resolution this set stands exactly as it was left.
			const undismissed = await service.dismiss(persistentIssue.id, false);

			expect(undismissed.dismissedAt).toBeNull();
			expect(undismissed.resolvedAt).toEqual(dismissed.resolvedAt);
		});

		it('removes the row', async () => {
			const created = await service.notify(baseInput());

			await service.remove(created.id);

			await expect(repository.count()).resolves.toBe(0);
		});

		it.each([
			['markRead', (id: string) => service.markRead(id, true)],
			['dismiss', (id: string) => service.dismiss(id, true)],
			['remove', (id: string) => service.remove(id)],
		])('reports %s against an unknown id as not found', async (_label, call) => {
			await expect(call('11111111-1111-4111-8111-111111111111')).rejects.toThrow(NotificationsNotFoundException);
		});
	});

	describe('findOne and countUnread', () => {
		it('returns null for an unknown id', async () => {
			await expect(service.findOne('11111111-1111-4111-8111-111111111111')).resolves.toBeNull();
		});

		it('counts only unread rows that are neither dismissed nor resolved', async () => {
			await seed({ title: 'unread active' });
			await seed({ title: 'read active', readAt: new Date() });
			await seed({ title: 'unread dismissed', dismissedAt: new Date() });
			await seed({ title: 'unread resolved', key: 'a', resolvedAt: new Date() });

			await expect(service.countUnread()).resolves.toBe(1);
		});
	});

	describe('findAll', () => {
		const at = (iso: string) => new Date(iso);

		beforeEach(async () => {
			await seed({ title: 'oldest active', createdAt: at('2026-09-01T10:00:00.000Z') });
			await seed({ title: 'newest active', createdAt: at('2026-09-01T12:00:00.000Z'), readAt: new Date() });
			await seed({ title: 'middle active', createdAt: at('2026-09-01T11:00:00.000Z') });
			await seed({ title: 'dismissed', createdAt: at('2026-09-01T13:00:00.000Z'), dismissedAt: new Date() });
			await seed({ title: 'resolved', createdAt: at('2026-09-01T14:00:00.000Z'), key: 'x', resolvedAt: new Date() });
		});

		it('returns active rows newest first by default', async () => {
			const rows = await service.findAll({});

			expect(rows.map((row) => row.title)).toEqual(['newest active', 'middle active', 'oldest active']);
		});

		it('returns dismissed, resolved or every row on request', async () => {
			await expect(service.findAll({ status: 'dismissed' })).resolves.toHaveLength(1);
			await expect(service.findAll({ status: 'resolved' })).resolves.toHaveLength(1);
			await expect(service.findAll({ status: 'all' })).resolves.toHaveLength(5);
		});

		it('filters by unread', async () => {
			const unread = await service.findAll({ unread: true });

			expect(unread.map((row) => row.title)).toEqual(['middle active', 'oldest active']);
		});

		it('filters by severity, source and kind', async () => {
			await seed({
				title: 'warning from weather',
				source: 'weather-module',
				kind: NotificationKind.ISSUE,
				key: 'forecast',
				severity: NotificationSeverity.WARNING,
				createdAt: at('2026-09-01T15:00:00.000Z'),
			});

			await expect(service.findAll({ severity: [NotificationSeverity.WARNING] })).resolves.toHaveLength(1);
			await expect(service.findAll({ source: 'weather-module' })).resolves.toHaveLength(1);
			await expect(service.findAll({ kind: NotificationKind.ISSUE })).resolves.toHaveLength(1);
		});

		it('continues after the cursor row', async () => {
			const [first] = await service.findAll({});

			const next = await service.findAll({ afterId: first.id });

			expect(next.map((row) => row.title)).toEqual(['middle active', 'oldest active']);
		});

		it('breaks a created_at tie by descending id and never repeats the cursor row', async () => {
			const tie = at('2026-09-01T16:00:00.000Z');
			const one = await seed({ title: 'tied one', createdAt: tie });
			const other = await seed({ title: 'tied two', createdAt: tie });

			// Same instant, so only the id decides; the list runs newest first in both keys.
			const [expectedFirst, expectedSecond] = [one, other].sort((left, right) => (left.id > right.id ? -1 : 1));

			const firstPage = await service.findAll({ limit: 1 });
			expect(firstPage.map((row) => row.id)).toEqual([expectedFirst.id]);

			const secondPage = await service.findAll({ afterId: expectedFirst.id, limit: 1 });
			expect(secondPage.map((row) => row.id)).toEqual([expectedSecond.id]);
		});

		it('ignores a cursor that no longer exists', async () => {
			const rows = await service.findAll({ afterId: '11111111-1111-4111-8111-111111111111' });

			expect(rows).toHaveLength(3);
		});

		it('honours the requested limit', async () => {
			await expect(service.findAll({ limit: 2 })).resolves.toHaveLength(2);
		});

		it('caps the limit one row above the client-facing maximum', async () => {
			// The controller requests `limit + 1` rows to learn whether another page
			// follows without a separate count query, so the service's own ceiling has to
			// admit that one extra row at the client-visible maximum (NOTIFICATIONS_MAX_PAGE_SIZE)
			// or `has_more` would be silently lost for a request at exactly that maximum.
			const find = jest.spyOn(repository, 'find');

			await service.findAll({ limit: 5_000 });

			expect(find.mock.calls[0][0]?.take).toBe(NOTIFICATIONS_MAX_PAGE_SIZE + 1);
		});
	});
});
