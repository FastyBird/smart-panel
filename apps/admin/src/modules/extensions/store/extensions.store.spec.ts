import { createPinia, setActivePinia } from 'pinia';

import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises } from '@vue/test-utils';

import { MODULES_PREFIX } from '../../../app.constants';
import { EXTENSIONS_MODULE_PREFIX, ExtensionKind } from '../extensions.constants';
import { ExtensionsApiException, ExtensionsValidationException } from '../extensions.exceptions';

import { useExtensions } from './extensions.store';
import type { IExtensionRes } from './extensions.store.types';

const mockExtensionRes: IExtensionRes = {
	type: 'devices-module',
	kind: ExtensionKind.module,
	name: 'Devices Module',
	description: 'Manage devices',
	version: '1.0.0',
	author: 'FastyBird',
	enabled: true,
	is_core: true,
	can_toggle_enabled: false,
	can_remove: false,
};

const mockPluginRes: IExtensionRes = {
	type: 'pages-tiles-plugin',
	kind: ExtensionKind.plugin,
	name: 'Pages Tiles Plugin',
	enabled: true,
	is_core: true,
	can_toggle_enabled: true,
	can_remove: false,
};

const backendClient = {
	GET: vi.fn(),
	PATCH: vi.fn(),
	POST: vi.fn(),
};

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		useBackend: vi.fn(() => ({
			client: backendClient,
		})),
		useLogger: vi.fn(() => ({
			error: vi.fn(),
			info: vi.fn(),
			warning: vi.fn(),
			log: vi.fn(),
			debug: vi.fn(),
		})),
		getErrorReason: vi.fn(() => 'Some error'),
	};
});

