import { describe, expect, it } from 'vitest';

import { CONFIG_MODULE_ICON, configModuleIcon, configPluginFamily } from './config-families';

describe('configPluginFamily', () => {
	it.each([
		['devices-shelly-ng-plugin', 'devices'],
		['devices-homekit', 'devices'],
		['simulator-plugin', 'devices'],
		['buddy-claude-plugin', 'buddy'],
		['notifications-slack-plugin', 'notifications'],
		['influx-v2-plugin', 'storage'],
		['logger-rotating-file-plugin', 'storage'],
		['memory-storage-plugin', 'storage'],
		['remote-access-tailscale-plugin', 'remoteAccess'],
		['weather-open-meteo-plugin', 'weather'],
		['pages-tiles-plugin', 'other'],
	])('puts %s among %s', (type, family) => {
		expect(configPluginFamily(type).id).toBe(family);
	});

	it('matches a whole type only as a whole', () => {
		expect(configPluginFamily('simulator-plugin-extra').id).toBe('other');
	});
});

describe('configModuleIcon', () => {
	it('gives a module its own icon, and any other one the common icon', () => {
		expect(configModuleIcon('mdns-module')).not.toBe(CONFIG_MODULE_ICON);
		expect(configModuleIcon('someone-elses-module')).toBe(CONFIG_MODULE_ICON);
	});
});
