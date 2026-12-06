import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBuddyMessageRequests1000000000065 implements MigrationInterface {
	name = 'AddBuddyMessageRequests1000000000065';

	async up(runner: QueryRunner): Promise<void> {
		await runner.query(
			`CREATE TABLE "buddy_module_message_requests" (
				"conversationId" varchar NOT NULL,
				"idempotencyKey" varchar NOT NULL,
				"contentHash" varchar NOT NULL,
				"status" varchar NOT NULL,
				"assistantMessageId" varchar,
				"errorStatus" integer,
				"expiresAt" integer NOT NULL,
				PRIMARY KEY ("conversationId", "idempotencyKey")
			)`,
		);
		await runner.query(
			'CREATE INDEX "IDX_buddy_module_message_requests_expiresAt" ON "buddy_module_message_requests" ("expiresAt")',
		);
	}

	async down(runner: QueryRunner): Promise<void> {
		await runner.query('DROP INDEX "IDX_buddy_module_message_requests_expiresAt"');
		await runner.query('DROP TABLE "buddy_module_message_requests"');
	}
}
