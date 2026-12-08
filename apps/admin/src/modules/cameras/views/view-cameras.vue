<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		:title="t('camerasModule.headings.cameras')"
		:subtitle="t('camerasModule.subHeadings.cameras')"
		icon="mdi:cctv"
	>
		<template #actions>
			<el-dropdown
				trigger="click"
				data-test-id="cameras-snapshot-interval"
				@command="onIntervalCommand"
			>
				<el-button
					:aria-label="`${t('camerasModule.snapshotInterval.label')}: ${intervalLabel(intervalMs)}`"
					data-test-id="cameras-snapshot-interval-trigger"
				>
					<template #icon>
						<icon icon="mdi:refresh" />
					</template>

					{{ intervalLabel(intervalMs) }}

					<icon
						icon="mdi:chevron-down"
						class="ml-1"
						aria-hidden="true"
					/>
				</el-button>

				<template #dropdown>
					<el-dropdown-menu>
						<el-dropdown-item
							v-for="option in options"
							:key="option"
							:command="option"
							:aria-current="option === intervalMs ? 'true' : undefined"
							data-test-id="cameras-snapshot-interval-option"
						>
							<icon
								icon="mdi:check"
								class="mr-2"
								:class="{ invisible: option !== intervalMs }"
								aria-hidden="true"
							/>
							{{ intervalLabel(option) }}
						</el-dropdown-item>
					</el-dropdown-menu>
				</template>
			</el-dropdown>

			<el-button
				v-if="canAddCamera"
				type="primary"
				data-test-id="cameras-add"
				@click="onAddCamera"
			>
				<template #icon>
					<icon icon="mdi:plus" />
				</template>

				{{ t('camerasModule.buttons.addCamera') }}
			</el-button>
		</template>
	</view-header>

	<div class="grow-1 flex flex-col gap-2 lt-sm:mx-1 sm:mx-2 lt-sm:mb-1 sm:mb-2 overflow-auto mt-2">
		<cameras-grid />
	</div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationResolvedGeneric, useRouter } from 'vue-router';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus';

import { Icon } from '@iconify/vue';

import { AppBreadcrumbs, ViewHeader } from '../../../common';
import { RouteNames as DevicesRouteNames } from '../../devices/devices.constants';
import { RouteNames } from '../cameras.constants';
import { CamerasGrid } from '../components/components';
import { useCamerasSettingsLink } from '../composables/useCamerasSettingsLink';
import { useCamerasSnapshotInterval } from '../composables/useCamerasSnapshotInterval';

defineOptions({
	name: 'ViewCameras',
});

const { t } = useI18n();
const router = useRouter();

const { intervalMs, options, setIntervalMs } = useCamerasSnapshotInterval();

// Only admins and owners may add devices, the same people who may open the module settings
const { canOpenSettings: canAddCamera } = useCamerasSettingsLink();

// Cameras are devices of an integration (UniFi Protect, Home Assistant): adding one starts in the device wizard picker
const onAddCamera = (): void => {
	void router.push({ name: DevicesRouteNames.DEVICES_WIZARD_SELECT });
};

const intervalLabel = (ms: number): string =>
	ms >= 60_000 ? t('camerasModule.snapshotInterval.minute') : t('camerasModule.snapshotInterval.seconds', { seconds: ms / 1000 });

const onIntervalCommand = (command: number): void => {
	setIntervalMs(command);
};

useMeta({
	title: t('camerasModule.menu.title'),
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => [
		{
			label: t('camerasModule.menu.title'),
			route: router.resolve({ name: RouteNames.CAMERAS }),
		},
	]
);
</script>
