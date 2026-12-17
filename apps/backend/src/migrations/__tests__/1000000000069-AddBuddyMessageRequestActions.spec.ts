import { DataSource } from 'typeorm';

import { AddBuddyMessageRequests1000000000065 } from '../1000000000065-AddBuddyMessageRequests';
import { AddBuddyMessageRequestActions1000000000069 } from '../1000000000069-AddBuddyMessageRequestActions';

describe('AddBuddyMessageRequestActions migration', () => {
	let database: DataSource;

	const columns = async (): Promise<string[]> => {
		const rows: { name: string }[] = await database.query('PRAGMA table_info("buddy_module_message_requests")');

		return rows.map((row) => row.name);
	};

	beforeEach(async () => {
		database = new DataSource({ type: 'sqlite', database: ':memory:' });
		await database.initialize();
	});

	afterEach(async () => {
		await database.destroy();
	});

	it('adds the column with true for requests that failed before, and removes it on down', async () => {
		const runner = database.createQueryRunner();
		const migration = new AddBuddyMessageRequestActions1000000000069();

		try {
			await new AddBuddyMessageRequests1000000000065().up(runner);
			for (const [key, status, errorStatus] of [
				['k-1', 'failed', 400],
				['k-2', 'completed', null],
				['k-3', 'failed', 504],
			]) {
				await database.query(
					'INSERT INTO buddy_module_message_requests ("conversationId", "idempotencyKey", "contentHash", "status", "errorStatus", "expiresAt") VALUES (?, ?, ?, ?, ?, ?)',
					['c-1', key, 'hash', status, errorStatus, 1_700_000_000_000],
				);
			}

			await migration.up(runner);

			await expect(
				database.query(
					'SELECT "idempotencyKey", "errorStatus", "actionsMayHaveRun" FROM buddy_module_message_requests',
				),
			).resolves.toEqual([
				{ idempotencyKey: 'k-1', errorStatus: 500, actionsMayHaveRun: 1 },
				{ idempotencyKey: 'k-2', errorStatus: null, actionsMayHaveRun: 0 },
				{ idempotencyKey: 'k-3', errorStatus: 504, actionsMayHaveRun: 1 },
			]);

			await migration.down(runner);

			expect(await columns()).not.toContain('actionsMayHaveRun');
			await expect(database.query('SELECT * FROM buddy_module_message_requests')).resolves.toHaveLength(3);
		} finally {
			await runner.release();
		}
	});
});
