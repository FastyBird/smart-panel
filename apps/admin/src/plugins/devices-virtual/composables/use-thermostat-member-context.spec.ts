import { effectScope, nextTick, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError } from '../../../common';

import { useThermostatMemberContext } from './use-thermostat-member-context';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

const deferred = <T>() => {
	let resolve!: (result: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
};
describe('member source and profile generations', () => {
	it('sets the error to the translated timeout message when the context read times out', async () => {
		const scope = effectScope();
		const state = scope.run(() => useThermostatMemberContext(ref('a'), vi.fn().mockRejectedValue(new ApiRequestTimeoutError(30_000))))!;
		await state.reload();
		expect(state.error.value).toBe('application.messages.requestTimedOut');
		scope.stop();
	});
	it('rejects an old source response, clears context after refusal/disconnect and fences unmount', async () => {
		const first = deferred<string>(),
			second = deferred<string>(),
			third = deferred<string>();
		const read = vi
			.fn()
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(second.promise)
			.mockRejectedValueOnce(new Error('revision_conflict'))
			.mockReturnValueOnce(third.promise);
		const scope = effectScope();
		const key = ref('a');
		const state = scope.run(() => useThermostatMemberContext(key, read))!;
		key.value = 'b';
		first.resolve('old-a');
		await nextTick();
		await Promise.resolve();
		expect(state.value.value).toBeNull();
		second.resolve('current-b');
		await Promise.resolve();
		await nextTick();
		expect(state.value.value).toBe('current-b');
		await state.reload();
		expect(state.value.value).toBeNull();
		expect(state.error.value).toContain('revision_conflict');
		const pending = state.reload();
		state.invalidate();
		third.resolve('late-b');
		await pending;
		expect(state.value.value).toBeNull();
		const pendingUnmount = state.reload();
		scope.stop();
		await pendingUnmount;
		expect(state.value.value).toBeNull();
	});
});
