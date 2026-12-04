<template>
	<!-- Spec section 7: the host draws the identity row (with the Enabled switch) and saves; the plugin draws only its
	     form sections. <plugin-form-section>, <secret-input> and <test-connection> are registered by the admin -->
	<el-form
		ref="formEl"
		:model="model"
		:rules="rules"
		label-position="top"
	>
		<plugin-form-section
			:title="t('exampleExtension.sections.connection.title')"
			:description="t('exampleExtension.sections.connection.description')"
		>
			<!-- A plugin does not raise toasts (spec section 7): a failed save is reported in the form -->
			<el-alert
				v-if="saveError"
				type="error"
				:title="t('exampleExtension.messages.notSaved')"
				:closable="false"
				show-icon
			/>

			<el-form-item
				:label="t('exampleExtension.fields.endpoint.label')"
				prop="endpoint"
			>
				<el-input
					v-model="model.endpoint"
					:placeholder="t('exampleExtension.fields.endpoint.placeholder')"
					:disabled="result === 'working'"
					name="endpoint"
				/>
			</el-form-item>

			<el-form-item
				:label="t('exampleExtension.fields.apiToken.label')"
				prop="apiToken"
			>
				<secret-input
					ref="apiTokenInput"
					v-model="model.apiToken"
					:saved-hint="model.apiTokenConfigured ? '' : null"
					:disabled="result === 'working'"
					name="apiToken"
					removable
				/>
				<div class="text-help">
					{{ t('exampleExtension.fields.apiToken.help') }}
				</div>
			</el-form-item>

			<!-- A new key per edit of the tested fields: a result, or a test still running, belongs to the values it tested -->
			<test-connection
				:key="testRevision"
				:run="runConnectionTest"
			/>
		</plugin-form-section>
	</el-form>
</template>

<script setup lang="ts">
import { getCurrentInstance, onBeforeUnmount, reactive, ref, toRaw, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElForm, ElFormItem, ElInput, type FormInstance, type FormRules } from 'element-plus';

import type {
	AdminPluginConfigEditFormEmits,
	AdminPluginConfigEditFormProps,
	AdminPluginFormResult,
	AdminSecretInputExpose,
	AdminTestConnectionResult,
} from '@fastybird/smart-panel-extension-sdk';

import type { IExampleExtensionConfig } from './example-extension.types';

defineOptions({
	name: 'ExampleExtensionConfigForm',
});

const props = defineProps<AdminPluginConfigEditFormProps<IExampleExtensionConfig>>();

const emit = defineEmits<AdminPluginConfigEditFormEmits>();

const { t } = useI18n();

// The admin's API client (openapi-fetch). An extension is built outside the admin, so it reads the client from the
// app's global properties and calls the plugin's own routes by path
type BackendClient = {
	GET: (path: string) => Promise<{ data?: unknown; error?: unknown }>;
	PATCH: (path: string, init: { params: { path: Record<string, string> }; body: unknown }) => Promise<{ data?: unknown; error?: unknown }>;
	POST: (path: string, init: { body: unknown }) => Promise<{ data?: unknown; error?: unknown }>;
};

// The answer of the extension's own `test-connection` route (src/models/test-connection.model.ts)
type ConnectionTestAnswer = {
	ok: boolean;
	reason?: 'no_endpoint' | 'token_required' | 'insecure' | 'blocked' | 'unreachable' | 'rejected';
	status?: number;
};

const backend = getCurrentInstance()?.appContext.config.globalProperties['backend'] as BackendClient;

// The form edits the config object the host passes in: the host's Enabled switch writes `enabled` into the same
// object. The API token is write-only: `undefined` keeps the stored one, a string replaces it, `null` removes it
const model = reactive(props.config) as IExampleExtensionConfig & { apiToken?: string | null };

let saved = structuredClone(toRaw(model));

const formEl = ref<FormInstance | undefined>(undefined);
const apiTokenInput = ref<AdminSecretInputExpose | null>(null);
const result = ref<AdminPluginFormResult>('none');
const saveError = ref<boolean>(false);
const testRevision = ref<number>(0);

let resultTimer: ReturnType<typeof setTimeout> | undefined;

const rules = reactive<FormRules>({
	endpoint: [{ type: 'url', message: t('exampleExtension.fields.endpoint.invalid'), trigger: 'blur' }],
});

const isChanged = (): boolean =>
	model.enabled !== saved.enabled || (model.endpoint || null) !== (saved.endpoint || null) || model.apiToken !== undefined;

const setResult = (value: AdminPluginFormResult): void => {
	clearTimeout(resultTimer);

	result.value = value;

	emit('update:remote-form-result', value);

	// The host re-enables Save once the result is back to `none`
	if (value === 'ok' || value === 'error') {
		resultTimer = setTimeout((): void => setResult('none'), 2000);
	}
};

