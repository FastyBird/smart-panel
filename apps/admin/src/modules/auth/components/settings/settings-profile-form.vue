<template>
	<el-form
		ref="profileFormEl"
		:model="profileForm"
		:rules="rules"
		:label-position="props.layout === Layout.PHONE ? 'top' : 'right'"
		:label-width="180"
		status-icon
	>
		<el-form-item
			:label="t('authModule.fields.email.title')"
			prop="email"
		>
			<el-input
				v-model="profileForm.email"
				name="email"
			/>
		</el-form-item>

		<el-form-item
			:label="t('authModule.fields.firstName.title')"
			prop="firstName"
		>
			<el-input
				v-model="profileForm.firstName"
				name="firstName"
			/>
		</el-form-item>

		<el-form-item
			:label="t('authModule.fields.lastName.title')"
			prop="lastName"
		>
			<el-input
				v-model="profileForm.lastName"
				name="lastName"
			/>
		</el-form-item>

		<el-form-item
			:label="t('authModule.fields.language.title')"
			prop="language"
		>
			<el-select
				v-model="profileForm.language"
				:placeholder="t('authModule.fields.language.placeholder')"
				clearable
			>
				<el-option
					v-for="loc in supportedLocales"
					:key="loc.value"
					:label="`${loc.flag} ${loc.label}`"
					:value="loc.value"
				/>
			</el-select>
		</el-form-item>
	</el-form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElOption, ElSelect, type FormInstance, type FormRules } from 'element-plus';

import { injectStoresManager, useFlashMessage } from '../../../../common';
import { applyLocale } from '../../../../common/composables/useLanguage';
import { type AppLocale, LOCALE_LANGUAGE_MAP, SUPPORTED_LOCALES } from '../../../../locales';
import { FormResult, type FormResultType, Layout } from '../../auth.constants';
import { sessionStoreKey } from '../../store/keys';

import type { SettingsProfileFormFields, SettingsProfileFormProps } from './settings-profile-form.types';

defineOptions({
	name: 'SettingsProfileForm',
});

const props = withDefaults(defineProps<SettingsProfileFormProps>(), {
	remoteFormSubmit: false,
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	layout: Layout.DEFAULT,
});

const emit = defineEmits<{
	(e: 'update:remoteFormSubmit', remoteFormSubmit: boolean): void;
	(e: 'update:remoteFormResult', remoteFormResult: FormResultType): void;
	(e: 'update:remoteFormReset', remoteFormReset: boolean): void;
	(e: 'update:remoteFormChanged', remoteFormChanged: boolean): void;
}>();

const { t, locale } = useI18n();
const flashMessage = useFlashMessage();

const storesManager = injectStoresManager();

const sessionStore = storesManager.getStore(sessionStoreKey);

const profileFormEl = ref<FormInstance | undefined>(undefined);

const rules = reactive<FormRules<SettingsProfileFormFields>>({
	email: [
		{ required: false, message: t('authModule.fields.email.validation.required'), trigger: 'change' },
		{ type: 'email', message: t('authModule.fields.email.validation.email'), trigger: 'change' },
	],
	firstName: [{ required: false, message: t('authModule.fields.firstName.validation.required'), trigger: 'change' }],
	lastName: [{ required: false, message: t('authModule.fields.lastName.validation.required'), trigger: 'change' }],
});

const supportedLocales = SUPPORTED_LOCALES;

const langToLocale = (lang: string | null): string | null => {
	if (!lang) return null;
	return LOCALE_LANGUAGE_MAP[lang] ?? null;
};

const localeToLang = (localeCode: string | null): string | null => {
	if (!localeCode) return null;
	return localeCode.split('-')[0];
};

const profileForm = reactive<SettingsProfileFormFields>({
	email: props.profile.email ?? '@',
	firstName: props.profile.firstName,
	lastName: props.profile.lastName,
	language: langToLocale(props.profile.language ?? null),
});

// The form differs from the saved profile; the page's footer offers Discard and says whether everything is saved
const formChanged = computed<boolean>(
	(): boolean =>
		profileForm.email !== (props.profile.email ?? '@') ||
		(profileForm.firstName ?? '') !== (props.profile.firstName ?? '') ||
		(profileForm.lastName ?? '') !== (props.profile.lastName ?? '') ||
		// A cleared select holds undefined, the saved profile null: both mean no language
		(profileForm.language ?? null) !== langToLocale(props.profile.language ?? null)
);

