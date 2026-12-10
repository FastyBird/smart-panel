import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRefreshTokenRotationGrace1000000000066 implements MigrationInterface {
	name = 'AddRefreshTokenRotationGrace1000000000066';

	public async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" ADD COLUMN "rotatedAt" datetime`);
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" ADD COLUMN "successorId" varchar`);
	}

	public async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" DROP COLUMN "successorId"`);
		await queryRunner.query(`ALTER TABLE "auth_module_tokens" DROP COLUMN "rotatedAt"`);
	}
}
