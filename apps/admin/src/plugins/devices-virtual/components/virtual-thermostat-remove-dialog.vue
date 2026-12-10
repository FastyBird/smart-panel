<template>
	<el-dialog
		v-model="visible"
		:title="t('devicesVirtualPlugin.thermostatRemoval.title', { device: props.device.name })"
		class="max-w-[560px]"
		:close-on-click-modal="!busy"
		:close-on-press-escape="!busy"
		:show-close="!busy"
		:before-close="onBeforeClose"
		data-test-id="thermostat-remove-dialog"
		@closed="onClosed"
	>
		<div
			v-if="phase === 'loading'"
			v-loading="true"
			class="h-16"
			data-test-id="thermostat-remove-loading"
		/>

		<template v-else-if="phase === 'confirm'">
			<p data-test-id="thermostat-remove-confirm">
				{{ t('devicesVirtualPlugin.thermostatRemoval.confirm', { device: props.device.name }) }}
			</p>
		</template>

		<template v-else>
			<p
				v-if="phase === 'release_required' || phase === 'failed'"
				class="mb-3"
				data-test-id="thermostat-remove-explain"
			>
				{{ t('devicesVirtualPlugin.thermostatRemoval.explain', { count: claims.length }) }}
			</p>
			<p
				v-else-if="phase === 'releasing'"
				class="mb-3"
				role="status"
				data-test-id="thermostat-remove-releasing"
			>
				{{ t('devicesVirtualPlugin.thermostatRemoval.releasing') }}
			</p>
			<p
				v-else-if="phase === 'deleting'"
				class="mb-3"
				role="status"
			>
				{{ t('devicesVirtualPlugin.thermostatRemoval.deleting') }}
			</p>

			<ul
				v-if="claims.length"
				class="flex flex-col gap-2 mb-3"
				:aria-label="t('devicesVirtualPlugin.thermostatRemoval.actuators')"
				data-test-id="thermostat-remove-claims"
			>
				<li
					v-for="claim in claims"
					:key="claim.id"
					class="flex items-center justify-between gap-2"
				>
					<span class="min-w-0 truncate">{{ t(`devicesVirtualPlugin.thermostatRemoval.roles.${claim.role}`) }} · {{ claimLabel(claim) }}</span>
					<status-tag
						:status="claimTone(claim)"
						:label="t(`devicesVirtualPlugin.thermostatRemoval.states.${claim.state}`)"
					/>
				</li>
			</ul>

			<el-alert
				v-if="hasMissing"
				type="warning"
				:title="t('devicesVirtualPlugin.thermostatRemoval.missing')"
				:closable="false"
				show-icon
				class="mb-2"
				data-test-id="thermostat-remove-missing"
			/>
			<el-alert
				v-if="reservedAgain"
				type="warning"
				:title="t('devicesVirtualPlugin.thermostatRemoval.reservedAgain')"
				:closable="false"
				show-icon
				class="mb-2"
				data-test-id="thermostat-remove-reserved-again"
			/>
			<el-alert
				v-if="phase === 'releasing' && slow"
				type="info"
				:title="t('devicesVirtualPlugin.thermostatRemoval.slow')"
				:closable="false"
				show-icon
				class="mb-2"
				data-test-id="thermostat-remove-slow"
			/>
			<el-alert
				v-if="phase === 'releasing' && pollError"
				type="warning"
				:title="pollError"
				:closable="false"
				show-icon
				class="mb-2"
			/>
		</template>

		<!-- The backend's reason is shown untouched: it names the guard that refused the request. -->
		<el-alert
			v-if="error"
			type="error"
			:title="error"
			:closable="false"
			show-icon
			class="mt-2"
			data-test-id="thermostat-remove-error"
		/>

		<template #footer>
			<el-button
				:disabled="busy"
				data-test-id="thermostat-remove-cancel"
				@click="visible = false"
			>
				{{ t(phase === 'releasing' ? 'devicesVirtualPlugin.thermostatRemoval.close' : 'devicesModule.buttons.cancel.title') }}
			</el-button>
			<el-button
				v-if="phase === 'confirm'"
				type="danger"
				:loading="busy"
				data-test-id="thermostat-remove-delete"
				@click="removal.remove"
			>
				{{ t('devicesVirtualPlugin.thermostatRemoval.delete') }}
			</el-button>
			<el-button
				v-else-if="phase === 'failed' && !claims.length"
				type="primary"
				data-test-id="thermostat-remove-retry"
				@click="removal.load"
			>
				{{ t('devicesVirtualPlugin.thermostatRemoval.retry') }}
			</el-button>
			<el-button
				v-else-if="phase !== 'loading'"
				type="danger"
				:loading="phase === 'releasing' || preparing || busy"
				:disabled="phase === 'releasing' || preparing || busy"
				data-test-id="thermostat-remove-release"
				@click="removal.releaseAndDelete"
			>
				{{ t('devicesVirtualPlugin.thermostatRemoval.releaseAndDelete') }}
			</el-button>
		</template>
	</el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElAlert, ElButton, ElDialog, vLoading } from 'element-plus';

