import { computed, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, shallowMount } from '@vue/test-utils';

import { FormResult } from '../../../modules/config';
import { RemoteAccessCloudflareTunnelApiException } from '../remote-access-cloudflare-tunnel.exceptions';

import CloudflareTunnelSetupWizard from './cloudflare-tunnel-setup-wizard.vue';

enableAutoUnmount(afterEach);

// Only the mock functions themselves are hoisted (vi.mock factories need them, and vi.fn() does
// not depend on any import) - mirrors `tailscale-setup-wizard.spec.ts`.
const fns = vi.hoisted(() => ({
	fetchStatus: vi.fn(),
	install: vi.fn(),
	stopSetupPolling: vi.fn(),
	startSetupPolling: vi.fn(),
	fetchConfigPlugin: vi.fn(),
	flashError: vi.fn(),
	flashSuccess: vi.fn(),
	copy: vi.fn(),
}));

const status = ref<{ state: string; endpoints: { url: string; label: string; https: boolean }[]; message?: string } | null>(null);
const requirements = ref<{ code: string; satisfied: boolean; message: string; remedy: { commands: string[]; note: string | null } | null }[]>([]);
const setup = ref<{ state: string; step: string | null; message: string | null } | null>(null);
const privilegedSetup = ref<{ available: boolean; reason: string | null } | null>({ available: true, reason: null });
const progress = ref<{ state: string; step?: string; message?: string } | null>(null);
const isInstalling = ref(false);
const configPlugin = ref<{ type: string; enabled: boolean } | null>({ type: 'remote-access-cloudflare-tunnel-plugin', enabled: false });

vi.mock('qrcode', () => ({
	default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,QR') },
}));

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
	useCloudflareTunnelStatus: () => ({
		status,
		requirements,
		setup,
		privilegedSetup,
		isLoading: ref(false),
		isResetting: ref(false),
		fetchStatus: fns.fetchStatus,
		refreshStatus: fns.fetchStatus,
		reset: vi.fn(),
	}),
	useCloudflareTunnelSetup: () => ({
		progress: computed(() => {
			if (setup.value && setup.value.state !== 'running') return setup.value;
			return progress.value ?? setup.value;
		}),
		isInstalling,
		install: fns.install,
		stopPolling: fns.stopSetupPolling,
		startPolling: fns.startSetupPolling,
	}),
}));

const mountWizard = (initialStep: 'install' | 'config' | 'done' = 'install') =>
	shallowMount(CloudflareTunnelSetupWizard, {
		props: { visible: true, initialStep },
		global: {
			// @vue/test-utils defaults auto-stubbed children to an empty slot, so a translated
			// button/alert label written as slot content (not a prop) would never reach
			// wrapper.text() otherwise - mirrors `tailscale-setup-wizard.spec.ts`.
			renderStubDefaultSlot: true,
			stubs: {
				ElDialog: { name: 'ElDialog', template: '<div><slot /></div>' },
			},
		},
	});

const shell = (wrapper: ReturnType<typeof mountWizard>) => wrapper.findComponent({ name: 'WizardShell' });

const stepsProp = (wrapper: ReturnType<typeof mountWizard>): number =>
	['install', 'config', 'done'].indexOf(shell(wrapper).props('current') as string);

// The footer's Next runs each step's own action
const clickNext = async (wrapper: ReturnType<typeof mountWizard>): Promise<void> => {
	shell(wrapper).vm.$emit('next');
	await flushPromises();
};

const findHintAlert = (wrapper: ReturnType<typeof mountWizard>, title: string) =>
	wrapper.findAllComponents({ name: 'ElAlert' }).find((alert) => alert.props('title') === title);

