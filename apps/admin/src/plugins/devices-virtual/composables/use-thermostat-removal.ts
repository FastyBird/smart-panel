import { type Ref, computed, ref } from 'vue';

import type { components } from '../../../openapi';

export type ThermostatRemovalConfiguration = components['schemas']['DevicesVirtualPluginDataThermostatConfiguration'];
export type ThermostatRemovalClaim = components['schemas']['DevicesVirtualPluginDataThermostatClaim'];

/**
 * - `loading`: reading the thermostat's reservations.
 * - `confirm`: nothing is reserved, the device can be deleted straight away.
 * - `release_required`: actuators are reserved; deleting needs the qualified release first.
 * - `releasing`: release requested; waiting until the runtime proves every output OFF with no pending ON command.
 * - `deleting`, `deleted`: the device delete request and its outcome.
 * - `failed`: a request was refused; `error` holds the backend's reason.
 */
export type ThermostatRemovalPhase = 'loading' | 'confirm' | 'release_required' | 'releasing' | 'deleting' | 'deleted' | 'failed';

export interface ThermostatRemovalTransport {
	/** The thermostat configuration, or `null` when the device has none (not a virtual thermostat). */
	read(id: string): Promise<ThermostatRemovalConfiguration | null>;
	/** Requests the qualified release through the plugin's existing release endpoint. */
	release(id: string, expectedRevision: number): Promise<ThermostatRemovalConfiguration>;
	/** Deletes the device. Rejects with the backend's reason while a reservation remains. */
	remove(id: string): Promise<void>;
}

export interface UseThermostatRemovalOptions {
	deviceId: string;
	transport: ThermostatRemovalTransport;
	/** How often the release progress is read. */
	pollMs?: number;
	/** After this long without proof, the dialog explains what the release is waiting for. */
	slowAfterMs?: number;
	/** Shown when a failure carries no reason of its own. */
	fallbackError?: string;
	now?: () => number;
}

export interface UseThermostatRemoval {
	phase: Ref<ThermostatRemovalPhase>;
	/** Reservations still held (every state except `released`). */
	claims: Ref<ThermostatRemovalClaim[]>;
	error: Ref<string | null>;
	/** A poll failed; the release keeps going and polling continues. */
	pollError: Ref<string | null>;
	/** The release has been waiting longer than `slowAfterMs`. */
	slow: Ref<boolean>;
	/** A reservation whose endpoint is gone cannot prove OFF; it must be restored first. */
	hasMissing: Ref<boolean>;
	/** A new configuration reserved the actuators again while the release was pending. */
	reservedAgain: Ref<boolean>;
	/** The fresh read and the release request behind "Release and delete" are in flight. */
	preparing: Ref<boolean>;
	/**
	 * This run sent a release request that still stands. Set as the request goes out, so a dismissal while it is
	 * in flight still knows the backend may hold the demand; cleared when the request fails or the demand lapses.
	 */
	releaseSubmitted: Ref<boolean>;
	load(): Promise<void>;
	/** Requests release when needed, waits for proof, then deletes the device. */
	releaseAndDelete(): Promise<void>;
	/** Deletes a device that holds no reservations. */
	remove(): Promise<void>;
	/** Stops polling. The backend keeps the release demand. */
	stop(): void;
}

/**
 * Delete flow for a virtual thermostat. The backend refuses to delete a thermostat while it reserves actuators,
 * and only the runtime may release them, after it has confirmed each output OFF and drained pending ON commands.
 * This never deletes before the backend reports that no reservation remains, so the safety guards stay the only
 * authority; it just requests the release, shows its progress, and finishes the delete once the release is proven.
 */
