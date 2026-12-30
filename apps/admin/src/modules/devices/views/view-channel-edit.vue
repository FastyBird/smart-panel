<template>
	<view-header
		:title="t('devicesModule.headings.channels.edit')"
		:subtitle="channel?.name"
		icon="mdi:pencil-outline"
		left="close"
		:primary="{ label: t('devicesModule.buttons.save.title'), handler: onSubmit }"
		@back="() => (remoteFormChanged ? onDiscard() : onClose())"
	/>

	<app-breadcrumbs :items="breadcrumbs" />

	<div
		v-loading="isLoading || channel === null"
		:element-loading-text="t('devicesModule.texts.channels.loadingChannel')"
		class="flex flex-col overflow-hidden h-full"
	>
		<el-scrollbar
			v-if="channel !== null && !managed"
			class="form-body grow-1 p-3 tp:p-6"
		>
			<component
				:is="element?.components?.channelEditForm"
				v-if="typeof element?.components?.channelEditForm !== 'undefined'"
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				v-model:remote-form-changed="remoteFormChanged"
				:channel="channel"
			/>

			<channel-edit-form
				v-else
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				v-model:remote-form-changed="remoteFormChanged"
				:channel="channel"
			/>
		</el-scrollbar>

		<!-- Wherever the phone app bar is not there to carry Save: in a drawer, and on a page kept open past 720 px.
		     Hidden rather than removed, so a plugin's teleported Next button keeps its target through a resize -->
		<form-footer
			v-show="inDrawer || !isPhone"
			:dirty="remoteFormChanged"
			:saving="remoteFormResult === FormResult.WORKING"
			@discard="onDiscard"
			@close="onClose"
		>
			<!-- Plugin add forms with several steps teleport their own primary button (Next) here -->
			<template #primary>
				<div
					:id="SUBMIT_FORM_SM"
					class="order-2 inline-block [&>*:first-child:not(:only-child)]:hidden"
				>
					<el-button
						:loading="remoteFormResult === FormResult.WORKING"
						:disabled="isLoading || remoteFormResult !== FormResult.NONE || !remoteFormChanged"
						type="primary"
						@click="onSubmit"
					>
						<template
							v-if="remoteFormResult === FormResult.OK || remoteFormResult === FormResult.ERROR"
							#icon
						>
							<icon
								v-if="remoteFormResult === FormResult.OK"
								icon="mdi:check-circle-outline"
							/>
							<icon
								v-else-if="remoteFormResult === FormResult.ERROR"
								icon="mdi:close-circle-outline"
							/>
						</template>
						{{ t('devicesModule.buttons.save.title') }}
					</el-button>
				</div>
			</template>
		</form-footer>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton, ElMessageBox, ElScrollbar, vLoading } from 'element-plus';

import { Icon } from '@iconify/vue';

import {
	AppBreadcrumbs,
	FormFooter,
	type IPlugin,
	type IPluginElement,
	SUBMIT_FORM_SM,
	ViewHeader,
	useEditDrawer,
	useFlashMessage,
	useSizeClass,
	useUuid,
} from '../../../common';
import { ChannelEditForm } from '../components/components';
import { useChannel, useChannelsPlugins } from '../composables/composables';
import { useManagedDisplayRedirect } from '../composables/useManagedDisplayRedirect';
import { FormResult, type FormResultType, RouteNames } from '../devices.constants';
import { DevicesApiException, DevicesException } from '../devices.exceptions';
import type { IChannelPluginsComponents, IChannelPluginsSchemas } from '../devices.types';
import type { IChannel } from '../store/channels.store.types';

import type { IViewChannelEditProps } from './view-channel-edit.types';

defineOptions({
	name: 'ViewChannelEdit',
});

const props = defineProps<IViewChannelEditProps>();

const emit = defineEmits<{
	(e: 'update:remote-form-changed', formChanged: boolean): void;
}>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { meta } = useMeta({});
const flashMessage = useFlashMessage();

const { validate: validateUuid } = useUuid();

// Template 4: the form sits in a drawer from tablet portrait up and is its own page on phone
const { inDrawer } = useEditDrawer();
const { isPhone } = useSizeClass();

const { channel, isLoading, fetchChannel } = useChannel({ id: props.id });
const managed = useManagedDisplayRedirect(() => channel.value);

// Track if channel was previously loaded to detect deletion
const wasChannelLoaded = ref<boolean>(false);
// Store device ID when channel is loaded (for redirect after deletion)
const channelDeviceId = ref<IChannel['device'] | null>(null);

if (!validateUuid(props.id)) {
	throw new Error('Channel identifier is not valid');
}

const { plugins } = useChannelsPlugins();

const remoteFormSubmit = ref<boolean>(false);
const remoteFormResult = ref<FormResultType>(FormResult.NONE);
const remoteFormReset = ref<boolean>(false);
const remoteFormChanged = ref<boolean>(false);

