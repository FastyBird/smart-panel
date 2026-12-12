import { DataSource } from 'typeorm';

import { AddRefreshTokenFamily1000000000067 } from '../1000000000067-AddRefreshTokenFamily';

describe('AddRefreshTokenFamily migration round trip', () => {
	it('adds an indexed nullable family column and preserves token rows when reverting', async () => {
		const database = await new DataSource({ type: 'sqlite', database: ':memory:' }).initialize();
		const runner = database.createQueryRunner();
		const migration = new AddRefreshTokenFamily1000000000067();

		try {
			await runner.query(
				`CREATE TABLE "auth_module_tokens" ("id" varchar PRIMARY KEY, "hashedToken" varchar NOT NULL, "successorId" varchar)`,
			);
			await runner.query(`INSERT INTO "auth_module_tokens" ("id", "hashedToken") VALUES ('token-id', 'stored-hash')`);

			await migration.up(runner);

			const migrated = await runner.getTable('auth_module_tokens');
			expect(migrated?.findColumnByName('familyId')?.isNullable).toBe(true);
			expect(migrated?.indices.some((index) => index.name === 'IDX_auth_module_tokens_family_id')).toBe(true);
			expect(await runner.query(`SELECT * FROM "auth_module_tokens"`)).toEqual([
				{ id: 'token-id', hashedToken: 'stored-hash', successorId: null, familyId: null },
			]);

			await runner.query(`UPDATE "auth_module_tokens" SET "familyId" = 'family-id'`);
			await migration.down(runner);

			const reverted = await runner.getTable('auth_module_tokens');
			expect(reverted?.findColumnByName('familyId')).toBeUndefined();
			expect(reverted?.indices.some((index) => index.name === 'IDX_auth_module_tokens_family_id')).toBe(false);

			await migration.up(runner);
			expect(await runner.query(`SELECT * FROM "auth_module_tokens"`)).toEqual([
				{ id: 'token-id', hashedToken: 'stored-hash', successorId: null, familyId: null },
			]);
		} finally {
			await runner.release();
			await database.destroy();
		}
	});

	it('backfills pre-upgrade rotation chains into families rooted at their first token', async () => {
		const database = await new DataSource({ type: 'sqlite', database: ':memory:' }).initialize();
		const runner = database.createQueryRunner();

		try {
			await runner.query(
				`CREATE TABLE "auth_module_tokens" ("id" varchar PRIMARY KEY, "hashedToken" varchar NOT NULL, "successorId" varchar)`,
			);
			// a -> b -> c is one chain, d -> e another, f stands alone, x -> y is a corrupt cycle with no root.
			await runner.query(
				`INSERT INTO "auth_module_tokens" ("id", "hashedToken", "successorId") VALUES
					('a', 'ha', 'b'), ('b', 'hb', 'c'), ('c', 'hc', NULL),
					('d', 'hd', 'e'), ('e', 'he', NULL),
					('f', 'hf', NULL),
					('x', 'hx', 'y'), ('y', 'hy', 'x')`,
			);

			await new AddRefreshTokenFamily1000000000067().up(runner);

			const rows = (await runner.query(`SELECT "id", "familyId" FROM "auth_module_tokens" ORDER BY "id"`)) as {
				id: string;
				familyId: string | null;
			}[];

			expect(Object.fromEntries(rows.map((row) => [row.id, row.familyId]))).toEqual({
				a: 'a',
				b: 'a',
				c: 'a',
				d: 'd',
				e: 'd',
				f: null,
				x: null,
				y: null,
			});
		} finally {
			await runner.release();
			await database.destroy();
		}
	});
});
