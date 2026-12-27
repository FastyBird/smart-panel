<template>
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
		status-icon
	>
		<plugin-form-section :title="t('usersModule.sections.signIn')">
			<el-form-item
				:label="t('usersModule.fields.username.title')"
				:prop="['username']"
			>
				<el-input
					v-model="model.username"
					name="username"
					readonly
					disabled
				>
					<template #append>
						<el-button
							:aria-label="t('usersModule.headings.changeUsername')"
							:title="t('usersModule.headings.changeUsername')"
							type="primary"
							data-test-id="change-username"
							@click="onChangeUsername"
						>
							<template #icon>
								<icon icon="mdi:pencil-outline" />
							</template>
						</el-button>
					</template>
				</el-input>
			</el-form-item>

			<el-form-item
				:label="t('usersModule.fields.password.title')"
				:prop="['password']"
			>
				<el-input
					v-model="model.password"
					name="password"
					type="password"
					readonly
					disabled
					show-password
				>
					<template #append>
						<el-button
							:aria-label="t('usersModule.headings.changePassword')"
							:title="t('usersModule.headings.changePassword')"
							type="primary"
							data-test-id="change-password"
							@click="onChangePassword"
						>
							<template #icon>
								<icon icon="mdi:pencil-outline" />
							</template>
						</el-button>
					</template>
				</el-input>
			</el-form-item>
		</plugin-form-section>

		<plugin-form-section :title="t('usersModule.sections.profile')">
			<el-form-item
				:label="t('usersModule.fields.email.title')"
				:prop="['email']"
			>
				<el-input
					v-model="model.email"
					:placeholder="t('usersModule.fields.email.placeholder')"
					name="email"
				/>
			</el-form-item>

			<div class="grid grid-cols-1 tp:grid-cols-2 gap-5 tp:gap-x-4 items-start">
				<el-form-item
					:label="t('usersModule.fields.firstName.title')"
					:prop="['firstName']"
				>
					<el-input
						v-model="model.firstName"
						:placeholder="t('usersModule.fields.firstName.placeholder')"
						name="firstName"
					/>
				</el-form-item>

				<el-form-item
					:label="t('usersModule.fields.lastName.title')"
					:prop="['lastName']"
				>
					<el-input
						v-model="model.lastName"
						:placeholder="t('usersModule.fields.lastName.placeholder')"
						name="lastName"
					/>
				</el-form-item>
			</div>
		</plugin-form-section>

		<plugin-form-section :title="t('usersModule.sections.access')">
			<el-form-item
				:label="t('usersModule.fields.role.title')"
				:prop="['role']"
			>
				<el-select
					v-model="model.role"
					:placeholder="t('usersModule.fields.role.placeholder')"
					:disabled="isRoleDisabled"
					name="role"
				>
					<el-option
						v-for="item in roleOptions"
						:key="item.value"
						:label="item.label"
						:value="item.value"
					/>
				</el-select>
			</el-form-item>
		</plugin-form-section>
	</el-form>

	<el-dialog
		v-model="usernameFormVisible"
		:title="t('usersModule.headings.changeUsername')"
	>
		<username-edit-form
			v-model:remote-form-submit="remoteUsernameFormSubmit"
			v-model:remote-form-result="remoteUsernameFormResult"
			v-model:remote-form-reset="remoteUsernameFormReset"
			:user="props.user"
			class="mt-4"
		/>
		<template #footer>
			<el-button
				link
				@click="onCloseUsername"
			>
				{{ t('usersModule.buttons.cancel.title') }}
			</el-button>
			<el-button
				type="primary"
				@click="onSubmitUsername"
			>
				{{ t('usersModule.buttons.change.title') }}
			</el-button>
		</template>
	</el-dialog>

	<el-dialog
		v-model="passwordFormVisible"
		:title="t('usersModule.headings.changePassword')"
	>
		<password-edit-form
			v-model:remote-form-submit="remotePasswordFormSubmit"
			v-model:remote-form-result="remotePasswordFormResult"
			v-model:remote-form-reset="remotePasswordFormReset"
			:user="props.user"
			class="mt-4"
		/>
		<template #footer>
			<el-button
				link
				@click="onClosePassword"
			>
				{{ t('usersModule.buttons.cancel.title') }}
			</el-button>
			<el-button
				type="primary"
				@click="onSubmitPassword"
			>
				{{ t('usersModule.buttons.change.title') }}
			</el-button>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElDialog, ElForm, ElFormItem, ElInput, ElOption, ElSelect, type FormRules } from 'element-plus';

