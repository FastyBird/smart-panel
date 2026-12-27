<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		:title="t('authModule.headings.yourProfile')"
		:subtitle="sessionStore.profile?.email || sessionStore.profile?.username"
		:actions="headerActions"
	>
		<template #icon>
			<user-avatar
				:size="32"
				:email="sessionStore.profile?.email"
			/>
		</template>

		<!-- The account's own actions; Save sits in the form footer at the bottom -->
		<template #actions>
			<el-button
				v-if="canLock"
				plain
				data-test-id="profile-lock"
				@click="onLock"
			>
				<template #icon>
					<icon icon="mdi:lock-outline" />
				</template>
				{{ t('application.userMenu.lockScreen') }}
			</el-button>

			<el-button
				plain
				data-test-id="profile-sign-out"
				@click="onSignOut"
			>
				<template #icon>
					<icon icon="mdi:logout" />
				</template>
				{{ t('application.userMenu.signOut') }}
			</el-button>
		</template>
	</view-header>

	<!-- The tabs scroll on their own, so the footer stays visible below them at any window height. On phones the main area
	scrolls the whole page, so this column sets no overflow boundary and the sticky footer stays attached to it -->
	<div
		:class="isMDDevice ? 'flex flex-col flex-1 min-h-0 overflow-hidden' : 'flex flex-col'"
		data-test-id="profile-column"
	>
		<el-scrollbar
			class="flex-1"
			data-test-id="profile-content"
		>
			<el-tabs
				v-if="isMDDevice"
				v-model="activeTab"
				class="page-pad"
				@tab-click="onTabClick"
			>
				<el-tab-pane
					:label="t('authModule.tabs.general')"
					:name="'general'"
				>
					<template #label>
						<span class="flex flex-row items-center gap-2">
							<el-icon>
								<icon icon="mdi:account-edit-outline" />
							</el-icon>
							<span>{{ t('authModule.tabs.general') }}</span>
						</span>
					</template>

					<router-view
						v-if="route.name === RouteNames.PROFILE_GENERAL"
						v-model:remote-form-submit="remoteFormSubmit"
						v-model:remote-form-result="remoteFormResult"
						v-model:remote-form-reset="remoteFormReset"
						@update:remote-form-changed="(changed: boolean) => (remoteFormChanged = changed)"
					/>
				</el-tab-pane>

				<el-tab-pane
					:label="t('authModule.tabs.security')"
					:name="'security'"
				>
					<template #label>
						<span class="flex flex-row items-center gap-2">
							<el-icon>
								<icon icon="mdi:account-lock-outline" />
							</el-icon>
							<span>{{ t('authModule.tabs.security') }}</span>
						</span>
					</template>

					<router-view
						v-if="route.name === RouteNames.PROFILE_SECURITY"
						v-model:remote-form-submit="remoteFormSubmit"
						v-model:remote-form-result="remoteFormResult"
						v-model:remote-form-reset="remoteFormReset"
						@update:remote-form-changed="(changed: boolean) => (remoteFormChanged = changed)"
					/>
				</el-tab-pane>
			</el-tabs>

			<router-view
				v-if="!isMDDevice"
				v-model:remote-form-submit="remoteFormSubmit"
				v-model:remote-form-result="remoteFormResult"
				v-model:remote-form-reset="remoteFormReset"
				class="p-2"
				@update:remote-form-changed="(changed: boolean) => (remoteFormChanged = changed)"
			/>
		</el-scrollbar>

		<!-- Settings pages save from the shared sticky footer (spec section 4); it says whether everything is saved -->
		<form-footer
			:dirty="remoteFormChanged"
			:saving="saving"
			show-saved
			@save="onSave"
			@discard="onDiscard"
			@close="onClose"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { type RouteLocationRaw, type RouteRecordName, useRoute, useRouter } from 'vue-router';

import { ElButton, ElIcon, ElScrollbar, ElTabPane, ElTabs, type TabsPaneContext } from 'element-plus';

import { Icon } from '@iconify/vue';

import { RouteNames as AppRouteNames } from '../../../app.constants';
import {
	type AppBarAction,
	AppBreadcrumbs,
	FormFooter,
	UserAvatar,
	ViewHeader,
	injectAccountManager,
	injectStoresManager,
	useBreakpoints,
} from '../../../common';
import { FormResult, RouteNames } from '../auth.constants';
import { sessionStoreKey } from '../store/keys';

