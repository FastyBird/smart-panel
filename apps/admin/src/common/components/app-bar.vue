<template>
	<header
		:class="[
			'flex items-center shrink-0',
			isDrawer
				? 'gap-3 h-16 pl-4 pr-3 tp:pl-5 tp:pr-4 box-border bg-surface text-regular border-0 border-b border-solid border-light'
				: 'gap-1 h-14 pl-1 pr-2 bg-[var(--fb-sidebar-bg)] text-[var(--fb-sidebar-active-text)]',
		]"
		data-test-id="app-bar"
	>
		<button
			v-if="props.left"
			:aria-label="leftLabel"
			:disabled="props.leftDisabled"
			class="flex items-center justify-center shrink-0 w-11 h-11 p-0 border-0 rounded-[var(--el-border-radius-base)] bg-transparent text-inherit cursor-pointer hover:bg-[var(--fb-sidebar-active-bg)] disabled:opacity-50 disabled:cursor-not-allowed"
			type="button"
			data-test-id="app-bar-left"
			@click="emit('left')"
		>
			<icon
				:icon="LEFT_ICONS[props.left]"
				width="22"
				height="22"
				aria-hidden="true"
			/>
		</button>

		<div
			v-if="isDrawer && props.icon"
			class="flex items-center justify-center shrink-0 w-9 h-9 rounded-full bg-fill-light text-regular"
			aria-hidden="true"
			data-test-id="app-bar-icon"
		>
			<icon
				:icon="props.icon"
				width="18"
				height="18"
			/>
		</div>

		<div
			:class="['flex flex-col flex-1 min-w-0', isDrawer ? '' : 'leading-[1.2]', props.left || isDrawer ? '' : 'pl-3']"
			data-test-id="app-bar-title"
		>
			<slot name="title">
				<h1 :class="['m-0 truncate', isDrawer ? 'text-section' : 'text-[17px] font-600 text-[var(--fb-sidebar-active-text)]']">{{ props.title }}</h1>
				<span
					v-if="props.subtitle"
					:class="['truncate', isDrawer ? 'text-help' : 'text-[12px] text-[var(--fb-sidebar-text)]']"
				>
					{{ props.subtitle }}
				</span>
			</slot>
		</div>

		<el-button
			v-if="props.primary"
			:loading="props.primary.loading"
			:disabled="props.primary.disabled"
			type="primary"
			data-test-id="app-bar-primary"
			@click="props.primary.handler()"
		>
			{{ props.primary.label }}
		</el-button>

		<template v-else>
			<template
				v-for="action in visibleActions"
				:key="action.label"
			>
				<el-dropdown
					v-if="action.menu"
					:disabled="action.disabled || action.loading"
					trigger="click"
					placement="bottom-end"
					class="text-inherit!"
					data-test-id="app-bar-action-menu"
					@command="(index: number) => action.menu?.[index]?.handler()"
				>
					<button
						:aria-label="action.label"
						:title="action.label"
						:disabled="action.disabled || action.loading"
						:aria-busy="action.loading ? 'true' : undefined"
						aria-haspopup="menu"
						:class="ACTION_CLASS"
						type="button"
						data-test-id="app-bar-action"
					>
						<icon
							:icon="action.icon"
							:class="{ 'animate-spin': action.loading }"
							width="22"
							height="22"
							aria-hidden="true"
						/>
					</button>

					<template #dropdown>
						<el-dropdown-menu>
							<el-dropdown-item
								v-for="(item, index) in action.menu"
								:key="item.label"
								:command="index"
								data-test-id="app-bar-action-menu-item"
							>
								<icon
									:icon="item.icon"
									class="mr-2"
									aria-hidden="true"
								/>
								{{ item.label }}
							</el-dropdown-item>
						</el-dropdown-menu>
					</template>
				</el-dropdown>

				<button
					v-else
					:aria-label="action.label"
					:title="action.label"
					:disabled="action.disabled || action.loading"
					:aria-busy="action.loading ? 'true' : undefined"
					:class="ACTION_CLASS"
					type="button"
					data-test-id="app-bar-action"
					@click="action.handler()"
				>
					<icon
						:icon="action.icon"
						:class="{ 'animate-spin': action.loading }"
						width="22"
						height="22"
						aria-hidden="true"
					/>
				</button>
			</template>
		</template>

		<slot name="end" />
	</header>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu } from 'element-plus';

import { Icon } from '@iconify/vue';

import type { AppBarAction, AppBarLeft, AppBarProps } from './app-bar.types';

defineOptions({
	name: 'AppBar',
});

const props = withDefaults(defineProps<AppBarProps>(), {
	variant: 'page',
	icon: undefined,
	title: '',
	subtitle: undefined,
	left: null,
	leftDisabled: false,
	actions: () => [],
	primary: undefined,
});

const emit = defineEmits<{
	(e: 'left'): void;
}>();

const { t } = useI18n();

const isDrawer = computed<boolean>(() => props.variant === 'drawer');

const LEFT_ICONS: Record<AppBarLeft, string> = {
	menu: 'mdi:menu',
	back: 'mdi:arrow-left',
	close: 'mdi:close',
};

const leftLabel = computed<string>(() => {
	switch (props.left) {
		case 'menu':
			return t('application.buttons.openMenu.title');
		case 'close':
			return t('application.appBar.close');
		default:
			return t('application.appBar.back');
	}
});

const ACTION_CLASS =
	'flex items-center justify-center shrink-0 w-11 h-11 p-0 border-0 rounded-[var(--el-border-radius-base)] bg-transparent text-inherit cursor-pointer hover:bg-[var(--fb-sidebar-active-bg)] disabled:opacity-50 disabled:cursor-not-allowed';

// The phone bar has room for two icons next to a readable title (spec section 4)
const visibleActions = computed<AppBarAction[]>(() => props.actions.slice(0, 2));
</script>
