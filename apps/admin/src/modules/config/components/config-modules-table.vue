<template>
	<!-- Template 1: the modules with settings, whether each one is on, and the way to its settings -->
	<section
		class="flex flex-col bg-surface border border-solid border-light rounded-lg overflow-hidden"
		data-test-id="config-modules-table"
	>
		<list-filter-bar
			v-model:search="search"
			:search-placeholder="t('configModule.fields.searchModules.placeholder')"
			:quick-filters="quickFilters"
			:active-count="show === null ? 0 : 1"
			@quick-filter="(_id: string, value: string | null) => (show = value)"
			@reset="show = null"
		/>

		<state-view
			v-if="rows.length === 0"
			kind="empty"
			icon="mdi:filter-variant"
			:title="t('configModule.texts.noModuleFound')"
			data-test-id="config-modules-empty"
		>
			<template #action>
				<el-button
					plain
					@click="onReset"
				>
					{{ t('configModule.buttons.resetFilters.title') }}
				</el-button>
			</template>
		</state-view>

		<!-- The rows scroll between the filters and the footer -->
		<div
			v-else
			class="flex-[0_1_auto] min-h-0 overflow-y-auto"
		>
			<ul
				v-if="isPhone"
				class="m-0 p-0 list-none"
			>
				<li
					v-for="item in rows"
					:key="item.id"
					class="flex items-center gap-3 pr-4 border-b border-b-solid border-light last:border-b-0"
				>
					<button
						type="button"
						class="flex items-center gap-3 flex-1 min-w-0 pl-4 py-3 border-0 bg-transparent text-left font-inherit cursor-pointer"
						:data-item-id="item.id"
						data-test-id="config-modules-row"
						@click="emit('open', item.id)"
					>
						<span
							class="flex items-center justify-center shrink-0 w-9 h-9 rounded-lg bg-fill-light text-secondary"
							aria-hidden="true"
						>
							<icon
								:icon="item.icon"
								width="20"
								height="20"
							/>
						</span>
						<span class="flex flex-col min-w-0">
							<span class="text-row-title truncate">{{ item.name }}</span>
							<span class="text-help truncate">{{ item.description }}</span>
						</span>
					</button>

					<span
						v-if="!item.canToggle"
						class="shrink-0 text-help"
					>
						{{ t('configModule.states.alwaysOn') }}
					</span>
					<el-switch
						v-else-if="item.enabled !== null"
						:model-value="item.enabled"
						:loading="item.toggling"
						:aria-label="t('configModule.aria.enableModule', { module: item.name })"
						class="shrink-0"
						data-test-id="config-modules-enabled"
						@update:model-value="(value: string | number | boolean) => emit('toggle', item.id, value === true)"
					/>
				</li>
			</ul>

			<el-table
				v-else
				v-table-row-activation="tableRowActivation(rows)"
				:data="rows"
				row-key="id"
				table-layout="fixed"
				@row-click="onRowActivate"
			>
				<el-table-column
					:label="t('configModule.table.columns.module.title')"
					:min-width="280"
				>
					<template #default="scope">
						<div
							class="flex items-center gap-3 min-w-0"
							:data-item-id="scope.row.id"
							data-test-id="config-modules-row"
						>
							<span
								class="flex items-center justify-center shrink-0 w-8 h-8 rounded-[var(--el-border-radius-base)] bg-fill-light text-regular"
								aria-hidden="true"
							>
								<icon
									:icon="scope.row.icon"
									width="18"
									height="18"
								/>
							</span>
							<div class="flex flex-col min-w-0">
								<span class="block text-row-title truncate">{{ scope.row.name }}</span>
								<span class="block text-help truncate">{{ scope.row.description }}</span>
							</div>
						</div>
					</template>
				</el-table-column>

				<el-table-column
					:label="t('configModule.states.enabled')"
					:width="130"
				>
					<template #default="scope">
						<span
							v-if="!scope.row.canToggle"
							class="text-help"
						>
							{{ t('configModule.states.alwaysOn') }}
						</span>
						<el-switch
							v-else-if="scope.row.enabled !== null"
							:model-value="scope.row.enabled"
							:loading="scope.row.toggling"
							:aria-label="t('configModule.aria.enableModule', { module: scope.row.name })"
							data-test-id="config-modules-enabled"
							@update:model-value="(value: string | number | boolean) => emit('toggle', scope.row.id, value === true)"
						/>
						<span
							v-else
							class="text-help"
						>
							—
						</span>
					</template>
				</el-table-column>

				<el-table-column
					:width="72"
					align="right"
				>
					<template #default="scope">
						<el-button
							:aria-label="t('configModule.aria.moduleSettings', { module: scope.row.name })"
							:title="t('configModule.buttons.settings.title')"
							text
							class="px-2!"
							data-test-id="config-modules-settings"
							@click="emit('open', scope.row.id)"
						>
							<template #icon>
								<icon icon="mdi:cog-outline" />
							</template>
						</el-button>
					</template>
				</el-table-column>
			</el-table>
		</div>

		<footer class="flex flex-wrap shrink-0 items-center justify-between gap-x-4 gap-y-1 px-4 py-3 border-t border-t-solid border-light text-help">
			<span
				v-if="total > 0"
				data-test-id="config-modules-count"
			>
				{{ t('configModule.texts.modulesWithSettings', { count: props.items.length, total }) }}
			</span>
			<span>{{ t('configModule.texts.moduleOff') }}</span>
		</footer>
	</section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElSwitch, ElTable, ElTableColumn } from 'element-plus';

import { Icon } from '@iconify/vue';

import { ListFilterBar, type ListFilterBarQuickFilter, StateView, useListRowActivation, useSizeClass, vTableRowActivation } from '../../../common';

import type { ConfigModuleItem, ConfigModulesTableProps } from './config-modules-table.types';

defineOptions({
	name: 'ConfigModulesTable',
});

const props = withDefaults(defineProps<ConfigModulesTableProps>(), {
	total: 0,
});

const emit = defineEmits<{
	(e: 'open', id: ConfigModuleItem['id']): void;
	(e: 'toggle', id: ConfigModuleItem['id'], enabled: boolean): void;
}>();

const { t } = useI18n();

const { isPhone } = useSizeClass();

const { tableRowActivation, onRowActivate } = useListRowActivation<ConfigModuleItem>({
	primary: (row) => (): void => emit('open', row.id),
});

const search = ref<string>('');
const show = ref<string | null>(null);

const quickFilters = computed<ListFilterBarQuickFilter[]>((): ListFilterBarQuickFilter[] => [
	{
		id: 'show',
		label: t('configModule.filters.show.title'),
		options: [
			{ value: 'enabled', label: t('configModule.states.enabled') },
			{ value: 'disabled', label: t('configModule.states.disabled') },
		],
		value: show.value,
	},
]);

const rows = computed<ConfigModuleItem[]>((): ConfigModuleItem[] => {
	const query = search.value.trim().toLowerCase();

	return props.items.filter((item) => {
		if (show.value === 'enabled' && item.enabled === false) {
			return false;
		}

		if (show.value === 'disabled' && item.enabled !== false) {
			return false;
		}

		return query === '' || `${item.name} ${item.description ?? ''}`.toLowerCase().includes(query);
	});
});

const onReset = (): void => {
	search.value = '';
	show.value = null;
};
</script>
