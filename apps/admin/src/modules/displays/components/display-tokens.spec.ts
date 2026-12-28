import { ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { IDisplay, IDisplayToken } from '../store/displays.store.types';

import DisplayTokens from './display-tokens.vue';

const confirm = vi.fn();
const tokens = ref<IDisplayToken[]>([]);
const tokensLoaded = ref<boolean>(true);
const fetchTokens = vi.fn().mockResolvedValue(undefined);
const revokeToken = vi.fn();
const success = vi.fn();
const isPhone = ref<boolean>(false);

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key, locale: ref('en-US') }),
}));

vi.mock('element-plus', () => ({
	ElAlert: { name: 'ElAlert', template: '<div />' },
	ElTable: { name: 'ElTable', props: ['data'], template: '<div><slot /></div>' },
	ElTableColumn: { name: 'ElTableColumn', template: '<div />' },
	ElButton: { name: 'ElButton', template: '<button v-bind="$attrs"><slot /></button>' },
	ElCard: { name: 'ElCard', template: '<div><slot name="header" /><slot /></div>' },
	ElMessageBox: { confirm: (...args: unknown[]) => confirm(...args) },
}));

vi.mock('@iconify/vue', () => ({
	Icon: { name: 'Icon', template: '<i />' },
}));

vi.mock('../../../common', () => ({
	KvGrid: { name: 'KvGrid', props: ['items'], template: '<div />' },
	StateView: { name: 'StateView', props: ['title'], template: '<div><slot name="action" /></div>' },
	StatusTag: { name: 'StatusTag', props: ['status', 'label'], template: '<span />' },
	useFlashMessage: () => ({ success, error: vi.fn() }),
	useSizeClass: () => ({ isPhone, isTabletPortrait: ref(false) }),
}));

vi.mock('../composables/composables', () => ({
	useDisplay: () => ({ tokens, tokensLoaded, fetchTokens, revokeToken }),
}));

const token = (overrides: Partial<IDisplayToken> = {}): IDisplayToken =>
	({
		id: 'token-1',
		owner_type: 'display',
		owner_id: 'd1',
		name: 'Display token',
		description: null,
		expires_at: null,
		last_used_at: null,
		revoked: false,
		created_at: '2026-10-01T10:00:00Z',
		updated_at: null,
		...overrides,
	}) as IDisplayToken;

const mountTokens = async () => {
	const wrapper = mount(DisplayTokens, { props: { display: { id: 'd1' } as IDisplay } });

	await flushPromises();

	return wrapper;
};

describe('DisplayTokens', () => {
	beforeEach(() => {
		tokens.value = [token()];
		tokensLoaded.value = true;
		isPhone.value = false;
		confirm.mockReset();
		revokeToken.mockReset();
		success.mockReset();
	});

	it('lists the tokens in a table and reports their number', async () => {
		const wrapper = await mountTokens();

		expect(fetchTokens).toHaveBeenCalled();
		expect(wrapper.findComponent({ name: 'ElTable' }).props('data')).toEqual(tokens.value);
		expect(wrapper.emitted('count')?.at(-1)).toEqual([1]);
	});

	it('lists each token on phone with its state, and says when it was never used and never expires', async () => {
		isPhone.value = true;

		const wrapper = await mountTokens();

		expect(wrapper.findComponent({ name: 'StatusTag' }).props('status')).toBe('ok');
		expect((wrapper.findComponent({ name: 'KvGrid' }).props('items') as { value: string }[]).slice(1).map((item) => item.value)).toEqual([
			'displaysModule.detail.tokens.neverUsed',
			'displaysModule.detail.tokens.never',
		]);
	});

	it('tells an expired token from an active one', async () => {
		isPhone.value = true;
		tokens.value = [token({ expires_at: '2020-01-01T00:00:00Z' }), token({ id: 'token-2', expires_at: '2999-01-01T00:00:00Z' })];

		const wrapper = await mountTokens();

		expect(wrapper.findAllComponents({ name: 'StatusTag' }).map((tag) => tag.props('label'))).toEqual([
			'displaysModule.detail.tokens.status.expired',
			'displaysModule.detail.tokens.status.active',
		]);
	});

	it('revokes only after the confirmation names the action', async () => {
		const wrapper = await mountTokens();

		confirm.mockRejectedValue('cancel');
		await wrapper.find('[data-test-id="revoke-display-tokens"]').trigger('click');
		await flushPromises();

		expect(revokeToken).not.toHaveBeenCalled();

		confirm.mockResolvedValue(true);
		revokeToken.mockResolvedValue(true);
		await wrapper.find('[data-test-id="revoke-display-tokens"]').trigger('click');
		await flushPromises();

		expect(confirm.mock.calls[1]?.[2]).toMatchObject({ confirmButtonText: 'displaysModule.actions.revokeToken' });
		expect(revokeToken).toHaveBeenCalledTimes(1);
		expect(success).toHaveBeenCalledWith('displaysModule.detail.tokens.revoked');
	});

	it('says that the tokens could not be read instead of reporting none, and reads them again', async () => {
		tokens.value = [];
		tokensLoaded.value = false;
		fetchTokens.mockClear();

		const wrapper = await mountTokens();

		expect(wrapper.findComponent({ name: 'StateView' }).props('title')).toBe('displaysModule.detail.tokens.loadFailed');
		expect(wrapper.emitted('count') ?? []).not.toContainEqual([0]);

		await wrapper.findComponent({ name: 'StateView' }).find('button').trigger('click');

		expect(fetchTokens).toHaveBeenCalledTimes(2);
	});

	it('shows the empty state and no Revoke without tokens', async () => {
		tokens.value = [];

		const wrapper = await mountTokens();

		expect(wrapper.find('[data-test-id="revoke-display-tokens"]').exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'StateView' }).props('title')).toBe('displaysModule.detail.tokens.noTokens');
	});
});
