import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError, DEVICE_OPERATION_REQUEST_TIMEOUT_MS } from '../../../common';
import { type IWizardBannerControl, type IWizardFormControl } from '../../../modules/devices';
import { DevicesModuleDeviceCategory, DevicesWledPluginAdoptDeviceCategory } from '../../../openapi.constants';
import { DEVICES_WLED_PLUGIN_PREFIX } from '../devices-wled.constants';
import { DevicesWledApiException } from '../devices-wled.exceptions';

import { useDevicesWizard } from './useDevicesWizard';

const backendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
};

const flashMessage = { error: vi.fn(), info: vi.fn(), success: vi.fn(), warning: vi.fn() };
const devicesStore = { fetch: vi.fn() };

vi.mock('vue-i18n', () => ({
	createI18n: () => ({
		global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => undefined },
	}),
	useI18n: () => ({ t: (key: string) => key }),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');
	return {
		...actual,
		injectStoresManager: () => ({ getStore: vi.fn(() => devicesStore) }),
		useBackend: () => ({ client: backendClient }),
		useFlashMessage: () => flashMessage,
		useLogger: () => ({ error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }),
	};
});

const inventory = {
	mdnsEnabled: true,
	discoveryRunning: true,
	devices: [
		{
			host: '192.168.1.100',
			name: 'Living room strip',
			mac: 'AA:BB:CC:DD:EE:FF',
			port: 80,
			adoptedDeviceId: null,
		},
	],
};

