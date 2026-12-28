import type { RouteRecordRaw } from 'vue-router';

import i18n from '../../../locales';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { RouteNames } from '../weather.constants';

export const ModuleRoutes: RouteRecordRaw[] = [
	{
		path: 'weather/locations',
		name: RouteNames.WEATHER_LOCATIONS,
		component: () => import('../views/view-locations.vue'),
		meta: {
			guards: {
				authenticated: true,
				roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
			},
			title: () => i18n.global.t('weatherModule.menu.title'),
			icon: 'mdi:weather-partly-cloudy',
			menu: 4000,
			menuGroup: 'wall-displays',
		},
		children: [
			{
				path: 'add',
				name: RouteNames.WEATHER_LOCATION_ADD,
				component: () => import('../views/view-location-add.vue'),
				props: false,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
				},
			},
			{
				path: ':id',
				name: RouteNames.WEATHER_LOCATION_EDIT,
				component: () => import('../views/view-location-edit.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
				},
			},
		],
	},
	{
		path: 'weather/location/:id',
		name: RouteNames.WEATHER_LOCATION,
		component: () => import('../views/view-location.vue'),
		props: true,
		meta: {
			menuItem: RouteNames.WEATHER_LOCATIONS,
			guards: {
				authenticated: true,
				roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
			},
		},
		children: [
			{
				path: 'edit',
				name: RouteNames.WEATHER_LOCATION_DETAIL_EDIT,
				component: () => import('../views/view-location-edit.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
				},
			},
		],
	},
];
