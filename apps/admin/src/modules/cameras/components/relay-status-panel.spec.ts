import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { CamerasModuleDataGo2rtcConfigMode, CamerasModuleDataRelayStatusReason, CamerasModuleDataRelayStatusState } from '../../../openapi.constants';
import type { IRelayStatus } from '../store/relay-status.store.types';

import RelayStatusPanel from './relay-status-panel.vue';

vi.mock('vue-i18n', () => ({
	I18nT: { template: '<span><slot name="active" /> / <slot name="max" /> / <slot name="perCamera" /></span>' },
	useI18n: () => ({ t: (key: string) => key }),
}));

const State = CamerasModuleDataRelayStatusState;
const Reason = CamerasModuleDataRelayStatusReason;

const status = (
	state: CamerasModuleDataRelayStatusState,
	reason: CamerasModuleDataRelayStatusReason | null = null,
	version: string | null = null
): IRelayStatus => ({
	relay: { mode: CamerasModuleDataGo2rtcConfigMode.managed, state, reason, version },
	sessions: { active: 2, max: 8, maxPerCamera: 4 },
});

const mountPanel = (value: IRelayStatus | null, stale = false) => {
	const wrapper = mount(RelayStatusPanel, { props: { status: value, stale }, global: { stubs: { Icon: true } } });
	const part = (name: string) => wrapper.find(`[data-test-id="relay-status-${name}"]`);

	return { panel: part('panel'), title: part('title'), text: part('text'), sessions: part('sessions'), code: part('code') };
};

describe('RelayStatusPanel', () => {
	it('tells how a running relay runs and how many live views it serves', () => {
		const { panel, title, text, sessions, code } = mountPanel(status(State.running, null, '1.9.9'));

		expect(panel.classes()).toContain('bg-success-soft');
		expect(title.text()).toBe('camerasModule.config.relayStates.running');
		expect(text.text()).toBe('camerasModule.config.modes.managed · go2rtc 1.9.9');
		expect(sessions.text()).toBe('2 / 8 / 4');
		expect(sessions.find('[role="meter"]').attributes()).toMatchObject({ 'aria-valuenow': '2', 'aria-valuemin': '0', 'aria-valuemax': '8' });
		expect(sessions.find('[role="meter"] > div').attributes('style')).toBe('width: 25%;');
		expect(code.exists()).toBe(false);
	});

	it('keeps the meter within its range while more live views are open than a lowered limit allows', () => {
		const { sessions } = mountPanel({ ...status(State.running), sessions: { active: 5, max: 3, maxPerCamera: 2 } });

		expect(sessions.text()).toBe('5 / 3 / 2');
		expect(sessions.find('[role="meter"]').attributes()).toMatchObject({ 'aria-valuenow': '3', 'aria-valuemax': '3' });
		expect(sessions.find('[role="meter"] > div').attributes('style')).toBe('width: 100%;');
	});

	it('leaves out a version the relay does not report', () => {
		expect(mountPanel(status(State.running)).text.text()).toBe('camerasModule.config.modes.managed');
	});

	it.each(Object.values(Reason))('tells in words why: %s', (reason) => {
		const { text, sessions, code } = mountPanel(status(State.error, reason));

		expect(text.text()).toBe(`camerasModule.relayReasons.${reason}`);
		expect(code.text()).toBe(reason);
		expect(sessions.exists()).toBe(false);
	});

	it.each([
		[State.unavailable, Reason.binary_missing, 'bg-danger-soft'],
		[State.error, Reason.port_in_use, 'bg-danger-soft'],
		[State.unavailable, Reason.external_url_missing, 'bg-warning-soft'],
		[State.starting, Reason.crashed, 'bg-warning-soft'],
		[State.disabled, Reason.mode_disabled, 'bg-info-soft'],
	])('%s for %s is shown in its colour', (state, reason, colour) => {
		expect(mountPanel(status(state, reason)).panel.classes()).toContain(colour);
	});

	it('shows no code for a relay that is turned off, which is no problem to look up', () => {
		expect(mountPanel(status(State.disabled, Reason.mode_disabled)).code.exists()).toBe(false);
	});

	it.each([null, status(State.running)])('claims nothing when the status could not be refreshed', (last) => {
		const { panel, title, text, sessions } = mountPanel(last, true);

		expect(panel.classes()).toContain('bg-info-soft');
		expect(title.text()).toBe('camerasModule.relayChip.unknown');
		expect(text.text()).toBe('camerasModule.relayStale');
		expect(sessions.exists()).toBe(false);
	});

	it('renders nothing before the first status', () => {
		expect(mountPanel(null).panel.exists()).toBe(false);
	});
});
