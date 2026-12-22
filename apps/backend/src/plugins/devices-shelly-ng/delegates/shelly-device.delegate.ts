import {
	Cct,
	CharacteristicValue,
	Cover,
	Device,
	DevicePower,
	Em,
	Em1,
	Em1Data,
	EmData,
	Humidity,
	Input,
	Light,
	MultiProfileDevice,
	Pm1,
	Rgb,
	Rgbw,
	Switch,
	Temperature,
} from 'shellies-ds9';

import { EventEmitter2 } from '@nestjs/event-emitter';

import { ExtensionLoggerService, createExtensionLogger } from '../../../common/logger';
import { nextSampleIngress } from '../../../modules/devices/services/property-sample-ingress';
import { ShellyRawSample, shellySampleEvidence } from '../contracts/native-temperature.contract';
import {
	ShellyProtectiveCommand,
	ShellyProtectiveCommandResult,
	ShellyProtectiveQualification,
	protectiveReadiness,
} from '../contracts/protective-switch.contract';
import {
	ComponentType,
	DESCRIPTORS,
	DEVICES_SHELLY_NG_PLUGIN_NAME,
	DeviceDescriptor,
	DeviceProfile,
} from '../devices-shelly-ng.constants';
import { DevicesShellyNgException } from '../devices-shelly-ng.exceptions';
import { GuardedShellyRpcHandler } from '../services/guarded-shelly-rpc';
import { ShellyCoverOrderingService } from '../services/shelly-cover-ordering.service';
import { ShellyCoverSession } from '../services/shelly-cover-session';
import { ShellyCoverTelemetry, coverDeltaNeedsRefresh } from '../services/shelly-cover-telemetry';
import { ShellyGuardRpcSession } from '../services/shelly-guard-rpc-session';
import { emitFlattenedValue } from '../utils/transform.utils';

type SupportedComponent =
	| Switch
	| Light
	| Rgb
	| Rgbw
	| Cct
	| Cover
	| Input
	| DevicePower
	| Humidity
	| Temperature
	| Pm1
	| Em
	| EmData
	| Em1
	| Em1Data;

export type ShellyValueOrigin = 'notify' | 'poll';

export class ShellyDeviceDelegate extends EventEmitter2 {
	private readonly logger: ExtensionLoggerService = createExtensionLogger(
		DEVICES_SHELLY_NG_PLUGIN_NAME,
		'ShellyDeviceDelegate',
	);

	public connected: boolean = false;
	public disconnectedAt: number | null = null;

	public components: Map<string, SupportedComponent> = new Map();

	public switches: Map<number, Switch> = new Map();

	public lights: Map<number, Light> = new Map();

	public rgb: Map<number, Rgb> = new Map();

	public rgbw: Map<number, Rgbw> = new Map();

	public cct: Map<number, Cct> = new Map();

	public covers: Map<number, Cover> = new Map();

	public inputs: Map<number, Input> = new Map();

	public devPwr: Map<number, DevicePower> = new Map();

	public humidity: Map<number, Humidity> = new Map();

	public temperature: Map<number, Temperature> = new Map();

	public pm1: Map<number, Pm1> = new Map();

	public em: Map<number, Em> = new Map();

	public emData: Map<number, EmData> = new Map();

	public em1: Map<number, Em1> = new Map();

	public em1Data: Map<number, Em1Data> = new Map();

	/**
	 * The descriptor that matched this device's model. Stored on construction so callers
	 * (e.g. `DelegatesManagerService.determineCategory`) can read the canonical category
	 * list directly instead of inferring from which component maps the lib happened to
	 * populate — for sensor-only devices like the PM Mini Gen3, the lib may not expose a
	 * component the heuristic checks against, falling through to `GENERIC`.
	 */
	public readonly descriptor: DeviceDescriptor | null;

	private changeHandlers: Map<string, (char: string, val: CharacteristicValue) => void> = new Map();

	/**
	 * Native status notifications and an HTTP poll both update components synchronously.  Keep
	 * the origin in this tiny synchronous window; it must never span the RPC await.
	 */
	private connectionGeneration = 0;
	private protectiveGeneration = 0;
	private readonly sampleComponentKeys = new Set<string>();
	private sampleBindingGeneration = 0;
	private coverTelemetry: ShellyCoverTelemetry | undefined;
	private coverTelemetryRpc: GuardedShellyRpcHandler | undefined;

	private applyingPollComponent: string | null = null;

	/**
	 * A notification revision is captured before an HTTP poll starts.  A component which
	 * receives a notification while that request is in flight must not be overwritten by the
	 * older poll response.
	 */
	private readonly notificationRevisions: Map<string, number> = new Map();

