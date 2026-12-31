<template>
	<el-header
		:class="ns.b()"
		class="flex flex-row items-center justify-between gap-2 h-[56px]"
	>
		<div class="flex flex-row items-center gap-2 min-w-0">
			<el-tooltip
				:content="menuButtonLabel"
				placement="bottom"
			>
				<el-button
					:aria-label="menuButtonLabel"
					:aria-expanded="props.menuButton === 'collapse' ? String(!props.menuCollapsed) : undefined"
					text
					circle
					class="shrink-0"
					data-test-id="top-bar-menu-button"
					@click="onToggleMenu"
				>
					<template #icon>
						<icon icon="mdi:menu" />
					</template>
				</el-button>
			</el-tooltip>

			<div :id="BREADCRUMBS_TARGET" />
		</div>

		<!-- The group may shrink: the account name truncates (and hides below tablet landscape) so a long name never pushes the controls off-screen -->
		<div
			:class="ns.e('controls')"
			class="flex flex-row items-center gap-2 min-w-0"
			data-test-id="top-bar-controls"
		>
			<notification-bell />

			<language-switcher />

			<div @click.stop="onSwitchTheme">
				<el-switch
					v-model="darkMode"
					:aria-label="t('application.appBar.darkMode')"
					:before-change="beforeThemeChange"
				>
					<template #active-action>
						<icon
							icon="mdi:weather-night-outline"
							class="dark-icon"
						/>
					</template>
					<template #inactive-action>
						<icon
							icon="mdi:weather-sunny"
							class="dark-icon"
						/>
					</template>
				</el-switch>
			</div>

			<el-dropdown
				trigger="click"
				class="min-w-0"
			>
				<button
					:class="ns.e('account')"
					:aria-label="accountName || undefined"
					type="button"
					data-test-id="top-bar-account"
				>
					<span
						:class="ns.e('initials')"
						aria-hidden="true"
						data-test-id="top-bar-account-initials"
					>
						{{ accountInitials }}
					</span>

					<span
						:class="ns.e('account-name')"
						data-test-id="top-bar-account-name"
					>
						{{ accountName }}
					</span>
				</button>

				<template #dropdown>
					<el-dropdown-menu>
						<el-dropdown-item
							v-if="accountManager?.routes.edit"
							:icon="h(Icon, { icon: 'mdi:account-edit-outline' })"
						>
							<div @click="onEditProfile">
								{{ t('application.userMenu.profileGeneralSettings') }}
							</div>
						</el-dropdown-item>
						<el-dropdown-item
							v-if="accountManager?.routes.security"
							:icon="h(Icon, { icon: 'mdi:account-lock-outline' })"
						>
							<div @click="onEditSecurity">
								{{ t('application.userMenu.profileSecuritySettings') }}
							</div>
						</el-dropdown-item>
						<el-dropdown-item
							v-if="accountManager?.routes.lock"
							:icon="h(Icon, { icon: 'mdi:lock-outline' })"
							:divided="typeof accountManager?.routes.edit !== 'undefined' || typeof accountManager?.routes.security !== 'undefined'"
						>
							<div @click="onLock">
								{{ t('application.userMenu.lockScreen') }}
							</div>
						</el-dropdown-item>
						<el-dropdown-item
							:icon="h(Icon, { icon: 'mdi:logout' })"
							divided
						>
							<div @click="onSignOut">
								{{ t('application.userMenu.signOut') }}
							</div>
						</el-dropdown-item>
					</el-dropdown-menu>
				</template>
			</el-dropdown>
		</div>
	</el-header>
</template>

