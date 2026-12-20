import { PropertyCommandOrderRegistry } from './property-command-order.registry';

describe('PropertyCommandOrderRegistry', () => {
	const session = '0b5ad3a4-6c3b-4a55-9d3c-5f1f0a6f2f11';
	const otherSession = '5fb0f4a1-93b5-4a5e-8f25-2f0c6ad0f0de';

	it('supersedes an older command once a newer one is admitted for the same property', () => {
		const registry = new PropertyCommandOrderRegistry();
		const older = registry.begin({ session, sequence: 1 });
		const newer = registry.begin({ session, sequence: 2 });

		expect(older.isSuperseded('on')).toBe(false);

		newer.admit(['on']);

		expect(older.isSuperseded('on')).toBe(true);
		expect(older.isSuperseded('brightness')).toBe(false);
		expect(newer.isSuperseded('on')).toBe(false);
	});

	it('supersedes an older command that arrives after the newer one ended', () => {
		const registry = new PropertyCommandOrderRegistry();
		const newer = registry.begin({ session, sequence: 2 });
		newer.admit(['on']);
		newer.release();

		expect(registry.begin({ session: session.toUpperCase(), sequence: 1 }).isSuperseded('on')).toBe(true);
		expect(registry.begin({ session, sequence: 3 }).isSuperseded('on')).toBe(false);
	});

	it('does not compare commands of different sessions', () => {
		const registry = new PropertyCommandOrderRegistry();
		const first = registry.begin({ session, sequence: 1 });
		registry.begin({ session: otherSession, sequence: 9 }).admit(['on']);

		expect(first.isSuperseded('on')).toBe(false);
	});

	it('refuses a late command whose property left the limited history', () => {
		const registry = new PropertyCommandOrderRegistry(2, 2);
		const older = registry.begin({ session, sequence: 1 });
		registry.begin({ session, sequence: 2 }).admit(['a', 'b', 'c']);

		expect(older.isSuperseded('a')).toBe(true);
		expect(older.isSuperseded('other')).toBe(false);
		const late = registry.begin({ session, sequence: 1 });
		expect(late.isSuperseded('a')).toBe(true);
		expect(late.isSuperseded('b')).toBe(true);
		expect(registry.begin({ session, sequence: 3 }).isSuperseded('a')).toBe(false);
	});

	it('refuses a late command of a session that was reduced to its highest sequence', () => {
		const registry = new PropertyCommandOrderRegistry(1);
		const done = registry.begin({ session, sequence: 2 });
		done.admit(['on']);
		done.release();
		registry.begin({ session: otherSession, sequence: 1 }).release();
		registry.begin({ session: 'f1b7c1f0-4b64-4f5f-9c55-3a3c9b6f1a11', sequence: 1 }).release();

		expect(registry.begin({ session, sequence: 1 }).isSuperseded('on')).toBe(true);
		expect(registry.begin({ session, sequence: 3 }).isSuperseded('on')).toBe(false);
	});

	it('does not reduce a session with a command in progress', () => {
		const registry = new PropertyCommandOrderRegistry(1);
		const running = registry.begin({ session, sequence: 1 });
		registry.begin({ session: otherSession, sequence: 1 });

		registry.begin({ session, sequence: 2 }).admit(['on']);
		expect(running.isSuperseded('on')).toBe(true);
	});
});
