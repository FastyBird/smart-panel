import { DataSource } from 'typeorm';

import { AddDashboardPageRevision1000000000068 } from '../1000000000068-AddDashboardPageRevision';

describe('AddDashboardPageRevision migration round trip', () => {
	it('starts existing pages at revision 1 and keeps them when reverting', async () => {
		const database = await new DataSource({ type: 'sqlite', database: ':memory:' }).initialize();
		const runner = database.createQueryRunner();
		const migration = new AddDashboardPageRevision1000000000068();

		try {
			await runner.query(
				`CREATE TABLE "dashboard_module_pages" ("id" varchar PRIMARY KEY NOT NULL, "title" varchar NOT NULL, "order" integer NOT NULL DEFAULT (0))`,
			);
			await runner.query(`INSERT INTO "dashboard_module_pages" ("id", "title", "order") VALUES ('page-id', 'Home', 3)`);

			await migration.up(runner);
			expect(await runner.query(`SELECT * FROM "dashboard_module_pages"`)).toEqual([
				{ id: 'page-id', title: 'Home', order: 3, revision: 1 },
			]);

			await runner.query(`UPDATE "dashboard_module_pages" SET "revision" = 4`);
			await migration.down(runner);

			const reverted = await runner.getTable('dashboard_module_pages');
			expect(reverted?.findColumnByName('revision')).toBeUndefined();
			expect(await runner.query(`SELECT * FROM "dashboard_module_pages"`)).toEqual([
				{ id: 'page-id', title: 'Home', order: 3 },
			]);
		} finally {
			await runner.release();
			await database.destroy();
		}
	});
});
