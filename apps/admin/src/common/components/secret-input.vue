<template>
	<div
		class="w-full"
		data-test-id="secret-input"
	>
		<div
			v-if="markedForRemoval"
			class="flex items-center gap-2 min-h-8 pl-3 pr-1 rounded-[6px] border border-solid border-default bg-fill-light"
			data-test-id="secret-input-removed"
		>
			<icon
				icon="mdi:delete-outline"
				class="text-danger shrink-0"
				aria-hidden="true"
			/>
			<span class="flex-1 min-w-0 truncate text-danger">
				{{ t('application.secretInput.willBeRemoved') }}
			</span>
			<el-button
				:disabled="props.disabled"
				link
				type="primary"
				data-test-id="secret-input-keep"
				@click="onKeep"
			>
				{{ t('application.secretInput.keep') }}
			</el-button>
		</div>

		<div
			v-else-if="showSaved"
			class="flex items-center gap-2 min-h-8 pl-3 pr-1 rounded-[6px] border border-solid border-default bg-fill-light"
			data-test-id="secret-input-saved"
		>
			<icon
				icon="mdi:lock-outline"
				class="text-secondary shrink-0"
				aria-hidden="true"
			/>
			<span class="flex-1 min-w-0 truncate text-body">
				{{ t('application.secretInput.saved') }}
				<span
					v-if="props.savedHint"
					class="text-secondary"
				>
					· {{ props.savedHint }}
				</span>
			</span>
			<el-button
				:disabled="props.disabled"
				link
				type="primary"
				data-test-id="secret-input-replace"
				@click="onReplace"
			>
				{{ t('application.secretInput.replace') }}
			</el-button>
			<el-button
				v-if="props.removable"
				:disabled="props.disabled"
				link
				type="danger"
				data-test-id="secret-input-remove"
				@click="onRemove"
			>
				{{ t('application.secretInput.remove') }}
			</el-button>
		</div>

		<div
			v-else
			class="flex items-start gap-2"
		>
			<el-input
				ref="inputRef"
				:model-value="props.modelValue ?? ''"
				:placeholder="props.placeholder ?? t('application.secretInput.placeholder')"
				:name="props.name"
				:disabled="props.disabled"
				:type="props.type"
				:rows="props.type === 'textarea' ? props.rows : undefined"
				:show-password="props.type === 'password'"
				autocomplete="new-password"
				data-test-id="secret-input-field"
				@update:model-value="onInput"
				@blur="onBlur"
			/>
			<el-button
				v-if="replacing"
				:disabled="props.disabled"
				data-test-id="secret-input-cancel"
				@click="onCancel"
			>
				{{ t('application.secretInput.cancel') }}
			</el-button>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElInput } from 'element-plus';

import { Icon } from '@iconify/vue';

import type { SecretInputExpose, SecretInputProps } from './secret-input.types';

defineOptions({
	name: 'SecretInput',
});

const props = withDefaults(defineProps<SecretInputProps>(), {
	modelValue: undefined,
	savedHint: undefined,
	placeholder: undefined,
	name: undefined,
	disabled: false,
	removable: false,
	type: 'password',
	rows: 3,
});

const emit = defineEmits<{
	(e: 'update:modelValue', value: string | null | undefined): void;
}>();

const { t } = useI18n();

const inputRef = ref<InstanceType<typeof ElInput> | null>(null);

// A stored secret is never sent to the admin, so it is never shown: only its hint, until the user replaces it
const isStored = computed<boolean>((): boolean => props.savedHint !== undefined && props.savedHint !== null);

// Mounted again (a v-if around it) while the form still holds a new value: that value stays in view, not under Saved
const replacing = ref<boolean>(isStored.value && typeof props.modelValue === 'string');

const showSaved = computed<boolean>((): boolean => isStored.value && !replacing.value);

const markedForRemoval = computed<boolean>((): boolean => props.removable && isStored.value && props.modelValue === null);

// The last value this input sent: the parent handing it back is not the parent clearing it
let emitted: string | null | undefined = props.modelValue;

const emitValue = (value: string | null | undefined): void => {
	emitted = value;

	emit('update:modelValue', value);
};

watch(
	(): string | null | undefined => props.savedHint,
	(hint: string | null | undefined): void => {
		// After a save the new secret is stored with a new hint: show the hint again
		if (hint !== undefined && hint !== null) {
			replacing.value = false;
		}
	}
);

watch(
	(): string | null | undefined => props.modelValue,
	(value: string | null | undefined): void => {
		// The parent clears the new value after saving it: the stored secret is shown again, even when its hint
		// did not change (same suffix, or a constant indicator). A field the user emptied stays open
		if (replacing.value && isStored.value && value === undefined && emitted !== undefined) {
			replacing.value = false;
		}

		emitted = value;
	}
);

const onReplace = async (): Promise<void> => {
	replacing.value = true;

	// Nothing typed yet is no change: the stored secret stays until a new one is entered
	emitValue(undefined);

	await nextTick();

	inputRef.value?.focus();
};

const onCancel = (): void => {
	replacing.value = false;

	// No new value: the stored secret stays as it is
	emitValue(undefined);
};

const onRemove = (): void => {
	emitValue(null);
};

const onKeep = (): void => {
	emitValue(undefined);
};

// Replace left with nothing in it changes nothing: the stored secret is shown again. A save or reset of the rest of
// the form leaves the value `undefined`, so the form calls `reset()` for those
const onBlur = (): void => {
	if (replacing.value && isStored.value && (props.modelValue === undefined || props.modelValue === '')) {
		replacing.value = false;
	}
};

const reset = (): void => {
	replacing.value = false;

	emitted = props.modelValue;
};

defineExpose<SecretInputExpose>({ reset });

// Typed and emptied again is untouched, not an empty secret: the stored one stays
const onInput = (value: string): void => {
	emitValue(value === '' ? undefined : value);
};
</script>
