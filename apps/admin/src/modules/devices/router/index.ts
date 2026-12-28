import type { RouteRecordRaw } from 'vue-router';

import i18n from '../../../locales';
import { UsersModuleUserRole } from '../../../openapi.constants';
import { RouteNames } from '../devices.constants';

export const ModuleRoutes: RouteRecordRaw[] = [
	{
		path: 'devices',
		name: RouteNames.DEVICES,
		component: () => import('../views/view-devices.vue'),
		props: true,
		meta: {
			guards: {
				authenticated: true,
				roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
			},
			title: () => i18n.global.t('devicesModule.menu.title'),
			icon: 'mdi:devices',
			menu: 7000,
			menuGroup: 'home',
		},
		children: [
			{
				path: 'add',
				name: RouteNames.DEVICES_ADD,
				component: () => import('../views/view-device-add.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Add new device',
					icon: 'mdi:plus-circle-outline',
				},
			},
			{
				// The wizard picker is a dialog over the list. Before `:id`, so "wizard" is never read as a device id
				path: 'wizard',
				name: RouteNames.DEVICES_WIZARD_SELECT,
				redirect: { name: RouteNames.DEVICES, query: { wizard: 'select' } },
			},
			{
				path: 'wizard/:type',
				name: RouteNames.DEVICES_WIZARD,
				component: () => import('../views/view-devices-wizard.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Devices Wizard',
					icon: 'mdi:auto-fix',
				},
			},
			{
				path: ':id',
				name: RouteNames.DEVICES_EDIT,
				component: () => import('../views/view-device-edit.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Edit device',
					icon: 'mdi:pencil-circle-outline',
				},
			},
		],
	},
	{
		path: 'device/:id',
		name: RouteNames.DEVICE,
		component: () => import('../views/view-device.vue'),
		props: true,
		meta: {
			menuItem: RouteNames.DEVICES,
			guards: {
				authenticated: true,
				roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
			},
			title: 'Device detail',
			icon: 'mdi:devices',
		},
		children: [
			{
				path: 'edit',
				name: RouteNames.DEVICE_EDIT,
				component: () => import('../views/view-device-edit.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Edit device',
					icon: 'mdi:pencil-circle-outline',
				},
			},
			{
				path: 'control',
				name: RouteNames.DEVICE_CONTROL,
				component: () => import('../views/view-device-control.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Control device',
					icon: 'mdi:tune-variant',
				},
			},
			{
				path: 'channel/add',
				name: RouteNames.DEVICE_ADD_CHANNEL,
				component: () => import('../views/view-channel-add.vue'),
				props: false,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Add new channel',
					icon: 'mdi:plus-circle-outline',
				},
			},
			{
				path: 'channel/:channelId',
				name: RouteNames.DEVICE_EDIT_CHANNEL,
				component: () => import('../views/view-channel-edit.vue'),
				props: (route) => ({ id: route.params.channelId }),
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Edit channel',
					icon: 'mdi:pencil-circle-outline',
				},
			},
			{
				path: 'channel/:channelId/property/add',
				name: RouteNames.DEVICE_CHANNEL_ADD_PROPERTY,
				component: () => import('../views/view-channel-property-add.vue'),
				props: (route) => ({ channelId: route.params.channelId }),
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Add new channel property',
					icon: 'mdi:plus-circle-outline',
				},
			},
			{
				path: 'channel/:channelId/property/:propertyId',
				name: RouteNames.DEVICE_CHANNEL_EDIT_PROPERTY,
				component: () => import('../views/view-channel-property-edit.vue'),
				props: (route) => ({ id: route.params.propertyId, channelId: route.params.channelId }),
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Edit channel property',
					icon: 'mdi:pencil-circle-outline',
				},
			},
		],
	},
	{
		path: 'channels',
		name: RouteNames.CHANNELS,
		component: () => import('../views/view-channels.vue'),
		props: true,
		meta: {
			menuItem: RouteNames.DEVICES,
			guards: {
				authenticated: true,
				roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
			},
			title: 'Channels',
			icon: 'mdi:chip',
		},
		children: [
			{
				path: 'add',
				name: RouteNames.CHANNELS_ADD,
				component: () => import('../views/view-channel-add.vue'),
				props: false,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Add new channel',
					icon: 'mdi:plus-circle-outline',
				},
			},
			{
				path: ':id',
				name: RouteNames.CHANNELS_EDIT,
				component: () => import('../views/view-channel-edit.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Edit channel',
					icon: 'mdi:pencil-circle-outline',
				},
			},
		],
	},
	{
		path: 'channel/:id',
		name: RouteNames.CHANNEL,
		component: () => import('../views/view-channel.vue'),
		props: true,
		meta: {
			menuItem: RouteNames.DEVICES,
			guards: {
				authenticated: true,
				roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
			},
			title: 'Channel detail',
			icon: 'mdi:chip',
		},
		children: [
			{
				path: 'edit',
				name: RouteNames.CHANNEL_EDIT,
				component: () => import('../views/view-channel-edit.vue'),
				props: true,
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Edit channel',
					icon: 'mdi:pencil-circle-outline',
				},
			},
			{
				path: 'property/add',
				name: RouteNames.CHANNEL_ADD_PROPERTY,
				component: () => import('../views/view-channel-property-add.vue'),
				props: (route) => ({ channelId: route.params.id }),
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Add new channel property',
					icon: 'mdi:plus-circle-outline',
				},
			},
			{
				path: 'property/:propertyId',
				name: RouteNames.CHANNEL_EDIT_PROPERTY,
				component: () => import('../views/view-channel-property-edit.vue'),
				props: (route) => ({ id: route.params.propertyId, channelId: route.params.id }),
				meta: {
					guards: {
						authenticated: true,
						roles: [UsersModuleUserRole.admin, UsersModuleUserRole.owner],
					},
					title: 'Edit channel property',
					icon: 'mdi:pencil-circle-outline',
				},
			},
		],
	},
];
