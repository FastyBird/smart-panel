import { DataSource } from 'typeorm';

import { AddRefreshTokenFamily1000000000067 } from '../1000000000067-AddRefreshTokenFamily';

describe('AddRefreshTokenFamily migration round trip', () => {
	it('adds an indexed nullable family column and preserves token rows when reverting', async () => {
		const database = await new DataSource({ type: 'sqlite', database: ':memory:' }).initialize();
		const runner = database.createQueryRunner();
		const migration = new AddRefreshTokenFamily1000000000067();

		try {
			await runner.query(
				`CREATE TABLE "auth_module_tokens" ("id" varchar PRIMARY KEY, "hashedToken" varchar NOT NULL)`,
			);
			await runner.query(`INSERT INTO "auth_module_tokens" ("id", "hashedToken") VALUES ('token-id', 'stored-hash')`);

			await migration.up(runner);

			const migrated = await runner.getTable('auth_module_tokens');
			expect(migrated?.findColumnByName('familyId')?.isNullable).toBe(true);
			expect(migrated?.indices.some((index) => index.name === 'IDX_auth_module_tokens_family_id')).toBe(true);
			expect(await runner.query(`SELECT * FROM "auth_module_tokens"`)).toEqual([
				{ id: 'token-id', hashedToken: 'stored-hash', familyId: null },
			]);

			await runner.query(`UPDATE "auth_module_tokens" SET "familyId" = 'family-id'`);
			await migration.down(runner);

			const reverted = await runner.getTable('auth_module_tokens');
			expect(reverted?.findColumnByName('familyId')).toBeUndefined();
			expect(reverted?.indices.some((index) => index.name === 'IDX_auth_module_tokens_family_id')).toBe(false);

			await migration.up(runner);
			expect(await runner.query(`SELECT * FROM "auth_module_tokens"`)).toEqual([
				{ id: 'token-id', hashedToken: 'stored-hash', familyId: null },
			]);
		} finally {
			await runner.release();
			await database.destroy();
		}
	});
});