	/**
	 * The library processes a statusUpdate before this delegate observes the public event. Keep
	 * the characteristics it already emitted from that synchronous turn so the status listener
	 * can forward only equal values which Component.update() deliberately suppresses.
	 */
	private readonly changedNotificationCharacteristics: Map<string, Set<string>> = new Map();

	private clearChangedNotificationCharacteristicsQueued: boolean = false;

	constructor(private shelly: Device) {
		super();

		let isKnown = false;
		let matchedDescriptor: DeviceDescriptor | null = null;

		Object.values(DESCRIPTORS).forEach((DESCRIPTOR): void => {
			if (DESCRIPTOR.models.includes(this.shelly.model.toUpperCase())) {
				isKnown = true;
				matchedDescriptor = DESCRIPTOR;

				this.connected = this.shelly.rpcHandler.connected;

				this.shelly.rpcHandler
					.on('connect', this.handleConnect)
					.on('disconnect', this.handleDisconnect)
					.on('request', this.handleRequest)
					.on('statusUpdate', this.handleStatusUpdate)
					.on('event', this.handleEvent);

				DESCRIPTOR.components.forEach((componentSpec): void => {
					for (const id of componentSpec.ids) {
						const componentKey = `${componentSpec.type}:${id}`;

						if (!this.shelly.hasComponent(componentKey)) {
							continue;
						}

						const component = this.shelly.getComponent(componentKey);

						if (typeof component === 'undefined') {
							throw new Error(`Missing component ${componentKey}`);
						}

						if (!(component instanceof componentSpec.cls)) {
							this.logger.warn(
								`Component key=${componentKey} for device=${this.shelly.id} is not instance of expected class`,
							);

							continue;
						}

						if (componentSpec.type === ComponentType.SWITCH) {
							if (this.shelly instanceof MultiProfileDevice && this.shelly.profile !== String(DeviceProfile.SWITCH)) {
								continue;
							}

							this.switches.set(id, component as unknown as Switch);
						} else if (componentSpec.type === ComponentType.COVER) {
							if (this.shelly instanceof MultiProfileDevice && this.shelly.profile !== String(DeviceProfile.COVER)) {
								continue;
							}

							this.covers.set(id, component as unknown as Cover);
						} else if (componentSpec.type === ComponentType.LIGHT) {
							if (
								this.shelly instanceof MultiProfileDevice &&
								this.shelly.profile !== String(DeviceProfile.LIGHT) &&
								this.shelly.profile !== String(DeviceProfile.RGB_X2_LIGHT)
							) {
								continue;
							}

							this.lights.set(id, component as unknown as Light);
						} else if (componentSpec.type === ComponentType.RGB) {
							if (
								this.shelly instanceof MultiProfileDevice &&
								this.shelly.profile !== String(DeviceProfile.RGB) &&
								this.shelly.profile !== String(DeviceProfile.RGB_CCT) &&
								this.shelly.profile !== String(DeviceProfile.RGB_X2_LIGHT)
							) {
								continue;
							}

							this.rgb.set(id, component as unknown as Rgb);
						} else if (componentSpec.type === ComponentType.RGBW) {
							if (this.shelly instanceof MultiProfileDevice && this.shelly.profile !== String(DeviceProfile.RGBW)) {
								continue;
							}

							this.rgbw.set(id, component as unknown as Rgbw);
						} else if (componentSpec.type === ComponentType.CCT) {
							if (
								this.shelly instanceof MultiProfileDevice &&
								this.shelly.profile !== String(DeviceProfile.RGB_CCT) &&
								this.shelly.profile !== String(DeviceProfile.CCT_X2)
							) {
								continue;
							}

							this.cct.set(id, component as unknown as Cct);
						} else if (componentSpec.type === ComponentType.PM1) {
							this.pm1.set(id, component as unknown as Pm1);
						} else if (componentSpec.type === ComponentType.INPUT) {
							this.inputs.set(id, component as unknown as Input);
						} else if (componentSpec.type === ComponentType.DEVICE_POWER) {
							this.devPwr.set(id, component as unknown as DevicePower);
						} else if (componentSpec.type === ComponentType.HUMIDITY) {
							this.humidity.set(id, component as unknown as Humidity);
						} else if (componentSpec.type === ComponentType.TEMPERATURE) {
							this.temperature.set(id, component as unknown as Temperature);
						} else if (componentSpec.type === ComponentType.EM) {
							this.em.set(id, component as unknown as Em);
						} else if (componentSpec.type === ComponentType.EM_DATA) {
							this.emData.set(id, component as unknown as EmData);
						} else if (componentSpec.type === ComponentType.EM1) {
							this.em1.set(id, component as unknown as Em1);
						} else if (componentSpec.type === ComponentType.EM1_DATA) {
							this.em1Data.set(id, component as unknown as Em1Data);
						}

						this.components.set(componentKey, component);

						const handler = (char: string, val: CharacteristicValue): void =>
							this.handleChange(componentKey, char, val);

						this.changeHandlers.set(componentKey, handler);

						component.on('change', handler);

						this.components.set(componentKey, component);
					}
				});

				return;
			}
		});

		if (!isKnown) {
			throw new DevicesShellyNgException('Device is not supported.');
		}

		this.descriptor = matchedDescriptor;
	}

