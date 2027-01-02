import { type Reactive, computed, reactive, ref, toRaw, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import type { FormInstance } from 'element-plus';
import { isEqual } from 'lodash';

import { type IModuleElement, deepClone, injectStoresManager, useFlashMessage, useLogger } from '../../../common';
import { CONFIG_MODULE_MODULE_TYPE, FormResult, type FormResultType } from '../config.constants';
import { ConfigApiException, ConfigValidationException } from '../config.exceptions';
import type { IModulesComponents, IModulesSchemas } from '../config.types';
import { ConfigModuleEditFormSchema } from '../schemas/modules.schemas';
import type { IConfigModuleEditForm } from '../schemas/modules.types';
import type { IConfigModule } from '../store/config-modules.store.types';
import { configModulesStoreKey } from '../store/keys';

import type { IUseConfigModuleEditForm } from './types';
import { useModule } from './useModule';

interface IUseConfigModuleEditFormProps<TForm> {
	config: IConfigModule;
	messages?: { success?: string; error?: string };
	/**
	 * Fields that change by themselves too, while the form is open. They are sent only when they were changed here, so that
	 * saving something else does not put an old value back
	 */
	sendOnlyChanged?: (keyof TForm)[];
}

export const useConfigModuleEditForm = <TForm extends IConfigModuleEditForm = IConfigModuleEditForm>({
	config,
	messages,
	sendOnlyChanged = [],
}: IUseConfigModuleEditFormProps<TForm>): IUseConfigModuleEditForm<TForm> => {
	const storesManager = injectStoresManager();

	const { module } = useModule({ name: config.type });

	const element = computed<IModuleElement<IModulesComponents, IModulesSchemas> | undefined>(
		(): IModuleElement<IModulesComponents, IModulesSchemas> | undefined => {
			return module.value?.elements?.find((element) => element.type === CONFIG_MODULE_MODULE_TYPE);
		}
	);

	const configModulesStore = storesManager.getStore(configModulesStoreKey);

	const { t } = useI18n();

	const flashMessage = useFlashMessage();
	const logger = useLogger();

	const formResult = ref<FormResultType>(FormResult.NONE);

	let timer: number;

	const model = reactive<TForm>(config as unknown as TForm);

	let initialModel: Reactive<TForm> = deepClone<Reactive<TForm>>(toRaw(model));

	const formEl = ref<FormInstance | undefined>(undefined);

	const formChanged = ref<boolean>(false);

	/** The page stays open after a save, so the form goes on from what the backend has confirmed */
	const reconcile = (saved: IConfigModule): void => {
		const current = model as unknown as Record<string, unknown>;
		const next = deepClone(toRaw(saved)) as unknown as Record<string, unknown>;

		for (const key of Object.keys(current)) {
			if (!(key in next)) {
				delete current[key];
			}
		}

		Object.assign(current, next);

		initialModel = deepClone<Reactive<TForm>>(toRaw(model));
		formChanged.value = false;
	};

	/** Checks the fields and gives what is to be saved, or throws */
	const validate = async (): Promise<IConfigModuleEditForm> => {
		formEl.value!.clearValidate();

		const valid = await formEl.value!.validate();

		if (!valid) throw new ConfigValidationException('Form not valid');

		const parsedModel = (element.value?.schemas?.moduleConfigEditFormSchema || ConfigModuleEditFormSchema).safeParse(model);

		if (!parsedModel.success) {
			logger.error('Schema validation failed with:', parsedModel.error);

			throw new ConfigValidationException('Failed to validate create module model.');
		}

		return parsedModel.data;
	};

	const submit = async (): Promise<'saved'> => {
		const errorMessage = messages && messages.error ? messages.error : t('configModule.messages.configModule.notEdited');

		// The page stays open after a save: the timer of the last one must not end this one early
		window.clearTimeout(timer);

		// Under way from here, not only once the request is sent: the fields may take a while to validate, and what is being
		// saved must not be sent twice or discarded meanwhile
		formResult.value = FormResult.WORKING;

		let data: IConfigModuleEditForm;

		try {
			data = await validate();
		} catch (error: unknown) {
			clear();

			throw error;
		}

		// Undefined says "leave it as it is"
		const unchanged = Object.fromEntries(
			sendOnlyChanged
				.filter((field) => isEqual(toRaw(model)[field as keyof typeof model], initialModel[field as keyof typeof model]))
				.map((field) => [field, undefined])
		);

		let saved: IConfigModule;

		try {
			saved = await configModulesStore.edit({
				data: {
					...data,
					...unchanged,
					type: config.type,
				},
			});
		} catch (error: unknown) {
			formResult.value = FormResult.ERROR;

			timer = window.setTimeout(clear, 2000);

			if (error instanceof ConfigApiException && error.code === 422) {
				flashMessage.error(error.message);
			} else {
				flashMessage.error(errorMessage);
			}

			throw error;
		}

		reconcile(saved);

		formResult.value = FormResult.OK;

		timer = window.setTimeout(clear, 2000);

		flashMessage.success(t(messages && messages.success ? messages.success : 'configModule.messages.configModule.edited'));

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
