import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import SystemInformation from './system-information.vue';

const mocks = vi.hoisted(() => ({ admin: true }));

vi.mock('vue-i18n', () => ({
	useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? Object.values(params).join('/') : key) }),
}));

vi.mock('../composables/useIsAdmin', async () => {
	const { ref } = await import('vue');

	return { useIsAdmin: () => ({ isAdmin: ref(mocks.admin) }) };
});

vi.mock('../../../common', () => ({
	KvGrid: {
		name: 'KvGrid',
		props: ['items'],
		template: '<dl><div v-for="item in items" :key="item.label" class="kv">{{ item.label }}={{ item.value }}</div></dl>',
	},
	useDayTime: () => ({ formatDayTime: () => 'Today 03:00' }),
	useNumberFormat: () => ({ format: (value: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', options).format(value) }),
}));

const GB = 1024 ** 3;

const systemInfo = {
	os: { distro: 'Debian', release: '13' },
	defaultNetwork: { hostname: 'panel', ip4: '192.0.2.10' },
	primaryStorage: { used: 4.25 * GB, size: 32 * GB },
};

const value = (label: string, props: Record<string, unknown> = {}): string | undefined =>
	mount(SystemInformation, {
		props: { systemInfo, lastBackup: null, displaysOnline: 1, displaysTotal: 2, ...props } as never,
		global: { directives: { loading: () => undefined } },
	})
		.findAll('.kv')
		.map((row) => row.text().split('='))
		.find(([name]) => name === `statsModule.fields.systemInformation.${label}`)?.[1];

describe('SystemInformation', () => {
	beforeEach(() => {
		mocks.admin = true;
	});

	it('tells the system, the storage and the displays', () => {
		expect(value('operatingSystem.title')).toBe('Debian 13');
		expect(value('hostname.title')).toBe('panel');
		expect(value('storage.title')).toBe('4.3/32/GB');
		expect(value('displaysOnline.title')).toBe('1/2');
	});

	it('leaves out figures it does not know yet', () => {
		expect(value('storage.title', { systemInfo: null })).toBe('');
		expect(value('displaysOnline.title', { displaysTotal: null })).toBe('');
	});

	it('tells the last backup to those who may read it', () => {
		expect(value('lastBackup.title', { lastBackup: new Date() })).toBe('Today 03:00');
		expect(value('lastBackup.title', { lastBackup: null })).toBe('statsModule.texts.noBackup');
		expect(value('lastBackup.title', { lastBackup: undefined })).toBe('');

		mocks.admin = false;

		expect(value('lastBackup.title', { lastBackup: new Date() })).toBeUndefined();
	});
});
