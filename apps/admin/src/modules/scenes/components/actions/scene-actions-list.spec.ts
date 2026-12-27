import { defineComponent, h } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import SceneActionsList from './scene-actions-list.vue';

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../../common', () => ({
	StateView: { name: 'StateView', template: '<div />' },
}));

vi.mock('./scene-action-row.vue', () => ({
	default: { name: 'SceneActionRow', props: ['action', 'disabled'], emits: ['edit', 'remove'], template: '<li />' },
}));

// Stands for a plugin's form: it answers the host's submit with what it holds
const PluginForm = defineComponent({
	name: 'PluginForm',
	props: { id: { type: String }, action: { type: Object }, remoteFormSubmit: { type: Boolean } },
	emits: ['submit', 'update:remote-form-submit'],
	setup: () => (): ReturnType<typeof h> => h('div'),
});

const action = (id: string) => ({ id, type: 'local', enabled: true, configuration: {} });

const mountList = (
	options: { value: string; label: string; disabled?: boolean }[],
	actions = [action('a'), action('b')],
	add: (item: object) => boolean = () => true
) =>
	mount(SceneActionsList, {
		props: {
			actions,
			options,
			cardFor: () => null,
			labelFor: (type: string) => type,
			addFormFor: () => PluginForm,
			editFormFor: () => PluginForm,
			add,
		},
	});

describe('SceneActionsList', () => {
	it('draws a row per action and passes delete on by index', () => {
		const wrapper = mountList([{ value: 'local', label: 'Local' }]);
		const rows = wrapper.findAllComponents({ name: 'SceneActionRow' });

		expect(rows).toHaveLength(2);

		rows[0]!.vm.$emit('remove');

		expect(wrapper.emitted('remove')).toEqual([[0]]);
	});

	it('opens an action in its place, locks the others and saves it back by index', async () => {
		const wrapper = mountList([{ value: 'local', label: 'Local' }]);

		wrapper.findAllComponents({ name: 'SceneActionRow' })[1]!.vm.$emit('edit');
		await wrapper.vm.$nextTick();

		const rows = wrapper.findAllComponents({ name: 'SceneActionRow' });

		expect(rows.map((row) => row.props('action').id)).toEqual(['a']);
		expect(rows[0]!.props('disabled')).toBe(true);
		expect(wrapper.emitted('editing')).toEqual([[true]]);
		expect(wrapper.find('[data-test-id="add-scene-action"]').exists()).toBe(false);

		const form = wrapper.findComponent(PluginForm);

		expect(form.props('action')).toMatchObject({ id: 'b' });

		await wrapper.find('[data-test-id="scene-action-editor-submit"]').trigger('click');

		expect(form.props('remoteFormSubmit')).toBe(true);

		form.vm.$emit('submit', { ...action('b'), value: 5 });
		await wrapper.vm.$nextTick();

		expect(wrapper.emitted('update')).toEqual([[1, { ...action('b'), value: 5 }]]);
		expect(wrapper.emitted('editing')).toEqual([[true], [false]]);
		expect(wrapper.findAllComponents({ name: 'SceneActionRow' })).toHaveLength(2);
	});

	it('shows the empty state without actions', () => {
		const wrapper = mountList([{ value: 'local', label: 'Local' }], []);

		expect(wrapper.findComponent({ name: 'StateView' }).exists()).toBe(true);
		expect(wrapper.findAllComponents({ name: 'SceneActionRow' })).toHaveLength(0);
	});

	it('adds from the only enabled plugin, and keeps an action the scene does not take open', async () => {
		const add = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
		const wrapper = mountList(
			[
				{ value: 'local', label: 'Local' },
				{ value: 'other', label: 'Other', disabled: true },
			],
			[],
			add
		);

		await wrapper.find('[data-test-id="add-scene-action"]').trigger('click');

		const form = wrapper.findComponent(PluginForm);
		const data = { id: form.props('id'), enabled: true, configuration: {}, value: 1 };

		form.vm.$emit('submit', data);
		await wrapper.vm.$nextTick();

		expect(add).toHaveBeenCalledWith({ ...data, type: 'local' });
		expect(wrapper.findComponent(PluginForm).exists()).toBe(true);

		form.vm.$emit('submit', data);
		await wrapper.vm.$nextTick();

		expect(wrapper.findComponent(PluginForm).exists()).toBe(false);
	});

	it('drops a new action on Cancel', async () => {
		const add = vi.fn();
		const wrapper = mountList([{ value: 'local', label: 'Local' }], [], add);

		await wrapper.find('[data-test-id="add-scene-action"]').trigger('click');
		await wrapper.find('[data-test-id="scene-action-editor-cancel"]').trigger('click');

		expect(wrapper.findComponent(PluginForm).exists()).toBe(false);
		expect(add).not.toHaveBeenCalled();
	});

	it('keeps Add visible but disabled when no action plugin is enabled', () => {
		const wrapper = mountList([{ value: 'local', label: 'Local', disabled: true }]);

		expect(wrapper.find('[data-test-id="add-scene-action"]').attributes('disabled')).toBeDefined();
	});
});
