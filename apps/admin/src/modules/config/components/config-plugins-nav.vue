<template>
	<!-- The plugins by family. A row opens its settings beside the list, on phone in its place -->
	<nav
		:aria-label="t('configModule.menu.plugins')"
		class="flex flex-col bg-surface border border-solid border-light rounded-lg overflow-hidden"
		data-test-id="config-plugins-nav"
	>
		<div class="p-3 border-b border-b-solid border-light">
			<el-input
				v-model="search"
				:placeholder="t('configModule.fields.searchPlugins.placeholder')"
				:aria-label="t('configModule.fields.searchPlugins.placeholder')"
				clearable
				data-test-id="config-plugins-search"
			>
				<template #prefix>
					<icon
						icon="mdi:magnify"
						aria-hidden="true"
					/>
				</template>
			</el-input>
		</div>

		<div
			ref="scroller"
			class="flex-[0_1_auto] min-h-0 overflow-y-auto pb-2"
		>
			<p
				v-if="visibleGroups.length === 0"
				class="m-0 px-4 pt-4 pb-2 text-help"
				role="status"
				data-test-id="config-plugins-empty"
			>
				{{ t('configModule.texts.noPluginFound') }}
			</p>

			<section
				v-for="group in visibleGroups"
				:key="group.id"
				:aria-labelledby="`config-plugins-${group.id}`"
				data-test-id="config-plugins-group"
			>
				<h2
					:id="`config-plugins-${group.id}`"
					class="m-0 px-4 pt-3 pb-1 text-caption"
				>
					{{ group.label }}
				</h2>
				<ul class="m-0 px-2 py-0 list-none">
					<li
						v-for="item in group.items"
						:key="item.id"
					>
						<button
							type="button"
							:aria-current="props.activeId === item.id ? 'true' : undefined"
							:class="[
								'flex items-center gap-2 w-full my-px px-2.5 py-1.5 border-0 rounded-[var(--el-border-radius-base)] text-left font-inherit cursor-pointer',
								isTouch ? 'min-h-[44px]' : 'min-h-[34px]',
								props.activeId === item.id ? 'bg-primary-soft' : 'bg-transparent hover:bg-fill-light',
							]"
							:data-item-id="item.id"
							data-test-id="config-plugins-row"
							@click="emit('open', item.id)"
						>
							<span
								:class="['flex-1 min-w-0 truncate text-default text-[14px] leading-[22px]', props.activeId === item.id ? 'font-600' : 'font-400']"
							>
								{{ item.name }}
							</span>
							<span
								v-if="item.state"
								role="img"
								:aria-label="item.state.label"
								:title="item.state.label"
								:class="['w-2 h-2 shrink-0 rounded-full', DOTS[item.state.status]]"
								:data-status="item.state.status"
								data-test-id="config-plugins-state"
							/>
						</button>
					</li>
				</ul>
			</section>
		</div>
	</nav>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElInput } from 'element-plus';

import { Icon } from '@iconify/vue';

import { type StatusTagStatus, useSizeClass } from '../../../common';

import type { ConfigPluginGroup, ConfigPluginItem, ConfigPluginsNavProps } from './config-plugins-nav.types';

defineOptions({
	name: 'ConfigPluginsNav',
});

const props = withDefaults(defineProps<ConfigPluginsNavProps>(), {
	activeId: null,
	recentId: null,
});

const emit = defineEmits<{
	(e: 'open', id: ConfigPluginItem['id']): void;
}>();

const { t } = useI18n();

const { isTouch } = useSizeClass();

const DOTS: Record<StatusTagStatus, string> = {
	ok: 'bg-[var(--el-color-success)]',
	warn: 'bg-[var(--el-color-warning)]',
	danger: 'bg-[var(--el-color-danger)]',
	critical: 'bg-[var(--el-color-danger)]',
	info: 'bg-[var(--el-color-info)]',
	primary: 'bg-[var(--el-color-primary)]',
};

const search = ref<string>('');

const scroller = ref<HTMLElement | null>(null);

// A search that names a family keeps the whole family
const visibleGroups = computed<ConfigPluginGroup[]>((): ConfigPluginGroup[] => {
	const query = search.value.trim().toLowerCase();

	if (query === '') {
		return props.groups;
	}

	return props.groups
		.map((group) => ({
			...group,
			items: group.label.toLowerCase().includes(query) ? group.items : group.items.filter((item) => item.name.toLowerCase().includes(query)),
		}))
		.filter((group) => group.items.length > 0);
});

const reveal = (id: string | null): void => {
	if (id === null) {
		return;
	}

	void nextTick((): void => {
		Array.from(scroller.value?.querySelectorAll<HTMLElement>('[data-item-id]') ?? [])
			.find((row) => row.dataset.itemId === id)
			?.scrollIntoView({ block: 'nearest' });
	});
};

onMounted((): void => reveal(props.activeId ?? props.recentId));

watch((): string | null => props.activeId, reveal);
</script>
