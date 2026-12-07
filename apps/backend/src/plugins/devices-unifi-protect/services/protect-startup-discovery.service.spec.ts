import { ConfigService as NestConfigService } from '@nestjs/config';

import { createFakeDiscoveryEnvironment } from '../../../../test/support/fake-udp-socket';
import { ExtensionLoggerService } from '../../../common/logger/extension-logger.service';
import { ConfigService } from '../../../modules/config/services/config.service';

import { ProtectDiscoveryProbeService, ProtectProbeResult } from './protect-discovery-probe.service';
import {
	PROTECT_STARTUP_DISCOVERY_DELAY_MS,
	ProtectDiscoveryFailureReason,
	ProtectDiscoveryStatus,
} from './protect-discovery.constants';
import { ProtectDiscoveryScan, ProtectDiscoveryService } from './protect-discovery.service';
import {
	ProtectStartupDiscoveryOptions,
	ProtectStartupDiscoveryService,
	createProtectStartupDiscoveryOptions,
} from './protect-startup-discovery.service';

const LOGGER_METHODS = ['log', 'warn', 'debug', 'error', 'verbose'] as const;

const emptyScan = (overrides: Partial<ProtectDiscoveryScan> = {}): ProtectDiscoveryScan => ({
	status: ProtectDiscoveryStatus.COMPLETED,
	failureReason: null,
	warnings: [],
	startedAt: null,
	finishedAt: null,
	interfaces: [],
	consoles: [],
	otherUnifiDevices: 0,
	...overrides,
});

const EN0 = {
	en0: [
		{
			address: '192.168.1.20',
			netmask: '255.255.255.0',
			family: 'IPv4',
			internal: false,
			mac: '00:00:00:00:00:00',
			cidr: null,
		},
	],
} as NodeJS.Dict<import('os').NetworkInterfaceInfo[]>;

