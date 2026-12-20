import { PropertyCommandOrderRegistry } from './property-command-order.registry';

describe('PropertyCommandOrderRegistry', () => {
	const session = '0b5ad3a4-6c3b-4a55-9d3c-5f1f0a6f2f11';

	it('supersedes an older command once a newer one is admitted for the same property', () => {
		const registry = new PropertyCommandOrderRegistry();
		const older = registry.begin({ session, sequence: 1 }, ['on', 'brightness']);
		const newer = registry.begin({ session, sequence: 2 }, ['on']);

		expect(older.isSuperseded('on')).toBe(false);

		newer.admit(['on']);

		expect(older.isSuperseded('on')).toBe(true);
		expect(older.isSuperseded('brightness')).toBe(false);
		expect(newer.isSuperseded('on')).toBe(false);
	});

	it('supersedes an older command that arrives after the newer one ended', () => {
		const registry = new PropertyCommandOrderRegistry();
		const newer = registry.begin({ session, sequence: 2 }, ['on']);
		newer.admit(['on']);
		newer.release();

		expect(registry.begin({ session: session.toUpperCase(), sequence: 1 }, ['ON']).isSuperseded('on')).toBe(true);
		expect(registry.begin({ session, sequence: 3 }, ['on']).isSuperseded('on')).toBe(false);
	});

	it('does not compare commands of different sessions', () => {
		const registry = new PropertyCommandOrderRegistry();
		const first = registry.begin({ session, sequence: 1 }, ['on']);
		registry.begin({ session: '5fb0f4a1-93b5-4a5e-8f25-2f0c6ad0f0de', sequence: 9 }, ['on']).admit(['on']);

		expect(first.isSuperseded('on')).toBe(false);
	});

	it('keeps the evidence of a command in progress when the history is full', () => {
		const registry = new PropertyCommandOrderRegistry(2);
		const older = registry.begin({ session, sequence: 1 }, ['a']);
		registry.begin({ session, sequence: 2 }, ['a', 'b', 'c']).admit(['a', 'b', 'c']);

		expect(older.isSuperseded('a')).toBe(true);
		const late = registry.begin({ session, sequence: 1 }, ['a', 'c']);
		expect(late.isSuperseded('a')).toBe(false);
		expect(late.isSuperseded('c')).toBe(true);
	});
});
