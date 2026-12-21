import {
	COMMAND_ORDER_FLOOR_RETENTION_MS,
	COMMAND_ORDER_RETENTION_MS,
	PropertyCommandOrderRegistry,
} from './property-command-order.registry';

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

	it('keeps what it knows whatever else is commanded', () => {
		const registry = new PropertyCommandOrderRegistry();
		registry.begin({ session, sequence: 2 }).admit(['on']);
		registry.begin({ session, sequence: 3 }).admit(Array.from({ length: 5000 }, (_, index) => `other-${index}`));

		const late = registry.begin({ session, sequence: 1 });
		expect(late.isSuperseded('on')).toBe(true);
		expect(late.isSuperseded('untouched')).toBe(false);
		registry.dispose();
	});

	it('keeps an expired newer command for the commands in progress, for its own property only', () => {
		jest.useFakeTimers();
		try {
			const registry = new PropertyCommandOrderRegistry();
			registry.begin({ session, sequence: 2 }).admit(['on']);
			jest.advanceTimersByTime(COMMAND_ORDER_RETENTION_MS - 1);
			const running = registry.begin({ session, sequence: 1 });

			jest.advanceTimersByTime(1);
			expect(running.isSuperseded('on')).toBe(true);
			expect(running.isSuperseded('other')).toBe(false);
			registry.dispose();
		} finally {
			jest.useRealTimers();
		}
	});

	it('dates the floor from when it last rose', () => {
		jest.useFakeTimers();
		try {
			const registry = new PropertyCommandOrderRegistry();
			// Cleanups run every retention time: 10 expires in the first one, 5 only in the second.
			registry.begin({ session, sequence: 10 }).admit(['on']);
			jest.advanceTimersByTime(COMMAND_ORDER_RETENTION_MS / 2);
			registry.begin({ session, sequence: 5 }).admit(['brightness']);

			jest.advanceTimersByTime(COMMAND_ORDER_FLOOR_RETENTION_MS);
			expect(registry.begin({ session, sequence: 9 }).isSuperseded('other')).toBe(true);
			jest.advanceTimersByTime(COMMAND_ORDER_RETENTION_MS / 2);
			expect(registry.begin({ session, sequence: 9 }).isSuperseded('other')).toBe(false);
			registry.dispose();
		} finally {
			jest.useRealTimers();
		}
	});

	it('refuses every command older than one admitted before the retention time', () => {
		jest.useFakeTimers();
		try {
			const registry = new PropertyCommandOrderRegistry();
			const running = registry.begin({ session, sequence: 1 });
			registry.begin({ session, sequence: 3 }).admit(['on']);
			jest.advanceTimersByTime(COMMAND_ORDER_RETENTION_MS / 2);
			registry.begin({ session, sequence: 5 }).admit(['brightness']);
			expect(registry.begin({ session, sequence: 2 }).isSuperseded('other')).toBe(false);

			jest.advanceTimersByTime(COMMAND_ORDER_RETENTION_MS / 2);
			const expired = registry.begin({ session, sequence: 2 });
			expect(expired.isSuperseded('on')).toBe(true);
			expect(expired.isSuperseded('other')).toBe(true);
			const late = registry.begin({ session, sequence: 4 });
			expect(late.isSuperseded('on')).toBe(false);
			expect(late.isSuperseded('brightness')).toBe(true);
			expect(running.isSuperseded('on')).toBe(true);
			expect(running.isSuperseded('other')).toBe(false);
			expect(registry.begin({ session: otherSession, sequence: 1 }).isSuperseded('on')).toBe(false);

			jest.advanceTimersByTime(COMMAND_ORDER_RETENTION_MS * 2);
			expect(registry.begin({ session, sequence: 4 }).isSuperseded('brightness')).toBe(true);
			expect(registry.begin({ session, sequence: 6 }).isSuperseded('brightness')).toBe(false);

			// The floor is kept a day after it last rose, then nothing of the session is left.
			jest.advanceTimersByTime(COMMAND_ORDER_FLOOR_RETENTION_MS - COMMAND_ORDER_RETENTION_MS * 2);
			expect(registry.begin({ session, sequence: 4 }).isSuperseded('other')).toBe(true);
			jest.advanceTimersByTime(COMMAND_ORDER_RETENTION_MS * 2);
			expect(registry.begin({ session, sequence: 4 }).isSuperseded('other')).toBe(false);
			expect(jest.getTimerCount()).toBe(0);
		} finally {
			jest.useRealTimers();
		}
	});
});
