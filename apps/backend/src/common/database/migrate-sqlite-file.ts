import { DataSourceOptions } from 'typeorm';

import { SqliteDataSource } from './sqlite-data-source';

/**
 * Runs the pending migrations on a SQLite file other than the live database, for example one taken from a
 * backup, and returns the names of those it applied. `options` are the options of the live data source.
 */
export const migrateSqliteFile = async (file: string, options: DataSourceOptions): Promise<string[]> => {
	// Such a development database is built from the entities and has no migration history to continue from.
	if (options.synchronize) {
		return [];
	}

	const dataSource = new SqliteDataSource({
		...options,
		database: file,
		// Subscribers react to entity changes of the running application; migrations only change the schema and rows.
		subscribers: [],
		migrationsRun: false,
		dropSchema: false,
	} as DataSourceOptions);

	await dataSource.initialize();

	try {
		const applied = await dataSource.runMigrations();

		return applied.map((migration) => migration.name);
	} finally {
		// Closing writes everything back to the file, so the caller can copy it.
		await dataSource.destroy();
	}
};
