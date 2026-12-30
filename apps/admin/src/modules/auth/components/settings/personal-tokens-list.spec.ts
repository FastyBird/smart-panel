import { ElButton, ElMessageBox } from 'element-plus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import PersonalTokensList from './personal-tokens-list.vue';

const mocks = vi.hoisted(() => ({
	client: { GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() },
	flash: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		t: (key: string, params?: Record<string, string>) => [key.replace('authModule.tokens.', ''), ...Object.values(params ?? {})].join(' '),
		locale: { value: 'en-US' },
	}),
}));

vi.mock('../../../../common', () => ({
	StateView: { props: ['kind'], template: '<div :data-kind="kind"><slot name="action" /></div>' },
	useBackend: () => ({ client: mocks.client }),
	useClipboard: () => ({ copy: vi.fn() }),
	useFlashMessage: () => mocks.flash,
}));

enableAutoUnmount(afterEach);

const inDays = (days: number): string => {
	const date = new Date();
	date.setDate(date.getDate() + days);

	return date.toISOString();
};

const token = (data: object): object => ({
	id: 'one',
	name: 'Home Assistant',
	description: null,
	owner_type: 'user',
	revoked: false,
	expires_at: null,
	last_used_at: null,
	// Noon of the reader's own day, so the date is the same in every time zone
	created_at: new Date(2026, 9, 4, 12, 0).toISOString(),
	...data,
});

describe('PersonalTokensList', (): void => {
	const show = async (): Promise<VueWrapper> => {
		const wrapper = mount(PersonalTokensList);
		await flushPromises();

		return wrapper;
	};

	beforeEach((): void => {
		vi.clearAllMocks();
	});

	it('says when a token was used and when it expires', async (): Promise<void> => {
		mocks.client.GET.mockResolvedValue({
			data: {
				data: [
					token({ id: 'one', expires_at: inDays(60), last_used_at: inDays(0) }),
					token({ id: 'two' }),
					token({ id: 'three', expires_at: inDays(-1) }),
					token({ id: 'gone', revoked: true }),
				],
			},
		});

		const rows = (await show()).findAll('[data-test-id="personal-token"]');

		expect(rows).toHaveLength(3);
		expect(rows[0]!.text()).toContain('created Oct 4, 2026');
		expect(rows[0]!.text()).toContain('lastUsed today');
		expect(rows[0]!.text()).toContain('expires in 60 days');
		expect(rows[1]!.text()).toContain('neverUsed');
		expect(rows[1]!.text()).toContain('neverExpires');
		expect(rows[2]!.find('[data-test-id="personal-token-expiry"]').text()).toBe('expired yesterday');
	});

	it('does not take tokens that could not be read for none, and reads them again', async (): Promise<void> => {
		mocks.client.GET.mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ data: { data: [] } });

		const wrapper = await show();

		expect(wrapper.find('[data-kind="error"]').exists()).toBe(true);

		await wrapper.find('[data-test-id="personal-tokens-retry"]').trigger('click');
		await flushPromises();

		expect(wrapper.find('[data-kind="empty"]').exists()).toBe(true);
	});

	it.each([
		['revoked', { response: { ok: true } }, 0],
		['still there when the server refuses', { error: {}, response: { ok: false } }, 1],
		['still there when the refusal says nothing', { response: { ok: false } }, 1],
	])('shows a token as %s', async (_result: string, answer: object, left: number): Promise<void> => {
		vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never);
		mocks.client.GET.mockResolvedValueOnce({ data: { data: [token({})] } }).mockResolvedValue({ data: { data: [] } });
		mocks.client.PATCH.mockResolvedValue(answer);

		const wrapper = await show();

		wrapper
			.findAllComponents(ElButton)
			.find((button) => button.attributes('data-test-id') === 'personal-token-revoke')!
			.vm.$emit('click');
		await flushPromises();

		expect(wrapper.findAll('[data-test-id="personal-token"]')).toHaveLength(left);
		expect(mocks.flash.success).toHaveBeenCalledTimes(left === 0 ? 1 : 0);
		expect(mocks.flash.error).toHaveBeenCalledTimes(left);
	});

	const revoke = async (wrapper: VueWrapper, row: number): Promise<void> => {
		wrapper
			.findAllComponents(ElButton)
			.filter((button) => button.attributes('data-test-id') === 'personal-token-revoke')
			[row]!.vm.$emit('click');
		await flushPromises();
	};

	it('says so when the list could not be read again, and offers to retry', async (): Promise<void> => {
		vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never);
		mocks.client.GET.mockResolvedValueOnce({ data: { data: [token({}), token({ id: 'two' })] } })
			.mockResolvedValueOnce({ error: {} })
			.mockResolvedValueOnce({ data: { data: [token({ id: 'two' }), token({ id: 'new' })] } });
		mocks.client.PATCH.mockResolvedValue({ response: { ok: true } });

		const wrapper = await show();

		await revoke(wrapper, 0);

		expect(wrapper.findAll('[data-test-id="personal-token"]')).toHaveLength(1);
		expect(wrapper.find('[data-test-id="personal-tokens-stale"]').exists()).toBe(true);

		await wrapper.find('[data-test-id="personal-tokens-retry"]').trigger('click');
		await flushPromises();

		expect(wrapper.findAll('[data-test-id="personal-token"]')).toHaveLength(2);
		expect(wrapper.find('[data-test-id="personal-tokens-stale"]').exists()).toBe(false);
	});

	it('revokes one token at a time', async (): Promise<void> => {
		vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as never);
		mocks.client.GET.mockResolvedValue({ data: { data: [token({}), token({ id: 'two' })] } });
		mocks.client.PATCH.mockReturnValue(new Promise(() => {}));

		const wrapper = await show();

		await revoke(wrapper, 0);

		const buttons = wrapper.findAll('[data-test-id="personal-token-revoke"]');

		expect(buttons.map((button) => button.attributes('disabled') !== undefined)).toEqual([true, true]);
	});

	it('lets a token expire on a page that stays open', async (): Promise<void> => {
		vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
		mocks.client.GET.mockResolvedValue({ data: { data: [token({ expires_at: new Date(Date.now() + 90_000).toISOString() })] } });

		const wrapper = await show();
		const expiry = wrapper.find('[data-test-id="personal-token-expiry"]');

		expect(expiry.classes()).not.toContain('text-danger');

		vi.advanceTimersByTime(120_000);
		await flushPromises();
		vi.useRealTimers();

		expect(expiry.classes()).toContain('text-danger');
	});
});
