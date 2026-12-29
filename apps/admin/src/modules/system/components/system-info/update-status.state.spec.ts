import { computed, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableAutoUnmount, mount } from '@vue/test-utils';

import { StatusTag } from '../../../../common';

import UpdateStatus from './update-status.vue';

enableAutoUnmount(afterEach);

const currentVersion = ref<string | null>(null);
const latestVersion = ref<string | null>(null);
const updateAvailable = ref(false);
const loading = ref(false);
const readFailed = ref(false);
const isUpdating = ref(false);
const changelogUrl = ref<string | null>(null);
const lastChecked = ref<Date | null>(null);

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key, locale: { value: 'en-US' } }),
}));

vi.mock('../../../../common', async () => {
	const actual = await vi.importActual<typeof import('../../../../common')>('../../../../common');

	return { ...actual, useDayTime: () => ({ formatDayTime: (date: Date) => date.toISOString() }) };
});

vi.mock('../../composables/composables', () => ({
	useUpdateStatus: () => ({
		currentVersion,
		latestVersion,
		updateAvailable,
		updateType: ref(null),
		changelogUrl,
		lastChecked,
		status: ref('idle'),
		phase: ref(null),
		progressPercent: ref(null),
		error: ref(null),
		loading,
		readFailed,
		waitingForRestart: ref(false),
		isUpdating: computed(() => isUpdating.value),
		fetchStatus: vi.fn(),
		checkForUpdates: vi.fn(),
		installUpdate: vi.fn(),
	}),
}));

const render = () => mount(UpdateStatus, { global: { stubs: { Icon: true } } });

const state = () => {
	const wrapper = render();

	return { ...wrapper.findComponent(StatusTag).props(), title: wrapper.get('[data-test-id="update-status-title"]').text() };
};

describe('UpdateStatus state', () => {
	beforeEach(() => {
		currentVersion.value = null;
		latestVersion.value = null;
		updateAvailable.value = false;
		loading.value = false;
		readFailed.value = false;
		isUpdating.value = false;
		changelogUrl.value = null;
		lastChecked.value = null;
	});

	it('says it is checking until the backend has answered', () => {
		loading.value = true;

		expect(state()).toMatchObject({ status: 'info', label: 'systemModule.states.update.unknown', title: 'systemModule.texts.update.checking' });
	});

	it('does not call the system up to date when the status could not be read', () => {
		expect(state()).toMatchObject({ status: 'info', label: 'systemModule.states.update.unknown', title: 'systemModule.texts.update.noVersionInfo' });
	});

	it('does not call the system up to date when the latest version could not be looked up', () => {
		// The backend answers a failed upstream lookup with the installed version, no latest one and no update
		currentVersion.value = '1.1.0';

		expect(state()).toMatchObject({ status: 'info', label: 'systemModule.states.update.unknown', title: 'systemModule.texts.update.noVersionInfo' });
	});

	it('does not keep calling the system up to date when a later read fails', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.1.0';
		readFailed.value = true;

		expect(state()).toMatchObject({ status: 'info', label: 'systemModule.states.update.unknown', title: 'systemModule.texts.update.noVersionInfo' });
	});

	it('does not keep naming an update found before when a later read fails', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.2.0';
		updateAvailable.value = true;
		readFailed.value = true;

		expect(state()).toMatchObject({ status: 'info', label: 'systemModule.states.update.unknown', title: 'systemModule.texts.update.noVersionInfo' });
	});

	it('is up to date only after an answer without an update', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.1.0';

		expect(state()).toMatchObject({ status: 'ok', label: 'systemModule.states.update.upToDate', title: 'systemModule.texts.update.upToDate' });
	});

	it('names the version waiting', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.2.0';
		updateAvailable.value = true;

		expect(state()).toMatchObject({ status: 'warn', label: 'systemModule.states.update.available', title: 'systemModule.texts.update.available' });
	});

	it('offers Install only for an update the last read confirmed', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.2.0';
		updateAvailable.value = true;

		const wrapper = render();

		expect(wrapper.find('[data-test-id="update-status-install"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="update-status-check"]').exists()).toBe(false);
	});

	it('offers Check again after a failed read, not the update found before', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.2.0';
		updateAvailable.value = true;
		readFailed.value = true;

		const wrapper = render();

		expect(wrapper.find('[data-test-id="update-status-check"]').exists()).toBe(true);
		expect(wrapper.find('[data-test-id="update-status-install"]').exists()).toBe(false);
	});

	it('keeps Install to reopen the progress while the restarting backend fails the reads', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.2.0';
		updateAvailable.value = true;
		readFailed.value = true;
		isUpdating.value = true;

		const wrapper = render();

		expect(wrapper.find('[data-test-id="update-status-install"]').exists()).toBe(true);
	});

	it('says an update is running rather than available', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.2.0';
		updateAvailable.value = true;
		isUpdating.value = true;

		expect(state()).toMatchObject({ status: 'primary', label: 'systemModule.states.update.running', title: 'systemModule.texts.update.installing' });
	});

	it('links the release notes only of an update to install', () => {
		currentVersion.value = '1.1.0';
		latestVersion.value = '1.2.0';
		changelogUrl.value = 'https://example.com/notes';

		expect(render().find('[data-test-id="update-status-notes"]').exists()).toBe(false);

		updateAvailable.value = true;

		expect(render().get('[data-test-id="update-status-notes"]').attributes('href')).toBe('https://example.com/notes');
	});

	it('tells the installed version once the backend has, and when it was last checked', () => {
		const info = () => render().get('[data-test-id="update-status-info"]').text();

		expect(info()).toBe('systemModule.labels.update.currentVersion: application.value.notAvailable');

		currentVersion.value = '1.1.0';
		lastChecked.value = new Date('2026-12-29T10:00:00.000Z');

		expect(info()).toBe('systemModule.labels.update.currentVersion: 1.1.0 · systemModule.labels.update.lastChecked: 2026-12-29T10:00:00.000Z');
	});
});
