import { Logger } from '@nestjs/common';

import {
	ChannelCategory,
	ConnectionState,
	DataTypeType,
	DeviceCategory,
	PermissionType,
	PropertyCategory,
} from '../../../modules/devices/devices.constants';
import { DevicesPreconditionFailedException } from '../../../modules/devices/devices.exceptions';
import { ChannelEntity, ChannelPropertyEntity, DeviceEntity } from '../../../modules/devices/entities/devices.entity';
import { ChannelsPropertiesService } from '../../../modules/devices/services/channels.properties.service';
import { ChannelsService } from '../../../modules/devices/services/channels.service';
import { ControllerPublicationContext } from '../../../modules/devices/services/controller-publication-context';
import { DeviceConnectionStateService } from '../../../modules/devices/services/device-connection-state.service';
import { DeviceConnectivityService } from '../../../modules/devices/services/device-connectivity.service';
import { DevicesService } from '../../../modules/devices/services/devices.service';
import { PropertyValueService } from '../../../modules/devices/services/property-value.service';
import { DEVICES_VIRTUAL_TYPE } from '../devices-virtual.constants';
import {
	VirtualChannelPropertyEntity,
	VirtualDeviceMode,
	VirtualValueOrigin,
} from '../entities/devices-virtual.entity';
import { VirtualPropertyIndexService, VirtualPropertyLink } from '../services/virtual-property-index.service';

import { VirtualDeviceInformationListener, virtualDeviceModel } from './virtual-device-information.listener';
import { VirtualStatusListener } from './virtual-status.listener';

