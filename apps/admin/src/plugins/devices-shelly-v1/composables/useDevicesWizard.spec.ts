import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestTimeoutError, DEVICE_OPERATION_REQUEST_TIMEOUT_MS } from '../../../common';
import type { IWizardActionControl, IWizardFormControl, IWizardProgressControl } from '../../../modules/devices';
import { DevicesModuleDeviceCategory } from '../../../openapi.constants';
import { DEVICES_SHELLY_V1_PLUGIN_PREFIX } from '../devices-shelly-v1.constants';
import type { IShellyV1DiscoverySession } from '../schemas/devices.types';

import { useDevicesWizard } from './useDevicesWizard';

const mockAdd = vi.fn();
const mockEdit = vi.fn();
const mockGet = vi.fn();
const mockFindById = vi.fn();
const mockFetch = vi.fn();

const backendClient = {
	GET: vi.fn(),
	POST: vi.fn(),
};

const flashMessage = {
	error: vi.fn(),
	success: vi.fn(),
};

vi.mock('vue-i18n', () => ({
	createI18n: () => ({ global: { locale: { value: 'en-US' }, getLocaleMessage: () => ({}), setLocaleMessage: () => {} } }),
	useI18n: () => ({
		// Interpolation params are appended so tests can assert on the values the adapter
		// feeds into the translated strings (the discovered device count, …).
		t: (key: string, params?: Record<string, unknown>) => (params === undefined ? key : `${key}:${JSON.stringify(params)}`),
	}),
}));

vi.mock('../../../common', async () => {
	const actual = await vi.importActual('../../../common');

	return {
		...actual,
		injectStoresManager: () => ({
			getStore: () => ({
				add: mockAdd,
				edit: mockEdit,
				get: mockGet,
				fetch: mockFetch,
				findById: mockFindById,
			}),
		}),
		useBackend: () => ({
			client: backendClient,
		}),
		useFlashMessage: () => flashMessage,
	};
});

const discoverySession: IShellyV1DiscoverySession = {
	id: 'session-1',
	status: 'running',
	startedAt: '2026-04-29T12:00:00.000Z',
	expiresAt: '2026-04-29T12:00:30.000Z',
	remainingSeconds: 30,
	devices: [
		{
			identifier: 'shelly1-aabbcc',
			hostname: 'shelly-1.local',
			name: 'Bathroom heater',
			model: 'SHSW-1',
			displayName: 'Shelly 1',
			firmware: '1.12.0',
			status: 'ready',
			source: 'mdns',
			categories: [DevicesModuleDeviceCategory.lighting, DevicesModuleDeviceCategory.switcher],
			suggestedCategory: DevicesModuleDeviceCategory.lighting,
			authentication: {
				enabled: false,
				valid: null,
			},
			registeredDeviceId: null,
			registeredDeviceName: null,
			registeredDeviceCategory: null,
			error: null,
			lastSeenAt: '2026-04-29T12:00:01.000Z',
		},
	],
};

const checkingDiscoverySession: IShellyV1DiscoverySession = {
	...discoverySession,
	devices: [
		{
			...discoverySession.devices[0]!,
			name: null,
			displayName: null,
			status: 'checking',
			categories: [],
			suggestedCategory: null,
		},
	],
};

const emptySession: IShellyV1DiscoverySession = {
	...discoverySession,
	devices: [],
};

const findControl = <T extends { id: string }>(controls: { id: string }[], id: string): T => {
	const control = controls.find((item) => item.id === id);

	if (control === undefined) {
		throw new Error(`Expected a wizard control with id "${id}"`);
	}

	return control as T;
};

