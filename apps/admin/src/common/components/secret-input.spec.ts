import { createI18n } from 'vue-i18n';

import { describe, expect, it } from 'vitest';

import { mount } from '@vue/test-utils';

import enUS from '../../locales/en-US.json';

import type { SecretInputExpose, SecretInputProps } from './secret-input.types';
import SecretInput from './secret-input.vue';

const i18n = createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': enUS } });

const render = (props: SecretInputProps = {}) => mount(SecretInput, { props, global: { plugins: [i18n] }, attachTo: document.body });

describe('SecretInput.vue', () => {
	it('shows only the hint for a stored secret, never an input', () => {
		const wrapper = render({ savedHint: 'ends in …k3Fq' });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').text()).toContain('Saved');
		expect(wrapper.find('[data-test-id="secret-input-saved"]').text()).toContain('ends in …k3Fq');
		expect(wrapper.find('input').exists()).toBe(false);

		wrapper.unmount();
	});

	it('reveals an empty password input on Replace', async () => {
		const wrapper = render({ savedHint: 'ends in …k3Fq' });

		await wrapper.find('[data-test-id="secret-input-replace"]').trigger('click');

		const input = wrapper.find('input');

		expect(input.exists()).toBe(true);
		expect(input.element.value).toBe('');
		expect(input.attributes('type')).toBe('password');
		expect(input.attributes('autocomplete')).toBe('new-password');
		// Nothing typed yet is no change: the stored secret stays
		expect(wrapper.emitted('update:modelValue')).toEqual([[undefined]]);

		wrapper.unmount();
	});

	it('goes back to the hint on Cancel and clears the new value', async () => {
		const wrapper = render({ savedHint: 'ends in …k3Fq' });

		await wrapper.find('[data-test-id="secret-input-replace"]').trigger('click');
		await wrapper.find('[data-test-id="secret-input-cancel"]').trigger('click');

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);
		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([undefined]);

		wrapper.unmount();
	});

	it('emits what the user types', async () => {
		const wrapper = render();

		await wrapper.find('input').setValue('new-secret');

		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['new-secret']);

		wrapper.unmount();
	});

	it('shows an input without Cancel when nothing is stored', () => {
		const wrapper = render();

		expect(wrapper.find('input').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="secret-input-cancel"]').exists()).toBe(false);

		wrapper.unmount();
	});

	it('shows the hint again when the parent clears the new value, even with an unchanged hint', async () => {
		const wrapper = render({ savedHint: 'ends in …k3Fq' });

		await wrapper.find('[data-test-id="secret-input-replace"]').trigger('click');
		await wrapper.setProps({ modelValue: 'typed' });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(false);

		await wrapper.setProps({ modelValue: undefined });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);

		wrapper.unmount();
	});

	it('shows the hint again after a new secret is saved', async () => {
		const wrapper = render({ savedHint: 'ends in …k3Fq' });

		await wrapper.find('[data-test-id="secret-input-replace"]').trigger('click');
		await wrapper.setProps({ savedHint: 'ends in …ab12' });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').text()).toContain('ends in …ab12');

		wrapper.unmount();
	});

	it('treats a field typed in and emptied again as untouched, and keeps it open', async () => {
		const wrapper = render({ savedHint: '' });

		await wrapper.find('[data-test-id="secret-input-replace"]').trigger('click');
		await wrapper.find('input').setValue('abc');
		await wrapper.setProps({ modelValue: 'abc' });
		await wrapper.find('input').setValue('');

		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([undefined]);

		await wrapper.setProps({ modelValue: undefined });

		expect(wrapper.find('input').exists()).toBe(true);

		wrapper.unmount();
	});

	it('shows the stored secret again when an empty replacement field is left', async () => {
		const wrapper = render({ savedHint: '' });

		await wrapper.find('[data-test-id="secret-input-replace"]').trigger('click');
		await wrapper.find('input').setValue('abc');
		await wrapper.setProps({ modelValue: 'abc' });
		await wrapper.find('input').trigger('blur');

		expect(wrapper.find('input').exists()).toBe(true);

		await wrapper.find('input').setValue('');
		await wrapper.setProps({ modelValue: undefined });
		await wrapper.find('input').trigger('blur');

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);

		wrapper.unmount();
	});

	it('shows the stored secret again on reset, with focus still in an empty replacement field', async () => {
		const wrapper = render({ savedHint: '' });

		await wrapper.find('[data-test-id="secret-input-replace"]').trigger('click');
		await wrapper.setProps({ modelValue: undefined });

		expect(wrapper.find('input').exists()).toBe(true);

		(wrapper.vm as unknown as SecretInputExpose).reset();
		await wrapper.vm.$nextTick();

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);

		wrapper.unmount();
	});

	it('keeps a new value in view when it mounts again while the form still holds it, and goes back to Saved once it is saved', async () => {
		// The control was inside a v-if that was toggled off and on while a replacement was typed
		const wrapper = render({ savedHint: '', modelValue: 'typed-key' });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(false);
		expect((wrapper.get('input').element as HTMLInputElement).value).toBe('typed-key');
		expect(wrapper.find('[data-test-id="secret-input-cancel"]').exists()).toBe(true);

		// The save clears the new value: the stored secret is shown again
		await wrapper.setProps({ modelValue: undefined });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);

		wrapper.unmount();
	});

	it('mounts as Saved for a stored secret with no new value, and as removed for one marked for removal', () => {
		const saved = render({ savedHint: '', modelValue: undefined, removable: true });

		expect(saved.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);

		saved.unmount();

		const removed = render({ savedHint: '', modelValue: null, removable: true });

		expect(removed.find('[data-test-id="secret-input-removed"]').exists()).toBe(true);

		removed.unmount();
	});

	it('shows only that a secret is saved when the hint is empty', () => {
		const wrapper = render({ savedHint: '' });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').text()).toContain('Saved');
		expect(wrapper.find('[data-test-id="secret-input-saved"]').text()).not.toContain('·');

		wrapper.unmount();
	});

	it('offers Remove only when removable, and marks the secret for removal until it is kept', async () => {
		expect(render({ savedHint: '' }).find('[data-test-id="secret-input-remove"]').exists()).toBe(false);

		const wrapper = render({ savedHint: '', removable: true });

		await wrapper.find('[data-test-id="secret-input-remove"]').trigger('click');

		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null]);

		await wrapper.setProps({ modelValue: null });

		expect(wrapper.find('[data-test-id="secret-input-removed"]').text()).toContain('Removed when you save');

		await wrapper.find('[data-test-id="secret-input-keep"]').trigger('click');

		expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([undefined]);

		await wrapper.setProps({ modelValue: undefined });

		expect(wrapper.find('[data-test-id="secret-input-saved"]').exists()).toBe(true);

		wrapper.unmount();
	});

	it('takes a multi-line secret in a textarea', () => {
		const wrapper = render({ type: 'textarea', rows: 5 });

		expect(wrapper.find('textarea').attributes('rows')).toBe('5');

		wrapper.unmount();
	});
});
