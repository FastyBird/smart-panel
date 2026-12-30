<template>
	<el-form
		ref="profileFormEl"
		:model="profileForm"
		:rules="rules"
		label-position="top"
		class="plugin-form-section__body flex flex-col gap-7 max-w-[720px]"
	>
		<div class="flex items-center gap-4">
			<user-avatar
				:size="64"
				:email="props.profile.email"
				:alt="t('authModule.avatar.alt')"
				default-img="404"
				class="shrink-0 bg-primary-soft! text-primary!"
			>
				<span class="text-[24px] font-semibold">{{ initials }}</span>
			</user-avatar>
			<div class="flex flex-col gap-1 min-w-0">
				<span class="text-label">{{ t('authModule.avatar.title') }}</span>
				<span
					class="text-help break-words"
					data-test-id="profile-avatar-help"
				>
					{{ props.profile.email ? t('authModule.avatar.help', { email: props.profile.email }) : t('authModule.avatar.noEmail') }}
					<a
						v-if="props.profile.email"
						href="https://gravatar.com"
						target="_blank"
						rel="noopener noreferrer"
						class="text-link"
					>
						{{ t('authModule.avatar.change') }}
					</a>
				</span>
			</div>
		</div>

		<div class="grid grid-cols-1 tp:grid-cols-2 gap-4 items-start">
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

			<el-form-item :label="t('authModule.fields.username.title')">
				<el-input
					:model-value="props.profile.username"
					class="font-mono"
					name="username"
					disabled
				/>
				<div class="text-help mt-1">
					{{ t('authModule.fields.username.help') }}
				</div>
			</el-form-item>

			<el-form-item
				:label="t('authModule.fields.email.title')"
				prop="email"
			>
				<el-input
					v-model="profileForm.email"
					name="email"
				/>
			</el-form-item>
		</div>

		<plugin-form-section :title="t('authModule.headings.preferences')">
			<div class="grid grid-cols-1 tp:grid-cols-2 gap-4 items-start">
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
							:label="loc.label"
							:value="loc.value"
						/>
					</el-select>
					<div class="text-help mt-1">
						{{ t('authModule.fields.language.help') }}
					</div>
				</el-form-item>

				<el-form-item
					:label="t('authModule.fields.theme.title')"
					prop="theme"
				>
					<el-select
						v-model="profileForm.theme"
						data-test-id="profile-theme"
					>
						<el-option
							v-for="option in THEMES"
							:key="option"
							:label="t(`authModule.fields.theme.options.${option}`)"
							:value="option"
						/>
					</el-select>
					<div class="text-help mt-1">
						{{ t('authModule.fields.theme.help') }}
					</div>
				</el-form-item>
			</div>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElOption, ElSelect, type FormInstance, type FormRules } from 'element-plus';

import { type AppTheme, PluginFormSection, UserAvatar, injectStoresManager, useDarkMode, useFlashMessage } from '../../../../common';
import { applyLocale } from '../../../../common/composables/useLanguage';
import { type AppLocale, LOCALE_LANGUAGE_MAP, SUPPORTED_LOCALES } from '../../../../locales';
import { FormResult, type FormResultType } from '../../auth.constants';
import { sessionStoreKey } from '../../store/keys';

import type { SettingsProfileFormFields, SettingsProfileFormProps } from './settings-profile-form.types';

defineOptions({
	name: 'SettingsProfileForm',
});

const props = withDefaults(defineProps<SettingsProfileFormProps>(), {
	remoteFormSubmit: false,
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
});

const emit = defineEmits<{
	(e: 'update:remoteFormSubmit', remoteFormSubmit: boolean): void;
	(e: 'update:remoteFormResult', remoteFormResult: FormResultType): void;
	(e: 'update:remoteFormReset', remoteFormReset: boolean): void;
	(e: 'update:remoteFormChanged', remoteFormChanged: boolean): void;
}>();

const { t, locale } = useI18n();
const flashMessage = useFlashMessage();
const { theme } = useDarkMode();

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

const THEMES: AppTheme[] = ['auto', 'light', 'dark'];

const initials = computed<string>((): string => {
	const letters = [props.profile.firstName, props.profile.lastName].map((name) => (name ?? '').trim().charAt(0)).join('');

	return (letters || props.profile.username.charAt(0)).toLocaleUpperCase();
});

