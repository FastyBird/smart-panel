import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBuddyMessageRequestActions1000000000069 implements MigrationInterface {
	name = 'AddBuddyMessageRequestActions1000000000069';

	async up(runner: QueryRunner): Promise<void> {
		await runner.query(
			'ALTER TABLE "buddy_module_message_requests" ADD COLUMN "actionsMayHaveRun" boolean NOT NULL DEFAULT (0)',
		);
		// What a request that failed before had run by then was not recorded. An answer below 500 cannot say so.
		await runner.query(
			`UPDATE "buddy_module_message_requests"
			SET "actionsMayHaveRun" = 1, "errorStatus" = MAX(COALESCE("errorStatus", 500), 500)
			WHERE "status" = 'failed'`,
		);
	}

	async down(runner: QueryRunner): Promise<void> {
		await runner.query('ALTER TABLE "buddy_module_message_requests" DROP COLUMN "actionsMayHaveRun"');
	}
}
