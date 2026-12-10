<template>
	<div class="flex flex-col gap-4">
		<el-alert
			v-if="fieldError('template')"
			:title="fieldError('template')"
			type="error"
			:closable="false"
			show-icon
		/>
		<el-alert
			v-if="loadError"
			type="error"
			:closable="false"
			show-icon
			:title="loadError"
		/>

		<div v-if="loading">
			{{ t('devicesModbusPlugin.wizard.template.loading') }}
		</div>

		<el-card
			shadow="never"
			class="cursor-pointer"
			:class="{ 'border-[var(--el-color-primary)]!': wizard.state.startedEmpty, 'opacity-50 pointer-events-none': wizard.applyingTemplate.value }"
			role="button"
			:tabindex="wizard.applyingTemplate.value ? -1 : 0"
			:aria-pressed="wizard.state.startedEmpty"
			:aria-disabled="wizard.applyingTemplate.value"
			data-test-id="template-start-empty"
			@click="wizard.startEmpty()"
			@keydown.enter.self.prevent="onStartEmptyKey"
			@keydown.space.self.prevent="onStartEmptyKey"
		>
			<div class="font-bold">
				{{ t('devicesModbusPlugin.wizard.template.startEmpty.title') }}
			</div>
			<div class="text-sm">
				{{ t('devicesModbusPlugin.wizard.template.startEmpty.description') }}
			</div>
		</el-card>
		<el-button
			:disabled="loading || wizard.applyingTemplate.value"
			data-test-id="template-browse"
			@click="showTemplates = !showTemplates"
		>
			{{ t('devicesModbusPlugin.wizard.template.browse') }}
		</el-button>

		<div
			v-if="showTemplates"
			class="grid gap-3 grid-cols-1 tp:grid-cols-2 dt:grid-cols-3"
		>
			<el-card
				v-for="template in templates"
				:key="template.id"
				shadow="never"
				class="cursor-pointer"
				role="button"
				tabindex="0"
				:aria-pressed="wizard.state.template?.id === template.id"
				:class="{ 'border-[var(--el-color-primary)]!': wizard.state.template?.id === template.id }"
				:data-test-id="`template-${template.id}`"
				@click="onSelect(template.id)"
				@keydown.enter.self.prevent="onSelect(template.id)"
				@keydown.space.self.prevent="onSelect(template.id)"
			>
				<div class="font-bold">
					{{ template.name }}
				</div>
				<div class="text-sm">
					{{ [template.manufacturer, template.model].filter((part) => part !== '').join(' ') }}
				</div>
				<div class="mt-2 flex flex-wrap gap-1">
					<el-tag
						size="small"
						:type="template.source === 'builtin' ? 'info' : 'success'"
					>
						{{
							template.source === 'builtin'
								? t('devicesModbusPlugin.wizard.template.source.builtin')
								: t('devicesModbusPlugin.wizard.template.source.user')
						}}
					</el-tag>
					<el-tag
						v-if="template.overridesBuiltin"
						size="small"
						type="warning"
					>
						{{ t('devicesModbusPlugin.wizard.template.overrides') }}
					</el-tag>
				</div>
				<div class="text-xs mt-2">
					{{ t('devicesModbusPlugin.wizard.template.counts', { channels: template.channelCount, points: template.pointCount }) }}
				</div>
			</el-card>
		</div>

		<div v-if="!loading && templates.length === 0">
			{{ t('devicesModbusPlugin.wizard.template.none') }}
		</div>

		<el-alert
			v-if="wizard.endpointMismatch.value"
			type="warning"
			:closable="false"
			show-icon
			class="mb-3"
			data-test-id="template-endpoint-mismatch"
			:title="
				t('devicesModbusPlugin.wizard.template.endpointMismatch', {
					expectedFraming: t(`devicesModbusPlugin.endpoints.framing.${wizard.endpointMismatch.value.expected.framing}`),
					expectedPort: wizard.endpointMismatch.value.expected.port,
					framing: t(`devicesModbusPlugin.endpoints.framing.${wizard.endpointMismatch.value.actual.framing}`),
					port: wizard.endpointMismatch.value.actual.port,
				})
			"
		/>

		<div v-if="fileErrors.length > 0">
			<el-alert
				type="warning"
				:closable="false"
				show-icon
				:title="t('devicesModbusPlugin.wizard.template.fileErrors')"
			>
				<ul class="m-0 pl-4 text-xs">
					<li
						v-for="(row, index) in fileErrors"
						:key="index"
					>
						{{ row.path }}: {{ row.error }}
					</li>
				</ul>
			</el-alert>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElCard, ElTag } from 'element-plus';

import { getRequestErrorMessage, injectStoresManager, useFlashMessage } from '../../../../common';
import { useWizardFieldError } from '../../../../modules/devices/components/wizard/use-wizard-validation';
import { modbusTemplatesStoreKey } from '../../store/keys';
import type { IModbusTemplateSummary } from '../../store/templates.types';

import type { IModbusWizardTemplateStepProps } from './modbus-wizard-template-step.types';

defineOptions({
	name: 'ModbusWizardTemplateStep',
});

const props = defineProps<IModbusWizardTemplateStepProps>();

const { t } = useI18n();
const fieldError = useWizardFieldError();
const flashMessage = useFlashMessage();

const templatesStore = injectStoresManager().getStore(modbusTemplatesStoreKey);

const loading = ref<boolean>(false);
const showTemplates = ref(props.wizard.state.template !== null);
const loadError = ref<string | null>(null);

const templates = computed<IModbusTemplateSummary[]>(() => templatesStore.catalog?.templates ?? []);

const fileErrors = computed<{ path: string; error: string }[]>(() =>
	(templatesStore.catalog?.files ?? []).flatMap((file) => file.errors.map((error) => ({ path: file.path, error })))
);

const onSelect = async (id: string): Promise<void> => {
	if (props.wizard.applyingTemplate.value) {
		return;
	}

	try {
		await props.wizard.applyTemplate(id);
	} catch (error: unknown) {
		flashMessage.error(getRequestErrorMessage(error, t('devicesModbusPlugin.wizard.template.applyFailed'), t));
	}
};

// The card is dimmed with pointer-events off while a template applies; the keyboard path honours the same lock.
const onStartEmptyKey = (): void => {
	if (props.wizard.applyingTemplate.value) {
		return;
	}

	props.wizard.startEmpty();
};

onMounted(async () => {
	if (templatesStore.catalog !== null) {
		return;
	}

	loading.value = true;

	try {
		await templatesStore.fetch();
	} catch (error: unknown) {
		loadError.value = getRequestErrorMessage(error, t('devicesModbusPlugin.wizard.template.loadFailed'), t);
	} finally {
		loading.value = false;
	}
});
</script>
