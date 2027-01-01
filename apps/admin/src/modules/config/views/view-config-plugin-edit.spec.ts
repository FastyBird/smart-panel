import { computed, defineComponent, h, reactive, ref, watch } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { ExtensionsModuleServiceState } from '../../../openapi.constants';
import { FormResult, RouteNames } from '../config.constants';

import ViewConfigPluginEdit from './view-config-plugin-edit.vue';

enableAutoUnmount(afterEach);

const { push, phone, confirmDiscard, fetchConfigPlugin, leaveGuards, updateGuards } = vi.hoisted(() => ({
	leaveGuards: [] as (() => Promise<boolean>)[],
	updateGuards: [] as ((to: { params: Record<string, string> }, from: { params: Record<string, string> }) => Promise<boolean> | boolean)[],
	push: vi.fn(),
	phone: { value: false },
	confirmDiscard: vi.fn(),
	fetchConfigPlugin: vi.fn(),
}));

const config = reactive<{ type: string; enabled: boolean; webhookUrl: string }>({ type: 'notifications-slack', enabled: false, webhookUrl: '' });
const services = ref<{ extensionType: string; state: ExtensionsModuleServiceState; healthy?: boolean }[]>([]);
const hasForm = ref<boolean>(true);
// Whether a save stays under way instead of being answered at once
const slowSave = ref<boolean>(false);
// What the form held when the host asked it to save
const submitted: Record<string, unknown>[] = [];

// A plugin form as the slot contract has it: fields only, the host saves. It reports a change and answers a submit
const PluginForm = defineComponent({
	name: 'PluginForm',
	props: { config: { type: Object, required: true }, remoteFormSubmit: Boolean },
	emits: ['update:remote-form-submit', 'update:remote-form-result', 'update:remote-form-changed'],
	setup(props, { emit }) {
		const initial = JSON.stringify(props.config);

		watch(
			() => JSON.stringify(props.config),
			(now) => emit('update:remote-form-changed', now !== initial)
		);

		watch(
			() => props.remoteFormSubmit,
			(submit) => {
				if (submit) {
					submitted.push({ ...props.config });
					emit('update:remote-form-submit', false);
					emit('update:remote-form-result', slowSave.value ? FormResult.WORKING : FormResult.OK);
				}
			}
		);

		return () => h('div', { 'data-test-id': 'plugin-form' });
	},
});

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({ meta: {} }),
}));

vi.mock('vue-router', async (importOriginal) => ({
	...(await importOriginal<typeof import('vue-router')>()),
	useRouter: () => ({ push, resolve: () => ({}) }),
	onBeforeRouteLeave: (guard: () => Promise<boolean>) => leaveGuards.push(guard),
	onBeforeRouteUpdate: (guard: (typeof updateGuards)[number]) => updateGuards.push(guard),
}));

vi.mock('../../../common', async () => {
	const { computed } = await import('vue');
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		ViewHeader: { name: 'ViewHeader', props: ['title', 'primary'], template: '<h1 data-test-id="view-header">{{ title }}</h1>' },
		injectStoresManager: () => ({ getStore: () => ({ findByType: () => ({ version: '1.4.0' }) }) }),
		useSizeClass: () => ({ isPhone: computed(() => phone.value) }),
	};
});

vi.mock('../composables/useConfigPlugin', () => ({
	useConfigPlugin: () => ({ configPlugin: computed(() => config), fetchConfigPlugin }),
}));

vi.mock('../composables/usePlugin', () => ({
	usePlugin: () => ({
		plugin: computed(() => ({ type: 'notifications-slack', name: 'Slack' })),
		element: computed(() => (hasForm.value ? { components: { pluginConfigEditForm: PluginForm } } : { components: {} })),
	}),
}));

vi.mock('../../extensions/composables/useServices', () => ({
	useServices: () => ({ services }),
}));

vi.mock('../composables/useConfigDiscard', () => ({
	useConfigDiscard: () => ({ confirmDiscard }),
}));

const render = async () => {
	const wrapper = mount(ViewConfigPluginEdit, { props: { plugin: 'notifications-slack' }, global: { stubs: { Icon: true } } });

	await flushPromises();

	return wrapper;
};