	/**
	 * Capture a connected guarded RPC handler and switch instance under the current connection generation.
	 * Handler/component replacement, reconnect or a changed device identity invalidates the session source.
	 */
	prepareGuardRpcSession(
		componentId: number,
		qualification: ShellyProtectiveQualification,
		isCurrent: () => boolean,
	): ShellyGuardRpcSession | null {
		const rpc = this.shelly.rpcHandler;
		const component = this.switches.get(componentId);
		if (!(rpc instanceof GuardedShellyRpcHandler) || !component || !rpc.connected) return null;
		const generation = this.connectionGeneration;
		return new ShellyGuardRpcSession(
			rpc,
			componentId,
			qualification,
			() =>
				isCurrent() &&
				this.shelly.rpcHandler === rpc &&
				generation === this.connectionGeneration &&
				this.switches.get(componentId) === component &&
				this.shelly.id === qualification.deviceId &&
				this.shelly.model === qualification.model,
		);
	}

	revokePendingProtectiveOn(): void {
		this.protectiveGeneration++;
	}

	/** A finite timeout is unknown execution, never output or cancellation proof. */
	async protectiveSwitch(
		componentId: number,
		command: ShellyProtectiveCommand,
		timeoutMs: number,
		isAdmitted?: () => boolean,
	): Promise<ShellyProtectiveCommandResult> {
		if (command.on && (!isAdmitted || !(this.shelly.rpcHandler instanceof GuardedShellyRpcHandler)))
			return { outcome: 'refused', reasons: ['guarded_command_authority_missing'] };
		if (!command.on) this.protectiveGeneration++;
		const protectiveGeneration = this.protectiveGeneration;
		const component = this.switches.get(componentId);
		if (!component || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
			return { outcome: 'refused', reasons: ['invalid_component_or_timeout'] };
		}
		const generation = this.connectionGeneration;
		const expiresAt = Date.now() + timeoutMs;
		const guard = (): boolean =>
			Date.now() < expiresAt &&
			generation === this.connectionGeneration &&
			protectiveGeneration === this.protectiveGeneration &&
			this.switches.get(componentId) === component &&
			(isAdmitted?.() ?? !command.on);
		if (command.on) {
			const info = await this.rpcWithTimeout(() => this.shelly.shelly.getDeviceInfo(), timeoutMs);
			if (generation !== this.connectionGeneration)
				return { outcome: 'refused', reasons: ['connection_generation_changed'] };
			if (!info.ok) return { outcome: 'refused', reasons: ['firmware_identity_unavailable'] };
			const firmware = info.value.fw_id;
			const reasons = [
				...protectiveReadiness(
					{ deviceId: info.value.id, model: info.value.model, firmware },
					componentId,
					command.qualification,
				),
			];
			const bounds = command.qualification.testedLeaseSeconds;
			if (
				!Number.isFinite(command.leaseSeconds) ||
				command.leaseSeconds < bounds.min ||
				command.leaseSeconds > bounds.max
			) {
				reasons.push('lease_outside_qualified_bounds');
			}
			if (reasons.length) return { outcome: 'refused', reasons };
		}
		if (!guard()) return { outcome: 'refused', reasons: ['command_authority_expired'] };
		const invoke = () => (command.on ? component.set(true, command.leaseSeconds) : component.set(false));
		const rpc = this.shelly.rpcHandler;
		const response = await this.rpcWithTimeout(
			() => (rpc instanceof GuardedShellyRpcHandler ? rpc.withSendGuard(guard, invoke) : invoke()),
			timeoutMs,
		);
		if (generation !== this.connectionGeneration || !response.ok || typeof response.value?.was_on !== 'boolean') {
			return { outcome: 'unknown', outputConfirmed: false, pendingOnDrained: false };
		}
		return { outcome: 'accepted', wasOn: response.value.was_on, outputConfirmed: false, pendingOnDrained: false };
	}

