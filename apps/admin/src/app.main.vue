<template>
	<metainfo>
		<template #title="{ content }">
			{{ content ? `${content} | FastyBird SmartPanel` : 'FastyBird SmartPanel' }}
		</template>
	</metainfo>

	<!-- Touch screens get the large control size everywhere (docs/admin-ui-design-spec.md, section 6) -->
	<el-config-provider :size="isTouch ? 'large' : 'default'">
		<router-view v-loading="loadingOverlay" />
	</el-config-provider>
</template>

<script setup lang="ts">
import { onBeforeMount, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useMeta } from 'vue-meta';

import { ElConfigProvider, vLoading } from 'element-plus';

import { description } from './../package.json';
import { useEventBus } from './common';
import { useDarkMode } from './common/composables/useDarkMode';
import { useSizeClass } from './common/composables/useSizeClass';
import { installEscapeRelay } from './common/utils/escape-relay.utils';
import { type ScrollRegionFocus, installScrollRegionFocus } from './common/utils/scroll-region.utils';

defineOptions({
	name: 'AppMain',
});

const eventBus = useEventBus();

const { t, locale } = useI18n();

const { isTouch } = useSizeClass();

// Applies the saved theme on every screen size: only the top bar (tablet and up) offered the switch, so a phone used
// to stay light until the window grew
useDarkMode();

const loadingOverlay = ref<boolean>(false);

let overlayTimer: number | undefined;

const hideOverlay = (): void => {
	loadingOverlay.value = false;

	window.clearTimeout(overlayTimer);

	overlayTimer = undefined;
};

const overlayLoadingListener = (status?: unknown): void => {
	if (typeof status === 'number') {
		window.clearTimeout(overlayTimer);

		overlayTimer = window.setTimeout(hideOverlay, status * 1000);

		loadingOverlay.value = true;
	} else if (typeof status === 'boolean') {
		window.clearTimeout(overlayTimer);

		overlayTimer = undefined;

		loadingOverlay.value = status;
	} else {
		loadingOverlay.value = !loadingOverlay.value;
	}
};

onBeforeMount((): void => {
	eventBus.register('loadingOverlay', overlayLoadingListener);
});

// Keyboard access for the whole app (docs/admin-ui-design-spec.md, section 6): Escape reaches the open drawer or dialog
// from every field, and a scrolling region with nothing focusable inside joins the Tab order
let uninstallKeyboard: (() => void)[] = [];
let scrollRegions: ScrollRegionFocus | null = null;

onMounted((): void => {
	scrollRegions = installScrollRegionFocus([
		{ selector: 'main' },
		// A region a component names itself, such as the application logs
		{ selector: '[data-scroll-region]' },
		// Tables first: a table inside main or a drawer also matches the generic selector below, and the first match names it
		{ selector: '.el-table .el-scrollbar__wrap', label: (): string => t('application.a11y.scrollableTable') },
		{ selector: 'main .el-scrollbar__wrap, .el-drawer__body .el-scrollbar__wrap', label: (): string => t('application.a11y.scrollableRegion') },
	]);

	uninstallKeyboard = [installEscapeRelay(), scrollRegions.uninstall];
});

// The regions the watcher named take the new language
watch(locale, (): void => {
	scrollRegions?.refresh();
});

onBeforeUnmount((): void => {
	eventBus.unregister('loadingOverlay', overlayLoadingListener);

	uninstallKeyboard.forEach((uninstall) => uninstall());

	window.clearTimeout(overlayTimer);
});

useMeta({
	title: 'SmartPanel',
	meta: [
		{ charset: 'utf-8' },
		{
			name: 'viewport',
			content: 'width=device-width,initial-scale=1.0',
		},
		{
			hid: 'description',
			name: 'description',
			content: description ?? '',
		},
	],
	link: [
		{
			rel: 'icon',
			type: 'image/x-icon',
			href: '/favicon.ico',
		},
	],
	htmlAttrs: {
		lang: 'en',
	},
});
</script>
