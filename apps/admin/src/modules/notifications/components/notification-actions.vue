<template>
	<!-- Laid out by the page, in one row with its own buttons -->
	<div
		v-if="notification.actions.length > 0"
		class="contents"
	>
		<el-button
			v-for="(action, index) in notification.actions"
			:key="index"
			:type="action.primary ? 'primary' : 'default'"
			:loading="isExecuting"
			:disabled="isExecuting"
			class="ml-0!"
			@click.stop="onExecute(action)"
		>
			{{ action.label }}
		</el-button>
	</div>
</template>

<script setup lang="ts">
import { ElButton } from 'element-plus';

import { useNotificationAction } from '../composables/composables';
import type { INotification, INotificationAction } from '../store/notifications.store.schemas';

defineOptions({
	name: 'NotificationActions',
});

const props = defineProps<{
	notification: INotification;
}>();

const { execute, isExecuting } = useNotificationAction();

const onExecute = (action: INotificationAction): void => {
	void execute(props.notification, action);
};
</script>
