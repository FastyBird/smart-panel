import { describe, expect, it, vi } from 'vitest';

import { mount } from '@vue/test-utils';

import { KvGrid } from '../../../../common';
import type { ISystemInfo } from '../../store/system-info.store.types';

import AboutApplication from './about-application.vue';

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({ t: (key: string) => key }),
}));

const INFO = { os: { platform: 'linux', distro: 'Debian GNU/Linux', release: '12', uptime: 3600, timezone: 'CET' } } as ISystemInfo;

const values = (props: InstanceType<typeof AboutApplication>['$props']): Record<string, unknown> =>
	Object.fromEntries(
		(mount(AboutApplication, { props }).findComponent(KvGrid).props('items') as { label: string; value: unknown }[]).map((item) => [
			item.label.replace('systemModule.systemInfo.', ''),
			item.value,
		])
	);

describe('AboutApplication', () => {
	it('shows the version and the system it runs on', () => {
		expect(values({ systemInfo: INFO, configPath: '/etc/config.yaml' })).toMatchObject({
			version: expect.stringMatching(/\d+\.\d+\.\d+/),
			os: 'Debian GNU/Linux 12',
			uptime: '01:00:00',
			configPath: '/etc/config.yaml',
		});
	});

	it('knows the version without the system information', () => {
		expect(values({ systemInfo: null })).toMatchObject({ version: expect.stringMatching(/\d+/), os: '', configPath: null });
	});

	it('links where to follow the project, each opening in a new tab', () => {
		const links = mount(AboutApplication, { props: { systemInfo: null } }).findAll('a');

		expect(links.map((link) => link.attributes('href'))).toEqual([
			'https://github.com/fastybird',
			'https://x.com/fastybird',
			'https://discord.gg/HPRJ2GzK',
			'https://www.facebook.com/fastybird',
		]);
		expect(links.every((link) => link.attributes('target') === '_blank' && link.attributes('rel') === 'noopener noreferrer')).toBe(true);
	});
});
