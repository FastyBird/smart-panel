import { type Ref, computed, onBeforeUnmount, ref } from 'vue';

import { storeToRefs } from 'pinia';
import { v4 as uuid } from 'uuid';

import { SocketDisconnectedError, injectStoresManager, useSockets } from '../../../common';
import { DevicesModuleChannelCategory, DevicesModuleChannelPropertyCategory, DevicesModuleChannelPropertyPermissions } from '../../../openapi.constants';
import { EventType } from '../devices.constants';
import type { IChannelProperty } from '../store/channels.properties.store.types';
import type { IChannel } from '../store/channels.store.types';
import type { IDevice } from '../store/devices.store.types';
import { channelsPropertiesStoreKey, channelsStoreKey, devicesStoreKey } from '../store/keys';

import type { IPropertyCommandResult, IUseDeviceControl } from './types';

interface IUseDeviceControlProps {
	id: IDevice['id'];
}

type PropertyValue = string | number | boolean | null;

interface IPropertyCommand {
	deviceId: IDevice['id'];
	channelId: IChannel['id'];
	value: PropertyValue;
	resolve: (result: IPropertyCommandResult) => void;
}

const DEBOUNCE_DELAY = 300;
// How long the pending value may stay after a finished command while its property is read back
const READ_BACK_TIMEOUT = 10_000;
// The server answers once the device confirmed the value and may work on one command for up to 30 s
const COMMAND_ANSWER_TIMEOUT = 35_000;

// Reasons the server gives that have a message of their own
const DEVICE_OFFLINE_REASON = 'Device is offline';
const SUPERSEDED_REASON = 'Superseded by a newer command';

// Numbers the commands of this page. The server drops an older command it has not sent to the device yet once a newer
// one of the same property arrives, which matters when the older one was left unanswered
const commandSession = uuid();
let commandSequence = 0;

// The commands under way belong to the property, not to the view that sent them: the detail page and the control form
// docked next to it show the same pending value and wait for each other

// Debounce timers for each property
const debounceTimers: Record<IChannelProperty['id'], ReturnType<typeof setTimeout>> = {};

// The newest command of each property that is not sent yet
const queuedCommands: Record<IChannelProperty['id'], IPropertyCommand> = {};

// The newest command of each property, sent or not: the pending value is the one it asked for
const latestCommands: Record<IChannelProperty['id'], IPropertyCommand> = {};

// Pending values (for optimistic updates)
const pendingValues: Ref<Record<IChannelProperty['id'], PropertyValue>> = ref({});

// Loading state for each property
const loadingProperties: Ref<Record<string, boolean>> = ref({});