const langToLocale = (lang: string | null): string | null => {
	if (!lang) return null;
	return LOCALE_LANGUAGE_MAP[lang] ?? null;
};

const localeToLang = (localeCode: string | null): string | null => {
	if (!localeCode) return null;
	return localeCode.split('-')[0];
};

// The profile as the form holds it; the theme belongs to this browser rather than to the account
const profileValues = (profile: SettingsProfileFormProps['profile']): SettingsProfileFormFields => ({
	email: profile.email,
	firstName: profile.firstName,
	lastName: profile.lastName,
	language: langToLocale(profile.language ?? null),
	theme: theme.value,
});

// A cleared field holds an empty string or undefined, the saved profile null: all of them mean nothing is filled in
const sameValue = (a: string | null | undefined, b: string | null | undefined): boolean => (a ?? '') === (b ?? '');

// The fields kept by the server; the theme stays in this browser
const ACCOUNT_FIELDS: (keyof SettingsProfileFormFields)[] = ['email', 'firstName', 'lastName', 'language'];

const profileForm = reactive<SettingsProfileFormFields>(profileValues(props.profile));

// The form differs from the saved profile; the page's footer offers Discard and says whether everything is saved
const formChanged = computed<boolean>((): boolean => {
	const saved = profileValues(props.profile);

	return (Object.keys(saved) as (keyof SettingsProfileFormFields)[]).some((field): boolean => !sameValue(profileForm[field], saved[field]));
});

// Fields the user typed into since the form last took the saved profile; a field typed back to its old value still
// counts, so a profile arriving later never overwrites it
const edited = reactive<Record<keyof SettingsProfileFormFields, boolean>>({
	email: false,
	firstName: false,
	lastName: false,
	language: false,
	theme: false,
});

// A save is on its way, so what is saved now is about to change
let saving = false;

// Set while the form copies the saved profile in, so those writes are not taken for the user's edits
let syncing = false;

(Object.keys(edited) as (keyof SettingsProfileFormFields)[]).forEach((field): void => {
	watch(
		(): SettingsProfileFormFields[typeof field] => profileForm[field],
		(): void => {
			if (!syncing) {
				// The theme is saved in this browser, so outside of a save it is known at once whether the choice was taken back;
				// the top bar's switch is followed again then
				edited[field] = field !== 'theme' || saving || profileForm.theme !== theme.value;
			}
		},
		{ flush: 'sync' }
	);
});

// A save can settle after this form was built from the profile it replaces (switching tabs while it runs remounts the
// form). Fields the user has not typed into follow the saved profile; fields typed into keep the newer input, and are
// clean again once they match it
const followSaved = (fields: (keyof SettingsProfileFormFields)[]): void => {
	const saved = profileValues(props.profile);

	syncing = true;

	fields.forEach((field): void => {
		if (!edited[field]) {
			Object.assign(profileForm, { [field]: saved[field] });
		} else if (sameValue(profileForm[field], saved[field])) {
			edited[field] = false;
		}
	});

	syncing = false;
};

watch(
	(): SettingsProfileFormProps['profile'] => props.profile,
	(): void => followSaved(ACCOUNT_FIELDS)
);

// Apart from the account: a field set back to its old value while a save runs must stay marked until what was saved, the
// profile or the theme, is there
watch(theme, (): void => followSaved(['theme']));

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

				// What this save is about; the fields stay editable while it runs. A theme not chosen here is left to the top bar
				const submitted: SettingsProfileFormFields = { ...profileForm };
				const themeChosen = submitted.theme !== theme.value;
				const saved = profileValues(props.profile);
				// Nothing for the server then, so the theme does not depend on its answer
				const themeOnly = themeChosen && ACCOUNT_FIELDS.every((field): boolean => sameValue(submitted[field], saved[field]));

				saving = true;

				try {
					if (!themeOnly) {
						await sessionStore.edit({
							id: props.profile.id,
							data: {
								// The server refuses an empty name or email; nothing filled in is null
								firstName: submitted.firstName || null,
								lastName: submitted.lastName || null,
								email: submitted.email || null,
								language: localeToLang(submitted.language),
							},
						});
					}

					if (themeChosen) {
						theme.value = submitted.theme;
					}

					// Apply locale change to UI immediately
					if (submitted.language) {
						locale.value = submitted.language;
						applyLocale(submitted.language as AppLocale);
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
				} finally {
					saving = false;

					edited.theme = profileForm.theme !== theme.value;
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
