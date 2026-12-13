import { vi } from 'vitest';

/** An exclusive Web Locks manager shared by the "tabs" of one test, with abortable waits. */
export const fakeLockManager = (): LockManager & { names: string[] } => {
	const queues = new Map<string, Promise<void>>();
	const names: string[] = [];

	const request = (async (name: string, options: LockOptions, callback: (lock: Lock | null) => Promise<unknown>): Promise<unknown> => {
		names.push(name);

		const previous = queues.get(name) ?? Promise.resolve();
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));

		queues.set(
			name,
			previous.then(() => held)
		);

		await new Promise<void>((resolve, reject) => {
			options.signal?.addEventListener('abort', () => {
				void previous.then(release);
				reject(new DOMException('Aborted', 'AbortError'));
			});
			void previous.then(resolve);
		});

		try {
			return await callback({ name, mode: 'exclusive' } as Lock);
		} finally {
			release();
		}
	}) as LockManager['request'];

	return { request, query: vi.fn(), names } as unknown as LockManager & { names: string[] };
};
