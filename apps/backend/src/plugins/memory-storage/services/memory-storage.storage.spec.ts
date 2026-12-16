import { InfluxQLParser } from './influxql-parser';
import { MemoryStorage } from './memory-storage.storage';

describe('MemoryStorage', () => {
	let storage: MemoryStorage;

	beforeEach(async () => {
		storage = new MemoryStorage();

		await storage.initialize();
	});

	afterEach(async () => {
		jest.restoreAllMocks();

		await storage.destroy();
	});

	it('reports a failed strict query, which an ordinary one answers with no rows', async () => {
		const error = new Error('cannot read');

		jest.spyOn(InfluxQLParser.prototype, 'execute').mockImplementation(() => {
			throw error;
		});

		await expect(storage.queryStrict('SELECT * FROM property_value')).rejects.toBe(error);
		await expect(storage.query('SELECT * FROM property_value')).resolves.toEqual([]);
	});

	it('returns the rows of a strict query', async () => {
		await storage.writePoints([
			{ measurement: 'property_value', tags: { propertyId: 'a' }, fields: { numberValue: 1 }, timestamp: new Date() },
		]);

		await expect(storage.queryStrict("SELECT numberValue FROM property_value WHERE propertyId = 'a'")).resolves.toEqual(
			[expect.objectContaining({ numberValue: 1 })],
		);
	});
});
