import { type Reactive, reactive, ref, toRaw, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import type { FormInstance } from 'element-plus';
import { isEqual } from 'lodash';

import { deepClone, injectStoresManager, useFlashMessage, useLogger } from '../../../common';
import { FormResult, type FormResultType } from '../dashboard.constants';
import { DashboardApiException, DashboardValidationException } from '../dashboard.exceptions';
import { PageEditFormSchema } from '../schemas/pages.schemas';
import type { IPageEditForm } from '../schemas/pages.types';
import { pagesStoreKey } from '../store/keys';
import type { IPage } from '../store/pages.store.types';

import type { IUsePageEditForm } from './types';
import { usePagesPlugin } from './usePagesPlugin';

interface IUsePageEditFormProps {
	page: IPage;
	messages?: { success?: string; error?: string };
}

export const usePageEditForm = <TForm extends IPageEditForm = IPageEditForm>({ page, messages }: IUsePageEditFormProps): IUsePageEditForm<TForm> => {
	const storesManager = injectStoresManager();

	const { element } = usePagesPlugin({ type: page.type });

	const pagesStore = storesManager.getStore(pagesStoreKey);

	const { t } = useI18n();

	const flashMessage = useFlashMessage();
	const logger = useLogger();

	const formResult = ref<FormResultType>(FormResult.NONE);

	let timer: number;

	// A copy, never the store's record: what is typed here must not show up in the list, or pass for the saved value in a
	// reorder, before it is submitted
	const model = reactive<TForm>(deepClone<TForm>(page as unknown as TForm));

	let initialModel: Reactive<TForm> = deepClone<Reactive<TForm>>(toRaw(model));

	const formEl = ref<FormInstance | undefined>(undefined);

	const formChanged = ref<boolean>(false);

	const submit = async (): Promise<'added' | 'saved'> => {
		const isDraft = page.draft;

		const errorMessage =
			messages && messages.error
				? messages.error
				: page.draft
					? t('dashboardModule.messages.pages.notCreated', { page: model.title })
					: t('dashboardModule.messages.pages.notEdited', { page: model.title });

		formEl.value!.clearValidate();

		const valid = await formEl.value!.validate();

		if (!valid) throw new DashboardValidationException('Form not valid');

		const parsedModel = (element.value?.schemas?.pageEditFormSchema || PageEditFormSchema).safeParse(model);

		if (!parsedModel.success) {
			logger.error('Schema validation failed with:', parsedModel.error);

			throw new DashboardValidationException('Failed to validate edit page model.');
		}

		formResult.value = FormResult.WORKING;

		try {
			let updatedPage: IPage;

			// A saved page's order left as the form opened with is not sent: the page may have been reordered in the list
			// since, and the store keeps the order it holds now
			const orderUntouched = !page.draft && parsedModel.data.order === (initialModel as unknown as IPageEditForm).order;

			updatedPage = await pagesStore.edit({
				id: page.id,
				data: {
					...parsedModel.data,
					...(orderUntouched ? { order: undefined } : {}),
					type: page.type,
				},
			});

			if (page.draft) {
				updatedPage = await pagesStore.save({
					id: page.id,
				});
			}

			// Update model with the response from the store to ensure it's in sync
			// This ensures the form reflects the actual saved state (e.g., displays: null)
			if (updatedPage) {
				// A copy again, so later edits do not reach the store's record
				const updatedFormData = deepClone<TForm>(updatedPage as unknown as TForm);
				// Use Object.assign to update all properties, preserving reactivity
				Object.assign(model, updatedFormData);
			}
		} catch (error: unknown) {
			formResult.value = FormResult.ERROR;

			timer = window.setTimeout(clear, 2000);

			if (error instanceof DashboardApiException && error.code === 422) {
				flashMessage.error(error.message);
			} else {
				flashMessage.error(errorMessage);
			}

			throw error;
		}

		formResult.value = FormResult.OK;

		timer = window.setTimeout(clear, 2000);

		if (isDraft) {
			flashMessage.success(
				t(messages && messages.success ? messages.success : 'dashboardModule.messages.pages.created', {
					page: model.title,
				})
			);

			return 'added';
		}

		flashMessage.success(
			t(messages && messages.success ? messages.success : 'dashboardModule.messages.pages.edited', {
				page: model.title,
			})
		);

		formChanged.value = false;

		initialModel = deepClone<Reactive<TForm>>(toRaw(model));

		return 'saved';
	};

	const clear = (): void => {
		window.clearTimeout(timer);

		formResult.value = FormResult.NONE;
	};

	watch(model, (): void => {
		formChanged.value = !isEqual(toRaw(model), initialModel);
	});

	return {
		model,
		formEl,
		formChanged,
		submit,
		clear,
		formResult,
	};
};
