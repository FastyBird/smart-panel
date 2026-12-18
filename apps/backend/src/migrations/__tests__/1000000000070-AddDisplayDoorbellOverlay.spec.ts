import { DataSource } from 'typeorm';

import { AddDisplayDoorbellOverlay1000000000070 } from '../1000000000070-AddDisplayDoorbellOverlay';

describe('AddDisplayDoorbellOverlay migration round trip', () => {
	it('turns the doorbell overlay on for existing displays and keeps them when reverting', async () => {
		const database = await new DataSource({ type: 'sqlite', database: ':memory:' }).initialize();
		const runner = database.createQueryRunner();
		const migration = new AddDisplayDoorbellOverlay1000000000070();

		try {
			await runner.query(
				`CREATE TABLE "displays_module_displays" ("id" varchar PRIMARY KEY NOT NULL, "macAddress" varchar NOT NULL, "screenSaver" boolean NOT NULL DEFAULT (1))`,
			);
			await runner.query(
				`INSERT INTO "displays_module_displays" ("id", "macAddress", "screenSaver") VALUES ('display-id', 'AA:BB:CC:DD:EE:FF', 0)`,
			);

			await migration.up(runner);
			expect(await runner.query(`SELECT * FROM "displays_module_displays"`)).toEqual([
				{ id: 'display-id', macAddress: 'AA:BB:CC:DD:EE:FF', screenSaver: 0, doorbellOverlay: 1 },
			]);

			const migrated = await runner.getTable('displays_module_displays');
			expect(migrated?.findColumnByName('doorbellOverlay')).toMatchObject({ type: 'boolean', isNullable: false });

			await runner.query(`UPDATE "displays_module_displays" SET "doorbellOverlay" = 0`);
			await migration.down(runner);

			const reverted = await runner.getTable('displays_module_displays');
			expect(reverted?.columns.map((column) => column.name)).toEqual(['id', 'macAddress', 'screenSaver']);
			expect(await runner.query(`SELECT * FROM "displays_module_displays"`)).toEqual([
				{ id: 'display-id', macAddress: 'AA:BB:CC:DD:EE:FF', screenSaver: 0 },
			]);
		} finally {
			await runner.release();
			await database.destroy();
		}
	});
});
