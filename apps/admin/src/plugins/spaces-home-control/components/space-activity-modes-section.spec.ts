import { nextTick } from 'vue';
import { createI18n } from 'vue-i18n';

import { ElButton, ElCollapse, ElDialog, ElInputNumber, ElMessageBox, ElSelect, ElSwitch } from 'element-plus';
import createClient from 'openapi-fetch';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import type { paths } from '../../../openapi';
import { ActivityDraftSchema, ClimateMode } from '../composables/activityModes.schemas';
import cs from '../locales/cs-CZ.json';
import de from '../locales/de-DE.json';
import en from '../locales/en-US.json';
import es from '../locales/es-ES.json';
import pl from '../locales/pl-PL.json';
import sk from '../locales/sk-SK.json';

import SpaceActivityModesSection from './space-activity-modes-section.vue';

const harness = vi.hoisted(() => ({ client: null as unknown, role: 'owner', localized: false }));
vi.mock('../../../common', async () => ({
	StatusTag: (await import('../../../common/components/status-tag.vue')).default,
	useBackend: () => ({ client: harness.client }),
}));
vi.mock('../../../modules/auth/composables/useSession', async () => {
	const { computed } = await import('vue');
	return { useSession: () => ({ profile: computed(() => ({ role: harness.role })) }) };
});
vi.mock('vue-i18n', async (importOriginal) => {
	const original = await importOriginal<typeof import('vue-i18n')>();
	return {
		...original,
		useI18n: (...args: Parameters<typeof original.useI18n>) =>
			harness.localized ? original.useI18n(...args) : { t: (key: string) => key.split('activityModes.').pop() },
	};
});

const configuration = () => ({
	lighting: { enabled: true, mode: 'work' },
	climate: { enabled: false },
	covers: { enabled: true, position: 50 },
	media: { enabled: false, activity: 'off' },
	security: { enabled: false },
});
const row = (mode: string, revision = 1) => ({
	id: mode,
	space_id: 'space',
	created_at: '2026-10-16T00:00:00Z',
	type: 'activity_config',
	activity_mode: mode,
	activity_enabled: mode !== 'away',
	activity_order: mode === 'away' ? 0 : 1,
	activity_revision: revision,
	activity_configuration: configuration(),
});
let requests: { method: string; path: string; body?: { data: Record<string, unknown> } }[];
let conflict: boolean;
let previewGate: Promise<void> | null;
let fetchMock: (request: Request) => Promise<Response>;
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } });
const render = () =>
	mount(SpaceActivityModesSection, { props: { spaceId: 'space' }, global: { stubs: { teleport: false } }, attachTo: document.body });
const openPanel = async (wrapper: ReturnType<typeof render>, mode: string) => {
	await wrapper.get(`[data-testid="panel-${mode}"] .el-collapse-item__header`).trigger('click');
	await flushPromises();
};
const click = async (wrapper: ReturnType<typeof render>, id: string) => {
	await wrapper.get(`[data-testid="${id}"]`).trigger('click');
	await flushPromises();
};

beforeEach(() => {
	requests = [];
	conflict = false;
	previewGate = null;
	harness.role = 'owner';
	harness.localized = false;
	fetchMock = vi.fn(async (request: Request) => {
		const path = new URL(request.url).pathname;
		const body = request.method === 'GET' ? undefined : await request.json();
		requests.push({ method: request.method, path, body });
		const mode = path.split('/')[8];
		if (path.endsWith('/preview')) {
			if (previewGate) await previewGate;
			return json([{ domain: 'climate', status: 'unsupported', reason: 'trusted adapter unavailable' }]);
		}
		if (request.method === 'PUT' || path.endsWith('/reset')) {
			if (conflict) return json(null, 409);
			return json({
				...row(mode, 2),
				activity_enabled: body.data.enabled ?? true,
				activity_order: body.data.display_order ?? 1,
				activity_configuration: body.data.configuration ?? configuration(),
			});
		}
		return json(row(mode, conflict ? 2 : 1));
	});
	harness.client = createClient<paths>({ baseUrl: 'http://localhost/api/v1', fetch: fetchMock });
});
afterEach(() => {
	harness.localized = false;
	document.body.innerHTML = '';
});

