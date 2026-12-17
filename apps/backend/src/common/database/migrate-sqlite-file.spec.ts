import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DataSource, DataSourceOptions, MigrationInterface, QueryRunner } from 'typeorm';

import { migrateSqliteFile } from './migrate-sqlite-file';

class CreateRooms1000000000001 implements MigrationInterface {
	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query('CREATE TABLE "rooms" ("id" integer PRIMARY KEY, "name" varchar NOT NULL)');
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query('DROP TABLE "rooms"');
	}
}

class AddRoomIcon1000000000002 implements MigrationInterface {
	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query('ALTER TABLE "rooms" ADD COLUMN "icon" varchar');
	}

	async down(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query('ALTER TABLE "rooms" DROP COLUMN "icon"');
	}
}

class Failing1000000000003 implements MigrationInterface {
	async up(queryRunner: QueryRunner): Promise<void> {
		await queryRunner.query('ALTER TABLE "missing" ADD COLUMN "icon" varchar');
	}

	async down(): Promise<void> {}
}

describe('migrateSqliteFile', () => {
	let directory: string;
	let file: string;

	const live = (migrations: DataSourceOptions['migrations'], extra: Partial<DataSourceOptions> = {}) =>
		({
			type: 'sqlite',
			database: join(directory, 'live.sqlite'),
			migrations,
			migrationsTransactionMode: 'each',
			...extra,
		}) as DataSourceOptions;

	const query = async (sql: string): Promise<unknown[]> => {
		const dataSource = await new DataSource({ type: 'sqlite', database: file }).initialize();

		try {
			return await dataSource.query(sql);
		} finally {
			await dataSource.destroy();
		}
	};

	beforeEach(async () => {
		directory = mkdtempSync(join(tmpdir(), 'migrate-sqlite-file-'));
		file = join(directory, 'backup.sqlite');

		await migrateSqliteFile(file, live([CreateRooms1000000000001]));
		await query(`INSERT INTO "rooms" ("id", "name") VALUES (1, 'Kitchen')`);
	});

	afterEach(() => {
		rmSync(directory, { recursive: true, force: true });
	});

	it('applies only the missing migrations to the given file and keeps its data', async () => {
		const options = live([CreateRooms1000000000001, AddRoomIcon1000000000002]);

		await expect(migrateSqliteFile(file, options)).resolves.toEqual(['AddRoomIcon1000000000002']);
		await expect(query('SELECT * FROM "rooms"')).resolves.toEqual([{ id: 1, name: 'Kitchen', icon: null }]);
		await expect(migrateSqliteFile(file, options)).resolves.toEqual([]);
	});

	it('rejects when a migration fails', async () => {
		await expect(migrateSqliteFile(file, live([CreateRooms1000000000001, Failing1000000000003]))).rejects.toThrow(
			'no such table: missing',
		);
	});

	it('leaves a database that is synchronized from the entities alone', async () => {
		await expect(
			migrateSqliteFile(file, live([CreateRooms1000000000001, AddRoomIcon1000000000002], { synchronize: true })),
		).resolves.toEqual([]);
		await expect(query('SELECT * FROM "rooms"')).resolves.toEqual([{ id: 1, name: 'Kitchen' }]);
	});
});