const isDeviceDetailRoute = computed<boolean>(
	(): boolean =>
		route.matched.find((matched) => {
			return matched.name === RouteNames.DEVICE;
		}) !== undefined
);

const isChannelDetailRoute = computed<boolean>(
	(): boolean =>
		route.matched.find((matched) => {
			return matched.name === RouteNames.CHANNEL;
		}) !== undefined
);

const plugin = computed<IPlugin<IChannelPluginsComponents, IChannelPluginsSchemas> | undefined>(() => {
	return plugins.value.find((plugin) => (plugin.elements ?? []).some((element) => element.type === channel.value?.type));
});

const element = computed<IPluginElement<IChannelPluginsComponents, IChannelPluginsSchemas> | undefined>(() => {
	return (plugin.value?.elements ?? []).find((element) => element.type === channel.value?.type);
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		const items = [];

		if (isDeviceDetailRoute.value) {
			items.push({
				label: t('devicesModule.breadcrumbs.devices.list'),
				route: router.resolve({ name: RouteNames.DEVICES }),
			});
			items.push({
				label: t('devicesModule.breadcrumbs.devices.detail', { device: props.device?.name }),
				route: router.resolve({ name: RouteNames.DEVICE, params: { id: props.device?.id } }),
			});
			items.push({
				label: t('devicesModule.breadcrumbs.channels.edit', { channel: channel.value?.name }),
				route: router.resolve({ name: RouteNames.DEVICE_EDIT_CHANNEL, params: { channelId: props.id, id: props.device?.id } }),
			});
		} else {
			items.push({
				label: t('devicesModule.breadcrumbs.devices.list'),
				route: router.resolve({ name: RouteNames.DEVICES }),
			});
			items.push({
				label: t('devicesModule.breadcrumbs.channels.list'),
				route: router.resolve({ name: RouteNames.CHANNELS }),
			});

			if (isChannelDetailRoute.value) {
				items.push({
					label: t('devicesModule.breadcrumbs.channels.detail', { channel: channel.value?.name }),
					route: router.resolve({ name: RouteNames.CHANNEL, params: { id: props.id } }),
				});
				items.push({
					label: t('devicesModule.breadcrumbs.channels.edit', { channel: channel.value?.name }),
					route: router.resolve({ name: RouteNames.CHANNEL_EDIT, params: { id: props.id } }),
				});
			} else {
				items.push({
					label: t('devicesModule.breadcrumbs.channels.edit', { channel: channel.value?.name }),
					route: router.resolve({ name: RouteNames.CHANNELS_EDIT, params: { id: props.id } }),
				});
			}
		}

		return items;
	}
);

const onDiscard = (): void => {
	ElMessageBox.confirm(t('devicesModule.texts.misc.confirmDiscard'), t('devicesModule.headings.misc.discard'), {
		confirmButtonText: t('devicesModule.buttons.yes.title'),
		cancelButtonText: t('devicesModule.buttons.no.title'),
		type: 'warning',
	})
		.then((): void => {
			if (isDeviceDetailRoute.value) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
				} else {
					router.push({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
				}
			} else if (isChannelDetailRoute.value) {
				// If channel was deleted (was loaded but is now null), redirect to device or channels list instead of deleted channel
				// Never redirect to RouteNames.CHANNEL if channel.value is null to avoid redirecting to deleted channel
				if (wasChannelLoaded.value && channel.value === null) {
					// Channel was deleted - redirect to device if we have device ID, otherwise to channels list
					if (channelDeviceId.value !== null) {
						if (inDrawer.value) {
							router.replace({ name: RouteNames.DEVICE, params: { id: channelDeviceId.value } });
						} else {
							router.push({ name: RouteNames.DEVICE, params: { id: channelDeviceId.value } });
						}
					} else {
						// Channel was deleted and we don't have device ID - redirect to channels list
						if (inDrawer.value) {
							router.replace({ name: RouteNames.CHANNELS });
						} else {
							router.push({ name: RouteNames.CHANNELS });
						}
					}
				} else if (channel.value !== null) {
					// Channel still exists - redirect to channel detail
					if (inDrawer.value) {
						router.replace({ name: RouteNames.CHANNEL, params: { id: props.id } });
					} else {
						router.push({ name: RouteNames.CHANNEL, params: { id: props.id } });
					}
				} else {
					// Channel doesn't exist (never loaded) - redirect to channels list
					if (inDrawer.value) {
						router.replace({ name: RouteNames.CHANNELS });
					} else {
						router.push({ name: RouteNames.CHANNELS });
					}
				}
			} else {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.CHANNELS });
				} else {
					router.push({ name: RouteNames.CHANNELS });
				}
			}
		})
		.catch((): void => {
			// Just ignore it
		});
};

const onSubmit = (): void => {
	remoteFormSubmit.value = true;
};