import { PLUGINS_PREFIX } from '../../../app.constants';
import { StatusTag, getErrorReason, injectStoresManager, useBackend, useFlashMessage } from '../../../common';
import type { StatusTagStatus } from '../../../common/components/status-tag.types';
import type { IDeviceRemoveDialogProps } from '../../../modules/devices';
import { channelsPropertiesStoreKey, channelsStoreKey, devicesStoreKey } from '../../../modules/devices/store/keys';
import type { OpenApiPaths } from '../../../openapi.constants';
import { type ThermostatRemovalClaim, type ThermostatRemovalTransport, useThermostatRemoval } from '../composables/use-thermostat-removal';
import { DEVICES_VIRTUAL_PLUGIN_PREFIX } from '../devices-virtual.constants';

defineOptions({
	name: 'VirtualThermostatRemoveDialog',
});

const props = defineProps<IDeviceRemoveDialogProps>();

const emit = defineEmits<{
	(e: 'close'): void;
	(e: 'removed'): void;
}>();

const { t } = useI18n();
const backend = useBackend<OpenApiPaths>();
const flashMessage = useFlashMessage();
const storesManager = injectStoresManager();

const devicesStore = storesManager.getStore(devicesStoreKey);
const channelsStore = storesManager.getStore(channelsStoreKey);
const propertiesStore = storesManager.getStore(channelsPropertiesStoreKey);

const path = `/${PLUGINS_PREFIX}/${DEVICES_VIRTUAL_PLUGIN_PREFIX}/producers/thermostats/{id}` as const;
const fallbackError = t('devicesVirtualPlugin.thermostatRemoval.failed');

const transport: ThermostatRemovalTransport = {
	async read(id) {
		const { data, error, response } = await backend.client.GET(path, { params: { path: { id } } });

		if (response.status === 404) {
			return null;
		}

		if (!data) {
			throw new Error(getErrorReason(error as Parameters<typeof getErrorReason>[0], fallbackError));
		}

		return data.data;
	},
	async release(id, expectedRevision) {
		const { data, error } = await backend.client.POST(`${path}/release`, {
			params: { path: { id } },
			body: { expected_revision: expectedRevision },
		});

		if (!data) {
			throw new Error(getErrorReason(error as Parameters<typeof getErrorReason>[0], fallbackError));
		}

		return data.data;
	},
	async remove(id) {
		// The store throws `DevicesApiException` carrying the backend's reason, so a refusal reaches the dialog.
		await devicesStore.remove({ id });
	},
};

const removal = useThermostatRemoval({ deviceId: props.device.id, transport, fallbackError });
const { phase, claims, error, pollError, slow, hasMissing, reservedAgain, preparing, releaseSubmitted } = removal;

const visible = ref<boolean>(true);

// The delete request itself must not be abandoned halfway. Waiting on the release can be left: the backend
// keeps the release demand, and deleting again later finishes once it is proven.
const busy = computed<boolean>(() => phase.value === 'deleting');

const claimLabel = (claim: ThermostatRemovalClaim): string => {
	const property = claim.source_property ? propertiesStore.findById(claim.source_property) : null;
	const channel = property ? channelsStore.findById(property.channel) : null;
	const device = channel ? devicesStore.findById(channel.device) : null;

	if (device && channel) {
		return `${device.name} · ${channel.name}`;
	}

	return claim.source_identity;
};

const claimTone = (claim: ThermostatRemovalClaim): StatusTagStatus => {
	switch (claim.state) {
		case 'released':
			return 'ok';
		case 'releasing':
			return 'info';
		case 'missing':
			return 'danger';
		default:
			return 'warn';
	}
};

watch(phase, (value): void => {
	if (value === 'deleted') {
		flashMessage.success(t('devicesVirtualPlugin.thermostatRemoval.removed', { device: props.device.name }));

		emit('removed');
	}
});

const stopRemoval = (): void => {
	if (phase.value !== 'deleted') {
		removal.stop();
	}
};

// Stop as soon as the dialog starts closing: a read, release request or poll answered before the leave transition
// ends could otherwise still release or delete after the user canceled. The X icon, Escape and the overlay hide the
// dialog internally and report `update:modelValue` only after the transition, so they are stopped here, before the
// dialog hides. The delete request itself can not be dismissed (`busy`); the built-in triggers are off meanwhile.
const onBeforeClose = (done: () => void): void => {
	if (busy.value) {
		return;
	}

	stopRemoval();
	done();
};

// The footer button closes through the model, which reaches here synchronously.
watch(
	visible,
	(value): void => {
		if (!value) {
			stopRemoval();
		}
	},
	{ flush: 'sync' }
);

const onClosed = (): void => {
	if (phase.value === 'deleted') {
		return;
	}

	// Also when the dialog was dismissed while the release request was still in flight: the backend may hold the
	// demand even though the phase never reached `releasing`.
	if (phase.value === 'releasing' || releaseSubmitted.value) {
		flashMessage.info(t('devicesVirtualPlugin.thermostatRemoval.continues', { device: props.device.name }));
	}

	emit('close');
};

onMounted((): void => {
	void removal.load();
});

onBeforeUnmount((): void => {
	removal.stop();
});
</script>
