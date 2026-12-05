import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { syncScrollRegion } from './scroll-region.utils';

// jsdom does no layout: give the region the sizes of one that overflows, or not
const setSize = (element: HTMLElement, scrollHeight: number, clientHeight: number): void => {
	Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight });
	Object.defineProperty(element, 'clientHeight', { configurable: true, value: clientHeight });
	element.style.overflowY = 'auto';
};

describe('syncScrollRegion', () => {
	let region: HTMLElement;

	beforeEach(() => {
		region = document.createElement('div');
		region.innerHTML = '<p>Line</p>';
		document.body.appendChild(region);
	});

	afterEach(() => {
		region.remove();
	});

	it('makes a scrolling region with nothing focusable a named Tab stop', () => {
		setSize(region, 600, 200);

		syncScrollRegion(region, () => 'Scrollable table');

		expect(region.getAttribute('tabindex')).toBe('0');
		expect(region.getAttribute('role')).toBe('region');
		expect(region.getAttribute('aria-label')).toBe('Scrollable table');
	});

	it('keeps the role of an element that has one, such as main', () => {
		const main = document.createElement('main');
		main.innerHTML = '<p>Line</p>';
		document.body.appendChild(main);
		setSize(main, 600, 200);

		syncScrollRegion(main);

		expect(main.getAttribute('tabindex')).toBe('0');
		expect(main.hasAttribute('role')).toBe(false);
		expect(main.hasAttribute('aria-label')).toBe(false);

		main.remove();
	});

	it('skips a region that does not scroll', () => {
		setSize(region, 200, 200);

		syncScrollRegion(region, () => 'Scrollable content');

		expect(region.hasAttribute('tabindex')).toBe(false);
	});

	it('skips a region with focusable content, and takes its own Tab stop back when content arrives', () => {
		setSize(region, 600, 200);
		syncScrollRegion(region, () => 'Scrollable content');
		expect(region.getAttribute('tabindex')).toBe('0');

		region.appendChild(document.createElement('button'));
		syncScrollRegion(region, () => 'Scrollable content');

		expect(region.hasAttribute('tabindex')).toBe(false);
		expect(region.hasAttribute('role')).toBe(false);
		expect(region.hasAttribute('aria-label')).toBe(false);
	});

	it('leaves a region someone else made focusable alone', () => {
		region.setAttribute('tabindex', '-1');
		setSize(region, 600, 200);

		syncScrollRegion(region, () => 'Scrollable content');

		expect(region.getAttribute('tabindex')).toBe('-1');
		expect(region.hasAttribute('role')).toBe(false);
	});
});
