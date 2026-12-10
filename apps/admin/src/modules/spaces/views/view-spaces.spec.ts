/* eslint-disable vue/one-component-per-file */
import { computed, defineComponent, nextTick, reactive, ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { flushPromises, mount } from '@vue/test-utils';

import ViewSpaces from './view-spaces.vue';

const mocks = vi.hoisted(() => ({
	routerPush: vi.fn(),
	routerReplace: vi.fn(),
	routerResolve: vi.fn((route) => route),
	fetchSpaces: vi.fn(),
	fetchCounts: vi.fn(),
	inDrawer: null as unknown as { value: boolean },
	flashError: vi.fn(),
	flashClose: vi.fn(),
	wizardOptions: [] as { value: string; label: string; description: string; disabled: boolean }[],
	route: {
		path: '/spaces',
		name: 'spaces',
		matched: [],
	} as { path: string; name: string; matched: unknown[] },
}));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({
		t: (key: string) => key,
	}),
}));

vi.mock('vue-meta', () => ({
	useMeta: () => ({
		meta: {},
	}),
}));

vi.mock('vue-router', () => ({
	useRoute: () => mocks.route,
	useRouter: () => ({
		push: mocks.routerPush,
		replace: mocks.routerReplace,
		resolve: mocks.routerResolve,
	}),
}));

vi.mock('../../../common', async () => {
	const { defineComponent: defineVueComponent, h, ref: vueRef } = await import('vue');

	const StubComponent = defineVueComponent({
		setup(_, { slots }) {
			return () => h('div', [slots.default?.(), slots.actions?.(), slots.icon?.(), slots.title?.(), slots.subtitle?.()]);
		},
	});

	return {
		AppBreadcrumbs: StubComponent,
		ViewError: StubComponent,
		AppBarScope: StubComponent,
		ViewHeader: StubComponent,
		EditDrawerLayout: StubComponent,
		TypePicker: defineVueComponent({
			name: 'TypePicker',
			props: ['options', 'modelValue', 'visible', 'title'],
			setup: (props) => () =>
				h(
					'div',
					{ 'data-test-id': 'type-picker' },
					(props.options as { name: string }[]).map((option) => option.name)
				),
		}),
		provideEditDrawer: () => ({ inDrawer: mocks.inDrawer }),
		useLogger: () => ({ warn: vi.fn() }),
		useSizeClass: () => ({ isPhone: vueRef(false) }),
		useFlashMessage: () => ({
			error: mocks.flashError,
		}),
	};
});

vi.mock('../components/components', async () => {
	const { defineComponent: defineVueComponent } = await import('vue');

	return {
		ListSpaces: defineVueComponent({
			name: 'ListSpaces',
			emits: ['configure'],
			template: '<div />',
		}),
	};
});

vi.mock('../composables', () => ({
	useSpacesListCounts: () => ({ fetchCounts: mocks.fetchCounts }),
	useSpacesActions: () => ({
		remove: vi.fn(),
		bulkRemove: vi.fn(),
	}),
	useSpacesDataSource: () => ({
		fetchSpaces: mocks.fetchSpaces,
		spaces: ref([]),
		spacesPaginated: ref([]),
		totalRows: ref(0),
		filters: ref({ types: [] }),
		filtersActive: ref(false),
		sortBy: ref(undefined),
		sortDir: ref(null),
		paginateSize: ref(10),
		paginatePage: ref(1),
		areLoading: ref(false),
		resetFilter: vi.fn(),
	}),
	useSpacesPlugins: () => ({
		wizardOptions: computed(() => mocks.wizardOptions),
	}),
}));

vi.mock('../spaces.constants', () => ({
	RouteNames: {
		SPACES: 'spaces',
		SPACES_ADD: 'spaces-add',
		SPACES_EDIT: 'spaces-edit',
		SPACES_WIZARD: 'spaces-wizard',
	},
}));

const mountView = () =>
	mount(ViewSpaces, {
		global: {
			stubs: {
				ElButton: defineComponent({
					template: '<button type="button" @click="$emit(\'click\')"><slot /><slot name="icon" /></button>',
				}),
				ElCard: defineComponent({
					template: '<div @click="$emit(\'click\')"><slot /></div>',
				}),
				ElDialog: defineComponent({
					props: {
						modelValue: { type: Boolean, default: false },
					},
					template: '<div v-if="modelValue"><slot /><slot name="footer" /></div>',
				}),
				ElDrawer: true,
				ElIcon: defineComponent({
					template: '<span><slot /></span>',
				}),
				Icon: true,
				RouterView: true,
				Suspense: false,
				teleport: true,
			},
		},
	});

