import { type Ref, nextTick } from 'vue';
import { createI18n } from 'vue-i18n';

import { ElDrawer, ElFormItem, ElInputNumber, ElMessageBox, ElSegmented, ElSelect, ElSwitch } from 'element-plus';
import createClient from 'openapi-fetch';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { SpaceType } from '../../../modules/spaces/spaces.constants';
import type { paths } from '../../../openapi';
import cs from '../locales/cs-CZ.json';
import de from '../locales/de-DE.json';
import en from '../locales/en-US.json';
import es from '../locales/es-ES.json';
import pl from '../locales/pl-PL.json';
import sk from '../locales/sk-SK.json';

import SpaceActivityModesSection from './space-activity-modes-section.vue';

enableAutoUnmount(afterEach);

const harness = vi.hoisted(() => ({
	client: null as unknown,
	role: 'owner',
	localized: false,
	phone: false,
	targets: { lighting: 3, climate: 1, covers: 2 } as Record<string, number>,
	hidden: 0,
	endpoints: [] as { deviceId: string }[],
	spaceDevices: null as Ref<{ id: string }[]> | null,
	devicesLoaded: null as Ref<boolean> | null,
	lightingSignal: null as Ref<number> | null,
}));

vi.mock('../../../common', async (importOriginal) => {
	const { ref } = await import('vue');
	return {
		...(await importOriginal<typeof import('../../../common')>()),
		useBackend: () => ({ client: harness.client }),
		useSizeClass: () => ({ isPhone: ref(harness.phone) }),
	};
});
vi.mock('../../../modules/auth/composables/useSession', async () => {
	const { computed } = await import('vue');
	return { useSession: () => ({ profile: computed(() => ({ role: harness.role })) }) };
});
vi.mock('../../../modules/spaces/composables', async () => {
	const { ref } = await import('vue');
	harness.spaceDevices = ref([]);
	harness.devicesLoaded = ref(false);
	harness.lightingSignal = ref(0);
	return {
		useSpacesRefreshSignals: () => ({ lightingSignal: harness.lightingSignal }),
		useSpaceDevices: () => ({ devices: harness.spaceDevices, firstLoadFinished: harness.devicesLoaded }),
	};
});
vi.mock('../composables/useSpaceRoleTargets', () => ({
	useSpaceRoleTargets: () => ({
		load: () => Promise.resolve(),
		states: Object.fromEntries(
			Object.entries(harness.targets).map(([domain, count]) => [
				domain,
				{
					failed: false,
					targets: Array.from({ length: count }, (_, index) => ({ deviceId: `${domain}-${index}`, role: index < harness.hidden ? 'hidden' : null })),
				},
			])
		),
	}),
}));
vi.mock('../composables/useSpaceMedia', async () => {
	const { ref } = await import('vue');
	return { useSpaceMedia: () => ({ endpoints: ref(harness.endpoints), endpointsError: ref(null), fetchEndpoints: () => Promise.resolve() }) };
});
vi.mock('vue-i18n', async (importOriginal) => {
	const original = await importOriginal<typeof import('vue-i18n')>();
	return {
		...original,
		useI18n: (...args: Parameters<typeof original.useI18n>) =>
			harness.localized
				? original.useI18n(...args)
				: {
						t: (key: string, params?: { count?: number }) => {
							const text = key.split('activityModes.').pop()!;
							return params?.count !== undefined ? `${text}:${params.count}` : text;
						},
					},
	};
});

