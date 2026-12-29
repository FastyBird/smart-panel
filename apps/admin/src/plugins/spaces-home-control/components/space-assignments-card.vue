<template>
	<section
		:id="props.id"
		:aria-labelledby="`${props.id}-title`"
		class="flex flex-col scroll-mt-4 bg-surface border border-solid border-light rounded-lg"
		data-test-id="space-assignments-card"
	>
		<!-- What belongs to the space: a few rows, the rest on demand -->
		<header class="flex items-center gap-2 px-4 py-3 border-b border-b-solid border-light">
			<h2
				:id="`${props.id}-title`"
				class="flex-1 min-w-0 m-0 text-card-title"
			>
				{{ props.title }}
			</h2>
			<span
				v-if="props.items.length > 0"
				class="text-help tabular-nums"
				data-test-id="space-assignments-count"
			>
				{{ props.items.length }}
			</span>
			<el-button
				size="small"
				class="px-1.5!"
				:aria-label="props.addLabel"
				:title="props.addLabel"
				data-test-id="space-assignments-add"
				@click="emit('add')"
			>
				<template #icon>
					<icon icon="mdi:plus" />
				</template>
			</el-button>
		</header>

		<el-skeleton
			v-if="props.loading && props.items.length === 0"
			:rows="2"
			animated
			class="px-4 py-3"
		/>
		<p
			v-else-if="props.items.length === 0"
			class="m-0 px-4 py-3 text-help"
			data-test-id="space-assignments-empty"
		>
			{{ props.emptyText }}
		</p>
		<ul
			v-else
			class="m-0 p-0 list-none"
		>
			<li
				v-for="item in shown"
				:key="item.id"
				class="flex items-center gap-2.5 pl-4 pr-2 py-1 border-b border-b-solid border-light last:border-b-0"
				data-test-id="space-assignments-row"
			>
				<icon
					:icon="item.icon"
					width="16"
					height="16"
					class="shrink-0 text-secondary"
				/>
				<router-link
					:to="item.route"
					:title="item.name"
					class="flex-1 min-w-0 truncate text-[13.5px] leading-[20px] text-regular no-underline hover:underline"
				>
					{{ item.name }}
				</router-link>
				<span
					:class="['shrink-0 max-w-[33%] truncate text-help', { 'text-danger!': item.warn }]"
					:title="item.meta"
				>
					{{ item.meta }}
				</span>
				<el-dropdown
					trigger="click"
					placement="bottom-end"
					@command="(command: 'reassign' | 'remove') => onCommand(command, item.id)"
				>
					<el-button
						text
						size="small"
						class="px-1!"
						:aria-label="t('spacesHomeControlPlugin.configure.itemActions', { name: item.name })"
						data-test-id="space-assignments-menu"
					>
						<template #icon>
							<icon icon="mdi:dots-vertical" />
						</template>
					</el-button>
					<template #dropdown>
						<el-dropdown-menu>
							<el-dropdown-item
								v-if="props.canReassign"
								command="reassign"
							>
								{{ props.reassignLabel }}
							</el-dropdown-item>
							<el-dropdown-item command="remove">{{ props.removeLabel }}</el-dropdown-item>
						</el-dropdown-menu>
					</template>
				</el-dropdown>
			</li>
		</ul>

		<button
			v-if="props.items.length > MAX_ROWS"
			type="button"
			:aria-expanded="expanded"
			class="px-4 py-2 border-0 border-t border-t-solid border-light rounded-b-lg bg-transparent text-left text-[13.5px] leading-[20px] text-primary cursor-pointer hover:bg-fill-light"
			data-test-id="space-assignments-more"
			@click="expanded = !expanded"
		>
			{{
				expanded
					? t('spacesHomeControlPlugin.configure.showFewer')
					: t('spacesHomeControlPlugin.configure.showMore', { count: props.items.length - shown.length })
			}}
		</button>
	</section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElSkeleton } from 'element-plus';

import { Icon } from '@iconify/vue';

import type { ISpaceAssignment, ISpaceAssignmentsCardProps } from './space-assignments-card.types';

defineOptions({
	name: 'SpaceAssignmentsCard',
});

const props = withDefaults(defineProps<ISpaceAssignmentsCardProps>(), {
	canReassign: true,
	loading: false,
});

const emit = defineEmits<{
	(e: 'add'): void;
	(e: 'reassign', id: ISpaceAssignment['id']): void;
	(e: 'remove', id: ISpaceAssignment['id']): void;
}>();

const { t } = useI18n();

// Four rows fit; from the fifth on the card shows three and says how many are left
const MAX_ROWS = 4;

const expanded = ref<boolean>(false);

const shown = computed<ISpaceAssignment[]>((): ISpaceAssignment[] =>
	expanded.value || props.items.length <= MAX_ROWS ? props.items : props.items.slice(0, MAX_ROWS - 1)
);

const onCommand = (command: 'reassign' | 'remove', id: ISpaceAssignment['id']): void => {
	if (command === 'reassign') {
		emit('reassign', id);
	} else {
		emit('remove', id);
	}
};
</script>
