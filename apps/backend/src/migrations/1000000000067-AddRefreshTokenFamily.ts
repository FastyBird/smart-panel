import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRefreshTokenFamily1000000000067 implements MigrationInterface {
	name = 'AddRefreshTokenFamily1000000000067';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" ADD COLUMN "familyId" varchar`);
		await queryRunner.query(`CREATE INDEX "IDX_auth_module_tokens_family_id" ON "auth_module_tokens" ("familyId")`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`DROP INDEX "IDX_auth_module_tokens_family_id"`);
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" DROP COLUMN "familyId"`);
	}
}
