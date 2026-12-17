import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBuddyMessageRequestActions1000000000069 implements MigrationInterface {
	name = 'AddBuddyMessageRequestActions1000000000069';

	async up(runner: QueryRunner): Promise<void> {
		await runner.query(
			'ALTER TABLE "buddy_module_message_requests" ADD COLUMN "actionsMayHaveRun" boolean NOT NULL DEFAULT (0)',
		);
	}

	async down(runner: QueryRunner): Promise<void> {
		await runner.query('ALTER TABLE "buddy_module_message_requests" DROP COLUMN "actionsMayHaveRun"');
	}
}
