import { ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';

import { FormResult, RouteNames } from '../scenes.constants';
import { ScenesApiException } from '../scenes.exceptions';

import ViewSceneEdit from './view-scene-edit.vue';

enableAutoUnmount(afterEach);

const push = vi.fn();
type Route = { params: { id: string } };
let leaveGuard: () => Promise<boolean> = () => Promise.resolve(true);
let updateGuard: (to: Route, from: Route) => Promise<boolean> | boolean = () => true;
const confirm = vi.fn();
const run = vi.fn();
const fetchScene = vi.fn();
const scene = ref<{ id: string; name: string; enabled: boolean; triggerable: boolean; primarySpaceId: string | null } | null>(null);

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-meta', () => ({
	useMeta: vi.fn(),
}));

vi.mock('vue-router', () => ({
	useRouter: () => ({ push, resolve: (to: unknown) => to }),
	onBeforeRouteLeave: (guard: () => Promise<boolean>) => (leaveGuard = guard),
	onBeforeRouteUpdate: (guard: typeof updateGuard) => (updateGuard = guard),
}));

vi.mock('element-plus', () => ({
	ElButton: { name: 'ElButton', template: '<button><slot /></button>' },
	ElScrollbar: { name: 'ElScrollbar', template: '<div><slot /></div>' },
	ElMessageBox: { confirm: (...args: unknown[]) => confirm(...args) },
}));

vi.mock('@iconify/vue', () => ({
	Icon: { name: 'Icon', template: '<i />' },
}));

vi.mock('../../../common', () => ({
	AppBreadcrumbs: { name: 'AppBreadcrumbs', props: ['items'], template: '<div />' },
	ViewHeader: { name: 'ViewHeader', props: ['subtitle', 'primary'], emits: ['back'], template: '<div />' },
	StateView: { name: 'StateView', props: ['kind'], template: '<div><slot name="action" /></div>' },
	FormFooter: { name: 'FormFooter', props: ['dirty', 'canSave'], template: '<div><slot name="before-save" /></div>' },
	useSizeClass: () => ({ isPhone: ref(false) }),
}));

vi.mock('../../spaces/composables', () => ({
	useSpaces: () => ({ fetchSpaces: vi.fn(), findById: () => ({ name: 'Office' }), firstLoadFinished: ref(true) }),
}));

vi.mock('../composables/composables', async () => ({
	useScene: () => ({ scene, fetchScene }),
	useSceneRun: () => ({ running: ref([]), run }),
	useSceneEditorPage: (await vi.importActual<Record<string, unknown>>('../composables/useSceneEditorPage')).useSceneEditorPage,
}));

vi.mock('../components/scenes/scene-edit-form.vue', () => ({
	default: { name: 'SceneEditForm', emits: ['update:remote-form-changed', 'update:remote-form-result'], template: '<form />' },
}));

const mountPage = async () => {
	const wrapper = mount(ViewSceneEdit, { props: { id: 'scene-a' } });

	await flushPromises();

	return wrapper;
};