	private readonly coverSessions = new Map<number, ShellyCoverSession>();
	/** Session identity remains pinned across action and distinct post-response status RPCs. */
	prepareCoverSession(
		componentKey: string,
		canonicalMac: string,
		ordering: ShellyCoverOrderingService,
	): ShellyCoverSession | null {
		const match = /^cover:(\d+)$/.exec(componentKey);
		const rpc = this.shelly.rpcHandler;
		if (
			!match ||
			!(rpc instanceof GuardedShellyRpcHandler) ||
			!rpc.connected ||
			!canonicalMac ||
			this.shelly.macAddress?.toUpperCase() !== canonicalMac.toUpperCase()
		)
			return null;
		const id = Number(match[1]);
		const component = this.covers.get(id);
		if (!component) return null;
		const old = this.coverSessions.get(id);
		// Never replace an uncertain session merely because a newer request wants to use it.
		if (old?.identityIsCurrent()) return old;
		const generation = this.connectionGeneration;
		const model = this.shelly.model;
		const session = new ShellyCoverSession(
			rpc,
			id,
			() =>
				this.shelly.rpcHandler === rpc &&
				generation === this.connectionGeneration &&
				this.shelly.model === model &&
				this.shelly.macAddress?.toUpperCase() === canonicalMac.toUpperCase() &&
				this.covers.get(id) === component,
			ordering,
			`${canonicalMac.toUpperCase()}|cover:${id}`,
		);
		this.coverSessions.set(id, session);
		return session;
	}
	/** A connection lease is independent of a session's revocable command authority. */
	captureCoverRecoveryConnection(componentKey: string, canonicalMac: string) {
		const match = /^cover:(\d+)$/.exec(componentKey);
		const rpc = this.shelly.rpcHandler;
		const component = match ? this.covers.get(Number(match[1])) : null;
		if (
			!component ||
			!(rpc instanceof GuardedShellyRpcHandler) ||
			!rpc.connected ||
			this.shelly.macAddress?.toUpperCase() !== canonicalMac.toUpperCase()
		)
			return null;
		const generation = this.connectionGeneration;
		return {
			revision: generation,
			isCurrent: () =>
				rpc === this.shelly.rpcHandler &&
				rpc.connected &&
				this.connectionGeneration === generation &&
				this.covers.get(Number(match[1])) === component &&
				this.shelly.macAddress?.toUpperCase() === canonicalMac.toUpperCase(),
		};
	}
	retireCoverSession(componentKey: string): void {
		this.coverSessions.get(Number(componentKey.split(':')[1]))?.retire();
	}
	/** Retire authority permanently. A detached fresh session is installed only after audited CAS success. */
	beginCoverRecoverySession(componentKey: string, canonicalMac: string, ordering: ShellyCoverOrderingService) {
		const id = Number(componentKey.split(':')[1]);
		const old = this.coverSessions.get(id);
		old?.retire();
		if (old?.hasActiveDispatch()) throw new Error('Cover has active local dispatch');
		this.coverSessions.delete(id);
		const fresh = this.prepareCoverSession(componentKey, canonicalMac, ordering);
		if (!fresh) throw new Error('Current guarded cover session unavailable');
		this.coverSessions.delete(id);
		return {
			session: fresh,
			isCurrent: () => fresh.identityIsCurrent() && !this.coverSessions.has(id),
			install: () => {
				if (!fresh.identityIsCurrent() || this.coverSessions.has(id)) throw new Error('Cover recovery session changed');
				this.coverSessions.set(id, fresh);
			},
			dispose: () => {
				if (this.coverSessions.get(id) === fresh && !fresh.identityIsCurrent()) this.coverSessions.delete(id);
				if (this.coverSessions.get(id) !== fresh) fresh.retire();
			},
		};
	}
	/** Strict ordinary lighting: exact explicit effects, guarded at every actual SDK send. */
	prepareLightingCommand(
		componentKey: string,
		on: boolean,
		brightness?: number,
	): {
		isCurrent(): boolean;
		dispatch(isAdmitted: () => boolean): Promise<boolean>;
	} | null {
		const match = /^(switch|light):(\d+)$/.exec(componentKey);
		const rpc = this.shelly.rpcHandler;
		if (!match || !(rpc instanceof GuardedShellyRpcHandler) || !rpc.connected) return null;
		const id = Number(match[2]);
		const components = match[1] === 'switch' ? this.switches : this.lights;
		const component = components.get(id);
		if (!component || (match[1] === 'switch' && brightness !== undefined)) return null;
		const generation = this.connectionGeneration;
		const model = this.shelly.model;
		const isCurrent = (): boolean =>
			this.shelly.rpcHandler === rpc &&
			rpc.connected &&
			generation === this.connectionGeneration &&
			this.shelly.model === model &&
			components.get(id) === component;
		return {
			isCurrent,
			dispatch: async (isAdmitted): Promise<boolean> => {
				const guard = (): boolean => isCurrent() && isAdmitted();
				if (!guard()) return false;
				try {
					await rpc.withSendGuard(guard, () =>
						component instanceof Light ? component.set(on, brightness) : component.set(on),
					);

					// The device confirmed the command, even if the answer came after the caller's deadline.
					return true;
				} catch (error) {
					this.logger.error(`Command for ${componentKey} failed`, {
						message: error instanceof Error ? error.message : String(error),
					});

					return false;
				}
			},
		};
	}

