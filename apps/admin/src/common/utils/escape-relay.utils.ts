/*
 * Escape closes the drawer or dialog the focus is in (docs/admin-ui-design-spec.md, section 6).
 *
 * Element Plus closes its overlays from one Escape listener on `document`. Some of its fields (select, select-v2,
 * cascader, autocomplete, color picker) stop every Escape keydown from bubbling, even with their popup closed, so
 * with the focus in one of them the drawer around it never hears the key. This relay watches each Escape twice: in
 * the capture phase, before any field sees it, and again when it bubbles to `document`. When the field swallowed it
 * although it had nothing of its own to close, the relay sends the key on to `document` once more.
 */

/** The overlays Element Plus closes on Escape: drawers, dialogs and message boxes all render `role="dialog"` */
export const OVERLAY_SELECTOR = '[role="dialog"][aria-modal="true"]';

type PendingEscape = {
	event: KeyboardEvent;
	reachedDocument: boolean;
};

const isEscape = (event: KeyboardEvent): boolean => event.key === 'Escape' || event.code === 'Escape';

/**
 * The field had something of its own for Escape to do: an open popup, or a typed filter to clear.
 * A select's input holds only what was typed (the chosen value shows beside it). A cascader's main input holds the
 * chosen label, so only its popup counts there; a multiple cascader filters in a separate search input, which holds
 * only what was typed, while `aria-expanded` stays on the main input beside it.
 */
export const fieldUsesEscape = (target: HTMLElement): boolean => {
	if (target.closest('[aria-expanded="true"]') !== null) {
		return true;
	}

	const cascader = target.closest('.el-cascader');

	if (cascader !== null) {
		if (cascader.querySelector('[aria-expanded="true"]') !== null) {
			return true;
		}

		return target instanceof HTMLInputElement && target.value !== '' && target.classList.contains('el-cascader__search-input');
	}

	return target instanceof HTMLInputElement && target.value !== '' && target.closest('.el-select, .el-select-v2') !== null;
};

/**
 * Installs the relay and returns its uninstaller. Call once for the app.
 */
export const installEscapeRelay = (doc: Document = document): (() => void) => {
	let pending: PendingEscape | null = null;
	let relaying = false;
	// Relays queued for the next task, cancelled on uninstall so none fires once the relay is gone
	const timers = new Set<ReturnType<typeof setTimeout>>();

	const onCapture = (event: KeyboardEvent): void => {
		if (relaying || !isEscape(event) || event.isComposing) {
			return;
		}

		const target = event.target;

		if (!(target instanceof HTMLElement) || target.closest(OVERLAY_SELECTOR) === null || fieldUsesEscape(target)) {
			return;
		}

		const entry: PendingEscape = { event, reachedDocument: false };

		pending = entry;

		// A task, not a microtask: microtasks run between the listeners of an event the user typed
		const timer = setTimeout((): void => {
			timers.delete(timer);

			if (pending === entry) {
				pending = null;
			}

			if (entry.reachedDocument) {
				return;
			}

			relaying = true;

			try {
				doc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
			} finally {
				relaying = false;
			}
		}, 0);

		timers.add(timer);
	};

	const onBubble = (event: KeyboardEvent): void => {
		if (pending !== null && pending.event === event) {
			pending.reachedDocument = true;
		}
	};

	doc.addEventListener('keydown', onCapture, true);
	doc.addEventListener('keydown', onBubble);

	return (): void => {
		doc.removeEventListener('keydown', onCapture, true);
		doc.removeEventListener('keydown', onBubble);

		timers.forEach((timer) => clearTimeout(timer));
		timers.clear();
		pending = null;
	};
};
