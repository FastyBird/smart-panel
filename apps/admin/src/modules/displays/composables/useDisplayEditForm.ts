import { type Reactive, onBeforeUnmount, reactive, ref, toRaw, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import type { FormInstance } from 'element-plus';
import { isEqual } from 'lodash';

import { deepClone, injectStoresManager, useFlashMessage } from '../../../common';
import type { NumberFormatSetting } from '../../../common/utils/number.utils';
import { type HardwareSetting, hardwareSettings } from '../display-hardware';
import { FormResult, type FormResultType } from '../displays.constants';
import { DisplaysApiException, DisplaysValidationException } from '../displays.exceptions';
import type { IDisplay } from '../store/displays.store.types';
import { displaysStoreKey } from '../store/keys';

import type { DistanceUnit, IDisplayEditForm, IUseDisplayEditForm, PrecipitationUnit, PressureUnit, TemperatureUnit, WindSpeedUnit } from './types';

interface IUseDisplayEditFormProps {
	display: IDisplay;
	canEditHardware?: (setting: HardwareSetting) => boolean;
	messages?: { success?: string; error?: string };
}

export const useDisplayEditForm = ({ display, messages, canEditHardware }: IUseDisplayEditFormProps): IUseDisplayEditForm => {
	const storesManager = injectStoresManager();

	const displaysStore = storesManager.getStore(displaysStoreKey);

	const { t } = useI18n();

	const flashMessage = useFlashMessage();

	const formResult = ref<FormResultType>(FormResult.NONE);

	let timer: number | undefined = undefined;

	const model = reactive<IDisplayEditForm>({
		id: display.id,
		name: display.name,
		// Space assignment (the space's type decides what the panel renders)
		spaceId: display.spaceId,
		unitSize: display.unitSize,
		rows: display.rows,
		cols: display.cols,
		brightness: display.brightness,
		screenLockDuration: display.screenLockDuration,
		darkMode: display.darkMode,
		screenSaver: display.screenSaver,
		screenPowerOff: display.screenPowerOff,
		doorbellOverlay: display.doorbellOverlay,
		// Audio settings
		speaker: display.speaker,
		speakerVolume: display.speakerVolume,
		microphone: display.microphone,
		microphoneVolume: display.microphoneVolume,
		// Home page configuration
		homeMode: display.homeMode,
		homePageId: display.homePageId,
		// Unit overrides (empty string = use system default; mapped to null on submit)
		numberFormat: display.numberFormat ?? '',
		temperatureUnit: display.temperatureUnit ?? '',
		windSpeedUnit: display.windSpeedUnit ?? '',
		pressureUnit: display.pressureUnit ?? '',
		precipitationUnit: display.precipitationUnit ?? '',
		distanceUnit: display.distanceUnit ?? '',
		// Weather location override
		weatherLocationId: display.weatherLocationId ?? null,
	});

	let initialModel: Reactive<IDisplayEditForm> = deepClone<Reactive<IDisplayEditForm>>(toRaw(model));

	const formEl = ref<FormInstance | undefined>(undefined);

	const formChanged = ref<boolean>(false);

	const submit = async (): Promise<'saved'> => {
		const errorMessage =
			messages && messages.error
				? messages.error
				: t('displaysModule.messages.notEdited', { display: display.name || t('displaysModule.menu.title') });

		if (!formEl.value) {
			throw new DisplaysValidationException('Form element is not available');
		}

		formEl.value.clearValidate();

		const valid = await formEl.value.validate();

		if (!valid) throw new DisplaysValidationException('Form not valid');

		formResult.value = FormResult.WORKING;

		try {
			const updateData: {
				name: string | null;
				spaceId: string | null;
				unitSize?: number;
				rows?: number;
				cols?: number;
				brightness?: number;
				screenLockDuration: number;
				darkMode: boolean;
				screenSaver: boolean;
				screenPowerOff: boolean;
				doorbellOverlay: boolean;
				speaker?: boolean;
				speakerVolume?: number;
				microphone?: boolean;
				microphoneVolume?: number;
				homeMode: 'auto_space' | 'explicit';
				homePageId: string | null;
				numberFormat: NumberFormatSetting | null;
				temperatureUnit: TemperatureUnit | null;
				windSpeedUnit: WindSpeedUnit | null;
				pressureUnit: PressureUnit | null;
				precipitationUnit: PrecipitationUnit | null;
				distanceUnit: DistanceUnit | null;
				weatherLocationId: string | null;
			} = {
				name: model.name || null,
				spaceId: model.spaceId,
				unitSize: model.unitSize,
				rows: model.rows,
				cols: model.cols,
				screenLockDuration: model.screenLockDuration,
				darkMode: model.darkMode,
				screenSaver: model.screenSaver,
				screenPowerOff: model.screenPowerOff,
				doorbellOverlay: model.doorbellOverlay,
				homeMode: model.homeMode,
				// Home page: clear if not explicit mode
				homePageId: model.homeMode === 'explicit' ? model.homePageId : null,
				// Unit overrides
				numberFormat: model.numberFormat || null,
				temperatureUnit: model.temperatureUnit || null,
				windSpeedUnit: model.windSpeedUnit || null,
				pressureUnit: model.pressureUnit || null,
				precipitationUnit: model.precipitationUnit || null,
				distanceUnit: model.distanceUnit || null,
				weatherLocationId: model.weatherLocationId || null,
			};

			// A rename or room change must never replay a preference. Recheck access after validation.
			const changed = hardwareSettings.filter((key) => model[key] !== initialModel[key]);
			const denied = changed.filter((key) => !canEditHardware?.(key));
			if (denied.length) {
				for (const key of denied) Object.assign(model, { [key]: initialModel[key] });
				throw new DisplaysValidationException(t('displaysModule.hardware.recovery'));
			}
			for (const key of changed) Object.assign(updateData, { [key]: model[key] });

			await displaysStore.edit({
				id: display.id,
				data: updateData,
			});
		} catch (error: unknown) {
			formResult.value = FormResult.ERROR;

			timer = window.setTimeout(clear, 2000);

			if (error instanceof DisplaysValidationException || (error instanceof DisplaysApiException && error.code === 422)) {
				flashMessage.error(error.message);
			} else {
				flashMessage.error(errorMessage);
			}

			throw error;
		}

		formResult.value = FormResult.OK;

		timer = window.setTimeout(clear, 2000);

		flashMessage.success(
			t(messages && messages.success ? messages.success : 'displaysModule.messages.edited', {
				display: display.name || t('displaysModule.menu.title'),
			})
		);

		formChanged.value = false;

		initialModel = deepClone<Reactive<IDisplayEditForm>>(toRaw(model));

		return 'saved';
	};

	const clear = (): void => {
		if (timer !== undefined) {
			window.clearTimeout(timer);
			timer = undefined;
		}

		formResult.value = FormResult.NONE;
	};

	watch(model, (): void => {
		formChanged.value = !isEqual(toRaw(model), initialModel);
	});

	onBeforeUnmount(() => {
		clear();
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