export const useDeviceControl = ({ id }: IUseDeviceControlProps): IUseDeviceControl => {
	const storesManager = injectStoresManager();

	const devicesStore = storesManager.getStore(devicesStoreKey);
	const channelsStore = storesManager.getStore(channelsStoreKey);
	const channelsPropertiesStore = storesManager.getStore(channelsPropertiesStoreKey);

	const { data: devicesData, semaphore: devicesSemaphore } = storeToRefs(devicesStore);
	const { data: channelsData, semaphore: channelsSemaphore, firstLoad: channelsFirstLoad } = storeToRefs(channelsStore);
	const { semaphore: propertiesSemaphore, firstLoad: propertiesFirstLoad } = storeToRefs(channelsPropertiesStore);

	const { sendCommand } = useSockets();

	const device = computed<IDevice | null>((): IDevice | null => {
		if (id === null) {
			return null;
		}

		return devicesData.value[id] ?? null;
	});

	const channels = computed<IChannel[]>((): IChannel[] => {
		return Object.values(channelsData.value).filter((channel) => {
			// Filter out device_information channel and channels not belonging to this device
			return channel.device === id && channel.category !== DevicesModuleChannelCategory.device_information;
		});
	});

	const controllableChannels = computed<IChannel[]>((): IChannel[] => {
		// Return channels that have at least one writable property and are not hardware inputs
		return channels.value.filter((channel) => {
			if (
				channel.category === DevicesModuleChannelCategory.button ||
				channel.category === DevicesModuleChannelCategory.binary_input ||
				channel.category === DevicesModuleChannelCategory.analog_input
			) {
				return false;
			}

			const properties = channelsPropertiesStore.findForChannel(channel.id);

			return properties.some(
				(property) =>
					property.permissions.includes(DevicesModuleChannelPropertyPermissions.rw) ||
					property.permissions.includes(DevicesModuleChannelPropertyPermissions.wo)
			);
		});
	});

	const hasControllableProperties = computed<boolean>((): boolean => {
		return controllableChannels.value.length > 0;
	});

	// The store has them in the order they were loaded in: the switch comes first, the others follow by category
	const getPropertiesForChannel = (channelId: IChannel['id']): IChannelProperty[] => {
		const isSwitch = (property: IChannelProperty): boolean => property.category === DevicesModuleChannelPropertyCategory.on;

		return channelsPropertiesStore
			.findForChannel(channelId)
			.slice()
			.sort((a, b) => Number(isSwitch(b)) - Number(isSwitch(a)) || String(a.category).localeCompare(String(b.category)));
	};

	const isPropertyWritable = (property: IChannelProperty): boolean => {
		return (
			property.permissions.includes(DevicesModuleChannelPropertyPermissions.rw) ||
			property.permissions.includes(DevicesModuleChannelPropertyPermissions.wo)
		);
	};

	const getPropertyValue = (propertyId: IChannelProperty['id']): PropertyValue => {
		// Return pending value if exists
		const pendingValue = pendingValues.value[propertyId];
		if (pendingValue !== undefined) {
			return pendingValue;
		}

		const property = channelsPropertiesStore.findById(propertyId);

		return property?.value?.value ?? null;
	};

	const isPropertyLoading = (propertyId: IChannelProperty['id']): boolean => {
		return loadingProperties.value[propertyId] ?? false;
	};

	const clearPendingValue = (propertyId: IChannelProperty['id'], command: IPropertyCommand): void => {
		// The user has asked for another value meanwhile
		if (latestCommands[propertyId] !== command) {
			return;
		}

		delete latestCommands[propertyId];
		delete pendingValues.value[propertyId];
	};

	/**
	 * Shows what the property really holds after its command finished: the device may have rounded the value or refused
	 * it, and the event that says so may have been missed.
	 */
	const readBack = async (propertyId: IChannelProperty['id'], command: IPropertyCommand): Promise<void> => {
		if (latestCommands[propertyId] !== command) {
			return;
		}

		const { channelId } = command;
		const failsafe = setTimeout(() => clearPendingValue(propertyId, command), READ_BACK_TIMEOUT);

		try {
			// A read that is still running may have been answered before the command was, and `get` would join it
			if (channelsPropertiesStore.getting(propertyId)) {
				await channelsPropertiesStore.get({ id: propertyId, channelId }).catch(() => undefined);
			}

			await channelsPropertiesStore.get({ id: propertyId, channelId });
		} catch {
			// The stored value is the best one known then
		} finally {
			clearTimeout(failsafe);
			clearPendingValue(propertyId, command);
		}
	};

	const executeCommand = async (propertyId: IChannelProperty['id'], command: IPropertyCommand): Promise<IPropertyCommandResult> => {
		try {
			const result = await sendCommand(
				EventType.CHANNEL_PROPERTY_SET,
				{
					context: {
						origin: 'admin',
					},
					order: { session: commandSession, sequence: ++commandSequence },
					properties: [
						{
							device: command.deviceId,
							channel: command.channelId,
							property: propertyId,
							value: command.value,
						},
					],
				},
				'DevicesModule.Internal.SetPropertyValue',
				COMMAND_ANSWER_TIMEOUT
			);

			switch (result) {
				case true:
					return { status: 'confirmed' };
				case DEVICE_OFFLINE_REASON:
					return { status: 'offline' };
				case SUPERSEDED_REASON:
					return { status: 'superseded' };
				case 'err':
					return { status: 'failed' };
				default:
					return { status: 'failed', reason: result };
			}
		} catch (error) {
			return { status: error instanceof SocketDisconnectedError ? 'disconnected' : 'unconfirmed' };
		}
	};

	/**
	 * Sends the queued command of a property unless another one is in flight; it follows once that one is answered.
	 * Two commands on their way at the same time could reach the device in either order.
	 */
	const sendQueuedCommand = async (propertyId: IChannelProperty['id']): Promise<void> => {
		clearTimeout(debounceTimers[propertyId]);
		delete debounceTimers[propertyId];

		const command = queuedCommands[propertyId];

		if (!command || isPropertyLoading(propertyId)) {
			return;
		}

		delete queuedCommands[propertyId];

		loadingProperties.value[propertyId] = true;

		const result = await executeCommand(propertyId, command);

		delete loadingProperties.value[propertyId];

		command.resolve(result);

		// A command whose debounce is still running is sent by its timer
		if (!(propertyId in debounceTimers)) {
			void sendQueuedCommand(propertyId);
		}

		if (result.status === 'disconnected') {
			// Nothing was sent, so there is nothing to read back
			clearPendingValue(propertyId, command);

			return;
		}

		await readBack(propertyId, command);
	};

	const setPropertyValue = (channelId: IChannel['id'], propertyId: IChannelProperty['id'], value: PropertyValue): Promise<IPropertyCommandResult> => {
		if (!channelsPropertiesStore.findById(propertyId)) {
			return Promise.resolve({ status: 'failed' });
		}

		clearTimeout(debounceTimers[propertyId]);

		// Never sent, the newer value takes its place
		queuedCommands[propertyId]?.resolve({ status: 'replaced' });

		return new Promise((resolve) => {
			const command: IPropertyCommand = { deviceId: id, channelId, value, resolve };

			queuedCommands[propertyId] = command;
			latestCommands[propertyId] = command;

			// Set optimistic value immediately
			pendingValues.value[propertyId] = value;

			debounceTimers[propertyId] = setTimeout(() => void sendQueuedCommand(propertyId), DEBOUNCE_DELAY);
		});
	};

	const fetchDevice = async (): Promise<void> => {
		const item = id in devicesData.value ? devicesData.value[id] : null;

		if (item?.draft) {
			return;
		}

		await devicesStore.get({ id });
	};

	const fetchChannels = async (): Promise<void> => {
		await channelsStore.fetch({ deviceId: id });
	};

	const failedChannelIds = ref<IChannel['id'][]>([]);

	// Only the channels the control form shows count, and the failure is derived from the loaded state,
	// so a channel that another request loads meanwhile or later stops blocking the form
	const propertiesLoadFailed = computed<boolean>((): boolean =>
		failedChannelIds.value.some(
			(channelId) => channels.value.some((channel) => channel.id === channelId) && !propertiesFirstLoad.value.includes(channelId)
		)
	);

	// The channels response already carries each channel's properties, so only channels without them
	// are fetched (the store caps how many go out at once). A failure is kept for the view to show
	// inline with a retry instead of rejecting
	const fetchProperties = async (): Promise<void> => {
		const channelsList = Object.values(channelsData.value).filter(
			(channel) => channel.device === id && !propertiesFirstLoad.value.includes(channel.id)
		);

		failedChannelIds.value = [];

		const results = await Promise.allSettled(channelsList.map((channel) => channelsPropertiesStore.fetch({ channelId: channel.id })));

		failedChannelIds.value = channelsList.filter((_channel, index) => results[index].status === 'rejected').map((channel) => channel.id);
	};

	const isLoading = computed<boolean>((): boolean => {
		// Device is loading
		if (devicesSemaphore.value.fetching.item.includes(id)) {
			return true;
		}

		// Channels are loading
		if (channelsSemaphore.value.fetching.items.includes(id)) {
			return true;
		}

		// Any channel's properties are still loading
		for (const channel of channels.value) {
			if (propertiesSemaphore.value.fetching.items.includes(channel.id)) {
				return true;
			}
		}

		return false;
	});

	const areChannelsLoaded = computed<boolean>((): boolean => {
		return channelsFirstLoad.value.includes(id);
	});

	const arePropertiesLoaded = computed<boolean>((): boolean => {
		// Not loaded if channels aren't loaded yet
		if (!areChannelsLoaded.value) {
			return false;
		}

		// Check if all channels have their properties loaded
		for (const channel of channels.value) {
			if (!propertiesFirstLoad.value.includes(channel.id)) {
				return false;
			}
		}

		return true;
	});

	// The last change is still sent when the user leaves right after making it
	onBeforeUnmount(() => {
		for (const propertyId of Object.keys(debounceTimers)) {
			if (queuedCommands[propertyId]?.deviceId === id) {
				void sendQueuedCommand(propertyId);
			}
		}
	});

	return {
		device,
		channels,
		controllableChannels,
		hasControllableProperties,
		isLoading,
		areChannelsLoaded,
		arePropertiesLoaded,
		propertiesLoadFailed,
		fetchDevice,
		fetchChannels,
		fetchProperties,
		getPropertiesForChannel,
		isPropertyWritable,
		getPropertyValue,
		isPropertyLoading,
		setPropertyValue,
	};
};
