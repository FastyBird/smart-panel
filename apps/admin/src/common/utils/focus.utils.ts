/*
 * Focus helpers for drawers and other containers (docs/admin-ui-design-spec.md, section 6).
 */

const TABBABLE_SELECTOR = [
	'a[href]',
	'button:not([disabled])',
	'input:not([disabled]):not([type="hidden"])',
	'select:not([disabled])',
	'textarea:not([disabled])',
	'[contenteditable="true"]',
	'[tabindex]:not([disabled])',
].join(',');

/** The element is rendered and not hidden from the user or from assistive technology */
export const isVisible = (element: HTMLElement): boolean => {
	if (element.closest('[hidden], [aria-hidden="true"], [inert]') !== null) {
		return false;
	}

	// The browser's own check also catches elements without a layout box, such as inside a `content-visibility: hidden`
	// subtree; jsdom does not implement it, so the checks below still run there
	if (typeof element.checkVisibility === 'function' && !element.checkVisibility()) {
		return false;
	}

	const style = getComputedStyle(element);

	if (style.visibility === 'hidden') {
		return false;
	}

	for (let node: HTMLElement | null = element; node !== null; node = node.parentElement) {
		if (getComputedStyle(node).display === 'none') {
			return false;
		}
	}

	return true;
};

/** The controls in a container that Tab reaches, in document order */
export const getTabbableElements = (container: HTMLElement): HTMLElement[] =>
	Array.from(container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)).filter((element) => element.tabIndex >= 0 && isVisible(element));

/**
 * Focuses the first control in a container; false when it has none. `preventScroll` keeps the browser from scrolling
 * the control into view, which a container that is still sliding in needs: scrolling its off-screen control into view
 * scrolls the overlay instead and moves the container to its end position at once
 */
export const focusFirstTabbable = (container: HTMLElement, options: { preventScroll?: boolean } = {}): boolean => {
	for (const element of getTabbableElements(container)) {
		element.focus({ preventScroll: options.preventScroll ?? false });

		if (document.activeElement === element) {
			return true;
		}
	}

	return false;
};