const configuration = () => ({
	lighting: { enabled: true, mode: 'work' },
	climate: { enabled: false },
	covers: { enabled: true, position: 50 },
	media: { enabled: false, activity: 'off' },
	security: { enabled: false },
});
const MODES = ['work', 'relax', 'sleep', 'entertainment', 'away'];
const row = (mode: string, revision = 1) => ({
	id: mode,
	space_id: 'space',
	created_at: '2026-10-16T00:00:00Z',
	type: 'activity_config',
	activity_mode: mode,
	activity_enabled: mode !== 'away',
	activity_order: MODES.indexOf(mode),
	activity_revision: revision,
	activity_configuration: configuration(),
});
type Row = ReturnType<typeof row>;
let server: Record<string, Row>;
let requests: { method: string; path: string; mode: string; body?: { data: Record<string, unknown> } }[];
let conflictOn: string | null;
let refuseOn: string | null;
let loseAnswerOf: string | null;
let loseAnswerAfter: number;
let results: { domain: string; status: string; reason: string }[];
let previewStatus: number;
let beforePreview: (() => Promise<void>) | null;
let beforeRead: (() => void) | null;
const json = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } });
const PROPS = { spaceId: 'space', spaceName: 'Living room', spaceType: SpaceType.ROOM };
const render = async () => {
	const wrapper = mount(SpaceActivityModesSection, { props: PROPS, attachTo: document.body });
	await flushPromises();
	return wrapper;
};
type Wrapper = Awaited<ReturnType<typeof render>>;
const click = async (wrapper: Wrapper, id: string) => {
	await wrapper.get(`[data-testid="${id}"]`).trigger('click');
	await flushPromises();
};
const act = async (wrapper: Wrapper, domain: string, action: string) => {
	wrapper
		.findAllComponents(ElSegmented)
		.find((control) => control.attributes('data-testid') === `action-${domain}`)!
		.vm.$emit('update:modelValue', action);
	await nextTick();
};
const choose = async (wrapper: Wrapper, component: typeof ElSelect | typeof ElInputNumber, id: string, value: unknown) => {
	(wrapper.findAllComponents(component as typeof ElSelect) as { attributes: (key: string) => string; vm: { $emit: (...args: unknown[]) => void } }[])
		.find((control) => control.attributes('data-testid') === id)!
		.vm.$emit('update:modelValue', value);
	await nextTick();
};
/** Lets the wait for further changes of the space run out */
const settle = async () => {
	await vi.advanceTimersByTimeAsync(1000);
	await flushPromises();
};
const puts = () => requests.filter((request) => request.method === 'PUT');
const previews = () => requests.filter((request) => request.path.endsWith('/preview'));
const order = (wrapper: Wrapper) => wrapper.findAll('li').map((item) => item.attributes('data-testid')!.replace('mode-', ''));
const title = (wrapper: Wrapper) => wrapper.get('[data-test-id="app-bar-title"] h1').text();
const note = (wrapper: Wrapper, domain: string) => {
	const found = wrapper.find(`[data-testid="note-${domain}"]`);
	return found.exists() ? [found.attributes('data-tone'), found.text()] : null;
};

beforeEach(() => {
	server = Object.fromEntries(MODES.map((mode) => [mode, row(mode)]));
	requests = [];
	conflictOn = null;
	refuseOn = null;
	loseAnswerOf = null;
	loseAnswerAfter = 0;
	previewStatus = 200;
	results = [
		{ domain: 'lighting', status: 'ready', reason: '' },
		{ domain: 'covers', status: 'ready', reason: '' },
	];
	harness.role = 'owner';
	harness.spaceDevices!.value = [];
	harness.devicesLoaded!.value = false;
	harness.localized = false;
	harness.phone = false;
	harness.targets = { lighting: 3, climate: 1, covers: 2 };
	harness.hidden = 0;
	beforePreview = null;
	beforeRead = null;
	harness.endpoints = [{ deviceId: 'tv' }];
	harness.client = createClient<paths>({
		baseUrl: 'http://localhost/api/v1',
		fetch: async (request: Request) => {
			const path = new URL(request.url).pathname;
			const body = request.method === 'GET' ? undefined : await request.json();
			const mode = path.split('/')[8];
			requests.push({ method: request.method, path, mode, body });
			if (path.endsWith('/preview')) {
				await beforePreview?.();
				return body.data.expected_revision === server[mode].activity_revision ? json(results, previewStatus) : json(null, 409);
			}
			if (request.method === 'GET') beforeRead?.();
			if (request.method === 'PUT') {
				if (refuseOn === mode) return json(null, 500);
				if (body.data.expected_revision !== server[mode].activity_revision) return json(null, 409);
				if (conflictOn === mode) {
					server[mode] = { ...server[mode], activity_revision: 9 };
					return json(null, 409);
				}
				server[mode] = {
					...server[mode],
					activity_revision: server[mode].activity_revision + 1,
					activity_enabled: body.data.enabled,
					activity_order: body.data.display_order,
					activity_configuration: body.data.configuration,
				};
				if (loseAnswerOf === mode && server[mode].activity_revision > loseAnswerAfter) {
					return json(null, 502);
				}
			}
			return json(server[mode]);
		},
	});
});
afterEach(() => {
	vi.useRealTimers();
	document.body.innerHTML = '';
	vi.restoreAllMocks();
});

