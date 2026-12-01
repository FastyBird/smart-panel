import { computed, nextTick, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, shallowMount } from '@vue/test-utils';

import { FormResult } from '../../../modules/config';
import { RemoteAccessTailscaleApiException } from '../remote-access-tailscale.exceptions';

import TailscaleSetupWizard from './tailscale-setup-wizard.vue';

// Only the mock functions themselves are hoisted (vi.mock factories need them, and vi.fn() does
// not depend on any import). The reactive state below is declared as plain top-level `const` -
// vi.hoisted() runs before `import { ref } from 'vue'` is linked, so a `ref()` call inside it
// throws "Cannot access '__vi_import_0__' before initialization"; a `vi.mock(...)` factory, by
// contrast, is only invoked lazily once something actually imports the mocked module, by which
// point these top-level consts are already initialized. Mirrors homey-config-form.spec.ts.
const fns = vi.hoisted(() => ({
	fetchStatus: vi.fn(),
	install: vi.fn(),
	login: vi.fn(),
	stopPolling: vi.fn(),
	stopSetupPolling: vi.fn(),
	startSetupPolling: vi.fn(),
	fetchConfigPlugin: vi.fn(),
	flashError: vi.fn(),
	flashSuccess: vi.fn(),
	copy: vi.fn(),
}));

const status = ref<{
	state: string;
	endpoints: { url: string; label: string }[];
	authUrl?: string;
	qr?: string;
	message?: string;
	control?: { enabled: boolean; authentication: string; operation: string | null; availableActions: string[] };
} | null>(null);
const requirements = ref<{ code: string; satisfied: boolean; message: string; remedy: { commands: string[]; note: string | null } | null }[]>([]);
const setup = ref<{ job?: string; state: string; step: string | null; message: string | null } | null>(null);
const privilegedSetup = ref<{ available: boolean; reason: string | null } | null>({ available: true, reason: null });
const progress = ref<{
	job?: string;
	state: string;
	step?: string;
	message?: string;
	control?: { enabled: boolean; authentication: string; operation: string | null; availableActions: string[] };
} | null>(null);
const isInstalling = ref(false);
const isLoggingIn = ref(false);
const isPolling = ref(false);
const hasPollingTimedOut = ref(false);
const configPlugin = ref<{ type: string; enabled: boolean } | null>({ type: 'remote-access-tailscale-plugin', enabled: true });

vi.mock('vue-i18n', async () => {
	const actual = await vi.importActual('vue-i18n');

	return { ...actual, useI18n: () => ({ t: (key: string) => key }) };
});

vi.mock('../../../common', () => ({
	useFlashMessage: () => ({ success: fns.flashSuccess, error: fns.flashError }),
	useClipboard: () => ({ copy: fns.copy }),
	useSizeClass: () => ({ isPhone: { value: false } }),
	WizardShell: {
		name: 'WizardShell',
		props: ['steps', 'current', 'nextLabel', 'nextVisible', 'canContinue', 'busy', 'skippable', 'cancellable', 'backable', 'navigable'],
		emits: ['next', 'skip', 'cancel', 'back', 'step'],
		template: '<div><slot /></div>',
	},
	CopyField: { name: 'CopyField', props: ['value'], template: '<span />' },
	SecretInput: { name: 'SecretInput', props: ['modelValue', 'placeholder', 'name'], emits: ['update:modelValue'], template: '<input />' },
}));

vi.mock('../../../modules/config', async () => {
	const actual = await vi.importActual('../../../modules/config');

	return {
		...actual,
		useConfigPlugin: () => ({ configPlugin, isLoading: ref(false), fetchConfigPlugin: fns.fetchConfigPlugin }),
	};
});

vi.mock('../composables', () => ({
	useTailscaleStatus: () => ({
		status,
		requirements,
		setup,
		privilegedSetup,
		isLoading: ref(false),
		isLoggingOut: ref(false),
		isResettingPreferences: ref(false),
		fetchStatus: fns.fetchStatus,
		refreshStatus: fns.fetchStatus,
		logout: vi.fn(),
		resetPreferences: vi.fn(),
	}),
	useTailscaleSetup: () => ({
		progress: computed(() => {
			if (setup.value && setup.value.state !== 'running') return setup.value;
			return progress.value ?? setup.value;
		}),
		isInstalling,
		install: fns.install,
		stopPolling: fns.stopSetupPolling,
		startPolling: fns.startSetupPolling,
	}),
	useTailscaleLogin: () => ({
		isLoggingIn,
		isPolling,
		hasPollingTimedOut,
		login: fns.login,
		resumePolling: vi.fn(),
		stopPolling: fns.stopPolling,
	}),
}));

const mountWizard = (initialStep: 'setup' | 'signin' | 'options' | 'done' = 'setup') =>
	shallowMount(TailscaleSetupWizard, {
		props: { visible: true, initialStep },
		global: {
			// @vue/test-utils defaults auto-stubbed children to an empty slot, so a translated
			// button/alert label written as slot content (not a prop) would never reach
			// wrapper.text() otherwise - mirrors view-space-configure.spec.ts.
			renderStubDefaultSlot: true,
			stubs: {
				ElDialog: { name: 'ElDialog', template: '<div><slot /></div>' },
			},
		},
	});

