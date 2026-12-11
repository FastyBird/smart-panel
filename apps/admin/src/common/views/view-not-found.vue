<template>
	<div class="flex flex-col items-center justify-center w-full h-full">
		<state-view
			kind="not-found"
			icon="mdi:file-search-outline"
			:title="t('application.headings.notFound')"
			:description="t('application.messages.notFound')"
			:heading-level="1"
		>
			<template #action>
				<el-button
					type="primary"
					@click="router.push({ name: RouteNames.ROOT })"
				>
					{{ t('application.buttons.home.title') }}
				</el-button>
			</template>
		</state-view>
	</div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { ElButton } from 'element-plus';

import { RouteNames } from '../../app.constants';
import StateView from '../components/state-view.vue';

defineOptions({
	name: 'ViewNotFound',
});

const { t } = useI18n();
const router = useRouter();
</script>