describe('VirtualDeviceInformationListener', () => {
	let listener: VirtualDeviceInformationListener;
	let channelsService: { findOneBy: jest.Mock; findOne: jest.Mock; create: jest.Mock };
	let channelsPropertiesService: { findOneBy: jest.Mock; create: jest.Mock; update: jest.Mock; remove: jest.Mock };
	let connectivity: { setConnectionState: jest.Mock };
	let index: { findVirtualDeviceIdsBySourceDevice: jest.Mock; findLinksByVirtualDevice: jest.Mock };
	let connectionState: { readLatest: jest.Mock };

	const virtualDevice = { id: 'virtual-device', type: DEVICES_VIRTUAL_TYPE } as DeviceEntity;

	// Every value assertion carries the ownership precondition ChannelsPropertiesService judges under
	// its structure lock — see ensureOwnedPropertyValue().
	const ownedValueWrite = { precondition: expect.any(Function) as unknown };
	const infoChannel = { id: 'info-channel', type: DEVICES_VIRTUAL_TYPE } as ChannelEntity;

	// A real entity, not a literal: `isProjecting` is a getter derived from `valueOrigin`, and the
	// whole point of these cases is which side of it the synthesized property lands on.
	const connectionStateProperty = (valueOrigin: VirtualValueOrigin | undefined): VirtualChannelPropertyEntity => {
		const property = new VirtualChannelPropertyEntity();

		Object.assign(property, {
			id: 'connection-state-prop',
			category: PropertyCategory.STATUS,
			valueOrigin,
			sourcePropertyId: null,
		});

		return property;
	};

	// findOneBy is shared by the STATUS lookup and the three device-information lookups, so route by
	// category: an already-present connection-state property (a device from before this listener owned
	// it, or a redelivered event), while the other three are still missing.
	const withConnectionStateProperty = (property: VirtualChannelPropertyEntity | null): void => {
		channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
			Promise.resolve(category === PropertyCategory.STATUS ? property : null),
		);
	};

	// Arranges the mocked index so the device under synthesis is reported with one link to a source
	// device of the given online-ness. No call at all leaves the index empty, which is what a virtual
	// device created on its own genuinely looks like.
	const withIndexedSource = (options: { online: boolean }): void => {
		const links: VirtualPropertyLink[] = [
			{ propertyId: 'linked-prop', sourcePropertyId: 'source-prop', sourceDeviceId: 'source-device' },
		];

		index.findLinksByVirtualDevice.mockReturnValue(links);
		connectionState.readLatest.mockResolvedValue({
			online: options.online,
			status: options.online ? ConnectionState.CONNECTED : ConnectionState.DISCONNECTED,
			lastChanged: null,
		});
	};

	beforeEach(() => {
		// `findOne` answers with the channel by default: the synthesis re-reads it after each create to
		// confirm the channel is still there, and the ordinary case is that it is.
		channelsService = {
			findOneBy: jest.fn().mockResolvedValue(infoChannel),
			findOne: jest.fn().mockResolvedValue(infoChannel),
			create: jest.fn(),
		};
		channelsPropertiesService = {
			findOneBy: jest.fn().mockResolvedValue(null),
			// Answers with a row carrying an id, as the real service does — the confirmation below needs
			// something to remove if the channel turns out to have gone.
			create: jest.fn((channelId: string, dto: { identifier?: string }) =>
				Promise.resolve({ id: `${dto.identifier ?? 'property'}-id`, channel: channelId }),
			),
			update: jest.fn().mockResolvedValue(undefined),
			remove: jest.fn().mockResolvedValue(undefined),
		};
		connectivity = { setConnectionState: jest.fn().mockResolvedValue(undefined) };
		index = {
			findVirtualDeviceIdsBySourceDevice: jest.fn().mockReturnValue([]),
			findLinksByVirtualDevice: jest.fn().mockReturnValue([]),
		};
		connectionState = {
			readLatest: jest.fn().mockResolvedValue({ online: false, status: ConnectionState.UNKNOWN, lastChanged: null }),
		};

		// A real VirtualStatusListener over mocked collaborators, rather than a mock of it: what this
		// class now has to get right is the *aggregated* state, and a mocked recompute() could not tell
		// an assumed CONNECTED from an aggregated one.
		listener = new VirtualDeviceInformationListener(
			channelsService as unknown as ChannelsService,
			channelsPropertiesService as unknown as ChannelsPropertiesService,
			new VirtualStatusListener(
				index as unknown as VirtualPropertyIndexService,
				connectivity as unknown as DeviceConnectivityService,
				connectionState as unknown as DeviceConnectionStateService,
			),
		);
	});

	afterEach(() => {
		jest.clearAllMocks();
	});

	it('joins original synthesis and keeps its device bytes and catalog destinations after retirement', async () => {
		let entered: () => void;
		let release: () => void;
		const entry = new Promise<void>((resolve) => {
			entered = resolve;
		});
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		channelsService.findOneBy.mockImplementation(async () => {
			entered();
			await gate;
			return infoChannel;
		});
		withConnectionStateProperty(connectionStateProperty(VirtualValueOrigin.LOCAL));
		const original = channelsPropertiesService.create;
		const successor = jest.fn();
		const device = { ...virtualDevice };
		let eligible = true;
		const publication = new ControllerPublicationContext(() => eligible);
		const completion = publication.run(() => {
			void listener.handleDeviceCreated(device as DeviceEntity);
			return Promise.resolve();
		});
		try {
			await entry;
			device.id = 'successor-device';
			eligible = false;
			channelsPropertiesService.create = successor;
			release();
			await completion;
			expect(original).toHaveBeenCalledWith(
				infoChannel.id,
				expect.objectContaining({ identifier: 'serial_number', value: 'virtual-device' }),
			);
			expect(successor).not.toHaveBeenCalled();
			expect(connectivity.setConnectionState).toHaveBeenCalledWith(
				'virtual-device',
				expect.objectContaining({ state: ConnectionState.CONNECTED }),
			);
			expect(publication.facts()).toContainEqual(
				expect.objectContaining({
					name: 'virtual-device-information.synthesis',
					settled: true,
					failed: false,
					retired: true,
				}),
			);
		} finally {
			release();
			await completion;
			channelsPropertiesService.create = original;
		}
	});

	it('ignores devices that are not virtual', async () => {
		await listener.handleDeviceCreated({ id: 'other-device', type: 'generic' } as DeviceEntity);

		expect(connectivity.setConnectionState).not.toHaveBeenCalled();
		expect(channelsService.findOneBy).not.toHaveBeenCalled();
	});

	it('records a device with no sources yet as connected, and resolves its device_information channel', async () => {
		// The index reports no links (its default here), which is exactly a virtual device created on
		// its own: vacuously CONNECTED, by the same rule VirtualStatusListener applies everywhere else.
		await listener.handleDeviceCreated(virtualDevice);

		expect(connectivity.setConnectionState).toHaveBeenCalledWith(
			'virtual-device',
			expect.objectContaining({ state: ConnectionState.CONNECTED }),
		);
		expect(channelsService.findOneBy).toHaveBeenCalledWith(
			'category',
			ChannelCategory.DEVICE_INFORMATION,
			'virtual-device',
		);
	});

	// -- the initial state is aggregated, not assumed (P2) --------------------------------------
	//
	// The API allows a virtual device to be created with its channels and linked properties nested in
	// the same request. CHANNEL_PROPERTY_CREATED then fires for each of those *before* DEVICE_CREATED,
	// so VirtualIndexMaintenanceListener's rebuild can correctly record DISCONNECTED for an offline
	// source before this handler runs at all — and the unconditional CONNECTED this class used to write
	// silently overwrote it, with nothing left to correct it (the next rebuild pass sees no re-wiring,
	// so it schedules no further recompute). Fails against that version, which answered CONNECTED
	// whatever the sources said.

	it('records the state aggregated from its sources, not an assumed CONNECTED', async () => {
		withIndexedSource({ online: false });

		await listener.handleDeviceCreated(virtualDevice);

		expect(connectivity.setConnectionState).toHaveBeenCalledWith(
			'virtual-device',
			expect.objectContaining({ state: ConnectionState.DISCONNECTED }),
		);
	});

	// The discriminator for the case above: it must not have become "always DISCONNECTED once anything
	// is indexed". A device whose sources are all online is still CONNECTED.
	it('records CONNECTED when every indexed source is online', async () => {
		withIndexedSource({ online: true });

		await listener.handleDeviceCreated(virtualDevice);

		expect(connectivity.setConnectionState).toHaveBeenCalledWith(
			'virtual-device',
			expect.objectContaining({ state: ConnectionState.CONNECTED }),
		);
	});

	it('creates the device_information channel itself when it does not exist yet', async () => {
		channelsService.findOneBy.mockResolvedValueOnce(null);
		channelsService.create.mockResolvedValue(infoChannel);

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsService.create).toHaveBeenCalledWith(
			expect.objectContaining({
				device: 'virtual-device',
				category: ChannelCategory.DEVICE_INFORMATION,
				identifier: 'device_information',
			}),
		);
	});

	it('creates manufacturer as an owned, read-only string property', async () => {
		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).toHaveBeenCalledWith(
			'info-channel',
			expect.objectContaining({
				category: PropertyCategory.MANUFACTURER,
				value: 'FastyBird',
				value_origin: VirtualValueOrigin.LOCAL,
				permissions: [PermissionType.READ_ONLY],
				data_type: DataTypeType.STRING,
			}),
		);
	});

	it('creates model as an owned, read-only string property', async () => {
		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).toHaveBeenCalledWith(
			'info-channel',
			expect.objectContaining({
				category: PropertyCategory.MODEL,
				value: 'Virtual Generic',
				value_origin: VirtualValueOrigin.LOCAL,
				permissions: [PermissionType.READ_ONLY],
				data_type: DataTypeType.STRING,
			}),
		);
	});

	// The synthesis is fire-and-forget off DEVICE_CREATED and nothing waits for it, so the device — and
	// with it the channel — can be deleted while it runs. A create landing on the far side of that
	// cascade leaves a property pointing at a channel that no longer exists: unreachable through any
	// endpoint, and past the cascade that would have taken it. CI caught exactly that as a stray
	// `serial_number` with a null channel.
	it('removes a property it created into a channel that has since been deleted', async () => {
		channelsService.findOne.mockResolvedValue(null);

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.remove).toHaveBeenCalled();
	});

	// The ordinary case, so the cleanup above cannot be satisfied by removing everything it creates.
	it('keeps the properties it created while their channel is still there', async () => {
		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.remove).not.toHaveBeenCalled();
	});

	it("creates serial_number as an owned, read-only string property set to the device's own id", async () => {
		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).toHaveBeenCalledWith(
			'info-channel',
			expect.objectContaining({
				category: PropertyCategory.SERIAL_NUMBER,
				value: 'virtual-device',
				value_origin: VirtualValueOrigin.LOCAL,
				permissions: [PermissionType.READ_ONLY],
				data_type: DataTypeType.STRING,
			}),
		);
	});

	it('creates exactly the three owned properties plus the connection state one, no more', async () => {
		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).toHaveBeenCalledTimes(4);
	});

	it('does not recreate a property that already exists', async () => {
		channelsPropertiesService.findOneBy.mockResolvedValue({ id: 'existing' });

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).not.toHaveBeenCalled();
	});

	// #1867: the thermostat, light group and measurement wizards create these three properties
	// unseeded inside their atomic creation, which refuses values. Finding them is therefore the
	// ordinary case, and skipping them left every such device with no manufacturer, model or serial.
	it('writes the derived values into device information properties that exist without one', async () => {
		channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
			Promise.resolve(
				category === PropertyCategory.STATUS ? null : { id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category },
			),
		);

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'manufacturer-id',
			{
				type: DEVICES_VIRTUAL_TYPE,
				value: 'FastyBird',
			},
			ownedValueWrite,
		);
		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'model-id',
			{
				type: DEVICES_VIRTUAL_TYPE,
				value: 'Virtual Generic',
			},
			ownedValueWrite,
		);
		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'serial_number-id',
			{
				type: DEVICES_VIRTUAL_TYPE,
				value: 'virtual-device',
			},
			ownedValueWrite,
		);
	});

	it('leaves a device information property that already holds its value alone', async () => {
		const values = new Map<string, string>([
			['manufacturer-id', 'FastyBird'],
			['model-id', 'Virtual Generic'],
			['serial_number-id', 'virtual-device'],
		]);
		const propertyValues = {
			readLatest: jest.fn((property: { id: string }) => Promise.resolve({ value: values.get(property.id) ?? null })),
		};

		listener = new VirtualDeviceInformationListener(
			channelsService as unknown as ChannelsService,
			channelsPropertiesService as unknown as ChannelsPropertiesService,
			{ recompute: jest.fn().mockResolvedValue(undefined) } as unknown as VirtualStatusListener,
			propertyValues as unknown as PropertyValueService,
		);
		channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
			Promise.resolve(
				category === PropertyCategory.STATUS
					? connectionStateProperty(VirtualValueOrigin.LOCAL)
					: { id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category },
			),
		);

		await listener.handleDeviceCreated(virtualDevice);

		expect(propertyValues.readLatest).toHaveBeenCalledTimes(3);
		expect(channelsPropertiesService.update).not.toHaveBeenCalled();
	});

	it('replaces the old generic model with the one derived from the device', async () => {
		const propertyValues = {
			readLatest: jest.fn((property: { id: string }) =>
				Promise.resolve({ value: property.id === 'model-id' ? 'Virtual Device' : null }),
			),
		};

		listener = new VirtualDeviceInformationListener(
			channelsService as unknown as ChannelsService,
			channelsPropertiesService as unknown as ChannelsPropertiesService,
			{ recompute: jest.fn().mockResolvedValue(undefined) } as unknown as VirtualStatusListener,
			propertyValues as unknown as PropertyValueService,
		);
		channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
			Promise.resolve(
				category === PropertyCategory.MODEL ? { id: 'model-id', type: DEVICES_VIRTUAL_TYPE, category } : null,
			),
		);

		await listener.handleDeviceCreated({
			...virtualDevice,
			category: DeviceCategory.THERMOSTAT,
			mode: VirtualDeviceMode.CLIMATE_CONTROLLER,
		} as unknown as DeviceEntity);

		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'model-id',
			{
				type: DEVICES_VIRTUAL_TYPE,
				value: 'Virtual Thermostat',
			},
			ownedValueWrite,
		);
	});

	describe('properties it does not own', () => {
		const informationProperty = (
			category: PropertyCategory,
			valueOrigin: VirtualValueOrigin,
			sourcePropertyId: string | null,
		): VirtualChannelPropertyEntity => {
			const property = new VirtualChannelPropertyEntity();

			// `type` is a getter on the entity, so it is not assigned here.
			Object.assign(property, { id: `${category}-id`, category, valueOrigin, sourcePropertyId });

			return property;
		};

		// A write to a projecting property resolves to its source, so asserting the virtual values there
		// would overwrite the physical device's own identification.
		it.each([
			['projects', VirtualValueOrigin.SOURCE, 'physical-prop'],
			['derives from', VirtualValueOrigin.DERIVED, 'physical-prop'],
			['is an orphan that would project', VirtualValueOrigin.SOURCE, null],
		])('never writes through a property that %s a source', async (_label, valueOrigin, sourcePropertyId) => {
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve(
					category === PropertyCategory.STATUS
						? connectionStateProperty(VirtualValueOrigin.LOCAL)
						: informationProperty(category, valueOrigin, sourcePropertyId),
				),
			);

			await listener.handleDeviceCreated(virtualDevice);

			expect(channelsPropertiesService.findOneBy).toHaveBeenCalledWith(
				'category',
				PropertyCategory.SERIAL_NUMBER,
				'info-channel',
			);
			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		it('still asserts the value of a locally owned one', async () => {
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve(
					category === PropertyCategory.STATUS
						? connectionStateProperty(VirtualValueOrigin.LOCAL)
						: informationProperty(category, VirtualValueOrigin.LOCAL, null),
				),
			);

			await listener.handleDeviceCreated(virtualDevice);

			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'serial_number-id',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'virtual-device',
				},
				ownedValueWrite,
			);
			expect(channelsPropertiesService.update).toHaveBeenCalledTimes(3);
		});
	});

	describe('creation synthesis', () => {
		const withDevicesService = (devicesService: { findOne: jest.Mock }): void => {
			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn().mockResolvedValue(undefined) } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);
		};

		// A delayed or redelivered DEVICE_CREATED can reach the front of the queue after an update of
		// the device was already asserted; its snapshot must not write the older model last.
		it('derives the values from the device as it is now, not from the creation event', async () => {
			const devicesService = {
				findOne: jest.fn().mockResolvedValue({
					...virtualDevice,
					category: DeviceCategory.SENSOR,
					mode: VirtualDeviceMode.SENSOR_AGGREGATE,
				}),
			};
			withDevicesService(devicesService);
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve(
					category === PropertyCategory.STATUS
						? connectionStateProperty(VirtualValueOrigin.LOCAL)
						: { id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category },
				),
			);

			await listener.handleDeviceCreated({ ...virtualDevice, category: DeviceCategory.LIGHTING } as DeviceEntity);

			expect(devicesService.findOne).toHaveBeenCalledWith(virtualDevice.id, DEVICES_VIRTUAL_TYPE);
			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'model-id',
				{ type: DEVICES_VIRTUAL_TYPE, value: 'Virtual Sensor Aggregate' },
				ownedValueWrite,
			);
			expect(channelsPropertiesService.update).not.toHaveBeenCalledWith(
				'model-id',
				{ type: DEVICES_VIRTUAL_TYPE, value: 'Virtual Lighting' },
				ownedValueWrite,
			);
		});

		it('creates the missing properties from the reloaded device', async () => {
			withDevicesService({
				findOne: jest.fn().mockResolvedValue({ ...virtualDevice, category: DeviceCategory.SENSOR }),
			});

			await listener.handleDeviceCreated({ ...virtualDevice, category: DeviceCategory.LIGHTING } as DeviceEntity);

			expect(channelsPropertiesService.create).toHaveBeenCalledWith(
				'info-channel',
				expect.objectContaining({ category: PropertyCategory.MODEL, value: 'Virtual Sensor' }),
			);
		});

		it('synthesizes nothing for a device deleted before its turn came', async () => {
			withDevicesService({ findOne: jest.fn().mockResolvedValue(null) });

			await listener.handleDeviceCreated(virtualDevice);

			expect(channelsService.findOneBy).not.toHaveBeenCalled();
			expect(channelsPropertiesService.create).not.toHaveBeenCalled();
			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		it('writes nothing from the creation event when the device cannot be reloaded', async () => {
			const devicesService = { findOne: jest.fn().mockRejectedValue(new Error('boom')) };
			withDevicesService(devicesService);

			await expect(listener.handleDeviceCreated(virtualDevice)).resolves.toBeUndefined();

			expect(devicesService.findOne).toHaveBeenCalledTimes(2);
			expect(channelsPropertiesService.create).not.toHaveBeenCalled();
			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});
	});

	describe('ownership at the value write', () => {
		const ownedInformationProperty = (category: PropertyCategory): VirtualChannelPropertyEntity => {
			const property = new VirtualChannelPropertyEntity();

			Object.assign(property, {
				id: `${category}-id`,
				category,
				valueOrigin: VirtualValueOrigin.LOCAL,
				sourcePropertyId: null,
			});

			return property;
		};

		beforeEach(() => {
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve(
					category === PropertyCategory.STATUS
						? connectionStateProperty(VirtualValueOrigin.LOCAL)
						: ownedInformationProperty(category),
				),
			);
		});

		// The listener's own valueOrigin check reads the row before the write takes the structure lock;
		// a PATCH can remap it to a source in between. The precondition is what ChannelsPropertiesService
		// judges on the row it re-reads under that lock, so it must refuse exactly such a row.
		it('hands the write a precondition that refuses a row remapped to a source', async () => {
			await listener.handleDeviceCreated(virtualDevice);

			const calls = channelsPropertiesService.update.mock.calls as [
				string,
				unknown,
				{ precondition: (row: ChannelPropertyEntity) => boolean },
			][];
			const options = calls.find(([id]) => id === 'model-id')?.[2] as {
				precondition: (row: ChannelPropertyEntity) => boolean;
			};
			const remapped = ownedInformationProperty(PropertyCategory.MODEL);
			Object.assign(remapped, { valueOrigin: VirtualValueOrigin.SOURCE, sourcePropertyId: 'physical-prop' });

			expect(options.precondition(ownedInformationProperty(PropertyCategory.MODEL))).toBe(true);
			expect(options.precondition(remapped)).toBe(false);
		});

		it('leaves a property remapped under it alone and still asserts the others', async () => {
			channelsPropertiesService.update.mockImplementation((id: string) =>
				id === 'model-id'
					? Promise.reject(new DevicesPreconditionFailedException('remapped meanwhile'))
					: Promise.resolve(undefined),
			);

			await expect(listener.handleDeviceCreated(virtualDevice)).resolves.toBeUndefined();

			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'serial_number-id',
				{ type: DEVICES_VIRTUAL_TYPE, value: 'virtual-device' },
				ownedValueWrite,
			);
		});
	});

	describe('device update', () => {
		const withPropertyValues = (values: Map<string, string>): { readLatest: jest.Mock; recompute: jest.Mock } => {
			const propertyValues = {
				readLatest: jest.fn((property: { id: string }) => Promise.resolve({ value: values.get(property.id) ?? null })),
			};
			const recompute = jest.fn().mockResolvedValue(undefined);

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute } as unknown as VirtualStatusListener,
				propertyValues as unknown as PropertyValueService,
			);
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve(
					category === PropertyCategory.STATUS ? null : { id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category },
				),
			);

			return { readLatest: propertyValues.readLatest, recompute };
		};

		it('recomputes the model when the category or mode changed', async () => {
			const { recompute } = withPropertyValues(
				new Map([
					['manufacturer-id', 'FastyBird'],
					['model-id', 'Virtual Sensor'],
					['serial_number-id', 'virtual-device'],
				]),
			);

			await listener.handleDeviceUpdated({
				...virtualDevice,
				category: DeviceCategory.SENSOR,
				mode: VirtualDeviceMode.SENSOR_AGGREGATE,
			} as unknown as DeviceEntity);

			expect(channelsPropertiesService.update).toHaveBeenCalledTimes(1);
			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'model-id',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'Virtual Sensor Aggregate',
				},
				ownedValueWrite,
			);
			expect(recompute).not.toHaveBeenCalled();
		});

		it('writes nothing when the derived values have not changed', async () => {
			withPropertyValues(
				new Map([
					['manufacturer-id', 'FastyBird'],
					['model-id', 'Virtual Sensor'],
					['serial_number-id', 'virtual-device'],
				]),
			);

			await listener.handleDeviceUpdated({ ...virtualDevice, category: DeviceCategory.SENSOR } as DeviceEntity);

			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		it('ignores devices that are not virtual', async () => {
			await listener.handleDeviceUpdated({ id: 'other', type: 'devices-shelly-ng' } as DeviceEntity);

			expect(channelsService.findOneBy).not.toHaveBeenCalled();
			expect(channelsPropertiesService.findOneBy).not.toHaveBeenCalled();
		});

		it('logs and swallows errors rather than rejecting', async () => {
			channelsPropertiesService.findOneBy.mockRejectedValue(new Error('boom'));

			await expect(listener.handleDeviceUpdated(virtualDevice)).resolves.toBeUndefined();
		});

		it('never lets an older update overwrite the model of a newer one', async () => {
			const values = new Map([
				['manufacturer-id', 'FastyBird'],
				['model-id', 'Virtual Light'],
				['serial_number-id', 'virtual-device'],
			]);
			const { readLatest } = withPropertyValues(values);
			channelsPropertiesService.update.mockImplementation((id: string, dto: { value: string }) => {
				values.set(id, dto.value);

				return Promise.resolve(undefined);
			});

			// The first update's model read is held until the second update has had every chance to
			// finish, which is the interleaving where the older snapshot used to write last.
			let release: () => void = () => {};
			const gate = new Promise<void>((resolve) => (release = resolve));
			let held = false;
			const read = readLatest.getMockImplementation() as (property: {
				id: string;
			}) => Promise<{ value: string | null }>;
			readLatest.mockImplementation(async (property: { id: string }) => {
				if (property.id === 'model-id' && !held) {
					held = true;
					const answer = await read(property);
					await gate;

					return answer;
				}

				return read(property);
			});

			const older = listener.handleDeviceUpdated({ ...virtualDevice, category: DeviceCategory.SENSOR } as DeviceEntity);
			const newer = listener.handleDeviceUpdated({
				...virtualDevice,
				category: DeviceCategory.SENSOR,
				mode: VirtualDeviceMode.SENSOR_AGGREGATE,
			} as unknown as DeviceEntity);

			await new Promise((resolve) => setImmediate(resolve));
			release();
			await Promise.all([older, newer]);

			expect(values.get('model-id')).toBe('Virtual Sensor Aggregate');
			expect(channelsPropertiesService.update).toHaveBeenLastCalledWith(
				'model-id',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'Virtual Sensor Aggregate',
				},
				ownedValueWrite,
			);
		});

		it('derives the model from the device as it is now, not from the event snapshot', async () => {
			const propertyValues = {
				readLatest: jest.fn().mockResolvedValue({ value: null }),
			};
			const devicesService = {
				findOne: jest.fn().mockResolvedValue({
					...virtualDevice,
					category: DeviceCategory.SENSOR,
					mode: VirtualDeviceMode.SENSOR_AGGREGATE,
				}),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				propertyValues as unknown as PropertyValueService,
				devicesService as unknown as DevicesService,
			);
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve({ id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category }),
			);

			await listener.handleDeviceUpdated({ ...virtualDevice, category: DeviceCategory.LIGHTING } as DeviceEntity);

			expect(devicesService.findOne).toHaveBeenCalledWith(virtualDevice.id, DEVICES_VIRTUAL_TYPE);
			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'model-id',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'Virtual Sensor Aggregate',
				},
				ownedValueWrite,
			);
		});

		it('writes nothing from the event snapshot when the device cannot be reloaded', async () => {
			const devicesService = { findOne: jest.fn().mockRejectedValue(new Error('boom')) };

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);

			await expect(
				listener.handleDeviceUpdated({ ...virtualDevice, category: DeviceCategory.LIGHTING } as DeviceEntity),
			).resolves.toBeUndefined();

			expect(devicesService.findOne).toHaveBeenCalledTimes(2);
			expect(channelsService.findOneBy).not.toHaveBeenCalled();
			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		it('writes nothing for a device deleted before its turn came', async () => {
			const devicesService = { findOne: jest.fn().mockResolvedValue(null) };

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);

			await listener.handleDeviceUpdated(virtualDevice);

			expect(channelsService.findOneBy).not.toHaveBeenCalled();
			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
			expect(channelsPropertiesService.create).not.toHaveBeenCalled();
		});
	});

	describe('startup backfill', () => {
		it('ensures the device information of every existing virtual device, without recomputing status', async () => {
			const recompute = jest.fn().mockResolvedValue(undefined);
			const devices = [
				{ id: 'device-a', type: DEVICES_VIRTUAL_TYPE, category: DeviceCategory.LIGHTING },
				{ id: 'device-b', type: DEVICES_VIRTUAL_TYPE, category: DeviceCategory.SENSOR },
			];
			const devicesService = {
				findAll: jest.fn().mockResolvedValue(devices),
				findOne: jest.fn((id: string) => Promise.resolve(devices.find((device) => device.id === id) ?? null)),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);
			channelsPropertiesService.findOneBy.mockImplementation(
				(_column: string, category: PropertyCategory, channelId: string) =>
					Promise.resolve({ id: `${channelId}-${category}`, type: DEVICES_VIRTUAL_TYPE, category }),
			);
			channelsService.findOneBy.mockImplementation((_column: string, _value: string, deviceId: string) =>
				Promise.resolve({ id: `${deviceId}-info`, type: DEVICES_VIRTUAL_TYPE }),
			);

			await listener.onApplicationBootstrap();

			expect(devicesService.findAll).toHaveBeenCalledWith(DEVICES_VIRTUAL_TYPE);
			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'device-a-info-serial_number',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'device-a',
				},
				ownedValueWrite,
			);
			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'device-b-info-model',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'Virtual Sensor',
				},
				ownedValueWrite,
			);
			expect(channelsPropertiesService.update).toHaveBeenCalledTimes(6);
			expect(recompute).not.toHaveBeenCalled();
		});

		it('creates the properties of a device that is missing them', async () => {
			const devicesService = {
				findAll: jest.fn().mockResolvedValue([{ id: 'device-a', type: DEVICES_VIRTUAL_TYPE }]),
				findOne: jest.fn().mockResolvedValue({ id: 'device-a', type: DEVICES_VIRTUAL_TYPE }),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);

			await listener.onApplicationBootstrap();

			expect(channelsPropertiesService.create).toHaveBeenCalledTimes(3);
			expect(channelsPropertiesService.create).toHaveBeenCalledWith(
				'info-channel',
				expect.objectContaining({ category: PropertyCategory.SERIAL_NUMBER, value: 'device-a' }),
			);
		});

		it('keeps going past a device that fails, and never rejects', async () => {
			const devices = [
				{ id: 'device-a', type: DEVICES_VIRTUAL_TYPE },
				{ id: 'device-b', type: DEVICES_VIRTUAL_TYPE },
			];
			const devicesService = {
				findAll: jest.fn().mockResolvedValue(devices),
				findOne: jest.fn((id: string) => Promise.resolve(devices.find((device) => device.id === id) ?? null)),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);
			channelsPropertiesService.create
				.mockRejectedValueOnce(new Error('boom'))
				.mockResolvedValue({ id: 'created', channel: 'info-channel' });

			await expect(listener.onApplicationBootstrap()).resolves.toBeUndefined();

			expect(channelsPropertiesService.create).toHaveBeenCalledWith(
				'info-channel',
				expect.objectContaining({ category: PropertyCategory.SERIAL_NUMBER, value: 'device-b' }),
			);
		});

		it('derives the values from the device as it is when its turn comes, not from the startup snapshot', async () => {
			const devicesService = {
				findAll: jest
					.fn()
					.mockResolvedValue([{ id: 'device-a', type: DEVICES_VIRTUAL_TYPE, category: DeviceCategory.LIGHTING }]),
				findOne: jest.fn().mockResolvedValue({
					id: 'device-a',
					type: DEVICES_VIRTUAL_TYPE,
					category: DeviceCategory.SENSOR,
					mode: VirtualDeviceMode.SENSOR_AGGREGATE,
				}),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve({ id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category }),
			);

			await listener.onApplicationBootstrap();

			expect(devicesService.findOne).toHaveBeenCalledWith('device-a', DEVICES_VIRTUAL_TYPE);
			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'model-id',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'Virtual Sensor Aggregate',
				},
				ownedValueWrite,
			);
			expect(channelsPropertiesService.update).not.toHaveBeenCalledWith(
				'model-id',
				{
					type: DEVICES_VIRTUAL_TYPE,
					value: 'Virtual Light',
				},
				ownedValueWrite,
			);
		});

		it('writes nothing for a device deleted before its turn came, and still backfills the rest', async () => {
			const devicesService = {
				findAll: jest.fn().mockResolvedValue([
					{ id: 'device-a', type: DEVICES_VIRTUAL_TYPE },
					{ id: 'device-b', type: DEVICES_VIRTUAL_TYPE },
				]),
				findOne: jest.fn((id: string) =>
					Promise.resolve(id === 'device-a' ? null : { id, type: DEVICES_VIRTUAL_TYPE }),
				),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);

			await listener.onApplicationBootstrap();

			expect(channelsService.findOneBy).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'device-a');
			expect(channelsPropertiesService.create).toHaveBeenCalledTimes(3);
			expect(channelsPropertiesService.create).not.toHaveBeenCalledWith(
				expect.anything(),
				expect.objectContaining({ value: 'device-a' }),
			);
			expect(channelsPropertiesService.create).toHaveBeenCalledWith(
				'info-channel',
				expect.objectContaining({ category: PropertyCategory.SERIAL_NUMBER, value: 'device-b' }),
			);
		});

		// The startup snapshot may predate an update whose newer model was already asserted, so a failed
		// reload must not fall back to it: writing nothing leaves the newer value in place.
		it('writes nothing from the startup snapshot when the device cannot be reloaded', async () => {
			const devicesService = {
				findAll: jest
					.fn()
					.mockResolvedValue([{ id: 'device-a', type: DEVICES_VIRTUAL_TYPE, category: DeviceCategory.LIGHTING }]),
				findOne: jest.fn().mockRejectedValue(new Error('boom')),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve({ id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category }),
			);

			await expect(listener.onApplicationBootstrap()).resolves.toBeUndefined();

			expect(devicesService.findOne).toHaveBeenCalledTimes(2);
			expect(channelsService.findOneBy).not.toHaveBeenCalled();
			expect(channelsPropertiesService.create).not.toHaveBeenCalled();
			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		it('retries a failed reload once and derives the values from the device it then reads', async () => {
			const devicesService = {
				findAll: jest
					.fn()
					.mockResolvedValue([{ id: 'device-a', type: DEVICES_VIRTUAL_TYPE, category: DeviceCategory.LIGHTING }]),
				findOne: jest
					.fn()
					.mockRejectedValueOnce(new Error('busy'))
					.mockResolvedValue({ id: 'device-a', type: DEVICES_VIRTUAL_TYPE, category: DeviceCategory.SENSOR }),
			};

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);
			channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) =>
				Promise.resolve({ id: `${category}-id`, type: DEVICES_VIRTUAL_TYPE, category }),
			);

			await listener.onApplicationBootstrap();

			expect(devicesService.findOne).toHaveBeenCalledTimes(2);
			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'model-id',
				{ type: DEVICES_VIRTUAL_TYPE, value: 'Virtual Sensor' },
				ownedValueWrite,
			);
		});

		it('does not reject when the devices cannot be loaded', async () => {
			const devicesService = { findAll: jest.fn().mockRejectedValue(new Error('no such table')) };

			listener = new VirtualDeviceInformationListener(
				channelsService as unknown as ChannelsService,
				channelsPropertiesService as unknown as ChannelsPropertiesService,
				{ recompute: jest.fn() } as unknown as VirtualStatusListener,
				undefined,
				devicesService as unknown as DevicesService,
			);

			await expect(listener.onApplicationBootstrap()).resolves.toBeUndefined();
		});
	});

	describe('virtualDeviceModel', () => {
		it.each([
			[VirtualDeviceMode.CLIMATE_CONTROLLER, DeviceCategory.THERMOSTAT, 'Virtual Thermostat'],
			[VirtualDeviceMode.ACTUATOR_GROUP, DeviceCategory.LIGHTING, 'Virtual Lighting Group'],
			[VirtualDeviceMode.SENSOR_AGGREGATE, DeviceCategory.SENSOR, 'Virtual Sensor Aggregate'],
			[VirtualDeviceMode.SENSOR_TRANSFORM, DeviceCategory.SENSOR, 'Virtual Sensor Transform'],
			[VirtualDeviceMode.PROJECTION, DeviceCategory.AIR_CONDITIONER, 'Virtual Air Conditioner'],
			[undefined, undefined, 'Virtual Generic'],
		])('derives the model of a %s %s device', (mode, category, expected) => {
			expect(virtualDeviceModel({ mode, category } as Parameters<typeof virtualDeviceModel>[0])).toBe(expected);
		});
	});

	it('skips synthesis when the device information channel can be neither found nor created', async () => {
		channelsService.findOneBy.mockResolvedValue(null);
		channelsService.create.mockRejectedValue(new Error('constraint violation'));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).not.toHaveBeenCalled();
	});

	// -- the device_information channel survives a failed create -----------------------------------
	//
	// One create plus one re-find can come away with nothing, and on a device created with its channels
	// nested in the same request it demonstrably did: DeviceConnectivityService's own find-or-create for
	// this channel is genuinely in flight at the same time (CHANNEL_PROPERTY_CREATED fires before
	// DEVICE_CREATED, so a rebuild-driven recompute is already running), and concurrent saves on
	// SQLite's shared QueryRunner do not always fail cleanly — the observed failure was an INSERT that
	// reported success and was then rolled back underneath. The device was left with no
	// device_information channel at all and no later event to try again on.

	it('retries the device information channel create when one attempt fails outright', async () => {
		channelsService.findOneBy.mockResolvedValue(null);
		channelsService.create.mockRejectedValueOnce(new Error('insert rolled back')).mockResolvedValue(infoChannel);

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsService.create).toHaveBeenCalledTimes(2);
		// Synthesis carried on past the channel rather than abandoning the device.
		expect(channelsPropertiesService.create).toHaveBeenCalled();
	});

	it('uses the row that won when a concurrent creator got there first', async () => {
		// The other outcome of the same race: our insert loses the unique constraint, and the winner's
		// row is committed and therefore visible to the very next lookup.
		channelsService.findOneBy.mockResolvedValueOnce(null).mockResolvedValue(infoChannel);
		channelsService.create.mockRejectedValue(new Error('UNIQUE constraint failed'));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).toHaveBeenCalled();
	});

	it('gives up after a bounded number of attempts rather than looping forever', async () => {
		channelsService.findOneBy.mockResolvedValue(null);
		channelsService.create.mockRejectedValue(new Error('persistently broken'));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsService.create).toHaveBeenCalledTimes(3);
		expect(channelsPropertiesService.create).not.toHaveBeenCalled();
	});

	it('logs and swallows unexpected errors rather than rejecting', async () => {
		connectivity.setConnectionState.mockRejectedValue(new Error('boom'));

		await expect(listener.handleDeviceCreated(virtualDevice)).resolves.toBeUndefined();
	});

	// -- the connection-state property is owned, not projected ---------------------------------
	//
	// Regression tests for every virtual device being permanently uncommandable. Left to
	// DeviceConnectivityService, the `status` property is created by generic module code with no
	// `value_origin` to give — so on a virtual device it takes the SOURCE column default with a null
	// sourcePropertyId, which is verbatim VirtualPropertyIndexService's definition of an ORPHAN.
	// VirtualStatusListener then returns DISCONNECTED for the device however healthy its real sources
	// are, and PropertyCommandService rejects every command against an offline device. The property is
	// owned by the virtual device and projected from nowhere, so it must be LOCAL. Latent until the
	// index started recording orphans at all — before that the degradation branch was unreachable,
	// which is why this only became an outage recently.

	it('creates the connection state property itself, as owned', async () => {
		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.create).toHaveBeenCalledWith(
			'info-channel',
			expect.objectContaining({
				category: PropertyCategory.STATUS,
				value_origin: VirtualValueOrigin.LOCAL,
				permissions: [PermissionType.READ_ONLY],
				data_type: DataTypeType.ENUM,
			}),
		);
	});

	// The whole point of creating it here rather than repairing it afterwards. A property that exists
	// and is already LOCAL before setConnectionState runs is never an orphan for even an instant, so the
	// index rebuild that CHANNEL_PROPERTY_CREATED triggers sees no link change and no spurious
	// DISCONNECTED recompute races the fix.
	it('creates the connection state property before recording connectivity', async () => {
		const order: string[] = [];

		channelsPropertiesService.create.mockImplementation((_channelId: string, dto: { category: PropertyCategory }) => {
			order.push(`create:${dto.category}`);

			return Promise.resolve(undefined);
		});
		connectivity.setConnectionState.mockImplementation(() => {
			order.push('setConnectionState');

			return Promise.resolve(undefined);
		});

		await listener.handleDeviceCreated(virtualDevice);

		expect(order.indexOf(`create:${PropertyCategory.STATUS}`)).toBeLessThan(order.indexOf('setConnectionState'));
	});

	// The format has to accept every state DeviceConnectivityService can write, or its own value writes
	// would fail validation against a property this listener created.
	it('accepts every connection state the connectivity service can write', async () => {
		await listener.handleDeviceCreated(virtualDevice);

		const calls = channelsPropertiesService.create.mock.calls as [
			string,
			{ category: PropertyCategory; format: string[] },
		][];
		const statusCreate = calls.find(([, dto]) => dto.category === PropertyCategory.STATUS);

		expect(statusCreate?.[1].format).toEqual(Object.values(ConnectionState));
	});

	// A device from before this listener owned the property, or one whose earlier synthesis failed
	// partway: it already exists, still projecting, and has to be repaired rather than duplicated.
	it('repairs an existing connection state property that is still an orphan', async () => {
		withConnectionStateProperty(connectionStateProperty(VirtualValueOrigin.SOURCE));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'connection-state-prop',
			expect.objectContaining({ value_origin: VirtualValueOrigin.LOCAL }),
		);
	});

	// `valueOrigin` carries no class field initializer (see VirtualChannelPropertyEntity), so an
	// entity that has not round-tripped through the database reads it as undefined — which means the
	// SOURCE column default, and therefore still an orphan. isProjecting is written as "not LOCAL"
	// precisely so this case is caught too.
	it('repairs an existing connection state property whose origin has not been read back yet', async () => {
		withConnectionStateProperty(connectionStateProperty(undefined));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'connection-state-prop',
			expect.objectContaining({ value_origin: VirtualValueOrigin.LOCAL }),
		);
	});

	it('leaves an already owned connection state property alone', async () => {
		withConnectionStateProperty(connectionStateProperty(VirtualValueOrigin.LOCAL));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.update).not.toHaveBeenCalled();
	});

	it('does not touch the three synthesized device information properties', async () => {
		withConnectionStateProperty(connectionStateProperty(VirtualValueOrigin.SOURCE));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.update).toHaveBeenCalledTimes(1);
		expect(channelsPropertiesService.create).toHaveBeenCalledTimes(3);
	});

	// -- losing the insert race against the generic connectivity service -----------------------
	//
	// Regression tests for the P1. On a virtual device created with linked channels and properties in
	// one request, CHANNEL_PROPERTY_CREATED fires for each of those *before* DEVICE_CREATED — so
	// VirtualIndexMaintenanceListener's rebuild can drive DeviceConnectivityService.setConnectionState()
	// into the same find-or-create concurrently with this handler. The loser of that insert hits
	// @Unique(['identifier', 'channel']). An earlier version let the violation escape to the handler's
	// outer catch, which logged it and returned: the winner's row — created generically, hence SOURCE
	// with a null source — stayed an orphan, and the device stayed permanently DISCONNECTED and
	// uncommandable, which is the exact outcome creating the property here was supposed to prevent.

	// A losing insert: the first STATUS lookup finds nothing, the create is rejected by the unique
	// constraint, and by then the winner's row is committed and visible to the next read.
	const withLostInsertRace = (winner: VirtualChannelPropertyEntity): void => {
		let statusLookups = 0;

		channelsPropertiesService.findOneBy.mockImplementation((_column: string, category: PropertyCategory) => {
			if (category !== PropertyCategory.STATUS) {
				return Promise.resolve(null);
			}

			statusLookups += 1;

			return Promise.resolve(statusLookups === 1 ? null : winner);
		});

		channelsPropertiesService.create.mockImplementation((_channelId: string, dto: { category: PropertyCategory }) =>
			dto.category === PropertyCategory.STATUS
				? Promise.reject(new Error('SQLITE_CONSTRAINT: UNIQUE constraint failed: identifier, channel'))
				: Promise.resolve(undefined),
		);
	};

	it('claims the row that won when its own insert loses the race', async () => {
		withLostInsertRace(connectionStateProperty(VirtualValueOrigin.SOURCE));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'connection-state-prop',
			expect.objectContaining({ value_origin: VirtualValueOrigin.LOCAL }),
		);
	});

	// The winner's row is what the generic path just created, so it has never round-tripped through a
	// `value_origin` — undefined here, which means the SOURCE column default, which means an orphan.
	it('claims a won row whose origin has not been read back yet', async () => {
		withLostInsertRace(connectionStateProperty(undefined));

		await listener.handleDeviceCreated(virtualDevice);

		expect(channelsPropertiesService.update).toHaveBeenCalledWith(
			'connection-state-prop',
			expect.objectContaining({ value_origin: VirtualValueOrigin.LOCAL }),
		);
	});

	// Losing the race is not a failure of the synthesis — the rest of it still has to happen, or the
	// device ends up with no manufacturer/model/serial and no recorded connectivity.
	it('carries on with the rest of the synthesis after losing the race', async () => {
		withLostInsertRace(connectionStateProperty(VirtualValueOrigin.SOURCE));

		await listener.handleDeviceCreated(virtualDevice);

		expect(connectivity.setConnectionState).toHaveBeenCalledWith(
			'virtual-device',
			expect.objectContaining({ state: ConnectionState.CONNECTED }),
		);
		expect(channelsPropertiesService.create).toHaveBeenCalledTimes(4);
	});

	// The retry is bounded, so a create that fails for a reason other than losing a race — a genuinely
	// broken database, say — still terminates rather than spinning forever against a lookup that keeps
	// returning nothing.
	it('gives up after a bounded number of attempts when the create never succeeds', async () => {
		const loggerWarnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

		channelsPropertiesService.create.mockRejectedValue(new Error('database is closed'));

		await expect(listener.handleDeviceCreated(virtualDevice)).resolves.toBeUndefined();

		expect(channelsPropertiesService.create).toHaveBeenCalledTimes(3);

		loggerWarnSpy.mockRestore();
	});

	// -- claimDeviceInformationProperty: the afterCreate mapping hook ---------------------------
	//
	// Registered by DevicesVirtualPlugin on the virtual channel-property mapping, so it runs inside
	// ChannelsPropertiesService.create() — before that call re-reads the row, before it emits
	// CHANNEL_PROPERTY_CREATED, and before its caller holds a copy. That is what makes the guarantee
	// unconditional rather than a narrower race: whichever path creates a property in a virtual
	// device's device_information channel, nothing ever observes it as an orphan.
	//
	// It is also the fix for follow-up 2.7: the connection-state property is deletable through
	// DELETE /channels/:id/properties/:id, synthesis only runs on DEVICE_CREATED, and the next
	// setConnectionState used to recreate it generically as an orphan with nothing left to re-own it.

	describe('claimDeviceInformationProperty', () => {
		const propertyIn = (
			channelCategory: ChannelCategory,
			valueOrigin: VirtualValueOrigin | undefined,
			sourcePropertyId: string | null = null,
			permissions: PermissionType[] = [PermissionType.READ_ONLY],
		): VirtualChannelPropertyEntity => {
			const property = new VirtualChannelPropertyEntity();

			Object.assign(property, {
				id: 'recreated-prop',
				category: PropertyCategory.STATUS,
				valueOrigin,
				sourcePropertyId,
				permissions,
				channel: Object.assign(new ChannelEntity(), { id: 'info-channel', category: channelCategory }),
			});

			return property;
		};

		it('claims an orphan recreated in a device_information channel', async () => {
			await listener.claimDeviceInformationProperty(propertyIn(ChannelCategory.DEVICE_INFORMATION, undefined));

			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'recreated-prop',
				expect.objectContaining({ value_origin: VirtualValueOrigin.LOCAL }),
			);
		});

		// Owned means owned outright. The payload has to say so rather than rely on the row's source
		// already being null: `ensureConnectionStateProperty` claims on `isProjecting` alone, and a
		// `value_origin` sent without a matching `source_property` would merge into `local` + a source —
		// the one pair VirtualDevicesService.assertValueOriginPairSupported refuses to persist.
		it('clears the source when it claims, rather than assuming there is none', async () => {
			await listener.claimDeviceInformationProperty(propertyIn(ChannelCategory.DEVICE_INFORMATION, undefined));

			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'recreated-prop',
				expect.objectContaining({ value_origin: VirtualValueOrigin.LOCAL, source_property: null }),
			);
		});

		// The same hazard as the source above, one field over. A writable projection is legal — that is
		// what forwarding a command means — but carrying those permissions across the claim would merge
		// into a writable *owned* property, which VirtualDevicesService.assertOwnedPropertyNotWritable
		// refuses. A refusal here is a throw out of the afterCreate hook, i.e. a self-inflicted outage
		// rather than a guard, so the claim downgrades instead. Coherent besides: this only ever runs
		// inside a device_information channel, whose contents are read-only by definition.
		it('downgrades a writable property to read-only when it claims it', async () => {
			await listener.claimDeviceInformationProperty(
				propertyIn(ChannelCategory.DEVICE_INFORMATION, undefined, null, [PermissionType.READ_WRITE]),
			);

			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'recreated-prop',
				expect.objectContaining({ value_origin: VirtualValueOrigin.LOCAL, permissions: [PermissionType.READ_ONLY] }),
			);
		});

		// The counterpart: an already read-only property must not have `permissions` sent at all, so a
		// claim still touches nothing but the two origin fields — `omitBy(..., isUndefined)` in
		// ChannelsPropertiesService.update() is what drops it.
		it('does not send permissions when claiming an already read-only property', async () => {
			await listener.claimDeviceInformationProperty(propertyIn(ChannelCategory.DEVICE_INFORMATION, undefined));

			expect(channelsPropertiesService.update).toHaveBeenCalledWith(
				'recreated-prop',
				expect.objectContaining({ permissions: undefined }),
			);
		});

		it('leaves an already owned property alone', async () => {
			await listener.claimDeviceInformationProperty(
				propertyIn(ChannelCategory.DEVICE_INFORMATION, VirtualValueOrigin.LOCAL),
			);

			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		// Deliberately narrow: a property that names a real source was asked for, and silently rewriting
		// it would be worse than the incoherent state the DTO constraints reject up front.
		it('leaves a property that still has a source alone', async () => {
			await listener.claimDeviceInformationProperty(
				propertyIn(ChannelCategory.DEVICE_INFORMATION, VirtualValueOrigin.SOURCE, 'source-prop'),
			);

			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		// Every other channel on a virtual device is pure wiring — an orphan there is a legitimate
		// lifecycle state (its source was deleted) and must degrade the device, not be claimed.
		it('leaves an orphan in any other channel alone', async () => {
			await listener.claimDeviceInformationProperty(propertyIn(ChannelCategory.LIGHT, VirtualValueOrigin.SOURCE));

			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		it('leaves a non-virtual property alone', async () => {
			const property = Object.assign(new ChannelPropertyEntity(), {
				id: 'plain-prop',
				channel: Object.assign(new ChannelEntity(), {
					id: 'info-channel',
					category: ChannelCategory.DEVICE_INFORMATION,
				}),
			});

			await listener.claimDeviceInformationProperty(property);

			expect(channelsPropertiesService.update).not.toHaveBeenCalled();
		});

		it('returns the property it was given, as the mapping hook contract requires', async () => {
			const property = propertyIn(ChannelCategory.DEVICE_INFORMATION, undefined);

			await expect(listener.claimDeviceInformationProperty(property)).resolves.toBe(property);
		});
	});
});