const onClose = (): void => {
	if (isDeviceDetailRoute.value) {
		if (inDrawer.value) {
			router.replace({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
		} else {
			router.push({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
		}
	} else if (isChannelDetailRoute.value) {
		// If channel was deleted (was loaded but is now null), redirect to device or channels list instead of deleted channel
		// Never redirect to RouteNames.CHANNEL if channel.value is null to avoid redirecting to deleted channel
		if (wasChannelLoaded.value && channel.value === null) {
			// Channel was deleted - redirect to device if we have device ID, otherwise to channels list
			if (channelDeviceId.value !== null) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICE, params: { id: channelDeviceId.value } });
				} else {
					router.push({ name: RouteNames.DEVICE, params: { id: channelDeviceId.value } });
				}
			} else {
				// Channel was deleted and we don't have device ID - redirect to channels list
				if (inDrawer.value) {
					router.replace({ name: RouteNames.CHANNELS });
				} else {
					router.push({ name: RouteNames.CHANNELS });
				}
			}
		} else if (channel.value !== null) {
			// Channel still exists - redirect to channel detail
			if (inDrawer.value) {
				router.replace({ name: RouteNames.CHANNEL, params: { id: props.id } });
			} else {
				router.push({ name: RouteNames.CHANNEL, params: { id: props.id } });
			}
		} else {
			// Channel doesn't exist (never loaded) - redirect to channels list
			if (inDrawer.value) {
				router.replace({ name: RouteNames.CHANNELS });
			} else {
				router.push({ name: RouteNames.CHANNELS });
			}
		}
	} else {
		if (inDrawer.value) {
			router.replace({ name: RouteNames.CHANNELS });
		} else {
			router.push({ name: RouteNames.CHANNELS });
		}
	}
};

onBeforeMount(async (): Promise<void> => {
	fetchChannel()
		.then((): void => {
			if (!isLoading.value && channel.value === null && !wasChannelLoaded.value) {
				throw new DevicesException('Channel not found');
			}
			// Mark as loaded if channel was successfully fetched
			if (channel.value !== null) {
				wasChannelLoaded.value = true;
			}
		})
		.catch((error: unknown): void => {
			const err = error as Error;

			if (err instanceof DevicesApiException && err.code === 404) {
				throw new DevicesException('Channel not found');
			} else {
				throw new DevicesException('Something went wrong', err);
			}
		});
});

onMounted((): void => {
	emit('update:remote-form-changed', remoteFormChanged.value);
});

watch(
	(): FormResultType => remoteFormResult.value,
	(val: FormResultType): void => {
		if (val === FormResult.OK) {
			if (isDeviceDetailRoute.value) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
				} else {
					router.push({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
				}
			} else {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.CHANNELS });
				} else {
					router.push({ name: RouteNames.CHANNELS });
				}
			}
		}
	}
);

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		// Only throw error if channel was never loaded (initial load failed)
		if (!val && channel.value === null && !wasChannelLoaded.value) {
			throw new DevicesException('Channel not found');
		}
	}
);

watch(
	(): IChannel | null => channel.value,
	(val: IChannel | null): void => {
		if (val !== null) {
			wasChannelLoaded.value = true;
			// Store device ID for redirect after deletion
			channelDeviceId.value = val.device;
			meta.title = t('devicesModule.meta.channels.edit.title', { channel: channel.value?.name });
		} else if (wasChannelLoaded.value && !isLoading.value) {
			// Channel was previously loaded but is now null - it was deleted
			flashMessage.warning(t('devicesModule.messages.channels.deletedWhileEditing'), { duration: 0 });
			// Redirect based on route context
			if (isDeviceDetailRoute.value) {
				if (inDrawer.value) {
					router.replace({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
				} else {
					router.push({ name: RouteNames.DEVICE, params: { id: props.device?.id } });
				}
			} else if (isChannelDetailRoute.value) {
				// Channel was deleted - redirect to device if we have device ID, otherwise to channels list
				if (channelDeviceId.value !== null) {
					if (inDrawer.value) {
						router.replace({ name: RouteNames.DEVICE, params: { id: channelDeviceId.value } });
					} else {
						router.push({ name: RouteNames.DEVICE, params: { id: channelDeviceId.value } });
					}
				} else {
					// Fallback to channels list if device ID is not available
					if (inDrawer.value) {
						router.replace({ name: RouteNames.CHANNELS });
					} else {
						router.push({ name: RouteNames.CHANNELS });
					}
				}
			} else {
				// Redirect to channels list
				if (inDrawer.value) {
					router.replace({ name: RouteNames.CHANNELS });
				} else {
					router.push({ name: RouteNames.CHANNELS });
				}
			}
		} else if (!isLoading.value && val === null && !wasChannelLoaded.value) {
			// Channel was never loaded - initial load failed
			throw new DevicesException('Channel not found');
		}
	}
);

watch(
	(): boolean => remoteFormChanged.value,
	(val: boolean): void => {
		emit('update:remote-form-changed', val);
	}
);
</script>