	/** Read cached public switch metadata only; this never performs an RPC or changes output. */
	captureThermostatSetupMetadata(componentId: number) {
		const component = this.switches.get(componentId),
			config = component?.config;
		if (!this.connected || !this.rpcConnected || !config || !this.shelly.firmware.id) return null;
		const allowed = [
			'id',
			'name',
			'in_mode',
			'in_locked',
			'initial_state',
			'auto_on',
			'auto_on_delay',
			'auto_off',
			'auto_off_delay',
			'autorecover_voltage_errors',
			'input_id',
			'power_limit',
			'voltage_limit',
			'undervoltage_limit',
			'current_limit',
			'reverse',
		];
		if (
			Object.entries(config).some(
				([key, value]) =>
					!allowed.includes(key) ||
					(value !== null && !['string', 'boolean', 'number'].includes(typeof value)) ||
					(typeof value === 'number' && !Number.isFinite(value)),
			)
		)
			return null;
		if (
			config.id !== componentId ||
			typeof config.auto_on !== 'boolean' ||
			typeof config.auto_off !== 'boolean' ||
			!config.initial_state ||
			!config.in_mode
		)
			return null;
		const json = JSON.stringify(config),
			firmware = this.shelly.firmware.id;
		return {
			device_hardware_id: this.shelly.id,
			firmware,
			switch_configuration_json: json,
			isCurrent: () =>
				this.connected &&
				this.rpcConnected &&
				this.switches.get(componentId) === component &&
				JSON.stringify(component.config) === json &&
				this.shelly.firmware.id === firmware,
		};
	}

	public get id(): string {
		return this.shelly.id;
	}

	/**
	 * Returns whether the underlying WebSocket reports itself as connected.
	 */
	public get guardedTransportActive(): boolean {
		return this.shelly.rpcHandler instanceof GuardedShellyRpcHandler && this.shelly.rpcHandler.connected;
	}

	public get rpcConnected(): boolean {
		return this.shelly.rpcHandler.connected;
	}

	/**
	 * Sends a lightweight RPC request (Shelly.GetDeviceInfo) to verify the device
	 * is actually responsive. Resolves to true if the device responds, false otherwise.
	 */
	async ping(timeoutMs: number = 5_000): Promise<boolean> {
		return (await this.rpcWithTimeout(() => this.shelly.rpcHandler.request('Shelly.GetDeviceInfo'), timeoutMs)).ok;
	}

	/** An explicit RPC read publishes the same raw output report as a native status notification. */
	async requestSwitchOutput(
		componentId: number,
		canonicalMac: string | null,
		dispatching: () => void,
		bound: () => boolean,
		revisionCurrent: () => boolean,
	): Promise<boolean> {
		const key = `switch:${componentId}`;
		const component = this.switches.get(componentId);
		const rpc = this.shelly.rpcHandler;
		const generation = this.connectionGeneration;
		const binding = this.sampleBindingGeneration;
		const revision = this.notificationRevisions.get(key) ?? 0;
		const current = () =>
			bound() &&
			this.connected &&
			rpc.connected &&
			rpc === this.shelly.rpcHandler &&
			generation === this.connectionGeneration &&
			binding === this.sampleBindingGeneration &&
			this.sampleComponentKeys.has(key) &&
			this.switches.get(componentId) === component &&
			(!canonicalMac || canonicalMac.toUpperCase() === this.shelly.macAddress?.toUpperCase());
		// The normal WebSocket handler exposes the physical send boundary, including an SDK connect wait and digest retry.
		if (!component || !(rpc instanceof GuardedShellyRpcHandler) || !current()) return false;
		let observedAt: Date | undefined;
		let ingressSequence: number | undefined;
		let pending = true;
		const expires = Date.now() + 5000;
		const result = await this.rpcWithTimeout(
			() =>
				rpc.withSendGuard(
					() => pending && Date.now() < expires && current(),
					() => rpc.request<Record<string, unknown>>('Switch.GetStatus', { id: componentId }),
					() => {
						if (observedAt) return;
						dispatching();
						observedAt = new Date();
						ingressSequence = nextSampleIngress();
					},
				),
			5000,
		);
		pending = false;
		if (!observedAt || ingressSequence === undefined) return false;
		if (!result.ok || !current() || !revisionCurrent() || (this.notificationRevisions.get(key) ?? 0) !== revision)
			return true;
		const status = result.value;
		if (
			!status ||
			status.id !== componentId ||
			typeof status.output !== 'boolean' ||
			(status.errors !== undefined && (!Array.isArray(status.errors) || status.errors.length))
		)
			return true;
		this.notificationRevisions.set(key, revision + 1);
		this.emitRawSample(
			key,
			{ output: status.output },
			{
				...shellySampleEvidence(undefined, observedAt),
				ingressSequence,
				sourceIsCurrent: current,
				isCurrent: () => current() && this.notificationRevisions.get(key) === revision + 1,
			},
		);
		return true;
	}

