import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installEscapeRelay } from './escape-relay.utils';

const escape = (): KeyboardEvent => new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });

describe('installEscapeRelay', () => {
	let uninstall: () => void;
	let documentEscapes: number;
	let dialog: HTMLElement;
	let field: HTMLInputElement;

	const countEscapes = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') {
			documentEscapes += 1;
		}
	};

	beforeEach(() => {
		vi.useFakeTimers();

		documentEscapes = 0;

		dialog = document.createElement('div');
		dialog.setAttribute('role', 'dialog');
		dialog.setAttribute('aria-modal', 'true');

		field = document.createElement('input');
		dialog.appendChild(field);
		document.body.appendChild(dialog);

		uninstall = installEscapeRelay();

		document.addEventListener('keydown', countEscapes);
	});

	afterEach(() => {
		document.removeEventListener('keydown', countEscapes);
		uninstall();
		dialog.remove();
		vi.useRealTimers();
	});

	it('sends an Escape a field swallowed on to the document', () => {
		field.addEventListener('keydown', (event) => event.stopPropagation());

		field.dispatchEvent(escape());
		expect(documentEscapes).toBe(0);

		vi.runAllTimers();
		expect(documentEscapes).toBe(1);
	});

	it('drops a relay still queued when it is uninstalled', () => {
		field.addEventListener('keydown', (event) => event.stopPropagation());

		field.dispatchEvent(escape());
		uninstall();
		vi.runAllTimers();

		expect(documentEscapes).toBe(0);
	});

	it('leaves an Escape that reached the document alone', () => {
		field.dispatchEvent(escape());
		vi.runAllTimers();

		expect(documentEscapes).toBe(1);
	});

	it('lets a field with an open popup keep its Escape', () => {
		field.setAttribute('aria-expanded', 'true');
		field.addEventListener('keydown', (event) => event.stopPropagation());

		field.dispatchEvent(escape());
		vi.runAllTimers();

		expect(documentEscapes).toBe(0);
	});

	it('lets a select keep the Escape that clears its typed filter', () => {
		const select = document.createElement('div');
		select.className = 'el-select';
		dialog.appendChild(select);
		select.appendChild(field);
		field.value = 'kitch';
		field.addEventListener('keydown', (event) => event.stopPropagation());

		field.dispatchEvent(escape());
		vi.runAllTimers();

		expect(documentEscapes).toBe(0);
	});

	it('passes on the Escape a cascader swallows when it only shows its chosen label', () => {
		const cascader = document.createElement('div');
		cascader.className = 'el-cascader';
		dialog.appendChild(cascader);
		cascader.appendChild(field);
		field.value = 'Kitchen / Lamp';
		field.addEventListener('keydown', (event) => event.stopPropagation());

		field.dispatchEvent(escape());
		vi.runAllTimers();

		expect(documentEscapes).toBe(1);
	});

	it.each([
		['an open popup', 'true', ''],
		['a typed filter', 'false', 'kitch'],
	])('lets a multiple cascader keep the Escape from its search input with %s', (_case, expanded, typed) => {
		const cascader = document.createElement('div');
		cascader.className = 'el-cascader';
		cascader.innerHTML = `<input aria-expanded="${expanded}" />`;
		dialog.appendChild(cascader);
		field.className = 'el-cascader__search-input';
		field.value = typed;
		cascader.appendChild(field);
		field.addEventListener('keydown', (event) => event.stopPropagation());

		field.dispatchEvent(escape());
		vi.runAllTimers();

		expect(documentEscapes).toBe(0);
	});

	it('does nothing outside a dialog or drawer', () => {
		const outside = document.createElement('input');
		document.body.appendChild(outside);
		outside.addEventListener('keydown', (event) => event.stopPropagation());

		outside.dispatchEvent(escape());
		vi.runAllTimers();

		expect(documentEscapes).toBe(0);

		outside.remove();
	});
});
