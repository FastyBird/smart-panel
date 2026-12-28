import { type ComputedRef, type Ref, computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router';

import { ElMessageBox } from 'element-plus';

import { useEventListener } from '@vueuse/core';

import { FormResult, type FormResultType, RouteNames } from '../scenes.constants';

export interface IUseSceneEditorPage {
	remoteFormSubmit: Ref<boolean>;
	remoteFormResult: Ref<FormResultType>;
	formChanged: Ref<boolean>;
	saving: ComputedRef<boolean>;
	/** The form takes no changes and no save: while one is running, and for good once a new scene was created */
	locked: ComputedRef<boolean>;
	/** Back to the list */
	leave: () => void;
}

/**
 * What the page of a new scene and the page of an existing one share: the state of the form in it and the way out.
 * Leaving in any way (Back, Discard, a breadcrumb, the menu, the browser) asks first while there are unsaved changes.
 *
 * `editableAfterSave`: whether the form can be saved once more when the page could not be left after a save. The page of
 * a new scene would create it again, so it stays locked, with every way out of it open.
 */
export const useSceneEditorPage = ({ editableAfterSave = true }: { editableAfterSave?: boolean } = {}): IUseSceneEditorPage => {
	const { t } = useI18n();
	const router = useRouter();

	const remoteFormSubmit = ref<boolean>(false);
	const remoteFormResult = ref<FormResultType>(FormResult.NONE);
	const formChanged = ref<boolean>(false);

	// Saved and on the way to the list, which a guard can hold up or refuse
	const leaving = ref<boolean>(false);

	// Saved, on a page that must not save again
	const done = ref<boolean>(false);

	// From Save until the page is left, or until the save or the leaving failed
	const saving = computed<boolean>((): boolean => leaving.value || remoteFormResult.value === FormResult.WORKING);

	const locked = computed<boolean>((): boolean => saving.value || done.value);

	const leave = (): void => {
		void router.push({ name: RouteNames.SCENES });
	};

	const running = (): boolean => saving.value && !leaving.value;

	const unsaved = (): boolean => !leaving.value && !done.value && formChanged.value;

	const confirmLeave = async (): Promise<boolean> => {
		// A save on its way cannot be taken back, so there is nothing to discard until it is answered
		if (running()) {
			return false;
		}

		if (!unsaved()) {
			return true;
		}

		try {
			await ElMessageBox.confirm(t('scenes.texts.confirmDiscard'), t('scenes.headings.discard'), {
				confirmButtonText: t('scenes.buttons.yes.title'),
				cancelButtonText: t('scenes.buttons.no.title'),
				type: 'warning',
			});
		} catch {
			return false;
		}

		return true;
	};

	onBeforeRouteLeave(confirmLeave);

	// Another scene replaces the form; a query or hash change keeps it
	onBeforeRouteUpdate((to, from): Promise<boolean> | boolean => (to.params.id === from.params.id ? true : confirmLeave()));

	// Reload, a closed tab or another site: only the browser itself can ask there
	useEventListener(window, 'beforeunload', (event: BeforeUnloadEvent): void => {
		if (running() || unsaved()) {
			event.preventDefault();
			// Still what some browsers need to show their prompt
			event.returnValue = '';
		}
	});

	watch(remoteFormResult, async (result: FormResultType): Promise<void> => {
		if (result !== FormResult.OK) {
			return;
		}

		leaving.value = true;
		done.value = !editableAfterSave;

		// A guard can keep the page open (the session could not be refreshed): it is then an editor like before
		let left = false;

		try {
			left = !(await router.push({ name: RouteNames.SCENES }));
		} catch {
			// Not left, as when it is refused
		}

		leaving.value = left;
	});

	return {
		remoteFormSubmit,
		remoteFormResult,
		formChanged,
		saving,
		locked,
		leave,
	};
};
