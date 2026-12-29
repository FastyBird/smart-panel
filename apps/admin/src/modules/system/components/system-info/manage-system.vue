<template>
	<!-- The Manage system card: one row per action, its consequence spelled out, the button naming the verb. Each action
	     confirms in a dialog first; power off and factory reset are the destructive ones -->
	<el-card
		shadow="never"
		body-class="p-0!"
		data-test-id="manage-system"
	>
		<template #header>
			<h2 class="text-card-title m-0">{{ t('systemModule.headings.manage.manageSystem') }}</h2>
		</template>

		<ul class="flex flex-col m-0 p-0 list-none">
			<li
				v-for="action in actions"
				:key="action.id"
				class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 border-0 border-b border-solid border-light last:border-b-0"
				:data-action-id="action.id"
			>
				<div class="flex flex-col gap-0.5 flex-[1_1_240px] min-w-0">
					<span :class="['text-row-title', { 'text-danger!': action.erases }]">{{ action.title }}</span>
					<span
						class="text-help"
						:data-test-id="`${action.id}-info`"
					>
						{{ action.description }}
					</span>
				</div>

				<el-button
					:type="action.danger ? 'danger' : undefined"
					plain
					:data-test-id="`${action.id}-button`"
					@click="action.handler"
				>
					<template #icon>
						<icon :icon="action.icon" />
					</template>
					{{ action.button }}
				</el-button>
			</li>
		</ul>
	</el-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElCard } from 'element-plus';

import { Icon } from '@iconify/vue';

import { useConfigModule } from '../../../config/composables/composables';
import type { IDisplaysConfigModule } from '../../../displays/store/config.store.types';
import { useSystemActions } from '../../composables/composables';

defineOptions({
	name: 'ManageSystem',
});

interface IManageAction {
	id: string;
	icon: string;
	title: string;
	description: string;
	button: string;
	danger?: boolean;
	/** The one action that cannot be undone */
	erases?: boolean;
	handler: () => void;
}

const { t } = useI18n();

const { configModule: displaysConfig } = useConfigModule({ type: 'displays-module' });

const isGateway = computed<boolean>((): boolean => {
	const config = displaysConfig.value as IDisplaysConfigModule | null;

	return config !== null && config.deploymentMode !== 'all-in-one';
});

const { onServiceRestart, onSystemReboot, onPowerOff, onFactoryReset } = useSystemActions();

const actions = computed<IManageAction[]>((): IManageAction[] => [
	{
		id: 'service-restart',
		icon: 'mdi:restart',
		title: t('systemModule.headings.manage.serviceRestart'),
		description: t('systemModule.texts.manage.serviceRestartDevice'),
		button: t('systemModule.buttons.manage.serviceRestart'),
		handler: onServiceRestart,
	},
	{
		id: 'system-reboot',
		icon: 'mdi:restart',
		title: t('systemModule.headings.manage.systemReboot'),
		description: isGateway.value ? t('systemModule.texts.manage.rebootGateway') : t('systemModule.texts.manage.rebootDevice'),
		button: t('systemModule.buttons.manage.systemReboot'),
		handler: onSystemReboot,
	},
	{
		id: 'power-off',
		icon: 'mdi:power',
		title: t('systemModule.headings.manage.powerOff'),
		description: isGateway.value ? t('systemModule.texts.manage.powerOffGateway') : t('systemModule.texts.manage.powerOffDevice'),
		button: t('systemModule.buttons.manage.powerOff'),
		danger: true,
		handler: onPowerOff,
	},
	{
		id: 'factory-reset',
		icon: 'mdi:trash-can-outline',
		title: t('systemModule.headings.manage.factoryReset'),
		description: isGateway.value ? t('systemModule.texts.manage.factoryResetGateway') : t('systemModule.texts.manage.factoryResetDevice'),
		button: t('systemModule.buttons.manage.factoryReset'),
		danger: true,
		erases: true,
		handler: onFactoryReset,
	},
]);
</script>
