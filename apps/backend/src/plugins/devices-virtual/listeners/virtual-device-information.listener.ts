import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';

import { createExtensionLogger } from '../../../common/logger/extension-logger.service';
import {
	ChannelCategory,
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	EventType,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { DevicesPreconditionFailedException } from '../../../modules/devices/devices.exceptions';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import {
	ControllerPublicationContext,
	ownControllerEffectValue,
} from '../../../modules/devices/services/controller-publication-context';
import { captureCreation } from '../../../modules/devices/services/creation-capture';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { DEVICES_VIRTUAL_PLUGIN_NAME, DEVICES_VIRTUAL_TYPE } from '../devices-virtual.constants';
import {
	VirtualChannelPropertyEntity,
	VirtualDeviceEntity,
	VirtualDeviceMode,
	VirtualValueOrigin,
	isUnsupportedOwnedPermissionsPair,
} from '../entities/devices-virtual.entity';

import { VirtualStatusListener } from './virtual-status.listener';

interface SynthesisDestinations {
	readonly channels: Pick<ChannelsService, 'findOneBy' | 'findOne' | 'create'>;
	readonly properties: Pick<ChannelsPropertiesService, 'findOneBy' | 'create' | 'update' | 'remove'>;
	readonly status: Pick<VirtualStatusListener, 'recompute'>;
}

export const VIRTUAL_DEVICE_MANUFACTURER = 'FastyBird';

/**
 * The model a virtual device reports: what kind of virtual device it is, from its mode and category.
 * Derived rather than stored, so a device whose stored value went missing or predates this naming is
 * simply re-asserted (see VirtualDeviceInformationListener.ensureOwnedProperty()).
 */
export const virtualDeviceModel = (device: Pick<DeviceEntity, 'category'> & { mode?: VirtualDeviceMode }): string => {
	const category = String(device.category ?? DeviceCategory.GENERIC)
		.split('_')
		.filter((part) => part !== '')
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(' ');

	switch (device.mode) {
		case VirtualDeviceMode.SENSOR_AGGREGATE:
			return `Virtual ${category} Aggregate`;
		case VirtualDeviceMode.SENSOR_TRANSFORM:
			return `Virtual ${category} Transform`;
		case VirtualDeviceMode.ACTUATOR_GROUP:
			return `Virtual ${category} Group`;
		case VirtualDeviceMode.CLIMATE_CONTROLLER:
		case VirtualDeviceMode.PROJECTION:
		default:
			return `Virtual ${category}`;
	}
};

/** True unless the row is a virtual property that projects or derives its value from a source. */
const isLocallyOwned = (property: ChannelPropertyEntity): boolean =>
	!(property instanceof VirtualChannelPropertyEntity) || property.valueOrigin === VirtualValueOrigin.LOCAL;

interface OwnedPropertyDefinition {
	identifier: string;
	name: string;
	category: PropertyCategory;
	value: string;
}

/**
 * Synthesizes the three owned `device_information` properties the v1 category boundary requires
 * every virtual device to have (docs/superpowers/specs/2026-07-31-virtual-devices-design.md,
 * "v1 category boundary": "device_information requires manufacturer, model and serial_number, all ro
 * strings... the only owned properties, which keeps the wizard to pure wiring").
 *
 * It also owns the `device_information` channel and the connection-state property inside it, creating
 * both *before* recording connectivity. DeviceConnectivityService.setConnectionState would happily
 * find-or-create them itself — and this listener used to let it — but that is generic module code with
 * no `value_origin` to give, so on a virtual device the property it creates takes
 * VirtualChannelPropertyEntity's SOURCE column default with a null source: verbatim
 * VirtualPropertyIndexService's definition of an ORPHAN. Creating them here first means
 * setConnectionState finds both and only writes a value, and the property is never anything but owned.
 *
 * Fixing it afterwards instead is not sufficient, and the difference is not theoretical: the property's
 * creation emits CHANNEL_PROPERTY_CREATED, VirtualIndexMaintenanceListener rebuilds the index on it and
 * recomputes the connection state of any virtual device whose links changed, and an orphan aggregates
 * to DISCONNECTED. So a repair-afterwards races a spurious DISCONNECTED write against its own fix,
 * on every single virtual device creation. A LOCAL property is skipped by the index entirely, so no
 * rebuild ever sees a link change and none of that fires.
 *
 * ## Why the initial state is aggregated rather than assumed
 *
 * A virtual device created on its own has no linked properties yet, so it is vacuously CONNECTED by
 * the same rule VirtualStatusListener applies to a source-less device. This class used to record that
 * CONNECTED directly — which is right for that device and wrong for the other creation shape the API
 * allows: channels and linked properties nested in the same request as the device.
 *
 * There, CHANNEL_PROPERTY_CREATED fires for each nested property *before* DEVICE_CREATED, so
 * VirtualIndexMaintenanceListener's rebuild can correctly aggregate DISCONNECTED for an offline source
 * before this handler has run at all — and an unconditional CONNECTED landing afterwards silently
 * overwrote it. Nothing corrected it: the next rebuild pass reports no re-wiring, because by then the
 * links have not changed again, so no further recompute is ever scheduled.
 *
 * Delegating to VirtualStatusListener.recompute() fixes both halves. It aggregates from the indexed
 * sources rather than assuming, so the answer is right whenever the index is current; and it takes
 * that listener's serialization queue, which holds across the index read as well as the write, so this
 * synthesis and a concurrent rebuild-driven recompute cannot interleave read-then-write at all — see
 * recompute()'s own docstring.
 *
 * The afterCreate ownership hook below closed the concurrent *property creation*; this closes the
 * later *status write*, which that hook does not touch.
 *
 * Every channel and property here is created only if missing (matching DeviceConnectivityService's own
 * find-or-create idempotency), so a redelivered or duplicate DEVICE_CREATED event is harmless.
 *
 * ## Ordering alone is not enough, so this class does not rely on it
 *
 * Creating the property first only wins if this listener gets there first, and on a virtual device
 * created with linked channels and properties in one request it may not: CHANNEL_PROPERTY_CREATED is
 * emitted for each of those *before* DEVICE_CREATED, VirtualIndexMaintenanceListener rebuilds on it and
 * recomputes the affected virtual device's connection state, and that recompute reaches the very same
 * generic DeviceConnectivityService.setConnectionState() find-or-create — concurrently with this
 * handler, since EventEmitter2 does not await listeners. Whoever loses that insert loses it on the
 * `@Unique(['identifier', 'channel'])` constraint.
 *
 * Two independent mechanisms close that, because ordering cannot:
 *
 * 1. `claimDeviceInformationProperty()` below is registered as the `afterCreate` hook on this plugin's
 *    channel-property mapping, so *whatever* code path creates a property in a virtual device's
 *    `device_information` channel — this listener, the generic connectivity service, a redelivery —
 *    the property is converted to owned inside `ChannelsPropertiesService.create()` itself, before that
 *    call returns and before it emits CHANNEL_PROPERTY_CREATED. No caller, and no event, ever observes
 *    the row as an orphan; there is no window to lose.
 * 2. `ensureConnectionStateProperty()` retries its lookup when its own insert loses, and applies the
 *    ownership update to the row that won, instead of swallowing the constraint violation and leaving
 *    an orphan behind.
 *
 * (1) is what makes the guarantee unconditional; (2) is what makes this listener's postcondition — "the
 * connection-state property exists and is owned when I return" — true rather than merely likely, and is
 * also the repair path for a device created before any of this existed.
 */
@Injectable()
export class VirtualDeviceInformationListener implements OnApplicationBootstrap {
	private readonly synthesis = new AsyncLocalStorage<SynthesisDestinations>();
	private readonly logger = createExtensionLogger(DEVICES_VIRTUAL_PLUGIN_NAME, 'VirtualDeviceInformationListener');

	/**
	 * Bounds ensureConnectionStateProperty()'s find-or-create loop. A losing insert is resolved by the
	 * very next lookup — the winning row is committed by the time the unique constraint rejects ours —
	 * so one retry is the realistic worst case; the extra attempt covers the pathological interleaving
	 * where the winner is deleted again in between, and the bound is what guarantees the loop cannot
	 * spin forever against a create that fails for some reason other than losing a race.
	 */
	private static readonly MAX_CONNECTION_STATE_ATTEMPTS = 3;

	/**
	 * Bounds ensureDeviceInformationChannel()'s find-or-create loop, for the same reasons and with the
	 * same shape as MAX_CONNECTION_STATE_ATTEMPTS above — see that method for the failure a single
	 * attempt could not survive.
	 */
	private static readonly MAX_DEVICE_INFORMATION_CHANNEL_ATTEMPTS = 3;

	/**
	 * Bounds currentDevice()'s reload. One retry rides out a transient read failure; past that the
	 * reassertion is skipped rather than written from an older snapshot — see currentDevice().
	 */
	private static readonly MAX_DEVICE_RELOAD_ATTEMPTS = 2;

	/**
	 * The tail of each virtual device's chain of information writes — see serializeForDevice(). An entry
	 * is removed as soon as its chain drains, so this holds only devices with a write in flight.
	 */
	private readonly deviceQueues = new Map<string, Promise<void>>();

	constructor(
		private readonly channelsService: ChannelsService,
		private readonly channelsPropertiesService: ChannelsPropertiesService,
		private readonly statusListener: VirtualStatusListener,
		@Optional() private readonly propertyValues?: PropertyValueService,
		@Optional() private readonly devicesService?: DevicesService,
	) {}

	/**
	 * Backfills the device information of every virtual device that already exists (#1867).
	 *
	 * Two things left existing devices without a manufacturer, model or serial number:
	 *
	 * - The thermostat, light group and measurement wizards create the `device_information` channel
	 *   with all three properties inside the atomic creation, which refuses to seed values. The
	 *   synthesis on DEVICE_CREATED then found the properties present and skipped them, so their value
	 *   was never written at all.
	 * - The values live in the time-series value store, not on the property row. The memory fallback
	 *   loses them on every restart, and nothing ever wrote them again.
	 *
	 * The synthesis now asserts the value of a property that exists, so running it once per start for
	 * every virtual device repairs both.
	 *
	 * Once per start is enough, and no periodic reassert is needed, even though the memory store also
	 * evicts points older than six hours. Every latest-value read — PropertyValueService.readLatest()
	 * and readLatestManyStrict(), which back the API and the panel — answers from the service's own
	 * process-local value cache before it queries storage, and that cache is never evicted by age; it is
	 * dropped only when the property is deleted or a persisted read finds the series empty, which nothing
	 * does for these properties. A value written here therefore stays readable for the life of the
	 * process, and a restart, which is the one thing that empties that cache, runs this backfill again.
	 * It is the same contract every plugin's static identification values already rely on (Modbus and
	 * the Home Assistant helpers write them once, at creation); Shelly re-reports them on each connect
	 * only because a physical device's model or firmware can actually change. It only ensures the channel and the three owned properties —
	 * the connection state is left to VirtualIndexMaintenanceListener's own bootstrap pass, which
	 * aggregates it once the index is hydrated; recomputing it here, before that, could aggregate an
	 * empty index.
	 *
	 * Like every bootstrap hook in this plugin it must not throw: a rejection aborts Nest's bootstrap,
	 * and the realistic failure — a schema that does not exist yet during `generate:openapi` or a fresh
	 * install — is not worth a dead process. Each device is repaired independently for the same reason.
	 */
	async onApplicationBootstrap(): Promise<void> {
		if (!this.devicesService) {
			return;
		}

		let devices: VirtualDeviceEntity[];

		try {
			devices = await this.devicesService.findAll<VirtualDeviceEntity>(DEVICES_VIRTUAL_TYPE);
		} catch (error) {
			this.logger.error(`Failed to load virtual devices to backfill their device information: ${error}`);

			return;
		}

		for (const device of devices) {
			try {
				await this.backfillDeviceInformation(device);
			} catch (error) {
				this.logger.warn(`Failed to backfill device information for virtual device id=${device.id}: ${error}`);
			}
		}
	}

	/**
	 * Ensures one virtual device's information channel and its three owned properties, with values.
	 *
	 * The device passed in is a snapshot from the bootstrap's findAll(), and the devices are queued one
	 * at a time, so an update that lands before this device's turn would otherwise be overwritten with
	 * the older snapshot. Like every other reassertion it goes through reassertCurrentDevice(), which
	 * re-reads the device once its turn comes and skips a device deleted meanwhile or unreadable.
	 */
	async backfillDeviceInformation(device: DeviceEntity): Promise<void> {
		if (device.type !== DEVICES_VIRTUAL_TYPE) {
			return;
		}

		await this.reassertCurrentDevice(device, false, (current) => this.reassertDeviceInformation(current, false));
	}

	/**
	 * Runs one device's information writes strictly one after another, in the order they were queued.
	 *
	 * DEVICE_CREATED and DEVICE_UPDATED are emitted without awaiting their listeners, so two quick
	 * updates of the same device start two reassertions at once. Each reads the current value and then
	 * writes the derived one, and without this the older one can write last and leave the model of a
	 * category or mode the device no longer has. Queued per device, the writes cannot interleave, and
	 * reassertCurrentDevice() re-reads the device once its turn comes, so the last write is always
	 * derived from the device as it is then, not from whichever event snapshot happened to finish last.
	 *
	 * The work is queued synchronously, before the first await, so queue order is emission order. A
	 * failing write never blocks the ones behind it.
	 */
	private serializeForDevice(deviceId: string, work: () => Promise<void>): Promise<void> {
		const previous = this.deviceQueues.get(deviceId) ?? Promise.resolve();
		const run = previous.then(work);
		const tail: Promise<void> = run.then(
			(): void => undefined,
			(): void => undefined,
		);

		this.deviceQueues.set(deviceId, tail);

		void tail.then(() => {
			if (this.deviceQueues.get(deviceId) === tail) {
				this.deviceQueues.delete(deviceId);
			}
		});

		return run;
	}

	/**
	 * The one way every information write runs — creation synthesis, update reassertion and the startup
	 * backfill alike: queued per device (serializeForDevice()), and derived from the device as it is
	 * when its turn comes (currentDevice()), never from the snapshot it was queued with. A delayed or
	 * redelivered DEVICE_CREATED, an older DEVICE_UPDATED and a bootstrap snapshot read before an update
	 * can all reach the front of the queue after a newer change was already asserted; deriving from the
	 * snapshot would make each of them write the older model last.
	 *
	 * Skipped, writing nothing, when the device was deleted meanwhile or cannot be reloaded.
	 */
	private reassertCurrentDevice(
		snapshot: DeviceEntity,
		owned: boolean,
		work: (current: DeviceEntity) => Promise<void>,
	): Promise<void> {
		return this.serializeForDevice(snapshot.id, async () => {
			let current = await this.currentDevice(snapshot);

			if (!current) {
				return;
			}

			if (owned && current !== snapshot) current = ownControllerEffectValue(current);

			await work(current);
		});
	}

	/**
	 * The device as it is now, for a reassertion that waited its turn in serializeForDevice(). Null when
	 * the device was deleted meanwhile, and null as well when it cannot be reloaded even after a retry.
	 *
	 * It deliberately does not fall back to the snapshot on a failed reload. That snapshot is exactly
	 * what the reload exists to replace: a device updated after it was taken may already have had its
	 * newer model asserted, and writing the snapshot's would overwrite that. Skipping instead leaves
	 * the values as the last successful reassertion wrote them; the next update of the device, or the
	 * backfill on the next start, asserts them again.
	 */
	private async currentDevice(snapshot: DeviceEntity): Promise<DeviceEntity | null> {
		if (!this.devicesService) {
			return snapshot;
		}

		for (let attempt = 1; ; attempt++) {
			try {
				return await this.devicesService.findOne<VirtualDeviceEntity>(snapshot.id, DEVICES_VIRTUAL_TYPE);
			} catch (error) {
				if (attempt >= VirtualDeviceInformationListener.MAX_DEVICE_RELOAD_ATTEMPTS) {
					this.logger.warn(
						`Failed to reload virtual device id=${snapshot.id}, skipping its device information rather than writing an older snapshot; the next update or start reasserts it: ${error}`,
					);

					return null;
				}

				this.logger.debug(`Attempt ${attempt} to reload virtual device id=${snapshot.id} failed, retrying: ${error}`);
			}
		}
	}

	private async reassertDeviceInformation(device: DeviceEntity, ownChannel: boolean): Promise<void> {
		let channel = await this.ensureDeviceInformationChannel(device);
		if (ownChannel && channel) channel = ownControllerEffectValue(channel);

		if (!channel) {
			this.logger.warn(`Device information channel missing for virtual device id=${device.id}, cannot backfill it`);

			return;
		}

		for (const definition of this.ownedPropertyDefinitions(device)) {
			await this.ensureOwnedProperty(channel, definition);
		}
	}

	private channelDestination(): SynthesisDestinations['channels'] {
		return this.synthesis.getStore()?.channels ?? this.channelsService;
	}
	private propertyDestination(): SynthesisDestinations['properties'] {
		return this.synthesis.getStore()?.properties ?? this.channelsPropertiesService;
	}
	private statusDestination(): SynthesisDestinations['status'] {
		return this.synthesis.getStore()?.status ?? this.statusListener;
	}
	private captureDestinations(): SynthesisDestinations {
		const channels = captureCreation(this.channelsService, ['findOneBy', 'findOne', 'create']);
		const properties = captureCreation(this.channelsPropertiesService, ['findOneBy', 'create', 'update', 'remove']);
		const status = captureCreation(this.statusListener, ['recompute']);
		return {
			channels: {
				findOneBy: channels.values.findOneBy.bind(channels.receiver) as ChannelsService['findOneBy'],
				findOne: channels.values.findOne.bind(channels.receiver) as ChannelsService['findOne'],
				create: channels.values.create.bind(channels.receiver) as ChannelsService['create'],
			},
			properties: {
				findOneBy: properties.values.findOneBy.bind(properties.receiver) as ChannelsPropertiesService['findOneBy'],
				create: properties.values.create.bind(properties.receiver) as ChannelsPropertiesService['create'],
				update: properties.values.update.bind(properties.receiver) as ChannelsPropertiesService['update'],
				remove: properties.values.remove.bind(properties.receiver) as ChannelsPropertiesService['remove'],
			},
			status: { recompute: (id, reason) => status.values.recompute.call(status.receiver, id, reason) },
		};
	}

	@OnEvent(EventType.DEVICE_CREATED)
	async handleDeviceCreated(device: DeviceEntity): Promise<void> {
		if (device.type !== DEVICES_VIRTUAL_TYPE) {
			return;
		}

		try {
			const destinations = ControllerPublicationContext.current() ? this.captureDestinations() : undefined;
			if (destinations) device = ownControllerEffectValue(device);
			// Derived from the device as it is when this synthesis reaches the front of its queue, not from
			// the event: a delayed or redelivered DEVICE_CREATED can be queued behind an update that was
			// already asserted — see reassertCurrentDevice().
			const synthesize = async (current: DeviceEntity) => {
				let channel = await this.ensureDeviceInformationChannel(current);
				if (destinations && channel) channel = ownControllerEffectValue(channel);

				if (!channel) {
					this.logger.warn(
						`Device information channel missing for virtual device id=${current.id}, cannot synthesize its properties`,
					);

					return;
				}

				// Strictly before the connectivity write below, so that call never has to create it — see
				// the class docstring for why creating it afterwards is not equivalent.
				await this.ensureConnectionStateProperty(channel);

				// Aggregated from whatever sources the device actually has, never hard-coded — see the
				// "Why the initial state is aggregated" section of the class docstring. A device with no
				// linked properties yet still comes out CONNECTED, vacuously, which is the case this used
				// to state directly.
				await this.statusDestination().recompute(current.id, 'virtual device created');

				for (const definition of this.ownedPropertyDefinitions(current)) {
					await this.ensureOwnedProperty(channel, definition);
				}

				this.logger.debug(`Synthesized device information properties for virtual device id=${current.id}`);
			};
			const snapshot = device;
			const queued = () => this.reassertCurrentDevice(snapshot, destinations !== undefined, synthesize);
			await ControllerPublicationContext.effect('virtual-device-information.synthesis', () =>
				destinations ? this.synthesis.run(destinations, queued) : queued(),
			);
		} catch (error) {
			// Fire-and-forget from an event handler: EventEmitter2's .emit() does not await listeners,
			// so an uncaught rejection here would become an unhandled promise rejection rather than
			// something any caller could observe. Matches VirtualIndexMaintenanceListener's own
			// rationale for catching within the handler.
			this.logger.warn(`Failed to synthesize device information for virtual device id=${device.id}: ${error}`);
		}
	}

	/**
	 * Reasserts the device information of a virtual device that was updated.
	 *
	 * The model is derived from the device's category and mode, and both can change through
	 * UpdateVirtualDeviceDto, so a value asserted at creation or startup goes stale the moment either
	 * does. Reasserting all three on every update keeps them derived rather than remembered: an unchanged
	 * value is read back from the property value cache and not written again, so the many DEVICE_UPDATED
	 * events that change neither field cost three lookups and no writes.
	 *
	 * Reassertions of one device run one at a time and re-read the device first (reassertCurrentDevice()),
	 * so two quick updates cannot leave the older model behind.
	 *
	 * Fire-and-forget like handleDeviceCreated(), and for the same reason it must not reject.
	 */
	@OnEvent(EventType.DEVICE_UPDATED)
	async handleDeviceUpdated(device: DeviceEntity): Promise<void> {
		if (device.type !== DEVICES_VIRTUAL_TYPE) {
			return;
		}

		try {
			const destinations = ControllerPublicationContext.current() ? this.captureDestinations() : undefined;
			if (destinations) device = ownControllerEffectValue(device);
			const owned = destinations !== undefined;
			const reassert = () =>
				this.reassertCurrentDevice(device, owned, (current) => this.reassertDeviceInformation(current, owned));
			await ControllerPublicationContext.effect('virtual-device-information.reassert', () =>
				destinations ? this.synthesis.run(destinations, reassert) : reassert(),
			);
		} catch (error) {
			this.logger.warn(`Failed to reassert device information for virtual device id=${device.id}: ${error}`);
		}
	}

	/**
	 * `afterCreate` hook for this plugin's channel-property mapping — see DevicesVirtualPlugin.
	 *
	 * Claims any property created as an orphan inside a virtual device's `device_information` channel.
	 * That channel is owned end to end: the design spec's creation flow exempts it from mapping
	 * entirely ("it is synthesized automatically as owned properties and is never presented for
	 * mapping"), so a property there that projects a source it does not have is never something anyone
	 * asked for — it is VirtualChannelPropertyEntity's SOURCE column default showing through code that
	 * had no `value_origin` to give.
	 *
	 * Two separate paths produce exactly that, and this hook is what makes both safe:
	 *
	 * - **The creation race** (class docstring): the generic DeviceConnectivityService wins the insert
	 *   for the connection-state property. Repairing that afterwards from this listener is a second
	 *   statement racing a third — the winner's own `setConnectionState` continues into a value write,
	 *   which reloads the row and saves it back, so a repair landing in the middle of that is written
	 *   straight back out. Running *inside* `create()` has no such window: the row is corrected before
	 *   `create()` re-reads it, before it emits CHANNEL_PROPERTY_CREATED, and before its caller holds a
	 *   copy at all, so no in-memory entity anywhere is ever a stale `source`.
	 * - **Deletion and recreation**: the connection-state property is reachable through
	 *   `DELETE /channels/:id/properties/:id`. Synthesis runs only on DEVICE_CREATED, so before this
	 *   hook the next `setConnectionState` recreated it generically as an orphan and nothing ever
	 *   re-owned it — the device went permanently DISCONNECTED (follow-up 2.7). The recreation now goes
	 *   through here, so it comes back owned, and no deletion event has to be watched for.
	 *
	 * Deliberately narrow: only an *orphan* is claimed. A property in that channel that names a real
	 * source is a deliberate act, and silently rewriting it would be worse than the incoherent state
	 * the DTO constraints exist to reject up front.
	 *
	 * Returns the property because that is the mapping hook's signature; the caller ignores the return
	 * and re-reads the row itself, which is what makes the value written here the one that is published.
	 */
	async claimDeviceInformationProperty(property: ChannelPropertyEntity): Promise<ChannelPropertyEntity> {
		if (!(property instanceof VirtualChannelPropertyEntity) || !property.isOrphaned) {
			return property;
		}

		const channel = property.channel;

		if (!channel || typeof channel === 'string') {
			// Every path into this hook re-reads the property through ChannelsPropertiesService, whose
			// queries always join `channel`, so this is unreachable in practice — but the alternative to
			// checking is dereferencing a string, and an unclaimed device_information property is an
			// offline device, which is worth a log rather than a silent skip.
			this.logger.warn(
				`Could not resolve the channel of property id=${property.id}, cannot decide whether it is device information`,
			);

			return property;
		}

		if (channel.category !== ChannelCategory.DEVICE_INFORMATION) {
			return property;
		}

		await this.claimProperty(property);

		return property;
	}

	/**
	 * Finds or creates the device_information channel, so this listener holds it before anything else
	 * can create it — specifically before setConnectionState would, which is what forces the ordering
	 * the class docstring describes.
	 *
	 * Mirrors DeviceConnectivityService.findOrCreateConnectionChannel(), including its re-find on a
	 * failed create: `@Unique(['identifier', 'device'])` makes a concurrent creation surface as a
	 * constraint violation rather than a duplicate row, and the right response is to use the row that
	 * won, not to fail.
	 *
	 * ## Why one attempt is not enough
	 *
	 * A single create followed by a single re-find can come away with nothing, and on a device created
	 * with its channels nested in the same request it demonstrably does — observed on roughly one e2e
	 * run in four, leaving a virtual device with no device_information channel at all: no connection
	 * state, no manufacturer, model or serial number, and no second event to try again on, since this
	 * synthesis runs only on DEVICE_CREATED.
	 *
	 * That shape is what makes it reachable. On the nested path CHANNEL_PROPERTY_CREATED fires before
	 * DEVICE_CREATED, so VirtualIndexMaintenanceListener's rebuild drives a recompute into
	 * DeviceConnectivityService.setConnectionState(), whose own find-or-create for this very channel is
	 * then genuinely in flight while this one runs. Two concurrent `repository.save()` calls on SQLite
	 * share one process-wide QueryRunner (follow-up 3.3), and the loser does not always fail cleanly:
	 * the observed failure was `getOneOrThrow` immediately after `save()` reporting "Channel does not
	 * exist" — an INSERT that reported success and was then rolled back underneath, rather than a
	 * unique-constraint violation the re-find would have resolved.
	 *
	 * Going back round the loop covers both outcomes with one mechanism: a lost race is resolved by the
	 * next lookup finding the winner's row, and a rolled-back insert by simply inserting again. The
	 * driver-level defect is pre-existing and not this plugin's to fix; honouring this method's own
	 * postcondition against it is.
	 *
	 * Still returns null rather than throwing when every attempt fails — the caller logs and gives up,
	 * which is the same contract as before.
	 */
	private async ensureDeviceInformationChannel(device: DeviceEntity): Promise<ChannelEntity | null> {
		for (
			let attempt = 1;
			attempt <= VirtualDeviceInformationListener.MAX_DEVICE_INFORMATION_CHANNEL_ATTEMPTS;
			attempt++
		) {
			const existing = await this.channelDestination().findOneBy(
				'category',
				ChannelCategory.DEVICE_INFORMATION,
				device.id,
			);

			if (existing) {
				return existing;
			}

			try {
				return await this.channelDestination().create({
					device: device.id,
					type: device.type,
					identifier: 'device_information',
					category: ChannelCategory.DEVICE_INFORMATION,
					name: 'Device Information',
				});
			} catch (error) {
				this.logger.debug(
					`Attempt ${attempt} to create the device information channel for device id=${device.id} failed, re-reading: ${error}`,
				);
			}
		}

		return null;
	}

	/**
	 * Ensures the connection-state property exists and is OWNED (LOCAL).
	 *
	 * It is owned by the virtual device and projected from nowhere, so LOCAL is what it has always
	 * meant — but left to the generic path it is created with no `value_origin` at all, taking
	 * VirtualChannelPropertyEntity's SOURCE column default with a null source, which is exactly what
	 * VirtualPropertyIndexService classifies as an orphan. VirtualStatusListener.aggregateState() then
	 * returns DISCONNECTED for the device however healthy its real sources are, and
	 * PropertyCommandService refuses every command against an offline device: every virtual device
	 * permanently uncommandable.
	 *
	 * ## The shape here is deliberately not a second source of truth
	 *
	 * DeviceConnectivityService finds this property by *category* (PropertyCategory.STATUS), not by
	 * identifier, so its find-or-create will use whatever this creates regardless of any drift in
	 * identifier, name or permissions. `format` is derived from the ConnectionState enum rather than
	 * copied, so the set of values it accepts cannot drift from the set of values that service writes.
	 *
	 * ## The update branch
	 *
	 * Reached when a connection-state property already exists but is still projecting: a virtual device
	 * created before this listener owned the property, or one whose earlier synthesis failed partway.
	 * Correcting it is not sufficient on its own — see the class docstring on why creating it correctly
	 * in the first place is what actually avoids the spurious DISCONNECTED — but it is the right repair
	 * for a device that is already in that state.
	 *
	 * ## Why the create is a retry loop rather than a single attempt
	 *
	 * The lookup above and the create below are two statements, and the generic
	 * DeviceConnectivityService.setConnectionState() runs the same find-or-create concurrently on a
	 * device created with linked properties (see the class docstring). Losing that insert raises the
	 * `@Unique(['identifier', 'channel'])` violation, and a version of this method that let it escape
	 * left the *winner's* row — created generically, with no `value_origin`, so SOURCE with a null
	 * source — in place unrepaired: an orphan, and a permanently DISCONNECTED, uncommandable device.
	 * Going back round the loop finds that row and applies the ownership update to it instead. It is
	 * guaranteed to find it: SQLite raises the constraint only against a row that is already committed
	 * and therefore already visible to the very next read.
	 *
	 * Mirrors ensureDeviceInformationChannel()'s re-find above, and DeviceConnectivityService's own
	 * re-find, with the one difference that a found row here also has to be *claimed*, not merely used.
	 */
	private async ensureConnectionStateProperty(channel: ChannelEntity): Promise<void> {
		for (let attempt = 1; ; attempt++) {
			const existing = await this.propertyDestination().findOneBy<VirtualChannelPropertyEntity>(
				'category',
				PropertyCategory.STATUS,
				channel.id,
			);

			if (existing) {
				await this.claimProperty(existing);

				return;
			}

			try {
				await this.propertyDestination().create(channel.id, {
					type: channel.type,
					identifier: 'connection_state',
					name: 'Connection State',
					category: PropertyCategory.STATUS,
					permissions: [PermissionType.READ_ONLY],
					data_type: DataTypeType.ENUM,
					format: Object.values(ConnectionState),
					value_origin: VirtualValueOrigin.LOCAL,
				});

				return;
			} catch (error) {
				if (attempt >= VirtualDeviceInformationListener.MAX_CONNECTION_STATE_ATTEMPTS) {
					throw error;
				}

				this.logger.debug(
					`Lost the race to create the connection state property in channel id=${channel.id}, re-reading to claim the row that won: ${error}`,
				);
			}
		}
	}

	/**
	 * Converts a projecting property to owned, and does nothing to one that already is.
	 *
	 * Sends `value_origin` and `source_property` — and, only when it has to, `permissions` — plus the
	 * `type` discriminator ChannelsPropertiesService.update() requires to resolve the mapping. Every
	 * other column on the entity is left `undefined` and dropped by that method's
	 * `omitBy(..., isUndefined)`, so this cannot disturb a name or format someone has since edited.
	 *
	 * The source is cleared rather than left alone because owned means owned outright. Both callers
	 * reach here with a null source in every path either has been observed to take — one guards on
	 * `isOrphaned`, and the row the other finds was created by DeviceConnectivityService, which has no
	 * source to give — but `ensureConnectionStateProperty` only guards on `isProjecting`, so a *linked*
	 * status property somebody POSTed into the device_information channel by hand would arrive here
	 * still holding its source. Sending only `value_origin` would then merge into `local` + a source:
	 * the one pair the entity has no state for, which `VirtualDevicesService
	 * .assertValueOriginPairSupported` now refuses to persist — turning a silently inert row into a
	 * throw out of a listener. Clearing it makes the claim mean what it says instead, in every path.
	 *
	 * `permissions` is the exact same hazard one field over, and is handled the same way. A *writable*
	 * projecting property is perfectly legal — that is what forwarding a command to a source means —
	 * and both callers can reach one: a writable orphan POSTed into the device_information channel
	 * arrives through `claimDeviceInformationProperty`, and a writable status property through
	 * `ensureConnectionStateProperty`. Carrying those permissions across would merge into an owned
	 * property that claims to be writable, which `VirtualDevicesService.assertOwnedPropertyNotWritable`
	 * refuses — and a refusal here is a throw out of a listener, or out of the `afterCreate` hook,
	 * which is a self-inflicted outage rather than a guard. Downgrading is not a silent rewrite of the
	 * user's intent either: this only ever runs inside a `device_information` channel, whose contents
	 * are read-only by definition, and the property is already being converted from projecting to
	 * owned. Making it read-only is the rest of that same conversion.
	 */
	private async claimProperty(property: VirtualChannelPropertyEntity): Promise<void> {
		if (!property.isProjecting) {
			return;
		}

		await this.propertyDestination().update(property.id, {
			type: property.type,
			value_origin: VirtualValueOrigin.LOCAL,
			source_property: null,
			// Left undefined — and so dropped by `omitBy(..., isUndefined)` — unless the property is
			// actually writable, so a claim of an already read-only property still touches nothing but
			// the two origin fields.
			permissions: isUnsupportedOwnedPermissionsPair(VirtualValueOrigin.LOCAL, property.permissions)
				? [PermissionType.READ_ONLY]
				: undefined,
		});

		this.logger.debug(`Marked property id=${property.id} as owned by its virtual device`);
	}

	private ownedPropertyDefinitions(device: DeviceEntity): OwnedPropertyDefinition[] {
		return [
			{
				identifier: 'manufacturer',
				name: 'Manufacturer',
				category: PropertyCategory.MANUFACTURER,
				value: VIRTUAL_DEVICE_MANUFACTURER,
			},
			{
				identifier: 'model',
				name: 'Model',
				category: PropertyCategory.MODEL,
				value: virtualDeviceModel(device as DeviceEntity & { mode?: VirtualDeviceMode }),
			},
			{
				identifier: 'serial_number',
				name: 'Serial Number',
				category: PropertyCategory.SERIAL_NUMBER,
				value: device.id,
			},
		];
	}

	/**
	 * Writes the derived value into a property that already exists, unless it already holds it.
	 *
	 * The wizards create these properties unseeded inside their atomic creation — which refuses values
	 * by design — and rely on this synthesis to fill them after COMMIT, so finding the property is the
	 * ordinary case rather than a redelivery. The value is fully derived from the device and the
	 * property is read-only, so asserting it is always correct: an empty value, a lost one, and the old
	 * generic "Virtual Device" model are all repaired the same way.
	 *
	 * A failed or unavailable read is treated as "missing": the write is a value-only report, and
	 * PropertyValueService makes an unchanged one a no-op.
	 *
	 * Only a locally owned property is asserted. A property in this channel that projects (or derives
	 * from) a source is somebody's deliberate mapping — claimDeviceInformationProperty() leaves it alone
	 * for that reason — and PropertyValueService resolves a write to such a property to its *source*, so
	 * asserting it here would overwrite the physical device's own manufacturer, model or serial number
	 * with the virtual one. It keeps reporting what its source reports instead.
	 *
	 * Ownership is checked twice. The first check, on the row found above, saves a value read and a
	 * write for the common case. It cannot be the guarantee: a property PATCH can remap the row to a
	 * source between that read and the write. The second is the update's `precondition`, judged on the
	 * row ChannelsPropertiesService re-reads under the structure lock the write then holds, which a
	 * PATCH needs exclusively — so a property remapped in between is refused there, atomically.
	 */
	private async ensureOwnedPropertyValue(
		property: ChannelPropertyEntity,
		definition: OwnedPropertyDefinition,
	): Promise<void> {
		if (!isLocallyOwned(property)) {
			this.logger.debug(
				`Leaving ${definition.identifier} of property id=${property.id} alone: it is not owned by its virtual device`,
			);

			return;
		}

		if (this.propertyValues) {
			const current = await this.propertyValues.readLatest(property).catch((): null => null);

			if (current?.value === definition.value) {
				return;
			}
		}

		try {
			await this.propertyDestination().update(
				property.id,
				{ type: property.type, value: definition.value },
				{ precondition: isLocallyOwned },
			);
		} catch (error) {
			if (error instanceof DevicesPreconditionFailedException) {
				this.logger.debug(
					`Leaving ${definition.identifier} of property id=${property.id} alone: it stopped being owned by its virtual device before the write`,
				);

				return;
			}

			throw error;
		}

		this.logger.debug(`Asserted ${definition.identifier} of property id=${property.id}`);
	}

	private async ensureOwnedProperty(channel: ChannelEntity, definition: OwnedPropertyDefinition): Promise<void> {
		// A channel without an id cannot own anything: `ChannelsPropertiesService.create` writes whatever
		// it is handed straight into the row's foreign key, and SQLite exempts a NULL foreign key from
		// the constraint that would otherwise have refused it — so the property lands unreachable, past
		// the cascade that would have taken it with its channel. Refused rather than logged and attempted,
		// because there is no useful row to create here.
		if (!channel.id) {
			this.logger.error(
				`Refusing to synthesize '${definition.identifier}' into a channel with no id; the device information channel was not resolved`,
			);

			return;
		}

		const existing = await this.propertyDestination().findOneBy('category', definition.category, channel.id);

		if (existing) {
			await this.ensureOwnedPropertyValue(existing, definition);

			return;
		}

		const created = await this.propertyDestination().create(channel.id, {
			type: channel.type,
			identifier: definition.identifier,
			name: definition.name,
			category: definition.category,
			permissions: [PermissionType.READ_ONLY],
			data_type: DataTypeType.STRING,
			value: definition.value,
			value_origin: VirtualValueOrigin.LOCAL,
		});

		// This whole synthesis is fire-and-forget off DEVICE_CREATED, and nothing waits for it — so the
		// device can be deleted while it runs. The channel goes with the device, and a create that lands
		// on the far side of that cascade leaves a property row pointing at a channel that no longer
		// exists: unreachable through any endpoint, and past the cascade that would have taken it. Seen in
		// CI as a stray `serial_number` with a null channel.
		//
		// Undone rather than prevented, because there is no window small enough to prevent it in: the
		// check and the insert cannot be one statement, so the honest move is to confirm afterwards and
		// clean up what should not have landed. Removed through the service, so its own removal lifecycle
		// runs — the row is being unmade, not hidden.
		const createdId = ControllerPublicationContext.current() ? { value: created?.id } : undefined;
		const stillOwned = await this.channelDestination().findOne(channel.id);

		if (stillOwned) {
			return;
		}

		this.logger.warn(
			`Channel id=${channel.id} was deleted while property id=${createdId && created ? createdId.value : created.id} was being synthesized for it; removing the property rather than leaving it with no channel`,
		);

		await this.propertyDestination()
			.remove(createdId && created ? createdId.value : created.id)
			.catch((error: unknown): void => {
				this.logger.error(
					`Failed to remove property id=${createdId && created ? createdId.value : created.id} left behind by a deleted channel`,
					error instanceof Error ? error : undefined,
				);
			});
	}
}