const shell = (wrapper: ReturnType<typeof mountWizard>) => wrapper.findComponent({ name: 'WizardShell' });

const stepsProp = (wrapper: ReturnType<typeof mountWizard>): number =>
	['setup', 'signin', 'options', 'done'].indexOf(shell(wrapper).props('current') as string);

// The footer's Next runs each step's own action
const clickNext = async (wrapper: ReturnType<typeof mountWizard>): Promise<void> => {
	shell(wrapper).vm.$emit('next');
	await flushPromises();
};

// The error-code hint alert's text is an ElAlert `title` prop, not slot content - it never reaches
// `wrapper.text()` even with `renderStubDefaultSlot: true` (mirrors the existing "install job
// failed" test's own note on `progress.message`).
const findHintAlert = (wrapper: ReturnType<typeof mountWizard>, title: string) =>
	wrapper.findAllComponents({ name: 'ElAlert' }).find((alert) => alert.props('title') === title);

const findAnyHintAlert = (wrapper: ReturnType<typeof mountWizard>) =>
	wrapper
		.findAllComponents({ name: 'ElAlert' })
		.find((alert) => typeof alert.props('title') === 'string' && alert.props('title').startsWith('remoteAccessTailscalePlugin.errors.'));

describe('TailscaleSetupWizard', () => {
	beforeEach(() => {
		status.value = {
			state: 'setup-required',
			endpoints: [],
			control: { enabled: true, authentication: 'required', operation: null, availableActions: ['login'] },
		};
		requirements.value = [];
		setup.value = null;
		privilegedSetup.value = { available: true, reason: null };
		progress.value = null;
		isInstalling.value = false;
		isLoggingIn.value = false;
		isPolling.value = false;
		hasPollingTimedOut.value = false;
		configPlugin.value = { type: 'remote-access-tailscale-plugin', enabled: true };
		fns.fetchStatus.mockReset().mockResolvedValue(undefined);
		fns.install.mockReset().mockResolvedValue('job-123');
		fns.login.mockReset();
		fns.stopPolling.mockReset();
		fns.stopSetupPolling.mockReset();
		fns.fetchConfigPlugin.mockReset().mockResolvedValue(undefined);
		fns.flashError.mockReset();
		fns.flashSuccess.mockReset();
		fns.copy.mockReset().mockResolvedValue(true);
	});

	describe('persistent setup stage results', () => {
		const stageStates = (wrapper: ReturnType<typeof mountWizard>) =>
			wrapper.findAll('[data-setup-step]').map((stage) => stage.attributes('data-setup-state'));

		it('retains every completed stage after a direct completion jump advances to Sign in', async () => {
			progress.value = { job: 'job-1', state: 'running', step: 'install' };
			const wrapper = mountWizard();
			await flushPromises();
			expect(stageStates(wrapper)).toEqual(['running', 'pending', 'pending']);

			progress.value = { job: 'job-1', state: 'complete', step: 'complete' };
			await flushPromises();
			expect(stepsProp(wrapper)).toBe(1);
			expect(stageStates(wrapper)).toEqual(['complete', 'complete', 'complete']);
			await wrapper.setProps({ visible: false });
			expect(stageStates(wrapper)).toEqual([]);
			wrapper.unmount();
		});

		it.each([
			['daemon', ['complete', 'running', 'pending']],
			['operator', ['complete', 'complete', 'running']],
		])('reconstructs results after reload at %s without a websocket event', async (step, expected) => {
			setup.value = { job: 'job-1', state: 'running', step, message: null };
			const wrapper = mountWizard();
			await flushPromises();
			expect(stageStates(wrapper)).toEqual(expected);
			wrapper.unmount();
		});

		it('keeps completed results visible on Options for an authenticated node', async () => {
			status.value = {
				state: 'connected',
				endpoints: [],
				control: { enabled: true, authentication: 'authenticated', operation: null, availableActions: [] },
			};
			setup.value = { job: 'job-1', state: 'complete', step: 'complete', message: null };
			const wrapper = mountWizard();
			await flushPromises();
			expect(stepsProp(wrapper)).toBe(2);
			expect(stageStates(wrapper)).toEqual(['complete', 'complete', 'complete']);
			wrapper.unmount();
		});

		it('shows a failed named stage and does not carry successes into a retry job', async () => {
			progress.value = { job: 'job-1', state: 'failed', step: 'operator' };
			const wrapper = mountWizard();
			await flushPromises();
			expect(stageStates(wrapper)).toEqual(['complete', 'complete', 'failed']);
			progress.value = { job: 'job-2', state: 'running' };
			await nextTick();
			expect(stageStates(wrapper)).toEqual(['pending', 'pending', 'pending']);
			wrapper.unmount();
		});

		it.each(['failed', 'timeout'])('does not infer success from satisfied prerequisites for an unknown %s result', async (state) => {
			requirements.value = [{ code: 'binary-installed', satisfied: true, message: 'Installed', remedy: null }];
			progress.value = { job: 'job-1', state, step: 'unknown' };
			const wrapper = mountWizard();
			await flushPromises();
			expect(stageStates(wrapper)).toEqual(['interrupted', 'interrupted', 'interrupted']);
			wrapper.unmount();
		});
	});

	it.each([false, true])('ignores a delayed completion-read failure after closing the wizard (reopened: %s)', async (reopened) => {
		const wrapper = mountWizard('setup');
		await flushPromises();
		let rejectRead!: (error: Error) => void;
		fns.fetchStatus.mockImplementationOnce(
			() =>
				new Promise<void>((_, reject) => {
					rejectRead = reject;
				})
		);
		progress.value = { state: 'complete' };
		await flushPromises();
		await wrapper.setProps({ visible: false });
		if (reopened) await wrapper.setProps({ visible: true });
		rejectRead(new Error('delayed status failure'));
		await flushPromises();
		expect(fns.flashError).not.toHaveBeenCalled();
		wrapper.unmount();
	});

	it('reports a completion-read failure in the current visible session', async () => {
		const wrapper = mountWizard('setup');
		await flushPromises();
		fns.fetchStatus.mockRejectedValueOnce(new Error('current status failure'));
		progress.value = { state: 'complete' };
		await flushPromises();
		expect(fns.flashError).toHaveBeenCalledWith('remoteAccessTailscalePlugin.messages.requestError');
		wrapper.unmount();
	});

	it('opens on the step the card decided (setup)', () => {
		const wrapper = mountWizard('setup');

		expect(stepsProp(wrapper)).toBe(0);
		expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessTailscalePlugin.wizard.buttons.startSetup');
		expect(shell(wrapper).props('nextVisible')).toBe(true);
	});

	it('opens directly on sign-in when the card already knows setup is done', () => {
		const wrapper = mountWizard('signin');

		expect(stepsProp(wrapper)).toBe(1);
		expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessTailscalePlugin.wizard.buttons.getSignInLink');
		expect(shell(wrapper).props('nextVisible')).toBe(true);
	});

	it('shows a waiting state until the polled status delivers the sign-in link', async () => {
		const wrapper = mountWizard('signin');

		// The backend answered `pending-auth` without a link (slow daemon) and the composable is polling.
		isPolling.value = true;
		status.value = { state: 'pending-auth', endpoints: [] };
		await nextTick();

		expect(wrapper.text()).toContain('remoteAccessTailscalePlugin.wizard.waitingForLink');
		expect(shell(wrapper).props('nextVisible')).toBe(false);

		// The link and the QR code come from separate CLI output blocks, so status can deliver them one at a time.
		status.value = { state: 'pending-auth', endpoints: [], authUrl: 'https://login.tailscale.com/a/abc123' };
		await nextTick();

		expect(wrapper.text()).toContain('https://login.tailscale.com/a/abc123');
		expect(wrapper.text()).not.toContain('remoteAccessTailscalePlugin.wizard.waitingForLink');
		expect(wrapper.text()).toContain('remoteAccessTailscalePlugin.wizard.waitingForApproval');
		expect(wrapper.find('img').exists()).toBe(false);

		status.value = { state: 'pending-auth', endpoints: [], authUrl: 'https://login.tailscale.com/a/abc123', qr: 'data:image/png;base64,QR' };
		await nextTick();

		expect(wrapper.find('img').attributes('src')).toBe('data:image/png;base64,QR');
	});

	it('ignores a QR code that arrives before its sign-in link', async () => {
		const wrapper = mountWizard('signin');

		isPolling.value = true;
		status.value = { state: 'pending-auth', endpoints: [], qr: 'data:image/png;base64,STALE' };
		await nextTick();

		expect(wrapper.text()).toContain('remoteAccessTailscalePlugin.wizard.waitingForLink');
		expect(wrapper.find('img').exists()).toBe(false);

		status.value = { state: 'pending-auth', endpoints: [], authUrl: 'https://login.tailscale.com/a/def456', qr: 'data:image/png;base64,FRESH' };
		await nextTick();

		expect(wrapper.text()).toContain('https://login.tailscale.com/a/def456');
		expect(wrapper.find('img').attributes('src')).toBe('data:image/png;base64,FRESH');
	});

	it('fetches the plugin config and renders the options form when opened directly on options', async () => {
		// Regression test: `currentStep` starts life already equal to `props.initialStep`, so
		// reassigning it to the same value from the `visible` watcher is a no-op Vue never
		// reports as a change - only a watcher declared `immediate: true` is guaranteed to fetch
		// the config on this direct-open path (see the comment above that watch() call).
		const wrapper = mountWizard('options');

		expect(stepsProp(wrapper)).toBe(2);
		expect(fns.fetchConfigPlugin).toHaveBeenCalled();

		await flushPromises();

		expect(wrapper.findComponent({ name: 'TailscaleConfigForm' }).exists()).toBe(true);
	});

	it('keeps a cached copy out of the form until the read succeeds, on the first read and on Retry', async () => {
		let finish: () => void = () => {};
		const pending = () => new Promise<void>((resolve) => (finish = resolve));

		fns.fetchConfigPlugin.mockImplementationOnce(pending);

		const wrapper = mountWizard('options');

		await flushPromises();

		// The cached settings are there, but the read has not answered yet
		expect(configPlugin.value).not.toBeNull();
		expect(wrapper.findComponent({ name: 'TailscaleConfigForm' }).exists()).toBe(false);
		expect(shell(wrapper).props('canContinue')).toBe(false);

		finish();
		await flushPromises();

		expect(wrapper.findComponent({ name: 'TailscaleConfigForm' }).exists()).toBe(true);

		wrapper.unmount();

		fns.fetchConfigPlugin.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(pending);

		// A read that fails, then a Retry still on its way: neither puts the cached copy in the form
		const retried = mountWizard('options');

		await flushPromises();

		retried
			.findAllComponents({ name: 'ElButton' })
			.find((button) => button.text().includes('wizard.buttons.retry'))!
			.vm.$emit('click');
		await flushPromises();

		expect(retried.find('[data-test-id="wizard-config-read-failed"]').exists()).toBe(false);
		expect(retried.findComponent({ name: 'TailscaleConfigForm' }).exists()).toBe(false);
		expect(shell(retried).props('canContinue')).toBe(false);

		finish();
		await flushPromises();

		expect(retried.findComponent({ name: 'TailscaleConfigForm' }).exists()).toBe(true);
		expect(shell(retried).props('canContinue')).toBe(true);
	});

	it('blocks the step with a Retry when the settings cannot be read, and shows the form once they can', async () => {
		fns.fetchConfigPlugin.mockRejectedValueOnce(new Error('offline'));

		const wrapper = mountWizard('options');

		await flushPromises();

		const failed = wrapper.find('[data-test-id="wizard-config-read-failed"]');

		expect(failed.exists()).toBe(true);
		expect(wrapper.findComponent({ name: 'TailscaleConfigForm' }).exists()).toBe(false);
		expect(shell(wrapper).props('canContinue')).toBe(false);

		// Shallow-mounted: the stubbed button is clicked through its component
		wrapper
			.findAllComponents({ name: 'ElButton' })
			.find((button) => button.text().includes('wizard.buttons.retry'))!
			.vm.$emit('click');
		await flushPromises();

		expect(fns.fetchConfigPlugin).toHaveBeenCalledTimes(2);
		expect(wrapper.find('[data-test-id="wizard-config-read-failed"]').exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'TailscaleConfigForm' }).exists()).toBe(true);
		expect(shell(wrapper).props('canContinue')).toBe(true);
	});

	it('advances from setup to sign-in once the install job completes', async () => {
		const wrapper = mountWizard('setup');

		expect(stepsProp(wrapper)).toBe(0);

		progress.value = { state: 'complete' };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(1);
		expect(fns.fetchStatus).toHaveBeenCalled();
	});

	it('does not advance past setup while the install job is still running', async () => {
		const wrapper = mountWizard('setup');

		progress.value = { state: 'running', step: 'install-package' };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(0);
	});

	it('does not advance when the install job fails', async () => {
		const wrapper = mountWizard('setup');

		progress.value = { state: 'failed', message: 'apt-get failed' };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(0);
		// The error alert's message is an ElAlert `title` prop, not slot content, so it never
		// reaches wrapper.text() even with renderStubDefaultSlot - inspect the stub's props instead.
		const errorAlert = wrapper.findAllComponents({ name: 'ElAlert' }).find((alert) => alert.props('type') === 'error');
		expect(errorAlert?.props('title')).toBe('apt-get failed');
	});

	describe('install error messages', () => {
		it('surfaces the backend reason for a 409 (a setup job is already running)', async () => {
			fns.install.mockRejectedValue(new RemoteAccessTailscaleApiException('A Tailscale setup job is already running.', 409));
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('A Tailscale setup job is already running.');
		});

		it('surfaces the backend reason for a 422 (permanently unsupported platform)', async () => {
			fns.install.mockRejectedValue(new RemoteAccessTailscaleApiException('Tailscale setup is unavailable on this platform.', 422));
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('Tailscale setup is unavailable on this platform.');
		});

		it('falls back to a translated generic message for an unexpected install error', async () => {
			fns.install.mockRejectedValue(new RemoteAccessTailscaleApiException('Internal error detail', 500));
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('remoteAccessTailscalePlugin.messages.setupFailed');
		});

		it('falls back to a translated generic message for a non-API error', async () => {
			fns.install.mockRejectedValue(new Error('network blip'));
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('remoteAccessTailscalePlugin.messages.setupFailed');
		});
	});

	it('advances from sign-in to options once the node reports connected', async () => {
		const wrapper = mountWizard('signin');

		expect(stepsProp(wrapper)).toBe(1);

		status.value = { state: 'connected', endpoints: [] };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(2);
	});

	describe('a pending sign-in that fails after the link was already shown (previously looked "frozen")', () => {
		it('flashes the failure reason and resets the link once the poll stops on a non-connected state', async () => {
			const wrapper = mountWizard('signin');

			isPolling.value = true;
			status.value = { state: 'pending-auth', endpoints: [], authUrl: 'https://login.tailscale.com/a/abc123' };
			await nextTick();

			expect(wrapper.text()).toContain('https://login.tailscale.com/a/abc123');

			// useTailscaleLogin's own widened terminal check already stopped the poll; the
			// status landed on setup-required instead of connected (e.g. the control server
			// rejecting an already-approved auth path).
			isPolling.value = false;
			status.value = { state: 'setup-required', endpoints: [], message: 'Tailscale needs to sign in again.' };
			await nextTick();

			expect(fns.flashError).toHaveBeenCalledWith('Tailscale needs to sign in again.');
			expect(wrapper.text()).not.toContain('https://login.tailscale.com/a/abc123');
			expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessTailscalePlugin.wizard.buttons.getSignInLink');
			expect(shell(wrapper).props('nextVisible')).toBe(true);
		});

		it('falls back to a translated generic message when the status carries none', async () => {
			mountWizard('signin');

			isPolling.value = true;
			status.value = { state: 'pending-auth', endpoints: [], authUrl: 'https://login.tailscale.com/a/abc123' };
			await nextTick();

			isPolling.value = false;
			status.value = { state: 'disconnected', endpoints: [] };
			await nextTick();

			expect(fns.flashError).toHaveBeenCalledWith('remoteAccessTailscalePlugin.messages.loginFailed');
		});

		it('does not flash an error when the poll stops because the node reached connected', async () => {
			mountWizard('signin');

			isPolling.value = true;
			status.value = { state: 'pending-auth', endpoints: [], authUrl: 'https://login.tailscale.com/a/abc123' };
			await nextTick();

			isPolling.value = false;
			status.value = { state: 'connected', endpoints: [] };
			await nextTick();

			expect(fns.flashError).not.toHaveBeenCalled();
		});

		it('does not flash an error while still polling, or before any link was ever shown', async () => {
			mountWizard('signin');

			// Still polling — a transient non-connected read mid-poll is not a final answer.
			isPolling.value = true;
			status.value = { state: 'pending-auth', endpoints: [], authUrl: 'https://login.tailscale.com/a/abc123' };
			await nextTick();
			status.value = { state: 'setup-required', endpoints: [] };
			await nextTick();

			expect(fns.flashError).not.toHaveBeenCalled();
		});
	});

	it('ignores an interactive login result from a closed and reopened session', async () => {
		let resolveLogin!: (result: { state: string; authUrl: string; qr: string }) => void;
		fns.login.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveLogin = resolve;
				})
		);
		const wrapper = mountWizard('signin');
		shell(wrapper).vm.$emit('next');
		await wrapper.setProps({ visible: false });
		await wrapper.setProps({ visible: true });
		resolveLogin({ state: 'pending-auth', authUrl: 'https://login.tailscale.com/a/stale', qr: 'stale-qr' });
		await flushPromises();
		expect(wrapper.text()).not.toContain('https://login.tailscale.com/a/stale');
		expect(wrapper.find('img').exists()).toBe(false);
		expect(stepsProp(wrapper)).toBe(1);
	});

	it('keeps Sign in off on the advanced tab once the key is emptied again', async () => {
		const wrapper = mountWizard('signin');

		wrapper.findComponent({ name: 'ElTabs' }).vm.$emit('update:modelValue', 'advanced');
		wrapper.findComponent({ name: 'SecretInput' }).vm.$emit('update:model-value', 'tskey-auth-x');
		await nextTick();

		expect(shell(wrapper).props('canContinue')).toBe(true);

		// secret-input reports an emptied field as no value
		wrapper.findComponent({ name: 'SecretInput' }).vm.$emit('update:model-value', undefined);
		await nextTick();

		expect(shell(wrapper).props('canContinue')).toBe(false);

		shell(wrapper).vm.$emit('next');
		await flushPromises();

		expect(fns.login).not.toHaveBeenCalled();

		wrapper.unmount();
	});

	describe('auth-key login outcomes', () => {
		const submitKey = async (resultState: string) => {
			fns.login.mockImplementationOnce(async () => {
				isPolling.value = ['pending-auth', 'connecting', 'pending-approval'].includes(resultState);
				return { state: resultState };
			});
			const wrapper = mountWizard('signin');
			wrapper.findComponent({ name: 'ElTabs' }).vm.$emit('update:modelValue', 'advanced');
			wrapper.findComponent({ name: 'SecretInput' }).vm.$emit('update:model-value', 'synthetic-invalid-key');
			await nextTick();
			expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessTailscalePlugin.wizard.buttons.signIn');
			shell(wrapper).vm.$emit('next');
			await flushPromises();
			return wrapper;
		};

		it.each(['setup-required', 'disconnected', 'error', 'unavailable', 'stopped'])(
			'keeps failed %s sign-in on the sign-in step, clears the key and reports failure',
			async (state) => {
				const wrapper = await submitKey(state);
				expect(fns.login).toHaveBeenCalledWith('synthetic-invalid-key');
				expect(stepsProp(wrapper)).toBe(1);
				expect(wrapper.findComponent({ name: 'SecretInput' }).props('modelValue')).toBe('');
				expect(fns.flashError).toHaveBeenCalledWith('remoteAccessTailscalePlugin.messages.loginFailed');
				wrapper.unmount();
			}
		);

		it('advances immediately only after a connected response', async () => {
			const wrapper = await submitKey('connected');
			expect(stepsProp(wrapper)).toBe(2);
			expect(fns.flashError).not.toHaveBeenCalled();
			wrapper.unmount();
		});

		it.each(['connecting', 'pending-approval'])('waits for a %s response to become connected before advancing', async (state) => {
			const wrapper = await submitKey(state);
			expect(stepsProp(wrapper)).toBe(1);
			expect(fns.flashError).not.toHaveBeenCalled();
			status.value = { state: 'connected', endpoints: [] };
			isPolling.value = false;
			await nextTick();
			expect(stepsProp(wrapper)).toBe(2);
			expect(fns.flashError).not.toHaveBeenCalled();
			wrapper.unmount();
		});

		it.each(['connecting', 'pending-auth'])(
			'reports a late %s auth-key failure without an auth URL when polling stops after the terminal status arrives',
			async (state) => {
				const wrapper = await submitKey(state);
				status.value = { state: 'setup-required', endpoints: [], message: 'Sign-in was rejected.' };
				await nextTick();
				expect(fns.flashError).not.toHaveBeenCalled();
				isPolling.value = false;
				await nextTick();
				expect(stepsProp(wrapper)).toBe(1);
				expect(fns.flashError).toHaveBeenCalledExactlyOnceWith('Sign-in was rejected.');
				wrapper.unmount();
			}
		);

		it('does not report a keyed attempt from a previous wizard session', async () => {
			const wrapper = await submitKey('connecting');
			await wrapper.setProps({ visible: false });
			await wrapper.setProps({ visible: true });
			status.value = { state: 'setup-required', endpoints: [] };
			isPolling.value = false;
			await nextTick();
			expect(fns.flashError).not.toHaveBeenCalled();
			wrapper.unmount();
		});
	});

	it('ignores a keyed login result from a closed session and clears the key', async () => {
		let resolveLogin!: (result: { state: string }) => void;
		fns.login.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveLogin = resolve;
				})
		);
		const wrapper = mountWizard('signin');
		wrapper.findComponent({ name: 'ElTabs' }).vm.$emit('update:modelValue', 'advanced');
		wrapper.findComponent({ name: 'SecretInput' }).vm.$emit('update:model-value', 'private-key');
		await nextTick();
		shell(wrapper).vm.$emit('next');
		await wrapper.setProps({ visible: false });
		resolveLogin({ state: 'connected' });
		await flushPromises();
		expect(fns.login).toHaveBeenCalledWith('private-key');
		expect(wrapper.findComponent({ name: 'SecretInput' }).props('modelValue')).toBe('');
		expect(stepsProp(wrapper)).toBe(1);
	});

	it.each([null, { enabled: false, authentication: 'required', operation: null, availableActions: ['login'] }])(
		'disables sign-in before controls load or while disabled (%s)',
		(control) => {
			status.value = control ? { state: 'disconnected', endpoints: [], control } : null;
			const wrapper = mountWizard('signin');
			expect(shell(wrapper).props('canContinue')).toBe(false);
		}
	);

	it('gates sign-in on explicit available actions and operation ownership', async () => {
		status.value = {
			state: 'disconnected',
			endpoints: [],
			control: { enabled: true, authentication: 'required', operation: 'stopping', availableActions: [] },
		};
		const wrapper = mountWizard('signin');
		expect(shell(wrapper).props('canContinue')).toBe(false);
		await clickNext(wrapper);
		expect(fns.login).not.toHaveBeenCalled();
	});

	describe('login error messages', () => {
		it('surfaces the backend reason for a 409 (a sign-in is already in flight)', async () => {
			fns.login.mockRejectedValue(new RemoteAccessTailscaleApiException('A Tailscale sign-in is already in progress.', 409));
			const wrapper = mountWizard('signin');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('A Tailscale sign-in is already in progress.');
		});

		it('falls back to a translated generic message for an unexpected login error', async () => {
			fns.login.mockRejectedValue(new RemoteAccessTailscaleApiException('Internal error detail', 500));
			const wrapper = mountWizard('signin');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('remoteAccessTailscalePlugin.messages.loginFailed');
		});
	});

	it('does not jump ahead from setup just because the status happens to already be connected', async () => {
		// The connected-status watcher only fires the transition while sitting on the sign-in step -
		// a stray status update must not skip the setup step's own progress-driven transition.
		const wrapper = mountWizard('setup');

		status.value = { state: 'connected', endpoints: [] };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(0);
	});

	it('advances from options to done once the config form reports success', async () => {
		const wrapper = mountWizard('options');

		expect(stepsProp(wrapper)).toBe(2);

		// The form shows once its settings are read
		await flushPromises();

		await wrapper.findComponent({ name: 'TailscaleConfigForm' }).vm.$emit('update:remote-form-result', FormResult.OK);
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(3);
	});

	it('the skip button on options moves straight to done without waiting on the form', async () => {
		const wrapper = mountWizard('options');

		expect(shell(wrapper).props('skippable')).toBe(true);

		shell(wrapper).vm.$emit('skip');
		await nextTick();

		expect(stepsProp(wrapper)).toBe(3);
	});

	it('done lists the connected endpoints', () => {
		status.value = { state: 'connected', endpoints: [{ url: 'https://panel.example.ts.net', label: 'Tailscale (HTTPS)' }] };
		const wrapper = mountWizard('done');

		expect(wrapper.findComponent({ name: 'CopyField' }).props('value')).toBe('https://panel.example.ts.net');
		expect(wrapper.text()).toContain('Tailscale (HTTPS)');
	});

	it('closes from the done step', async () => {
		const wrapper = mountWizard('done');

		expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessTailscalePlugin.wizard.buttons.close');
		expect(shell(wrapper).props('cancellable')).toBe(false);

		await clickNext(wrapper);

		expect(wrapper.emitted('update:visible')).toEqual([[false]]);
	});

	it('resets back to the initial step and clears the sign-in link every time it reopens', async () => {
		const wrapper = mountWizard('signin');

		status.value = { state: 'connected', endpoints: [] };
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(2);

		await wrapper.setProps({ visible: false });
		await wrapper.setProps({ visible: true });

		expect(stepsProp(wrapper)).toBe(1);
		expect(fns.stopPolling).toHaveBeenCalled();
	});

	it('stops polling when the wizard is closed', async () => {
		const wrapper = mountWizard('signin');

		await wrapper.setProps({ visible: false });

		expect(fns.stopPolling).toHaveBeenCalled();
	});

	it('also stops the setup poll when the wizard is closed', async () => {
		const wrapper = mountWizard('setup');

		await wrapper.setProps({ visible: false });

		expect(fns.stopSetupPolling).toHaveBeenCalled();
	});

	it('also stops the setup poll when the wizard unmounts', () => {
		const wrapper = mountWizard('setup');

		wrapper.unmount();

		expect(fns.stopSetupPolling).toHaveBeenCalled();
	});

	describe('D12: privileged setup availability', () => {
		it('offers the Set up button plus a "Run it yourself" disclosure when privileged setup is available and a remedy exists', () => {
			privilegedSetup.value = { available: true, reason: null };
			requirements.value = [
				{
					code: 'daemon-active',
					satisfied: false,
					message: 'tailscaled is not active.',
					remedy: { commands: ['sudo systemctl enable --now tailscaled'], note: null },
				},
			];
			const wrapper = mountWizard('setup');

			expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessTailscalePlugin.wizard.buttons.startSetup');
			expect(shell(wrapper).props('nextVisible')).toBe(true);
			expect(wrapper.findComponent({ name: 'ElCollapse' }).exists()).toBe(true);
			expect(wrapper.text()).toContain('sudo systemctl enable --now tailscaled');
		});

		it('does not render the disclosure when privileged setup is available and there is nothing unsatisfied', () => {
			privilegedSetup.value = { available: true, reason: null };
			requirements.value = [{ code: 'binary-installed', satisfied: true, message: 'Tailscale is installed.', remedy: null }];
			const wrapper = mountWizard('setup');

			expect(wrapper.findComponent({ name: 'ElCollapse' }).exists()).toBe(false);
		});

		it('replaces the Set up button with the reason, an ordered command block and a Re-check button when unavailable', () => {
			privilegedSetup.value = { available: false, reason: 'Privileged jobs are currently unavailable on this installation.' };
			requirements.value = [
				{ code: 'daemon-active', satisfied: false, message: 'x', remedy: { commands: ['sudo systemctl enable --now tailscaled'], note: null } },
				{ code: 'operator-granted', satisfied: false, message: 'x', remedy: { commands: ['sudo tailscale set --operator=smart-panel'], note: null } },
			];
			const wrapper = mountWizard('setup');

			expect(shell(wrapper).props('nextVisible')).toBe(false);
			const reasonAlert = wrapper
				.findAllComponents({ name: 'ElAlert' })
				.find((alert) => alert.props('title') === 'Privileged jobs are currently unavailable on this installation.');
			expect(reasonAlert).toBeTruthy();
			expect(wrapper.text()).toContain('sudo systemctl enable --now tailscaled');
			expect(wrapper.text()).toContain('sudo tailscale set --operator=smart-panel');
			expect(wrapper.text()).toContain('remoteAccessTailscalePlugin.wizard.buttons.recheck');
		});

		it('shows only the note, with no empty command block, when the sole unsatisfied requirement has no exact command', () => {
			privilegedSetup.value = { available: false, reason: 'Unsupported platform.' };
			requirements.value = [
				{ code: 'platform-supported', satisfied: false, message: 'x', remedy: { commands: [], note: 'https://tailscale.com/download' } },
			];
			const wrapper = mountWizard('setup');

			expect(wrapper.text()).toContain('https://tailscale.com/download');
			expect(wrapper.find('pre').exists()).toBe(false);
		});

		it('the Re-check button refetches status', async () => {
			privilegedSetup.value = { available: false, reason: 'Unavailable.' };
			const wrapper = mountWizard('setup');
			fns.fetchStatus.mockClear();

			const recheckButton = wrapper.findAllComponents({ name: 'ElButton' }).find((button) => button.text().includes('recheck'));
			await recheckButton?.vm.$emit('click');
			await flushPromises();

			expect(fns.fetchStatus).toHaveBeenCalled();
		});

		it('copies the concatenated remedy commands to the clipboard', async () => {
			privilegedSetup.value = { available: false, reason: 'Unavailable.' };
			requirements.value = [
				{ code: 'daemon-active', satisfied: false, message: 'x', remedy: { commands: ['sudo systemctl enable --now tailscaled'], note: null } },
			];
			const wrapper = mountWizard('setup');

			const copyButton = wrapper
				.findAllComponents({ name: 'ElButton' })
				.find((button) => button.text().includes('remoteAccessTailscalePlugin.wizard.buttons.copy'));
			await copyButton?.vm.$emit('click');
			await flushPromises();

			expect(fns.copy).toHaveBeenCalledWith('sudo systemctl enable --now tailscaled');
			expect(fns.flashSuccess).toHaveBeenCalledWith('remoteAccessTailscalePlugin.messages.commandCopied');
		});
	});

	describe('resuming setup progress from a fresh GET /status read (D6/RA-22)', () => {
		it('shows the running spinner from the polled status even though no websocket progress event has arrived', async () => {
			// Simulates a page reload: `progress` (the websocket-driven ref) is still null, but the
			// very first `GET /status` this page made already reports a running job.
			setup.value = { state: 'running', step: 'install-package', message: null };
			const wrapper = mountWizard('setup');
			await flushPromises();

			expect(wrapper.text()).toContain('install-package');
		});

		it('advances to sign-in once the polled status alone reaches complete', async () => {
			const wrapper = mountWizard('setup');

			setup.value = { state: 'complete', step: null, message: null };
			await flushPromises();

			expect(stepsProp(wrapper)).toBe(1);
			expect(fns.fetchStatus).toHaveBeenCalled();
		});

		it('advances to sign-in when the poll reports complete even though the last websocket event is stale at running (a missed final tick must not strand the spinner)', async () => {
			const wrapper = mountWizard('setup');

			progress.value = { state: 'running', step: 'install-package' };
			await flushPromises();

			expect(stepsProp(wrapper)).toBe(0);

			setup.value = { state: 'complete', step: null, message: null };
			await flushPromises();

			expect(stepsProp(wrapper)).toBe(1);
		});
	});

	describe('action error hints (D13)', () => {
		it('shows the operator-not-granted hint after a Set up failure carrying that error code', async () => {
			const error = new RemoteAccessTailscaleApiException('The smart-panel operator has not been granted.', 409, null, 'operator-not-granted');
			fns.install.mockRejectedValue(error);
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(findHintAlert(wrapper, 'remoteAccessTailscalePlugin.errors.operatorNotGranted')).toBeTruthy();
		});

		it('shows the privileged-worker-unavailable hint after a Set up failure carrying that error code', async () => {
			const error = new RemoteAccessTailscaleApiException('Privileged jobs are currently unavailable.', 422, null, 'privileged-worker-unavailable');
			fns.install.mockRejectedValue(error);
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(findHintAlert(wrapper, 'remoteAccessTailscalePlugin.errors.privilegedWorkerUnavailable')).toBeTruthy();
		});

		it('shows the platform-unsupported hint after a Set up failure carrying that error code', async () => {
			const error = new RemoteAccessTailscaleApiException('Tailscale setup is unavailable on this platform.', 422, null, 'platform-unsupported');
			fns.install.mockRejectedValue(error);
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(findHintAlert(wrapper, 'remoteAccessTailscalePlugin.errors.platformUnsupported')).toBeTruthy();
		});

		it('shows no hint for an unrecognised or absent error code', async () => {
			fns.install.mockRejectedValue(new RemoteAccessTailscaleApiException('Internal error detail', 500));
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(findAnyHintAlert(wrapper)).toBeUndefined();
		});

		it('shows the not-signed-in hint after a Sign in failure carrying that error code', async () => {
			const error = new RemoteAccessTailscaleApiException('This node is not signed in.', 409, null, 'not-signed-in');
			fns.login.mockRejectedValue(error);
			const wrapper = mountWizard('signin');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(findHintAlert(wrapper, 'remoteAccessTailscalePlugin.errors.notSignedIn')).toBeTruthy();
		});

		it('clears a stale error hint once the dialog reopens', async () => {
			const error = new RemoteAccessTailscaleApiException('x', 409, null, 'daemon-not-active');
			fns.install.mockRejectedValue(error);
			const wrapper = mountWizard('setup');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();
			expect(findHintAlert(wrapper, 'remoteAccessTailscalePlugin.errors.daemonNotActive')).toBeTruthy();

			await wrapper.setProps({ visible: false });
			await wrapper.setProps({ visible: true });

			expect(findAnyHintAlert(wrapper)).toBeUndefined();
		});
	});
});
