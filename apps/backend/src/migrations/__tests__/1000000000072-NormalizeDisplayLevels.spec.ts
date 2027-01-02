import { DataSource } from 'typeorm';

import { NormalizeDisplayLevels1000000000072 } from '../1000000000072-NormalizeDisplayLevels';

describe('NormalizeDisplayLevels', () => {
	it('rounds stored percentages once and preserves other settings and subsequent edits', async () => {
		const database = await new DataSource({ type: 'sqlite', database: ':memory:' }).initialize();
		const runner = database.createQueryRunner();
		const migration = new NormalizeDisplayLevels1000000000072();
		try {
			await runner.query(`CREATE TABLE "displays_module_displays" (
				"id" TEXT PRIMARY KEY, "brightness" INTEGER, "speakerVolume" INTEGER, "microphoneVolume" INTEGER,
				"microphone" BOOLEAN
			)`);
			await runner.query(`INSERT INTO "displays_module_displays" VALUES
				('hall', 44.49, 30.5, 99.9, 0), ('kitchen', 0, 100, 25, 1)`);

			await migration.up(runner);
			const read = () => runner.query('SELECT * FROM "displays_module_displays" ORDER BY "id"');
			expect(await read()).toEqual([
				{ id: 'hall', brightness: 44, speakerVolume: 31, microphoneVolume: 100, microphone: 0 },
				{ id: 'kitchen', brightness: 0, speakerVolume: 100, microphoneVolume: 25, microphone: 1 },
			]);
			await runner.query(`UPDATE "displays_module_displays" SET "brightness" = 60 WHERE "id" = 'hall'`);
			await migration.up(runner);
			await migration.down();
			expect(await read()).toMatchObject([
				{ id: 'hall', brightness: 60 },
				{ id: 'kitchen', brightness: 0 },
			]);
		} finally {
			await runner.release();
			await database.destroy();
		}
	});
});