type PageTabName = 'general' | 'security';

defineOptions({
	name: 'LayoutProfile',
});

const router = useRouter();
const route = useRoute();
const { t } = useI18n();

const storesManager = injectStoresManager();
const accountManager = injectAccountManager();

const sessionStore = storesManager.getStore(sessionStoreKey);

const { isMDDevice } = useBreakpoints();
const activeTab = ref<PageTabName>(route.name === RouteNames.PROFILE_GENERAL ? 'general' : 'security');

const mounted = ref<boolean>(false);
const remoteFormSubmit = ref<boolean>(false);
const remoteFormResult = ref<FormResult>(FormResult.NONE);
const remoteFormReset = ref<boolean>(false);
// The open tab's form differs from what is saved
const remoteFormChanged = ref<boolean>(false);

// A save started on the other tab keeps running after a tab change, and the session store refuses a second update
// until it settles, so Save stays disabled for as long as the store is updating
const saving = computed<boolean>((): boolean => remoteFormResult.value === FormResult.WORKING || sessionStore.semaphore.updating);

const canLock = computed<boolean>((): boolean => typeof accountManager?.routes.lock === 'string');

const breadcrumbs = computed<{ label: string; route: RouteLocationRaw }[]>((): { label: string; route: RouteLocationRaw }[] => {
	const items = [
		{
			label: t('authModule.breadcrumbs.profile'),
			route: router.resolve({ name: RouteNames.PROFILE }),
		},
	];

	if (route.name === RouteNames.PROFILE_GENERAL) {
		items.push({
			label: t('authModule.breadcrumbs.general'),
			route: router.resolve({ name: RouteNames.PROFILE_GENERAL }),
		});
	}

	if (route.name === RouteNames.PROFILE_SECURITY) {
		items.push({
			label: t('authModule.breadcrumbs.security'),
			route: router.resolve({ name: RouteNames.PROFILE_SECURITY }),
		});
	}

	return items;
});

// Tabs replace the history entry, so Close leaves the profile instead of going back to the other tab
const onTabClick = (pane: TabsPaneContext): void => {
	switch (pane.paneName) {
		case 'general':
			router.replace({ name: RouteNames.PROFILE_GENERAL });
			break;
		case 'security':
			router.replace({ name: RouteNames.PROFILE_SECURITY });
			break;
	}
};

const onSave = (): void => {
	remoteFormSubmit.value = true;
};

const onDiscard = (): void => {
	remoteFormReset.value = true;
};

// Nothing to save: Close leaves the profile for the screen it was opened from
const onClose = (): void => {
	if (window.history.state?.back) {
		router.back();
	} else {
		router.push({ name: AppRouteNames.ROOT });
	}
};

// The same actions as the account menu in the top bar
const onLock = (): void => {
	if (accountManager) {
		accountManager.lock?.();

		if (accountManager.routes.lock) {
			router.push({ name: accountManager.routes.lock });
		}
	}
};

const onSignOut = (): void => {
	if (accountManager) {
		accountManager.signOut();

		router.push({ name: accountManager.routes.signIn });
	}
};

// Phone app bar: the same two actions as icon buttons
const headerActions = computed<AppBarAction[]>((): AppBarAction[] => [
	...(canLock.value ? [{ icon: 'mdi:lock-outline', label: t('application.userMenu.lockScreen'), handler: onLock }] : []),
	{ icon: 'mdi:logout', label: t('application.userMenu.signOut'), handler: onSignOut },
]);

onMounted((): void => {
	mounted.value = true;
});

watch(
	(): RouteRecordName | string | null | undefined => route.name,
	(val: RouteRecordName | string | null | undefined): void => {
		// The previous tab's form is gone, and a save it started can no longer report back; the new tab starts clean
		// and reports its own changes when it mounts
		remoteFormResult.value = FormResult.NONE;
		remoteFormChanged.value = false;

		if (mounted.value) {
			if (val === RouteNames.PROFILE_GENERAL && activeTab.value !== 'general') {
				activeTab.value = 'general';
			} else if (val === RouteNames.PROFILE_SECURITY && activeTab.value !== 'security') {
				activeTab.value = 'security';
			}
		}
	}
);
</script>
