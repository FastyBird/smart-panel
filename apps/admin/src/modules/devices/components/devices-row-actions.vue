<template>
	<div
		class="inline-flex items-center gap-1"
		@click.stop
	>
		<!-- Spec section 4: Edit is an icon, Delete (destructive) lives in the more menu; the row itself opens the record -->
		<el-tooltip
			:content="t('devicesModule.buttons.edit.title')"
			placement="top"
		>
			<el-button
				:aria-label="t('application.aria.edit', { name: props.name })"
				text
				circle
				:data-test-id="`edit-${props.kind}`"
				@click="emit('edit')"
			>
				<template #icon>
					<icon icon="mdi:pencil-outline" />
				</template>
			</el-button>
		</el-tooltip>

		<el-tooltip
			:content="t('devicesModule.buttons.more.title')"
			placement="top"
		>
			<el-dropdown
				trigger="click"
				placement="bottom-end"
				@command="onCommand"
			>
				<el-button
					:aria-label="t('application.aria.more', { name: props.name })"
					text
					circle
					:data-test-id="`more-${props.kind}`"
				>
					<template #icon>
						<icon icon="mdi:dots-horizontal" />
					</template>
				</el-button>

				<template #dropdown>
					<el-dropdown-menu>
						<el-dropdown-item
							v-if="props.withDetail"
							command="detail"
							:data-test-id="`detail-${props.kind}`"
						>
							{{ t('devicesModule.buttons.detail.title') }}
						</el-dropdown-item>
						<el-dropdown-item
							command="remove"
							class="text-danger!"
							:divided="props.withDetail"
							:data-test-id="`remove-${props.kind}`"
						>
							{{ t('devicesModule.buttons.remove.title') }}
						</el-dropdown-item>
					</el-dropdown-menu>
				</template>
			</el-dropdown>
		</el-tooltip>
	</div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElTooltip } from 'element-plus';

import { Icon } from '@iconify/vue';

import type { IDevicesRowActionsProps } from './devices-row-actions.types';

defineOptions({
	name: 'DevicesRowActions',
});

const props = withDefaults(defineProps<IDevicesRowActionsProps>(), {
	withDetail: false,
});

const emit = defineEmits<{
	(e: 'detail'): void;
	(e: 'edit'): void;
	(e: 'remove'): void;
}>();

const { t } = useI18n();

const onCommand = (command: 'detail' | 'remove'): void => {
	if (command === 'detail') {
		emit('detail');
	} else {
		emit('remove');
	}
};
</script>
