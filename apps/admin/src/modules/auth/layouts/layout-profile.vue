<template>
	<app-breadcrumbs :items="breadcrumbs" />

	<view-header
		:title="name"
		:subtitle="subtitle"
		:actions="headerActions"
		icon="mdi:account-outline"
	>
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
				v-model="activeTab"
				class="page-pad"
				@tab-click="onTabClick"
			>
				<el-tab-pane
					v-for="tab in TABS"
					:key="tab.name"
					:label="t(`authModule.tabs.${tab.name}`)"
					:name="tab.name"
				>
					<template #label>
						<span class="flex flex-row items-center gap-2">
							<el-icon>
								<icon :icon="tab.icon" />
							</el-icon>
							<span>{{ t(`authModule.tabs.${tab.name}`) }}</span>
						</span>
					</template>

					<template v-if="route.name === tab.route">
						<router-view
							v-if="tab.route === RouteNames.PROFILE_GENERAL"
							v-model:remote-form-submit="remoteFormSubmit"
							v-model:remote-form-result="remoteFormResult"
							v-model:remote-form-reset="remoteFormReset"
							@update:remote-form-changed="(changed: boolean) => (remoteFormChanged = changed)"
						/>
						<router-view v-else />
					</template>
				</el-tab-pane>
			</el-tabs>
		</el-scrollbar>

		<!-- Settings pages save from the shared sticky footer (spec section 4); it says whether everything is saved. The
		cards of the security tab save on their own -->
		<form-footer
			v-if="route.name === RouteNames.PROFILE_GENERAL"
			:dirty="remoteFormChanged"
			:can-save="remoteFormChanged"
			:saving="saving"
			show-saved
			@save="onSave"
			@discard="onDiscard"
			@close="onClose"
		/>
	</div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { type RouteLocationRaw, type RouteRecordName, useRoute, useRouter } from 'vue-router';

import { ElButton, ElIcon, ElScrollbar, ElTabPane, ElTabs, type TabsPaneContext } from 'element-plus';

import { Icon } from '@iconify/vue';

import { RouteNames as AppRouteNames } from '../../../app.constants';
import {
	type AppBarAction,
	AppBreadcrumbs,
	FormFooter,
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
const TABS: { name: PageTabName; route: string; icon: string }[] = [
	{ name: 'general', route: RouteNames.PROFILE_GENERAL, icon: 'mdi:account-outline' },
	{ name: 'security', route: RouteNames.PROFILE_SECURITY, icon: 'mdi:lock-outline' },
];

const name = computed<string>((): string => {
	const { firstName, lastName, username } = sessionStore.profile ?? {};

	return [firstName, lastName].filter(Boolean).join(' ') || username || t('authModule.headings.yourProfile');
});

const subtitle = computed<string | undefined>((): string | undefined =>
	sessionStore.profile ? `${sessionStore.profile.username} · ${t(`usersModule.role.${sessionStore.profile.role}`)}` : undefined
);

const activeTab = ref<PageTabName>(route.name === RouteNames.PROFILE_GENERAL ? 'general' : 'security');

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
	const tab = TABS.find(({ name: tabName }): boolean => tabName === pane.paneName);

	if (tab) {
		router.replace({ name: tab.route });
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

watch(
	(): RouteRecordName | string | null | undefined => route.name,
	(val: RouteRecordName | string | null | undefined): void => {
		// The previous tab's form is gone, and a save it started can no longer report back; the new tab starts clean
		// and reports its own changes when it mounts
		remoteFormResult.value = FormResult.NONE;
		remoteFormChanged.value = false;

		activeTab.value = TABS.find((tab): boolean => tab.route === val)?.name ?? activeTab.value;
	}
);
</script>