describe('CloudflareTunnelSetupWizard', () => {
	beforeEach(() => {
		status.value = null;
		requirements.value = ['platform-supported', 'binary-installed', 'version-supported'].map((code) => ({
			code,
			satisfied: true,
			message: code,
			remedy: null,
		}));
		setup.value = null;
		privilegedSetup.value = { available: true, reason: null };
		progress.value = null;
		isInstalling.value = false;
		configPlugin.value = { type: 'remote-access-cloudflare-tunnel-plugin', enabled: false };
		fns.fetchStatus.mockReset().mockResolvedValue(undefined);
		fns.install.mockReset().mockResolvedValue('job-123');
		fns.stopSetupPolling.mockReset();
		fns.fetchConfigPlugin.mockReset().mockResolvedValue(undefined);
		fns.flashError.mockReset();
		fns.flashSuccess.mockReset();
		fns.copy.mockReset().mockResolvedValue(true);
	});

	it.each([false, true])('ignores a delayed completion-read failure after closing the wizard (reopened: %s)', async (reopened) => {
		const wrapper = mountWizard('install');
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
		const wrapper = mountWizard('install');
		await flushPromises();
		fns.fetchStatus.mockRejectedValueOnce(new Error('current status failure'));
		progress.value = { state: 'complete' };
		await flushPromises();
		expect(fns.flashError).toHaveBeenCalledWith('remoteAccessCloudflareTunnelPlugin.messages.requestError');
		wrapper.unmount();
	});

	it('opens on the step the card decided (install)', () => {
		const wrapper = mountWizard('install');

		expect(stepsProp(wrapper)).toBe(0);
		expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessCloudflareTunnelPlugin.wizard.buttons.startSetup');
		expect(shell(wrapper).props('nextVisible')).toBe(true);
	});

	it('opens directly on the config step when the card already knows install is done (the "Configure" action)', async () => {
		const wrapper = mountWizard('config');

		expect(stepsProp(wrapper)).toBe(1);
		expect(fns.fetchConfigPlugin).toHaveBeenCalled();

		await flushPromises();

		expect(wrapper.findComponent({ name: 'CloudflareTunnelConfigForm' }).exists()).toBe(true);
	});

	it('keeps a cached copy out of the form until the read succeeds, on the first read and on Retry', async () => {
		let finish: () => void = () => {};
		const pending = () => new Promise<void>((resolve) => (finish = resolve));

		fns.fetchConfigPlugin.mockImplementationOnce(pending);

		const wrapper = mountWizard('config');

		await flushPromises();

		// The cached settings are there, but the read has not answered yet
		expect(configPlugin.value).not.toBeNull();
		expect(wrapper.findComponent({ name: 'CloudflareTunnelConfigForm' }).exists()).toBe(false);
		expect(shell(wrapper).props('canContinue')).toBe(false);

		finish();
		await flushPromises();

		expect(wrapper.findComponent({ name: 'CloudflareTunnelConfigForm' }).exists()).toBe(true);

		wrapper.unmount();

		fns.fetchConfigPlugin.mockRejectedValueOnce(new Error('offline')).mockImplementationOnce(pending);

		// A read that fails, then a Retry still on its way: neither puts the cached copy in the form
		const retried = mountWizard('config');

		await flushPromises();

		retried
			.findAllComponents({ name: 'ElButton' })
			.find((button) => button.text().includes('wizard.buttons.retry'))!
			.vm.$emit('click');
		await flushPromises();

		expect(retried.find('[data-test-id="wizard-config-read-failed"]').exists()).toBe(false);
		expect(retried.findComponent({ name: 'CloudflareTunnelConfigForm' }).exists()).toBe(false);
		expect(shell(retried).props('canContinue')).toBe(false);

		finish();
		await flushPromises();

		expect(retried.findComponent({ name: 'CloudflareTunnelConfigForm' }).exists()).toBe(true);
		expect(shell(retried).props('canContinue')).toBe(true);
	});

	it('blocks the step with a Retry when the settings cannot be read, and shows the form once they can', async () => {
		fns.fetchConfigPlugin.mockRejectedValueOnce(new Error('offline'));

		const wrapper = mountWizard('config');

		await flushPromises();

		const failed = wrapper.find('[data-test-id="wizard-config-read-failed"]');

		expect(failed.exists()).toBe(true);
		expect(wrapper.findComponent({ name: 'CloudflareTunnelConfigForm' }).exists()).toBe(false);
		expect(shell(wrapper).props('canContinue')).toBe(false);

		// Shallow-mounted: the stubbed button is clicked through its component
		wrapper
			.findAllComponents({ name: 'ElButton' })
			.find((button) => button.text().includes('wizard.buttons.retry'))!
			.vm.$emit('click');
		await flushPromises();

		expect(fns.fetchConfigPlugin).toHaveBeenCalledTimes(2);
		expect(wrapper.find('[data-test-id="wizard-config-read-failed"]').exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'CloudflareTunnelConfigForm' }).exists()).toBe(true);
		expect(shell(wrapper).props('canContinue')).toBe(true);
		expect(configPlugin.value?.enabled).toBe(true);
	});

	it('forces the config it binds to as enabled once loaded, so a plain save enables the tunnel', async () => {
		configPlugin.value = { type: 'remote-access-cloudflare-tunnel-plugin', enabled: false };
		mountWizard('config');

		await flushPromises();

		expect(configPlugin.value?.enabled).toBe(true);
	});

	it('advances from install to config once the install job completes', async () => {
		const wrapper = mountWizard('install');

		expect(stepsProp(wrapper)).toBe(0);

		progress.value = { state: 'complete' };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(1);
		expect(fns.fetchStatus).toHaveBeenCalled();
	});

	it('does not advance past install while the install job is still running', async () => {
		const wrapper = mountWizard('install');

		progress.value = { state: 'running', step: 'install-package' };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(0);
	});

	it('does not advance when the install job fails', async () => {
		const wrapper = mountWizard('install');

		progress.value = { state: 'failed', message: 'apt-get failed' };
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(0);
		const errorAlert = wrapper.findAllComponents({ name: 'ElAlert' }).find((alert) => alert.props('type') === 'error');
		expect(errorAlert?.props('title')).toBe('apt-get failed');
	});

	it.each(['platform-supported', 'binary-installed', 'version-supported', 'missing'])(
		'does not advance after completion with an unmet install prerequisite (%s)',
		async (code) => {
			if (code === 'missing') requirements.value = [];
			else requirements.value = requirements.value.map((requirement) => ({ ...requirement, satisfied: requirement.code !== code }));
			const wrapper = mountWizard();
			progress.value = { state: 'complete' };
			await flushPromises();
			expect(stepsProp(wrapper)).toBe(0);
			wrapper.unmount();
		}
	);

	it.each(['running', 'failed', 'timeout'])('does not advance automatically with ready prerequisites and a %s job', async (state) => {
		const wrapper = mountWizard();
		progress.value = { state };
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(0);
		wrapper.unmount();
	});

	it('allows a manual recheck to recover after an earlier failed installation', async () => {
		privilegedSetup.value = { available: false, reason: 'Unavailable' };
		progress.value = { state: 'failed' };
		const wrapper = mountWizard();
		await flushPromises();
		wrapper
			.findAllComponents({ name: 'ElButton' })
			.find((button) => button.text().includes('recheck'))!
			.vm.$emit('click');
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(1);
		expect(fns.install).not.toHaveBeenCalled();
		wrapper.unmount();
	});

	it.each([false, true])('ignores a delayed manual recheck after closing (reopened: %s)', async (reopened) => {
		privilegedSetup.value = { available: false, reason: 'Unavailable' };
		const wrapper = mountWizard();
		await flushPromises();
		let finishRead!: () => void;
		fns.fetchStatus.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finishRead = resolve;
				})
		);
		wrapper
			.findAllComponents({ name: 'ElButton' })
			.find((button) => button.text().includes('recheck'))!
			.vm.$emit('click');
		await flushPromises();
		await wrapper.setProps({ visible: false });
		if (reopened) await wrapper.setProps({ visible: true });
		finishRead();
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(0);
		expect(fns.flashError).not.toHaveBeenCalled();
		wrapper.unmount();
	});

	it('keeps a failed manual refresh on install and permits a successful retry', async () => {
		privilegedSetup.value = { available: false, reason: 'Unavailable' };
		const wrapper = mountWizard();
		await flushPromises();
		fns.fetchStatus.mockRejectedValueOnce(new Error('offline'));
		const recheck = () =>
			wrapper
				.findAllComponents({ name: 'ElButton' })
				.find((button) => button.text().includes('recheck'))!
				.vm.$emit('click');
		recheck();
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(0);
		expect(fns.flashError).toHaveBeenCalledTimes(1);
		recheck();
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(1);
		wrapper.unmount();
	});

	it('blocks manual recheck and a duplicate install while the accepted job is running', async () => {
		privilegedSetup.value = { available: false, reason: 'Unavailable' };
		progress.value = { state: 'running' };
		const wrapper = mountWizard();
		await flushPromises();
		fns.fetchStatus.mockClear();
		const button = wrapper.findAllComponents({ name: 'ElButton' }).find((item) => item.text().includes('recheck'))!;
		expect(button.props('disabled')).toBe(true);
		button.vm.$emit('click');
		await flushPromises();
		expect(fns.fetchStatus).not.toHaveBeenCalled();
		await wrapper.setProps({ visible: false });
		privilegedSetup.value = { available: true, reason: null };
		await wrapper.setProps({ visible: true });
		shell(wrapper).vm.$emit('next');
		await flushPromises();
		expect(fns.install).not.toHaveBeenCalled();
		expect(stepsProp(wrapper)).toBe(0);
		wrapper.unmount();
	});

	it('reconciles completion arriving before the install request settles', async () => {
		const wrapper = mountWizard();
		await flushPromises();
		fns.fetchStatus.mockClear();
		isInstalling.value = true;
		progress.value = { state: 'complete' };
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(0);
		expect(fns.fetchStatus).not.toHaveBeenCalled();
		isInstalling.value = false;
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(1);
		expect(fns.fetchStatus).toHaveBeenCalledTimes(1);
		wrapper.unmount();
	});

	it('keeps a new session recheck busy when the previous session read settles', async () => {
		privilegedSetup.value = { available: false, reason: 'Unavailable' };
		const wrapper = mountWizard();
		await flushPromises();
		let finishOld!: () => void;
		let finishNew!: () => void;
		fns.fetchStatus.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finishOld = resolve;
				})
		);
		const recheckButton = () => wrapper.findAllComponents({ name: 'ElButton' }).find((button) => button.text().includes('recheck'))!;
		recheckButton().vm.$emit('click');
		await flushPromises();
		await wrapper.setProps({ visible: false });
		await wrapper.setProps({ visible: true });
		await flushPromises();
		fns.fetchStatus.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finishNew = resolve;
				})
		);
		recheckButton().vm.$emit('click');
		await flushPromises();
		finishOld();
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(0);
		expect(recheckButton().props('loading')).toBe(true);
		finishNew();
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(1);
		wrapper.unmount();
	});

	it('can reconcile a reopened session while its previous completion read is pending', async () => {
		const wrapper = mountWizard();
		await flushPromises();
		let finishOld!: () => void;
		fns.fetchStatus.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					finishOld = resolve;
				})
		);
		progress.value = { state: 'complete' };
		await flushPromises();
		await wrapper.setProps({ visible: false });
		await wrapper.setProps({ visible: true });
		requirements.value = [...requirements.value];
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(1);
		finishOld();
		await flushPromises();
		expect(stepsProp(wrapper)).toBe(1);
		wrapper.unmount();
	});

	it('delegates accepted-install reconciliation to the setup composable', async () => {
		const wrapper = mountWizard('install');

		fns.fetchStatus.mockClear();

		await shell(wrapper).vm.$emit('next');
		await flushPromises();

		expect(fns.install).toHaveBeenCalled();
		expect(fns.fetchStatus).not.toHaveBeenCalled();
	});

	describe('install error messages', () => {
		it('surfaces the backend reason for a 422 (permanently unsupported platform)', async () => {
			fns.install.mockRejectedValue(new RemoteAccessCloudflareTunnelApiException('Cloudflare Tunnel setup is unavailable on this platform.', 422));
			const wrapper = mountWizard('install');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('Cloudflare Tunnel setup is unavailable on this platform.');
		});

		it('falls back to a translated generic message for an unexpected install error', async () => {
			fns.install.mockRejectedValue(new RemoteAccessCloudflareTunnelApiException('Internal error detail', 500));
			const wrapper = mountWizard('install');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('remoteAccessCloudflareTunnelPlugin.messages.setupFailed');
		});

		it('falls back to a translated generic message for a non-API error', async () => {
			fns.install.mockRejectedValue(new Error('network blip'));
			const wrapper = mountWizard('install');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(fns.flashError).toHaveBeenCalledWith('remoteAccessCloudflareTunnelPlugin.messages.setupFailed');
		});
	});

	it('advances from config to done once the config form reports success', async () => {
		const wrapper = mountWizard('config');
		expect(stepsProp(wrapper)).toBe(1);

		// The form shows once its settings are read
		await flushPromises();

		await wrapper.findComponent({ name: 'CloudflareTunnelConfigForm' }).vm.$emit('update:remote-form-result', FormResult.OK);
		await flushPromises();

		expect(stepsProp(wrapper)).toBe(2);
	});

	it('done shows the public https endpoint URL with a QR code and the Cloudflare Access recommendation', async () => {
		status.value = { state: 'connected', endpoints: [{ url: 'https://panel.example.com', label: 'Cloudflare Tunnel', https: true }] };
		const wrapper = mountWizard('done');
		await flushPromises();

		expect(wrapper.findComponent({ name: 'CopyField' }).props('value')).toBe('https://panel.example.com');
		// The ElAlert title is a prop, not slot content - it never reaches wrapper.text() even with
		// renderStubDefaultSlot (same note as the Tailscale wizard's own error-hint alerts).
		expect(findHintAlert(wrapper, 'remoteAccessCloudflareTunnelPlugin.wizard.accessRecommendation')).toBeTruthy();
		expect(wrapper.find('img').attributes('src')).toBe('data:image/png;base64,QR');
	});

	it('closes from the done step', async () => {
		const wrapper = mountWizard('done');
		await flushPromises();

		expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessCloudflareTunnelPlugin.wizard.buttons.close');
		expect(shell(wrapper).props('cancellable')).toBe(false);

		await clickNext(wrapper);

		expect(wrapper.emitted('update:visible')).toEqual([[false]]);
	});

	it('resets back to the initial step every time it reopens', async () => {
		const wrapper = mountWizard('config');

		await wrapper.setProps({ visible: false });
		await wrapper.setProps({ visible: true });

		expect(stepsProp(wrapper)).toBe(1);
	});

	it('stops the setup poll when the wizard is closed', async () => {
		const wrapper = mountWizard('install');

		await wrapper.setProps({ visible: false });

		expect(fns.stopSetupPolling).toHaveBeenCalled();
	});

	it('stops the setup poll when the wizard unmounts', () => {
		const wrapper = mountWizard('install');

		wrapper.unmount();

		expect(fns.stopSetupPolling).toHaveBeenCalled();
	});

	describe('D12: privileged setup availability', () => {
		it('offers the Set up button plus a "Run it yourself" disclosure when privileged setup is available and a remedy exists', () => {
			privilegedSetup.value = { available: true, reason: null };
			requirements.value = [
				{
					code: 'binary-installed',
					satisfied: false,
					message: 'cloudflared is not installed.',
					remedy: { commands: ['sudo apt-get install -y cloudflared'], note: null },
				},
			];
			const wrapper = mountWizard('install');

			expect(shell(wrapper).props('nextLabel')).toBe('remoteAccessCloudflareTunnelPlugin.wizard.buttons.startSetup');
			expect(shell(wrapper).props('nextVisible')).toBe(true);
			expect(wrapper.findComponent({ name: 'ElCollapse' }).exists()).toBe(true);
			expect(wrapper.text()).toContain('sudo apt-get install -y cloudflared');
		});

		it('replaces the Set up button with the reason, an ordered command block and a Re-check button when unavailable', () => {
			privilegedSetup.value = { available: false, reason: 'Privileged jobs are currently unavailable on this installation.' };
			requirements.value = [
				{
					code: 'binary-installed',
					satisfied: false,
					message: 'x',
					remedy: { commands: ['sudo apt-get install -y cloudflared'], note: null },
				},
			];
			const wrapper = mountWizard('install');

			expect(shell(wrapper).props('nextVisible')).toBe(false);
			const reasonAlert = wrapper
				.findAllComponents({ name: 'ElAlert' })
				.find((alert) => alert.props('title') === 'Privileged jobs are currently unavailable on this installation.');
			expect(reasonAlert).toBeTruthy();
			expect(wrapper.text()).toContain('sudo apt-get install -y cloudflared');
			expect(wrapper.text()).toContain('remoteAccessCloudflareTunnelPlugin.wizard.buttons.recheck');
		});

		it('shows only the note, with no empty command block, when the sole unsatisfied requirement has no exact command', () => {
			privilegedSetup.value = { available: false, reason: 'Unsupported platform.' };
			requirements.value = [
				{ code: 'platform-supported', satisfied: false, message: 'x', remedy: { commands: [], note: 'https://pkg.cloudflare.com/index.html' } },
			];
			const wrapper = mountWizard('install');

			expect(wrapper.text()).toContain('https://pkg.cloudflare.com/index.html');
			expect(wrapper.find('pre').exists()).toBe(false);
		});

		it('the Re-check button refetches status', async () => {
			privilegedSetup.value = { available: false, reason: 'Unavailable.' };
			const wrapper = mountWizard('install');
			fns.fetchStatus.mockClear();

			const recheckButton = wrapper.findAllComponents({ name: 'ElButton' }).find((button) => button.text().includes('recheck'));
			await recheckButton?.vm.$emit('click');
			await flushPromises();

			expect(fns.fetchStatus).toHaveBeenCalled();
		});

		it('copies the concatenated remedy commands to the clipboard', async () => {
			privilegedSetup.value = { available: false, reason: 'Unavailable.' };
			requirements.value = [
				{ code: 'binary-installed', satisfied: false, message: 'x', remedy: { commands: ['sudo apt-get install -y cloudflared'], note: null } },
			];
			const wrapper = mountWizard('install');

			const copyButton = wrapper
				.findAllComponents({ name: 'ElButton' })
				.find((button) => button.text().includes('remoteAccessCloudflareTunnelPlugin.wizard.buttons.copy'));
			await copyButton?.vm.$emit('click');
			await flushPromises();

			expect(fns.copy).toHaveBeenCalledWith('sudo apt-get install -y cloudflared');
			expect(fns.flashSuccess).toHaveBeenCalledWith('remoteAccessCloudflareTunnelPlugin.messages.commandCopied');
		});
	});

	describe('resuming setup progress from a fresh GET /status read (D6)', () => {
		it('shows the running spinner from the polled status even though no websocket progress event has arrived', async () => {
			setup.value = { state: 'running', step: 'install-package', message: null };
			const wrapper = mountWizard('install');
			await flushPromises();

			expect(wrapper.text()).toContain('install-package');
		});

		it('advances to config once the polled status alone reaches complete', async () => {
			const wrapper = mountWizard('install');

			setup.value = { state: 'complete', step: null, message: null };
			await flushPromises();

			expect(stepsProp(wrapper)).toBe(1);
			expect(fns.fetchStatus).toHaveBeenCalled();
		});
	});

	describe('action error hints (D13)', () => {
		it('shows the privileged-worker-unavailable hint after a Set up failure carrying that error code', async () => {
			const error = new RemoteAccessCloudflareTunnelApiException(
				'Privileged jobs are currently unavailable.',
				422,
				null,
				'privileged-worker-unavailable'
			);
			fns.install.mockRejectedValue(error);
			const wrapper = mountWizard('install');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(findHintAlert(wrapper, 'remoteAccessCloudflareTunnelPlugin.errors.privilegedWorkerUnavailable')).toBeTruthy();
		});

		it('shows the platform-unsupported hint after a Set up failure carrying that error code', async () => {
			const error = new RemoteAccessCloudflareTunnelApiException(
				'Cloudflare Tunnel setup is unavailable on this platform.',
				422,
				null,
				'platform-unsupported'
			);
			fns.install.mockRejectedValue(error);
			const wrapper = mountWizard('install');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();

			expect(findHintAlert(wrapper, 'remoteAccessCloudflareTunnelPlugin.errors.platformUnsupported')).toBeTruthy();
		});

		it('clears a stale error hint once the dialog reopens', async () => {
			const error = new RemoteAccessCloudflareTunnelApiException('x', 422, null, 'platform-unsupported');
			fns.install.mockRejectedValue(error);
			const wrapper = mountWizard('install');

			await shell(wrapper).vm.$emit('next');
			await flushPromises();
			expect(findHintAlert(wrapper, 'remoteAccessCloudflareTunnelPlugin.errors.platformUnsupported')).toBeTruthy();

			await wrapper.setProps({ visible: false });
			await wrapper.setProps({ visible: true });

			expect(
				wrapper
					.findAllComponents({ name: 'ElAlert' })
					.find((alert) => typeof alert.props('title') === 'string' && alert.props('title').startsWith('remoteAccessCloudflareTunnelPlugin.errors.'))
			).toBeUndefined();
		});
	});
});