describe('activity modes list', { timeout: 15_000 }, () => {
	it('reads every mode including disabled ones, checks the enabled ones and writes nothing', async () => {
		const wrapper = await render();
		expect(requests.filter((request) => request.path.endsWith('/config'))).toHaveLength(5);
		expect(previews().map((request) => request.mode)).toEqual(MODES.slice(0, 4));
		expect(puts()).toHaveLength(0);
		expect(order(wrapper)).toEqual(MODES);
		expect(wrapper.get('[data-testid="mode-away"]').text()).toContain('disabled');
	});

	it('flags a mode with domains that cannot run, and checks again when the devices of the space change', async () => {
		results = [{ domain: 'covers', status: 'no_targets', reason: 'no_compatible_covers' }];
		const wrapper = await render();
		expect(wrapper.get('[data-testid="blocked-work"]').text()).toBe('blocked:1');
		expect(wrapper.find('[data-testid="blocked-away"]').exists()).toBe(false);
		results = [{ domain: 'covers', status: 'ready', reason: '' }];
		const checks = previews().length;
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		harness.devicesLoaded!.value = true;
		await settle();
		expect(previews()).toHaveLength(checks);
		harness.spaceDevices!.value = [{ id: 'blinds' }];
		await settle();
		expect(wrapper.find('[data-testid="blocked-work"]').exists()).toBe(false);
	});

	it('checks again once for a series of role changes', async () => {
		harness.devicesLoaded!.value = true;
		const wrapper = await render();
		const checks = previews().length;
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		results = [{ domain: 'lighting', status: 'no_targets', reason: 'no_compatible_lights' }];
		harness.lightingSignal!.value++;
		await nextTick();
		harness.lightingSignal!.value++;
		await settle();
		expect(previews()).toHaveLength(checks + 4);
		expect(wrapper.get('[data-testid="blocked-work"]').text()).toBe('blocked:1');
	});

	it('enables a mode from the list over its own revision', async () => {
		const wrapper = await render();
		wrapper
			.findAllComponents(ElSwitch)
			.find((control) => control.attributes('data-testid') === 'toggle-away')!
			.vm.$emit('change', true);
		await flushPromises();
		expect(puts()).toHaveLength(1);
		expect(puts()[0].body?.data).toMatchObject({ enabled: true, display_order: 4, expected_revision: 1 });
		expect(requests.at(-1)).toMatchObject({ mode: 'away', body: { data: { expected_revision: 2 } } });
	});

	it('tells about a switch changed elsewhere in the list, without opening the editor', async () => {
		const wrapper = await render();
		conflictOn = 'work';
		wrapper
			.findAllComponents(ElSwitch)
			.find((control) => control.attributes('data-testid') === 'toggle-work')!
			.vm.$emit('change', false);
		await flushPromises();
		expect(wrapper.get('[data-testid="modes-error"]').text()).toContain('listConflict');
		expect(wrapper.find('[data-testid="mode-footer"]').exists()).toBe(false);
	});

	it('moves a mode with the arrow keys and saves only the modes that moved', async () => {
		const wrapper = await render();
		const checks = previews().length;
		const handle = wrapper.get<HTMLElement>('[data-testid="move-relax"]');
		handle.element.focus();
		await handle.trigger('keydown', { key: 'ArrowDown' });
		expect(order(wrapper)).toEqual(['work', 'sleep', 'relax', 'entertainment', 'away']);
		await flushPromises();
		expect(document.activeElement).toBe(handle.element);
		expect(puts().map((request) => [request.mode, request.body?.data.display_order])).toEqual([
			['sleep', 1],
			['relax', 2],
		]);
		expect(previews()).toHaveLength(checks);
		await wrapper.get('[data-testid="move-work"]').trigger('keydown', { key: 'ArrowUp' });
		await flushPromises();
		expect(puts()).toHaveLength(2);
	});

	it('lets the page wait until every mode that moved is saved', async () => {
		const wrapper = await render();
		void wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		void wrapper.get('[data-testid="move-work"]').trigger('keydown', { key: 'ArrowDown' });
		await wrapper.vm.waitForSave();
		expect(puts().map((request) => request.mode)).toEqual(['sleep', 'relax']);
		expect([server.sleep.activity_order, server.relax.activity_order]).toEqual([1, 2]);
	});

	it('asks again about a mode that moved while it was checked, and shows the known answer until then', async () => {
		results = [{ domain: 'covers', status: 'no_targets', reason: 'no_compatible_covers' }];
		const wrapper = await render();
		const answers: (() => void)[] = [];
		beforePreview = () => new Promise((resolve) => answers.push(resolve));
		await click(wrapper, 'edit-relax');
		await click(wrapper, 'cancel');
		await wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		await flushPromises();
		expect(server.relax.activity_revision).toBe(2);
		expect(wrapper.find('[data-testid="blocked-relax"]').exists()).toBe(true);
		results = [{ domain: 'covers', status: 'ready', reason: '' }];
		answers.forEach((answer) => answer());
		await flushPromises();
		expect(wrapper.find('[data-testid="blocked-relax"]').exists()).toBe(false);
	});

	it('leaves modes alone that a failed move did not get to', async () => {
		const wrapper = await render();
		refuseOn = 'relax';
		// Somebody else puts the last mode where this move would have put it
		server.away = { ...server.away, activity_order: 3, activity_revision: 5 };
		const handle = wrapper.get('[data-testid="move-work"]');
		handle.element.setPointerCapture = vi.fn();
		wrapper.findAll('li').forEach((item, index) => {
			item.element.getBoundingClientRect = () => ({ bottom: (index + 1) * 50 }) as DOMRect;
		});
		for (const [type, clientY] of [
			['pointerdown', 0],
			['pointermove', 240],
			['pointerup', 240],
		] as const) {
			handle.element.dispatchEvent(new MouseEvent(type, { bubbles: true, clientY }));
			await nextTick();
		}
		await wrapper.vm.waitForSave();
		expect(server.away).toMatchObject({ activity_order: 3, activity_revision: 5 });
	});

	it('lets the page wait for a switch and for a failed move that is put back', async () => {
		const wrapper = await render();
		wrapper
			.findAllComponents(ElSwitch)
			.find((control) => control.attributes('data-testid') === 'toggle-away')!
			.vm.$emit('change', true);
		await wrapper.vm.waitForSave();
		expect(server.away.activity_enabled).toBe(true);
		refuseOn = 'relax';
		// Another key is pressed while the list is read again after the failure
		beforeRead = () => {
			beforeRead = null;
			void wrapper.get('[data-testid="move-work"]').trigger('keydown', { key: 'ArrowDown' });
		};
		await wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		await vi.waitFor(() => expect(beforeRead).toBeNull());
		await wrapper.vm.waitForSave();
		expect(MODES.map((mode) => server[mode].activity_order)).toEqual([0, 1, 2, 3, 4]);
	});

	it('moves a mode by dragging its handle', async () => {
		const wrapper = await render();
		wrapper.findAll('li').forEach((item, index) => {
			item.element.getBoundingClientRect = () => ({ bottom: (index + 1) * 50 }) as DOMRect;
		});
		const handle = wrapper.get('[data-testid="move-work"]');
		handle.element.setPointerCapture = vi.fn();
		const pointer = async (type: string, clientY = 0) => {
			handle.element.dispatchEvent(new MouseEvent(type, { bubbles: true, clientY }));
			await nextTick();
		};
		await pointer('pointerdown');
		await pointer('pointermove', 120);
		expect(wrapper.get('[data-testid="mode-sleep"]').classes()).toContain('space-activity-modes__row--after');
		await pointer('pointerup');
		expect(order(wrapper)).toEqual(['relax', 'sleep', 'work', 'entertainment', 'away']);
		await flushPromises();
		expect(puts()).toHaveLength(3);
	});

	it('goes back to the saved order when a move could not be saved', async () => {
		const wrapper = await render();
		refuseOn = 'sleep';
		await wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		await flushPromises();
		expect(order(wrapper)).toEqual(MODES);
		expect(wrapper.get('[data-testid="modes-error"]').text()).toContain('listSaveFailed');
	});

	it('puts the modes saved before a failure back to their places', async () => {
		const wrapper = await render();
		refuseOn = 'relax';
		await wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		await wrapper.vm.waitForSave();
		await flushPromises();
		expect(puts().map((request) => [request.mode, request.body?.data.display_order])).toEqual([
			['sleep', 1],
			['relax', 2],
			['sleep', 2],
		]);
		expect(MODES.map((mode) => server[mode].activity_order)).toEqual([0, 1, 2, 3, 4]);
		expect(order(wrapper)).toEqual(MODES);
		expect(wrapper.get('[data-testid="modes-error"]').text()).toContain('listSaveFailed');
	});

	it('shows what is saved when the answer to putting a mode back gets lost', async () => {
		const wrapper = await render();
		refuseOn = 'relax';
		// The move itself is answered, putting it back is not
		loseAnswerOf = 'sleep';
		loseAnswerAfter = 2;
		await wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		await wrapper.vm.waitForSave();
		await flushPromises();
		expect(server.sleep).toMatchObject({ activity_order: 2, activity_revision: 3 });
		expect(order(wrapper)).toEqual(MODES);
		expect(wrapper.get('[data-testid="modes-error"]').text()).toContain('listSaveFailed');
		// The next move starts from what is saved, so it writes every place that changes
		refuseOn = loseAnswerOf = null;
		await wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		await wrapper.vm.waitForSave();
		await flushPromises();
		expect(order(wrapper)).toEqual(['work', 'sleep', 'relax', 'entertainment', 'away']);
		expect(wrapper.find('[data-testid="modes-error"]').exists()).toBe(false);
		expect([server.sleep.activity_order, server.relax.activity_order]).toEqual([1, 2]);
	});

	it('puts a mode back that was saved although its answer got lost', async () => {
		const wrapper = await render();
		loseAnswerOf = 'relax';
		await wrapper.get('[data-testid="move-relax"]').trigger('keydown', { key: 'ArrowDown' });
		await wrapper.vm.waitForSave();
		await flushPromises();
		expect(MODES.map((mode) => server[mode].activity_order)).toEqual([0, 1, 2, 3, 4]);
		expect(order(wrapper)).toEqual(MODES);
		expect(wrapper.get('[data-testid="modes-error"]').text()).toContain('listSaveFailed');
	});

	it('checks a mode anew when it was moved elsewhere before the check', async () => {
		harness.devicesLoaded!.value = true;
		const wrapper = await render();
		server.work = { ...server.work, activity_revision: 2 };
		results = [{ domain: 'lighting', status: 'no_targets', reason: 'no_compatible_lights' }];
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		harness.lightingSignal!.value++;
		await settle();
		expect(wrapper.find('[data-testid="blocked-work"]').exists()).toBe(true);
	});

	it('lets a user without rights look at a mode, not change it', async () => {
		harness.role = 'user';
		const wrapper = await render();
		expect(wrapper.find('[data-testid="move-work"]').exists()).toBe(false);
		await click(wrapper, 'edit-work');
		expect(note(wrapper, 'covers')).toEqual(['ok', 'readiness.ready · spacesHomeControlPlugin.configure.counts.covers:2']);
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		expect(wrapper.get('[data-testid="reset"]').attributes('disabled')).toBeDefined();
	});
});

