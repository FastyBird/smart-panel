<template>
	<div
		class="inline-flex items-center gap-1"
		@click.stop
	>
		<!-- Spec section 4: Edit is an icon, the rest and Remove (destructive) live in the more menu; the row itself opens
		     the flow editor -->
		<el-tooltip
			:content="t('automations.buttons.edit.title')"
			placement="top"
		>
			<el-button
				:aria-label="t('automations.aria.edit', { automation: props.automation.name })"
				text
				circle
				data-test-id="edit-automation"
				@click="emit('edit', props.automation.id)"
			>
				<template #icon>
					<icon icon="mdi:pencil-outline" />
				</template>
			</el-button>
		</el-tooltip>

		<el-tooltip
			:content="t('automations.buttons.more.title')"
			placement="top"
		>
			<el-dropdown
				trigger="click"
				placement="bottom-end"
				@command="onCommand"
			>
				<el-button
					:aria-label="t('automations.aria.more', { automation: props.automation.name })"
					:loading="props.exporting"
					text
					circle
					data-test-id="more-automation"
				>
					<template #icon>
						<icon icon="mdi:dots-horizontal" />
					</template>
				</el-button>

				<template #dropdown>
					<el-dropdown-menu>
						<el-dropdown-item
							command="flow"
							data-test-id="flow-automation"
						>
							{{ t('automations.buttons.flow.title') }}
						</el-dropdown-item>
						<el-dropdown-item
							command="export"
							data-test-id="export-automation"
						>
							{{ t('automations.buttons.exportYaml.title') }}
						</el-dropdown-item>
						<el-dropdown-item
							command="remove"
							divided
							class="text-danger!"
							data-test-id="remove-automation"
						>
							{{ t('automations.buttons.remove.title') }}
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

import type { IAutomation } from '../../store/automations.store.types';

import type { IAutomationsRowActionsProps } from './automations-row-actions.types';

defineOptions({
	name: 'AutomationsRowActions',
});

const props = withDefaults(defineProps<IAutomationsRowActionsProps>(), {
	exporting: false,
});

const emit = defineEmits<{
	(e: 'edit', id: IAutomation['id']): void;
	(e: 'flow', id: IAutomation['id']): void;
	(e: 'export', id: IAutomation['id']): void;
	(e: 'remove', id: IAutomation['id']): void;
}>();

const { t } = useI18n();

const onCommand = (command: 'flow' | 'export' | 'remove'): void => {
	switch (command) {
		case 'flow':
			emit('flow', props.automation.id);
			break;
		case 'export':
			emit('export', props.automation.id);
			break;
		case 'remove':
			emit('remove', props.automation.id);
			break;
	}
};
</script>
