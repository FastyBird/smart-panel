import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { AddDisplayDeviceCategories1000000000071 } from '../1000000000071-AddDisplayDeviceCategories';
import { initializeThermostatCreationCatalog } from '../../plugins/devices-virtual/services/thermostat-creation-catalog';

jest.setTimeout(60000);

describe('AddDisplayDeviceCategories1000000000071', () => {
	let directory: string;
	let template: string;
	let database: DataSource;
	let previous: string[];
	const migration = AddDisplayDeviceCategories1000000000071;
	const open = (file: string, upgrade: boolean) =>
		new DataSource({
			type: 'sqlite',
			database: file,
			migrations: upgrade ? [...previous, migration] : previous,
			migrationsTransactionMode: 'each',
		}).initialize();
	const schema = () =>
		database.query<{ name: string; sql: string }[]>(
			"SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name",
		);
	const catalog = () =>
		database.query<unknown[]>(`
		SELECT 'device' kind, rowid r, id, catalogBirth birth, identifier, category, name FROM devices_module_devices
		UNION ALL SELECT 'channel', rowid, id, catalogBirth, identifier, category, name FROM devices_module_channels
		UNION ALL SELECT 'property', rowid, id, catalogBirth, identifier, category, name FROM devices_module_channels_properties
		ORDER BY 1, 2`);
	const insertDevice = (category: string) =>
		database.query('INSERT INTO devices_module_devices (id, name, type, category, identifier) VALUES (?, ?, ?, ?, ?)', [
			'display-1',
			'Wall panel',
			'devices-display',
			category,
			'registration-1',
		]);
	const insertChannel = (category: string) =>
		database.query('INSERT INTO devices_module_channels (id, name, type, category, deviceId) VALUES (?, ?, ?, ?, ?)', [
			category,
			category,
			'devices-display',
			category,
			'host',
		]);
	const channels = ['screen', 'diagnostic_temperature', 'proximity'];
	const assertOldChecks = async () => {
		await expect(insertDevice('display')).rejects.toThrow(/CHECK constraint failed/);
		for (const category of channels) await expect(insertChannel(category)).rejects.toThrow(/CHECK constraint failed/);
	};

	beforeAll(async () => {
		directory = await mkdtemp(join(tmpdir(), 'display-categories-'));
		template = join(directory, 'before.sqlite');
		const root = join(__dirname, '..');
		previous = (await readdir(root))
			.filter((file) => file.endsWith('.ts') && file < '1000000000071')
			.sort()
			.map((file) => join(root, file));
		const original = await open(template, false);
		try {
			await original.runMigrations();
			await original.query(
				`INSERT INTO devices_module_devices (id, identifier, name, type, category) VALUES ('host','local','Host','ReTerminalDeviceEntity','terminal')`,
			);
			await original.query(
				`INSERT INTO devices_module_channels (id, identifier, name, type, category, deviceId) VALUES ('cpu','cpu','Chip','ReTerminalChannelEntity','temperature','host')`,
			);
			await original.query(
				`INSERT INTO devices_module_channels_properties (id, identifier, name, type, category, dataType, channelId) VALUES ('temp','temperature','Temperature','ReTerminalChannelPropertyEntity','temperature','float','cpu')`,
			);
		} finally {
			await original.destroy();
		}
	});

	beforeEach(async () => {
		const file = join(directory, 'upgrade.sqlite');
		await copyFile(template, file);
		database = await open(file, true);
	});

	afterEach(async () => {
		if (database?.isInitialized) await database.destroy();
	});

	afterAll(async () => {
		if (directory) await rm(directory, { force: true, recursive: true });
	});

	it('extends only the deployed CHECK lists and keeps host identities, indexes, triggers and uniqueness', async () => {
		await assertOldChecks();
		const before = await schema();
		const rows = await catalog();
		expect(rows).toHaveLength(3);
		expect((await database.runMigrations()).map((entry) => entry.name)).toEqual([migration.name]);
		expect(
			(await schema()).map((row) => ({
				...row,
				sql: row.sql?.replace(",'display'", '').replace(",'diagnostic_temperature','proximity','screen'", ''),
			})),
		).toEqual(before);
		expect(await catalog()).toEqual(rows);
		await database.transaction((manager) => initializeThermostatCreationCatalog(manager, false));
		await expect(insertDevice('unknown-category')).rejects.toThrow(/CHECK constraint failed/);
		await insertDevice('display');
		for (const category of channels) await insertChannel(category);
		await expect(insertChannel('unknown-category')).rejects.toThrow(/CHECK constraint failed/);
		await expect(
			database.query(
				`INSERT INTO devices_module_devices (id, name, type, category, identifier) VALUES ('duplicate','Wall panel','devices-display','display','registration-1')`,
			),
		).rejects.toThrow(/UNIQUE/);
		expect(await database.query('PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
		expect(await database.query('PRAGMA foreign_key_check')).toEqual([]);
		expect(await database.query('PRAGMA writable_schema')).toEqual([{ writable_schema: 0 }]);
		await expect(database.undoLastMigration()).rejects.toThrow(/in use/);
		expect(await database.runMigrations()).toHaveLength(0);
	});

	it('restores the original schema on downgrade before use', async () => {
		const before = await schema();
		const rows = await catalog();
		await database.runMigrations();
		await database.undoLastMigration();
		expect(await schema()).toEqual(before);
		expect(await catalog()).toEqual(rows);
		await assertOldChecks();
	});

	it('rolls back both lists if recording migration history fails and then retries', async () => {
		await database.query(
			`CREATE TRIGGER reject_display_history BEFORE INSERT ON migrations BEGIN SELECT RAISE(ABORT, 'history failure'); END`,
		);
		const before = await schema();
		const rows = await catalog();
		await expect(database.runMigrations()).rejects.toThrow(/history failure/);
		expect(await schema()).toEqual(before);
		expect(await catalog()).toEqual(rows);
		expect(await database.query('PRAGMA writable_schema')).toEqual([{ writable_schema: 0 }]);
		await assertOldChecks();
		await database.query('DROP TRIGGER reject_display_history');
		expect(await database.runMigrations()).toHaveLength(1);
		await insertDevice('display');
	});
});
