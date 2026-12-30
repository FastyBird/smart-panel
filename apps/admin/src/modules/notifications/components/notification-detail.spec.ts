import type { Ref } from 'vue';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { NotificationsModuleNotificationKind, NotificationsModuleNotificationSeverity } from '../../../openapi.constants';
import type { INotification } from '../store/notifications.store.schemas';

import NotificationDetail from './notification-detail.vue';

const mocks = vi.hoisted(() => ({ isPhone: null as unknown as Ref<boolean> }));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string) => key, locale: { value: 'en-US' } }),
}));

vi.mock('../composables/composables', async () => {
	const { ref } = await import('vue');

	return {
		useNotificationAction: () => ({ execute: vi.fn(), isExecuting: ref(false) }),
		useNotificationSources: () => ({ sourceName: (source: string) => (source === 'system-module' ? 'System' : source) }),
	};
});

vi.mock('../../../common', async () => {
	const { ref } = await import('vue');

	mocks.isPhone = ref(false);

	return {
		StatusTag: { name: 'StatusTag', props: ['status', 'label'], template: '<span :data-status="status">{{ label }}</span>' },
		useDayTime: () => ({ formatDayTime: (date: Date) => date.toISOString() }),
		useSizeClass: () => ({ isPhone: mocks.isPhone }),
	};
});

const notification = (overrides: Partial<INotification> = {}): INotification => ({
	id: 'a1111111-1111-4111-8111-111111111111',
	source: 'system-module',
	kind: NotificationsModuleNotificationKind.issue,
	key: null,
	severity: NotificationsModuleNotificationSeverity.critical,
	title: 'Disk almost full',
	message: 'Only 2 % left on /data',
	actions: [],
	data: { mount: '/data', free: 2, critical: true, device: null },
	persistent: false,
	occurrences: 3,
	readAt: null,
	dismissedAt: null,
	resolvedAt: null,
	createdAt: new Date('2026-01-01T00:00:00.000Z'),
	updatedAt: null,
	...overrides,
});

const mountDetail = (overrides: Partial<INotification> = {}) =>
	mount(NotificationDetail, {
		props: { notification: notification(overrides) },
		global: { stubs: { ElTooltip: { template: '<div><slot /></div>' } } },
	});

const steps = (wrapper: ReturnType<typeof mountDetail>) =>
	wrapper.findAll('[data-step]').map((step) => [step.attributes('data-step'), step.attributes('data-done') === 'true']);

describe('NotificationDetail', () => {
	beforeEach(() => {
		mocks.isPhone.value = false;
	});

	it('shows the severity, the title, the source by its name, the message and the data', () => {
		const wrapper = mountDetail();

		expect(wrapper.find('h2').text()).toBe('Disk almost full');
		expect(wrapper.find('[data-status="critical"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="notification-detail-source"]').text()).toBe('System');
		expect(wrapper.find('[data-test-id="notification-detail-meta"]').text()).toContain('2026-01-01T00:00:00.000Z');
		expect(wrapper.find('[data-test-id="notification-detail-message"]').text()).toBe('Only 2 % left on /data');
		expect(wrapper.findAll('dt').map((item) => item.text())).toEqual(['mount', 'free', 'critical', 'device']);
		expect(wrapper.findAll('dd').map((item) => item.text())).toEqual(['/data', '2', 'true', '—']);
	});

	it('leaves out the data section when there is none', () => {
		expect(mountDetail({ data: null }).find('[data-test-id="notification-detail-data"]').exists()).toBe(false);
		expect(mountDetail({ data: {} }).find('[data-test-id="notification-detail-data"]').exists()).toBe(false);
	});

	it('tells what has happened to a condition and what has not yet', () => {
		expect(steps(mountDetail())).toEqual([
			['createdAt', true],
			['occurrences', true],
			['readAt', false],
			['resolvedAt', false],
		]);

		const date = new Date('2026-01-02T00:00:00.000Z');

		expect(steps(mountDetail({ occurrences: 1, readAt: date, dismissedAt: date, resolvedAt: date }))).toEqual([
			['createdAt', true],
			['readAt', true],
			['dismissedAt', true],
			['resolvedAt', true],
		]);
	});

	it('does not wait for an event to be resolved', () => {
		expect(steps(mountDetail({ kind: NotificationsModuleNotificationKind.event, occurrences: 1 }))).toEqual([
			['createdAt', true],
			['readAt', false],
		]);
	});

	it('offers Mark as read on an unread notification and Mark as unread on a read one', async () => {
		const unread = mountDetail();

		expect(unread.find('[data-test-id="toggle-read-notification"]').attributes('aria-label')).toBe('notificationsModule.buttons.markRead.title');

		await unread.find('[data-test-id="toggle-read-notification"]').trigger('click');

		expect(unread.emitted('mark-read')).toEqual([['a1111111-1111-4111-8111-111111111111', true]]);

		const read = mountDetail({ readAt: new Date('2026-01-02T00:00:00.000Z') });

		expect(read.find('[data-test-id="toggle-read-notification"]').attributes('aria-label')).toBe('notificationsModule.buttons.markUnread.title');

		await read.find('[data-test-id="toggle-read-notification"]').trigger('click');

		expect(read.emitted('mark-read')).toEqual([['a1111111-1111-4111-8111-111111111111', false]]);
	});

	it('hides Dismiss once dismissed', async () => {
		const wrapper = mountDetail();

		await wrapper.find('[data-test-id="dismiss-notification"]').trigger('click');

		expect(wrapper.emitted('dismiss')).toEqual([['a1111111-1111-4111-8111-111111111111']]);
		expect(
			mountDetail({ dismissedAt: new Date('2026-01-02T00:00:00.000Z') })
				.find('[data-test-id="notification-detail-footer"]')
				.exists()
		).toBe(false);
	});

	it('asks for the removal', async () => {
		const wrapper = mountDetail();

		await wrapper.find('[data-test-id="remove-notification"]').trigger('click');

		expect(wrapper.emitted('remove')).toEqual([['a1111111-1111-4111-8111-111111111111']]);
	});

	it('leaves the source, the time and the icon buttons to the app bar on phone', () => {
		mocks.isPhone.value = true;

		const wrapper = mountDetail();

		expect(wrapper.find('[data-test-id="notification-detail-source"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="toggle-read-notification"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="remove-notification"]').exists()).toBe(false);
		expect(wrapper.find('[data-test-id="dismiss-notification"]').exists()).toBe(true);
	});
});
