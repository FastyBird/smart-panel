<template>
	<template v-if="!notFound">
		<app-breadcrumbs :items="breadcrumbs" />

		<view-header
			:title="space ? t('spacesModule.headings.configure', { space: space.name }) : t('spacesModule.subHeadings.detail')"
			:subtitle="subtitle"
			:icon="spaceIcon"
			@back="onClose"
		>
			<template #actions>
				<div
					id="space-manage-actions"
					class="flex items-center"
				/>
			</template>
		</view-header>
	</template>

	<state-view
		v-if="notFound"
		kind="not-found"
		icon="mdi:home-group"
		:title="t('spacesModule.messages.notFound')"
		:heading-level="1"
		data-test-id="space-not-found"
	>
		<template #action>
			<el-button
				plain
				@click="onClose"
			>
				{{ t('spacesModule.buttons.back.title') }}
			</el-button>
		</template>
	</state-view>

	<div
		v-else
		data-test-id="space-plugin-route"
		class="flex flex-col flex-1 min-h-0 overflow-hidden"
	>
		<router-view
			:key="props.id"
			v-slot="{ Component }"
		>
			<component
				:is="Component"
				v-if="space"
				:space="space"
			/>
		</router-view>
	</div>
</template>

<script setup lang="ts">
import { computed, onBeforeMount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';
import { type RouteLocationRaw, type RouteLocationResolvedGeneric, useRoute, useRouter } from 'vue-router';

import { ElButton } from 'element-plus';

import { AppBreadcrumbs, StateView, ViewHeader, useBreakpoints } from '../../../common';
import { useSpace, useSpacesPlugins } from '../composables';
import { RouteNames, SpaceRoomCategory, SpaceZoneCategory, getSpaceIcon } from '../spaces.constants';
import type { ISpace } from '../store';

import type { IViewSpacePluginProps } from './view-space-plugin.types';

defineOptions({
	name: 'ViewSpacePlugin',
});

const props = defineProps<IViewSpacePluginProps>();

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const { meta } = useMeta({});

const { isLGDevice } = useBreakpoints();

const spaceId = computed(() => props.id);

const { space, fetching, fetchSpace } = useSpace(spaceId);

const { options: typeOptions } = useSpacesPlugins();

const isLoading = computed<boolean>(() => fetching.value);
const notFound = ref<boolean>(false);

const spaceIcon = computed<string>((): string =>
	space.value
		? getSpaceIcon({
				icon: space.value.icon ?? null,
				category: (space.value.category ?? null) as SpaceRoomCategory | SpaceZoneCategory | null,
				type: space.value.type,
			})
		: 'mdi:shape-outline'
);

// "Room · decides what the wall display shows and controls"
const subtitle = computed<string>((): string => {
	const type = typeOptions.value.find((option) => option.value === space.value?.type)?.label;

	return [type, t('spacesModule.subHeadings.configure')].filter(Boolean).join(' · ');
});

const detailRoute = computed<RouteLocationRaw>((): RouteLocationRaw => {
	const namedMatches = route.matched.filter((matched) => matched.name !== undefined);
	const currentMatch = namedMatches[namedMatches.length - 1];
	const parentMatch = namedMatches[namedMatches.length - 2];

	if (parentMatch?.name && parentMatch.name !== RouteNames.SPACE_PLUGIN) {
		return {
			name: parentMatch.name,
			params: route.params,
		};
	}

	if (currentMatch?.name && currentMatch.name !== RouteNames.SPACE_PLUGIN) {
		return {
			name: currentMatch.name,
			params: route.params,
		};
	}

	return {
		name: RouteNames.SPACE_PLUGIN,
		params: { id: spaceId.value },
	};
});

const breadcrumbs = computed<{ label: string; route: RouteLocationResolvedGeneric }[]>(
	(): { label: string; route: RouteLocationResolvedGeneric }[] => {
		return [
			{
				label: t('spacesModule.breadcrumbs.spaces.list'),
				route: router.resolve({ name: RouteNames.SPACES }),
			},
			{
				label: t('spacesModule.breadcrumbs.spaces.detail', { space: space.value?.name }),
				route: router.resolve(detailRoute.value),
			},
		];
	}
);

const onClose = (): void => {
	if (isLGDevice.value) {
		router.replace({
			name: RouteNames.SPACES,
		});
	} else {
		router.push({
			name: RouteNames.SPACES,
		});
	}
};

onBeforeMount(async (): Promise<void> => {
	try {
		await fetchSpace();
	} catch {
		notFound.value = true;
	}

	if (!isLoading.value && space.value === null) {
		notFound.value = true;
	}
});

watch(
	(): boolean => isLoading.value,
	(val: boolean): void => {
		if (!val && space.value === null) {
			notFound.value = true;
		}
	}
);

watch(
	(): ISpace | null => space.value,
	(val: ISpace | null): void => {
		if (val !== null) {
			notFound.value = false;
			meta.title = t('spacesModule.meta.spaces.detail.title', { space: space.value?.name });
		}

		if (!isLoading.value && val === null) {
			notFound.value = true;
		}
	}
);
</script>
