/*
 * Keyboard users scroll a region by tabbing to it (docs/admin-ui-design-spec.md, section 6; axe
 * `scrollable-region-focusable`). A region that scrolls and holds nothing focusable joins the Tab order, with a name;
 * a region with links, buttons or fields inside does not, since tabbing through them scrolls it already.
 */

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
	'[tabindex]:not([tabindex="-1"])',
].join(',');

/** Marks the attributes the watcher added, so it only ever takes back its own */
const MARK = 'data-fb-scroll-focus';

const scrolls = (element: HTMLElement): boolean => {
	const style = getComputedStyle(element);

	const scrollsY = /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
	const scrollsX = /(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth + 1;

	return scrollsY || scrollsX;
};

const hasFocusableContent = (element: HTMLElement): boolean =>
	Array.from(element.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).some((child) => child.getAttribute(MARK) === null);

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

/**
 * Watches the document for the given regions and keeps their Tab stops right as content and window size change.
 * Returns the uninstaller.
 */
export const installScrollRegionFocus = (targets: ScrollRegionTarget[], root: HTMLElement = document.body): (() => void) => {
	let frame: number | null = null;

	const sync = (): void => {
		frame = null;

		for (const target of targets) {
			root.querySelectorAll<HTMLElement>(target.selector).forEach((element) => syncScrollRegion(element, target.label));
		}
	};

	const schedule = (): void => {
		if (frame === null) {
			frame = window.requestAnimationFrame(sync);
		}
	};

	const observer = new MutationObserver(schedule);

	observer.observe(root, { childList: true, subtree: true });
	window.addEventListener('resize', schedule);

	schedule();

	return (): void => {
		observer.disconnect();
		window.removeEventListener('resize', schedule);

		if (frame !== null) {
			window.cancelAnimationFrame(frame);
		}
	};
};