// Each case mounts the whole accordion editor and often its preview dialog, which is slow under a parallel run
describe('actual activity mode section and saved API editor', { timeout: 15_000 }, () => {
	it.each([
		['cs-CZ', cs],
		['de-DE', de],
		['en-US', en],
		['es-ES', es],
		['pl-PL', pl],
		['sk-SK', sk],
	] as const)('renders actual %s locale refusal with the installed composer', async (language, messages) => {
		harness.localized = true;
		const i18n = createI18n({
			legacy: false,
			locale: language,
			fallbackLocale: false,
			messages: { [language]: { spacesHomeControlPlugin: messages } },
		});
		const wrapper = mount(SpaceActivityModesSection, {
			props: { spaceId: 'space' },
			global: { plugins: [i18n], stubs: { teleport: false } },
			attachTo: document.body,
		});
		try {
			await flushPromises();
			await click(wrapper, 'edit-work');
			await click(wrapper, 'preview');
			const refusal = wrapper.get('[data-testid="domain-result"]').text();
			expect(refusal).not.toContain('climateUnsupported');
			expect(refusal).toContain(messages.activityModes.climateUnsupported);
			expect(refusal).not.toContain('trusted adapter unavailable');
			expect(i18n.global.locale.value).toBe(language);
		} finally {
			wrapper.unmount();
			i18n.dispose();
			harness.localized = false;
		}
	});
	it.each([cs, de, en, es, pl, sk])('keeps a localized refusal for unsupported climate previews', async (locale) => {
		expect(locale.activityModes.climateUnsupported).toBeTruthy();
		const wrapper = render();
		try {
			await flushPromises();
			await click(wrapper, 'edit-work');
			await click(wrapper, 'preview');
			expect(wrapper.get('[data-testid="domain-result"]').text()).toContain('climateUnsupported');
		} finally {
			wrapper.unmount();
		}
	});
	it('lists modes without a nested card and edits them in an accordion with one mode open', async () => {
		const wrapper = render();
		await flushPromises();
		expect(wrapper.find('.el-card').exists()).toBe(false);
		expect(wrapper.findAll('[data-test-id="status-tag"]')).toHaveLength(5);
		await click(wrapper, 'edit-relax');
		const dialog = wrapper.findComponent(ElDialog);
		expect(dialog.props('title')).toBe('editTitle');
		expect(wrapper.getComponent(ElCollapse).props('modelValue')).toBe('relax');
		expect(wrapper.findAll('[data-testid^="panel-"]')).toHaveLength(5);
		expect(wrapper.get('[data-testid="panel-relax"]').find('[data-testid="mode-enabled"]').exists()).toBe(true);
		expect(wrapper.get('[data-testid="panel-work"]').find('[data-testid="mode-enabled"]').exists()).toBe(false);
		await openPanel(wrapper, 'work');
		expect(wrapper.getComponent(ElCollapse).props('modelValue')).toBe('work');
		expect(wrapper.get('[data-testid="panel-work"]').find('[data-testid="mode-enabled"]').exists()).toBe(true);
		expect(wrapper.get('[data-testid="panel-relax"]').find('[data-testid="mode-enabled"]').exists()).toBe(false);
		await openPanel(wrapper, 'work');
		expect(wrapper.find('[data-testid="mode-enabled"]').exists()).toBe(false);
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		expect(wrapper.get('[data-testid="preview"]').attributes('disabled')).toBeDefined();
		wrapper.unmount();
	});
	it('asks before switching modes away from unsaved changes and keeps the draft when cancelled', async () => {
		const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel');
		try {
			const wrapper = render();
			await flushPromises();
			await click(wrapper, 'edit-work');
			wrapper.findAllComponents(ElInputNumber)[0].vm.$emit('update:modelValue', 7);
			await nextTick();
			await openPanel(wrapper, 'relax');
			expect(confirm).toHaveBeenCalledTimes(1);
			expect(wrapper.getComponent(ElCollapse).props('modelValue')).toBe('work');
			expect(wrapper.get('[data-testid="panel-relax"] .el-collapse-item__header').classes()).not.toContain('is-active');
			expect(wrapper.get('[data-testid="panel-work"] .el-collapse-item__header').classes()).toContain('is-active');
			expect(wrapper.findAllComponents(ElInputNumber)[0].props('modelValue')).toBe(7);
			confirm.mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
			await openPanel(wrapper, 'relax');
			expect(confirm).toHaveBeenCalledTimes(2);
			expect(wrapper.getComponent(ElCollapse).props('modelValue')).toBe('relax');
			expect(wrapper.findAllComponents(ElInputNumber)[0].props('modelValue')).toBe(1);
			expect(requests.filter((request) => request.method !== 'GET')).toHaveLength(0);
			wrapper.unmount();
		} finally {
			confirm.mockRestore();
		}
	});
	it('keeps Preview in the footer and shows the results in their own dialog with alerts', async () => {
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		const [editor, preview] = wrapper.findAllComponents(ElDialog);
		expect(editor.get('.el-dialog__footer').find('[data-testid="preview"]').exists()).toBe(true);
		expect(wrapper.text()).not.toContain('previewDescription');
		expect(preview.props('modelValue')).toBe(false);
		await click(wrapper, 'preview');
		expect(preview.props('modelValue')).toBe(true);
		expect(preview.props('title')).toBe('previewTitle: modes.work');
		const result = preview.get('[data-testid="domain-result"]');
		expect(editor.find('[data-testid="domain-result"]').exists()).toBe(false);
		expect(result.get('h3').text()).toBe('climate');
		expect(result.get('[data-test-id="status-tag"]').attributes('data-status')).toBe('warn');
		expect(result.get('[data-test-id="status-tag"]').text()).toBe('statuses.unsupported');
		expect(result.get('.el-alert').text()).toContain('climateUnsupported');
		wrapper.unmount();
	});
	it('reads all five config endpoints including disabled modes, with no initialization writes', async () => {
		const wrapper = render();
		await flushPromises();
		expect(requests).toHaveLength(5);
		expect(requests.every((request) => request.method === 'GET' && request.path.endsWith('/config'))).toBe(true);
		expect(wrapper.text()).toContain('modes.away');
		expect(wrapper.text()).toContain('disabled');
		wrapper.unmount();
	});
	it('enables a disabled built-in from the list using its own saved revision', async () => {
		const wrapper = render();
		await flushPromises();
		wrapper
			.findAllComponents(ElSwitch)
			.find((control) => control.attributes('data-testid') === 'toggle-away')!
			.vm.$emit('change', true);
		await flushPromises();
		expect(requests.find((request) => request.method === 'PUT')?.body?.data).toMatchObject({ enabled: true, expected_revision: 1 });
		expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
		wrapper.unmount();
	});
	it('saves enable/order changes with saved revision, disables draft preview and resets with new revision', async () => {
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		await wrapper.findComponent(ElDialog).findAllComponents(ElSwitch)[0].vm.$emit('update:modelValue', false);
		await wrapper.findAllComponents(ElInputNumber)[0].vm.$emit('update:modelValue', 7);
		await nextTick();
		expect(wrapper.get('[data-testid="preview"]').attributes('disabled')).toBeDefined();
		await click(wrapper, 'save');
		const saved = requests.find((request) => request.method === 'PUT');
		expect(saved?.body?.data).toMatchObject({ enabled: false, display_order: 7, expected_revision: 1 });
		expect(saved?.body?.data.configuration).toEqual(configuration());
		await click(wrapper, 'reset');
		expect(requests.at(-1)?.body).toEqual({ data: { expected_revision: 2 } });
		wrapper.unmount();
	});
	it('clears numeric brightness to the mode default and saves a valid mounted draft', async () => {
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		const brightness = () => wrapper.findAllComponents(ElInputNumber).find((input) => input.props('placeholder') === 'defaultBrightness')!;
		await brightness().get('input').setValue('42');
		await nextTick();
		await click(wrapper, 'save');
		expect(requests.find((request) => request.method === 'PUT')?.body?.data.configuration).toMatchObject({ lighting: { brightness: 42 } });
		await brightness().get('input').setValue('');
		await brightness().get('input').trigger('blur');
		await nextTick();
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeUndefined();
		await click(wrapper, 'save');
		const writes = requests.filter((request) => request.method === 'PUT');
		expect(writes).toHaveLength(2);
		expect(writes[1].body?.data.configuration).toEqual(configuration());
		expect(writes[1].body?.data.expected_revision).toBe(2);
		wrapper.unmount();
	});
	it('requires enabling and saving a disabled mode before sending a saved preview', async () => {
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-away');
		const previewButton = () =>
			wrapper
				.findComponent(ElDialog)
				.findAllComponents(ElButton)
				.find((button) => button.attributes('data-testid') === 'preview')!;
		expect(wrapper.text()).toContain('enableBeforePreview');
		expect(wrapper.get('[data-testid="preview"]').attributes('disabled')).toBeDefined();
		previewButton().vm.$emit('click', new MouseEvent('click'));
		await flushPromises();
		expect(requests.filter((request) => request.method !== 'GET')).toHaveLength(0);
		wrapper.findComponent(ElDialog).findAllComponents(ElSwitch)[0].vm.$emit('update:modelValue', true);
		await nextTick();
		expect(wrapper.get('[data-testid="preview"]').attributes('disabled')).toBeDefined();
		previewButton().vm.$emit('click', new MouseEvent('click'));
		await flushPromises();
		expect(requests.filter((request) => request.method !== 'GET')).toHaveLength(0);
		await click(wrapper, 'save');
		expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
		expect(wrapper.get('[data-testid="preview"]').attributes('disabled')).toBeUndefined();
		await click(wrapper, 'preview');
		expect(requests.at(-1)?.path).toContain('/away/preview');
		expect(requests.at(-1)?.body).toEqual({ data: { expected_revision: 2 } });
		expect(requests.filter((request) => request.method !== 'GET')).toHaveLength(2);
		expect(wrapper.findAll('[data-testid="domain-result"]')).toHaveLength(1);
		wrapper.unmount();
	});
	it('previews saved revision only and invalidates displayed results on any draft edit', async () => {
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		await click(wrapper, 'preview');
		expect(requests.at(-1)?.body).toEqual({ data: { expected_revision: 1 } });
		expect(requests.filter((request) => request.method !== 'GET')).toHaveLength(1);
		expect(wrapper.findAll('[data-testid="domain-result"]')).toHaveLength(1);
		wrapper.findComponent(ElDialog).findAllComponents(ElSwitch)[0].vm.$emit('update:modelValue', false);
		await nextTick();
		expect(wrapper.findAll('[data-testid="domain-result"]')).toHaveLength(0);
		expect(wrapper.text()).toContain('saveBeforePreview');
		wrapper.unmount();
	});
	it('409 refreshes saved truth, preserves draft and prevents hidden retry or overwrite', async () => {
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		wrapper.findAllComponents(ElInputNumber)[0].vm.$emit('update:modelValue', 7);
		await nextTick();
		conflict = true;
		await click(wrapper, 'save');
		expect(requests.filter((request) => request.method === 'PUT')).toHaveLength(1);
		expect(requests.at(-1)?.method).toBe('GET');
		expect(wrapper.findAllComponents(ElInputNumber)[0].props('modelValue')).toBe(7);
		expect(wrapper.text()).toContain('conflictReview');
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		wrapper.unmount();
	});
	it('read-only users can inspect saved readiness but cannot save configuration', async () => {
		harness.role = 'user';
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		expect(wrapper.get('[data-testid="reset"]').attributes('disabled')).toBeDefined();
		await click(wrapper, 'preview');
		expect(requests.at(-1)?.path).toContain('/preview');
		wrapper.unmount();
	});
	it('requires an explicit climate input and saves only the chosen preset', async () => {
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		wrapper
			.findAllComponents(ElSelect)
			.find((control) => control.attributes('data-testid') === 'climate-enabled')!
			.vm.$emit('update:modelValue', true);
		await nextTick();
		expect(wrapper.text()).toContain('climateAutomation');
		expect(wrapper.text()).not.toContain('climateUnsupported');
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		wrapper
			.findAllComponents(ElSelect)
			.find((control) => control.attributes('data-testid') === 'climate-kind')!
			.vm.$emit('update:modelValue', 'preset');
		await nextTick();
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		wrapper
			.findAllComponents(ElSelect)
			.find((control) => control.attributes('data-testid') === 'thermostat-preset')!
			.vm.$emit('update:modelValue', 'comfort');
		await nextTick();
		await click(wrapper, 'save');
		const body = requests.find((request) => request.method === 'PUT')?.body;
		expect(body?.data.configuration).toMatchObject({ climate: { enabled: true, thermostat_preset: 'comfort' } });
		expect((body?.data.configuration as ReturnType<typeof configuration>).climate).not.toHaveProperty('mode');
		wrapper.unmount();
	});
	it('ignores a late preview when the selected space changes', async () => {
		let finish!: () => void;
		previewGate = new Promise<void>((resolve) => {
			finish = resolve;
		});
		const wrapper = render();
		await flushPromises();
		await click(wrapper, 'edit-work');
		await click(wrapper, 'preview');
		await wrapper.setProps({ spaceId: 'another-space' });
		await flushPromises();
		finish();
		await flushPromises();
		expect(wrapper.findAll('[data-testid="domain-result"]')).toHaveLength(0);
		expect(requests.filter((request) => request.method !== 'GET')).toHaveLength(1);
		wrapper.unmount();
	});
	it('rejects implicit Work climate presets, mixed preset/numeric intents and numeric off/auto', () => {
		const draft = { enabled: true, display_order: 0, configuration: configuration() };
		expect(ActivityDraftSchema.safeParse(draft).success).toBe(true);
		const withClimate = (climate: Record<string, unknown>) => ({ ...draft, configuration: { ...draft.configuration, climate } });
		expect(ActivityDraftSchema.safeParse(withClimate({ enabled: true })).success).toBe(false);
		expect(ActivityDraftSchema.safeParse(withClimate({ enabled: true, thermostat_preset: 'work' })).success).toBe(false);
		expect(
			ActivityDraftSchema.safeParse(withClimate({ enabled: true, thermostat_preset: 'comfort', setpoint: 20, mode: ClimateMode.heat })).success
		).toBe(false);
		expect(ActivityDraftSchema.safeParse(withClimate({ enabled: true, setpoint: 20, mode: ClimateMode.auto })).success).toBe(false);
		expect(ActivityDraftSchema.safeParse(withClimate({ enabled: true, setpoint: 20, mode: ClimateMode.heat })).success).toBe(true);
	});
});
