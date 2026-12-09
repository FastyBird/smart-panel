<template>
	<el-card v-if="isMDDevice">
		<settings-profile-form
			v-if="profile"
			v-model:remote-form-submit="remoteFormSubmit"
			v-model:remote-form-result="remoteFormResult"
			v-model:remote-form-reset="remoteFormReset"
			:profile="profile"
			@update:remote-form-changed="(changed: boolean) => emit('update:remoteFormChanged', changed)"
		/>
	</el-card>

	<div v-else>
		<settings-profile-form
			v-if="profile"
			v-model:remote-form-submit="remoteFormSubmit"
			v-model:remote-form-result="remoteFormResult"
			v-model:remote-form-reset="remoteFormReset"
			:profile="profile"
			:layout="Layout.PHONE"
			@update:remote-form-changed="(changed: boolean) => emit('update:remoteFormChanged', changed)"
		/>
	</div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';

import { ElCard } from 'element-plus';

import { useBreakpoints } from '../../../common';
import { FormResult, type FormResultType, Layout } from '../auth.constants';
import { SettingsProfileForm } from '../components/components';
import { useSession } from '../composables/composables';

import type { ViewProfileGeneralProps } from './view-profile-general.types';

defineOptions({
	name: 'ViewProfileGeneral',
});

const props = withDefaults(defineProps<ViewProfileGeneralProps>(), {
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

const { t } = useI18n();

const { isMDDevice } = useBreakpoints();

const { profile } = useSession();

const remoteFormSubmit = ref<boolean>(props.remoteFormSubmit);
const remoteFormResult = ref<FormResultType>(props.remoteFormResult);
const remoteFormReset = ref<boolean>(props.remoteFormReset);

watch(
	(): boolean => props.remoteFormSubmit,
	async (val: boolean): Promise<void> => {
		remoteFormSubmit.value = val;
	}
);

watch(
	(): boolean => props.remoteFormReset,
	async (val: boolean): Promise<void> => {
		remoteFormReset.value = val;
	}
);

watch(
	(): boolean => remoteFormSubmit.value,
	async (val: boolean): Promise<void> => {
		emit('update:remoteFormSubmit', val);
	}
);

watch(
	(): FormResultType => remoteFormResult.value,
	async (val: FormResultType): Promise<void> => {
		emit('update:remoteFormResult', val);
	}
);

watch(
	(): boolean => remoteFormReset.value,
	async (val: boolean): Promise<void> => {
		emit('update:remoteFormReset', val);
	}
);

useMeta({
	title: t('authModule.meta.profile.general.title'),
});
</script>
