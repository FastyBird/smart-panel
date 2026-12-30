import { MigrationInterface, QueryRunner } from 'typeorm';

import { extendCategoryCheck, reduceCategoryCheck } from './utils/category-check.utils';

const additions = [
	['devices_module_devices', ['display']],
	['devices_module_channels', ['diagnostic_temperature', 'proximity', 'screen']],
] as const;

/**
 * The registration link already has UNIQUE(identifier, type). Only the stored category allowlists
 * change. As in migration 59, keep the physical rows, catalog births, FTS and ownership triggers.
 */
export class AddDisplayDeviceCategories1000000000071 implements MigrationInterface {
	name = 'AddDisplayDeviceCategories1000000000071';

	async up(runner: QueryRunner): Promise<void> {
		await this.rewrite(runner, true);
	}

	async down(runner: QueryRunner): Promise<void> {
		await this.rewrite(runner, false);
	}

	private async rewrite(runner: QueryRunner, extend: boolean): Promise<void> {
		if (!runner.isTransactionActive) {
			return runner.manager.transaction(() => this.rewrite(runner, extend));
		}

		const updates: { table: string; sql: string }[] = [];
		for (const [table, categories] of additions) {
			if (!extend) {
				const used = (await runner.query(
					`SELECT 1 FROM "${table}" WHERE "category" IN (${categories.map(() => '?').join(',')}) LIMIT 1`,
					[...categories],
				)) as unknown[];
				if (used.length) throw new Error('Cannot downgrade while display categories are in use.');
			}
			const [row] = (await runner.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?", [
				table,
			])) as { sql: string }[];
			if (!row?.sql) throw new Error(`Missing table "${table}"`);
			const rewrite = extend ? extendCategoryCheck : reduceCategoryCheck;
			updates.push({ table, sql: rewrite(row.sql, categories) });
		}

		const [version] = (await runner.query('PRAGMA schema_version')) as { schema_version: number }[];
		try {
			await runner.query('PRAGMA writable_schema = ON');
			for (const { table, sql } of updates) {
				await runner.query("UPDATE sqlite_master SET sql = ? WHERE type = 'table' AND name = ?", [sql, table]);
			}
			await runner.query(`PRAGMA schema_version = ${Number(version.schema_version) + 1}`);
		} finally {
			await runner.query('PRAGMA writable_schema = OFF');
		}

		const integrity = (await runner.query('PRAGMA integrity_check')) as { integrity_check: string }[];
		if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') {
			throw new Error('Integrity check failed after updating display categories.');
		}
	}
}
