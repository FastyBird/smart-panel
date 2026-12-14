import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pages get a revision, so a write can be refused when the page changed since the client read it. Every page that
 * exists already starts at revision 1, as a new page does.
 */
export class AddDashboardPageRevision1000000000068 implements MigrationInterface {
	name = 'AddDashboardPageRevision1000000000068';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "dashboard_module_pages" ADD COLUMN "revision" integer NOT NULL DEFAULT 1`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "dashboard_module_pages" DROP COLUMN "revision"`);
	}
}
