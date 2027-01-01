<template>
	<nav
		:aria-label="t('configModule.texts.sections')"
		class="flex flex-col gap-0.5"
		data-test-id="config-sections-nav"
	>
		<button
			v-for="section in props.sections"
			:key="section.id"
			type="button"
			:aria-current="section.id === current ? 'true' : undefined"
			:class="[
				'w-full px-2.5 py-1.5 border-0 rounded-[var(--el-border-radius-base)] text-left font-inherit text-[13.5px] leading-[20px] cursor-pointer',
				isTouch ? 'min-h-[44px]' : '',
				section.id === current ? 'bg-primary-soft text-primary font-600' : 'bg-transparent text-regular hover:bg-fill-light',
			]"
			data-test-id="config-sections-link"
			@click="onSelect(section)"
		>
			{{ section.title() }}
		</button>
	</nav>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';

import { type IFormSection, useSizeClass } from '../../../common';

import type { ConfigSectionsNavProps } from './config-sections-nav.types';

defineOptions({
	name: 'ConfigSectionsNav',
});

const props = defineProps<ConfigSectionsNavProps>();

const { t } = useI18n();

const { isTouch } = useSizeClass();

// How far under the top edge a section still counts as the one being read
const READING_LINE = 60;

const picked = ref<string | null>(null);
const reached = ref<string | null>(null);

// The section picked here or being worked in stays marked also when the form ends before it can reach the top
const current = computed<string | undefined>((): string | undefined => picked.value ?? reached.value ?? props.sections[0]?.id);

const onScroll = (): void => {
	const { scroller, sections } = props;

	if (scroller === null) {
		return;
	}

	const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
	const line = scroller.getBoundingClientRect().top + READING_LINE;

	reached.value = (atEnd ? sections : sections.filter((section) => section.el.getBoundingClientRect().top <= line)).at(-1)?.id ?? null;
};

// The user scrolls: the mark goes with what is being read
const onUserScroll = (): void => {
	picked.value = null;
};

// Keys scroll only while no field takes them
const onKey = (event: KeyboardEvent): void => {
	if (props.sections.some((section) => section.el === event.target)) {
		picked.value = null;
	}
};

const onWork = (event: Event): void => {
	picked.value = props.sections.find((section) => event.target instanceof Node && section.el.contains(event.target))?.id ?? null;
};

const listen = (scroller: HTMLElement | null | undefined, method: 'addEventListener' | 'removeEventListener'): void => {
	scroller?.[method]('scroll', onScroll);
	scroller?.[method]('wheel', onUserScroll);
	scroller?.[method]('touchmove', onUserScroll);
	scroller?.[method]('keydown', onKey as EventListener);
	scroller?.[method]('pointerdown', onWork);
	scroller?.[method]('focusin', onWork);
};

watch(
	(): HTMLElement | null => props.scroller,
	(scroller, previous): void => {
		listen(previous, 'removeEventListener');
		listen(scroller, 'addEventListener');
	},
	{ immediate: true }
);

onBeforeUnmount((): void => listen(props.scroller, 'removeEventListener'));

const onSelect = (section: IFormSection): void => {
	// The next Tab goes on from the section, not from this list
	section.el.tabIndex = -1;
	section.el.focus({ preventScroll: true });

	picked.value = section.id;

	section.el.scrollIntoView({
		block: 'start',
		behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
	});
};
</script>
