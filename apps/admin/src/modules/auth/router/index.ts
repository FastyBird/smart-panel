import type { RouteRecordRaw } from 'vue-router';

import { RouteNames } from '../auth.constants';

export * from './guards/guards';
export * from './hooks/hooks';

export const ModuleAnonymousRoutes: RouteRecordRaw[] = [
	{
		path: '/sign',
		name: RouteNames.SIGN,
		component: () => import('../layouts/layout-sign.vue'),
		meta: {
			guards: ['anonymous'],
			title: 'Sign',
			icon: 'mdi:account-key-outline',
		},
		redirect: () => ({ name: RouteNames.SIGN_IN }),
		children: [
			{
				path: 'in',
				name: RouteNames.SIGN_IN,
				component: () => import('../views/view-sign-in.vue'),
				meta: {
					guards: ['anonymous'],
					title: 'Sign in',
					icon: 'mdi:login',
				},
			},
			{
				path: 'up',
				name: RouteNames.SIGN_UP,
				component: () => import('../views/view-sign-up.vue'),
				meta: {
					guards: ['anonymous'],
					title: 'Sign up',
					icon: 'mdi:logout',
				},
			},
		],
	},
];

export const ModuleLockRoutes: RouteRecordRaw[] = [
	{
		path: '/lock',
		name: RouteNames.LOCK,
		component: () => import('../layouts/layout-lock.vue'),
		meta: {
			title: 'Lock screen',
			icon: 'mdi:lock-outline',
		},
		redirect: () => ({ name: RouteNames.LOCK_SCREEN }),
		children: [
			{
				path: 'screen',
				name: RouteNames.LOCK_SCREEN,
				component: () => import('../views/view-lock-screen.vue'),
				meta: {
					title: 'Lock screen',
					icon: 'mdi:lock-outline',
				},
			},
		],
	},
];

export const ModuleAccountRoutes: RouteRecordRaw[] = [
	{
		path: 'profile',
		name: RouteNames.PROFILE,
		component: () => import('../layouts/layout-profile.vue'),
		meta: {
			guards: ['authenticated'],
			title: 'Your profile',
			icon: 'mdi:account-outline',
		},
		redirect: () => ({ name: RouteNames.PROFILE_GENERAL }),
		children: [
			{
				path: 'general',
				name: RouteNames.PROFILE_GENERAL,
				component: () => import('../views/view-profile-general.vue'),
				meta: {
					guards: ['authenticated'],
					title: 'General settings',
					icon: 'mdi:account-edit-outline',
				},
			},
			{
				path: 'security',
				name: RouteNames.PROFILE_SECURITY,
				component: () => import('../views/view-profile-security.vue'),
				meta: {
					guards: ['authenticated'],
					title: 'Security settings',
					icon: 'mdi:account-lock-outline',
				},
			},
		],
	},
];