describe('useDevicesWizard', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		devicesStore.fetch.mockResolvedValue([]);
		backendClient.GET.mockResolvedValue({ data: { data: inventory }, response: { status: 200 } });
	});

	afterEach(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
	});

	it('maps discovered and already adopted WLED devices to shared rows', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [
						...inventory.devices,
						{
							...inventory.devices[0],
							host: '192.168.1.101',
							mac: '11:22:33:44:55:66',
							adoptedDeviceId: 'device-1',
						},
					],
				},
			},
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();

		await adapter.start();

		expect(adapter.rows.value).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ key: 'mac:aabbccddeeff', status: 'ready', adoptable: true }),
				expect.objectContaining({ status: 'already_registered', adoptable: true, willUpdate: true }),
			])
		);
		await adapter.dispose?.();
	});

	it('keeps manual probing available when mDNS is disabled', async () => {
		backendClient.GET.mockResolvedValue({ data: { data: { ...inventory, mdnsEnabled: false, devices: [] } }, response: { status: 200 } });
		backendClient.POST.mockResolvedValue({
			data: { data: inventory.devices[0] },
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();

		expect((adapter.controls.value[0] as IWizardBannerControl).id).toBe('mdns-disabled');
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;
		await form.handler({ host: '192.168.1.100' });

		expect(backendClient.POST).toHaveBeenCalledWith(`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/probe`, {
			body: { data: { host: '192.168.1.100' } },
			requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS,
		});
		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ label: 'Living room strip', adoptable: true }));
		await adapter.dispose?.();
	});

	it('keeps cache clearing available when mDNS is disabled', async () => {
		backendClient.GET.mockResolvedValue({
			data: { data: { ...inventory, mdnsEnabled: false } },
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory, mdnsEnabled: false, discoveryRunning: false, devices: [] } },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const action = adapter.controls.value.find((control) => control.type === 'action');
		if (action?.type !== 'action') throw new Error('Rescan action not found');

		expect(action.disabled).toBe(false);
		await action.handler();

		expect(backendClient.POST).toHaveBeenCalledWith(`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/rescan`, {
			requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS,
		});
		expect(adapter.rows.value).toHaveLength(0);
		await adapter.dispose?.();
	});

	it('adopts selected devices in one mapper-backed batch and refreshes the device store', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: [{ host: '192.168.1.100', name: 'Renamed strip', status: 'created', error: null }] },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();

		const results = await adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Renamed strip', category: DevicesModuleDeviceCategory.lighting }]);

		expect(backendClient.POST).toHaveBeenCalledWith(`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/adopt`, {
			body: {
				data: {
					devices: [
						{
							host: '192.168.1.100',
							name: 'Renamed strip',
							category: DevicesWledPluginAdoptDeviceCategory.lighting,
						},
					],
				},
			},
			requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS,
		});
		expect(results[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff', status: 'created' }));
		expect(devicesStore.fetch).toHaveBeenCalledTimes(1);
		await adapter.dispose?.();
	});

	it('refreshes the device store after updating an adopted device', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: [{ host: '192.168.1.100', name: 'Renamed strip', status: 'updated', error: null }] },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();

		const results = await adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Renamed strip', category: DevicesModuleDeviceCategory.lighting }]);

		expect(results[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff', status: 'updated' }));
		expect(devicesStore.fetch).toHaveBeenCalledTimes(1);
		await adapter.dispose?.();
	});

	it('includes a discovered non-default port in the adoption host', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], port: 8080 }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: [{ host: '192.168.1.100:8080', name: 'Strip', status: 'created', error: null }] },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();

		const results = await adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }]);

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/adopt`,
			expect.objectContaining({
				body: expect.objectContaining({
					data: expect.objectContaining({
						devices: [expect.objectContaining({ host: '192.168.1.100:8080' })],
					}),
				}),
			})
		);
		expect(results[0].key).toBe('mac:aabbccddeeff');
		await adapter.dispose?.();
	});

	it('does not append the port twice after a manual probe', async () => {
		backendClient.GET.mockResolvedValue({
			data: { data: { ...inventory, mdnsEnabled: false, devices: [] } },
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValueOnce({
			data: { data: { ...inventory.devices[0], host: '192.168.1.100:8080', port: 8080 } },
			response: { status: 201 },
		}).mockResolvedValueOnce({
			data: { data: [{ host: '192.168.1.100:8080', name: 'Strip', status: 'created', error: null }] },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;
		await form.handler({ host: '192.168.1.100:8080' });

		await adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }]);

		expect(backendClient.POST).toHaveBeenLastCalledWith(
			`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/adopt`,
			expect.objectContaining({
				body: expect.objectContaining({
					data: expect.objectContaining({
						devices: [expect.objectContaining({ host: '192.168.1.100:8080' })],
					}),
				}),
			})
		);
		await adapter.dispose?.();
	});

	it('replaces a MAC-less discovery row with a manual probe at the same normalized endpoint', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], host: 'wled.local', port: 8080, mac: null }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory.devices[0], host: 'wled.local:8080', port: 8080 } },
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;

		await form.handler({ host: 'wled.local:8080' });

		expect(adapter.rows.value).toHaveLength(1);
		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff' }));
		await adapter.dispose?.();
	});

	it('replaces a MAC-less default-port discovery row with an explicit port 80 probe', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], host: 'wled.local', port: 80, mac: null }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory.devices[0], host: 'wled.local:80', port: 80 } },
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;

		await form.handler({ host: 'wled.local:80' });

		expect(adapter.rows.value).toHaveLength(1);
		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff' }));
		await adapter.dispose?.();
	});

	it('replaces a MAC-less discovery row when the manual hostname differs only by case', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], host: 'WLED.local', port: 80, mac: null }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory.devices[0], host: 'wled.local', port: 80 } },
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;

		await form.handler({ host: 'wled.local' });

		expect(adapter.rows.value).toHaveLength(1);
		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff' }));
		await adapter.dispose?.();
	});

	it('replaces a DNS discovery row when the manual hostname has a terminal root dot', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], host: 'wled.local', port: 80, mac: null }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory.devices[0], host: 'wled.local.', port: 80 } },
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;

		await form.handler({ host: 'wled.local.' });

		expect(adapter.rows.value).toHaveLength(1);
		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff' }));
		await adapter.dispose?.();
	});

	it('uses fresh adopted inventory state instead of a stale manual probe overlay', async () => {
		backendClient.GET.mockResolvedValueOnce({
			data: { data: { ...inventory, devices: [] } },
			response: { status: 200 },
		}).mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], name: 'Administrator name', adoptedDeviceId: 'device-1' }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory.devices[0], name: 'Stale probed name' } },
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;
		await form.handler({ host: '192.168.1.100' });

		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ label: 'Stale probed name', status: 'ready' }));

		await vi.advanceTimersByTimeAsync(2_000);

		expect(adapter.rows.value).toHaveLength(1);
		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ label: 'Administrator name', status: 'already_registered', willUpdate: true }));
		await adapter.dispose?.();
	});

	it('adopts a moved controller through its freshly probed endpoint while retaining adoption metadata', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [
						{
							...inventory.devices[0],
							name: 'Administrator name',
							adoptedDeviceId: 'device-1',
						},
					],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValueOnce({
			data: {
				data: {
					...inventory.devices[0],
					host: '192.168.1.200',
					name: 'Probed name',
					adoptedDeviceId: null,
				},
			},
			response: { status: 201 },
		}).mockResolvedValueOnce({
			data: {
				data: [{ host: '192.168.1.200', name: 'Administrator name', status: 'updated', error: null }],
			},
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;

		await form.handler({ host: '192.168.1.200' });

		expect(adapter.rows.value).toEqual([
			expect.objectContaining({
				key: 'mac:aabbccddeeff',
				label: 'Administrator name',
				status: 'already_registered',
				willUpdate: true,
				cells: { host: { render: 'code', value: '192.168.1.200' } },
			}),
		]);

		await adapter.adopt([
			{
				key: 'mac:aabbccddeeff',
				name: 'Administrator name',
				category: DevicesModuleDeviceCategory.lighting,
			},
		]);

		expect(backendClient.POST).toHaveBeenLastCalledWith(`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/adopt`, {
			body: {
				data: {
					devices: [
						{
							host: '192.168.1.200',
							name: 'Administrator name',
							category: DevicesWledPluginAdoptDeviceCategory.lighting,
						},
					],
				},
			},
			requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS,
		});
		await adapter.dispose?.();
	});

	it('keeps a manual probe when an adopted endpoint reports a contradictory MAC', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [
						{
							...inventory.devices[0],
							name: 'Cached controller',
							mac: 'AA:BB:CC:DD:EE:FF',
							adoptedDeviceId: 'device-1',
						},
					],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: {
				data: {
					...inventory.devices[0],
					name: 'Live replacement',
					mac: '11:22:33:44:55:66',
					adoptedDeviceId: null,
				},
			},
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;

		await form.handler({ host: '192.168.1.100' });

		expect(adapter.rows.value).toHaveLength(2);
		expect(adapter.rows.value).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ label: 'Live replacement', status: 'ready', key: 'mac:112233445566' }),
				expect.objectContaining({ label: 'Cached controller', status: 'already_registered', key: 'mac:aabbccddeeff' }),
			])
		);
		await adapter.dispose?.();
	});

	it('replaces a MAC-less IPv6 discovery row when the manual probe uses an equivalent expanded address', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], host: '2001:db8::1', port: 80, mac: null }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory.devices[0], host: '[2001:0db8::1]', port: 80 } },
			response: { status: 201 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;

		await form.handler({ host: '[2001:0db8::1]' });

		expect(adapter.rows.value).toHaveLength(1);
		expect(adapter.rows.value[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff' }));
		await adapter.dispose?.();
	});

	it.each(['192.168.1.100:80', 'wled.local:80', '[fe80::1234]:80'])('preserves an explicit default port from a manual probe: %s', async (host) => {
		backendClient.GET.mockResolvedValue({
			data: { data: { ...inventory, mdnsEnabled: false, devices: [] } },
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValueOnce({
			data: { data: { ...inventory.devices[0], host, port: 80 } },
			response: { status: 201 },
		}).mockResolvedValueOnce({
			data: { data: [{ host, name: 'Strip', status: 'created', error: null }] },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();
		const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;
		await form.handler({ host });

		await adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }]);

		expect(backendClient.POST).toHaveBeenLastCalledWith(
			`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/adopt`,
			expect.objectContaining({
				body: expect.objectContaining({
					data: expect.objectContaining({
						devices: [expect.objectContaining({ host })],
					}),
				}),
			})
		);
		await adapter.dispose?.();
	});

	it('brackets an IPv6 discovery host on the default port', async () => {
		backendClient.GET.mockResolvedValue({
			data: {
				data: {
					...inventory,
					devices: [{ ...inventory.devices[0], host: 'fe80::1234', port: 80 }],
				},
			},
			response: { status: 200 },
		});
		backendClient.POST.mockResolvedValue({
			data: { data: [{ host: '[fe80::1234]', name: 'Strip', status: 'created', error: null }] },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();

		await adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }]);

		expect(backendClient.POST).toHaveBeenCalledWith(
			`/plugins/${DEVICES_WLED_PLUGIN_PREFIX}/discovery/adopt`,
			expect.objectContaining({
				body: expect.objectContaining({
					data: expect.objectContaining({
						devices: [expect.objectContaining({ host: '[fe80::1234]' })],
					}),
				}),
			})
		);
		await adapter.dispose?.();
	});

	it('stops polling when disposed', async () => {
		const adapter = useDevicesWizard();
		await adapter.start();
		await adapter.dispose?.();
		await vi.advanceTimersByTimeAsync(4_000);

		expect(backendClient.GET).toHaveBeenCalledTimes(1);
	});

	it('serializes repeated rescan actions', async () => {
		let resolveRescan: ((value: unknown) => void) | undefined;
		backendClient.POST.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveRescan = resolve;
				})
		);
		const adapter = useDevicesWizard();
		await adapter.start();
		const action = adapter.controls.value.find((control) => control.type === 'action');
		if (action?.type !== 'action') throw new Error('Rescan action not found');

		const rescans = [action.handler(), action.handler()];
		resolveRescan?.({ data: { data: inventory }, response: { status: 200 } });
		await Promise.all(rescans);

		expect(backendClient.POST).toHaveBeenCalledTimes(1);
		await adapter.dispose?.();
	});

	it('ignores an in-flight poll response that predates a completed rescan', async () => {
		let resolvePoll: ((value: unknown) => void) | undefined;
		backendClient.GET.mockResolvedValueOnce({
			data: { data: inventory },
			response: { status: 200 },
		}).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolvePoll = resolve;
				})
		);
		backendClient.POST.mockResolvedValue({
			data: { data: { ...inventory, devices: [] } },
			response: { status: 200 },
		});
		const adapter = useDevicesWizard();
		await adapter.start();

		vi.advanceTimersByTime(2_000);
		await Promise.resolve();
		expect(backendClient.GET).toHaveBeenCalledTimes(2);
		const action = adapter.controls.value.find((control) => control.type === 'action');
		if (action?.type !== 'action') throw new Error('Rescan action not found');
		await action.handler();
		expect(adapter.rows.value).toHaveLength(0);

		resolvePoll?.({ data: { data: inventory }, response: { status: 200 } });
		await Promise.resolve();
		await Promise.resolve();

		expect(adapter.rows.value).toHaveLength(0);
		await adapter.dispose?.();
	});

	it('clears the busy state when adoption transport fails', async () => {
		const adapter = useDevicesWizard();
		await adapter.start();
		backendClient.POST.mockRejectedValueOnce(new Error('Connection dropped'));

		await expect(adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }])).rejects.toThrow(
			'Connection dropped'
		);
		expect(adapter.busy.value).toBe(false);
		await adapter.dispose?.();
	});

	it('returns successful adoption results when the device-store refresh fails', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: [{ host: '192.168.1.100', name: 'Strip', status: 'created', error: null }] },
			response: { status: 200 },
		});
		devicesStore.fetch.mockRejectedValueOnce(new Error('Refresh failed'));
		const adapter = useDevicesWizard();
		await adapter.start();

		const results = await adapter.adopt([{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }]);

		expect(results[0]).toEqual(expect.objectContaining({ key: 'mac:aabbccddeeff', status: 'created' }));
		expect(adapter.busy.value).toBe(false);
		await adapter.dispose?.();
	});

	describe('when a WLED request times out', () => {
		const timeoutMessage = 'application.messages.requestTimedOut';
		const timeout = (): ApiRequestTimeoutError => new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS);

		it.each(['discovery', 'rescan', 'probe', 'adopt'])('shows the translated timeout message when the WLED %s request times out', async (step) => {
			const adapter = useDevicesWizard();
			let thrown: unknown;

			if (step === 'discovery') {
				backendClient.GET.mockRejectedValueOnce(timeout());
				thrown = await adapter.start().catch((error: unknown) => error);
			} else {
				await adapter.start();
				backendClient.POST.mockRejectedValueOnce(timeout());

				if (step === 'rescan') {
					const action = adapter.controls.value.find((control) => control.type === 'action');
					if (action?.type !== 'action') throw new Error('Rescan action not found');
					thrown = await Promise.resolve(action.handler()).catch((error: unknown) => error);
				} else if (step === 'probe') {
					const form = adapter.controls.value.find((control) => control.type === 'form') as IWizardFormControl;
					thrown = await Promise.resolve(form.handler({ host: '192.168.1.100' })).catch((error: unknown) => error);
				} else {
					thrown = await adapter
						.adopt([{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }])
						.catch((error: unknown) => error);
				}
			}

			expect(flashMessage.error).toHaveBeenCalledWith(timeoutMessage);
			if (step === 'discovery') {
				expect(thrown).toBeInstanceOf(ApiRequestTimeoutError);
			} else {
				expect(thrown).toBeInstanceOf(DevicesWledApiException);
				expect((thrown as DevicesWledApiException).message).toBe(timeoutMessage);
			}
			await adapter.dispose?.();
		});
	});

	describe('when an adoption answer arrives after its session ended', () => {
		const deferred = () => {
			let resolve!: (value: unknown) => void;
			let reject!: (reason: unknown) => void;
			const promise = new Promise<unknown>((res, rej) => {
				resolve = res;
				reject = rej;
			});

			return { promise, resolve, reject };
		};

		const selection = [{ key: 'mac:aabbccddeeff', name: 'Strip', category: DevicesModuleDeviceCategory.lighting }];
		const created = {
			data: { data: [{ host: '192.168.1.100', name: 'Strip', status: 'created', error: null }] },
			response: { status: 200 },
		};

		const endSession = async (adapter: ReturnType<typeof useDevicesWizard>, how: string): Promise<void> => {
			if (how === 'closed') {
				await adapter.dispose?.();
				return;
			}

			backendClient.POST.mockResolvedValueOnce({ data: { data: inventory }, response: { status: 200 } });
			await adapter.restart?.();
		};

		it.each([
			['closed', 'success'],
			['closed', 'error answer'],
			['closed', 'timeout'],
			['rescanned', 'success'],
			['rescanned', 'error answer'],
			['rescanned', 'timeout'],
		])('ignores it for a %s wizard (%s)', async (how, answer) => {
			const request = deferred();
			const adapter = useDevicesWizard();
			await adapter.start();
			backendClient.POST.mockReturnValueOnce(request.promise);

			const adopting = adapter.adopt(selection);
			await endSession(adapter, how);
			const busy = adapter.busy.value;

			if (answer === 'success') {
				request.resolve(created);
			} else if (answer === 'error answer') {
				request.resolve({ error: { error: { message: 'Device offline' } }, response: { status: 422 } });
			} else {
				request.reject(new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS));
			}

			await expect(adopting).resolves.toEqual([]);
			expect(adapter.results.value).toEqual([]);
			expect(adapter.busy.value).toBe(busy);
			expect(devicesStore.fetch).not.toHaveBeenCalled();
			expect(flashMessage.error).not.toHaveBeenCalled();
			await adapter.dispose?.();
		});

		it('leaves a running rescan busy when the device-store refresh of the old session finishes', async () => {
			const refresh = deferred();
			const rescan = deferred();
			const adapter = useDevicesWizard();
			await adapter.start();
			devicesStore.fetch.mockReturnValueOnce(refresh.promise);
			backendClient.POST.mockResolvedValueOnce(created).mockReturnValueOnce(rescan.promise);

			const adopting = adapter.adopt(selection);
			await vi.waitFor(() => expect(devicesStore.fetch).toHaveBeenCalledTimes(1));
			const rescanning = adapter.restart?.();
			refresh.resolve([]);

			await expect(adopting).resolves.toEqual([]);
			expect(adapter.busy.value).toBe(true);

			rescan.resolve({ data: { data: inventory }, response: { status: 200 } });
			await rescanning;
			expect(adapter.busy.value).toBe(false);
			expect(adapter.results.value).toEqual([]);
			await adapter.dispose?.();
		});

		it('still handles an answer of the current session when a discovery poll ran meanwhile', async () => {
			const request = deferred();
			const adapter = useDevicesWizard();
			await adapter.start();
			backendClient.POST.mockReturnValueOnce(request.promise);

			const adopting = adapter.adopt(selection);
			await vi.advanceTimersByTimeAsync(2_000);
			expect(backendClient.GET).toHaveBeenCalledTimes(2);
			request.resolve(created);

			await expect(adopting).resolves.toEqual([expect.objectContaining({ key: 'mac:aabbccddeeff', status: 'created' })]);
			expect(devicesStore.fetch).toHaveBeenCalledTimes(1);
			expect(adapter.busy.value).toBe(false);
			await adapter.dispose?.();
		});
	});
});