describe('ViewSpaces', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.fetchSpaces.mockResolvedValue(undefined);
		mocks.fetchCounts.mockResolvedValue(undefined);
		mocks.flashError.mockImplementation(() => ({ close: mocks.flashClose }));
		mocks.wizardOptions = [];
		mocks.inDrawer = ref(false);
		mocks.route = reactive({
			path: '/spaces',
			name: 'spaces',
			matched: [],
		});
	});

	it('opens the only installed wizard directly without showing the selection dialog', async () => {
		mocks.wizardOptions = [
			{
				value: 'spaces-home-control-plugin',
				label: 'Home Control Spaces',
				description: 'Wizard',
				disabled: false,
			},
		];

		const wrapper = mountView();

		await wrapper.find('[data-test-id="spaces-wizard"]').trigger('click');
		await flushPromises();

		expect(mocks.routerPush).toHaveBeenCalledWith({
			name: 'spaces-wizard',
			params: {
				type: 'spaces-home-control-plugin',
			},
		});
		expect(wrapper.text()).not.toContain('Home Control Spaces');
	});

	it('offers the wizard types in the type picker when there are several', async () => {
		mocks.wizardOptions = [
			{ value: 'spaces-home-control-plugin', label: 'Home Control Spaces', description: 'Rooms and zones', disabled: false },
			{ value: 'spaces-signage-info-panel-plugin', label: 'Information panel', description: 'Signage', disabled: false },
		];

		const wrapper = mountView();

		expect(wrapper.find('[data-test-id="type-picker"]').exists()).toBe(false);

		await wrapper.find('[data-test-id="spaces-wizard"]').trigger('click');
		await flushPromises();

		expect(wrapper.find('[data-test-id="type-picker"]').text()).toContain('Home Control Spaces');

		wrapper.findComponent({ name: 'TypePicker' }).vm.$emit('update:model-value', 'spaces-signage-info-panel-plugin');

		expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'spaces-wizard', params: { type: 'spaces-signage-info-panel-plugin' } });
	});

	it('opens the configure page from a row', async () => {
		const wrapper = mountView();

		wrapper.findComponent({ name: 'ListSpaces' }).vm.$emit('configure', { name: 'configure', params: { id: 's1' } });
		await flushPromises();

		expect(mocks.routerPush).toHaveBeenCalledWith({ name: 'configure', params: { id: 's1' } });
	});

	it('hides the wizard button when all wizard-capable plugins are disabled', () => {
		mocks.wizardOptions = [
			{
				value: 'spaces-home-control-plugin',
				label: 'Home Control Spaces',
				description: 'Wizard',
				disabled: true,
			},
		];

		const wrapper = mountView();

		expect(wrapper.findAll('button').some((button) => button.text().includes('spacesModule.buttons.wizard.title'))).toBe(false);
	});

	it('says when the devices and displays counts fail to load and tries again when the list comes back', async () => {
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(1);
		expect(mocks.flashError).toHaveBeenCalledWith('spacesModule.messages.countsNotLoaded', expect.anything());

		// A form opens next to the list and closes again
		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		await nextTick();

		mocks.route.name = 'spaces';
		mocks.route.path = '/spaces';
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(2);
		expect(mocks.flashError).toHaveBeenCalledTimes(1);
	});

	it('tries the devices and displays counts again in place from the failure message', async () => {
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		const options = mocks.flashError.mock.calls.at(-1)![1] as { action: { label: string; onClick: () => void } };

		expect(options.action.label).toBe('spacesModule.buttons.retry.title');

		options.action.onClick();
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(2);
		expect(mocks.flashError).toHaveBeenCalledTimes(1);
	});
	it('closes the counts failure message once the counts load on a later try', async () => {
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledTimes(1);
		expect(mocks.flashClose).not.toHaveBeenCalled();

		// The list comes back and the counts load this time
		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		await nextTick();

		mocks.route.name = 'spaces';
		mocks.route.path = '/spaces';
		await flushPromises();

		expect(mocks.flashClose).toHaveBeenCalledTimes(1);
	});

	it('replaces the counts failure message on a new failure instead of stacking another', async () => {
		const closeFirst = vi.fn();
		const closeSecond = vi.fn();

		mocks.flashError.mockImplementationOnce(() => ({ close: closeFirst })).mockImplementationOnce(() => ({ close: closeSecond }));
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));

		const wrapper = mountView();
		await flushPromises();

		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		await nextTick();

		mocks.route.name = 'spaces';
		mocks.route.path = '/spaces';
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledTimes(2);
		expect(closeFirst).toHaveBeenCalledTimes(1);
		expect(closeSecond).not.toHaveBeenCalled();

		wrapper.unmount();

		expect(closeSecond).toHaveBeenCalledTimes(1);
	});

	it('closes the counts failure message when the view is left and opens none for a load that fails after it', async () => {
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		const wrapper = mountView();
		await flushPromises();

		let rejectLate: (error: Error) => void = () => undefined;

		mocks.fetchCounts.mockImplementationOnce(
			() =>
				new Promise<void>((_, reject) => {
					rejectLate = reject;
				})
		);

		// Try again from the message, then leave before the load answers
		(mocks.flashError.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick();

		wrapper.unmount();

		expect(mocks.flashClose).toHaveBeenCalled();

		rejectLate(new Error('offline'));
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledTimes(1);
	});

	it('opens no counts failure message for an older load that fails after a newer one succeeded', async () => {
		let rejectFirst: (error: Error) => void = () => undefined;

		mocks.fetchCounts.mockImplementationOnce(
			() =>
				new Promise<void>((_, reject) => {
					rejectFirst = reject;
				})
		);

		mountView();
		await flushPromises();

		// The list comes back while the first load is still pending, and the new load succeeds
		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		await nextTick();

		mocks.route.name = 'spaces';
		mocks.route.path = '/spaces';
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(2);

		rejectFirst(new Error('offline'));
		await flushPromises();

		expect(mocks.flashError).not.toHaveBeenCalled();
	});

	it('keeps a newer counts failure message open when an older load succeeds after it', async () => {
		let resolveFirst: () => void = () => undefined;

		mocks.fetchCounts
			.mockImplementationOnce(
				() =>
					new Promise<void>((resolve) => {
						resolveFirst = resolve;
					})
			)
			.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		await nextTick();

		mocks.route.name = 'spaces';
		mocks.route.path = '/spaces';
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledTimes(1);

		resolveFirst();
		await flushPromises();

		expect(mocks.flashClose).not.toHaveBeenCalled();
	});

	it('closes the counts failure message when the list is left for the wizard', async () => {
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledTimes(1);

		mocks.route.name = 'spaces-wizard';
		mocks.route.path = '/spaces/wizard/spaces-home-control-plugin';
		await flushPromises();

		expect(mocks.flashClose).toHaveBeenCalledTimes(1);
	});

	it('closes the counts failure message on a phone form and opens none for a load that fails there', async () => {
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		let rejectLate: (error: Error) => void = () => undefined;

		mocks.fetchCounts.mockImplementationOnce(
			() =>
				new Promise<void>((_, reject) => {
					rejectLate = reject;
				})
		);

		// Try again from the message, then open a form as its own page before the load answers
		(mocks.flashError.mock.calls.at(-1)![1] as { action: { onClick: () => void } }).action.onClick();

		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		await flushPromises();

		expect(mocks.flashClose).toHaveBeenCalledTimes(1);

		rejectLate(new Error('offline'));
		await flushPromises();

		expect(mocks.flashError).toHaveBeenCalledTimes(1);

		// The list comes back and tries again
		mocks.route.name = 'spaces';
		mocks.route.path = '/spaces';
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(3);
	});

	it('tries the counts again when the list comes back beside a drawer form after a load failed while hidden', async () => {
		mocks.route.name = 'spaces-wizard';
		mocks.route.path = '/spaces/wizard/spaces-home-control-plugin';
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		// Failed behind the wizard, so no message
		expect(mocks.fetchCounts).toHaveBeenCalledTimes(1);
		expect(mocks.flashError).not.toHaveBeenCalled();

		// The wizard goes straight to an edit form docked beside the list
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));
		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		mocks.inDrawer.value = true;
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(2);
		expect(mocks.flashError).toHaveBeenCalledWith('spacesModule.messages.countsNotLoaded', expect.anything());
	});

	it('loads the counts once when the list comes back on its own route', async () => {
		mocks.route.name = 'spaces-wizard';
		mocks.route.path = '/spaces/wizard/spaces-home-control-plugin';
		mocks.fetchCounts.mockRejectedValueOnce(new Error('offline'));

		mountView();
		await flushPromises();

		mocks.route.name = 'spaces';
		mocks.route.path = '/spaces';
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(2);
	});

	it('does not load the counts again beside a drawer form once they are loaded', async () => {
		mountView();
		await flushPromises();

		mocks.route.name = 'spaces-wizard';
		mocks.route.path = '/spaces/wizard/spaces-home-control-plugin';
		await flushPromises();

		mocks.route.name = 'spaces-edit';
		mocks.route.path = '/spaces/s1/edit';
		mocks.inDrawer.value = true;
		await flushPromises();

		expect(mocks.fetchCounts).toHaveBeenCalledTimes(1);
	});
});
