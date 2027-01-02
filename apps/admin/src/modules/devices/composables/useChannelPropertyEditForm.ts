import { type Reactive, computed, reactive, ref, toRaw, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import type { FormInstance } from 'element-plus';
import { isEqual } from 'lodash';

import { deepClone, injectStoresManager, useFlashMessage, useLogger } from '../../../common';
import {
	DevicesModuleChannelPropertyCategory,
	DevicesModuleChannelPropertyDataType,
	DevicesModuleChannelPropertyPermissions,
} from '../../../openapi.constants';
import { FormResult, type FormResultType } from '../devices.constants';
import { DevicesApiException, DevicesValidationException } from '../devices.exceptions';
import { channelChannelsPropertiesSpecificationMappers } from '../devices.mapping';
import { isManagedDisplay } from '../managed-display';
import { ChannelPropertyEditFormSchema } from '../schemas/channels.properties.schemas';
import type { IChannelPropertyEditForm } from '../schemas/channels.properties.types';
import type { IChannelProperty } from '../store/channels.properties.store.types';
import type { IChannel } from '../store/channels.store.types';
import { channelsPropertiesStoreKey } from '../store/keys';

import type { IUseChannelPropertyEditForm } from './types';
import { useChannels } from './useChannels';
import { useChannelsPropertiesPlugin } from './useChannelsPropertiesPlugin';

interface IUseChannelPropertyEditFormProps {
	property: IChannelProperty;
	messages?: { success?: string; error?: string };
}

export const useChannelPropertyEditForm = <TForm extends IChannelPropertyEditForm = IChannelPropertyEditForm>({
	property,
	messages,
}: IUseChannelPropertyEditFormProps): IUseChannelPropertyEditForm<TForm> => {
	const storesManager = injectStoresManager();

	const { element } = useChannelsPropertiesPlugin({ type: property.type });

	const propertiesStore = storesManager.getStore(channelsPropertiesStoreKey);

	const { channels, fetchChannels, areLoading: loadingChannels } = useChannels();

	const { t } = useI18n();

	const flashMessage = useFlashMessage();
	const logger = useLogger();

	const formResult = ref<FormResultType>(FormResult.NONE);

	let timer: number;

	let enumValues: string[] = [];
	let minValue: number | undefined = undefined;
	let maxValue: number | undefined = undefined;

	if (property.dataType === DevicesModuleChannelPropertyDataType.enum) {
		enumValues = property.format ? property.format.map((item) => item?.toString() || '') : [];
	} else if (
		[
			DevicesModuleChannelPropertyDataType.char,
			DevicesModuleChannelPropertyDataType.uchar,
			DevicesModuleChannelPropertyDataType.short,
			DevicesModuleChannelPropertyDataType.ushort,
			DevicesModuleChannelPropertyDataType.int,
			DevicesModuleChannelPropertyDataType.uint,
			DevicesModuleChannelPropertyDataType.float,
		].includes(property.dataType)
	) {
		if (Array.isArray(property.format) && property.format.length === 2) {
			minValue = property.format[0] as number;
			maxValue = property.format[1] as number;
		}
	}

	const channel = computed<IChannel | null>((): IChannel | null => {
		return channels.value.find((channel) => channel.id === property.channel) ?? null;
	});

	const existingProperties = computed<DevicesModuleChannelPropertyCategory[]>((): DevicesModuleChannelPropertyCategory[] => {
		return channel.value
			? propertiesStore
					.findForChannel(channel.value.id)
					.filter((row) => row.id !== property.id)
					.map((row) => row.category)
			: [];
	});

	const mappedCategories = computed<{ required: DevicesModuleChannelPropertyCategory[]; optional: DevicesModuleChannelPropertyCategory[] } | null>(
		(): { required: DevicesModuleChannelPropertyCategory[]; optional: DevicesModuleChannelPropertyCategory[] } | null => {
			if (!channel.value || isManagedDisplay(property) || isManagedDisplay(channel.value)) {
				return null;
			}

			return channelChannelsPropertiesSpecificationMappers[channel.value.category] ?? null;
		}
	);

	const categoriesOptions = computed<{ value: DevicesModuleChannelPropertyCategory; label: string }[]>(
		(): { value: DevicesModuleChannelPropertyCategory; label: string }[] => {
			if (mappedCategories.value === null) {
				return [];
			}

			return Object.values(DevicesModuleChannelPropertyCategory)
				.filter((value) => mappedCategories.value?.required.includes(value) || mappedCategories.value?.optional.includes(value))
				.filter((value) => !existingProperties.value.includes(value))
				.map((value) => ({
					value,
					label: t(`devicesModule.categories.channelsProperties.${value}`),
				}));
		}
	);

	const channelsOptions = computed<{ value: IChannel['id']; label: string }[]>((): { value: IChannel['id']; label: string }[] => {
		return channels.value.filter((channel) => !isManagedDisplay(channel)).map((channel) => ({ value: channel.id, label: channel.name }));
	});

	const permissionsOptions: { value: DevicesModuleChannelPropertyPermissions; label: string }[] = Object.values(
		DevicesModuleChannelPropertyPermissions
	).map((value) => ({
		value,
		label: t(`devicesModule.permissions.${value}`),
	}));

	const dataTypesOptions: { value: DevicesModuleChannelPropertyDataType; label: string }[] = Object.values(DevicesModuleChannelPropertyDataType).map(
		(value) => ({
			value,
			label: t(`devicesModule.dataTypes.${value}`),
		})
	);

	const model = reactive<TForm>({
		...property,
		format: toRaw(property.format),
		value: (property.value as { value?: string | number | boolean | null } | null)?.value ?? null,
		enumValues,
		minValue,
		maxValue,
		enterValue: false,
	} as unknown as TForm);

	let initialModel: Reactive<TForm> = deepClone<Reactive<TForm>>(toRaw(model));

	const formEl = ref<FormInstance | undefined>(undefined);

	const formChanged = ref<boolean>(false);

	const submit = async (): Promise<'added' | 'saved'> => {
		if (isManagedDisplay(property) || isManagedDisplay(channel.value)) {
			throw new DevicesValidationException('Display descriptors belong to Displays.');
		}

		const isDraft = property.draft;

		const errorMessage =
			messages && messages.error
				? messages.error
				: property.draft
					? t('devicesModule.messages.channelsProperties.notCreated', {
							property: property.name ?? t(`devicesModule.categories.channelsProperties.${property.category}`),
						})
					: t('devicesModule.messages.channelsProperties.notEdited', {
							property: property.name ?? t(`devicesModule.categories.channelsProperties.${property.category}`),
						});

		formEl.value!.clearValidate();

		const valid = await formEl.value!.validate();

		if (!valid) throw new DevicesValidationException('Form not valid');

		if (model.name === '') {
			model.name = null;
		}

		if (property.dataType === DevicesModuleChannelPropertyDataType.enum) {
			model.format = model.enumValues;
		} else if (
			[
				DevicesModuleChannelPropertyDataType.char,
				DevicesModuleChannelPropertyDataType.uchar,
				DevicesModuleChannelPropertyDataType.short,
				DevicesModuleChannelPropertyDataType.ushort,
				DevicesModuleChannelPropertyDataType.int,
				DevicesModuleChannelPropertyDataType.uint,
				DevicesModuleChannelPropertyDataType.float,
			].includes(property.dataType)
		) {
			model.format = [model.minValue ?? null, model.maxValue ?? null];
		}

		if (!model.enterValue) {
			delete model.value;
		}

		const parsedModel = (element.value?.schemas?.channelPropertyEditFormSchema || ChannelPropertyEditFormSchema).safeParse(model);

		if (!parsedModel.success) {
			logger.error('Schema validation failed with:', parsedModel.error);

			throw new DevicesValidationException('Failed to validate edit channel property model.');
		}

		formResult.value = FormResult.WORKING;

		try {
			await propertiesStore.edit({
				id: property.id,
				channelId: property.channel,
				data: {
					...parsedModel.data,
					type: property.type,
				},
			});

			if (property.draft) {
				await propertiesStore.save({
					id: property.id,
					channelId: property.channel,
				});
			}
		} catch (error: unknown) {
			formResult.value = FormResult.ERROR;

			timer = window.setTimeout(clear, 2000);

			if (error instanceof DevicesApiException && error.code === 422) {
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
				t(messages && messages.success ? messages.success : 'devicesModule.messages.channelsProperties.created', {
					property: property.name ?? t(`devicesModule.categories.channelsProperties.${property.category}`),
				})
			);

			return 'added';
		}

		flashMessage.success(
			t(messages && messages.success ? messages.success : 'devicesModule.messages.channelsProperties.edited', {
				property: property.name ?? t(`devicesModule.categories.channelsProperties.${property.category}`),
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

	fetchChannels().catch(() => {
		// Could be ignored
	});

	watch(model, (): void => {
		formChanged.value = !isEqual(toRaw(model), initialModel);
	});

	return {
		categoriesOptions,
		channelsOptions,
		permissionsOptions,
		dataTypesOptions,
		model,
		formEl,
		formChanged,
		submit,
		clear,
		formResult,
		loadingChannels,
	};
};