const save = async (): Promise<void> => {
	if (!(await formEl.value?.validate().catch(() => false))) {
		return;
	}

	saveError.value = false;
	setResult('working');

	// What is sent becomes the saved state, not the model when the answer arrives: a field edited while the request
	// runs was not sent, so it stays unsaved
	const sent = { enabled: model.enabled, endpoint: model.endpoint || null, apiToken: model.apiToken };

	let failed: boolean;

	try {
		// The update takes snake case and only what the form changes; leaving `api_token` out keeps the stored token
		const { error } = await backend.PATCH('/modules/config/config/plugin/{plugin}', {
			params: { path: { plugin: model.type } },
			body: {
				data: {
					type: model.type,
					enabled: sent.enabled,
					endpoint: sent.endpoint,
					...(sent.apiToken !== undefined ? { api_token: sent.apiToken } : {}),
				},
			},
		});

		failed = Boolean(error);
	} catch {
		// The request did not reach the backend (network, aborted)
		failed = true;
	}

	if (failed) {
		saveError.value = true;
		setResult('error');

		return;
	}

	// The backend never returns the token, only whether one is stored: the token just sent decides that
	const apiTokenConfigured = sent.apiToken === undefined ? saved.apiTokenConfigured : sent.apiToken !== null;

	// A test result depends on the saved values too (the stored token goes only to the saved endpoint)
	if (sent.endpoint !== (saved.endpoint || null) || apiTokenConfigured !== saved.apiTokenConfigured) {
		testRevision.value++;
	}

	saved = { ...saved, enabled: sent.enabled, endpoint: sent.endpoint, apiTokenConfigured };
	model.apiTokenConfigured = apiTokenConfigured;

	// A token typed while the request ran is a new replacement: it stays in the field, unsaved
	if (model.apiToken === sent.apiToken) {
		delete model.apiToken;
		apiTokenInput.value?.reset();
	}

	const stillChanged = isChanged();

	emit('update:remote-form-changed', stillChanged);

	// The host closes the editor on `ok`. Its Enabled switch stays live while the request runs, so a switch flipped
	// meanwhile was not sent: the editor stays open with that change unsaved
	setResult(stillChanged ? 'none' : 'ok');
};

const discard = (): void => {
	saveError.value = false;
	Object.assign(model, structuredClone(saved));
	delete model.apiToken;
	apiTokenInput.value?.reset();

	formEl.value?.clearValidate();
};

// Not named `testConnection`: in <script setup> a binding with a component's camel-case name takes the place of that
// globally registered component, so <test-connection> would render this function instead
const runConnectionTest = async (): Promise<AdminTestConnectionResult> => {
	if (!model.endpoint) {
		return { ok: false, message: t('exampleExtension.test.noEndpoint') };
	}

	// The extension's own backend route (`routePrefix` in package.json), served under /plugins. It tests what the form
	// shows, saved or not; a token left untouched is the stored one, which the backend sends only to the stored endpoint
	let answer: ConnectionTestAnswer | undefined;

	try {
		const { data, error } = await backend.POST('/plugins/example-extension/test-connection', {
			body: {
				data: {
					endpoint: model.endpoint,
					...(model.apiToken !== undefined ? { api_token: model.apiToken } : {}),
				},
			},
		});

		answer = error ? undefined : (data as ConnectionTestAnswer | undefined);
	} catch {
		answer = undefined;
	}

	if (!answer) {
		return { ok: false, message: t('exampleExtension.test.failed') };
	}

	if (answer.ok) {
		return { ok: true, message: t('exampleExtension.test.ok', { status: answer.status }) };
	}

	switch (answer.reason) {
		case 'no_endpoint':
			return { ok: false, message: t('exampleExtension.test.noEndpoint') };
		case 'token_required':
			return { ok: false, message: t('exampleExtension.test.tokenRequired') };
		case 'insecure':
			return { ok: false, message: t('exampleExtension.test.insecure') };
		case 'blocked':
			return { ok: false, message: t('exampleExtension.test.blocked') };
		case 'unreachable':
			return { ok: false, message: t('exampleExtension.test.unreachable') };
		case 'rejected':
			return { ok: false, message: t('exampleExtension.test.rejected', { status: answer.status }) };
		default:
			return { ok: false, message: t('exampleExtension.test.failed') };
	}
};

watch(
	(): boolean => props.remoteFormSubmit === true,
	(submit: boolean): void => {
		if (submit) {
			emit('update:remote-form-submit', false);

			void save();
		}
	}
);

watch(
	(): boolean => props.remoteFormReset === true,
	(reset: boolean): void => {
		if (reset) {
			emit('update:remote-form-reset', false);

			discard();
		}
	}
);

watch(
	model,
	(): void => {
		emit('update:remote-form-changed', isChanged());
	},
	{ deep: true }
);

watch(
	(): [string | null, string | null | undefined] => [model.endpoint, model.apiToken],
	(): void => {
		testRevision.value++;
	}
);

onBeforeUnmount((): void => {
	clearTimeout(resultTimer);
});
</script>
