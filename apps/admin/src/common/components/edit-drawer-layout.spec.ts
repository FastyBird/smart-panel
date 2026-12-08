/* eslint-disable vue/one-component-per-file -- a host screen and the form it holds */
import { computed, defineComponent, h, onMounted, ref } from 'vue';
import { createI18n } from 'vue-i18n';
import { createRouter, createWebHistory } from 'vue-router';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import enUS from '../../locales/en-US.json';
import type { SizeClass } from '../composables/types';
import { provideEditDrawer } from '../composables/useEditDrawer';

import type { EditDrawerLayoutProps } from './edit-drawer-layout.types';
import EditDrawerLayout from './edit-drawer-layout.vue';

const sizeClass = ref<SizeClass>('dt');

vi.mock('../composables/useSizeClass', () => ({
	useSizeClass: () => ({
		sizeClass,
		isPhone: computed(() => sizeClass.value === 'phone'),
		isTabletPortrait: computed(() => sizeClass.value === 'tp'),
		isTabletLandscape: computed(() => sizeClass.value === 'tl'),
		isDesktop: computed(() => sizeClass.value === 'dt' || sizeClass.value === 'wd'),
		isTouch: computed(() => false),
	}),
}));

const i18n = createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': enUS } });
const router = createRouter({ history: createWebHistory(), routes: [{ path: '/', component: { template: '<div />' } }] });

const render = (props: EditDrawerLayoutProps, form = '<div data-test-id="form" />') =>
	mount(EditDrawerLayout, {
		props,
		slots: { default: '<div data-test-id="list" />', form },
		attachTo: document.body,
		global: {
			plugins: [i18n, router],
			stubs: {
				ElDrawer: {
					name: 'ElDrawer',
					props: ['modelValue', 'size', 'beforeClose'],
					template: '<div data-test-id="drawer-stub" :data-size="size"><slot v-if="modelValue" /></div>',
				},
			},
		},
	});

