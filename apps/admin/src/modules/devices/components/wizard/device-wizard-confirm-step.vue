<template>
	<!-- The selected devices only: name, category and the adapter's options per device before they are added -->
	<el-form
		class="flex flex-col gap-3"
		status-icon
		@submit.prevent
	>
		<p class="m-0 text-help">{{ t('devicesModule.wizard.texts.confirmHint') }}</p>

		<device-wizard-adoption-progress
			v-if="props.progress"
			:progress="props.progress"
		/>

		<!-- Tablet portrait and phone: one card per device -->
		<ul
			v-if="asCards"
			class="flex flex-col gap-3 m-0 p-0 list-none"
			data-test-id="wizard-confirm-cards"
		>
			<li
				v-for="row in sortedRows"
				:key="row.key"
				class="flex flex-col gap-3 p-3 rounded-lg border border-solid border-light"
				data-test-id="wizard-confirm-card"
			>
				<div class="flex items-start gap-2">
					<div class="flex flex-col flex-1 min-w-0">
						<span class="text-card-title truncate">{{ nameFor(row) }}</span>
						<span class="text-help truncate">
							{{ props.identifierLabel }}:
							<code>{{ row.identifier }}</code>
						</span>
					</div>
					<status-tag
						:status="row.willUpdate ? 'warn' : 'ok'"
						:label="changeLabel(row)"
					/>
				</div>

				<template v-if="props.confirmationMode === 'editable'">
					<el-form-item
						:label="t('devicesModule.wizard.columns.name')"
						:error="fieldError(`name:${row.key}`)"
						class="mb-0!"
						label-position="top"
					>
						<el-input
							:model-value="props.nameByKey[row.key] ?? ''"
							:placeholder="t('devicesModule.fields.devices.name.placeholder')"
							@update:model-value="(value: string) => emit('update-name', row.key, value)"
						/>
					</el-form-item>
					<el-form-item
						:label="t('devicesModule.wizard.columns.category')"
						:error="fieldError(`category:${row.key}`)"
						class="mb-0!"
						label-position="top"
					>
						<el-select
							:model-value="props.categoryByKey[row.key] ?? null"
							:placeholder="t('devicesModule.fields.devices.category.placeholder')"
							filterable
							@update:model-value="(value: DevicesModuleDeviceCategory | null) => emit('update-category', row.key, value)"
						>
							<el-option
								v-for="option in row.categoryOptions"
								:key="option.value"
								:label="option.label"
								:value="option.value"
							/>
						</el-select>
					</el-form-item>
				</template>
				<span
					v-else
					class="text-body"
				>
					{{ categoryLabel(row) }}
				</span>

				<device-wizard-row-options
					v-if="hasOptions(row)"
					:row="row"
					:values="props.optionsByKey[row.key] ?? {}"
					layout="card"
					@update="(optionKey: string, value: IWizardOptionValue) => emit('update-option', row.key, optionKey, value)"
				/>
			</li>
		</ul>

		<!-- Tablet landscape and up: a table that fits the card, scrolling inside it with the name pinned when it cannot -->
		<div
			v-else
			ref="tableBox"
			class="min-w-0"
			data-test-id="wizard-confirm-table-scroll"
		>
			<el-table
				:data="sortedRows"
				table-layout="fixed"
				scrollbar-always-on
				class="w-full"
				data-test-id="wizard-confirm-table"
			>
				<el-table-column
					:label="t('devicesModule.wizard.columns.name')"
					:min-width="NAME_WIDTH"
					fixed="left"
				>
					<template #default="{ row }: { row: IWizardRow }">
						<el-form-item
							v-if="props.confirmationMode === 'editable'"
							:error="fieldError(`name:${row.key}`)"
							class="mb-0!"
						>
							<el-input
								:model-value="props.nameByKey[row.key] ?? ''"
								:placeholder="t('devicesModule.fields.devices.name.placeholder')"
								:aria-label="t('devicesModule.wizard.columns.name')"
								@update:model-value="(value: string) => emit('update-name', row.key, value)"
							/>
						</el-form-item>
						<span
							v-else
							class="font-medium"
						>
							{{ nameFor(row) }}
						</span>
						<code
							v-if="fit.identifierInline"
							class="block text-help truncate"
							data-test-id="wizard-confirm-inline-identifier"
						>
							{{ row.identifier }}
						</code>
					</template>
				</el-table-column>

				<el-table-column
					v-if="!fit.identifierInline"
					:label="props.identifierLabel"
					:min-width="IDENTIFIER_WIDTH"
				>
					<template #default="{ row }: { row: IWizardRow }">
						<code class="text-sm break-all">{{ row.identifier }}</code>
					</template>
				</el-table-column>

				<el-table-column
					:label="t('devicesModule.wizard.columns.change')"
					:width="CHANGE_WIDTH"
				>
					<template #default="{ row }: { row: IWizardRow }">
						<status-tag
							:status="row.willUpdate ? 'warn' : 'ok'"
							:label="changeLabel(row)"
						/>
					</template>
				</el-table-column>

				<el-table-column
					:label="t('devicesModule.wizard.columns.category')"
					:min-width="CATEGORY_WIDTH"
				>
					<template #default="{ row }: { row: IWizardRow }">
						<el-form-item
							v-if="props.confirmationMode === 'editable'"
							:error="fieldError(`category:${row.key}`)"
							class="mb-0!"
						>
							<el-select
								:model-value="props.categoryByKey[row.key] ?? null"
								:placeholder="t('devicesModule.fields.devices.category.placeholder')"
								:aria-label="t('devicesModule.wizard.columns.category')"
								filterable
								@update:model-value="(value: DevicesModuleDeviceCategory | null) => emit('update-category', row.key, value)"
							>
								<el-option
									v-for="option in row.categoryOptions"
									:key="option.value"
									:label="option.label"
									:value="option.value"
								/>
							</el-select>
						</el-form-item>
						<span v-else>{{ categoryLabel(row) }}</span>
					</template>
				</el-table-column>

				<el-table-column
					v-if="anyOptions"
					:label="t('devicesModule.wizard.columns.options')"
					:min-width="OPTIONS_WIDTH"
				>
					<template #default="{ row }: { row: IWizardRow }">
						<device-wizard-row-options
							v-if="hasOptions(row)"
							:row="row"
							:values="props.optionsByKey[row.key] ?? {}"
							layout="table"
							@update="(optionKey: string, value: IWizardOptionValue) => emit('update-option', row.key, optionKey, value)"
						/>
					</template>
				</el-table-column>
			</el-table>
		</div>
	</el-form>
