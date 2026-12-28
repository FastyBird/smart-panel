/* eslint-disable vue/require-prop-types */
import { computed, defineComponent, h } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type VueWrapper, mount } from '@vue/test-utils';

import {
	CamerasModuleDataGo2rtcConfigMode,
	CamerasModuleDataRelayStatusReason,
	CamerasModuleDataRelayStatusState,
	UsersModuleUserRole,
} from '../../../openapi.constants';
import type { IRelayStatus } from '../store/relay-status.store.types';

import RelayStatusChip from './relay-status-chip.vue';

const mocks = vi.hoisted(() => ({ role: undefined as unknown as { value: string } }));

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

vi.mock('../../../common', () => ({
	StatusTag: { name: 'StatusTag', props: ['status', 'label'], template: '<span :data-status="status">{{ label }}</span>' },
}));

vi.mock('../../auth/composables/useSession', () => ({
	useSession: () => ({ profile: computed(() => ({ role: mocks.role.value })) }),
}));

const RouterLinkStub = { props: ['to'], template: '<a data-test-id="settings-link" :data-to="JSON.stringify(to)"><slot /></a>' };
const ElTooltipStub = defineComponent({
	name: 'ElTooltip',
	props: ['content', 'disabled'],
	setup:
		(props, { slots }) =>
		() =>
			h('div', { 'data-tooltip': props.disabled ? '' : props.content }, slots.default?.()),
});

const status = (state: CamerasModuleDataRelayStatusState, reason: CamerasModuleDataRelayStatusReason | null = null): IRelayStatus => ({
	relay: { mode: CamerasModuleDataGo2rtcConfigMode.managed, state, reason, version: null },
	sessions: { active: 0, max: 8, maxPerCamera: 4 },
});

const mountChip = (value: IRelayStatus | null, stale = false): VueWrapper =>
	mount(RelayStatusChip, {
		props: { status: value, stale },
		global: { stubs: { RouterLink: RouterLinkStub, ElTooltip: ElTooltipStub } },
	});

describe('RelayStatusChip', () => {
	beforeEach(() => {
		mocks.role = { value: UsersModuleUserRole.admin };
	});

	it.each([
		[CamerasModuleDataRelayStatusState.running, 'ok', 'camerasModule.relayChip.running'],
		[CamerasModuleDataRelayStatusState.starting, 'warn', 'camerasModule.relayChip.starting'],
		[CamerasModuleDataRelayStatusState.disabled, 'info', 'camerasModule.relayChip.disabled'],
		[CamerasModuleDataRelayStatusState.unavailable, 'danger', 'camerasModule.relayChip.unavailable'],
		[CamerasModuleDataRelayStatusState.error, 'danger', 'camerasModule.relayChip.unavailable'],
	])('renders the %s state as a %s tag', (state, type, text) => {
		const chip = mountChip(status(state)).find('[data-test-id="relay-status-chip"]');

		expect(chip.attributes('data-status')).toBe(type);
		expect(chip.text()).toBe(text);
	});

	it('shows unknown with the could not be refreshed tooltip when the first status read failed', () => {
		const wrapper = mountChip(null, true);
		const chip = wrapper.find('[data-test-id="relay-status-chip"]');

		expect(chip.attributes('data-status')).toBe('info');
		expect(chip.text()).toBe('camerasModule.relayChip.unknown');
		expect(wrapper.find('[data-tooltip]').attributes('data-tooltip')).toBe('camerasModule.relayStale');
	});

	it('shows a status that could not be refreshed as unknown instead of its last state', () => {
		const wrapper = mountChip(status(CamerasModuleDataRelayStatusState.running), true);
		const chip = wrapper.find('[data-test-id="relay-status-chip"]');

		expect(chip.attributes('data-status')).toBe('info');
		expect(chip.text()).toBe('camerasModule.relayChip.unknown');
		expect(wrapper.find('[data-tooltip]').attributes('data-tooltip')).toBe('camerasModule.relayStale');
	});

	it('uses the reason sentence for crashed', () => {
		const wrapper = mountChip(status(CamerasModuleDataRelayStatusState.error, CamerasModuleDataRelayStatusReason.crashed));

		expect(wrapper.find('[data-tooltip]').attributes('data-tooltip')).toBe('camerasModule.relayReasons.crashed');
	});

	it('has no tooltip without a reason', () => {
		const wrapper = mountChip(status(CamerasModuleDataRelayStatusState.running));

		expect(wrapper.find('[data-tooltip]').attributes('data-tooltip')).toBe('');
	});

	it('links to the module settings for admins and owners', () => {
		const wrapper = mountChip(status(CamerasModuleDataRelayStatusState.running));

		expect(JSON.parse(wrapper.find('[data-test-id="relay-status-chip-link"]').attributes('data-to') ?? '{}')).toEqual({
			name: 'config_module-config_module_edit',
			params: { module: 'cameras-module' },
		});

		mocks.role.value = UsersModuleUserRole.owner;

		expect(mountChip(status(CamerasModuleDataRelayStatusState.running)).find('[data-test-id="relay-status-chip-link"]').exists()).toBe(true);
	});

	it('shows no link for other users', () => {
		mocks.role.value = UsersModuleUserRole.user;

		const wrapper = mountChip(status(CamerasModuleDataRelayStatusState.running));

		expect(wrapper.find('[data-test-id="relay-status-chip-link"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="relay-status-chip"]').exists()).toBe(true);
	});

	it('adds the live views in use where it is asked for them', () => {
		const wrapper = mount(RelayStatusChip, {
			props: { status: status(CamerasModuleDataRelayStatusState.running), sessions: true },
			global: { stubs: { RouterLink: RouterLinkStub, ElTooltip: ElTooltipStub } },
		});

		expect(wrapper.find('[data-test-id="relay-status-chip"]').text()).toContain('camerasModule.relayChip.sessions');
	});

	it('renders nothing before the status is known', () => {
		expect(mountChip(null).find('[data-test-id="relay-status-chip"]').exists()).toBe(false);
	});
});
