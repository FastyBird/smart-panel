<template>
	<!-- Template 4: the add and edit form over its list. A 640 px drawer from tablet landscape (full width on tablet
	     portrait); docked beside the list on wide, without a scrim. On phone the form is its own route, so this
	     renders only the list, except for a panel without a route (list adjustment), which takes a full-width drawer -->
	<div
		ref="rootEl"
		class="flex gap-4 flex-1 min-h-0"
		data-test-id="edit-drawer-layout"
	>
		<div class="flex flex-col flex-1 min-w-0 min-h-0">
			<slot />
		</div>

		<!-- Docked, the form is part of the page: no focus trap, but it takes the focus when it opens, Escape closes it
		     and the focus goes back to what opened it (spec section 6) -->
		<aside
			v-if="editDrawer.mode.value === 'docked' && props.open"
			ref="dockedEl"
			:style="{ width: `${EDIT_DRAWER_WIDTH}px` }"
			class="flex flex-col shrink-0 overflow-hidden rounded-lg border border-solid border-light bg-surface"
			data-test-id="edit-drawer-docked"
			@keydown.capture="onDockedKeydown"
		>
			<app-bar-scope @close="emit('close')">
				<div
					class="contents"
					data-edit-drawer-form
				>
					<slot name="form" />
				</div>
			</app-bar-scope>
		</aside>

		<!-- The drawer traps the focus, closes on Escape and gives the focus back to its opener (Element Plus) -->
		<el-drawer
			v-if="editDrawer.mode.value === 'drawer' || (editDrawer.mode.value === 'page' && props.routeless)"
			:model-value="props.open"
			:show-close="false"
			:size="editDrawer.drawerSize.value"
			:with-header="false"
			:before-close="onBeforeClose"
			data-test-id="edit-drawer"
		>
			<app-bar-scope @close="emit('close')">
				<div
					v-if="props.open"
					class="contents"
					data-edit-drawer-form
				>
					<slot name="form" />
				</div>
			</app-bar-scope>
		</el-drawer>
	</div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';

import { ElDrawer } from 'element-plus';

import { EDIT_DRAWER_WIDTH, type EditDrawerMode, useEditDrawer } from '../composables/useEditDrawer';
import { OVERLAY_SELECTOR, fieldUsesEscape } from '../utils/escape-relay.utils';
import { focusFirstTabbable } from '../utils/focus.utils';

import AppBarScope from './app-bar-scope.vue';
import type { EditDrawerLayoutProps } from './edit-drawer-layout.types';

defineOptions({
	name: 'EditDrawerLayout',
});

const props = withDefaults(defineProps<EditDrawerLayoutProps>(), {
	beforeClose: undefined,
	routeless: false,
});

const emit = defineEmits<{
	(e: 'close'): void;
}>();

const editDrawer = useEditDrawer();

const rootEl = ref<HTMLElement | null>(null);
const dockedEl = ref<HTMLElement | null>(null);

const onBeforeClose = (done: () => void): void => {
	if (props.beforeClose) {
		props.beforeClose(done);
	} else {
		emit('close');
	}
};

const onDockedKeydown = (event: KeyboardEvent): void => {
	if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) {
		return;
	}

	if (event.target instanceof HTMLElement && fieldUsesEscape(event.target)) {
		return;
	}

	// A dialog opened from the form and rendered inside it (no `append-to-body`) closes on its own Escape
	const dialog = event.target instanceof HTMLElement ? event.target.closest(OVERLAY_SELECTOR) : null;

	if (dialog !== null && dockedEl.value?.contains(dialog)) {
		return;
	}

	// This Escape is spent: if the guard opens a discard prompt, the same key must not reach the prompt's own Escape
	// listener on `document` and cancel it at once
	event.stopPropagation();

	// Docked there is no drawer for `done` to hide: the host's close handler leaves the form itself
	onBeforeClose((): void => {});
};

// A form can render a while after its drawer opens (a plugin's form loads on demand, through Suspense, at the speed of
// the connection), so the first control is looked for again on every change in the layout until one turns up, the
// user takes the focus elsewhere or the form closes
let focusFrame: number | null = null;
let focusObserver: MutationObserver | null = null;
let focusPending = false;

// Once the user presses a key or the pointer while the form is still loading, the focus is theirs: a field that
// appears later must not take it from wherever they moved it
const onUserInput = (): void => {
	cancelFocus();
};