describe('useDevicesWizard', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		mockAdd.mockResolvedValue(undefined);
		mockEdit.mockResolvedValue(undefined);
		mockGet.mockResolvedValue(undefined);
		mockFindById.mockReturnValue({ id: 'placeholder' });
	});

	afterEach(() => {
		vi.clearAllTimers();
		vi.useRealTimers();
	});

	it('maps a discovery device to a wizard row', async () => {
		backendClient.POST.mockResolvedValue({
			data: {
				data: discoverySession,
			},
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		expect(backendClient.POST).toHaveBeenCalledWith(`/plugins/${DEVICES_SHELLY_V1_PLUGIN_PREFIX}/devices/discovery`, {
			requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS,
		});

		const [row] = adapter.rows.value;

		expect(row).toBeDefined();
		expect(row!.key).toBe('shelly-1.local');
		expect(row!.identifier).toBe('shelly-1.local');
		expect(row!.label).toBe('Bathroom heater');
		expect(row!.subLabel).toBe('Shelly 1');
		expect(row!.status).toBe('ready');
		expect(row!.adoptable).toBe(true);
		expect(row!.willUpdate).toBe(false);
		expect(row!.suggestedName).toBe('Bathroom heater');
		expect(row!.suggestedCategory).toBe(DevicesModuleDeviceCategory.lighting);
	});

	it('falls through an empty reported name to the next candidate for the suggested name and label', async () => {
		// The schema permits `name: ''` (no `.min(1)`) — a device that reports a blank name must
		// not render a blank Name column or a blank name input, which would leave `canContinue`
		// false with no visible reason. `||` must fall through the same way `??` falls through
		// on `null`; a regression to `??` here would stop at the empty string instead.
		const blankNameSession: IShellyV1DiscoverySession = {
			...discoverySession,
			devices: [
				{
					...discoverySession.devices[0]!,
					name: '',
				},
			],
		};

		backendClient.POST.mockResolvedValue({
			data: { data: blankNameSession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		const [row] = adapter.rows.value;

		expect(row!.suggestedName).toBe('Shelly 1');
		expect(row!.label).toBe('Shelly 1');
	});

	it('renames the needs_password status to needs_credentials', async () => {
		const protectedSession: IShellyV1DiscoverySession = {
			...discoverySession,
			devices: [
				{
					...discoverySession.devices[0]!,
					status: 'needs_password',
					authentication: { enabled: true, valid: false },
				},
			],
		};

		backendClient.POST.mockResolvedValue({
			data: { data: protectedSession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		expect(adapter.rows.value[0]!.status).toBe('needs_credentials');
		expect(adapter.rows.value[0]!.adoptable).toBe(false);
	});

	it('narrows category options per device', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		// The descriptor supports exactly these two — the wizard must not offer the full
		// DeviceCategory enum the way Zigbee2MQTT does.
		expect(adapter.rows.value[0]!.categoryOptions.map((option) => option.value)).toEqual([
			DevicesModuleDeviceCategory.lighting,
			DevicesModuleDeviceCategory.switcher,
		]);
	});

	it('offers no category options for a device that is still being inspected', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: checkingDiscoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		expect(adapter.rows.value[0]!.categoryOptions).toEqual([]);
	});

	it('marks an already registered device as an update and prefers its stored name and category', async () => {
		// The descriptor supports both `lighting` and `switcher`, so it leaves `suggestedCategory`
		// null. Without `registeredDeviceCategory` the confirm step would land on an empty
		// selector even though we already chose a category when adopting.
		const alreadyRegisteredSession: IShellyV1DiscoverySession = {
			...discoverySession,
			devices: [
				{
					...discoverySession.devices[0]!,
					status: 'already_registered',
					suggestedCategory: null,
					registeredDeviceId: 'device-uuid-1',
					registeredDeviceName: 'Existing bathroom heater',
					registeredDeviceCategory: DevicesModuleDeviceCategory.switcher,
				},
			],
		};

		backendClient.POST.mockResolvedValue({
			data: { data: alreadyRegisteredSession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		const [row] = adapter.rows.value;

		expect(row!.status).toBe('already_registered');
		expect(row!.adoptable).toBe(true);
		expect(row!.willUpdate).toBe(true);
		expect(row!.suggestedName).toBe('Existing bathroom heater');
		expect(row!.suggestedCategory).toBe(DevicesModuleDeviceCategory.switcher);
	});

	it('offers a manual-add form control with a secret password field', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		expect(adapter.controls.value).toContainEqual(
			expect.objectContaining({
				type: 'form',
				id: 'manual',
				fields: [expect.objectContaining({ key: 'hostname' }), expect.objectContaining({ key: 'password', secret: true })],
			})
		);
	});

	it('does not declare the addMore capability', () => {
		const adapter = useDevicesWizard();

		expect(adapter.capabilities.addMore).toBe(false);
		expect(adapter.restart).toBeUndefined();
	});

	it('adds a manual lookup to an existing discovery session through the form control', async () => {
		backendClient.POST.mockResolvedValueOnce({
			data: { data: emptySession },
			response: { status: 200 },
		}).mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		await findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: 'shelly-1.local', password: 'secret' });

		expect(backendClient.POST).toHaveBeenLastCalledWith(`/plugins/${DEVICES_SHELLY_V1_PLUGIN_PREFIX}/devices/discovery/{id}/manual`, {
			params: {
				path: {
					id: 'session-1',
				},
			},
			body: {
				data: {
					hostname: 'shelly-1.local',
					password: 'secret',
				},
			},
			requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS,
		});
		expect(adapter.rows.value).toHaveLength(1);
	});

	it.each([
		['the request timed out', new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS), 'application.messages.requestTimedOut'],
		['the transport failed', new TypeError('network down'), 'devicesShellyV1Plugin.messages.wizard.manualNotAdded'],
	])('releases the manual form when %s, so the user can retry', async (_name, failure, message) => {
		backendClient.POST.mockResolvedValueOnce({
			data: { data: emptySession },
			response: { status: 200 },
		}).mockRejectedValueOnce(failure);

		const adapter = useDevicesWizard();

		await adapter.start();

		await expect(
			findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: '192.168.1.10', password: 'secret' })
		).rejects.toThrow();

		expect(adapter.busy.value).toBe(false);
		expect(findControl<IWizardFormControl>(adapter.controls.value, 'manual').loading).toBe(false);
		expect(findControl<IWizardFormControl>(adapter.controls.value, 'manual').submitDisabled).toBe(false);
		expect(flashMessage.error).toHaveBeenCalledWith(message);
		expect(flashMessage.error).not.toHaveBeenCalledWith('network down');
	});

	describe.each([
		['a timeout', (reject: (reason: unknown) => void) => reject(new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS))],
		[
			'an error answer',
			(_reject: (reason: unknown) => void, resolve: (value: unknown) => void) =>
				resolve({ data: undefined, error: { error: 'unreachable' }, response: { status: 422 } }),
		],
	])('when the wizard is closed while a manual add is in flight', (_name, outcome) => {
		it(`ignores ${_name} from the closed wizard`, async () => {
			let rejectAdd: (reason: unknown) => void = () => undefined;
			let resolveAdd: (value: unknown) => void = () => undefined;

			backendClient.POST.mockResolvedValueOnce({
				data: { data: emptySession },
				response: { status: 200 },
			}).mockReturnValueOnce(
				new Promise((resolve, reject) => {
					resolveAdd = resolve;
					rejectAdd = reject;
				})
			);

			const adapter = useDevicesWizard();

			await adapter.start();

			const adding = findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: '192.168.1.10', password: 'secret' });

			await adapter.dispose?.();

			outcome(rejectAdd, resolveAdd);

			await expect(adding).resolves.toBeUndefined();

			expect(flashMessage.error).not.toHaveBeenCalled();
		});
	});

	it('trims the manual hostname and treats a blank password as absent', async () => {
		backendClient.POST.mockResolvedValueOnce({
			data: { data: emptySession },
			response: { status: 200 },
		}).mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		await findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: '  shelly-1.local  ', password: '   ' });

		expect(backendClient.POST).toHaveBeenLastCalledWith(
			`/plugins/${DEVICES_SHELLY_V1_PLUGIN_PREFIX}/devices/discovery/{id}/manual`,
			expect.objectContaining({
				body: {
					data: {
						hostname: 'shelly-1.local',
						password: null,
					},
				},
			})
		);
	});

	it('rejects a manual submit with a blank hostname instead of silently ignoring it', async () => {
		// The old component disabled the Add button on a blank hostname. The shared form control
		// has no per-keystroke `submitDisabled`, so the button stays clickable — rejecting (not
		// resolving) is what makes the shell retain the rest of the form, including any password
		// the user already typed, instead of silently clearing it.
		backendClient.POST.mockResolvedValue({
			data: { data: emptySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		backendClient.POST.mockClear();

		await expect(
			findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: '   ', password: 'secret' })
		).rejects.toThrow();

		expect(backendClient.POST).not.toHaveBeenCalled();
		expect(flashMessage.error).toHaveBeenCalled();
	});

	it('rejects a failed manual add so the shell keeps what the user typed', async () => {
		backendClient.POST.mockResolvedValueOnce({
			data: { data: emptySession },
			response: { status: 200 },
		}).mockResolvedValueOnce({
			data: undefined,
			error: undefined,
			response: { status: 502 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		await expect(
			findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: 'shelly-1.local', password: 'secret' })
		).rejects.toThrow();
		expect(flashMessage.error).toHaveBeenCalled();
	});

	it('hands the manually entered password over to the created device', async () => {
		backendClient.POST.mockResolvedValueOnce({
			data: { data: emptySession },
			response: { status: 200 },
		}).mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		await findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: 'shelly-1.local', password: 'secret' });

		backendClient.POST.mockResolvedValueOnce({
			data: {
				data: [{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'created', error: null, device_id: 'dev-1' }],
			},
			error: undefined,
			response: { ok: true, status: 200 },
		});

		await adapter.adopt([{ key: 'shelly-1.local', name: 'Bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		const adopted = backendClient.POST.mock.calls.find((call: unknown[]) => String(call[0]).includes('/devices/adopt'))![1] as {
			body: { data: { devices: Record<string, unknown>[] } };
		};

		expect(adopted.body.data.devices[0]).toEqual(expect.objectContaining({ password: 'secret', hostname: 'shelly-1.local' }));
	});

	it('does not persist a manually entered password when the inspect step reports invalid credentials', async () => {
		// An already-registered device whose descriptor comes back with `authentication.valid:
		// false` means the typed password was checked against real stored credentials and
		// failed. Caching it anyway would let a later Adopt click overwrite the correct on-disk
		// password with the wrong one (this exact bug shipped once — see commit 45750b9fb).
		const invalidPasswordSession: IShellyV1DiscoverySession = {
			...discoverySession,
			devices: [
				{
					...discoverySession.devices[0]!,
					status: 'already_registered',
					registeredDeviceId: 'device-uuid-9',
					registeredDeviceName: 'Existing bathroom heater',
					authentication: { enabled: true, valid: false },
				},
			],
		};

		backendClient.POST.mockResolvedValueOnce({
			data: { data: emptySession },
			response: { status: 200 },
		}).mockResolvedValueOnce({
			data: { data: invalidPasswordSession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: invalidPasswordSession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		await findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: 'shelly-1.local', password: 'wrong-password' });

		backendClient.POST.mockResolvedValueOnce({
			data: {
				data: [{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'created', error: null, device_id: 'dev-1' }],
			},
			error: undefined,
			response: { ok: true, status: 200 },
		});

		await adapter.adopt([{ key: 'shelly-1.local', name: 'Existing bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		const adopted = backendClient.POST.mock.calls.find((call: unknown[]) => String(call[0]).includes('/devices/adopt'))![1] as {
			body: { data: { devices: Record<string, unknown>[] } };
		};

		// The wrong password was never cached, so nothing is sent for it. The
		// backend omits a null password rather than clearing the stored one, so the
		// correct on-disk password survives — which is the guarantee this protects.
		expect(adopted.body.data.devices[0]!.password).toBeNull();
	});

	it('drops a manually entered password when the user rescans', async () => {
		backendClient.POST.mockResolvedValueOnce({
			data: { data: emptySession },
			response: { status: 200 },
		})
			.mockResolvedValueOnce({
				data: { data: discoverySession },
				response: { status: 200 },
			})
			.mockResolvedValueOnce({
				data: { data: discoverySession },
				response: { status: 200 },
			});
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		await findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: 'shelly-1.local', password: 'secret' });

		// Rescanning opens a brand new session — the password belonged to the old one and must
		// not silently travel with the device into the next adoption.
		await adapter.start();

		backendClient.POST.mockResolvedValueOnce({
			data: {
				data: [{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'created', error: null, device_id: 'dev-1' }],
			},
			error: undefined,
			response: { ok: true, status: 200 },
		});

		await adapter.adopt([{ key: 'shelly-1.local', name: 'Bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		const adopted = backendClient.POST.mock.calls.find((call: unknown[]) => String(call[0]).includes('/devices/adopt'))![1] as {
			body: { data: { devices: Record<string, unknown>[] } };
		};

		expect(adopted.body.data.devices[0]!.password).toBeNull();
	});

	it('exposes a fresh session key on rescan so the shell drops the previous scan selections', async () => {
		// Shelly declares no `addMore`, so "Scan again" never routes through the shell's
		// `onAddMore` reset. The session key is the only signal the shell gets that scan 2 has
		// begun — without it, a device that was `ready` in scan 1 and returns as
		// `already_registered` in scan 2 stays ticked and silently overwrites its stored name.
		backendClient.POST.mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		}).mockResolvedValueOnce({
			data: { data: { ...discoverySession, id: 'session-2' } },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		expect(adapter.sessionKey?.value).toBeNull();

		await adapter.start();

		expect(adapter.sessionKey?.value).toBe('session-1');

		await adapter.start();

		expect(adapter.sessionKey?.value).toBe('session-2');
	});

	it('keeps the session key stable across a polling refresh', async () => {
		// Only a genuinely new session may reset the shell's state — an ordinary poll must not.
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(adapter.sessionKey?.value).toBe('session-1');
	});

	it('promotes polling placeholders when discovered devices become ready', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: checkingDiscoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		expect(adapter.rows.value[0]!.status).toBe('checking');
		expect(adapter.rows.value[0]!.adoptable).toBe(false);
		expect(adapter.rows.value[0]!.suggestedName).toBe('shelly-1.local');

		await vi.advanceTimersByTimeAsync(1_000);

		expect(adapter.rows.value[0]!.status).toBe('ready');
		expect(adapter.rows.value[0]!.adoptable).toBe(true);
		expect(adapter.rows.value[0]!.suggestedName).toBe('Bathroom heater');
	});

	it('stops polling once the backend reports the session is gone', async () => {
		// A 404 is definitive: the backend garbage-collected the session and it will never come
		// back, so there is no point re-hitting a missing endpoint every second until the
		// component unmounts. The user can hit "Scan again" to start a fresh one. Swallowing it
		// and continuing never self-heals either — `applySession` never runs, so the session
		// status stays `running` and the non-running `stopPolling()` escape never fires.
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: undefined,
			error: { error: 'not found' },
			response: { status: 404 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		await vi.advanceTimersByTimeAsync(1_000);
		expect(backendClient.GET).toHaveBeenCalledTimes(1);

		// The interval must NOT fire again — the 404 stopped it.
		await vi.advanceTimersByTimeAsync(2_000);
		expect(backendClient.GET).toHaveBeenCalledTimes(1);
	});

	it('keeps polling through a transient refresh failure', async () => {
		// A blip or a 5xx is not a dead session. Treating every failure as the 404 case would
		// permanently freeze an otherwise healthy scan on one dropped request.
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockRejectedValueOnce(new Error('network blip')).mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		await vi.advanceTimersByTimeAsync(1_000);
		expect(backendClient.GET).toHaveBeenCalledTimes(1);

		// The scan survives the blip: it retries and the next snapshot lands. The gap widens after
		// a failure, so this asserts recovery rather than a fixed cadence.
		await vi.advanceTimersByTimeAsync(5_000);
		expect(backendClient.GET.mock.calls.length).toBeGreaterThan(1);
		expect(findControl<IWizardProgressControl>(adapter.controls.value, 'scan').percentage).toBeGreaterThanOrEqual(0);
		expect(adapter.rows.value.length).toBe(1);
	});

	it('keeps retrying past the nominal expiry and still picks up the final snapshot', async () => {
		// The backend keeps a finished session fetchable for five minutes
		// (FINISHED_SESSION_TTL_MS), so passing `remainingSeconds` is not a definitive failure.
		// Giving up at expiry during an outage strands the UI on stale devices and a `running`
		// status that never resolves, because the terminal snapshot is what stops polling.
		const finishedSession: IShellyV1DiscoverySession = {
			...discoverySession,
			status: 'finished',
			remainingSeconds: 0,
		};

		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockRejectedValue(new Error('network outage'));

		const adapter = useDevicesWizard();

		await adapter.start();

		// Outage spans the whole 30s window and beyond.
		await vi.advanceTimersByTimeAsync(60_000);

		// Connectivity returns well after expiry — the final snapshot must still be fetched.
		backendClient.GET.mockResolvedValue({
			data: { data: finishedSession },
			response: { status: 200 },
		});

		await vi.advanceTimersByTimeAsync(60_000);

		// The terminal snapshot landed: the scan reads as complete rather than perpetually running.
		expect(findControl<IWizardProgressControl>(adapter.controls.value, 'scan').percentage).toBe(100);

		// And polling stopped on its own, because the session is no longer running.
		backendClient.GET.mockClear();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(backendClient.GET).not.toHaveBeenCalled();
	});

	it('backs off while the backend is unreachable instead of polling every second', async () => {
		// Never giving up must not mean hammering: an unreachable backend should see a widening
		// gap, not one request per second for as long as the wizard stays open.
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockRejectedValue(new Error('backend down'));

		const adapter = useDevicesWizard();

		await adapter.start();

		await vi.advanceTimersByTimeAsync(60_000);

		// One request per second would be 60; backoff must keep it far below that.
		expect(backendClient.GET.mock.calls.length).toBeLessThan(15);
		expect(backendClient.GET.mock.calls.length).toBeGreaterThan(3);
	});

	it('returns to the normal cadence once polling recovers', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockRejectedValueOnce(new Error('blip'))
			.mockRejectedValueOnce(new Error('blip'))
			.mockResolvedValue({
				data: { data: discoverySession },
				response: { status: 200 },
			});

		const adapter = useDevicesWizard();

		await adapter.start();

		// Ride out the two failures and the recovery.
		await vi.advanceTimersByTimeAsync(10_000);
		const afterRecovery = backendClient.GET.mock.calls.length;

		// Back at a 1s cadence, ten more seconds is roughly ten more polls.
		await vi.advanceTimersByTimeAsync(10_000);

		expect(backendClient.GET.mock.calls.length - afterRecovery).toBeGreaterThanOrEqual(8);
	});

	describe('when the discovery request fails in transport', () => {
		it.each([
			['times out', new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS), 'application.messages.requestTimedOut'],
			['cannot reach the backend', new TypeError('network down'), 'devicesShellyV1Plugin.messages.wizard.discoveryNotStarted'],
		])('shows a translated message when it %s', async (_case, transportError, message) => {
			backendClient.POST.mockRejectedValueOnce(transportError);

			const adapter = useDevicesWizard();

			await expect(adapter.start()).rejects.toBe(transportError);

			expect(flashMessage.error).toHaveBeenCalledTimes(1);
			expect(flashMessage.error).toHaveBeenCalledWith(message);
			expect(flashMessage.error).not.toHaveBeenCalledWith('network down');
			expect(adapter.busy.value).toBe(false);
		});

		it('shows nothing for a scan the wizard has already left', async () => {
			let rejectStart: (reason: unknown) => void = () => undefined;

			backendClient.POST.mockReturnValueOnce(
				new Promise((_resolve, reject) => {
					rejectStart = reject;
				})
			);

			const adapter = useDevicesWizard();

			const started = adapter.start();

			await adapter.dispose?.();

			rejectStart(new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS));

			await expect(started).rejects.toBeInstanceOf(ApiRequestTimeoutError);

			expect(flashMessage.error).not.toHaveBeenCalled();
		});
	});

	it('restores polling and clears the busy flag when the rescan request rejects outright', async () => {
		// `openapi-fetch` rethrows a transport failure rather than returning `{ error, response }`,
		// so execution leaves `startDiscovery` at the await. The interval was already stopped and
		// `formResult` is still WORKING — without recovery the wizard is frozen behind a spinner
		// that never resolves, with the retained session no longer updating.
		backendClient.POST.mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(backendClient.GET).toHaveBeenCalledTimes(1);

		backendClient.POST.mockRejectedValueOnce(new Error('backend unreachable'));
		await expect(adapter.start()).rejects.toThrow('backend unreachable');

		expect(adapter.busy.value).toBe(false);

		await vi.advanceTimersByTimeAsync(1_000);
		expect(backendClient.GET).toHaveBeenCalledTimes(2);
	});

	it('drops a poll response that resolves after a rescan replaced the session', async () => {
		// The poll interval fires against session A, then the user hits "Scan again". If the
		// in-flight GET for A resolves after the POST installed session B, applying it would
		// clobber B — and polling would then run against a session the backend already finished,
		// so `applySession` stops the timer and the new scan is orphaned with the UI showing the
		// old one. The user sees "Scan again" apparently do nothing.
		const sessionB: IShellyV1DiscoverySession = { ...discoverySession, id: 'session-2' };

		backendClient.POST.mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		let releaseStalePoll: (() => void) | undefined;
		backendClient.GET.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					releaseStalePoll = (): void =>
						resolve({
							data: { data: discoverySession },
							response: { status: 200 },
						});
				})
		);

		const adapter = useDevicesWizard();

		await adapter.start();
		expect(adapter.sessionKey?.value).toBe('session-1');

		// Poll for session A goes out and stays in flight.
		await vi.advanceTimersByTimeAsync(1_000);
		expect(typeof releaseStalePoll).toBe('function');

		// The user rescans; session B is installed while A's poll is still pending.
		backendClient.POST.mockResolvedValueOnce({
			data: { data: sessionB },
			response: { status: 200 },
		});
		await adapter.start();
		expect(adapter.sessionKey?.value).toBe('session-2');

		// A's response finally lands. It must be dropped, not applied.
		releaseStalePoll?.();
		await vi.advanceTimersByTimeAsync(0);

		expect(adapter.sessionKey?.value).toBe('session-2');
	});

	it('keeps polling the retained session when a rescan fails to start', async () => {
		// "Scan again" stops the interval before its POST so no poll targets the session being
		// replaced. If that POST then fails, the old session stays on screen — and must stay
		// live. Leaving it stopped freezes the snapshot while the backend session is very much
		// still discovering, so the table silently stops updating with no visible cause.
		backendClient.POST.mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(backendClient.GET).toHaveBeenCalledTimes(1);

		backendClient.POST.mockResolvedValueOnce({
			data: undefined,
			error: { error: 'boom' },
			response: { status: 500 },
		});
		await expect(adapter.start()).rejects.toThrow();

		// The retained session must still be polled.
		await vi.advanceTimersByTimeAsync(1_000);
		expect(backendClient.GET).toHaveBeenCalledTimes(2);
	});

	it('does not let a stale poll rejection stop the replacement session polling', async () => {
		// A rejected GET skips everything after its `await`, so `refreshDiscovery`'s generation
		// check never runs and the rejection reaches the interval's catch. That catch calls
		// `stopPolling()` on the shared timer handle — which by then belongs to session B, not to
		// the session whose poll just failed. B would be installed and never polled again.
		const sessionB: IShellyV1DiscoverySession = { ...discoverySession, id: 'session-2' };

		backendClient.POST.mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		let rejectStalePoll: (() => void) | undefined;
		backendClient.GET.mockImplementationOnce(
			() =>
				new Promise((_resolve, reject) => {
					rejectStalePoll = (): void => reject(new Error('session not found'));
				})
		);

		const adapter = useDevicesWizard();

		await adapter.start();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(typeof rejectStalePoll).toBe('function');

		backendClient.POST.mockResolvedValueOnce({
			data: { data: sessionB },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: sessionB },
			response: { status: 200 },
		});
		await adapter.start();

		// Session A's poll now fails, long after A stopped being the current session.
		rejectStalePoll?.();
		await vi.advanceTimersByTimeAsync(0);

		backendClient.GET.mockClear();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(backendClient.GET).toHaveBeenCalledTimes(1);
	});

	// Adoption is one request for the whole selection. The create-or-update
	// decision, and the race with the connector adopting a device on its own,
	// now belong to the backend - see shelly-ng-adoption.service.spec.ts. What is
	// tested here is what this composable is still responsible for: which devices
	// it puts in the payload, and how it reads the answer back.
	const arrangeAdoption = (results: unknown[]): void => {
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.POST.mockImplementation((url: string) => {
			if (url.includes('/devices/adopt')) {
				return Promise.resolve({ data: { data: results }, error: undefined, response: { ok: true, status: 200 } });
			}

			return Promise.resolve({ data: { data: discoverySession }, response: { ok: true, status: 200 } });
		});
	};

	const adoptCall = (): { body: { data: { devices: Record<string, unknown>[] } } } =>
		backendClient.POST.mock.calls.find((call: unknown[]) => String(call[0]).includes('/devices/adopt'))![1] as {
			body: { data: { devices: Record<string, unknown>[] } };
		};

	// An adoption answer that arrives after the wizard was closed or rescanned belongs to a
	// session the user already left, so it must not write into the new one.
	type TAdoptionAnswer = { data: unknown; error: unknown; response: { ok: boolean; status: number } };

	const adoptionSuccess: TAdoptionAnswer = {
		data: { data: [{ hostname: 'shelly-1.local', name: 'Kitchen relay', status: 'created', error: null }] },
		error: undefined,
		response: { ok: true, status: 200 },
	};

	const arrangeSettledAdoption = (): { resolve: (value: TAdoptionAnswer) => void; reject: (reason: unknown) => void } => {
		const settle = {} as { resolve: (value: TAdoptionAnswer) => void; reject: (reason: unknown) => void };
		const pending = new Promise<TAdoptionAnswer>((resolve, reject) => {
			settle.resolve = resolve;
			settle.reject = reject;
		});

		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.POST.mockImplementation((url: string) => {
			if (url.includes('/devices/adopt')) {
				return pending;
			}

			return Promise.resolve({ data: { data: discoverySession }, response: { ok: true, status: 200 } });
		});

		return settle;
	};

	const adoptRequests = (): unknown[][] => backendClient.POST.mock.calls.filter((call: unknown[]) => String(call[0]).includes('/devices/adopt'));

	const selection = [{ key: 'shelly-1.local', name: 'Kitchen relay', category: DevicesModuleDeviceCategory.lighting }];

	const leaveWizard: [string, (adapter: ReturnType<typeof useDevicesWizard>) => Promise<unknown>][] = [
		['closed', async (adapter) => adapter.dispose?.()],
		['rescanned', async (adapter) => adapter.start()],
	];

	describe.each(leaveWizard)('when the wizard is %s while an adoption is in flight', (_name, leave) => {
		const outcomes: [string, (settle: ReturnType<typeof arrangeSettledAdoption>) => void][] = [
			['a success', (settle) => settle.resolve(adoptionSuccess)],
			['an error answer', (settle) => settle.resolve({ data: undefined, error: { detail: 'boom' }, response: { ok: false, status: 500 } })],
			['a timeout', (settle) => settle.reject(new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS))],
		];

		it.each(outcomes)('ignores %s from the old session', async (_outcome, answer) => {
			const settle = arrangeSettledAdoption();
			const adapter = useDevicesWizard();

			await adapter.start();

			const adopting = adapter.adopt(selection);

			await vi.advanceTimersByTimeAsync(0);
			expect(adoptRequests()).toHaveLength(1);

			await leave(adapter);

			const busyBefore = adapter.busy.value;

			mockFetch.mockClear();
			answer(settle);

			await expect(adopting).resolves.toEqual([]);
			expect(adapter.results.value).toEqual([]);
			expect(adapter.busy.value).toBe(busyBefore);
			expect(mockFetch).not.toHaveBeenCalled();
			expect(flashMessage.error).not.toHaveBeenCalled();
		});
	});

	it('keeps the result a rescanned session published when the old session answer settles later', async () => {
		const settleA = arrangeSettledAdoption();
		const answerB: TAdoptionAnswer = {
			data: { data: [{ hostname: 'shelly-1.local', name: 'Hallway relay', status: 'updated', error: null }] },
			error: undefined,
			response: { ok: true, status: 200 },
		};
		const answerA = backendClient.POST.getMockImplementation()!;

		backendClient.POST.mockImplementation((url: string, ...rest: unknown[]) =>
			url.includes('/devices/adopt') && adoptRequests().length > 1 ? Promise.resolve(answerB) : answerA(url, ...rest)
		);

		const adapter = useDevicesWizard();

		await adapter.start();

		const adoptingA = adapter.adopt(selection);

		await vi.advanceTimersByTimeAsync(0);
		expect(adoptRequests()).toHaveLength(1);

		await adapter.start();

		const expectedB = [{ key: 'shelly-1.local', name: 'Hallway relay', identifier: 'shelly-1.local', status: 'updated', error: null }];

		await expect(adapter.adopt([{ ...selection[0]!, name: 'Hallway relay' }])).resolves.toEqual(expectedB);
		expect(adapter.results.value).toEqual(expectedB);

		const busyBefore = adapter.busy.value;

		mockFetch.mockClear();
		settleA.resolve(adoptionSuccess);

		// Only A's answer is dropped: the result B already published stays on screen untouched.
		await expect(adoptingA).resolves.toEqual([]);
		expect(adapter.results.value).toEqual(expectedB);
		expect(adapter.busy.value).toBe(busyBefore);
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it.each(leaveWizard)('drops the answer when the wizard is %s during the pre-adopt refresh', async (_name, leave) => {
		const settle = arrangeSettledAdoption();
		const adapter = useDevicesWizard();

		await adapter.start();

		let resolveRefresh: (() => void) | undefined;

		backendClient.GET.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveRefresh = (): void => resolve({ data: { data: discoverySession }, response: { status: 200 } });
				})
		);

		const adopting = adapter.adopt(selection);

		await vi.advanceTimersByTimeAsync(1_000);
		expect(typeof resolveRefresh).toBe('function');

		await leave(adapter);

		mockFetch.mockClear();
		resolveRefresh?.();
		await vi.advanceTimersByTimeAsync(0);

		// The request is still sent; only its answer is dropped.
		expect(adoptRequests()).toHaveLength(1);

		settle.resolve(adoptionSuccess);

		await expect(adopting).resolves.toEqual([]);
		expect(adapter.results.value).toEqual([]);
		expect(mockFetch).not.toHaveBeenCalled();
		expect(flashMessage.error).not.toHaveBeenCalled();
	});

	it.each(leaveWizard)(
		'adopts the device and password chosen in the old session when the wizard is %s during the pre-adopt refresh',
		async (_name, leave) => {
			const settle = arrangeSettledAdoption();
			const answer = backendClient.POST.getMockImplementation()!;
			// The new scan finds a different device answering at the same hostname.
			const replacementSession = {
				...discoverySession,
				id: 'session-2',
				devices: [{ ...discoverySession.devices[0]!, identifier: 'shelly1-ddeeff' }],
			};
			let rescanned = false;

			backendClient.POST.mockImplementation((url: string, ...rest: unknown[]) =>
				rescanned && url.endsWith('/devices/discovery')
					? Promise.resolve({ data: { data: replacementSession }, response: { ok: true, status: 200 } })
					: answer(url, ...rest)
			);

			const adapter = useDevicesWizard();

			await adapter.start();
			await findControl<IWizardFormControl>(adapter.controls.value, 'manual').handler({ hostname: 'shelly-1.local', password: 'secret' });

			let resolveRefresh: (() => void) | undefined;

			backendClient.GET.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveRefresh = (): void => resolve({ data: { data: discoverySession }, response: { status: 200 } });
					})
			);

			const adopting = adapter.adopt(selection);

			await vi.advanceTimersByTimeAsync(1_000);
			expect(typeof resolveRefresh).toBe('function');

			rescanned = true;
			await leave(adapter);

			resolveRefresh?.();
			await vi.advanceTimersByTimeAsync(0);

			expect(adoptRequests()).toHaveLength(1);
			expect(adoptCall().body.data.devices).toEqual([
				expect.objectContaining({ identifier: 'shelly1-aabbcc', hostname: 'shelly-1.local', name: 'Kitchen relay', password: 'secret' }),
			]);

			settle.resolve(adoptionSuccess);

			await expect(adopting).resolves.toEqual([]);
			expect(adapter.results.value).toEqual([]);
		}
	);

	it('drops the failed outcomes when the wizard is rescanned during a pre-adopt refresh and no request is sent', async () => {
		arrangeSettledAdoption();

		const adapter = useDevicesWizard();

		await adapter.start();

		let resolveRefresh: (() => void) | undefined;

		backendClient.GET.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveRefresh = (): void => resolve({ data: { data: discoverySession }, response: { status: 200 } });
				})
		);

		// The device is in neither the live list nor the snapshot, so nothing is left to send.
		const adopting = adapter.adopt([{ ...selection[0]!, key: 'unknown-device.local' }]);

		await vi.advanceTimersByTimeAsync(1_000);
		expect(typeof resolveRefresh).toBe('function');

		await adapter.start();

		const busyBefore = adapter.busy.value;

		resolveRefresh?.();

		await expect(adopting).resolves.toEqual([]);
		expect(adoptRequests()).toHaveLength(0);
		expect(adapter.results.value).toEqual([]);
		expect(adapter.busy.value).toBe(busyBefore);
	});

	it('drops a success when the wizard is rescanned while devicesStore.fetch() is pending', async () => {
		const settle = arrangeSettledAdoption();
		const adapter = useDevicesWizard();

		await adapter.start();

		let resolveFetch: (() => void) | undefined;

		mockFetch.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					resolveFetch = resolve;
				})
		);

		const adopting = adapter.adopt(selection);

		await vi.advanceTimersByTimeAsync(0);
		settle.resolve(adoptionSuccess);
		await vi.advanceTimersByTimeAsync(0);
		expect(typeof resolveFetch).toBe('function');

		await adapter.start();

		resolveFetch?.();

		await expect(adopting).resolves.toEqual([]);
		expect(adapter.results.value).toEqual([]);
		expect(adapter.busy.value).toBe(false);
	});

	it('applies the adoption answer when only a poll ran while it was in flight', async () => {
		const settle = arrangeSettledAdoption();
		const adapter = useDevicesWizard();

		await adapter.start();

		const getsBefore = backendClient.GET.mock.calls.length;
		const adopting = adapter.adopt(selection);

		await vi.advanceTimersByTimeAsync(1_000);

		// The pre-adopt refresh plus the poll that ran while the adoption was in flight.
		expect(backendClient.GET.mock.calls.length - getsBefore).toBe(2);

		mockFetch.mockClear();
		settle.resolve(adoptionSuccess);

		const expected = [{ key: 'shelly-1.local', name: 'Kitchen relay', identifier: 'shelly-1.local', status: 'created', error: null }];

		await expect(adopting).resolves.toEqual(expected);
		expect(adapter.results.value).toEqual(expected);
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it('gives the adopt request up to DEVICE_OPERATION_REQUEST_TIMEOUT_MS', async () => {
		arrangeAdoption([]);

		const adapter = useDevicesWizard();

		await adapter.start();
		await adapter.adopt([{ key: 'shelly-1.local', name: 'Device', category: DevicesModuleDeviceCategory.lighting }]);

		expect(adoptCall()).toEqual(expect.objectContaining({ requestTimeoutMs: DEVICE_OPERATION_REQUEST_TIMEOUT_MS }));
	});

	it('adopts the whole selection in a single request', async () => {
		arrangeAdoption([{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'created', error: null, device_id: 'dev-1' }]);

		const adapter = useDevicesWizard();

		await adapter.start();

		const results = await adapter.adopt([{ key: 'shelly-1.local', name: 'Bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		const adoptCalls = backendClient.POST.mock.calls.filter((call: unknown[]) => String(call[0]).includes('/devices/adopt'));

		expect(adoptCalls).toHaveLength(1);
		expect(adoptCall().body.data.devices).toEqual([
			{
				identifier: 'shelly1-aabbcc',
				hostname: 'shelly-1.local',
				name: 'Bathroom heater',
				category: DevicesModuleDeviceCategory.lighting,
				password: null,
			},
		]);
		expect(results).toEqual([
			{
				key: 'shelly-1.local',
				name: 'Bathroom heater',
				identifier: 'shelly-1.local',
				status: 'created',
				error: null,
			},
		]);
		expect(adapter.results.value).toEqual(results);
	});

	it('never sends one request per device', async () => {
		arrangeAdoption(
			discoverySession.devices.map((device) => ({
				hostname: device.hostname,
				name: device.name ?? device.hostname,
				status: 'created',
				error: null,
				device_id: 'dev',
			}))
		);

		const adapter = useDevicesWizard();

		await adapter.start();

		await adapter.adopt(
			discoverySession.devices.map((device) => ({
				key: device.hostname,
				name: device.name ?? device.hostname,
				category: DevicesModuleDeviceCategory.lighting,
			}))
		);

		const adoptCalls = backendClient.POST.mock.calls.filter((call: unknown[]) => String(call[0]).includes('/devices/adopt'));

		expect(adoptCalls).toHaveLength(1);
		expect(mockAdd).not.toHaveBeenCalled();
		expect(mockEdit).not.toHaveBeenCalled();
	});

	it('adopts with the name and category the shell hands over, not the discovered ones', async () => {
		arrangeAdoption([{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'created', error: null, device_id: 'dev-1' }]);

		const adapter = useDevicesWizard();

		await adapter.start();
		await adapter.adopt([{ key: 'shelly-1.local', name: 'Hallway light', category: DevicesModuleDeviceCategory.switcher }]);

		expect(adoptCall().body.data.devices[0]).toEqual(
			expect.objectContaining({ name: 'Hallway light', category: DevicesModuleDeviceCategory.switcher })
		);
	});

	it('falls back to the suggested name when the shell hands over a blank one', async () => {
		arrangeAdoption([{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'created', error: null, device_id: 'dev-1' }]);

		const adapter = useDevicesWizard();

		await adapter.start();
		await adapter.adopt([{ key: 'shelly-1.local', name: '   ', category: DevicesModuleDeviceCategory.lighting }]);

		expect(adoptCall().body.data.devices[0]!.name).toBe('Bathroom heater');
	});

	// The backend decides this, but the wizard still has to show it: a device the
	// connector had already registered comes back as an update, not a failure.
	it('reports back whatever outcome the backend returned for each device', async () => {
		arrangeAdoption([{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'updated', error: null, device_id: 'dev-1' }]);

		const adapter = useDevicesWizard();

		await adapter.start();

		const results = await adapter.adopt([{ key: 'shelly-1.local', name: 'Bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		expect(results[0]).toEqual(expect.objectContaining({ status: 'updated', error: null }));
	});

	it('surfaces a per-device refusal without failing the rest', async () => {
		arrangeAdoption([{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'failed', error: 'Device is unreachable', device_id: null }]);

		const adapter = useDevicesWizard();

		await adapter.start();

		const results = await adapter.adopt([{ key: 'shelly-1.local', name: 'Bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		expect(results[0]).toEqual(expect.objectContaining({ status: 'failed', error: 'Device is unreachable' }));
	});

	it('reports an adoption timeout with the translated message', async () => {
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.POST.mockImplementation((url: string) => {
			if (url.includes('/devices/adopt')) {
				return Promise.reject(new ApiRequestTimeoutError(DEVICE_OPERATION_REQUEST_TIMEOUT_MS));
			}

			return Promise.resolve({ data: { data: discoverySession }, response: { ok: true, status: 200 } });
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		const results = await adapter.adopt([{ key: 'shelly-1.local', name: 'Kitchen relay', category: DevicesModuleDeviceCategory.lighting }]);

		expect(results[0]).toEqual(expect.objectContaining({ status: 'failed', error: 'application.messages.requestTimedOut' }));
	});

	it('reports a failed outcome instead of throwing when the request itself fails', async () => {
		backendClient.GET.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.POST.mockImplementation((url: string) => {
			if (url.includes('/devices/adopt')) {
				return Promise.resolve({ data: undefined, error: { detail: 'boom' }, response: { ok: false, status: 500 } });
			}

			return Promise.resolve({ data: { data: discoverySession }, response: { ok: true, status: 200 } });
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		const results = await adapter.adopt([{ key: 'shelly-1.local', name: 'Bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		expect(results[0]).toEqual(expect.objectContaining({ status: 'failed' }));
	});

	// The refresh inside `adopt` can drop a device from the live session; the
	// snapshot taken beforehand is what keeps the operator's choice adoptable.
	it('adopts a device that the refresh inside adopt dropped from the session entirely', async () => {
		backendClient.POST.mockImplementation((url: string) => {
			if (url.includes('/devices/adopt')) {
				return Promise.resolve({
					data: {
						data: [{ hostname: 'shelly-1.local', name: 'Bathroom heater', status: 'created', error: null, device_id: 'dev-1' }],
					},
					error: undefined,
					response: { ok: true, status: 200 },
				});
			}

			return Promise.resolve({ data: { data: discoverySession }, response: { ok: true, status: 200 } });
		});
		backendClient.GET.mockResolvedValueOnce({
			data: { data: discoverySession },
			response: { status: 200 },
		}).mockResolvedValue({
			data: { data: { ...discoverySession, devices: [] } },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		const results = await adapter.adopt([{ key: 'shelly-1.local', name: 'Bathroom heater', category: DevicesModuleDeviceCategory.lighting }]);

		expect(adoptCall().body.data.devices[0]!.identifier).toBe('shelly1-aabbcc');
		expect(results[0]).toEqual(expect.objectContaining({ status: 'created' }));
	});

	it('reports the discovered device count and scan progress through the progress control', async () => {
		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		const progress = findControl<IWizardProgressControl>(adapter.controls.value, 'scan');

		expect(progress.label).toBe('devicesShellyV1Plugin.texts.wizard.scanStatus:{"count":1}');
		expect(progress.visible).toBe(true);
		expect(progress.state).toBeUndefined();
	});

	it('starts scan progress at 0 even when the client clock is skewed from server timestamps', async () => {
		// The discoverySession says scan started at 2026-04-29T12:00:00Z. The client clock is
		// in 2030 — a previous client-clock-based implementation would have read elapsed as years
		// and stayed at 100% (or 0% if behind). Receipt-anchored logic returns 0% on receipt.
		vi.setSystemTime(new Date('2030-01-01T00:00:00.000Z'));

		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();

		expect(findControl<IWizardProgressControl>(adapter.controls.value, 'scan').percentage).toBe(0);
	});

	it('jumps scan progress to 100 and flags success when the session finishes', async () => {
		const finishedSession: IShellyV1DiscoverySession = {
			...discoverySession,
			status: 'finished',
			remainingSeconds: 0,
		};

		backendClient.POST.mockResolvedValue({
			data: { data: discoverySession },
			response: { status: 200 },
		});
		backendClient.GET.mockResolvedValue({
			data: { data: finishedSession },
			response: { status: 200 },
		});

		const adapter = useDevicesWizard();

		await adapter.start();
		await vi.advanceTimersByTimeAsync(1_000);

		const progress = findControl<IWizardProgressControl>(adapter.controls.value, 'scan');

		expect(progress.percentage).toBe(100);
		expect(progress.state).toBe('success');
	});

	it('swallows a failed rescan so the shell never sees an unhandled rejection', async () => {
		backendClient.POST.mockResolvedValue({
			data: undefined,
			error: undefined,
			response: { status: 500 },
		});

		const adapter = useDevicesWizard();

		// The discover step binds `@click="control.handler"` without awaiting the result, so the
		// action handler must never reject — unlike `start()`, which the shell awaits in a try.
		await expect(findControl<IWizardActionControl>(adapter.controls.value, 'restart-scan').handler()).resolves.toBeUndefined();
		expect(flashMessage.error).toHaveBeenCalled();

		await expect(adapter.start()).rejects.toThrow();
	});

	it('reports busy while a scan is in flight', async () => {
		let resolveDiscovery: (value: unknown) => void = () => undefined;

		backendClient.POST.mockReturnValue(
			new Promise((resolve) => {
				resolveDiscovery = resolve;
			})
		);

		const adapter = useDevicesWizard();

		expect(adapter.busy.value).toBe(false);
		expect(adapter.ready.value).toBe(true);

		const pending = adapter.start();

		expect(adapter.busy.value).toBe(true);
		expect(findControl<IWizardActionControl>(adapter.controls.value, 'restart-scan').loading).toBe(true);
		expect(findControl<IWizardFormControl>(adapter.controls.value, 'manual').submitDisabled).toBe(true);

		resolveDiscovery({ data: { data: discoverySession }, response: { status: 200 } });

		await pending;

		expect(adapter.busy.value).toBe(false);
	});
});