</template>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElForm, ElFormItem, ElInput, ElOption, ElSelect, ElTable, ElTableColumn } from 'element-plus';

import { StatusTag, useSizeClass } from '../../../../common';
import type { DevicesModuleDeviceCategory } from '../../../../openapi.constants';

import DeviceWizardAdoptionProgress from './device-wizard-adoption-progress.vue';
import { useWizardTableFit } from './device-wizard-columns';
import DeviceWizardRowOptions from './device-wizard-row-options.vue';
import { compareLocale } from './device-wizard.sort';
import type { IWizardAdoptionProgress, IWizardOptionValue, IWizardRow } from './device-wizard.types';
import { useWizardFieldError } from './use-wizard-validation';

defineOptions({
	name: 'DeviceWizardConfirmStep',
});

interface IProps {
	/** The selected devices */
	rows: IWizardRow[];
	nameByKey: Record<string, string>;
	categoryByKey: Record<string, DevicesModuleDeviceCategory | null>;
	optionsByKey: Record<string, Record<string, IWizardOptionValue>>;
	identifierLabel: string;
	confirmationMode: 'editable' | 'selection-only';
	identifierPriority?: 'low';
	/** A running adoption, device by device */
	progress?: IWizardAdoptionProgress | null;
}

const props = withDefaults(defineProps<IProps>(), { identifierPriority: undefined, progress: null });

const emit = defineEmits<{
	(e: 'update-name', key: string, value: string): void;
	(e: 'update-category', key: string, value: DevicesModuleDeviceCategory | null): void;
	(e: 'update-option', key: string, optionKey: string, value: IWizardOptionValue): void;
}>();

const { t } = useI18n();
const fieldError = useWizardFieldError();
const { isPhone, isTabletPortrait } = useSizeClass();

// Spec section 6: the Confirm table becomes one card per device on tablet portrait (and on phone)
const asCards = computed<boolean>(() => isPhone.value || isTabletPortrait.value);

const hasOptions = (row: IWizardRow): boolean => (row.options?.length ?? 0) > 0;

const anyOptions = computed<boolean>(() => props.rows.some(hasOptions));

const NAME_WIDTH = 220;
const IDENTIFIER_WIDTH = 150;
const CHANGE_WIDTH = 150;
const CATEGORY_WIDTH = 220;
const OPTIONS_WIDTH = 260;

// The options column needs more room than the base columns, so a long identifier folds under the name to make space
const fit = useWizardTableFit(useTemplateRef<HTMLElement>('tableBox'), {
	baseWidth: () => NAME_WIDTH + CHANGE_WIDTH + CATEGORY_WIDTH + (anyOptions.value ? OPTIONS_WIDTH : 0),
	identifierWidth: IDENTIFIER_WIDTH,
	identifierPriority: () => props.identifierPriority,
	columns: [],
});

const nameFor = (row: IWizardRow): string => props.nameByKey[row.key] || row.suggestedName;

const categoryLabel = (row: IWizardRow): string => {
	const category = props.categoryByKey[row.key] ?? row.suggestedCategory;

	return row.categoryOptions.find((option) => option.value === category)?.label ?? '';
};

const changeLabel = (row: IWizardRow): string =>
	row.willUpdate ? t('devicesModule.wizard.statuses.willUpdate') : t('devicesModule.wizard.statuses.willCreate');

// The order is fixed for the step, so a row does not jump while its name is typed
const sortedRows = computed<IWizardRow[]>(() => [...props.rows].sort((a, b) => compareLocale(a.suggestedName, b.suggestedName)));
</script>