describe('ViewSceneEdit', () => {
	beforeEach(() => {
		[push, confirm, run, fetchScene].forEach((mock) => mock.mockReset());
		fetchScene.mockResolvedValue(undefined);
		scene.value = { id: 'scene-a', name: 'Movie night', enabled: true, triggerable: true, primarySpaceId: 'space-a' };
	});

	it('offers no test for a scene that cannot be run', async () => {
		scene.value = { ...scene.value!, triggerable: false };

		expect((await mountPage()).find('[data-test-id="scene-test"]').exists()).toBe(false);
	});

	it('names the scene and its space, and tests the scene only while nothing is unsaved', async () => {
		const wrapper = await mountPage();
		const test = wrapper.find('[data-test-id="scene-test"]');

		expect(wrapper.findComponent({ name: 'ViewHeader' }).props('subtitle')).toBe('Movie night · Office');

		await test.trigger('click');

		expect(run).toHaveBeenCalledWith(scene.value);

		wrapper.findComponent({ name: 'SceneEditForm' }).vm.$emit('update:remote-form-changed', true);
		await wrapper.vm.$nextTick();

		expect(test.attributes('disabled')).toBeDefined();
	});

	it('asks before any way out drops unsaved changes, and leaves on its own once they are saved', async () => {
		const wrapper = await mountPage();
		const form = wrapper.findComponent({ name: 'SceneEditForm' });

		expect(await leaveGuard()).toBe(true);
		expect(confirm).not.toHaveBeenCalled();

		form.vm.$emit('update:remote-form-changed', true);

		confirm.mockRejectedValueOnce('cancel');
		expect(await leaveGuard()).toBe(false);

		confirm.mockResolvedValueOnce('confirm');
		expect(await leaveGuard()).toBe(true);
		expect(confirm).toHaveBeenCalledTimes(2);

		// The form still reports its values as changed when they are saved
		form.vm.$emit('update:remote-form-result', FormResult.OK);
		await flushPromises();

		expect(push).toHaveBeenCalledWith({ name: RouteNames.SCENES });
		expect(await leaveGuard()).toBe(true);
		expect(confirm).toHaveBeenCalledTimes(2);
	});

	it('takes no changes while it saves', async () => {
		const form = (await mountPage()).findComponent({ name: 'SceneEditForm' });

		form.vm.$emit('update:remote-form-result', FormResult.WORKING);
		await flushPromises();

		expect(form.attributes('inert')).toBe('true');

		// Nor can it be left: the save would go on behind a page that said its changes are discarded
		form.vm.$emit('update:remote-form-changed', true);
		expect(await leaveGuard()).toBe(false);
		expect(confirm).not.toHaveBeenCalled();

		form.vm.$emit('update:remote-form-result', FormResult.ERROR);
		await flushPromises();

		expect(form.attributes('inert')).not.toBe('true');
	});

	it('stays closed for changes until the page is left after a save', async () => {
		const form = (await mountPage()).findComponent({ name: 'SceneEditForm' });
		let arrive: (failure?: unknown) => void = () => {};

		push.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
		form.vm.$emit('update:remote-form-result', FormResult.OK);
		await flushPromises();
		form.vm.$emit('update:remote-form-result', FormResult.NONE);
		await flushPromises();

		expect(form.attributes('inert')).toBe('true');

		arrive({ type: 4 });
		await flushPromises();

		expect(form.attributes('inert')).not.toBe('true');
	});

	it.each([
		['is refused', () => push.mockResolvedValueOnce({ type: 4 })],
		['fails', () => push.mockRejectedValueOnce(new Error('chunk'))],
	])('protects later changes when leaving after a save %s', async (_, prepare) => {
		const form = (await mountPage()).findComponent({ name: 'SceneEditForm' });

		prepare();
		form.vm.$emit('update:remote-form-result', FormResult.OK);
		await flushPromises();

		form.vm.$emit('update:remote-form-changed', true);
		confirm.mockRejectedValueOnce('cancel');

		expect(await leaveGuard()).toBe(false);
	});

	it('asks before another scene replaces unsaved changes, and has the browser ask before the page unloads', async () => {
		const wrapper = await mountPage();
		const to = (id: string): Route => ({ params: { id } });
		const unload = (): boolean => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));

		expect(unload()).toBe(true);

		wrapper.findComponent({ name: 'SceneEditForm' }).vm.$emit('update:remote-form-changed', true);

		expect(await updateGuard(to('scene-a'), to('scene-a'))).toBe(true);
		expect(confirm).not.toHaveBeenCalled();

		confirm.mockRejectedValueOnce('cancel');
		expect(await updateGuard(to('scene-b'), to('scene-a'))).toBe(false);
		expect(unload()).toBe(false);

		wrapper.unmount();
		expect(unload()).toBe(true);
	});

	it('does not open the form when the scene or its actions could not be read, and reads them again', async () => {
		fetchScene.mockRejectedValueOnce(new ScenesApiException('Unreachable', 500));

		const wrapper = await mountPage();

		expect(wrapper.findComponent({ name: 'StateView' }).props('kind')).toBe('error');
		expect(wrapper.findComponent({ name: 'SceneEditForm' }).exists()).toBe(false);

		await wrapper.findComponent({ name: 'ElButton' }).trigger('click');
		await flushPromises();

		expect(wrapper.findComponent({ name: 'SceneEditForm' }).exists()).toBe(true);
	});

	it.each([true, false])('says that a deleted scene was not found, also when the store still holds it: %s', async (cached) => {
		scene.value = cached ? scene.value : null;
		fetchScene.mockRejectedValueOnce(new ScenesApiException('Not found', 404));

		const wrapper = await mountPage();

		expect(wrapper.findComponent({ name: 'StateView' }).props('kind')).toBe('not-found');
	});
});