// Fields the user typed into since the form last took the saved profile; a field typed back to its old value still
// counts, so a profile arriving later never overwrites it
const edited = reactive<Record<keyof SettingsProfileFormFields, boolean>>({
	email: false,
	firstName: false,
	lastName: false,
	language: false,
});

// Set while the form copies the saved profile in, so those writes are not taken for the user's edits
let syncing = false;

(Object.keys(edited) as (keyof SettingsProfileFormFields)[]).forEach((field): void => {
	watch(
		(): SettingsProfileFormFields[typeof field] => profileForm[field],
		(): void => {
			if (!syncing) {
				edited[field] = true;
			}
		},
		{ flush: 'sync' }
	);
});

const profileValues = (profile: SettingsProfileFormProps['profile']): SettingsProfileFormFields => ({
	email: profile.email ?? '@',
	firstName: profile.firstName,
	lastName: profile.lastName,
	language: langToLocale(profile.language ?? null),
});

const sameValue = (a: string | null | undefined, b: string | null | undefined): boolean => (a ?? '') === (b ?? '');

// A save can settle after this form was built from the profile it replaces (switching tabs while it runs remounts the
// form). Fields the user has not typed into follow the saved profile; fields typed into keep the newer input, and are
// clean again once they match it
watch(
	(): SettingsProfileFormProps['profile'] => props.profile,
	(val: SettingsProfileFormProps['profile'], oldVal: SettingsProfileFormProps['profile']): void => {
		if (val === oldVal) {
			return;
		}

		const saved = profileValues(val);

		syncing = true;

		(Object.keys(edited) as (keyof SettingsProfileFormFields)[]).forEach((field): void => {
			if (!edited[field]) {
				profileForm[field] = saved[field];
			} else if (sameValue(profileForm[field], saved[field])) {
				edited[field] = false;
			}
		});

		syncing = false;
	}
);

watch(
	formChanged,
	(val: boolean): void => {
		emit('update:remoteFormChanged', val);
	},
	{ immediate: true }
);

let timer: number | undefined;

const clearResult = (): void => {
	window.clearTimeout(timer);

	emit('update:remoteFormResult', FormResult.NONE);
};

let unmounted = false;

// A save can settle after the user has left the form; nothing is left to reset then
const clearResultLater = (): void => {
	window.clearTimeout(timer);

	if (!unmounted) {
		timer = window.setTimeout(clearResult, 2000);
	}
};

onBeforeUnmount((): void => {
	unmounted = true;

	window.clearTimeout(timer);
});

watch(
	(): boolean => props.remoteFormSubmit,
	async (val: boolean): Promise<void> => {
		if (val) {
			emit('update:remoteFormSubmit', false);

			profileFormEl.value!.clearValidate();

			profileFormEl.value!.validate(async (valid: boolean): Promise<void> => {
				if (!valid) {
					return;
				}

				// The reset planned by an earlier save would end this one's progress
				window.clearTimeout(timer);

				emit('update:remoteFormResult', FormResult.WORKING);

				const errorMessage = t('authModule.messages.profileNotEdited');

				try {
					await sessionStore.edit({
						id: props.profile.id,
						data: {
							firstName: profileForm.firstName,
							lastName: profileForm.lastName,
							email: profileForm.email,
							language: localeToLang(profileForm.language),
						},
					});

					// Apply locale change to UI immediately
					if (profileForm.language) {
						locale.value = profileForm.language;
						applyLocale(profileForm.language as AppLocale);
					}

					emit('update:remoteFormResult', FormResult.OK);

					flashMessage.success(t('authModule.messages.profileEdited'));

					clearResultLater();
				} catch (error: unknown) {
					if (error instanceof Error && 'exception' in error && error.exception instanceof Error) {
						flashMessage.exception(errorMessage);
					} else {
						flashMessage.error(errorMessage);
					}

					emit('update:remoteFormResult', FormResult.ERROR);

					clearResultLater();
				}
			});
		}
	}
);

watch(
	(): boolean => props.remoteFormReset,
	(val: boolean): void => {
		emit('update:remoteFormReset', false);

		if (val) {
			syncing = true;

			Object.assign(profileForm, profileValues(props.profile));

			syncing = false;

			(Object.keys(edited) as (keyof SettingsProfileFormFields)[]).forEach((field): void => {
				edited[field] = false;
			});
		}
	}
);
</script>
