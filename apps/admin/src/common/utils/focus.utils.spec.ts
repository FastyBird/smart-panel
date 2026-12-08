import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { focusFirstTabbable, getTabbableElements } from './focus.utils';

describe('focus utils', () => {
	let container: HTMLElement;

	beforeEach(() => {
		container = document.createElement('div');
		container.innerHTML = `
			<span tabindex="-1" id="start"></span>
			<button disabled id="disabled">Disabled</button>
			<button disabled tabindex="0" id="disabled-with-tabindex">Disabled</button>
			<div style="display: none"><input id="hidden" /></div>
			<input type="hidden" id="hidden-input" />
			<input id="name" />
			<button id="save">Save</button>
		`;
		document.body.appendChild(container);
	});

	afterEach(() => {
		container.remove();
	});

	it('lists what Tab reaches, in order', () => {
		expect(getTabbableElements(container).map((element) => element.id)).toEqual(['name', 'save']);
	});

	it('focuses the first control', () => {
		expect(focusFirstTabbable(container)).toBe(true);
		expect(document.activeElement?.id).toBe('name');
	});

	it('scrolls the control into view unless told not to', () => {
		const name = container.querySelector<HTMLElement>('#name')!;
		const focus = vi.spyOn(name, 'focus');

		focusFirstTabbable(container);

		expect(focus).toHaveBeenLastCalledWith({ preventScroll: false });

		name.blur();
		focusFirstTabbable(container, { preventScroll: true });

		expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
		expect(document.activeElement).toBe(name);
	});

	it('reports a container with nothing to focus', () => {
		const empty = document.createElement('div');
		empty.innerHTML = '<p>Text</p>';
		document.body.appendChild(empty);

		expect(focusFirstTabbable(empty)).toBe(false);

		empty.remove();
	});
});
