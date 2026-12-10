import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type ScrollRegionFocus, installScrollRegionFocus, syncScrollRegion } from './scroll-region.utils';

// jsdom does no layout: give the region the sizes of one that overflows, or not
const setSize = (element: HTMLElement, scrollHeight: number, clientHeight: number): void => {
	Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight });
	Object.defineProperty(element, 'clientHeight', { configurable: true, value: clientHeight });
	element.style.overflowY = 'auto';
};

// The content grows with no change to the region's own attributes
const setScrollHeight = (element: HTMLElement, scrollHeight: number): void => {
	Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight });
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

	it('does not count controls with a negative tab index as focusable content', () => {
		region.innerHTML = '<button tabindex="-1">Skipped</button><input tabindex="-1" />';
		setSize(region, 600, 200);

		syncScrollRegion(region, () => 'Scrollable content');

		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('counts only rendered controls as focusable content', () => {
		region.innerHTML = '<div style="display: none"><button>Hidden</button></div><button style="visibility: hidden">Invisible</button>';
		setSize(region, 600, 200);

		syncScrollRegion(region, () => 'Scrollable content');

		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('does not count controls the browser reports as unrendered, such as inside content-visibility: hidden', () => {
		region.innerHTML = '<div style="content-visibility: hidden"><button>Skipped</button></div>';
		// jsdom has no layout, so stand in for the browser's answer
		(region.querySelector('button') as HTMLElement & { checkVisibility: () => boolean }).checkVisibility = () => false;
		setSize(region, 600, 200);

		syncScrollRegion(region, () => 'Scrollable content');

		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('renames a region it labelled when the label changes', () => {
		setSize(region, 600, 200);
		syncScrollRegion(region, () => 'Scrollable table');

		syncScrollRegion(region, () => 'Posuvná tabulka');

		expect(region.getAttribute('aria-label')).toBe('Posuvná tabulka');
		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('leaves a region someone else made focusable alone', () => {
		region.setAttribute('tabindex', '-1');
		setSize(region, 600, 200);

		syncScrollRegion(region, () => 'Scrollable content');

		expect(region.getAttribute('tabindex')).toBe('-1');
		expect(region.hasAttribute('role')).toBe(false);
	});
});

describe('installScrollRegionFocus', () => {
	let root: HTMLElement;
	let region: HTMLElement;
	let watcher: ScrollRegionFocus;

	// The watcher syncs on the frame after a change
	const frame = (): Promise<void> => new Promise((resolve) => setTimeout(() => window.requestAnimationFrame(() => resolve()), 0));

	beforeEach(() => {
		root = document.createElement('div');
		root.innerHTML = '<div class="wrap"><div class="region"><button>Edit</button></div></div>';
		document.body.appendChild(root);

		region = root.querySelector<HTMLElement>('.region') as HTMLElement;
		setSize(region, 600, 200);
	});

	afterEach(() => {
		watcher.uninstall();
		root.remove();
		vi.unstubAllGlobals();
	});

	it('syncs again when a control inside stops being focusable', async () => {
		watcher = installScrollRegionFocus([{ selector: '.region', label: () => 'Scrollable content' }], root);
		await frame();
		expect(region.hasAttribute('tabindex')).toBe(false);

		region.querySelector('button')?.setAttribute('disabled', '');
		await frame();

		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('syncs again when a region is shown, as a drawer reopens with v-show', async () => {
		region.innerHTML = '<p>Line</p>';
		setSize(region, 200, 200);

		watcher = installScrollRegionFocus([{ selector: '.region' }], root);
		await frame();
		expect(region.hasAttribute('tabindex')).toBe(false);

		setScrollHeight(region, 600);
		root.querySelector<HTMLElement>('.wrap')?.style.setProperty('display', 'block');
		await frame();

		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('syncs again when a region resizes with no change in the document', async () => {
		let onResize: () => void = () => {};

		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(callback: () => void) {
					onResize = callback;
				}

				observe(): void {}

				unobserve(): void {}

				disconnect(): void {}
			}
		);

		region.innerHTML = '<p>Line</p>';
		setSize(region, 200, 200);

		watcher = installScrollRegionFocus([{ selector: '.region' }], root);
		await frame();
		expect(region.hasAttribute('tabindex')).toBe(false);

		setScrollHeight(region, 600);
		onResize();
		await frame();

		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('names a region several targets match by the first of them', async () => {
		region.innerHTML = '<p>Line</p>';

		watcher = installScrollRegionFocus(
			[
				{ selector: '.wrap .region', label: () => 'Scrollable table' },
				{ selector: '.region', label: () => 'Scrollable content' },
			],
			root
		);
		await frame();

		expect(region.getAttribute('aria-label')).toBe('Scrollable table');

		watcher.refresh();
		await frame();

		expect(region.getAttribute('aria-label')).toBe('Scrollable table');
	});

	it('syncs again when only the text inside a region changes', async () => {
		region.innerHTML = '<p>Line</p>';
		setSize(region, 200, 200);

		watcher = installScrollRegionFocus([{ selector: '.region' }], root);
		await frame();
		expect(region.hasAttribute('tabindex')).toBe(false);

		setScrollHeight(region, 600);
		(region.querySelector('p')?.firstChild as Text).data = 'A much longer line';
		await frame();

		expect(region.getAttribute('tabindex')).toBe('0');
	});

	it('renames its regions on refresh, as when the language changes', async () => {
		let name = 'Scrollable content';

		region.innerHTML = '<p>Line</p>';

		watcher = installScrollRegionFocus([{ selector: '.region', label: () => name }], root);
		await frame();
		expect(region.getAttribute('aria-label')).toBe('Scrollable content');

		name = 'Posuvný obsah';
		watcher.refresh();
		await frame();

		expect(region.getAttribute('aria-label')).toBe('Posuvný obsah');
	});
});
