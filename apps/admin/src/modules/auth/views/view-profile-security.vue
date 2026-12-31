<template>
	<div class="grid grid-cols-[repeat(auto-fill,minmax(min(460px,100%),1fr))] gap-4 items-start">
		<el-card shadow="never">
			<template #header>
				<h2 class="m-0 text-card-title">
					{{ t('authModule.fields.password.title') }}
				</h2>
			</template>

			<settings-password-form
				v-if="profile"
				:profile="profile"
			/>
		</el-card>

		<personal-tokens-list />
	</div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';

import { ElCard } from 'element-plus';

import { PersonalTokensList, SettingsPasswordForm } from '../components/components';
import { useSession } from '../composables/composables';

defineOptions({
	name: 'ViewProfileSecurity',
});

const { t } = useI18n();

const { profile } = useSession();

useMeta({
	title: t('authModule.meta.profile.security.title'),
});
</script>
