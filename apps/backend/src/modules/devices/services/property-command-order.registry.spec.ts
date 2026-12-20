import { PropertyCommandOrderRegistry } from './property-command-order.registry';

describe('PropertyCommandOrderRegistry', () => {
	const session = '0b5ad3a4-6c3b-4a55-9d3c-5f1f0a6f2f11';

	it('supersedes an older command once a newer one arrives for the same property', () => {
		const registry = new PropertyCommandOrderRegistry();
		const older = registry.register({ session, sequence: 1 }, ['on', 'brightness']);

		expect(older('on')).toBe(false);

		const newer = registry.register({ session, sequence: 2 }, ['on']);

		expect(older('on')).toBe(true);
		expect(older('brightness')).toBe(false);
		expect(newer('on')).toBe(false);
	});

	it('supersedes an older command that arrives after the newer one', () => {
		const registry = new PropertyCommandOrderRegistry();
		const newer = registry.register({ session, sequence: 2 }, ['on']);
		const older = registry.register({ session: session.toUpperCase(), sequence: 1 }, ['ON']);

		expect(older('on')).toBe(true);
		expect(newer('on')).toBe(false);
	});

	it('does not compare commands of different sessions', () => {
		const registry = new PropertyCommandOrderRegistry();
		const first = registry.register({ session, sequence: 1 }, ['on']);
		const second = registry.register({ session: '5fb0f4a1-93b5-4a5e-8f25-2f0c6ad0f0de', sequence: 9 }, ['on']);

		expect(first('on')).toBe(false);
		expect(second('on')).toBe(false);
	});

	it('forgets the least recently commanded property at the limit', () => {
		const registry = new PropertyCommandOrderRegistry(2);
		const older = registry.register({ session, sequence: 1 }, ['a', 'b']);

		registry.register({ session, sequence: 2 }, ['b']);
		registry.register({ session, sequence: 3 }, ['a']);
		registry.register({ session, sequence: 4 }, ['c']);

		expect(older('a')).toBe(true);
		expect(older('b')).toBe(false);
	});
});
