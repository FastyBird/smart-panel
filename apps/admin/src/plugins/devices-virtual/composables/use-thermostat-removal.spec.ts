import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	type ThermostatRemovalClaim,
	type ThermostatRemovalConfiguration,
	type ThermostatRemovalTransport,
	useThermostatRemoval,
} from './use-thermostat-removal';

const DEVICE_ID = '6a7c7c2b-2b77-4a52-9a4f-6a53d5b6c1aa';

const claim = (id: string, state: `${ThermostatRemovalClaim['state']}`): ThermostatRemovalClaim =>
	({ id, role: 'heating', state, source_property: null, source_identity: `relay-${id}` }) as ThermostatRemovalClaim;

const configuration = (revision: number, actuators: ThermostatRemovalClaim[]): ThermostatRemovalConfiguration =>
	({ revision, actuators }) as unknown as ThermostatRemovalConfiguration;

const transport = (
	reads: (ThermostatRemovalConfiguration | null | Error)[]
): ThermostatRemovalTransport & {
	read: ReturnType<typeof vi.fn>;
	release: ReturnType<typeof vi.fn>;
	remove: ReturnType<typeof vi.fn>;
} => {
	const queue = [...reads];

	return {
		read: vi.fn(async () => {
			const next = queue.length > 1 ? queue.shift() : queue[0];

			if (next instanceof Error) {
				throw next;
			}

			return next ?? null;
		}),
		release: vi.fn(async (_id: string, revision: number) => configuration(revision + 1, [claim('a', 'releasing'), claim('b', 'releasing')])),
		remove: vi.fn(async () => undefined),
	};
};