describe('EditDrawerLayout.vue', () => {
	beforeEach(() => {
		sizeClass.value = 'dt';
	});

	it('opens the form in a 640 px drawer over the list on desktop and tablet landscape', () => {
		for (const size of ['dt', 'tl'] as SizeClass[]) {
			sizeClass.value = size;

			const wrapper = render({ open: true });

			expect(wrapper.find('[data-test-id="list"]').exists()).toBe(true);
			expect(wrapper.find('[data-test-id="edit-drawer"]').attributes('data-size')).toBe('640px');
			expect(wrapper.find('[data-test-id="edit-drawer"] [data-test-id="form"]').exists()).toBe(true);
			expect(wrapper.find('[data-test-id="edit-drawer-docked"]').exists()).toBe(false);
		}
	});

	it('opens a full-width drawer on tablet portrait', () => {
		sizeClass.value = 'tp';

		expect(render({ open: true }).find('[data-test-id="edit-drawer"]').attributes('data-size')).toBe('100%');
	});

	it('docks the form beside the list on wide, without a drawer', () => {
		sizeClass.value = 'wd';

		const wrapper = render({ open: true });

		expect(wrapper.find('[data-test-id="edit-drawer"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="edit-drawer-docked"] [data-test-id="form"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="edit-drawer-docked"]').attributes('style')).toContain('width: 640px');
	});

	it('renders only the list on phone, where the form is its own route', () => {
		sizeClass.value = 'phone';

		const wrapper = render({ open: true });

		expect(wrapper.find('[data-test-id="list"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="form"]').exists()).toBe(false);
	});

	it('opens a panel without a route of its own in a full-width drawer on phone', () => {
		sizeClass.value = 'phone';

		const wrapper = render({ open: true, routeless: true });

		expect(wrapper.find('[data-test-id="edit-drawer"]').attributes('data-size')).toBe('100%');
		expect(wrapper.find('[data-test-id="edit-drawer"] [data-test-id="form"]').exists()).toBe(true);
	});

	it('shows no form while closed', () => {
		sizeClass.value = 'wd';

		expect(render({ open: false }).find('[data-test-id="form"]').exists()).toBe(false);
	});

	it('closes from the bar of the docked form', async () => {
		sizeClass.value = 'wd';

		const wrapper = render({ open: true });

		await wrapper.find('[data-test-id="app-bar-scope-close"]').trigger('click');

		expect(wrapper.emitted('close')).toHaveLength(1);
	});

	it('hands Escape and the scrim to the unsaved-changes guard', () => {
		const beforeClose = vi.fn();
		const wrapper = render({ open: true, beforeClose });
		const done = vi.fn();

		(wrapper.findComponent({ name: 'ElDrawer' }).props('beforeClose') as (done: () => void) => void)(done);

		expect(beforeClose).toHaveBeenCalledWith(done);
	});

	it.each<[SizeClass, SizeClass]>([
		['dt', 'wd'],
		['wd', 'dt'],
	])('keeps a changed form and its draft when the window goes from %s to %s while it is open', async (from, to) => {
		sizeClass.value = from;

		let mounts = 0;

		// A form with something typed in, held in its own state
		const Form = defineComponent({
			setup() {
				const name = ref('');

				onMounted(() => {
					mounts++;
				});

				return () =>
					h('input', {
						'data-test-id': 'name',
						value: name.value,
						onInput: (event: Event) => (name.value = (event.target as HTMLInputElement).value),
					});
			},
		});

		const open = ref(true);

		const wrapper = mount(
			defineComponent({
				setup() {
					provideEditDrawer(() => open.value);

					return () => h(EditDrawerLayout, { open: open.value }, { default: () => h('div'), form: () => h(Form) });
				},
			}),
			{
				global: {
					plugins: [i18n, router],
					stubs: { ElDrawer: { props: ['modelValue'], template: '<div data-test-id="drawer-stub"><slot v-if="modelValue" /></div>' } },
				},
			}
		);

		await wrapper.find('[data-test-id="name"]').setValue('Kitchen lamp');

		sizeClass.value = to;
		await wrapper.vm.$nextTick();

		expect(mounts).toBe(1);
		expect((wrapper.find('[data-test-id="name"]').element as HTMLInputElement).value).toBe('Kitchen lamp');

		sizeClass.value = from;
		await wrapper.vm.$nextTick();

		expect(mounts).toBe(1);
		expect((wrapper.find('[data-test-id="name"]').element as HTMLInputElement).value).toBe('Kitchen lamp');
	});
	describe('keyboard focus', () => {
		const FORM = '<div data-test-id="form"><input data-test-id="first" /><button data-test-id="save">Save</button></div>';

		// The form takes the focus a frame or two after it opens
		const frames = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 100));

		it.each<SizeClass>(['dt', 'wd'])('puts the focus on the first field when the form opens (%s)', async (size) => {
			sizeClass.value = size;

			const wrapper = render({ open: true }, FORM);

			await frames();

			expect(document.activeElement).toBe(wrapper.find('[data-test-id="first"]').element);

			wrapper.unmount();
		});

		// The drawer is still sliding in when the field takes the focus: scrolling the field into view would scroll the
		// overlay instead and swallow the slide (#1861)
		it.each<SizeClass>(['dt', 'tp', 'wd'])('focuses the first field without scrolling it into view (%s)', async (size) => {
			sizeClass.value = size;

			const focus = vi.spyOn(HTMLElement.prototype, 'focus');

			const wrapper = render({ open: true }, FORM);

			await frames();

			const first = wrapper.find('[data-test-id="first"]').element;

			expect(document.activeElement).toBe(first);

			const firstCalls = focus.mock.calls.filter((_, index) => focus.mock.contexts[index] === first).map(([options]) => options);

			expect(firstCalls.length).toBeGreaterThan(0);
			expect(firstCalls.every((options) => options?.preventScroll === true)).toBe(true);

			focus.mockRestore();
			wrapper.unmount();
		});

		it.each<SizeClass>(['dt', 'wd'])('puts the focus on the first field of a form that loads slowly (%s)', async (size) => {
			sizeClass.value = size;

			const wrapper = render({ open: true }, '<div data-test-id="form" />');

			// Well past any fixed number of frames
			await new Promise((resolve) => setTimeout(resolve, 600));

			const field = document.createElement('input');
			wrapper.find('[data-test-id="form"]').element.appendChild(field);

			await frames();

			expect(document.activeElement).toBe(field);

			wrapper.unmount();
		});

		it.each<SizeClass>(['dt', 'wd'])('leaves the focus where the user moved it while the form was loading (%s)', async (size) => {
			sizeClass.value = size;

			const elsewhere = document.createElement('button');
			document.body.appendChild(elsewhere);

			// The form has no field yet, as one that loads on demand
			const wrapper = render({ open: true }, '<div data-test-id="form" />');

			await frames();

			document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
			elsewhere.focus();

			const field = document.createElement('input');
			wrapper.find('[data-test-id="form"]').element.appendChild(field);

			await frames();

			expect(document.activeElement).toBe(elsewhere);

			wrapper.unmount();
			elsewhere.remove();
		});

		it.each<SizeClass>(['dt', 'wd'])('leaves the focus where the app moved it outside the form while it was loading (%s)', async (size) => {
			sizeClass.value = size;

			const elsewhere = document.createElement('button');
			document.body.appendChild(elsewhere);

			const wrapper = render({ open: true }, '<div data-test-id="form" />');

			await frames();

			// No key or pointer: another part of the app takes the focus
			elsewhere.focus();

			const field = document.createElement('input');
			wrapper.find('[data-test-id="form"]').element.appendChild(field);

			await frames();

			expect(document.activeElement).toBe(elsewhere);

			wrapper.unmount();
			elsewhere.remove();
		});

		it.each<SizeClass>(['dt', 'wd'])('leaves the focus on a control the app focused inside the panel while the form loaded (%s)', async (size) => {
			sizeClass.value = size;

			// A control of the panel's own, outside the form: the drawer's bar
			const wrapper = render({ open: true }, '<div><button data-test-id="bar-button">Close</button><div data-test-id="form" /></div>');
			const barButton = wrapper.find('[data-test-id="bar-button"]').element as HTMLElement;
			const form = wrapper.find('[data-test-id="form"]').element as HTMLElement;

			// The slot sits inside the form container: narrow it to the inner part, so the button stands in for the bar
			form.setAttribute('data-edit-drawer-form', '');
			form.parentElement?.closest('[data-edit-drawer-form]')?.removeAttribute('data-edit-drawer-form');

			await frames();

			barButton.focus();

			form.appendChild(document.createElement('input'));

			await frames();

			expect(document.activeElement).toBe(barButton);

			wrapper.unmount();
		});

		it('keeps waiting for the form while the drawer settles its focus on its own start', async () => {
			sizeClass.value = 'dt';

			const wrapper = render({ open: true }, '<div data-test-id="form" />');

			await frames();

			// The drawer's hidden focus start, out of the Tab order
			const start = document.createElement('span');
			start.tabIndex = -1;
			wrapper.find('[data-test-id="edit-drawer"]').element.appendChild(start);
			start.focus();

			const field = document.createElement('input');
			wrapper.find('[data-test-id="form"]').element.appendChild(field);

			await frames();

			expect(document.activeElement).toBe(field);

			wrapper.unmount();
		});

		it('hands Escape in the docked form to the unsaved-changes guard', async () => {
			sizeClass.value = 'wd';

			const beforeClose = vi.fn();
			const wrapper = render({ open: true, beforeClose }, FORM);

			await wrapper.find('[data-test-id="first"]').trigger('keydown', { key: 'Escape' });

			expect(beforeClose).toHaveBeenCalledTimes(1);

			wrapper.unmount();
		});

		it('keeps the Escape that reaches the guard from going on to the document', async () => {
			sizeClass.value = 'wd';

			const documentEscapes = vi.fn();
			document.addEventListener('keydown', documentEscapes);

			const beforeClose = vi.fn();
			const wrapper = render({ open: true, beforeClose }, FORM);

			wrapper.find('[data-test-id="first"]').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

			expect(beforeClose).toHaveBeenCalledTimes(1);
			expect(documentEscapes).not.toHaveBeenCalled();

			document.removeEventListener('keydown', documentEscapes);
			wrapper.unmount();
		});

		it('closes the docked form on Escape without a guard', async () => {
			sizeClass.value = 'wd';

			const wrapper = render({ open: true }, FORM);

			await wrapper.find('[data-test-id="first"]').trigger('keydown', { key: 'Escape' });

			expect(wrapper.emitted('close')).toHaveLength(1);

			wrapper.unmount();
		});

		it('leaves Escape to a dialog opened inside the docked form', async () => {
			sizeClass.value = 'wd';

			const beforeClose = vi.fn();
			const wrapper = render(
				{ open: true, beforeClose },
				'<div><input data-test-id="first" /><div role="dialog" aria-modal="true"><button data-test-id="dialog-ok">OK</button></div></div>'
			);

			await wrapper.find('[data-test-id="dialog-ok"]').trigger('keydown', { key: 'Escape' });

			expect(beforeClose).not.toHaveBeenCalled();
			expect(wrapper.emitted('close')).toBeUndefined();

			wrapper.unmount();
		});

		it('leaves Escape to a field with an open popup', async () => {
			sizeClass.value = 'wd';

			const wrapper = render({ open: true }, '<div><input data-test-id="first" aria-expanded="true" /></div>');

			await wrapper.find('[data-test-id="first"]').trigger('keydown', { key: 'Escape' });

			expect(wrapper.emitted('close')).toBeUndefined();

			wrapper.unmount();
		});

		it('gives the focus back to the opener when the docked form closes', async () => {
			sizeClass.value = 'wd';

			const opener = document.createElement('button');
			document.body.appendChild(opener);
			opener.focus();

			const wrapper = render({ open: false }, FORM);

			await wrapper.setProps({ open: true });
			await frames();

			expect(document.activeElement).toBe(wrapper.find('[data-test-id="first"]').element);

			await wrapper.setProps({ open: false });
			await frames();

			expect(document.activeElement).toBe(opener);

			wrapper.unmount();
			opener.remove();
		});
	});
});
