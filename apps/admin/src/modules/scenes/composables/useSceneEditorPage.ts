import { type ComputedRef, type Ref, computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { ElMessageBox } from 'element-plus';

import { FormResult, type FormResultType, RouteNames } from '../scenes.constants';

export interface IUseSceneEditorPage {
	remoteFormSubmit: Ref<boolean>;
	remoteFormResult: Ref<FormResultType>;
	formChanged: Ref<boolean>;
	saving: ComputedRef<boolean>;
	/** Back to the list; unsaved changes are confirmed first */
	leave: () => Promise<void>;
}

/** What the page of a new scene and the page of an existing one share: the state of the form in it and the way out */
export const useSceneEditorPage = (): IUseSceneEditorPage => {
	const { t } = useI18n();
	const router = useRouter();

	const remoteFormSubmit = ref<boolean>(false);
	const remoteFormResult = ref<FormResultType>(FormResult.NONE);
	const formChanged = ref<boolean>(false);

	const leave = async (): Promise<void> => {
		if (formChanged.value) {
			try {
				await ElMessageBox.confirm(t('scenes.texts.confirmDiscard'), t('scenes.headings.discard'), {
					confirmButtonText: t('scenes.buttons.yes.title'),
					cancelButtonText: t('scenes.buttons.no.title'),
					type: 'warning',
				});
			} catch {
				return;
			}
		}

		router.push({ name: RouteNames.SCENES });
	};

	watch(remoteFormResult, (result: FormResultType): void => {
		if (result === FormResult.OK) {
			router.push({ name: RouteNames.SCENES });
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