describe('useThermostatRemoval', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('deletes straight away when nothing is reserved', async () => {
		const api = transport([configuration(3, [])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();

		expect(removal.phase.value).toBe('confirm');

		await removal.remove();

		expect(api.release).not.toHaveBeenCalled();
		expect(api.remove).toHaveBeenCalledWith(DEVICE_ID);
		expect(removal.phase.value).toBe('deleted');
	});

	it('treats a device without thermostat configuration as nothing to release', async () => {
		const api = transport([null]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();

		expect(removal.phase.value).toBe('confirm');
	});

	it('requests the release, waits for proof and only then deletes', async () => {
		const reserved = configuration(4, [claim('a', 'reserved'), claim('b', 'reserved')]);
		const api = transport([
			reserved,
			reserved,
			configuration(5, [claim('a', 'releasing'), claim('b', 'releasing')]),
			configuration(5, [claim('b', 'releasing')]),
			configuration(5, []),
		]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 1000 });

		await removal.load();

		expect(removal.phase.value).toBe('release_required');
		expect(removal.claims.value).toHaveLength(2);

		await removal.releaseAndDelete();

		expect(api.release).toHaveBeenCalledWith(DEVICE_ID, 4);
		expect(removal.phase.value).toBe('releasing');
		expect(api.remove).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1000);

		expect(removal.phase.value).toBe('releasing');
		expect(removal.claims.value).toHaveLength(2);
		expect(api.remove).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1000);

		expect(removal.claims.value.map((item) => item.id)).toEqual(['b']);
		expect(api.remove).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1000);

		expect(api.remove).toHaveBeenCalledTimes(1);
		expect(removal.phase.value).toBe('deleted');
	});

	it('does not request another release for reservations already releasing', async () => {
		const releasing = configuration(6, [claim('a', 'releasing')]);
		const api = transport([releasing, releasing, configuration(6, [])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		await removal.load();
		await removal.releaseAndDelete();

		expect(api.release).not.toHaveBeenCalled();
		expect(removal.phase.value).toBe('releasing');

		await vi.advanceTimersByTimeAsync(500);

		expect(removal.phase.value).toBe('deleted');
	});

	it('requests release again for reservations suspended by disabling the device', async () => {
		const suspended = configuration(2, [claim('a', 'suspended')]);
		const api = transport([suspended]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();
		await removal.releaseAndDelete();

		expect(api.release).toHaveBeenCalledWith(DEVICE_ID, 2);

		removal.stop();
	});

	it('stops waiting and asks again when the actuators are reserved again', async () => {
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved, reserved, configuration(7, [claim('a', 'reserved')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		await removal.load();
		await removal.releaseAndDelete();
		await vi.advanceTimersByTimeAsync(500);

		expect(removal.phase.value).toBe('release_required');
		expect(removal.reservedAgain.value).toBe(true);
		expect(api.remove).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(5000);

		expect(api.read).toHaveBeenCalledTimes(3);
	});

	it('flags a missing endpoint, which can not prove OFF', async () => {
		const api = transport([configuration(1, [claim('a', 'missing')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();

		expect(removal.hasMissing.value).toBe(true);
	});

	it('keeps polling through a failed read and reports it', async () => {
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved, reserved, new Error('Gateway timeout'), configuration(5, [])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		await removal.load();
		await removal.releaseAndDelete();
		await vi.advanceTimersByTimeAsync(500);

		expect(removal.phase.value).toBe('releasing');
		expect(removal.pollError.value).toBe('Gateway timeout');

		await vi.advanceTimersByTimeAsync(500);

		expect(removal.pollError.value).toBeNull();
		expect(removal.phase.value).toBe('deleted');
	});

	it('explains a release that takes long', async () => {
		let clock = 0;
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved, reserved, configuration(5, [claim('a', 'releasing')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500, slowAfterMs: 1000, now: () => clock });

		await removal.load();
		await removal.releaseAndDelete();

		clock = 600;
		await vi.advanceTimersByTimeAsync(500);

		expect(removal.slow.value).toBe(false);

		clock = 1200;
		await vi.advanceTimersByTimeAsync(500);

		expect(removal.slow.value).toBe(true);

		removal.stop();
	});

	it('explains a long wait even when every progress read fails', async () => {
		let clock = 0;
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved, reserved, new Error('Gateway timeout')]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500, slowAfterMs: 1000, now: () => clock });

		await removal.load();
		await removal.releaseAndDelete();

		clock = 600;
		await vi.advanceTimersByTimeAsync(500);

		expect(removal.pollError.value).toBe('Gateway timeout');
		expect(removal.slow.value).toBe(false);

		clock = 1200;
		await vi.advanceTimersByTimeAsync(500);

		expect(removal.phase.value).toBe('releasing');
		expect(removal.slow.value).toBe(true);

		removal.stop();
	});

	it('shows the backend reason when the release request is refused', async () => {
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved]);

		api.release.mockRejectedValueOnce(new Error('Thermostat revision changed or overflowed.'));

		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();
		await removal.releaseAndDelete();

		expect(removal.phase.value).toBe('failed');
		expect(removal.error.value).toBe('Thermostat revision changed or overflowed.');
		expect(api.remove).not.toHaveBeenCalled();
	});

	it('shows the backend reason when the delete itself is refused', async () => {
		const api = transport([configuration(3, [])]);

		api.remove.mockRejectedValueOnce(new Error('Thermostat actuator is reserved: request release.'));

		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();
		await removal.remove();

		expect(removal.phase.value).toBe('failed');
		expect(removal.error.value).toBe('Thermostat actuator is reserved: request release.');
	});

	it('stops polling once stopped, leaving the release to the backend', async () => {
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved, reserved, configuration(5, [])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		await removal.load();
		await removal.releaseAndDelete();

		removal.stop();

		await vi.advanceTimersByTimeAsync(5000);

		expect(api.read).toHaveBeenCalledTimes(2);
		expect(api.remove).not.toHaveBeenCalled();
	});

	// A second click while the fresh read and the release request are in flight must not start a second
	// read and release racing the first.
	it('ignores a repeated click while the release is being prepared', async () => {
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();

		let resolveRelease!: (value: ThermostatRemovalConfiguration) => void;

		api.release.mockImplementationOnce(
			() =>
				new Promise<ThermostatRemovalConfiguration>((resolve) => {
					resolveRelease = resolve;
				})
		);

		const first = removal.releaseAndDelete();

		await vi.advanceTimersByTimeAsync(0);

		expect(removal.preparing.value).toBe(true);

		await removal.releaseAndDelete();
		await removal.releaseAndDelete();

		resolveRelease(configuration(5, [claim('a', 'releasing')]));
		await first;

		expect(api.read).toHaveBeenCalledTimes(2);
		expect(api.release).toHaveBeenCalledTimes(1);
		expect(removal.preparing.value).toBe(false);
		expect(removal.phase.value).toBe('releasing');

		removal.stop();
	});

	// Closing the dialog while the fresh read is pending must not delete the device once the read answers.
	it('does not delete when dismissed while the fresh read is pending', async () => {
		const api = transport([configuration(4, [claim('a', 'reserved')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();

		let resolveRead!: (value: ThermostatRemovalConfiguration) => void;

		api.read.mockImplementationOnce(
			() =>
				new Promise<ThermostatRemovalConfiguration>((resolve) => {
					resolveRead = resolve;
				})
		);

		const pending = removal.releaseAndDelete();

		removal.stop();
		resolveRead(configuration(5, [claim('a', 'released')]));
		await pending;

		expect(api.release).not.toHaveBeenCalled();
		expect(api.remove).not.toHaveBeenCalled();
	});

	// Closing the dialog while the release request is pending must not delete, nor start polling.
	it('does not delete or poll when dismissed while the release request is pending', async () => {
		const api = transport([configuration(4, [claim('a', 'reserved')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		await removal.load();

		let resolveRelease!: (value: ThermostatRemovalConfiguration) => void;

		api.release.mockImplementationOnce(
			() =>
				new Promise<ThermostatRemovalConfiguration>((resolve) => {
					resolveRelease = resolve;
				})
		);

		const pending = removal.releaseAndDelete();

		await vi.advanceTimersByTimeAsync(0);

		removal.stop();
		resolveRelease(configuration(5, []));
		await pending;
		await vi.advanceTimersByTimeAsync(5000);

		expect(api.release).toHaveBeenCalledTimes(1);
		expect(api.read).toHaveBeenCalledTimes(2);
		expect(api.remove).not.toHaveBeenCalled();
	});

	// A release already running when the removal starts (the device was disabled) ends `suspended`, which never
	// lets the delete through. Waiting on it alone would poll forever.
	it('requests the release for a reservation that ends suspended while waiting', async () => {
		const releasing = configuration(6, [claim('a', 'releasing')]);
		const api = transport([releasing, releasing, configuration(7, [claim('a', 'suspended')]), configuration(8, [])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		api.release.mockResolvedValueOnce(configuration(8, [claim('a', 'releasing')]));

		await removal.load();
		await removal.releaseAndDelete();

		expect(api.release).not.toHaveBeenCalled();
		expect(removal.releaseSubmitted.value).toBe(false);

		await vi.advanceTimersByTimeAsync(500);

		expect(api.release).toHaveBeenCalledWith(DEVICE_ID, 7);
		expect(removal.releaseSubmitted.value).toBe(true);
		expect(removal.phase.value).toBe('releasing');
		expect(api.remove).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(500);

		expect(api.release).toHaveBeenCalledTimes(1);
		expect(api.remove).toHaveBeenCalledTimes(1);
		expect(removal.phase.value).toBe('deleted');
	});

	// Suspended although this run requested the release: the device was disabled again. Requesting once more
	// could loop, so the decision goes back to the user.
	it('hands a reservation suspended again after its own release request back to the user', async () => {
		const reserved = configuration(4, [claim('a', 'reserved')]);
		const api = transport([reserved, reserved, configuration(6, [claim('a', 'suspended')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		api.release.mockResolvedValueOnce(configuration(5, [claim('a', 'releasing')]));

		await removal.load();
		await removal.releaseAndDelete();
		await vi.advanceTimersByTimeAsync(500);

		expect(api.release).toHaveBeenCalledTimes(1);
		expect(removal.phase.value).toBe('release_required');
		expect(removal.releaseSubmitted.value).toBe(false);

		await vi.advanceTimersByTimeAsync(5000);

		expect(api.read).toHaveBeenCalledTimes(3);
		expect(api.remove).not.toHaveBeenCalled();
	});

	it('shows the backend reason when the release for a suspended reservation is refused', async () => {
		const releasing = configuration(6, [claim('a', 'releasing')]);
		const api = transport([releasing, releasing, configuration(7, [claim('a', 'suspended')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api, pollMs: 500 });

		api.release.mockRejectedValueOnce(new Error('Thermostat revision changed or overflowed.'));

		await removal.load();
		await removal.releaseAndDelete();
		await vi.advanceTimersByTimeAsync(500);

		expect(removal.phase.value).toBe('failed');
		expect(removal.error.value).toBe('Thermostat revision changed or overflowed.');
		expect(removal.releaseSubmitted.value).toBe(false);
		expect(api.remove).not.toHaveBeenCalled();
	});

	// The dialog tells the user the release continues in the background whenever a release request went out,
	// even when it was dismissed before the request answered and the phase never reached `releasing`.
	it('records a release request as submitted while it is still in flight', async () => {
		const api = transport([configuration(4, [claim('a', 'reserved')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		await removal.load();

		expect(removal.releaseSubmitted.value).toBe(false);

		let resolveRelease!: (value: ThermostatRemovalConfiguration) => void;

		api.release.mockImplementationOnce(
			() =>
				new Promise<ThermostatRemovalConfiguration>((resolve) => {
					resolveRelease = resolve;
				})
		);

		const pending = removal.releaseAndDelete();

		await vi.advanceTimersByTimeAsync(0);

		removal.stop();

		expect(removal.phase.value).toBe('release_required');
		expect(removal.releaseSubmitted.value).toBe(true);

		resolveRelease(configuration(5, [claim('a', 'releasing')]));
		await pending;

		expect(removal.releaseSubmitted.value).toBe(true);
	});

	it('does not record a refused release request as submitted', async () => {
		const api = transport([configuration(4, [claim('a', 'reserved')])]);
		const removal = useThermostatRemoval({ deviceId: DEVICE_ID, transport: api });

		api.release.mockRejectedValueOnce(new Error('Refused.'));

		await removal.load();
		await removal.releaseAndDelete();

		expect(removal.phase.value).toBe('failed');
		expect(removal.releaseSubmitted.value).toBe(false);
	});
});
