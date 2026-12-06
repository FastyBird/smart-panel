import { DataSource } from 'typeorm';

import { AddRefreshTokenRotationGrace1000000000066 } from '../1000000000066-AddRefreshTokenRotationGrace';

describe('AddRefreshTokenRotationGrace migration round trip', () => {
	it('preserves token rows when reverting and running again', async () => {
		const database = await new DataSource({ type: 'sqlite', database: ':memory:' }).initialize();
		const runner = database.createQueryRunner();
		const migration = new AddRefreshTokenRotationGrace1000000000066();

		try {
			await runner.query(
				`CREATE TABLE "auth_module_tokens" ("id" varchar PRIMARY KEY, "hashedToken" varchar NOT NULL)`,
			);
			await runner.query(`INSERT INTO "auth_module_tokens" ("id", "hashedToken") VALUES ('token-id', 'stored-hash')`);
			await migration.up(runner);
			await runner.query(
				`UPDATE "auth_module_tokens" SET "rotatedAt" = '2026-12-06 12:00:00', "successorId" = 'successor-id'`,
			);
			await migration.down(runner);

			const reverted = await runner.getTable('auth_module_tokens');
			expect(reverted?.findColumnByName('rotatedAt')).toBeUndefined();
			expect(reverted?.findColumnByName('successorId')).toBeUndefined();

			await migration.up(runner);
			expect(await runner.query(`SELECT * FROM "auth_module_tokens"`)).toEqual([
				{ id: 'token-id', hashedToken: 'stored-hash', rotatedAt: null, successorId: null },
			]);
		} finally {
			await runner.release();
			await database.destroy();
		}
	});
});