import { Icon } from '@iconify/vue';

import { PluginFormSection } from '../../../common';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { useSession } from '../../auth/composables/composables';
import { type IUserEditForm, useUserEditForm } from '../composables/composables';
import { FormResult, type FormResultType } from '../users.constants';

import PasswordEditForm from './password-edit-form.vue';
import type { IUserEditFormProps } from './user-edit-form.types';
import UsernameEditForm from './username-edit-form.vue';

defineOptions({
	name: 'UserEditForm',
});

const props = withDefaults(defineProps<IUserEditFormProps>(), {
	remoteFormResult: FormResult.NONE,
	remoteFormReset: false,
	remoteFormChanged: false,
});

const emit = defineEmits<{
	(e: 'update:remote-form-submit', remoteFormSubmit: boolean): void;
	(e: 'update:remote-form-result', remoteFormResult: FormResultType): void;
	(e: 'update:remote-form-reset', remoteFormReset: boolean): void;
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const { t } = useI18n();

const { profile } = useSession();

const { model, formEl, formChanged, submit, formResult } = useUserEditForm({ user: props.user });

const isRoleDisabled = computed<boolean>((): boolean => {
	// Users cannot change their own role
	if (profile.value !== null && profile.value.id === props.user.id) {
		return true;
	}

	// The owner role cannot be changed
	if (props.user.role === UsersModuleUserRole.owner) {
		return true;
	}

	return false;
});

const usernameFormVisible = ref(false);

const remoteUsernameFormSubmit = ref<boolean>(false);
const remoteUsernameFormResult = ref<FormResultType>(FormResult.NONE);
const remoteUsernameFormReset = ref<boolean>(false);

const passwordFormVisible = ref(false);

const remotePasswordFormSubmit = ref<boolean>(false);
const remotePasswordFormResult = ref<FormResultType>(FormResult.NONE);
const remotePasswordFormReset = ref<boolean>(false);

const rules = reactive<FormRules<IUserEditForm>>({
	email: [{ type: 'email', message: t('usersModule.fields.email.validation.email'), trigger: 'change' }],
});

const roleOptions = computed<{ value: UsersModuleUserRole; label: string }[]>(() => {
	const options: { value: UsersModuleUserRole; label: string }[] = [
		{
			value: UsersModuleUserRole.user,
			label: t('usersModule.fields.role.options.user'),
		},
		{
			value: UsersModuleUserRole.admin,
			label: t('usersModule.fields.role.options.admin'),
		},
	];

	// Include owner option when viewing the owner user so the label displays correctly
	if (props.user.role === UsersModuleUserRole.owner) {
		options.push({
			value: UsersModuleUserRole.owner,
			label: t('usersModule.fields.role.options.owner'),
		});
	}

	return options;
});

const onChangePassword = (): void => {
	passwordFormVisible.value = true;
};

const onSubmitPassword = (): void => {
	remotePasswordFormSubmit.value = true;
};

const onClosePassword = (): void => {
	remotePasswordFormReset.value = true;
	passwordFormVisible.value = false;
};

const onChangeUsername = (): void => {
	usernameFormVisible.value = true;
};

const onSubmitUsername = (): void => {
	remoteUsernameFormSubmit.value = true;
};

const onCloseUsername = (): void => {
	remoteUsernameFormReset.value = true;
	usernameFormVisible.value = false;
};

watch(
	(): FormResultType => formResult.value,
	async (val: FormResultType): Promise<void> => {
		emit('update:remote-form-result', val);
	}
);

watch(
	(): boolean => props.remoteFormSubmit,
	async (val: boolean): Promise<void> => {
		if (val) {
			emit('update:remote-form-submit', false);

			submit().catch(() => {
				// The form is not valid
			});
		}
	}
);

watch(
	(): boolean => props.remoteFormReset,
	(val: boolean): void => {
		emit('update:remote-form-reset', false);

		if (val) {
			if (!formEl.value) return;

			formEl.value.resetFields();
		}
	}
);

watch(
	(): boolean => formChanged.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);

watch(
	(): FormResultType => remotePasswordFormResult.value,
	(val: FormResultType): void => {
		if (val === FormResult.OK) {
			passwordFormVisible.value = false;
		}
	}
);

watch(
	(): FormResultType => remoteUsernameFormResult.value,
	(val: FormResultType): void => {
		if (val === FormResult.OK) {
			usernameFormVisible.value = false;

			model.username = props.user.username;
		}
	}
);
</script>
