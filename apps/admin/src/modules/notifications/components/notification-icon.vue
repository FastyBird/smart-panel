<template>
	<!-- What the notification is about, in the colour of how severe it is; critical is the only filled one -->
	<span
		:class="['inline-flex items-center justify-center shrink-0 rounded-full', SEVERITY_CLASSES[props.severity]]"
		:style="{ width: `${props.size}px`, height: `${props.size}px` }"
		:title="label"
		:aria-label="label"
		:data-severity="props.severity"
		role="img"
	>
		<icon
			:icon="notificationSourceIcon(props.source)"
			:width="props.size / 2"
			:height="props.size / 2"
		/>
	</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { Icon } from '@iconify/vue';

import { NotificationsModuleNotificationSeverity } from '../../../openapi.constants';
import { notificationSourceIcon } from '../notifications.utils';

defineOptions({
	name: 'NotificationIcon',
});

const props = withDefaults(
	defineProps<{
		severity: NotificationsModuleNotificationSeverity;
		source: string;
		/** Of the circle, in pixels */
		size?: number;
	}>(),
	{
		size: 32,
	}
);

const { t } = useI18n();

const SEVERITY_CLASSES: Record<NotificationsModuleNotificationSeverity, string> = {
	[NotificationsModuleNotificationSeverity.info]: 'bg-info-soft text-info',
	[NotificationsModuleNotificationSeverity.warning]: 'bg-warning-soft text-warning',
	[NotificationsModuleNotificationSeverity.error]: 'bg-danger-soft text-danger',
	[NotificationsModuleNotificationSeverity.critical]: 'bg-danger text-white',
};

const label = computed<string>((): string => t(`notificationsModule.severity.${props.severity}`));
</script>