	/**
	 * Polls the device with the public Shelly.GetStatus API.  The library's loadStatus()
	 * cannot distinguish a poll update from a concurrent WebSocket notification, so apply the
	 * response ourselves in a synchronous poll-only context after the bounded RPC completes.
	 */
	async pollStatus(timeoutMs: number = 10_000, isCurrent: () => boolean = () => true): Promise<boolean> {
		if (!this.shelly.rpcHandler.connected) {
			return false;
		}

		const observedAt = new Date();
		// Numbered when the poll starts: a poll begun before a proof boundary never answers it.
		const ingressSequence = nextSampleIngress();
		const generation = this.connectionGeneration;
		const revisionsAtStart = new Map(this.notificationRevisions);
		const result = await this.rpcWithTimeout(() => this.shelly.shelly.getStatus(), timeoutMs);

		if (!result.ok || !isCurrent() || generation !== this.connectionGeneration) {
			return false;
		}

		for (const [componentKey, values] of Object.entries(result.value)) {
			if (!isCurrent() || typeof values !== 'object' || values === null) {
				continue;
			}

			const componentValues = values as unknown as Record<string, unknown>;

			// A newer notification is authoritative for the whole component.  Do not mutate
			// the cached component and merely suppress its event afterwards: that would leave
			// the next notification comparing against stale state.
			if ((this.notificationRevisions.get(componentKey) ?? 0) !== (revisionsAtStart.get(componentKey) ?? 0)) {
				continue;
			}

			this.emitRawSample(componentKey, componentValues, {
				...shellySampleEvidence((result.value as unknown as Record<string, unknown>).ts, observedAt),
				ingressSequence,
			});
			const component = this.shelly.getComponent(componentKey);

			if (!component) {
				continue;
			}

			this.applyingPollComponent = componentKey;

			try {
				component.update(componentValues);
			} catch {
				return false;
			} finally {
				this.applyingPollComponent = null;
			}
		}

		for (const key of this.sampleComponentKeys) {
			if (!isCurrent() || generation !== this.connectionGeneration) return false;
			if (
				!Object.hasOwn(result.value, key) &&
				(this.notificationRevisions.get(key) ?? 0) === (revisionsAtStart.get(key) ?? 0)
			) {
				this.emitRawSample(
					key,
					{ errors: ['source_missing'] },
					{ ...shellySampleEvidence(undefined, observedAt), ingressSequence },
				);
			}
		}
		return true;
	}