<script setup lang="ts">
import { computed, h, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';

import { ElButton, ElDropdown, ElDropdownItem, ElDropdownMenu, ElHeader, ElSwitch, ElTooltip, useNamespace } from 'element-plus';

import { Icon } from '@iconify/vue';

// Imported from its own file, not the module's `components/components` barrel: that barrel also
// re-exports `notifications-config-form.vue`, which needs the config module, which needs
// `common` for `injectStoresManager` - going through the barrel here would close that loop back
// on itself (`common` -> `notifications` -> `config` -> `common`).
import NotificationBell from '../../modules/notifications/components/notification-bell.vue';
import { useDarkMode } from '../composables/useDarkMode';
import { injectAccountManager } from '../services/account-manager';

import { type AppTopBarProps, BREADCRUMBS_TARGET } from './app-top-bar.types';
import LanguageSwitcher from './language-switcher.vue';

defineOptions({
	name: 'TopBar',
});

const props = withDefaults(defineProps<AppTopBarProps>(), {
	menuCollapsed: false,
	menuButton: 'collapse',
});

const emit = defineEmits<{
	(e: 'update:menuCollapsed', menuCollapsed: boolean): void;
	(e: 'open-menu'): void;
}>();

const router = useRouter();
const { t } = useI18n();
const ns = useNamespace('app-top-bar');

const { isDark, toggleDark } = useDarkMode();

const accountManager = injectAccountManager();

const darkMode = ref<boolean>(isDark.value);

// The account chip shows the first letter of the name (the canvas draws initials, not a Gravatar)
const accountName = computed<string>((): string => {
	const details = accountManager?.details.value;

	return (details?.name ?? '').trim() || (details?.username ?? '').trim();
});

const accountInitials = computed<string>((): string => accountName.value.charAt(0).toLocaleUpperCase());

let resolveFn: (value: boolean | PromiseLike<boolean>) => void;

const beforeThemeChange = (): Promise<boolean> => {
	return new Promise((resolve) => {
		resolveFn = resolve;
	});
};

const onSwitchTheme = (event: MouseEvent): void => {
	const isAppearanceTransition =
		// @ts-expect-error ts just fails here
		document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	if (!isAppearanceTransition || !event) {
		resolveFn(true);

		return;
	}

	const x = event.clientX;
	const y = event.clientY;
	const endRadius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

	const transition = document.startViewTransition(async () => {
		resolveFn(true);

		await nextTick();
	});

	transition.ready.then(() => {
		const clipPath = [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`];

		document.documentElement.animate(
			{
				clipPath: darkMode.value ? [...clipPath].reverse() : clipPath,
			},
			{
				duration: 500,
				easing: 'ease-in',
				pseudoElement: darkMode.value ? '::view-transition-old(root)' : '::view-transition-new(root)',
			}
		);
	});
};

// Desktop collapses the sidebar to the rail; tablets open the menu drawer (docs/admin-ui-design-spec.md, section 6)
const menuButtonLabel = computed<string>((): string => {
	if (props.menuButton === 'open') {
		return t('application.buttons.openMenu.title');
	}

	if (props.menuButton === 'expand') {
		return t('application.buttons.expandMenu.title');
	}

	return props.menuCollapsed ? t('application.buttons.expandSidebar.title') : t('application.buttons.collapseSidebar.title');
});

const onToggleMenu = (): void => {
	if (props.menuButton === 'collapse') {
		emit('update:menuCollapsed', !props.menuCollapsed);
	} else {
		emit('open-menu');
	}
};

const onSignOut = (): void => {
	if (accountManager) {
		accountManager.signOut();

		router.push({ name: accountManager.routes.signIn });
	}
};

const onEditProfile = (): void => {
	if (accountManager) {
		router.push({ name: accountManager.routes.edit });
	}
};

const onEditSecurity = (): void => {
	if (accountManager) {
		router.push({ name: accountManager.routes.security });
	}
};

const onLock = (): void => {
	if (accountManager) {
		accountManager.lock?.();

		if (accountManager.routes.lock) {
			router.push({ name: accountManager.routes.lock });
		}
	}
};

watch(
	(): boolean => darkMode.value,
	(val: boolean): void => {
		if (val !== isDark.value) {
			toggleDark();
		}
	}
);

// The theme can be changed elsewhere too: on the profile page, or by the device
watch(
	(): boolean => isDark.value,
	(val: boolean): void => {
		darkMode.value = val;
	}
);
</script>

<style rel="stylesheet/scss" lang="scss" scoped>
@use 'app-top-bar.scss';
</style>
