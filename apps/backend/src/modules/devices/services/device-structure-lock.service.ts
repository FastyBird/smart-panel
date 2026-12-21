import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, OnModuleDestroy } from '@nestjs/common';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import { DEVICES_MODULE_NAME } from '../devices.constants';

/** A holder (or a queued request) older than this is reported once. */
export const DEVICE_STRUCTURE_LOCK_SLOW_MS = 30_000;

const WATCHDOG_INTERVAL_MS = 10_000;

/** A bounded `runShared` was not admitted in time; its function never runs. */
export class DeviceStructureLockWaitTimeoutError extends Error {}

/** The first frames outside this file, with paths cut to the source root, so a report names the caller. */
const callSite = (): string => {
	const limit = Error.stackTraceLimit;

	Error.stackTraceLimit = 12;

	const stack = new Error().stack ?? '';

	Error.stackTraceLimit = limit;

	const frames = stack
		.split('\n')
		.slice(1)
		.map((line) => line.trim().replace(/^at /, ''))
		.filter(
			(frame) =>
				!/device-structure-lock\.service\.[jt]s:/.test(frame) &&
				!frame.includes('node:internal') &&
				!frame.includes('<anonymous>'),
		)
		.slice(0, 2)
		.map((frame) => frame.replace(/(\(|^)[^()]*\/(src|dist)\//, '$1'));

	return frames.length > 0 ? frames.join(' < ') : 'unknown';
};

const seconds = (ms: number): number => Math.round(ms / 1000);

/**
 * Serializes the writes that decide a device's structure against each other.
 *
 * A structural rule spans rows that no single statement touches. `assertCategoryChangeSafe` judges a
 * device's channels and properties against the category a PATCH is about to store, and the plugin
 * hooks on channel and property writes judge the row being written against the category the device
 * currently has. Each reads what the other is about to change, and several awaited round trips
 * separate every one of those reads from its own write — so a property created against the old
 * category can commit after the category change was judged and before it is stored, leaving a device
 * advertising a category its own structure does not satisfy, with neither request having done
 * anything wrong on its own.
 *
 * A transaction is the wrong instrument here. The backend runs on one shared SQLite connection, so a
 * transaction held across awaits collects whatever statements other requests happen to issue in that
 * window — the hazard `VirtualIndexMaintenanceListener.deferPastOpenTransaction` already exists to
 * work around. This is a single process, so an in-process queue closes the window completely, which
 * is the same reason `SuggestionEngineService.withMutex` serializes its own check-then-insert.
 *
 * Re-entrant on purpose. Creating a device creates its channels, and creating a channel creates its
 * properties, so these windows nest: a nested call that took a fresh ticket would wait for one only
 * its own caller can release. The holder is tracked per async call chain rather than by a flag, so a
 * *concurrent* request is still queued while a nested one passes straight through.
 */
@Injectable()
export class DeviceStructureLockService implements OnModuleDestroy {
	private readonly logger = createExtensionLogger(DEVICES_MODULE_NAME, 'DeviceStructureLock');
	private readonly context = new AsyncLocalStorage<LockContext>();
	private readonly queue: LockRequest<unknown>[] = [];
	/** Top-level holders, for the slow-holder report and timeout messages; nested work counts as its holder's. */
	private readonly holders = new Set<Holder>();
	private activeReaders = 0;
	private writerActive = false;
	private watchdog: NodeJS.Timeout | null = null;

	onModuleDestroy(): void {
		if (this.watchdog !== null) {
			clearInterval(this.watchdog);
			this.watchdog = null;
		}
	}

	/** Reports only whether this caller still holds its original structural context. */
	hasCurrentStructuralLease(): boolean {
		return this.context.getStore()?.active === true;
	}

	/** Capture this accepting exclusive owner; a later owner cannot renew the captured permission. */
	captureExclusiveOwner(): () => boolean {
		const storage = this.context;
		const owner = storage.getStore();
		if (!owner?.active || !owner.accepting || owner.mode !== 'exclusive')
			throw new Error('An accepting exclusive device structure owner is required');
		return () =>
			this.context === storage &&
			storage.getStore() === owner &&
			owner.active &&
			owner.accepting &&
			owner.mode === 'exclusive';
	}

	/**
	 * With `waitMs`, a request not admitted in time is dropped from the queue and rejects with
	 * {@link DeviceStructureLockWaitTimeoutError}; its function never runs. A nested call is never bounded.
	 */
	async runShared<T>(fn: () => Promise<T>, options: { waitMs?: number } = {}): Promise<T> {
		const context = this.context.getStore();

		// An exclusive operation already excludes structural writers. A nested shared operation must not
		// wait behind its own caller. The same is true for a nested report operation on this chain.
		if (context?.active && context.accepting) {
			return this.runNested(context, fn);
		}

		return this.enqueue('shared', fn, options.waitMs);
	}

	async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
		const context = this.context.getStore();

		if (context?.active && context.accepting) {
			if (context.mode === 'shared') {
				throw new Error('Device structure lock cannot be upgraded from shared to exclusive');
			}

			return this.runNested(context, fn);
		}

		return this.enqueue('exclusive', fn);
	}

	/** Settles only after this top-level owner's nested work and structural lease have released. */
	async runExclusiveReleased<T>(fn: () => Promise<T>): Promise<T> {
		const context = this.context.getStore();
		if (context?.active && context.accepting) {
			throw new Error('Release-aware device structure work requires a top-level caller');
		}

		return new Promise<T>((resolve, reject) => {
			this.queue.push({
				mode: 'exclusive',
				fn: this.captureQueued(fn),
				resolve,
				reject,
				releaseBeforeSettlement: true,
				site: callSite(),
				queuedAt: Date.now(),
				reported: false,
			});
			this.ensureWatchdog();
			this.drain();
		});
	}

	private enqueue<T>(mode: LockMode, fn: () => Promise<T>, waitMs?: number): Promise<T> {
		return new Promise<T>((resolve, reject) => {
			const request: LockRequest<T> = {
				mode,
				fn: this.captureQueued(fn),
				resolve,
				reject,
				site: callSite(),
				queuedAt: Date.now(),
				reported: false,
			};

			if (waitMs !== undefined) {
				request.timer = setTimeout(
					() => {
						const index = this.queue.indexOf(request as LockRequest<unknown>);

						if (index === -1) {
							return;
						}

						this.queue.splice(index, 1);
						reject(
							new DeviceStructureLockWaitTimeoutError(
								`Device structure lock wait timed out after ${seconds(waitMs)}s; ${this.describeHolders()}`,
							),
						);
						this.drain();
					},
					Math.max(0, waitMs),
				);
				request.timer.unref?.();
			}

			this.queue.push(request as LockRequest<unknown>);
			this.ensureWatchdog();
			this.drain();
		});
	}

	private describeHolders(): string {
		if (this.holders.size === 0) {
			return 'no holder';
		}

		const now = Date.now();

		return [...this.holders]
			.map((holder) => `held ${holder.mode} for ${seconds(now - holder.since)}s, taken at ${holder.site}`)
			.join('; ');
	}

	private ensureWatchdog(): void {
		if (this.watchdog !== null) {
			return;
		}

		this.watchdog = setInterval(() => this.inspect(), WATCHDOG_INTERVAL_MS);
		this.watchdog.unref?.();
	}

	/** Reports each holder and each queued request once when it passes the slow limit. Never changes the lock. */
	private inspect(): void {
		if (this.holders.size === 0 && this.queue.length === 0) {
			this.onModuleDestroy();

			return;
		}

		const now = Date.now();

		for (const holder of this.holders) {
			if (!holder.reported && now - holder.since >= DEVICE_STRUCTURE_LOCK_SLOW_MS) {
				holder.reported = true;
				this.logger.warn(
					`Device structure lock held ${holder.mode} for ${seconds(now - holder.since)}s, ${this.queue.length} request(s) waiting, taken at ${holder.site}`,
				);
			}
		}

		const head = this.queue[0];

		if (head !== undefined && !head.reported && now - head.queuedAt >= DEVICE_STRUCTURE_LOCK_SLOW_MS) {
			head.reported = true;
			this.logger.warn(
				`A ${head.mode} request has waited ${seconds(now - head.queuedAt)}s for the device structure lock, requested at ${head.site}; ${this.describeHolders()}`,
			);
		}
	}

	private captureQueued<T>(fn: () => Promise<T>): (context: LockContext) => Promise<T> {
		// A predecessor drains this queue in its own async context. Retain this caller's
		// other contexts, then install only the new structural owner at admission.
		const resume = AsyncLocalStorage.snapshot();
		return (context) => resume(() => this.context.run(context, fn));
	}

	private drain(): void {
		if (this.writerActive || this.queue.length === 0) {
			return;
		}

		const next = this.queue[0];

		if (next.mode === 'exclusive') {
			if (this.activeReaders !== 0) {
				return;
			}

			this.queue.shift();
			this.writerActive = true;
			this.execute(next);

			return;
		}

		// Admit every reader already ahead of the first writer. Once an exclusive request is queued,
		// later readers stay queued, which prevents a continuous report stream from starving deletion.
		while (this.queue[0]?.mode === 'shared') {
			const reader = this.queue.shift();

			if (!reader) {
				return;
			}

			this.activeReaders += 1;
			this.execute(reader);
		}
	}

	private admit<T>(request: LockRequest<T>): Holder {
		if (request.timer !== undefined) {
			clearTimeout(request.timer);
		}

		const holder: Holder = { mode: request.mode, since: Date.now(), site: request.site, reported: false };

		this.holders.add(holder);

		return holder;
	}

	private execute<T>(request: LockRequest<T>): void {
		const holder = this.admit(request);

		if (request.releaseBeforeSettlement) {
			this.executeReleased(request, holder);
			return;
		}

		const context: LockContext = { mode: request.mode, active: true, accepting: true, nestedOperations: new Set() };

		void Promise.resolve()
			.then(() => request.fn(context))
			.then(
				async (value) => {
					await this.waitForNestedOperations(context);
					request.resolve(value);
				},
				async (error: unknown) => {
					await this.waitForNestedOperations(context);
					request.reject(error);
				},
			)
			.finally(() => {
				// AsyncLocalStorage context can survive into a detached callback. Marking its lease inactive
				// prevents that callback from bypassing a later writer after the original operation returns.
				context.active = false;
				this.holders.delete(holder);

				if (request.mode === 'exclusive') {
					this.writerActive = false;
				} else {
					this.activeReaders -= 1;
				}

				this.drain();
			});
	}

	private executeReleased<T>(request: LockRequest<T>, holder: Holder): void {
		const context: LockContext = { mode: 'exclusive', active: true, accepting: true, nestedOperations: new Set() };
		const release = (): void => {
			context.active = false;
			this.holders.delete(holder);
			this.writerActive = false;
			this.drain();
		};

		void Promise.resolve()
			.then(() => request.fn(context))
			.then(
				async (value) => {
					await this.waitForNestedOperations(context);
					release();
					request.resolve(value);
				},
				async (error: unknown) => {
					await this.waitForNestedOperations(context);
					release();
					request.reject(error);
				},
			);
	}

	private runNested<T>(context: LockContext, fn: () => Promise<T>): Promise<T> {
		// The executor captures synchronous throws without replacing the caller's rejection value.
		const operation = new Promise<T>((resolve) => resolve(fn()));

		context.nestedOperations.add(operation);
		void operation.then(
			() => context.nestedOperations.delete(operation),
			() => context.nestedOperations.delete(operation),
		);

		return operation;
	}

	private async waitForNestedOperations(context: LockContext): Promise<void> {
		while (context.nestedOperations.size > 0) {
			await Promise.allSettled(context.nestedOperations);
		}
		// No continuation may join this owner between the empty drain and its eventual release.
		context.accepting = false;
	}
}

type LockMode = 'shared' | 'exclusive';

interface LockContext {
	mode: LockMode;
	active: boolean;
	accepting: boolean;
	nestedOperations: Set<Promise<unknown>>;
}

interface Holder {
	mode: LockMode;
	since: number;
	/** Where the holder asked for the lock. */
	site: string;
	reported: boolean;
}

interface LockRequest<T> {
	mode: LockMode;
	releaseBeforeSettlement?: true;
	site: string;
	queuedAt: number;
	reported: boolean;
	/** The bound of a bounded shared wait; cleared on admission. */
	timer?: NodeJS.Timeout;
	fn: (context: LockContext) => Promise<T>;
	resolve: (value: T | PromiseLike<T>) => void;
	reject: (reason?: unknown) => void;
}
