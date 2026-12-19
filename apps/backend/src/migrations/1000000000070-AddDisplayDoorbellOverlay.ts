import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Displays get a setting that says whether a doorbell ring wakes them and shows the doorbell's camera. It is on for every
 * display that exists already, as it is for a new one.
 */
export class AddDisplayDoorbellOverlay1000000000070 implements MigrationInterface {
	name = 'AddDisplayDoorbellOverlay1000000000070';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(
			`ALTER TABLE "displays_module_displays" ADD COLUMN "doorbellOverlay" boolean NOT NULL DEFAULT (1)`,
		);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "displays_module_displays" DROP COLUMN "doorbellOverlay"`);
	}
}
