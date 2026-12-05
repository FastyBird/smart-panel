<template>
	<div class="flex flex-col gap-3 h-full overflow-hidden">
		<el-alert
			:title="hasFailures ? t('devicesModule.wizard.texts.resultsFailed') : t('devicesModule.wizard.texts.resultsSuccess')"
			:type="hasFailures ? 'warning' : 'success'"
			:closable="false"
			show-icon
			class="shrink-0"
		/>

		<!-- The table fits the card, scrolling inside it with the name pinned when it cannot -->
		<div
			ref="tableBox"
			class="min-h-0 min-w-0 flex-grow"
			data-test-id="wizard-results-table-scroll"
		>
			<el-table
				:data="sortedResults"
				class="h-full w-full"
				table-layout="fixed"
				scrollbar-always-on
			>
				<el-table-column
					:label="t('devicesModule.wizard.columns.status')"
					:width="STATUS_WIDTH"
					fixed="left"
				>
					<template #default="{ row }: { row: IWizardResult }">
						<status-tag
							:status="resultStatus(row.status)"
							:label="t(`devicesModule.wizard.statuses.${row.status}`)"
						/>
					</template>
				</el-table-column>

				<el-table-column
					:label="t('devicesModule.wizard.columns.name')"
					:min-width="NAME_WIDTH"
					fixed="left"
				>
					<template #default="{ row }: { row: IWizardResult }">
						<span class="font-medium">{{ row.name }}</span>
						<code
							v-if="fit.identifierInline"
							class="block text-help truncate"
							data-test-id="wizard-results-inline-identifier"
						>
							{{ row.identifier }}
						</code>
					</template>
				</el-table-column>

				<el-table-column
					v-if="!fit.identifierInline"
					:label="identifierLabel"
					:min-width="IDENTIFIER_WIDTH"
				>
					<template #default="{ row }: { row: IWizardResult }">
						<code class="text-sm break-all">{{ row.identifier }}</code>
					</template>
				</el-table-column>

				<el-table-column
					:label="t('devicesModule.wizard.columns.error')"
					:min-width="ERROR_WIDTH"
				>
					<template #default="{ row }: { row: IWizardResult }">
						<span
							v-if="row.error"
							class="text-danger"
						>
							{{ row.error }}
						</span>
						<span
							v-else
							class="text-secondary"
						>
							&mdash;
						</span>
					</template>
				</el-table-column>

				<el-table-column
					v-if="hasFailures"
					:width="RETRY_WIDTH"
					align="right"
				>
					<template #default="{ row }: { row: IWizardResult }">
						<!-- Partial success: a failed device is retried on its own, the added ones stay as they are -->
						<el-button
							v-if="row.status === 'failed'"
							:loading="props.retrying"
							:disabled="props.retrying"
							:aria-label="t('devicesModule.wizard.actions.retryDevice', { name: row.name })"
							size="small"
							data-test-id="wizard-result-retry"
							@click="emit('retry', row.key)"
						>
							{{ t('devicesModule.wizard.actions.retry') }}
						</el-button>
					</template>
				</el-table-column>

				<el-table-column
					v-for="column in fit.columns"
					:key="column.key"
					:label="column.label"
					:width="column.width"
					:min-width="column.minWidth"
				>
					<template #default="{ row }: { row: IWizardResult }">
						<device-wizard-cell :cell="row.cells?.[column.key]" />
					</template>
				</el-table-column>
			</el-table>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElTable, ElTableColumn } from 'element-plus';

import { StatusTag, type StatusTagStatus } from '../../../../common';

import DeviceWizardCell from './device-wizard-cell.vue';
import { useWizardTableFit } from './device-wizard-columns';
import { compareLocale } from './device-wizard.sort';
import { type IWizardColumn, type IWizardResult, wizardResultTagType } from './device-wizard.types';

defineOptions({
	name: 'DeviceWizardResultsStep',
});

interface IProps {
	results: IWizardResult[];
	columns: IWizardColumn[];
	identifierLabel: string;
	identifierPriority?: 'low';
	/** A retry of failed devices is on its way */
	retrying?: boolean;
}

const props = withDefaults(defineProps<IProps>(), { identifierPriority: undefined, retrying: false });

const emit = defineEmits<{
	(e: 'retry', key: string): void;
}>();

const { t } = useI18n();

const resultStatus = (status: IWizardResult['status']): StatusTagStatus => {
	const type = wizardResultTagType(status);

	return type === 'success' ? 'ok' : type;
};

const hasFailures = computed<boolean>(() => props.results.some((item) => item.status === 'failed'));

const extraColumns = computed<IWizardColumn[]>(() => props.columns.filter((column) => column.steps.includes('results')));

const STATUS_WIDTH = 140;
const NAME_WIDTH = 200;
const IDENTIFIER_WIDTH = 150;
const ERROR_WIDTH = 180;
const RETRY_WIDTH = 100;

const fit = useWizardTableFit(useTemplateRef<HTMLElement>('tableBox'), {
	baseWidth: () => STATUS_WIDTH + NAME_WIDTH + ERROR_WIDTH + (hasFailures.value ? RETRY_WIDTH : 0),
	identifierWidth: IDENTIFIER_WIDTH,
	identifierPriority: () => props.identifierPriority,
	columns: extraColumns,
});

// Failures rise to the top so the user immediately sees what needs attention, then created
// devices, then updates and no-change results, falling back to name within each bucket.
const sortedResults = computed<IWizardResult[]>(() => {
	const rank = (status: IWizardResult['status']): number => {
		if (status === 'failed') {
			return 0;
		}

		if (status === 'created') {
			return 1;
		}

		return status === 'updated' ? 2 : 3;
	};

	return props.results.slice().sort((a, b) => {
		const diff = rank(a.status) - rank(b.status);

		return diff !== 0 ? diff : compareLocale(a.name, b.name);
	});
});
</script>
