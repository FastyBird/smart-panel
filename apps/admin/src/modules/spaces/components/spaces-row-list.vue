<template>
	<!-- Phone (template 1): a list of rows instead of the table; a row opens the space -->
	<spaces-empty
		v-if="props.items.length === 0"
		:loading="props.loading"
		:filters-active="props.filtersActive"
		@reset-filters="emit('reset-filters')"
	/>

	<ul
		v-else
		class="m-0 p-0 list-none"
		data-test-id="spaces-row-list"
	>
		<template
			v-for="space in props.items"
			:key="space.id"
		>
			<!-- By zone: a heading above the first row of each group -->
			<li
				v-if="headingBefore(space)"
				class="flex items-center gap-1.5 px-3 py-1.5 bg-fill-light border-b border-b-solid border-light"
				data-test-id="spaces-row-group"
			>
				<span class="text-label">{{ headingBefore(space)!.title }}</span>
				<span class="text-help">· {{ headingBefore(space)!.count }}</span>
			</li>

			<li class="flex items-center gap-2 min-h-14 px-3 py-2 border-b border-b-solid border-light last:border-b-0">
				<button
					class="flex items-center gap-3 flex-1 min-w-0 p-0 border-0 bg-transparent text-left font-inherit text-inherit cursor-pointer"
					type="button"
					data-test-id="spaces-row"
					@click="onRowActivate(space)"
				>
					<span
						class="flex items-center justify-center shrink-0 w-8 h-8 rounded-full bg-fill-light text-regular"
						aria-hidden="true"
					>
						<icon
							:icon="space.icon || (space.type === SpaceType.ROOM ? 'mdi:door' : 'mdi:home-floor-1')"
							width="20"
							height="20"
						/>
					</span>
					<span class="flex flex-col flex-1 min-w-0">
						<span class="text-card-title truncate">{{ space.name }}</span>
						<spaces-table-column-plugin
							:space="space"
							class="text-help!"
						/>
					</span>
				</button>

				<spaces-table-column-actions
					:space="space"
					@edit="(id: ISpace['id']) => emit('edit', id)"
					@remove="(id: ISpace['id']) => emit('remove', id)"
					@configure="(to: RouteLocationRaw) => emit('configure', to)"
				/>
			</li>
		</template>
	</ul>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';

import { Icon } from '@iconify/vue';

import { useListRowActivation } from '../../../common';
import { useSpaceConfigureRoute } from '../composables';
import { SpaceType } from '../spaces.constants';
import type { ISpacesZoneGroup } from '../spaces.utils';
import type { ISpace } from '../store/spaces.store.types';

import SpacesEmpty from './spaces-empty.vue';
import SpacesTableColumnActions from './spaces-table-column-actions.vue';
import SpacesTableColumnPlugin from './spaces-table-column-plugin.vue';

defineOptions({
	name: 'SpacesRowList',
});

const props = defineProps<{ items: ISpace[]; loading: boolean; filtersActive: boolean; groups?: ISpacesZoneGroup[] }>();

const emit = defineEmits<{
	(e: 'edit', id: ISpace['id']): void;
	(e: 'remove', id: ISpace['id']): void;
	(e: 'configure', to: RouteLocationRaw): void;
	(e: 'reset-filters'): void;
}>();

const { t } = useI18n();

// Space id → the heading of its group, set only on the first listed space of each group
const headings = computed<Map<string, { title: string; count: string }>>((): Map<string, { title: string; count: string }> => {
	const map = new Map<string, { title: string; count: string }>();

	for (const group of props.groups ?? []) {
		const first = props.items.find((space) => group.spaceIds.includes(space.id));

		if (first) {
			const count = group.spaceIds.length;

			map.set(first.id, {
				title: group.zone?.name ?? t('spacesModule.table.groups.noZone'),
				count: group.zone === null ? String(count) : t('spacesModule.table.groups.rooms', { count }, count),
			});
		}
	}

	return map;
});

const headingBefore = (space: ISpace): { title: string; count: string } | null => headings.value.get(space.id) ?? null;

const { configureRoute } = useSpaceConfigureRoute();

// A space opens its configure page when its type has one, and the Edit drawer otherwise
const { onRowActivate } = useListRowActivation<ISpace>({
	primary: (space) => {
		const to = configureRoute(space);

		return to ? (): void => emit('configure', to) : null;
	},
	edit: (space) => (): void => emit('edit', space.id),
});
</script>
