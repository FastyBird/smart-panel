import { effectScope } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError, isApiRequestTimeout } from '../../../common';

import type { GroupProfile } from './useGroupCatalog';
import { GROUP_CATALOG_TIMEOUT_MS, useGroupCatalog } from './useGroupCatalog';

const client = vi.hoisted(() => ({ POST: vi.fn() }));
vi.mock('../../../common', async () => ({
	...(await vi.importActual<object>('../../../common')),
	useBackend: () => ({ client }),
}));
vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));
const response = (profile: string) => ({
	data: {
		data: {
			profiles: [{ profile }],
			candidates: [{ channel: profile, eligible: false, reasons: ['cover_contract_type_incompatible'] }],
			diagnostics: [],
		},
	},
});
describe('metadata-only group profile catalog', () => {
	afterEach(() => vi.useRealTimers());
	it('discards an older profile request completing after the new selection', async () => {
		let old!: (value: ReturnType<typeof response>) => void;
		client.POST.mockReset()
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						old = resolve;
					})
			)
			.mockResolvedValueOnce(response('cover'));
		const catalog = useGroupCatalog();
		const previous = catalog.load({ profile: 'fan' as GroupProfile });
		await catalog.load({ profile: 'cover' as GroupProfile });
		old(response('fan'));
		await previous;
		expect(catalog.profiles.value[0].profile).toBe('cover');
		expect(catalog.catalog.value?.candidates[0].channel).toBe('cover');
		expect(catalog.catalog.value?.candidates[0].eligible).toBe(false);
		expect(catalog.pending.value).toBe(false);
	});
	it('clears eligibility during metadata refresh, preserving only profile definitions; exposes server drift diagnostics', async () => {
		client.POST.mockReset()
			.mockResolvedValueOnce(response('cover'))
			.mockResolvedValueOnce({ error: { message: 'Group profile changed; reload before repair' } });
		const catalog = useGroupCatalog();
		await catalog.load({ profile: 'cover' as GroupProfile });
		const refresh = catalog.load({ profile: 'cover' as GroupProfile, selected_channels: ['missing'], exposed_group: 'group' });
		expect(catalog.catalog.value).toBeNull();
		await refresh;
		expect(catalog.error.value).toContain('reload before repair');
		expect(catalog.profiles.value).toHaveLength(1);
		expect(catalog.catalog.value).toBeNull();
	});
	it('aborts superseded requests and cancels pending reads when the wizard is unmounted', async () => {
		let finish!: (value: ReturnType<typeof response>) => void;
		client.POST.mockReset().mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				})
		);
		const scope = effectScope();
		const catalog = scope.run(() => useGroupCatalog())!;
		const first = catalog.load({ profile: 'fan' as GroupProfile });
		const firstFinish = finish;
		const firstSignal = client.POST.mock.calls[0][1].signal as AbortSignal;
		const second = catalog.load({ profile: 'cover' as GroupProfile });
		expect(firstSignal.aborted).toBe(true);
		const secondSignal = client.POST.mock.calls[1][1].signal as AbortSignal;
		expect(secondSignal.aborted).toBe(false);
		scope.stop();
		expect(secondSignal.aborted).toBe(true);
		firstFinish(response('fan'));
		finish(response('cover'));
		await Promise.all([first, second]);
		expect(catalog.catalog.value).toBeNull();
		expect(catalog.pending.value).toBe(false);
	});
	it('leaves rejected-session feedback to the global authentication handler', async () => {
		client.POST.mockReset().mockResolvedValue({ error: { message: 'Token not found' }, response: { status: 401 } });
		const catalog = useGroupCatalog();
		expect(await catalog.load({})).toBeNull();
		expect(catalog.error.value).toBeNull();
		expect(catalog.pending.value).toBe(false);
	});
	it('reports its own 10 s deadline as the translated timeout message', async () => {
		vi.useFakeTimers();
		client.POST.mockReset().mockImplementation(
			(_path: string, init: { signal: AbortSignal }) =>
				new Promise((_resolve, reject) => {
					init.signal.addEventListener('abort', () => reject(init.signal.reason));
				})
		);
		const catalog = useGroupCatalog();
		const pending = catalog.load({});
		const signal = client.POST.mock.calls[0][1].signal as AbortSignal;
		await vi.advanceTimersByTimeAsync(GROUP_CATALOG_TIMEOUT_MS);
		await pending;
		expect(isApiRequestTimeout(signal.reason)).toBe(true);
		expect(catalog.error.value).toBe('application.messages.requestTimedOut');
		expect(catalog.pending.value).toBe(false);
	});
	it('reports a client timeout as the translated timeout message', async () => {
		client.POST.mockReset().mockRejectedValue(new ApiRequestTimeoutError(30_000));
		const catalog = useGroupCatalog();
		expect(await catalog.load({})).toBeNull();
		expect(catalog.error.value).toBe('application.messages.requestTimedOut');
	});
	it('ignores a timeout from a superseded load', async () => {
		let rejectFirst!: (reason: unknown) => void;
		client.POST.mockReset()
			.mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						rejectFirst = reject;
					})
			)
			.mockResolvedValueOnce(response('cover'));
		const catalog = useGroupCatalog();
		const first = catalog.load({ profile: 'fan' as GroupProfile });
		await catalog.load({ profile: 'cover' as GroupProfile });
		rejectFirst(new ApiRequestTimeoutError(30_000));
		await first;
		expect(catalog.error.value).toBeNull();
	});
});
