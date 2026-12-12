import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRefreshTokenFamily1000000000067 implements MigrationInterface {
	name = 'AddRefreshTokenFamily1000000000067';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" ADD COLUMN "familyId" varchar`);
		await queryRunner.query(`CREATE INDEX "IDX_auth_module_tokens_family_id" ON "auth_module_tokens" ("familyId")`);

		// Rotation chains stored before this migration (successor links, migration 066) become families rooted at
		// their first token, so logout and reuse detection revoke a pre-upgrade session as a whole. A chain root is a
		// token with a successor that is nobody's successor. `UNION` (not `UNION ALL`) stops on a corrupt cycle.
		await queryRunner.query(`
			WITH RECURSIVE "chain" ("id", "root") AS (
				SELECT "token"."id", "token"."id" FROM "auth_module_tokens" "token"
				WHERE "token"."successorId" IS NOT NULL
					AND NOT EXISTS (
						SELECT 1 FROM "auth_module_tokens" "previous" WHERE "previous"."successorId" = "token"."id"
					)
				UNION
				SELECT "token"."successorId", "chain"."root" FROM "auth_module_tokens" "token"
				INNER JOIN "chain" ON "token"."id" = "chain"."id"
				WHERE "token"."successorId" IS NOT NULL
			)
			UPDATE "auth_module_tokens"
			SET "familyId" = (SELECT "chain"."root" FROM "chain" WHERE "chain"."id" = "auth_module_tokens"."id")
			WHERE "familyId" IS NULL AND "id" IN (SELECT "id" FROM "chain")
		`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX "IDX_auth_module_tokens_family_id"`);
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" DROP COLUMN "familyId"`);
	}
}
