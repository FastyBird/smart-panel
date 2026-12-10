/*
 * Keyboard users scroll a region by tabbing to it (docs/admin-ui-design-spec.md, section 6; axe
 * `scrollable-region-focusable`). A region that scrolls and holds nothing focusable joins the Tab order, with a name;
 * a region with links, buttons or fields inside does not, since tabbing through them scrolls it already.
 */
import { isVisible } from './focus.utils';

/** A region the watcher looks after, and the name it gets when it has to join the Tab order */
export type ScrollRegionTarget = {
	selector: string;
	/** `role="region"` and this `aria-label`; leave it out for an element with a role of its own, such as `main` */
	label?: () => string;
};

const FOCUSABLE_SELECTOR = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[contenteditable="true"]',
	'[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(',');

/** Attributes that change whether a region scrolls or what inside it Tab reaches: `class` and `style` cover `v-show` */
const WATCHED_ATTRIBUTES = ['class', 'style', 'hidden', 'inert', 'aria-hidden', 'disabled', 'tabindex', 'contenteditable', 'href', 'type'];

/** Marks the attributes the watcher added, so it only ever takes back its own */
const MARK = 'data-fb-scroll-focus';

const scrolls = (element: HTMLElement): boolean => {
	const style = getComputedStyle(element);

	const scrollsY = /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
	const scrollsX = /(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1;

	return scrollsY || scrollsX;
};

// Only what Tab reaches counts: a region holding nothing but hidden controls, or controls taken out of the Tab order
// with a negative tab index, still needs a Tab stop of its own
const hasFocusableContent = (element: HTMLElement): boolean =>
	Array.from(element.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).some(
		(child) => child.getAttribute(MARK) === null && child.tabIndex >= 0 && isVisible(child)
	);

const release = (element: HTMLElement): void => {
	const added = element.getAttribute(MARK);

	if (added === null) {
		return;
	}

	element.removeAttribute('tabindex');

	if (added === 'labelled') {
		element.removeAttribute('role');
		element.removeAttribute('aria-label');
	}

	element.removeAttribute(MARK);
};

/** Adds or takes back the Tab stop of one region */
export const syncScrollRegion = (element: HTMLElement, label?: () => string): void => {
	const owned = element.getAttribute(MARK) !== null;

	// Someone else made it focusable on purpose: leave it
	if (!owned && element.hasAttribute('tabindex')) {
		return;
	}

	if (!scrolls(element) || hasFocusableContent(element)) {
		release(element);

		return;
	}

	if (owned) {
		// The name follows the language
		if (element.getAttribute(MARK) === 'labelled' && label !== undefined) {
			const name = label();

			if (element.getAttribute('aria-label') !== name) {
				element.setAttribute('aria-label', name);
			}
		}

		return;
	}

	element.setAttribute('tabindex', '0');

	if (label !== undefined && !element.hasAttribute('role')) {
		element.setAttribute('role', 'region');
		element.setAttribute('aria-label', label());
		element.setAttribute(MARK, 'labelled');
	} else {
		element.setAttribute(MARK, 'focus');
	}
};

/** The installed watcher: `refresh` syncs the regions again, for a change it cannot see, such as the language */
export type ScrollRegionFocus = {
	refresh: () => void;
	uninstall: () => void;
};

/**
 * Watches the document for the given regions and keeps their Tab stops right as content, attributes and sizes change.
 * A region several targets match is synced once, by the first of them.
 */
export const installScrollRegionFocus = (targets: ScrollRegionTarget[], root: HTMLElement = document.body): ScrollRegionFocus => {
	let frame: number | null = null;

	const schedule = (): void => {
		if (frame === null) {
			frame = window.requestAnimationFrame(sync);
		}
	};

	const observer = new MutationObserver(schedule);

	// A region can start or stop scrolling with no change in the document: a container resizing, for one
	const resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
	let observed = new Set<HTMLElement>();

	function sync(): void {
		frame = null;

		const regions = new Set<HTMLElement>();

		for (const target of targets) {
			root.querySelectorAll<HTMLElement>(target.selector).forEach((element) => {
				// The first target that matches a region names it, so list the specific ones before the generic ones
				if (regions.has(element)) {
					return;
				}

				regions.add(element);

				syncScrollRegion(element, target.label);
			});
		}

		if (resizeObserver !== null) {
			observed.forEach((element) => {
				if (!regions.has(element)) {
					resizeObserver.unobserve(element);
				}
			});

			regions.forEach((element) => {
				if (!observed.has(element)) {
					resizeObserver.observe(element);
				}
			});
		}

		observed = regions;

		// What the sync just wrote is no news to it
		observer.takeRecords();
	}

	// `characterData`: a text node that grows can make a fixed-height region overflow with no other change
	observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: WATCHED_ATTRIBUTES });
	window.addEventListener('resize', schedule);
	root.addEventListener('transitionend', schedule);

	schedule();

	return {
		refresh: schedule,
		uninstall: (): void => {
			observer.disconnect();
			resizeObserver?.disconnect();
			window.removeEventListener('resize', schedule);
			root.removeEventListener('transitionend', schedule);

			if (frame !== null) {
				window.cancelAnimationFrame(frame);

				frame = null;
			}
		},
	};
};
