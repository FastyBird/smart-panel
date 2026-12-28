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
	/** Back to the list */
	leave: () => void;
}

/**
 * What the page of a new scene and the page of an existing one share: the state of the form in it and the way out.
 * Leaving in any way (Back, Discard, a breadcrumb, the menu, the browser) asks first while there are unsaved changes.
 */
export const useSceneEditorPage = (): IUseSceneEditorPage => {
	const { t } = useI18n();
	const router = useRouter();

	const remoteFormSubmit = ref<boolean>(false);
	const remoteFormResult = ref<FormResultType>(FormResult.NONE);
	const formChanged = ref<boolean>(false);

	// The form still counts its values as changes right after they were saved
	let saved = false;

	const leave = (): void => {
		void router.push({ name: RouteNames.SCENES });
	};

	const unsaved = (): boolean => !saved && formChanged.value;

	const confirmLeave = async (): Promise<boolean> => {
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
		if (unsaved()) {
			event.preventDefault();
			// Still what some browsers need to show their prompt
			event.returnValue = '';
		}
	});

	watch(remoteFormResult, async (result: FormResultType): Promise<void> => {
		if (result !== FormResult.OK) {
			return;
		}

		saved = true;

		// A guard can keep the page open (the session could not be refreshed): what is changed from here on is unsaved
		try {
			saved = !(await router.push({ name: RouteNames.SCENES }));
		} catch {
			saved = false;
		}
	});

	return {
		remoteFormSubmit,
		remoteFormResult,
		formChanged,
		saving: computed<boolean>((): boolean => remoteFormResult.value === FormResult.WORKING),
		leave,
	};
};