describe('ProtectStartupDiscoveryService', () => {
	let logged: Array<{ method: string; text: string }>;

	const text = (method?: string): string =>
		logged
			.filter((entry) => method === undefined || entry.method === method)
			.map((entry) => entry.text)
			.join('\n');

	beforeEach(() => {
		jest.useFakeTimers();
		logged = [];

		for (const method of LOGGER_METHODS) {
			jest.spyOn(ExtensionLoggerService.prototype, method).mockImplementation((...args: unknown[]) => {
				logged.push({ method, text: args.map(String).join(' ') });
			});
		}
	});

	afterEach(() => {
		jest.useRealTimers();
		jest.restoreAllMocks();
	});

	describe('createProtectStartupDiscoveryOptions', () => {
		it.each([
			[{}, true],
			[{ NODE_ENV: 'production' }, true],
			[{ NODE_ENV: 'test' }, false],
			[{ FB_CLI: 'on' }, false],
		])('enables the startup scan for %j: %s', (env: Record<string, string>, enabled: boolean) => {
			const nestConfig = { get: (key: string) => env[key] } as unknown as NestConfigService;

			expect(createProtectStartupDiscoveryOptions(nestConfig)).toEqual({
				enabled,
				delayMs: PROTECT_STARTUP_DISCOVERY_DELAY_MS,
			});
		});
	});

	describe('with a mocked discovery service', () => {
		const options: ProtectStartupDiscoveryOptions = { enabled: true, delayMs: PROTECT_STARTUP_DISCOVERY_DELAY_MS };
		let discovery: { scan: jest.Mock; hasUsableInterface: jest.Mock; onModuleDestroy: jest.Mock };
		let config: { getModuleConfig: jest.Mock };
		let service: ProtectStartupDiscoveryService;

		const create = (opts: ProtectStartupDiscoveryOptions = options): void => {
			service = new ProtectStartupDiscoveryService(
				opts,
				discovery as unknown as ProtectDiscoveryService,
				config as unknown as ConfigService,
			);
		};

		beforeEach(() => {
			discovery = {
				scan: jest.fn(() => Promise.resolve(emptyScan())),
				hasUsableInterface: jest.fn(() => true),
				onModuleDestroy: jest.fn(),
			};
			config = { getModuleConfig: jest.fn(() => ({ onboardingCompleted: false })) };
			create();
		});

		afterEach(() => {
			service.onModuleDestroy();
		});

		it('runs one scan after the delay while onboarding is pending', async () => {
			service.onApplicationBootstrap();

			await jest.advanceTimersByTimeAsync(options.delayMs - 1);
			expect(discovery.scan).not.toHaveBeenCalled();

			await jest.advanceTimersByTimeAsync(1);
			expect(discovery.scan).toHaveBeenCalledTimes(1);

			await jest.advanceTimersByTimeAsync(60_000);
			expect(discovery.scan).toHaveBeenCalledTimes(1);
		});

		it('schedules nothing on a second bootstrap while a timer is pending', async () => {
			service.onApplicationBootstrap();
			service.onApplicationBootstrap();

			expect(jest.getTimerCount()).toBe(1);

			await jest.advanceTimersByTimeAsync(options.delayMs);
			expect(discovery.scan).toHaveBeenCalledTimes(1);
		});

		it('does not make startup wait for the scan', () => {
			discovery.scan.mockReturnValue(new Promise(() => undefined));

			expect(service.onApplicationBootstrap()).toBeUndefined();
		});

		it('does not scan once onboarding is completed', async () => {
			config.getModuleConfig.mockReturnValue({ onboardingCompleted: true });

			service.onApplicationBootstrap();

			expect(jest.getTimerCount()).toBe(0);

			await jest.advanceTimersByTimeAsync(options.delayMs);
			expect(discovery.scan).not.toHaveBeenCalled();
		});

		it('does not scan when the onboarding state cannot be read', async () => {
			config.getModuleConfig.mockImplementation(() => {
				throw new Error('/var/lib/fb 192.168.1.5');
			});

			expect(() => service.onApplicationBootstrap()).not.toThrow();
			expect(jest.getTimerCount()).toBe(0);

			await jest.advanceTimersByTimeAsync(options.delayMs);
			expect(discovery.scan).not.toHaveBeenCalled();
			expect(text('warn')).toContain('Error');
			expect(text()).not.toContain('192.168');
			expect(text()).not.toContain('/var/lib');
		});

		it('does not read the config or scan when disabled', async () => {
			create({ enabled: false, delayMs: options.delayMs });

			service.onApplicationBootstrap();

			expect(config.getModuleConfig).not.toHaveBeenCalled();
			expect(jest.getTimerCount()).toBe(0);

			await jest.advanceTimersByTimeAsync(options.delayMs);
			expect(discovery.scan).not.toHaveBeenCalled();
		});

		it('does not scan without a usable interface', async () => {
			discovery.hasUsableInterface.mockReturnValue(false);

			service.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(discovery.scan).not.toHaveBeenCalled();
		});

		it('logs a completed scan by its console count only', async () => {
			discovery.scan.mockResolvedValue(
				emptyScan({
					consoles: [
						{
							host: '192.168.1.10',
							hostname: 'Dream-Machine-Pro',
							mac: 'aa:bb:cc:00:00:01',
							model: 'UNVR',
							addresses: ['192.168.1.10'],
						} as ProtectDiscoveryScan['consoles'][number],
					],
				}),
			);

			service.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(text('log')).toContain('completed: 1 console(s)');

			for (const value of ['192.168.1.10', 'Dream-Machine-Pro', 'aa:bb:cc:00:00:01', 'UNVR']) {
				expect(text()).not.toContain(value);
			}
		});

		it('logs a failed scan by its reason only', async () => {
			discovery.scan.mockResolvedValue(
				emptyScan({
					status: ProtectDiscoveryStatus.FAILED,
					failureReason: ProtectDiscoveryFailureReason.ALL_INTERFACES_FAILED,
				}),
			);

			service.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(text('warn')).toContain('all_interfaces_failed');
		});

		it('logs an unexpected rejection by its error class only', async () => {
			discovery.scan.mockRejectedValue(new TypeError('10.0.0.1'));

			service.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(text('warn')).toContain('TypeError');
			expect(text()).not.toContain('10.0.0.1');
		});

		it('logs a throwing interface check by its error class only', async () => {
			discovery.hasUsableInterface.mockImplementation(() => {
				throw new RangeError('en0 192.168.1.20');
			});

			service.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(discovery.scan).not.toHaveBeenCalled();
			expect(text('warn')).toContain('RangeError');
			expect(text()).not.toContain('192.168');
		});

		it('cancels the pending scan on shutdown', async () => {
			service.onApplicationBootstrap();
			service.onModuleDestroy();

			expect(jest.getTimerCount()).toBe(0);

			await jest.advanceTimersByTimeAsync(options.delayMs);
			expect(discovery.scan).not.toHaveBeenCalled();
		});
	});

	describe('with the real discovery service and the fake network', () => {
		const options: ProtectStartupDiscoveryOptions = { enabled: true, delayMs: PROTECT_STARTUP_DISCOVERY_DELAY_MS };
		const config = { getModuleConfig: jest.fn(() => ({ onboardingCompleted: false })) };
		let discovery: ProtectDiscoveryService;
		let startup: ProtectStartupDiscoveryService;
		let sockets: ReturnType<typeof createFakeDiscoveryEnvironment>['sockets'];

		const setup = (interfaces: NodeJS.Dict<import('os').NetworkInterfaceInfo[]>): void => {
			const fake = createFakeDiscoveryEnvironment({ interfaces });
			const probe = {
				probe: jest.fn(
					(target: { host: string; port: number }) =>
						Promise.resolve({ host: target.host }) as Promise<ProtectProbeResult>,
				),
			};

			sockets = fake.sockets;
			discovery = new ProtectDiscoveryService(fake.env, probe as unknown as ProtectDiscoveryProbeService);
			startup = new ProtectStartupDiscoveryService(options, discovery, config as unknown as ConfigService);
		};

		afterEach(() => {
			startup.onModuleDestroy();
			discovery.onModuleDestroy();
		});

		it('leaves the cached discovery idle when no interface is usable', async () => {
			setup({});

			startup.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(discovery.getLastScan().status).toBe('idle');
			expect(sockets).toHaveLength(0);
		});

		it('settles the startup scan as failed on shutdown and logs nothing for it', async () => {
			setup(EN0);

			startup.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(discovery.getLastScan().status).toBe('scanning');

			const before = logged.length;

			startup.onModuleDestroy();
			discovery.onModuleDestroy();
			await jest.advanceTimersByTimeAsync(0);

			expect(discovery.getLastScan().status).toBe('failed');
			expect(sockets.every((socket) => socket.closed)).toBe(true);
			expect(jest.getTimerCount()).toBe(0);
			expect(
				logged
					.slice(before)
					.filter((entry) => entry.text.includes('startup discovery'))
					.map((entry) => entry.text),
			).toEqual([]);
		});

		it('shares the running startup scan with a manual scan', async () => {
			setup(EN0);

			const spy = jest.spyOn(discovery, 'scan');

			startup.onApplicationBootstrap();
			await jest.advanceTimersByTimeAsync(options.delayMs);

			expect(discovery.scan()).toBe(spy.mock.results[0].value);
			expect(sockets).toHaveLength(1);
		});
	});
});