describe('activity mode editor', { timeout: 15_000 }, () => {
	it('opens one mode, and shows the fields of the domains it sets', async () => {
		const wrapper = await render();
		await click(wrapper, 'edit-relax');
		expect(title(wrapper)).toBe('editMode');
		expect(wrapper.findAll('[data-testid^="domain-"]')).toHaveLength(5);
		expect(wrapper.find('[data-testid="lighting-mode"]').exists()).toBe(true);
		expect(wrapper.find('[data-testid="climate-kind"]').exists()).toBe(false);
		expect(wrapper.get('[data-testid="mode-status"]').text()).toBe('noChangesMade');
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		await act(wrapper, 'lighting', 'off');
		expect(wrapper.find('[data-testid="lighting-mode"]').exists()).toBe(false);
	});

	it('steps to the modes beside it, and asks first while there are unsaved changes', async () => {
		const confirm = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel');
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		const [previous, next] = wrapper.findAll('[data-test-id="app-bar-action"]');
		expect(previous.attributes('disabled')).toBeDefined();
		await next.trigger('click');
		await flushPromises();
		expect(wrapper.get('[data-testid="mode-relax"]').classes()).toContain('space-activity-modes__row--open');
		expect(confirm).not.toHaveBeenCalled();
		await act(wrapper, 'lighting', 'off');
		await click(wrapper, 'cancel');
		expect(confirm).toHaveBeenCalledTimes(1);
		expect(wrapper.vm.hasUnsavedChanges).toBe(true);
		confirm.mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>);
		await wrapper.findAll('[data-test-id="app-bar-action"]')[1].trigger('click');
		await flushPromises();
		expect(wrapper.get('[data-testid="mode-sleep"]').classes()).toContain('space-activity-modes__row--open');
		expect(wrapper.vm.hasUnsavedChanges).toBe(false);
		expect(puts()).toHaveLength(0);
	});

	it('saves the configuration with the switch and the place the mode has, and stays open', async () => {
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		await choose(wrapper, ElInputNumber, 'covers-position', 80);
		expect(wrapper.get('[data-testid="mode-status"]').text()).toBe('application.formFooter.unsaved');
		await click(wrapper, 'save');
		expect(puts()[0].body?.data).toEqual({
			enabled: true,
			display_order: 0,
			expected_revision: 1,
			configuration: { ...configuration(), covers: { enabled: true, position: 80 } },
		});
		expect(wrapper.get('[data-testid="mode-status"]').text()).toBe('application.formFooter.saved');
		await choose(wrapper, ElInputNumber, 'lighting-brightness', 40);
		await click(wrapper, 'save');
		expect(puts()[1].body?.data).toMatchObject({ expected_revision: 2, configuration: { lighting: { brightness: 40 } } });
	});

	it('says what is missing under the field once Save was tried', async () => {
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		await act(wrapper, 'climate', 'set');
		expect(wrapper.text()).not.toContain('errors.climate');
		await click(wrapper, 'save');
		expect(puts()).toHaveLength(0);
		expect(wrapper.findAllComponents(ElFormItem).map((item) => item.props('error'))).toContain('errors.climate');
		await choose(wrapper, ElSelect, 'climate-kind', 'preset');
		await choose(wrapper, ElSelect, 'climate-preset', 'comfort');
		await click(wrapper, 'save');
		expect(puts()[0].body?.data.configuration).toMatchObject({ climate: { enabled: true, thermostat_preset: 'comfort' } });
	});

	it('puts the defaults in the form without saving them', async () => {
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		await click(wrapper, 'reset');
		expect(puts()).toHaveLength(0);
		expect(wrapper.get('[data-testid="mode-status"]').text()).toBe('application.formFooter.unsaved');
		await click(wrapper, 'save');
		expect(puts()[0].body?.data.configuration).toMatchObject({ covers: { position: 75 }, media: { enabled: true, activity: 'off' } });
	});

	it('leaves no value from before a reset in a domain that is not set', async () => {
		server.work.activity_configuration = { ...configuration(), climate: { enabled: true, mode: 'heat', setpoint: 21 } as { enabled: boolean } };
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		await click(wrapper, 'reset');
		await click(wrapper, 'save');
		expect(server.work.activity_configuration.climate).toEqual({ enabled: false });
	});

	it('counts only lights that are not hidden, and leaves a space with none but those to the check', async () => {
		harness.hidden = 1;
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		expect(note(wrapper, 'lighting')).toEqual(['ok', 'readiness.ready · spacesHomeControlPlugin.configure.counts.lights:2']);
		wrapper.unmount();
		harness.hidden = 3;
		results = [{ domain: 'lighting', status: 'no_targets', reason: 'no_compatible_lights' }];
		const hidden = await render();
		await click(hidden, 'edit-work');
		expect(note(hidden, 'lighting')).toEqual(['warn', 'reasons.noTargets']);
	});

	it('says whether a domain can run, and only for what is saved', async () => {
		results = [
			{ domain: 'lighting', status: 'ready', reason: '' },
			{ domain: 'covers', status: 'unsupported', reason: 'covers_require_compatible_writable_position' },
		];
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		expect(note(wrapper, 'lighting')).toEqual(['ok', 'readiness.ready · spacesHomeControlPlugin.configure.counts.lights:3']);
		await choose(wrapper, ElInputNumber, 'lighting-brightness', 40);
		expect(note(wrapper, 'lighting')).toEqual(['info', 'readiness.later']);
		expect(note(wrapper, 'covers')).toEqual(['warn', 'reasons.coversUnsupported']);
		expect(note(wrapper, 'climate')).toBeNull();
		await choose(wrapper, ElInputNumber, 'covers-position', 100);
		expect(note(wrapper, 'covers')).toEqual(['info', 'readiness.later']);
		await act(wrapper, 'media', 'stop');
		expect(note(wrapper, 'media')).toEqual(['ok', 'readiness.stop']);
	});

	it('does not make up an answer for a disabled mode or after a failed check', async () => {
		previewStatus = 500;
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		expect(note(wrapper, 'covers')).toEqual(['info', 'readiness.failed']);
		await click(wrapper, 'cancel');
		await click(wrapper, 'edit-away');
		expect(note(wrapper, 'covers')).toEqual(['info', 'readiness.enable']);
	});

	it('offers nothing to set for a domain without devices, but lets a saved one go', async () => {
		harness.targets = { lighting: 3, climate: 0, covers: 0 };
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		const control = (domain: string) =>
			wrapper.findAllComponents(ElSegmented).find((found) => found.attributes('data-testid') === `action-${domain}`)!;
		expect(control('climate').props('disabled')).toBe(true);
		expect(note(wrapper, 'climate')).toEqual(['info', 'noDevices.climate']);
		expect(control('covers').props('disabled')).toBe(false);
		expect(control('covers').props('options')).toEqual([
			{ value: 'unchanged', label: 'actions.unchanged', disabled: false },
			{ value: 'set', label: 'actions.set', disabled: true },
		]);
		expect(note(wrapper, 'covers')).toEqual(['warn', 'noDevices.covers']);
		expect(control('security').props('disabled')).toBe(true);
	});

	it('keeps the draft when the mode was changed elsewhere, and saves nothing over it', async () => {
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		await choose(wrapper, ElInputNumber, 'covers-position', 80);
		conflictOn = 'work';
		await click(wrapper, 'save');
		expect(puts()).toHaveLength(1);
		expect(wrapper.text()).toContain('conflictReview');
		expect(wrapper.get('[data-testid="mode-status"]').text()).toBe('application.formFooter.unsaved');
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		conflictOn = null;
		await click(wrapper, 'discard');
		expect(wrapper.text()).not.toContain('conflictReview');
		await choose(wrapper, ElInputNumber, 'covers-position', 70);
		await click(wrapper, 'save');
		expect(puts()[1].body?.data).toMatchObject({ expected_revision: 9 });
	});

	it('finds a mode changed elsewhere when it is opened, and shows what is saved now', async () => {
		const wrapper = await render();
		server.work = { ...server.work, activity_revision: 4, activity_configuration: { ...configuration(), covers: { enabled: true, position: 30 } } };
		await click(wrapper, 'edit-work');
		expect(wrapper.find('[data-testid="mode-conflict"]').exists()).toBe(false);
		expect(note(wrapper, 'covers')?.[0]).toBe('ok');
		await choose(wrapper, ElInputNumber, 'lighting-brightness', 40);
		await click(wrapper, 'save');
		expect(puts()[0].body?.data).toMatchObject({ expected_revision: 4, configuration: { covers: { position: 30 } } });
	});

	it('keeps a draft when a check finds the mode changed elsewhere, without judging it by the new values', async () => {
		harness.devicesLoaded!.value = true;
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		await choose(wrapper, ElInputNumber, 'lighting-brightness', 40);
		server.work = { ...server.work, activity_revision: 4, activity_configuration: { ...configuration(), covers: { enabled: true, position: 30 } } };
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		harness.spaceDevices!.value = [{ id: 'blinds' }];
		await settle();
		vi.useRealTimers();
		expect(wrapper.find('[data-testid="mode-conflict"]').exists()).toBe(true);
		expect(note(wrapper, 'covers')).toBeNull();
		expect(wrapper.get('[data-testid="save"]').attributes('disabled')).toBeDefined();
		await click(wrapper, 'discard');
		expect(wrapper.find('[data-testid="mode-conflict"]').exists()).toBe(false);
		expect(note(wrapper, 'covers')?.[0]).toBe('ok');
	});

	it('takes the whole width on a phone, without the arrows', async () => {
		harness.phone = true;
		const wrapper = await render();
		await click(wrapper, 'edit-relax');
		expect(wrapper.findComponent(ElDrawer).props('size')).toBe('100%');
		expect(wrapper.findAll('[data-test-id="app-bar-action"]')).toHaveLength(0);
	});

	it('closes the editor when the page turns to another space', async () => {
		const wrapper = await render();
		await click(wrapper, 'edit-work');
		await act(wrapper, 'lighting', 'off');
		await wrapper.setProps({ spaceId: 'another-space' });
		await flushPromises();
		expect(wrapper.vm.hasUnsavedChanges).toBe(false);
	});

	it.each([
		['cs-CZ', cs],
		['de-DE', de],
		['en-US', en],
		['es-ES', es],
		['pl-PL', pl],
		['sk-SK', sk],
	] as const)('has every text in %s', async (language, messages) => {
		harness.localized = true;
		results = [{ domain: 'covers', status: 'no_targets', reason: 'no_compatible_covers' }];
		server.work.activity_configuration = {
			...configuration(),
			climate: { enabled: true, mode: 'heat', setpoint: 21 } as { enabled: boolean },
			media: { enabled: true, activity: 'listen' },
		};
		const missing = vi.fn();
		const i18n = createI18n({
			legacy: false,
			locale: language,
			fallbackLocale: false,
			missing: (_locale, key) => {
				if (key.startsWith('spacesHomeControlPlugin')) missing(key);
				return key;
			},
			messages: { [language]: { spacesHomeControlPlugin: messages } },
		});
		const wrapper = mount(SpaceActivityModesSection, { props: PROPS, global: { plugins: [i18n] }, attachTo: document.body });
		await flushPromises();
		await click(wrapper as Wrapper, 'edit-work');
		expect(title(wrapper as Wrapper)).toContain(messages.activityModes.modes.work);
		expect(note(wrapper as Wrapper, 'covers')).toEqual(['warn', messages.activityModes.reasons.noTargets]);
		expect(wrapper.get('[data-testid="blocked-work"]').text()).toContain('1');
		expect(missing).not.toHaveBeenCalled();
		i18n.dispose();
	});
});
