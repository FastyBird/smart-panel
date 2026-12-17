import { DataSource } from 'typeorm';

import { AddBuddyMessageRequests1000000000065 } from '../1000000000065-AddBuddyMessageRequests';
import { AddBuddyMessageRequestActions1000000000069 } from '../1000000000069-AddBuddyMessageRequestActions';
import { BuddyMessageRequestStatus } from '../../modules/buddy/buddy.constants';
import { BuddyMessageRequestEntity } from '../../modules/buddy/entities/buddy-message-request.entity';

describe('AddBuddyMessageRequests migration', () => {
	let database: DataSource;
	let migration: AddBuddyMessageRequests1000000000065;

	const insert = (conversationId: string, key: string) =>
		database.query(
			'INSERT INTO buddy_module_message_requests ("conversationId", "idempotencyKey", "contentHash", "status", "expiresAt") VALUES (?, ?, ?, ?, ?)',
			[conversationId, key, 'hash', 'pending', 1_700_000_000_000],
		);

	beforeEach(async () => {
		database = new DataSource({ type: 'sqlite', database: ':memory:', entities: [BuddyMessageRequestEntity] });
		await database.initialize();
		migration = new AddBuddyMessageRequests1000000000065();
	});

	afterEach(async () => {
		await database.destroy();
	});

	it('creates the ledger with a primary key per conversation and key', async () => {
		const runner = database.createQueryRunner();
		try {
			await migration.up(runner);
			await insert('c-1', 'k-1');
			await insert('c-2', 'k-1');
			await expect(insert('c-1', 'k-1')).rejects.toMatchObject({ code: 'SQLITE_CONSTRAINT' });
		} finally {
			await runner.release();
		}
	});

	it('maps rows to BuddyMessageRequestEntity', async () => {
		const runner = database.createQueryRunner();
		try {
			await migration.up(runner);
			await new AddBuddyMessageRequestActions1000000000069().up(runner);
			const repository = database.getRepository(BuddyMessageRequestEntity);
			await repository.save({
				conversationId: 'c-1',
				idempotencyKey: 'k-1',
				contentHash: 'hash',
				status: BuddyMessageRequestStatus.PENDING,
				expiresAt: 1_700_000_000_000,
			});
			const row = await repository.findOneBy({ conversationId: 'c-1', idempotencyKey: 'k-1' });
			expect(row).toEqual({
				conversationId: 'c-1',
				idempotencyKey: 'k-1',
				contentHash: 'hash',
				status: 'pending',
				assistantMessageId: null,
				errorStatus: null,
				actionsMayHaveRun: false,
				expiresAt: 1_700_000_000_000,
			});
		} finally {
			await runner.release();
		}
	});

	it('drops the ledger on down', async () => {
		const runner = database.createQueryRunner();
		try {
			await migration.up(runner);
			await migration.down(runner);
			const rows = await runner.query("SELECT name FROM sqlite_master WHERE name = 'buddy_module_message_requests'");
			expect(rows).toEqual([]);
		} finally {
			await runner.release();
		}
	});
});
