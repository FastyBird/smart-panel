import type { Ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { shallowMount } from '@vue/test-utils';

import { NotificationsModuleNotificationKind, NotificationsModuleNotificationSeverity } from '../../../openapi.constants';
import { RouteNames } from '../notifications.constants';
import type { INotification } from '../store/notifications.store.schemas';

import ViewNotification from './view-notification.vue';

const mocks = vi.hoisted(() => ({ isPhone: null as unknown as Ref<boolean> }));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('vue-router', () => ({
	useRoute: () => ({ query: { unread: 'true' } }),
	useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('../composables/composables', () => ({
	useNotificationAction: vi.fn(),
	useNotificationSources: () => ({ sourceName: () => 'System' }),
}));

vi.mock('../../../common', async () => {
	const { ref } = await import('vue');

	mocks.isPhone = ref(false);

	return {
		ViewHeader: { name: 'ViewHeader', props: ['title', 'subtitle', 'back', 'icon', 'actions'], template: '<header />' },
		StateView: { name: 'StateView', props: ['kind', 'title', 'icon'], template: '<div />' },
		useDayTime: () => ({ formatDayTime: () => 'Today 14:30' }),
		useSizeClass: () => ({ isPhone: mocks.isPhone }),
	};
});

const notification: INotification = {
	id: 'n1',
	source: 'system-module',
	kind: NotificationsModuleNotificationKind.event,
	key: null,
	severity: NotificationsModuleNotificationSeverity.info,
	title: 'Backup finished',
	message: null,
	actions: [],
	data: null,
	persistent: false,
	occurrences: 1,
	readAt: null,
	dismissedAt: null,
	resolvedAt: null,
	createdAt: new Date('2026-01-01T00:00:00.000Z'),
	updatedAt: null,
};

describe('ViewNotification', () => {
	beforeEach(() => {
		mocks.isPhone.value = false;
	});

	it('carries a header leading back to the list, filters kept, on a page of its own', () => {
		const wrapper = shallowMount(ViewNotification, { props: { id: 'n1', notification } });
		const header = wrapper.findComponent({ name: 'ViewHeader' });

		expect(header.props('title')).toBe('notificationsModule.headings.notifications.detail');
		expect(header.props('subtitle')).toBeUndefined();
		expect(header.props('back')).toEqual({ name: RouteNames.NOTIFICATIONS, query: { unread: 'true' } });
	});

	it('names the source and the time in the phone app bar and has its actions there', () => {
		mocks.isPhone.value = true;

		const wrapper = shallowMount(ViewNotification, { props: { id: 'n1', notification } });
		const header = wrapper.findComponent({ name: 'ViewHeader' });
		const actions = header.props('actions') as { label: string; handler: () => void }[];

		expect(header.props('subtitle')).toBe('System · Today 14:30');
		expect(actions.map((action) => action.label)).toEqual(['notificationsModule.buttons.markRead.title', 'application.bulkActions.delete']);

		actions.forEach((action) => action.handler());

		expect(wrapper.emitted('mark-read')).toEqual([['n1', true]]);
		expect(wrapper.emitted('remove')).toEqual([['n1']]);
	});

	it('leaves the header to the inbox in the right pane', () => {
		const wrapper = shallowMount(ViewNotification, { props: { id: 'n1', notification, inPane: true } });

		expect(wrapper.findComponent({ name: 'ViewHeader' }).exists()).toBe(false);
		expect(wrapper.findComponent({ name: 'NotificationDetail' }).props('notification')).toEqual(notification);
	});

	it('passes the detail actions up to the inbox', () => {
		const wrapper = shallowMount(ViewNotification, { props: { id: 'n1', notification, inPane: true } });
		const detail = wrapper.findComponent({ name: 'NotificationDetail' });

		detail.vm.$emit('mark-read', 'n1', false);
		detail.vm.$emit('dismiss', 'n1');
		detail.vm.$emit('remove', 'n1');

		expect(wrapper.emitted('mark-read')).toEqual([['n1', false]]);
		expect(wrapper.emitted('dismiss')).toEqual([['n1']]);
		expect(wrapper.emitted('remove')).toEqual([['n1']]);
	});

	it('shows loading while the notification is read, then not found', async () => {
		const wrapper = shallowMount(ViewNotification, { props: { id: 'gone', notification: null, loading: true } });

		expect(wrapper.findComponent({ name: 'StateView' }).props('kind')).toBe('loading');

		await wrapper.setProps({ loading: false });

		expect(wrapper.findComponent({ name: 'StateView' }).props('kind')).toBe('not-found');
	});
});