describe('ViewConfigPluginEdit', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		config.enabled = false;
		config.webhookUrl = '';
		services.value = [];
		hasForm.value = true;
		slowSave.value = false;
		phone.value = false;
		submitted.length = 0;
		leaveGuards.length = 0;
		updateGuards.length = 0;
		fetchConfigPlugin.mockResolvedValue(undefined);
		confirmDiscard.mockResolvedValue(true);
	});

	it('draws the identity row: name, family and version, and the Enabled switch', async () => {
		const wrapper = await render();

		expect(wrapper.find('[data-test-id="config-identity-name"]').text()).toBe('Slack');
		expect(wrapper.find('[data-test-id="config-identity-meta"]').text()).toBe('configModule.families.notifications.plugin · v1.4.0');
		expect(wrapper.find('[data-test-id="config-identity-enabled"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="config-identity-status"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="plugin-form"]').exists()).toBe(true);
	});

	it('shows how the plugin services run', async () => {
		services.value = [{ extensionType: 'notifications-slack', state: ExtensionsModuleServiceState.error }];

		const wrapper = await render();

		expect(wrapper.find('[data-test-id="config-identity-status"]').text()).toContain('configModule.pluginStatus.error');
	});

	it('turns the plugin on in the form it edits, so the footer saves it, and leaves the store until then', async () => {
		const wrapper = await render();

		expect(wrapper.find('[data-test-id="form-footer-save"]').attributes('disabled')).toBeDefined();

		await wrapper.find('[data-test-id="config-identity-enabled"] input').setValue(true);
		await flushPromises();

		// The list beside the drawer reads the store: it keeps the saved state until Save
		expect(config.enabled).toBe(false);
		expect(wrapper.find('[data-test-id="form-footer-save"]').attributes('disabled')).toBeUndefined();

		await wrapper.find('[data-test-id="form-footer-save"]').trigger('click');
		await flushPromises();

		// The settings stay open beside the list, with nothing left to save
		expect(submitted).toEqual([expect.objectContaining({ type: 'notifications-slack', enabled: true })]);
		expect(push).not.toHaveBeenCalled();
		expect(wrapper.find('[data-test-id="form-footer-status"]').text()).toBe('application.formFooter.saved');
	});

	it('holds the Enabled switch while a save runs, so no change is made that the answer would replace', async () => {
		slowSave.value = true;

		const wrapper = await render();

		const enabled = () => wrapper.find<HTMLInputElement>('[data-test-id="config-identity-enabled"] input');

		expect(enabled().element.disabled).toBe(false);

		await enabled().setValue(true);
		await flushPromises();
		await wrapper.find('[data-test-id="form-footer-save"]').trigger('click');
		await flushPromises();

		expect(enabled().element.disabled).toBe(true);
	});

	it('waits with leaving until the running save ends, and asks only when it failed', async () => {
		slowSave.value = true;

		const wrapper = await render();
		const form = wrapper.findComponent(PluginForm);

		const leaveDuringSave = async (): Promise<{ answer: () => boolean | undefined }> => {
			await wrapper.find('[data-test-id="form-footer-save"]').trigger('click');
			await flushPromises();

			let answer: boolean | undefined;

			void leaveGuards[0]().then((value) => (answer = value));
			await flushPromises();

			return { answer: () => answer };
		};

		await wrapper.find('[data-test-id="config-identity-enabled"] input').setValue(true);
		await flushPromises();
		confirmDiscard.mockResolvedValue(false);

		const failed = await leaveDuringSave();

		expect(failed.answer()).toBeUndefined();
		expect(confirmDiscard).not.toHaveBeenCalled();

		form.vm.$emit('update:remote-form-result', FormResult.ERROR);
		await flushPromises();

		expect(confirmDiscard).toHaveBeenCalledTimes(1);
		expect(failed.answer()).toBe(false);

		const saved = await leaveDuringSave();

		expect(saved.answer()).toBeUndefined();

		form.vm.$emit('update:remote-form-result', FormResult.OK);
		await flushPromises();

		expect(confirmDiscard).toHaveBeenCalledTimes(1);
		expect(saved.answer()).toBe(true);
	});

	it('goes where the phone user was going when the save ends, not back to the list', async () => {
		phone.value = true;
		slowSave.value = true;

		const wrapper = await render();

		await wrapper.find('[data-test-id="config-identity-enabled"] input').setValue(true);
		await flushPromises();
		(wrapper.findComponent({ name: 'ViewHeader' }).props('primary') as { handler: () => void }).handler();
		await flushPromises();

		const left = leaveGuards[0]();

		wrapper.findComponent(PluginForm).vm.$emit('update:remote-form-result', FormResult.OK);

		await expect(left).resolves.toBe(true);
		expect(push).not.toHaveBeenCalled();
	});

	it('discards in place: the form starts over from the saved settings', async () => {
		const wrapper = await render();

		const enabled = () => wrapper.find<HTMLInputElement>('[data-test-id="config-identity-enabled"] input');

		await enabled().setValue(true);
		await flushPromises();
		await wrapper.find('[data-test-id="form-footer-discard"]').trigger('click');
		await flushPromises();

		expect(enabled().element.checked).toBe(false);
		expect(wrapper.find('[data-test-id="form-footer-discard"]').exists()).toBe(false);
		expect(confirmDiscard).not.toHaveBeenCalled();
		expect(push).not.toHaveBeenCalled();
	});

	it('lets the settings go without asking while nothing changed', async () => {
		await render();

		await expect(leaveGuards[0]()).resolves.toBe(true);
		await expect(updateGuards[0]({ params: { plugin: 'weather-open-meteo' } }, { params: { plugin: 'notifications-slack' } })).resolves.toBe(true);

		expect(confirmDiscard).not.toHaveBeenCalled();
	});

	it('asks before any route replaces changed settings, stays when they are kept, and leaves the store as saved', async () => {
		const wrapper = await render();

		await wrapper.find('[data-test-id="config-identity-enabled"] input').setValue(true);
		await flushPromises();

		confirmDiscard.mockResolvedValue(false);

		await expect(leaveGuards[0]()).resolves.toBe(false);
		await expect(updateGuards[0]({ params: { plugin: 'weather-open-meteo' } }, { params: { plugin: 'notifications-slack' } })).resolves.toBe(false);

		// A query or hash change keeps the same plugin open, changes and all
		expect(updateGuards[0]({ params: { plugin: 'notifications-slack' } }, { params: { plugin: 'notifications-slack' } })).toBe(true);

		confirmDiscard.mockResolvedValue(true);

		await expect(leaveGuards[0]()).resolves.toBe(true);

		expect(confirmDiscard).toHaveBeenCalledTimes(3);

		// Another guard may still stop the way out: the changes can be saved then, and leaving asks again
		await flushPromises();
		expect(wrapper.find('[data-test-id="form-footer-save"]').attributes('disabled')).toBeUndefined();
		await leaveGuards[0]();
		expect(confirmDiscard).toHaveBeenCalledTimes(4);
		expect(config.enabled).toBe(false);
	});

	it('keeps the phone Save off until something changed, and goes back to the list once saved', async () => {
		phone.value = true;

		const wrapper = await render();

		const primary = () =>
			wrapper.findComponent({ name: 'ViewHeader' }).props('primary') as { disabled: boolean; loading: boolean; handler: () => void };

		expect(primary()).toMatchObject({ disabled: true, loading: false });

		await wrapper.find('[data-test-id="config-identity-enabled"] input').setValue(true);
		await flushPromises();

		expect(primary()).toMatchObject({ disabled: false, loading: false });

		primary().handler();
		await flushPromises();

		expect(push).toHaveBeenCalledWith({ name: RouteNames.CONFIG_PLUGINS });
	});

	it('says when the plugin has no settings form', async () => {
		hasForm.value = false;

		const wrapper = await render();

		expect(wrapper.find('[data-test-id="config-plugin-not-found"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="config-identity"]').exists()).toBe(false);
	});
});