	/**
	 * Runs a lazily-created promise with a timeout guard. The factory is only
	 * called after the connected check, avoiding orphaned in-flight promises.
	 */
	private async rpcWithTimeout<T>(
		factory: () => PromiseLike<T>,
		timeoutMs: number,
	): Promise<{ ok: true; value: T } | { ok: false }> {
		if (!this.shelly.rpcHandler.connected) {
			return { ok: false };
		}

		let timer: NodeJS.Timeout | undefined;

		try {
			const value = await Promise.race([
				factory(),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => reject(new Error('RPC timeout')), timeoutMs);
				}),
			]);

			return { ok: true, value };
		} catch {
			return { ok: false };
		} finally {
			if (timer) {
				clearTimeout(timer);
			}
		}
	}

	/**
	 * Triggers an immediate reconnection attempt via the library's public API.
	 * Resets backoff and terminates the current socket.
	 */
	forceReconnect(): void {
		this.logger.warn(`Forcing reconnection for device=${this.shelly.id}`, { resource: this.shelly.id });

		const handler = this.shelly.rpcHandler as unknown as { reconnect?: () => void };

		if (handler.reconnect) {
			handler.reconnect();
		}
	}

	private handleConnect = (): void => {
		this.connectionGeneration++;
		this.logger.log(`Device=${this.shelly.id} connected`, { resource: this.shelly.id });

		this.connected = true;
		this.disconnectedAt = null;

		this.emit('connected', true);
	};

	private handleDisconnect = (code: number, reason: string, reconnectIn: number | null): void => {
		this.connectionGeneration++;
		const details = reason.length > 0 ? 'reason: ' + reason : 'code: ' + code;

		if (this.connected) {
			this.logger.warn(`Device=${this.shelly.id} disconnected, ${details}`, { resource: this.shelly.id });
		} else {
			this.logger.warn(`Connection with device=${this.shelly.id} failed, ${details}`, { resource: this.shelly.id });
		}

		if (reconnectIn !== null) {
			let msg = `Reconnecting with device=${this.shelly.id} in `;

			if (reconnectIn < 60 * 1000) {
				msg += Math.floor(reconnectIn / 1000) + ' second(s)';
			} else if (reconnectIn < 60 * 60 * 1000) {
				msg += Math.floor(reconnectIn / (60 * 1000)) + ' minute(s)';
			} else {
				msg += Math.floor(reconnectIn / (60 * 60 * 1000)) + ' hour(s)';
			}

			this.logger.log(msg, { resource: this.shelly.id });
		}

		this.connected = false;
		this.disconnectedAt = Date.now();

		this.emit('connected', false);
	};

	private handleRequest = (_method: string): void => {
		// Intentionally empty
	};

	private handleEvent = (params: unknown): void => {
		this.emit('event', params);
	};

	public emitNotificationEvent(params: unknown): void {
		this.emit('event', params);
	}

	private handleChange = (compKey: string, char: string, val: CharacteristicValue): void => {
		const origin: ShellyValueOrigin = this.applyingPollComponent === compKey ? 'poll' : 'notify';

		if (origin === 'notify') {
			this.notificationRevisions.set(compKey, (this.notificationRevisions.get(compKey) ?? 0) + 1);
			this.rememberChangedNotificationCharacteristic(compKey, char);
		}

		// Flatten object characteristics (e.g. `aenergy: { total, ... }`, `battery: { percent, ... }`)
		// so handlers keyed on a leaf attribute (e.g. `aenergy.total`, `battery.percent`) receive the
		// unwrapped scalar, matching the shape ShellyWsServerService emits for sleeping devices.
		emitFlattenedValue(
			(event: string, ...args: unknown[]): boolean => this.emit(event, ...args, origin),
			compKey,
			char,
			val,
		);
	};

	/**
	 * The pinned library updates components before emitting its public statusUpdate event. Equal
	 * characteristics are omitted from its component change events, but still constitute a newer
	 * provider report: they must fence a concurrent poll and reach command confirmation.
	 */
	private handleStatusUpdate = (update: Record<string, unknown>): void => {
		const observedAt = new Date();
		for (const [key, values] of Object.entries(update)) {
			if (values && typeof values === 'object') {
				this.notificationRevisions.set(key, (this.notificationRevisions.get(key) ?? 0) + 1);
				const raw = values as Record<string, unknown>;
				if (
					/^cover:\d+$/.test(key) &&
					this.sampleComponentKeys.has(key) &&
					coverDeltaNeedsRefresh(raw, Number(key.split(':')[1])) &&
					this.shelly.rpcHandler instanceof GuardedShellyRpcHandler
				) {
					const generation = this.connectionGeneration;
					const binding = this.sampleBindingGeneration;
					const rpc = this.shelly.rpcHandler;
					if (this.coverTelemetryRpc !== rpc) {
						this.coverTelemetryRpc = rpc;
						this.coverTelemetry = new ShellyCoverTelemetry(rpc, (component, full, sampledAt, current, sourceCurrent) =>
							this.emitRawSample(component, full, {
								sampledAt,
								observedAt: sampledAt,
								receivedAt: new Date(),
								provenance: 'live',
								isCurrent: current,
								sourceIsCurrent: sourceCurrent,
							}),
						);
					}
					this.coverTelemetry.refresh(
						key,
						this.notificationRevisions.get(key),
						() =>
							generation === this.connectionGeneration &&
							binding === this.sampleBindingGeneration &&
							this.shelly.rpcHandler === rpc &&
							rpc.connected &&
							this.sampleComponentKeys.has(key),
						() => this.notificationRevisions.get(key) ?? 0,
					);
				} else this.emitRawSample(key, raw, shellySampleEvidence(update.ts, observedAt));
			}
		}
		for (const [componentKey, values] of Object.entries(update)) {
			if (
				componentKey === 'ts' ||
				typeof values !== 'object' ||
				values === null ||
				!this.components.has(componentKey)
			) {
				continue;
			}

			const changedCharacteristics = this.changedNotificationCharacteristics.get(componentKey);

			for (const [characteristic, value] of Object.entries(values)) {
				if (changedCharacteristics?.delete(characteristic)) {
					continue;
				}

				this.emitNotificationValue(componentKey, characteristic, value, false);
			}

			if (changedCharacteristics?.size === 0) {
				this.changedNotificationCharacteristics.delete(componentKey);
			}
		}
	};

	private rememberChangedNotificationCharacteristic(componentKey: string, characteristic: string): void {
		let changedCharacteristics = this.changedNotificationCharacteristics.get(componentKey);

		if (!changedCharacteristics) {
			changedCharacteristics = new Set();
			this.changedNotificationCharacteristics.set(componentKey, changedCharacteristics);
		}

		changedCharacteristics.add(characteristic);

		if (this.clearChangedNotificationCharacteristicsQueued) {
			return;
		}

		this.clearChangedNotificationCharacteristicsQueued = true;

		queueMicrotask((): void => {
			this.changedNotificationCharacteristics.clear();
			this.clearChangedNotificationCharacteristicsQueued = false;
		});
	}

	/**
	 * Applies a raw NotifyStatus frame which did not pass through a library component.  It
	 * still advances the component revision so a concurrent poll cannot overwrite it.
	 */
	emitNotificationValue(compKey: string, char: string, val: unknown, advanceRevision = true): void {
		// handleStatusUpdate already advances the whole raw frame before flattening.
		if (advanceRevision) this.notificationRevisions.set(compKey, (this.notificationRevisions.get(compKey) ?? 0) + 1);

		emitFlattenedValue(
			(event: string, ...args: unknown[]): boolean => this.emit(event, ...args, 'notify'),
			compKey,
			char,
			val,
		);
	}

	/** Raw payloads are copied before asynchronous consumers; dynamic add-on IDs need no library class. */
	/** Sleeping-device transport supplies whole raw components before flattening or queueing. */
	emitNotificationSample(
		componentKey: string,
		values: Record<string, unknown>,
		evidence: ShellyRawSample['evidence'],
	): void {
		this.notificationRevisions.set(componentKey, (this.notificationRevisions.get(componentKey) ?? 0) + 1);
		this.emitRawSample(componentKey, values, evidence);
	}

	private emitRawSample(
		componentKey: string,
		values: Record<string, unknown>,
		evidence: ShellyRawSample['evidence'],
	): void {
		if (/^(temperature|input|voltmeter|switch|light|cover):\d+$/.test(componentKey)) {
			const generation = this.connectionGeneration;
			this.emit('sample', {
				componentKey,
				values: Object.freeze({ ...values }),
				evidence: {
					...evidence,
					// Arrival order is fixed at receipt, before the manager's lookups and source checks.
					ingressSequence: evidence.ingressSequence ?? nextSampleIngress(),
					isCurrent: () => generation === this.connectionGeneration && (evidence.isCurrent?.() ?? true),
				},
			} satisfies ShellyRawSample);
		}
	}

	async readNativeTemperatureIdentity(
		componentKey: string,
		timeoutMs = 10_000,
	): Promise<{
		config: Record<string, unknown>;
		peripherals: Record<string, unknown>;
	} | null> {
		const [type, id] = componentKey.split(':');
		if (!['input', 'voltmeter', 'temperature'].includes(type) || !/^\d+$/.test(id)) return null;
		const result = await this.rpcWithTimeout(async () => {
			const config = await this.shelly.rpcHandler.request<Record<string, unknown>>(
				`${type === 'input' ? 'Input' : type === 'voltmeter' ? 'Voltmeter' : 'Temperature'}.GetConfig`,
				{ id: Number(id) },
			);
			const peripherals = await this.shelly.rpcHandler.request<Record<string, unknown>>('SensorAddon.GetPeripherals');
			return { config, peripherals };
		}, timeoutMs);
		return result.ok ? result.value : null;
	}

	setSampleComponentKeys(keys: Iterable<string>): void {
		this.sampleBindingGeneration++;
		this.sampleComponentKeys.clear();
		for (const key of keys) this.sampleComponentKeys.add(key);
	}

	detach(): void {
		this.connectionGeneration++;
		this.sampleComponentKeys.clear();
		this.shelly.rpcHandler
			.off('connect', this.handleConnect)
			.off('disconnect', this.handleDisconnect)
			.off('request', this.handleRequest)
			.off('statusUpdate', this.handleStatusUpdate)
			.off('event', this.handleEvent);

		for (const [componentKey, component] of this.components.entries()) {
			const handler = this.changeHandlers.get(componentKey);

			if (handler) {
				component.off('change', handler);
			}
		}

		this.changeHandlers.clear();
	}

	destroy(): void {
		this.detach();
	}
}