// The same once the focus moves anywhere but the form by other means, such as another part of the app focusing a
// control, in the drawer's bar as much as outside the drawer. The one move that leaves the attempt running is the
// drawer's focus trap settling in: it focuses its own container or a hidden start element, neither of them in the
// Tab order (`tabindex="-1"`)
const onFocusIn = (event: FocusEvent): void => {
	if (!(event.target instanceof HTMLElement)) {
		return;
	}

	const form = formContainer();

	if (form !== null && form.contains(event.target)) {
		return;
	}

	const panel = dockedEl.value ?? rootEl.value?.querySelector<HTMLElement>('[data-test-id="edit-drawer"]') ?? null;
	const trapSettling = panel !== null && panel.contains(event.target) && event.target.tabIndex < 0;

	if (!trapSettling) {
		cancelFocus();
	}
};

function cancelFocus(): void {
	if (focusFrame !== null) {
		window.cancelAnimationFrame(focusFrame);

		focusFrame = null;
	}

	focusObserver?.disconnect();
	focusObserver = null;
	focusPending = false;

	document.removeEventListener('keydown', onUserInput, true);
	document.removeEventListener('pointerdown', onUserInput, true);
	document.removeEventListener('focusin', onFocusIn, true);
}

const formContainer = (): HTMLElement | null => {
	if (dockedEl.value) {
		return dockedEl.value.querySelector<HTMLElement>('[data-edit-drawer-form]');
	}

	return rootEl.value?.querySelector<HTMLElement>('[data-test-id="edit-drawer"] [data-edit-drawer-form]') ?? null;
};

// Watches the layout for the form to appear; the layout itself is not there yet when the form opens with it
const observeForm = (): void => {
	if (focusObserver !== null || !rootEl.value) {
		return;
	}

	// `disabled` and the like: a form can render its fields first and enable them once its data is in
	focusObserver = new MutationObserver(tryFocusForm);
	focusObserver.observe(rootEl.value, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['disabled', 'hidden', 'inert', 'style', 'class', 'tabindex'],
	});
};

/** One attempt on the next frame */
function tryFocusForm(): void {
	if (!focusPending || focusFrame !== null) {
		return;
	}

	focusFrame = window.requestAnimationFrame((): void => {
		focusFrame = null;

		observeForm();

		const form = formContainer();

		if (form === null) {
			return;
		}

		// Without scrolling: the drawer is still sliding in from beyond the window's edge, so scrolling its first control
		// into view scrolls the overlay instead, which puts the drawer in its end position at once and swallows the slide
		// (#1861). The form has just opened, so its first control is at its top and in view once the drawer is in
		if ((document.activeElement instanceof Node && form.contains(document.activeElement)) || focusFirstTabbable(form, { preventScroll: true })) {
			cancelFocus();
		}
	});
}

/**
 * Puts the focus on the form's first control, so Tab goes on through the form rather than around the drawer's bar.
 * Leaves it alone once the user has moved it into the form, pressed a key or the pointer while the form loads, or
 * the focus has gone anywhere else but the drawer's own start.
 */
const focusForm = (): void => {
	cancelFocus();

	focusPending = true;

	document.addEventListener('keydown', onUserInput, true);
	document.addEventListener('pointerdown', onUserInput, true);
	document.addEventListener('focusin', onFocusIn, true);

	observeForm();
	tryFocusForm();
};

// What had the focus when a docked form opened, to give it back on close
let opener: HTMLElement | null = null;
let openedMode: EditDrawerMode | null = null;

watch(
	(): boolean => props.open,
	(open: boolean, wasOpen: boolean | undefined): void => {
		if (open && !wasOpen) {
			openedMode = editDrawer.mode.value;
			opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;

			cancelFocus();
			focusForm();

			return;
		}

		if (!open && wasOpen) {
			cancelFocus();

			const restoreTo = opener;
			const mode = openedMode;

			opener = null;
			openedMode = null;

			// The drawer gives the focus back on its own; the docked form is just gone, and the focus with it
			if (mode === 'docked' && restoreTo !== null) {
				window.requestAnimationFrame((): void => {
					if (restoreTo.isConnected && (document.activeElement === null || document.activeElement === document.body)) {
						restoreTo.focus();
					}
				});
			}
		}
	},
	{ immediate: true }
);

onBeforeUnmount((): void => {
	cancelFocus();
});
</script>
