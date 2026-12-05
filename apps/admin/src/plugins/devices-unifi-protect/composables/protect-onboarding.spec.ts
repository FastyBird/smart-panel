import { describe, expect, it, vi } from 'vitest';

import { DevicesUnifiProtectPluginDiscoveryStatus, DevicesUnifiProtectPluginProbeProtect } from '../../../openapi.constants';
import { ProtectApiException, ProtectTimeoutException } from '../devices-unifi-protect.exceptions';
import type { IProtectDiscoveredConsole, IProtectDiscovery } from '../store/protect.types';

import { findProtectOnboardingConsole, suggestProtectInOnboarding } from './protect-onboarding';

const consoleOf = (protect: DevicesUnifiProtectPluginProbeProtect, overrides: Partial<IProtectDiscoveredConsole> = {}): IProtectDiscoveredConsole =>
	({
		mac: 'aa:bb:cc:dd:ee:ff',
		host: '192.168.1.10',
		addresses: ['192.168.1.10'],
		hostname: 'secret-name',
		model: 'UDM-Pro',
		firmware: '4.0.1',
		probe: { host: '192.168.1.10', port: 443, status: 'console', protect, name: 'Secret Console', mac: 'aa:bb:cc:dd:ee:ff', preferredHost: null },
		...overrides,
	}) as unknown as IProtectDiscovery['consoles'][number];

const discoveryOf = (consoles: IProtectDiscoveredConsole[], status = DevicesUnifiProtectPluginDiscoveryStatus.completed): IProtectDiscovery =>
	({ status, warnings: [], interfaces: [], consoles, otherUnifiDevices: 0 }) as unknown as IProtectDiscovery;

const present = DevicesUnifiProtectPluginProbeProtect.present;

describe('protect onboarding suggestion', () => {
	it('suggests the console that reports protect, with its preferred host', async () => {
		const withPreferred = consoleOf(present);
		withPreferred.probe = { ...withPreferred.probe, preferredHost: 'preferred.example' };

		await expect(suggestProtectInOnboarding(() => Promise.resolve(discoveryOf([withPreferred])))).resolves.toEqual({
			reasonKey: 'devicesUnifiProtectPlugin.onboarding.consoleFound',
			reasonParams: { host: 'preferred.example' },
		});

		await expect(suggestProtectInOnboarding(() => Promise.resolve(discoveryOf([consoleOf(present)])))).resolves.toEqual({
			reasonKey: 'devicesUnifiProtectPlugin.onboarding.consoleFound',
			reasonParams: { host: '192.168.1.10' },
		});
	});

	it.each([
		['absent', DevicesUnifiProtectPluginProbeProtect.absent],
		['unknown', DevicesUnifiProtectPluginProbeProtect.unknown],
	])('suggests nothing for a %s probe', async (_name, protect) => {
		await expect(suggestProtectInOnboarding(() => Promise.resolve(discoveryOf([consoleOf(protect)])))).resolves.toBeNull();
	});

	it('suggests nothing for an unknown probe on a non-console', async () => {
		const notConsole = consoleOf(DevicesUnifiProtectPluginProbeProtect.unknown);
		notConsole.probe = { ...notConsole.probe, status: 'not_console' } as unknown as IProtectDiscoveredConsole['probe'];

		await expect(suggestProtectInOnboarding(() => Promise.resolve(discoveryOf([notConsole])))).resolves.toBeNull();
	});

	it('suggests nothing for an empty list', async () => {
		await expect(suggestProtectInOnboarding(() => Promise.resolve(discoveryOf([])))).resolves.toBeNull();
	});

	it.each([
		DevicesUnifiProtectPluginDiscoveryStatus.idle,
		DevicesUnifiProtectPluginDiscoveryStatus.scanning,
		DevicesUnifiProtectPluginDiscoveryStatus.failed,
	])('suggests nothing unless the discovery completed (%s)', async (status) => {
		await expect(suggestProtectInOnboarding(() => Promise.resolve(discoveryOf([consoleOf(present)], status)))).resolves.toBeNull();
		expect(findProtectOnboardingConsole(discoveryOf([consoleOf(present)], status))).toBeNull();
	});

	it('names only the first qualifying console', async () => {
		const first = consoleOf(present, { host: '10.0.0.1' });
		first.probe = { ...first.probe, preferredHost: null };
		const second = consoleOf(present, { host: '10.0.0.2' });

		const result = await suggestProtectInOnboarding(() =>
			Promise.resolve(discoveryOf([consoleOf(DevicesUnifiProtectPluginProbeProtect.absent), first, second]))
		);

		expect(result?.reasonParams).toEqual({ host: '10.0.0.1' });
	});

	it.each([[new ProtectApiException('boom', 500)], [new ProtectTimeoutException('slow')], [new Error('network')]])(
		'suggests nothing when the read fails',
		async (error) => {
			await expect(suggestProtectInOnboarding(() => Promise.reject(error))).resolves.toBeNull();
		}
	);

	it('exposes no name, model, mac or firmware', async () => {
		const result = await suggestProtectInOnboarding(() => Promise.resolve(discoveryOf([consoleOf(present)])));
		const json = JSON.stringify(result);

		for (const leaked of ['Secret Console', 'secret-name', 'UDM-Pro', 'aa:bb:cc:dd:ee:ff', '4.0.1']) {
			expect(json).not.toContain(leaked);
		}
	});

	it('does not call peek more than once', async () => {
		const peek = vi.fn().mockResolvedValue(discoveryOf([]));

		await suggestProtectInOnboarding(peek);

		expect(peek).toHaveBeenCalledTimes(1);
	});
});
