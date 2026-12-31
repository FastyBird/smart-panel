import { MigrationInterface, QueryRunner } from 'typeorm';

/** SQLite integer affinity retained fractional percentages accepted by older Displays clients. */
export class NormalizeDisplayLevels1000000000072 implements MigrationInterface {
	name = 'NormalizeDisplayLevels1000000000072';

	public async up(queryRunner: QueryRunner): Promise<void> {
		for (const column of ['brightness', 'speakerVolume', 'microphoneVolume']) {
			await queryRunner.query(
				`UPDATE "displays_module_displays" SET "${column}" = ROUND("${column}")
				 WHERE "${column}" BETWEEN 0 AND 100 AND "${column}" != ROUND("${column}")`,
			);
		}
	}

	public down(): Promise<void> {
		// The old API accepts whole percentages. The original fractions cannot be recovered.
		return Promise.resolve();
	}
}