export function useThermostatRemoval(options: UseThermostatRemovalOptions): UseThermostatRemoval {
	const pollMs = options.pollMs ?? 2000;
	const slowAfterMs = options.slowAfterMs ?? 60_000;
	const now = options.now ?? (() => Date.now());
	const message = (failure: unknown): string =>
		failure instanceof Error && failure.message ? failure.message : (options.fallbackError ?? 'Request failed.');

	const phase = ref<ThermostatRemovalPhase>('loading');
	const claims = ref<ThermostatRemovalClaim[]>([]);
	const error = ref<string | null>(null);
	const pollError = ref<string | null>(null);
	const slow = ref<boolean>(false);
	const reservedAgain = ref<boolean>(false);
	const preparing = ref<boolean>(false);
	const releaseSubmitted = ref<boolean>(false);

	let timer: ReturnType<typeof setTimeout> | null = null;
	let releaseStartedAt = 0;
	let stopped = false;

	const hasMissing = computed<boolean>(() => claims.value.some((claim) => claim.state === 'missing'));

	const retained = (configuration: ThermostatRemovalConfiguration | null): ThermostatRemovalClaim[] =>
		(configuration?.actuators ?? []).filter((claim) => claim.state !== 'released');

	const clearTimer = (): void => {
		if (timer !== null) {
			clearTimeout(timer);
			timer = null;
		}
	};

	const deleteDevice = async (): Promise<void> => {
		clearTimer();

		if (stopped) {
			return;
		}
		phase.value = 'deleting';
		error.value = null;

		try {
			await options.transport.remove(options.deviceId);

			phase.value = 'deleted';
		} catch (failure: unknown) {
			phase.value = 'failed';
			error.value = message(failure);
		}
	};

	const schedule = (): void => {
		clearTimer();

		if (stopped) {
			return;
		}

		timer = setTimeout(() => {
			timer = null;
			void poll();
		}, pollMs);
	};

	const poll = async (): Promise<void> => {
		if (stopped || phase.value !== 'releasing') {
			return;
		}

		let configuration: ThermostatRemovalConfiguration | null;

		try {
			configuration = await options.transport.read(options.deviceId);
		} catch (failure: unknown) {
			if (stopped || phase.value !== 'releasing') {
				return;
			}

			pollError.value = message(failure);
			// The wait goes on through failed reads, so the long-wait guidance must still appear.
			slow.value = now() - releaseStartedAt >= slowAfterMs;
			schedule();

			return;
		}

		if (stopped || phase.value !== 'releasing') {
			return;
		}

		pollError.value = null;
		claims.value = retained(configuration);

		if (claims.value.length === 0) {
			await deleteDevice();

			return;
		}

		// A new configuration reserved the actuators again, so the requested release no longer stands.
		// Waiting on would never finish; hand the decision back to the user.
		if (claims.value.some((claim) => claim.state === 'reserved')) {
			phase.value = 'release_required';
			reservedAgain.value = true;
			releaseSubmitted.value = false;

			return;
		}

		// A release that was already running when the removal started (the device was disabled) ends `suspended`,
		// not `released`. Only an explicit release request turns it into a release the delete can wait for.
		if (claims.value.some((claim) => claim.state === 'suspended')) {
			if (releaseSubmitted.value || configuration === null) {
				// Suspended despite this run's own request: the device was disabled again. Hand it back to the user.
				phase.value = 'release_required';
				releaseSubmitted.value = false;

				return;
			}

			releaseSubmitted.value = true;

			try {
				const released = await options.transport.release(options.deviceId, configuration.revision);

				if (stopped || phase.value !== 'releasing') {
					return;
				}

				claims.value = retained(released);
			} catch (failure: unknown) {
				if (stopped || phase.value !== 'releasing') {
					return;
				}

				releaseSubmitted.value = false;
				phase.value = 'failed';
				error.value = message(failure);

				return;
			}

			if (claims.value.length === 0) {
				await deleteDevice();

				return;
			}
		}

		slow.value = now() - releaseStartedAt >= slowAfterMs;
		schedule();
	};

	const load = async (): Promise<void> => {
		phase.value = 'loading';
		error.value = null;

		try {
			const configuration = await options.transport.read(options.deviceId);

			if (stopped) {
				return;
			}

			claims.value = retained(configuration);
			phase.value = claims.value.length === 0 ? 'confirm' : 'release_required';
		} catch (failure: unknown) {
			if (stopped) {
				return;
			}

			phase.value = 'failed';
			error.value = message(failure);
		}
	};

	const releaseAndDelete = async (): Promise<void> => {
		// One preparation at a time: a second click would read and release again, racing the first.
		if (preparing.value || stopped || (phase.value !== 'release_required' && phase.value !== 'failed')) {
			return;
		}

		preparing.value = true;
		error.value = null;
		pollError.value = null;
		slow.value = false;
		reservedAgain.value = false;
		releaseSubmitted.value = false;

		try {
			// Read fresh: the revision fences the release request, and the reservations may have changed meanwhile.
			const configuration = await options.transport.read(options.deviceId);

			// Dismissed while reading: nothing is requested and nothing is deleted.
			if (stopped) {
				return;
			}

			claims.value = retained(configuration);

			if (configuration === null || claims.value.length === 0) {
				await deleteDevice();

				return;
			}

			// Ask only when a reservation is not already on its way out. Another request would bump the revision
			// and restart nothing the runtime is not already doing.
			if (claims.value.some((claim) => claim.state === 'reserved' || claim.state === 'suspended')) {
				releaseSubmitted.value = true;

				const released = await options.transport.release(options.deviceId, configuration.revision);

				// Dismissed while the release was being requested: the backend keeps the demand, but the device
				// is only deleted when the user asks again.
				if (stopped) {
					return;
				}

				claims.value = retained(released);
			}
		} catch (failure: unknown) {
			if (stopped) {
				return;
			}

			// The release request was refused, so no demand from this run stands.
			releaseSubmitted.value = false;
			phase.value = 'failed';
			error.value = message(failure);

			return;
		} finally {
			preparing.value = false;
		}

		releaseStartedAt = now();
		phase.value = 'releasing';

		if (claims.value.length === 0) {
			await deleteDevice();

			return;
		}

		schedule();
	};

	const remove = async (): Promise<void> => {
		if (stopped || phase.value !== 'confirm') {
			return;
		}

		await deleteDevice();
	};

	const stop = (): void => {
		stopped = true;
		clearTimer();
	};

	return { phase, claims, error, pollError, slow, hasMissing, reservedAgain, preparing, releaseSubmitted, load, releaseAndDelete, remove, stop };
}