describe('Extensions Store', () => {
	let store: ReturnType<typeof useExtensions>;

	beforeEach(() => {
		setActivePinia(createPinia());

		store = useExtensions();

		vi.clearAllMocks();
	});

	describe('initial state', () => {
		it('should have empty initial state', () => {
			expect(store.data).toEqual({});
			expect(store.firstLoadFinished()).toBe(false);
			expect(store.fetching()).toBe(false);
		});
	});

	describe('set', () => {
		it('should set extension data successfully', () => {
			const extension = {
				type: 'test-module',
				kind: ExtensionKind.module,
				name: 'Test Module',
				enabled: true,
				isCore: false,
				canToggleEnabled: true,
			};

			const result = store.set({ type: extension.type, data: extension });

			expect(result.type).toBe('test-module');
			expect(store.data['test-module']).toEqual(extension);
		});

		it('should update existing extension', () => {
			const extension = {
				type: 'test-module',
				kind: ExtensionKind.module,
				name: 'Test Module',
				enabled: true,
				isCore: false,
				canToggleEnabled: true,
			};

			store.set({ type: extension.type, data: extension });

			const updated = store.set({
				type: extension.type,
				data: { ...extension, enabled: false },
			});

			expect(updated.enabled).toBe(false);
			expect(store.data['test-module']?.enabled).toBe(false);
		});

		it('should throw validation error for invalid data', () => {
			expect(() =>
				store.set({
					type: 'test',
					data: { type: 'test', kind: 'invalid' } as never,
				})
			).toThrow(ExtensionsValidationException);
		});
	});

	describe('findAll', () => {
		it('should return all extensions', () => {
			store.set({
				type: 'module-1',
				data: {
					type: 'module-1',
					kind: ExtensionKind.module,
					name: 'Module 1',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			store.set({
				type: 'plugin-1',
				data: {
					type: 'plugin-1',
					kind: ExtensionKind.plugin,
					name: 'Plugin 1',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			const all = store.findAll();

			expect(all).toHaveLength(2);
		});
	});

	describe('findByKind', () => {
		it('should return only modules', () => {
			store.set({
				type: 'module-1',
				data: {
					type: 'module-1',
					kind: ExtensionKind.module,
					name: 'Module 1',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			store.set({
				type: 'plugin-1',
				data: {
					type: 'plugin-1',
					kind: ExtensionKind.plugin,
					name: 'Plugin 1',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			const modules = store.findByKind(ExtensionKind.module);

			expect(modules).toHaveLength(1);
			expect(modules[0]?.type).toBe('module-1');
		});

		it('should return only plugins', () => {
			store.set({
				type: 'module-1',
				data: {
					type: 'module-1',
					kind: ExtensionKind.module,
					name: 'Module 1',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			store.set({
				type: 'plugin-1',
				data: {
					type: 'plugin-1',
					kind: ExtensionKind.plugin,
					name: 'Plugin 1',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			const plugins = store.findByKind(ExtensionKind.plugin);

			expect(plugins).toHaveLength(1);
			expect(plugins[0]?.type).toBe('plugin-1');
		});
	});

	describe('findByType', () => {
		it('should return extension by type', () => {
			store.set({
				type: 'test-module',
				data: {
					type: 'test-module',
					kind: ExtensionKind.module,
					name: 'Test Module',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			const extension = store.findByType('test-module');

			expect(extension).not.toBeNull();
			expect(extension?.type).toBe('test-module');
		});

		it('should return null for unknown type', () => {
			const extension = store.findByType('unknown-module');

			expect(extension).toBeNull();
		});
	});

	describe('get', () => {
		it('should fetch single extension successfully', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: mockExtensionRes },
				error: undefined,
				response: { status: 200 },
			});

			const result = await store.get({ type: 'devices-module' });

			expect(result.type).toBe('devices-module');
			expect(result.kind).toBe(ExtensionKind.module);
			expect(store.data['devices-module']).toBeDefined();
			expect(backendClient.GET).toHaveBeenCalledWith(`/${MODULES_PREFIX}/${EXTENSIONS_MODULE_PREFIX}/extensions/{type}`, {
				params: { path: { type: 'devices-module' } },
			});
		});

		it('should throw error on fetch failure', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: undefined,
				error: new Error('Network error'),
				response: { status: 500 },
			});

			await expect(store.get({ type: 'devices-module' })).rejects.toThrow(ExtensionsApiException);
		});

		it('should deduplicate concurrent requests', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: mockExtensionRes },
				error: undefined,
				response: { status: 200 },
			});

			const promise1 = store.get({ type: 'devices-module' });
			const promise2 = store.get({ type: 'devices-module' });

			await Promise.all([promise1, promise2]);

			expect(backendClient.GET).toHaveBeenCalledTimes(1);
		});
	});

	describe('fetch', () => {
		it('should fetch all extensions successfully', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockExtensionRes, mockPluginRes] },
				error: undefined,
				response: { status: 200 },
			});

			const result = await store.fetch();

			expect(result).toHaveLength(2);
			expect(store.firstLoadFinished()).toBe(true);
			expect(store.data['devices-module']).toBeDefined();
			expect(store.data['pages-tiles-plugin']).toBeDefined();
		});

		it('should fetch only modules when kind is MODULE', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockExtensionRes] },
				error: undefined,
				response: { status: 200 },
			});

			await store.fetch({ kind: ExtensionKind.module });

			expect(backendClient.GET).toHaveBeenCalledWith(`/${MODULES_PREFIX}/${EXTENSIONS_MODULE_PREFIX}/extensions/modules`);
		});

		it('should fetch only plugins when kind is PLUGIN', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockPluginRes] },
				error: undefined,
				response: { status: 200 },
			});

			await store.fetch({ kind: ExtensionKind.plugin });

			expect(backendClient.GET).toHaveBeenCalledWith(`/${MODULES_PREFIX}/${EXTENSIONS_MODULE_PREFIX}/extensions/plugins`);
		});

		it('should throw error on fetch failure', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: undefined,
				error: new Error('Network error'),
				response: { status: 500 },
			});

			await expect(store.fetch()).rejects.toThrow(ExtensionsApiException);
		});

		it('should deduplicate concurrent fetch requests', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockExtensionRes] },
				error: undefined,
				response: { status: 200 },
			});

			const promise1 = store.fetch();
			const promise2 = store.fetch();

			await Promise.all([promise1, promise2]);

			expect(backendClient.GET).toHaveBeenCalledTimes(1);
		});
	});

	describe('update', () => {
		it('should update extension enabled status successfully', async () => {
			// First set the extension in state
			store.set({
				type: 'devices-module',
				data: {
					type: 'devices-module',
					kind: ExtensionKind.module,
					name: 'Devices Module',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			(backendClient.PATCH as Mock).mockResolvedValue({
				data: { data: { ...mockExtensionRes, enabled: false } },
				error: undefined,
				response: { status: 200 },
			});

			const result = await store.update({
				type: 'devices-module',
				data: { enabled: false },
			});

			expect(result.enabled).toBe(false);
			expect(store.data['devices-module']?.enabled).toBe(false);
		});

		it('should throw validation error for invalid payload', async () => {
			await expect(
				store.update({
					type: 'devices-module',
					data: { enabled: 'invalid' } as never,
				})
			).rejects.toThrow(ExtensionsValidationException);
		});

		it('should throw error on update failure', async () => {
			store.set({
				type: 'devices-module',
				data: {
					type: 'devices-module',
					kind: ExtensionKind.module,
					name: 'Devices Module',
					enabled: true,
					isCore: false,
					canToggleEnabled: true,
				},
			});

			(backendClient.PATCH as Mock).mockResolvedValue({
				data: undefined,
				error: new Error('Update failed'),
				response: { status: 500 },
			});

			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: mockExtensionRes },
				error: undefined,
				response: { status: 200 },
			});

			await expect(
				store.update({
					type: 'devices-module',
					data: { enabled: false },
				})
			).rejects.toThrow(ExtensionsApiException);
		});
	});

	describe('update with a signal', () => {
		it('passes the caller signal to the update request', async () => {
			const controller = new AbortController();

			(backendClient.PATCH as Mock).mockResolvedValue({
				data: { data: { ...mockExtensionRes, enabled: false } },
				error: undefined,
				response: { status: 200 },
			});

			await store.update({ type: 'devices-module', data: { enabled: false } }, { signal: controller.signal });

			expect(backendClient.PATCH).toHaveBeenCalledWith(
				'/modules/extensions/extensions/{type}',
				expect.objectContaining({ signal: controller.signal })
			);
		});

		it('rethrows an aborted update unchanged, releases the updating flag and does not re-read', async () => {
			const controller = new AbortController();
			const reason = new Error('aborted by the caller');

			(backendClient.PATCH as Mock).mockImplementation(
				(_path: string, options: { signal?: AbortSignal }) =>
					new Promise((_resolve, reject) => {
						options.signal?.addEventListener('abort', () => reject(options.signal?.reason));
					})
			);

			const pending = store.update({ type: 'devices-module', data: { enabled: false } }, { signal: controller.signal });

			controller.abort(reason);

			await expect(pending).rejects.toBe(reason);

			expect(backendClient.GET).not.toHaveBeenCalled();

			(backendClient.PATCH as Mock).mockResolvedValue({
				data: { data: { ...mockExtensionRes, enabled: false } },
				error: undefined,
				response: { status: 200 },
			});

			await expect(store.update({ type: 'devices-module', data: { enabled: false } })).resolves.toBeDefined();
		});
	});

	describe('semaphore states', () => {
		it('should track fetching state during fetch', async () => {
			let fetchingDuringRequest = false;

			(backendClient.GET as Mock).mockImplementation(async () => {
				fetchingDuringRequest = store.fetching();

				return {
					data: { data: [mockExtensionRes] },
					error: undefined,
					response: { status: 200 },
				};
			});

			await store.fetch();

			expect(fetchingDuringRequest).toBe(true);
			expect(store.fetching()).toBe(false);
		});

		it('should track getting state during get', async () => {
			let gettingDuringRequest = false;

			(backendClient.GET as Mock).mockImplementation(async () => {
				gettingDuringRequest = store.getting('devices-module');

				return {
					data: { data: mockExtensionRes },
					error: undefined,
					response: { status: 200 },
				};
			});

			await store.get({ type: 'devices-module' });

			expect(gettingDuringRequest).toBe(true);
			expect(store.getting('devices-module')).toBe(false);
		});
	});

	describe('applyEnabled', () => {
		const entry = {
			type: 'devices-shelly-ng-plugin',
			kind: ExtensionKind.plugin,
			name: 'Shelly NG',
			description: 'Shelly devices',
			version: '1.2.3',
			author: 'FastyBird',
			enabled: true,
			isCore: false,
			canToggleEnabled: true,
		};

		it('applyEnabled sets enabled on the entry it holds and keeps every other field', () => {
			store.set({ type: entry.type, data: entry });

			const result = store.applyEnabled({ type: entry.type, enabled: false });

			expect(result).toEqual({ ...entry, enabled: false });
			expect(store.findByType(entry.type)).toEqual({ ...entry, enabled: false });
		});

		it('applyEnabled inserts nothing and returns null for a type it does not hold', () => {
			expect(store.applyEnabled({ type: 'unknown-plugin', enabled: true })).toBeNull();
			expect(store.findAll()).toHaveLength(0);
		});

		it('applyEnabled applies while an update of the same type is in flight', () => {
			store.set({ type: entry.type, data: entry });
			store.semaphore.updating.push(entry.type);

			store.applyEnabled({ type: entry.type, enabled: false });

			expect(store.findByType(entry.type)?.enabled).toBe(false);
		});
	});

	describe('a read that answers after a newer change', () => {
		const type = mockPluginRes.type;

		// A read whose answer is held back, so a change can be applied while it is in flight
		const holdRead = () => {
			let answer!: (data: unknown) => void;

			(backendClient.GET as Mock).mockReturnValueOnce(
				new Promise((resolve) => {
					answer = (data: unknown) => resolve({ data: { data }, error: undefined, response: { status: 200 } });
				})
			);

			return (data: unknown) => answer(data);
		};

		const seed = () =>
			store.set({
				type,
				data: { type, kind: ExtensionKind.plugin, name: 'Stored name', enabled: true, isCore: true, canToggleEnabled: true },
			});

		const changes: [string, () => Promise<unknown>][] = [
			['an event', async () => store.applyEnabled({ type, enabled: false })],
			[
				'an update',
				async () => {
					(backendClient.PATCH as Mock).mockResolvedValueOnce({
						data: { data: { ...mockPluginRes, enabled: false } },
						error: undefined,
						response: { status: 200 },
					});

					await store.update({ type, data: { enabled: false } });
				},
			],
			[
				'a bulk update',
				async () => {
					(backendClient.POST as Mock).mockResolvedValueOnce({
						data: { data: { succeeded: [type], failed: [] } },
						error: undefined,
						response: { status: 200 },
					});

					await store.bulkSetEnabled({ types: [type], enabled: false });
				},
			],
		];

		it.each(changes)('a list read keeps the enabled state of %s and takes every other field', async (_name, change) => {
			seed();

			const answer = holdRead();
			const reading = store.fetch();

			await change();
			answer([mockPluginRes, mockExtensionRes]);

			const result = await reading;

			expect(store.findByType(type)).toMatchObject({ name: mockPluginRes.name, enabled: false });
			expect(store.findByType(mockExtensionRes.type)?.enabled).toBe(true);
			expect(result.find((extension) => extension.type === type)?.enabled).toBe(false);
		});

		it.each(changes)('an item read keeps the enabled state of %s and takes every other field', async (_name, change) => {
			seed();

			const answer = holdRead();
			const reading = store.get({ type });

			await change();
			answer(mockPluginRes);

			const result = await reading;

			expect(store.findByType(type)).toMatchObject({ name: mockPluginRes.name, enabled: false });
			expect(result.enabled).toBe(false);
		});

		it('the first list read keeps the state of an event for a type the store did not hold yet', async () => {
			const answer = holdRead();
			const reading = store.fetch();

			expect(store.applyEnabled({ type, enabled: false })).toBeNull();
			answer([mockPluginRes]);

			await reading;

			expect(store.findByType(type)?.enabled).toBe(false);
		});

		it('a read started after the change is applied as it is', async () => {
			seed();
			store.applyEnabled({ type, enabled: false });

			const answerItem = holdRead();
			const readingItem = store.get({ type });

			answerItem(mockPluginRes);
			await readingItem;

			expect(store.findByType(type)?.enabled).toBe(true);

			store.applyEnabled({ type, enabled: false });

			const answerList = holdRead();
			const readingList = store.fetch();

			answerList([mockPluginRes]);
			await readingList;

			expect(store.findByType(type)?.enabled).toBe(true);
		});
	});

	describe('an update that answers after an event with another state', () => {
		const type = mockPluginRes.type;
		const otherType = mockExtensionRes.type;

		// A request whose answer is held back until the test sends it
		const hold = (method: Mock) => {
			let resolve!: (value: unknown) => void;
			let reject!: (reason: unknown) => void;

			method.mockReturnValueOnce(
				new Promise((onResolve, onReject) => {
					resolve = onResolve;
					reject = onReject;
				})
			);

			return {
				answer: (data: unknown) => resolve({ data: { data }, error: undefined, response: { status: 200 } }),
				fail: () => resolve({ data: undefined, error: new Error('Server error'), response: { status: 500 } }),
				reject: () => reject(new Error('Network error')),
			};
		};

		const seed = (seeded: string, enabled = true) =>
			store.set({
				type: seeded,
				data: { type: seeded, kind: ExtensionKind.plugin, name: 'Stored name', enabled, isCore: true, canToggleEnabled: true },
			});

		// Disables the extension; another client enables it, and that event arrives before the answer to the update
		const updateMeetingEvent = async () => {
			const patch = hold(backendClient.PATCH);
			const read = hold(backendClient.GET);
			const updating = store.update({ type, data: { enabled: false } });

			store.applyEnabled({ type, enabled: true });
			patch.answer({ ...mockPluginRes, enabled: false });
			await flushPromises();

			return { updating, read };
		};

		const bulkMeetingEvent = async () => {
			const post = hold(backendClient.POST);
			const read = hold(backendClient.GET);
			const updating = store.bulkSetEnabled({ types: [type, otherType], enabled: false });

			store.applyEnabled({ type, enabled: true });
			post.answer({ succeeded: [type, otherType], failed: [] });
			await flushPromises();

			return { updating, read };
		};

		beforeEach(() => {
			backendClient.GET.mockReset();
			backendClient.PATCH.mockReset();
			backendClient.POST.mockReset();

			seed(type);
			seed(otherType);
		});

		describe('update', () => {
			it.each([true, false])('keeps the event until a re-read, then shows what the re-read answered (enabled: %s)', async (enabled) => {
				const { updating, read } = await updateMeetingEvent();

				// The other fields of the answer are applied, and the extension counts as updating until the re-read is done
				expect(store.findByType(type)).toMatchObject({ name: mockPluginRes.name, enabled: true });
				expect(store.semaphore.updating).toContain(type);
				expect(backendClient.GET).toHaveBeenCalledTimes(1);
				expect(backendClient.GET).toHaveBeenCalledWith('/modules/extensions/extensions/{type}', { params: { path: { type } } });

				read.answer({ ...mockPluginRes, enabled });

				expect((await updating).enabled).toBe(enabled);
				expect(store.findByType(type)?.enabled).toBe(enabled);
				expect(store.semaphore.updating).not.toContain(type);
			});

			it('does not re-read after an event with the same state', async () => {
				const patch = hold(backendClient.PATCH);
				const updating = store.update({ type, data: { enabled: false } });

				store.applyEnabled({ type, enabled: false });
				patch.answer({ ...mockPluginRes, enabled: false });

				expect((await updating).enabled).toBe(false);
				expect(store.findByType(type)?.enabled).toBe(false);
				expect(backendClient.GET).not.toHaveBeenCalled();
			});

			it('does not re-read for an event from before the update', async () => {
				store.applyEnabled({ type, enabled: true });

				const patch = hold(backendClient.PATCH);
				const updating = store.update({ type, data: { enabled: false } });

				patch.answer({ ...mockPluginRes, enabled: false });

				expect((await updating).enabled).toBe(false);
				expect(backendClient.GET).not.toHaveBeenCalled();
			});

			it.each(['fail', 'reject'] as const)('keeps the event and still succeeds when the re-read does not answer (%s)', async (outcome) => {
				const { updating, read } = await updateMeetingEvent();

				read[outcome]();

				expect((await updating).enabled).toBe(true);
				expect(store.findByType(type)?.enabled).toBe(true);
				expect(store.semaphore.updating).not.toContain(type);
			});

			it('keeps an event that arrives during the re-read', async () => {
				const { updating, read } = await updateMeetingEvent();

				store.applyEnabled({ type, enabled: false });
				read.answer({ ...mockPluginRes, enabled: true });

				expect((await updating).enabled).toBe(false);
				expect(store.findByType(type)?.enabled).toBe(false);
			});

			it('re-reads on its own when an older read is pending, and that read does not undo it', async () => {
				const older = hold(backendClient.GET);
				const reading = store.get({ type });

				const { updating, read } = await updateMeetingEvent();

				expect(backendClient.GET).toHaveBeenCalledTimes(2);

				read.answer({ ...mockPluginRes, enabled: false });

				expect((await updating).enabled).toBe(false);

				older.answer({ ...mockPluginRes, enabled: true });
				await reading;

				expect(store.findByType(type)?.enabled).toBe(false);
			});

			it.each([true, false])('re-reads when a read that answered meanwhile shows another state (re-read shows enabled: %s)', async (enabled) => {
				const patch = hold(backendClient.PATCH);
				const meanwhile = hold(backendClient.GET);
				const read = hold(backendClient.GET);
				const updating = store.update({ type, data: { enabled: false } });
				const reading = store.get({ type });

				meanwhile.answer({ ...mockPluginRes, enabled: true });
				await reading;
				patch.answer({ ...mockPluginRes, enabled: false });
				await flushPromises();

				expect(store.findByType(type)?.enabled).toBe(true);
				expect(backendClient.GET).toHaveBeenCalledTimes(2);

				read.answer({ ...mockPluginRes, enabled });

				expect((await updating).enabled).toBe(enabled);
				expect(store.findByType(type)?.enabled).toBe(enabled);
			});

			it('does not re-read when a read that answered meanwhile shows the same state', async () => {
				const patch = hold(backendClient.PATCH);
				const meanwhile = hold(backendClient.GET);
				const updating = store.update({ type, data: { enabled: false } });
				const reading = store.get({ type });

				meanwhile.answer({ ...mockPluginRes, enabled: false });
				await reading;
				patch.answer({ ...mockPluginRes, enabled: false });
				await updating;

				expect(store.findByType(type)?.enabled).toBe(false);
				expect(backendClient.GET).toHaveBeenCalledTimes(1);
			});

			it('is not undone by an older read when the re-read confirms the event', async () => {
				const patch = hold(backendClient.PATCH);
				const older = hold(backendClient.GET);
				const read = hold(backendClient.GET);
				const updating = store.update({ type, data: { enabled: false } });

				store.applyEnabled({ type, enabled: true });

				// Starts after the event, so the event alone does not make it an older read
				const reading = store.get({ type });

				patch.answer({ ...mockPluginRes, enabled: false });
				await flushPromises();

				read.answer({ ...mockPluginRes, enabled: true });
				await updating;

				older.answer({ ...mockPluginRes, enabled: false });
				await reading;

				expect(store.findByType(type)?.enabled).toBe(true);
			});
		});

		describe('bulkSetEnabled', () => {
			it.each([true, false])('covers the conflicting types with one list read and applies what it answered (enabled: %s)', async (enabled) => {
				const { updating, read } = await bulkMeetingEvent();

				expect(store.findByType(type)?.enabled).toBe(true);
				expect(store.findByType(otherType)?.enabled).toBe(false);
				expect(store.semaphore.updating).toContain(type);
				expect(backendClient.GET).toHaveBeenCalledTimes(1);
				expect(backendClient.GET).toHaveBeenCalledWith('/modules/extensions/extensions');

				read.answer([
					{ ...mockPluginRes, enabled },
					{ ...mockExtensionRes, enabled: false },
				]);

				expect(await updating).toEqual({ succeeded: [type, otherType], failed: [] });
				expect(store.findByType(type)?.enabled).toBe(enabled);
				expect(store.findByType(otherType)?.enabled).toBe(false);
				expect(store.semaphore.updating).not.toContain(type);
			});

			it('re-reads when a read that answered meanwhile shows another state', async () => {
				const post = hold(backendClient.POST);
				const meanwhile = hold(backendClient.GET);
				const read = hold(backendClient.GET);
				const updating = store.bulkSetEnabled({ types: [type, otherType], enabled: false });
				const reading = store.get({ type });

				meanwhile.answer({ ...mockPluginRes, enabled: true });
				await reading;
				post.answer({ succeeded: [type, otherType], failed: [] });
				await flushPromises();

				expect(backendClient.GET).toHaveBeenCalledTimes(2);

				read.answer([
					{ ...mockPluginRes, enabled: true },
					{ ...mockExtensionRes, enabled: false },
				]);
				await updating;

				expect(store.findByType(type)?.enabled).toBe(true);
				expect(store.findByType(otherType)?.enabled).toBe(false);
			});

			it('does not re-read after events with the same state', async () => {
				const post = hold(backendClient.POST);
				const updating = store.bulkSetEnabled({ types: [type, otherType], enabled: false });

				store.applyEnabled({ type, enabled: false });
				store.applyEnabled({ type: otherType, enabled: false });
				post.answer({ succeeded: [type, otherType], failed: [] });
				await updating;

				expect(store.findByType(type)?.enabled).toBe(false);
				expect(backendClient.GET).not.toHaveBeenCalled();
			});

			it('keeps the event and still succeeds when the re-read fails', async () => {
				const { updating, read } = await bulkMeetingEvent();

				read.fail();

				expect(await updating).toEqual({ succeeded: [type, otherType], failed: [] });
				expect(store.findByType(type)?.enabled).toBe(true);
				expect(store.semaphore.updating).not.toContain(type);
			});

			it.each([undefined, ExtensionKind.module])('re-reads on its own when an older list read is pending (kind: %s)', async (kind) => {
				const older = hold(backendClient.GET);
				const reading = store.fetch(kind ? { kind } : undefined);

				const { updating, read } = await bulkMeetingEvent();

				expect(backendClient.GET).toHaveBeenCalledTimes(2);

				read.answer([{ ...mockPluginRes, enabled: false }]);
				await updating;

				older.answer([{ ...mockPluginRes, enabled: true }]);
				await reading;

				expect(store.findByType(type)?.enabled).toBe(false);
			});
		});
	});

	describe('refresh contract', () => {
		it('isLoaded is false before any read and true after fetch', async () => {
			expect(store.isLoaded()).toBe(false);

			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockExtensionRes] },
				error: undefined,
				response: { status: 200 },
			});

			await store.fetch();

			expect(store.isLoaded()).toBe(true);
		});

		it('refresh re-reads the list', async () => {
			(backendClient.GET as Mock).mockResolvedValue({
				data: { data: [mockExtensionRes] },
				error: undefined,
				response: { status: 200 },
			});

			await store.refresh();

			expect(backendClient.GET).toHaveBeenCalledWith(`/${MODULES_PREFIX}/${EXTENSIONS_MODULE_PREFIX}/extensions`);
		});

		it.each([undefined, ExtensionKind.module])('refresh reads on its own when an older list read is pending (kind: %s)', async (kind) => {
			const answers: ((enabled: boolean) => void)[] = [];

			(backendClient.GET as Mock).mockImplementation(
				() =>
					new Promise((resolve) => {
						answers.push((enabled) => resolve({ data: { data: [{ ...mockExtensionRes, enabled }] }, error: undefined, response: { status: 200 } }));
					})
			);

			const reading = store.fetch(kind ? { kind } : undefined);
			const refreshing = store.refresh();

			expect(backendClient.GET).toHaveBeenCalledTimes(2);

			answers[1]!(true);
			await refreshing;

			expect(store.findByType(mockExtensionRes.type)?.enabled).toBe(true);

			// The read from before the reconnect answers last and shows the older state
			answers[0]!(false);
			await reading;

			expect(store.findByType(mockExtensionRes.type)?.enabled).toBe(true);
		});
	});
});
